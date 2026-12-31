import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANG_STEP, buildSprite, depthOf, normAngle, project, stageBounds, TH, TW, unproject, viewAt, ZH } from '../src/renderer/src/lib/office-iso.ts';
import { model } from '../src/renderer/src/components/office/furniture.ts';
import { FURNITURE, type FurnitureId } from '../src/shared/office-layout.ts';

const W = 21, H = 18;
const perto = (a: number, b: number, msg?: string) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ''} ${a} != ${b}`);
const angulos = Array.from({ length: 360 / ANG_STEP }, (_, i) => i * ANG_STEP);

test('clicar na tela acha o mesmo ponto da planta em todos os ângulos, e a planta cabe no quadro', () => {
  for (const flat of [false, true]) for (const a of angulos) {
    const v = viewAt(a, flat, W, H);
    const b = stageBounds(v);
    for (const [x, y] of [[0, 0], [W, 0], [W, H], [0, H], [7.5, 3.25]] as const) {
      const [sx, sy] = project(v, x, y);
      const q = unproject(v, sx, sy);
      perto(q.x, x, `${a}° x`); perto(q.y, y, `${a}° y`);
      assert.ok(sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h, `${a}° fora do quadro`);
    }
  }
});

test('de frente, a largura fica na horizontal e o fundo em cima; de costas, ao contrário', () => {
  const de = (a: number, x: number, y: number) => project(viewAt(a, false, W, H), x, y);
  perto(de(0, 0, 4)[1], de(0, W, 4)[1]);
  perto(de(0, 5, 0)[0], de(0, 5, H)[0]);
  assert.ok(de(0, W, 0)[0] > de(0, 0, 0)[0] && de(0, 0, 0)[1] < de(0, 0, H)[1]);
  assert.ok(de(180, W, 0)[0] < de(180, 0, 0)[0] && de(180, 0, 0)[1] > de(180, 0, H)[1]);
  // Dos lados, o comprimento é que fica na horizontal.
  for (const a of [90, 270]) perto(de(a, 5, 0)[1], de(a, 5, H)[1]);
});

test('na diagonal, a mesma projeção isométrica de antes', () => {
  const v = viewAt(45, false, W, H);
  const o = project(v, 0, 0);
  for (const [x, y, z] of [[3, 2, 0], [W, H, 1.5]] as const) {
    const [sx, sy] = project(v, x, y, z);
    perto(sx - o[0], ((x - y) * TW) / 2); perto(sy - o[1], ((x + y) * TH) / 2 - z * ZH);
  }
});

test('quem está mais embaixo na tela fica na frente, em qualquer ângulo', () => {
  for (const a of angulos) {
    const v = viewAt(a, false, W, H);
    const ps = [[2, 3], [15, 4], [6, 16], [18, 11]].map(([x, y]) => ({ s: project(v, x!, y!)[1], d: depthOf(v, x!, y!) }));
    for (const p of ps) for (const q of ps) if (p.s > q.s + 0.01) assert.ok(p.d > q.d, `${a}°`);
  }
  assert.deepEqual([normAngle(-15), normAngle(360), normAngle(52)], [345, 0, 45]);
});

test('nenhum móvel tem caixas que se atravessam: sem ordem de pintura, uma sai por cima da outra', () => {
  for (const [tipo, spec] of Object.entries(FURNITURE)) {
    const caixas = model(tipo as FurnitureId, { cor: spec.cores[0]!, tela: '#ffffff' }).filter((p) => p.t === 'b');
    caixas.forEach((a, i) => caixas.slice(i + 1).forEach((b) => {
      const junto = Math.min(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y), Math.min(a.z + a.h, b.z + b.h) - Math.max(a.z, b.z));
      assert.ok(junto < 0.07, `${tipo}: duas caixas entram ${junto.toFixed(2)} uma na outra`);
    }));
  }
});

test('um monitor em cima da divisa de dois quadrados não é coberto pelo tampo do vizinho', () => {
  const tampo = { t: 'b', x: 0.06, y: 1.06, z: 0.35, w: 1.88, d: 0.82, h: 0.07, c: '#00ff00' } as const, monitor = { t: 'b', x: 0.4, y: 1.4, z: 0.52, w: 0.92, d: 0.06, h: 0.46, c: '#ff0000' } as const;
  const vermelho = (f: string) => parseInt(f.slice(1, 3), 16) > parseInt(f.slice(3, 5), 16);
  for (const rot of [0, 1, 2, 3] as const) for (const [flat, fi] of [[true, 0], [false, 0], [false, 45], [false, 75]] as const) {
    const fatias = buildSprite([tampo, monitor], 2, 2, rot, flat, fi);
    assert.equal(fatias.length, 2);
    for (const f of fatias) assert.ok(vermelho(f.shapes.at(-1)!.f), `rot ${rot}, ${flat ? 'de cima' : `${fi}°`}: a parte do monitor neste quadrado vem depois do tampo`);
  }
});
