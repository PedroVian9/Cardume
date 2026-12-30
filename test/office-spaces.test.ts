import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLayout, cleanLayout, cross, findPath, frontSpots, isDesk, MAX_SIZE, MAX_SPACES, placeProblem, ROOM_TEMPLATES, seatsOf, spaceAt, spacesOf,
  type OfficeItem, type OfficeLayout,
} from '../src/shared/office-layout.ts';
import {
  addSpace, ensureDesks, linked, moveSpace, originShift, passages, removeSpace, resizeSpace, setSpaceSize, SIDES, snapSpace, toggleLink, updateSpace, walkGrid,
} from '../src/shared/office-spaces.ts';

const vazio = (w = 10, h = 10, itens: OfficeItem[] = []): OfficeLayout => ({ largura: w, altura: h, piso: 'concreto', parede: '#2b2a35', pintura: {}, itens });
const P = 'principal';
const rota = (l: OfficeLayout, de: { x: number; y: number }, ate: { x: number; y: number }) => { const g = walkGrid(l); return findPath(g.blocked, l.largura, l.altura, de, ate, g.passa); };
const meio = (l: OfficeLayout, id: string) => { const s = spacesOf(l).find((e) => e.id === id)!; return { x: s.x + Math.floor(s.w / 2) + 0.5, y: s.y + Math.floor(s.h / 2) + 0.5 }; };
/** Tudo no lugar: nada sobreposto nem fora de um escritório, e a planta do tamanho certo. */
const confere = (l: OfficeLayout) => {
  const es = spacesOf(l);
  for (const a of es) for (const b of es) assert.ok(a === b || !cross(a, b), `${a.nome} em cima de ${b.nome}`);
  assert.equal(Math.min(...es.map((s) => s.x)), 0);
  assert.equal(Math.min(...es.map((s) => s.y)), 0);
  assert.equal(l.largura, Math.max(...es.map((s) => s.x + s.w)));
  assert.equal(l.altura, Math.max(...es.map((s) => s.y + s.h)));
  for (const i of l.itens) assert.equal(placeProblem(l, i, new Set([i.id])), undefined, `${i.tipo} em ${i.x},${i.y}`);
  assert.deepEqual(cleanLayout(JSON.parse(JSON.stringify(l))), JSON.parse(JSON.stringify(l)));
};

test('escritório novo em cada lado e com cada modelo: encosta, liga e dá para ir a pé', () => {
  const base = ensureDesks(buildLayout(9), Array.from({ length: 9 }, (_, i) => `a${i}|`));
  for (const lado of SIDES) for (const modelo of [undefined, ...ROOM_TEMPLATES]) {
    const { layout: l, id } = addSpace(base, { de: P, lado, modelo });
    confere(l);
    assert.equal(l.itens.length, base.itens.length + (modelo?.itens.length ?? 0));
    assert.ok(linked(l, P, id));
    assert.ok(passages(l).portas.length > 0 && !passages(l).passarela.length);
    const g = walkGrid(l);
    const frente = frontSpots(l, g.blocked)[0]!;
    for (const i of l.itens) for (const s of seatsOf(i)) assert.ok(findPath(g.blocked, l.largura, l.altura, frente, s, g.passa), `${lado} ${modelo?.id}: ${i.tipo} em ${i.x},${i.y}`);
  }
});

test('de lado em lado, até o limite, sem nada em cima de nada; lado ocupado abre espaço', () => {
  let l = vazio();
  let de = P;
  for (let k = 1; k < MAX_SPACES; k++) { const r = addSpace(l, { de, lado: SIDES[k % 4] }); l = r.layout; if (k % 3) de = r.id; confere(l); }
  assert.equal(spacesOf(l).length, MAX_SPACES);
  assert.throws(() => addSpace(l, { de }), /lugar para/);
  // Paredes inteiras ocupadas: o vizinho é empurrado.
  const a = addSpace(vazio(6, 6), { de: P, lado: 'direita' });
  const b = addSpace(a.layout, { de: P, lado: 'direita' });
  confere(b.layout);
  assert.equal(spacesOf(b.layout).find((s) => s.id === b.id)!.x, 6);
  assert.equal(spacesOf(b.layout).find((s) => s.id === a.id)!.x, 6 + 12);
});

test('parede não se atravessa: sem ligação não há caminho, e com ela só pela porta', () => {
  const { layout: l, id } = addSpace(vazio(), { de: P, lado: 'direita' });
  const vai = rota(l, meio(l, P), meio(l, id))!;
  const portas = passages(l).portas;
  // Refaz o caminho quadrado a quadrado e acha onde cruza a parede.
  const cruza = vai.findIndex((q) => q.x > 10);
  const y = vai[cruza]!.y;
  assert.ok(portas.some((o) => Math.abs(o.a.y + 0.5 - y) <= 1));
  assert.equal(rota(toggleLink(l, id, P), meio(l, P), meio(l, id)), undefined);
  assert.ok(linked(toggleLink(toggleLink(l, id, P), P, id), P, id));
});

test('porta desvia dos móveis encostados na parede', () => {
  const { layout, id } = addSpace(vazio(), { de: P, lado: 'direita' });
  const antes = passages(layout).portas[0]!.a;
  const l: OfficeLayout = { ...layout, itens: [{ id: 'x', tipo: 'estante', x: 9, y: antes.y, rot: 1 }] };
  assert.equal(placeProblem(l, l.itens[0]!, new Set(['x'])), undefined);
  for (const o of passages(l).portas) assert.ok(o.a.y < antes.y || o.a.y >= antes.y + 2);
  assert.ok(rota(l, meio(l, P), meio(l, id)));
});

test('afastados ganham passarela pelo vazio, em volta de um terceiro', () => {
  let { layout: l, id: b } = addSpace(vazio(), { de: P, lado: 'direita' });
  l = moveSpace(l, b, 16, 4);
  confere(l);
  let p = passages(l);
  assert.ok(p.passarela.length >= 6 * 2);
  assert.ok(p.passarela.every((q) => !spaceAt(l, q.x, q.y)));
  assert.ok(rota(l, meio(l, P), meio(l, b)));
  // Na diagonal também.
  const d = moveSpace(l, b, 15, 15);
  assert.ok(rota(d, meio(d, P), meio(d, b)));
  // Um terceiro no meio do caminho.
  const c = addSpace(l, { de: P, lado: 'baixo' });
  l = moveSpace(c.layout, c.id, 0, 14);
  confere(l);
  p = passages(l);
  assert.deepEqual(p.semCaminho, []);
  assert.ok(rota(l, meio(l, b), meio(l, c.id)));
});

test('mover leva móveis e piso, com ímã, e recusa em cima de outro', () => {
  const r = addSpace(vazio(), { de: P, lado: 'direita', modelo: ROOM_TEMPLATES.find((t) => t.id === 'copa') });
  const l: OfficeLayout = { ...r.layout, pintura: { '11,1': 'grama', '2,2': 'madeira' } };
  const m = moveSpace(l, r.id, 0, -20);
  confere(m);
  const s = spacesOf(m).find((e) => e.id === r.id)!;
  assert.deepEqual([s.x, s.y], [0, 0]);
  assert.deepEqual(m.pintura, { '1,1': 'grama', '2,22': 'madeira' });
  assert.deepEqual(originShift(m, l), { de: l, dx: 0, dy: 20 });
  assert.equal(originShift(m, vazio()), undefined);
  assert.throws(() => moveSpace(l, r.id, 3, 3), /em cima/);
  assert.deepEqual(snapSpace(l, r.id, 11, 1), { x: 10, y: 0 });
  assert.deepEqual(snapSpace(l, r.id, 14, 5), { x: 14, y: 5 });
});

test('esticar empurra os vizinhos, encolher puxa, e a porta continua', () => {
  const { layout: l, id } = addSpace(vazio(), { de: P, lado: 'direita' });
  const maior = setSpaceSize(l, P, 25, 18);
  confere(maior);
  assert.deepEqual(spacesOf(maior).map((s) => [s.x, s.w, s.h]), [[0, 25, 18], [25, 12, 10]]);
  assert.ok(rota(maior, meio(maior, P), meio(maior, id)) && !passages(maior).passarela.length);
  const volta = setSpaceSize(maior, P, 10, 10);
  assert.deepEqual(spacesOf(volta), spacesOf(l));
  const esq = resizeSpace(l, id, 'esquerda', 3);
  confere(esq);
  assert.deepEqual(spacesOf(esq).map((s) => [s.x, s.w]), [[0, 10], [10, 15]]);
  // Encolher onde há móvel: tenta pelo outro lado antes de recusar.
  const canto = vazio(10, 10, [{ id: 'a', tipo: 'planta', x: 9, y: 0, rot: 0 }]);
  assert.equal(setSpaceSize(canto, P, 8, 10).itens[0]!.x, 7);
  assert.throws(() => setSpaceSize({ ...canto, itens: [...canto.itens, { id: 'b', tipo: 'planta', x: 0, y: 0, rot: 0 }] }, P, 8, 10), /móvel/);
  assert.throws(() => setSpaceSize(canto, P, MAX_SIZE + 1, 10), /quadrados de lado/);
});

test('tirar um escritório: os móveis dele saem e os agentes ganham mesa nos outros', () => {
  const { layout: l0, id } = addSpace(vazio(), { de: P, lado: 'cima', modelo: ROOM_TEMPLATES.find((t) => t.id === 'ilha') });
  const time = ['a|', 'b|', 'c|', 'd|'];
  const l = ensureDesks(l0, time);
  const sem = removeSpace(l, id);
  confere(sem);
  assert.equal(sem.itens.length, 0);
  assert.deepEqual(sem.ligacoes, []);
  assert.deepEqual(ensureDesks(sem, time).itens.filter((i) => isDesk(i.tipo)).map((i) => i.agente), time);
  assert.throws(() => removeSpace(sem, P), /pelo menos um/);
});

test('mesas: sem lugar, cresce sem passar por cima do vizinho de baixo', () => {
  const { layout: l } = addSpace(vazio(5, 5), { de: P, lado: 'baixo' });
  const cheio = ensureDesks(l, Array.from({ length: 40 }, (_, i) => `x${i}|`));
  confere(cheio);
  assert.equal(cheio.itens.filter((i) => i.agente).length, 40);
});

test('arquivo: escritórios sobrepostos, repetidos e ligações erradas caem fora; móvel no vazio também', () => {
  const l = cleanLayout({ piso: 'madeira', itens: [{ id: 'a', tipo: 'planta', x: 12, y: 0 }, { id: 'b', tipo: 'planta', x: 1, y: 1 }], pintura: { '1,1': 'grama', '12,1': 'grama' }, espacos: [
    { id: 'p', nome: '  Um  ', x: 0, y: 0, w: 10, h: 10, piso: 'xx', parede: 'red' }, { id: 'p', x: 50, y: 0, w: 9, h: 9 }, { id: 'q', x: 5, y: 5, w: 10, h: 10 }, { id: 'r', x: 20, y: 0, w: 1, h: 999, piso: 'carpete' }, null,
  ], ligacoes: [['p', 'r'], ['r', 'p'], ['p', 'p'], ['p', 'z'], 3] });
  assert.deepEqual(l.espacos, [{ id: 'p', nome: 'Um', x: 0, y: 0, w: 10, h: 10 }, { id: 'r', nome: 'Sala', x: 20, y: 0, w: 5, h: 60, piso: 'carpete' }]);
  assert.deepEqual(l.ligacoes, [['p', 'r']]);
  assert.deepEqual([l.largura, l.altura], [25, 60]);
  assert.deepEqual(l.itens.map((i) => i.id), ['b']);
  assert.deepEqual(l.pintura, { '1,1': 'grama' });
  assert.equal(updateSpace(vazio(), P, { nome: 'Sede' }).espacos![0]!.nome, 'Sede');
});
