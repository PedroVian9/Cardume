import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTemplate, blockedGrid, buildLayout, cleanLayout, findPath, findSpot, footprint, FURNITURE, FURNITURE_IDS, frontSpots, isDesk, nearestFree, placeProblem, ROOM_TEMPLATES, seatsOf, usesOf,
  type OfficeItem, type OfficeLayout, type Rot,
} from '../src/shared/office-layout.ts';
import { ensureDesks, resizeSpace } from '../src/shared/office-spaces.ts';

const vazio = (w = 10, h = 10): OfficeLayout => ({ largura: w, altura: h, piso: 'concreto', parede: '#2b2a35', pintura: {}, itens: [] });

test('plantas prontas: nada sobreposto, mesas para todos e toda mesa alcançável', () => {
  for (const estilo of ['estudio', 'aberto', 'compacto'] as const) for (const n of [0, 1, 5, 9, 14, 30]) {
    const l = ensureDesks(buildLayout(n, estilo), Array.from({ length: n }, (_, i) => `a${i}|`));
    for (const i of l.itens) assert.equal(placeProblem(l, i, new Set([i.id])), undefined, `${estilo} ${n}: ${i.tipo} em ${i.x},${i.y}`);
    const mesas = l.itens.filter((i) => isDesk(i.tipo) && i.agente);
    assert.equal(mesas.length, n);
    const g = blockedGrid(l);
    const frente = frontSpots(l, g)[0]!;
    for (const i of l.itens) {
      for (const s of seatsOf(i)) assert.ok(findPath(g, l.largura, l.altura, frente, s), `${estilo} ${n}: assento de ${i.tipo} em ${i.x},${i.y}`);
    }
    assert.deepEqual(cleanLayout(JSON.parse(JSON.stringify(l))), l);
  }
});

test('salas prontas cabem no próprio espaço', () => {
  for (const t of ROOM_TEMPLATES) {
    const l = applyTemplate(vazio(t.w + 2, t.h + 2 < 8 ? 10 : t.h + 2), t, 1, 1);
    for (const i of l.itens) {
      assert.equal(placeProblem(l, i, new Set([i.id])), undefined, `${t.id}: ${i.tipo}`);
      const r = footprint(i);
      assert.ok(r.x >= 1 && r.y >= 1 && r.x + r.w <= t.w + 1 && r.y + r.h <= t.h + 1, `${t.id}: ${i.tipo} passa da sala`);
    }
  }
});

test('giro: assentos e pontos de uso acompanham o móvel', () => {
  for (const tipo of FURNITURE_IDS) for (const rot of [0, 1, 2, 3] as Rot[]) {
    const i: OfficeItem = { id: 'x', tipo, x: 3, y: 4, rot };
    const r = footprint(i);
    for (const s of seatsOf(i)) assert.ok(s.x > r.x && s.x < r.x + r.w && s.y > r.y && s.y < r.y + r.h, `${tipo} ${rot}`);
    assert.equal(usesOf(i).length, FURNITURE[tipo].uso?.length ?? 0);
  }
  assert.deepEqual(usesOf({ id: 'x', tipo: 'geladeira', x: 5, y: 5, rot: 2 }), [{ x: 5.5, y: 4.5 }]);
});

test('caminho contorna móveis, não corta quina e diz quando não há', () => {
  const l = { ...vazio(8, 8), itens: [{ id: 'a', tipo: 'estante' as const, x: 3, y: 0, rot: 1 as Rot }, { id: 'b', tipo: 'estante' as const, x: 3, y: 2, rot: 1 as Rot }] };
  const g = blockedGrid(l);
  const p = findPath(g, 8, 8, { x: 1.5, y: 1.5 }, { x: 5.5, y: 1.5 })!;
  assert.ok(p.some((q) => q.y >= 4));
  assert.deepEqual(p.at(-1), { x: 5.5, y: 1.5 });
  const muro = new Array(64).fill(false).map((_, i) => i % 8 === 4);
  assert.equal(findPath(muro, 8, 8, { x: 0.5, y: 0.5 }, { x: 7.5, y: 0.5 }), undefined);
  assert.deepEqual(nearestFree(g, 8, 8, { x: 3.5, y: 3.5 }), { x: 2.5, y: 3.5 });
});

test('mesas: dono sumido libera, o novo pega a livre e o escritório cresce se lotar', () => {
  const base = ensureDesks(buildLayout(2, 'compacto'), ['a|', 'b|']);
  assert.equal(ensureDesks(base, ['a|', 'b|']), base);
  const troca = ensureDesks(base, ['b|', 'c|']);
  assert.deepEqual(troca.itens.filter((i) => i.agente).map((i) => i.agente).sort(), ['b|', 'c|']);
  const cheio = ensureDesks({ ...vazio(8, 8), itens: [] }, Array.from({ length: 14 }, (_, i) => `x${i}|`));
  assert.ok(cheio.altura > 8);
  assert.equal(cheio.itens.length, 14);
});

test('planta de arquivo: lixo cai fora, sobreposição também, e tamanho muda com cuidado', () => {
  assert.throws(() => cleanLayout({}), /não é uma planta/);
  const l = cleanLayout({ largura: 9999, altura: 2, piso: 'zz', pintura: { '1,1': 'madeira', x: 'madeira', '99,99': 'carpete' }, itens: [
    { id: 'a', tipo: 'sofa', x: 1, y: 1, rot: 5 }, { id: 'a', tipo: 'geladeira', x: 1, y: 1 }, { id: 'c', tipo: 'nave' }, null, { id: 'd', tipo: 'tapete', x: 0, y: 0, rot: 0 }, { tipo: 'planta', x: 8, y: 7, agente: 'x|' },
  ] });
  assert.equal(l.largura, 60);
  assert.deepEqual(l.pintura, { '1,1': 'madeira' });
  assert.deepEqual(l.itens.map((i) => i.tipo), ['sofa', 'tapete', 'planta']);
  assert.equal(l.itens[0]!.rot, 1);
  assert.equal(l.itens[2]!.agente, undefined);
  const maior = resizeSpace({ ...vazio(), pintura: { '0,0': 'madeira' }, itens: [{ id: 'a', tipo: 'planta', x: 0, y: 0, rot: 0 }] }, 'principal', 'esquerda', 2);
  assert.equal(maior.itens[0]!.x, 2);
  assert.deepEqual(maior.pintura, { '2,0': 'madeira' });
  assert.throws(() => resizeSpace({ ...vazio(), itens: [{ id: 'a', tipo: 'planta', x: 9, y: 0, rot: 0 }] }, 'principal', 'direita', -1), /móvel/);
  assert.deepEqual(findSpot(vazio(), 2, 2), { x: 0, y: 0 });
});
