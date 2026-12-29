import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLayout, cross, findPath, frontSpots, isDesk, minSide, placeProblem, roomsOf, seatsOf, spacesOf, usesOf, MAX_WORLD, type OfficeLayout } from '../src/shared/office-layout.ts';
import { buildProjects, MAX_PLAN_ROOMS, PLAN_STYLES, projectRooms, roomOfAgent, seatedIn, type ProjectRoom } from '../src/shared/office-plans.ts';
import { addRoomByHall, addSpace, ensureDesks, linked, originShift, passages, seatAgent, SIDES, walkGrid } from '../src/shared/office-spaces.ts';

const vazio = (w = 12, h = 10): OfficeLayout => ({ largura: w, altura: h, piso: 'concreto', parede: '#2b2a35', pintura: {}, itens: [] });
const P = 'principal';
const confere = (l: OfficeLayout, oque: string) => {
  const es = spacesOf(l);
  for (const a of es) { assert.ok(a.w >= minSide(a) && a.h >= minSide(a), oque); for (const b of es) assert.ok(a === b || !cross(a, b), `${oque}: ${a.nome} em cima de ${b.nome}`); }
  for (const i of l.itens) assert.equal(placeProblem(l, i, new Set([i.id])), undefined, `${oque}: ${i.tipo} em ${i.x},${i.y}`);
  assert.deepEqual(cleanLayout(JSON.parse(JSON.stringify(l))), JSON.parse(JSON.stringify(l)), oque);
  assert.ok(l.largura <= MAX_WORLD && l.altura <= MAX_WORLD, oque);
};
const alcanca = (l: OfficeLayout, oque: string) => {
  const g = walkGrid(l);
  const de = frontSpots(l, g.blocked)[0]!;
  for (const i of l.itens) for (const s of [...seatsOf(i), ...usesOf(i).slice(0, 1)]) assert.ok(findPath(g.blocked, l.largura, l.altura, de, s, g.passa), `${oque}: não chega em ${i.tipo} ${i.x},${i.y}`);
};
const salas = (n: number, cada: (k: number) => number): ProjectRoom[] => Array.from({ length: n }, (_, k) => ({ nome: `Projeto ${k + 1}`, projeto: `p${k}`, agentes: Array.from({ length: cada(k) }, (_, i) => `a${k}-${i}|c:/x`) }));

test('plantas prontas: de 1 a 12 projetos, tudo cabe, tudo se liga e dá para ir a pé a todo lugar', () => {
  for (const e of PLAN_STYLES) for (const [n, cada] of [[1, () => 3], [2, () => 0], [3, (k) => k + 1], [5, () => 4], [7, (k) => (k % 3) + 2], [8, (k) => (k === 2 ? 11 : 2)], [MAX_PLAN_ROOMS, () => 3]] as [number, (k: number) => number][]) {
    const oque = `${e.id} com ${n}`;
    const s = salas(n, cada);
    const l = buildProjects(s, e.id);
    confere(l, oque);
    assert.deepEqual(passages(l).semCaminho, [], oque);
    alcanca(l, oque);
    for (const r of s) {
      const e2 = roomsOf(l).find((x) => x.nome === r.nome)!;
      assert.equal(e2.projeto, r.projeto);
      assert.deepEqual(seatedIn(l, e2), r.agentes, oque);
    }
    const todos = s.flatMap((r) => r.agentes);
    assert.equal(ensureDesks(l, todos), l, oque);
    assert.ok(l.espacos!.some((x) => x.corredor));
  }
});

test('salas dos projetos: equipe de mesmo nome, pasta do projeto, outras equipes e quem sobrou', () => {
  const r = projectRooms(
    [{ id: 'p1', nome: 'App Restaurante', pasta: 'C:\\dev\\rest' }, { id: 'p2', nome: 'Site', pasta: 'C:/dev/site/' }, { id: 'p3', nome: 'Painel', pasta: 'C:/dev/site/painel' }],
    [{ id: 'e1', nome: 'app-restaurante', membros: ['ana|c:/time'] }, { id: 'e2', nome: 'Suporte', membros: ['ana|c:/time', 'bia|c:/time'] }],
    ['ana|c:/time', 'bia|c:/time', 'caio|c:/dev/site', 'davi|c:/dev/site/painel', 'eva|c:/dev/sitemap'],
  );
  assert.deepEqual(r, [
    { nome: 'App Restaurante', projeto: 'p1', equipe: 'e1', agentes: ['ana|c:/time'] }, { nome: 'Site', projeto: 'p2', agentes: ['caio|c:/dev/site'] },
    { nome: 'Painel', projeto: 'p3', agentes: ['davi|c:/dev/site/painel'] }, { nome: 'Suporte', equipe: 'e2', agentes: ['bia|c:/time'] }, { nome: 'Time geral', agentes: ['eva|c:/dev/sitemap'] },
  ]);
});

test('corredor novo sai do meio da parede; a sala nasce no fim dele e outras se encostam ao longo', () => {
  for (const lado of SIDES) {
    const c = addSpace(vazio(), { de: P, lado, corredor: true });
    confere(c.layout, lado);
    const h = spacesOf(c.layout).find((s) => s.id === c.id)!;
    assert.ok(h.corredor && Math.min(h.w, h.h) === 3 && Math.max(h.w, h.h) === 8);
    const r = addSpace(c.layout, { de: c.id, lado });
    confere(r.layout, lado);
    assert.ok(linked(r.layout, c.id, r.id) && !linked(r.layout, P, r.id));
    const v = addRoomByHall(vazio(), { de: P, lado });
    confere(v.layout, lado);
    alcanca(v.layout, lado);
    assert.equal(spacesOf(v.layout).length, 3);
    assert.equal(roomsOf(v.layout).length, 2);
    assert.equal(roomsOf(v.layout)[1]!.nome, 'Sala 2');
    const base = vazio();
    const w = addRoomByHall(base, { de: P, lado });
    const d = originShift(w.layout, base)!;
    const p = spacesOf(w.layout).find((s) => s.id === P)!;
    assert.deepEqual([d.dx, d.dy], [p.x, p.y]);
  }
  // Várias salas dos dois lados do mesmo corredor.
  const c = addSpace(vazio(), { de: P, lado: 'direita', corredor: true, comprimento: 30 });
  let l = c.layout;
  for (const lado of ['cima', 'baixo', 'cima', 'baixo'] as const) l = addSpace(l, { de: c.id, lado }).layout;
  confere(l, 'ao longo');
  assert.deepEqual(passages(l).passarela, []);
  assert.equal(spacesOf(l).filter((s) => linked(l, c.id, s.id)).length, 5);
});

test('mesas nunca nascem no corredor; levar um agente para uma sala usa a mesa livre, cria outra ou aumenta a sala', () => {
  const { layout, id } = addRoomByHall(vazio(5, 5), { de: P, lado: 'direita' });
  const l = ensureDesks(layout, Array.from({ length: 30 }, (_, i) => `x${i}|`));
  confere(l, 'mesas');
  for (const s of spacesOf(l).filter((e) => e.corredor)) assert.ok(!l.itens.some((i) => isDesk(i.tipo) && cross(s, { x: i.x, y: i.y, w: 2, h: 2 })));
  let a = ensureDesks(vazio(), ['ana|', 'bia|']);
  const r = addSpace(a, { de: P, lado: 'direita' });
  a = seatAgent(r.layout, r.id, 'ana|');
  assert.equal(roomOfAgent(a, 'ana|')!.id, r.id);
  assert.equal(a.itens.filter((i) => i.agente === 'ana|').length, 1);
  assert.equal(seatAgent(a, r.id, 'ana|'), a);
  for (let k = 0; k < 14; k++) a = seatAgent(a, r.id, `n${k}|`);
  confere(a, 'cheia');
  assert.equal(seatedIn(a, spacesOf(a).find((s) => s.id === r.id)!).length, 15);
  assert.deepEqual(id.length > 0, true);
});
