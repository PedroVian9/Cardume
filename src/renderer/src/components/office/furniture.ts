// Os móveis do escritório, como modelos de caixas, cilindros e bolas (medidas em quadrados do piso; z para cima).
// O lado y+ é a frente de quase tudo. Nas mesas, quem trabalha fica em y- e o tampo em y+.

import { addRot, FURNITURE, STANDING, type FurnitureId, type Rot } from '../../../../shared/office-layout.ts';
import { buildSprite, dark, light, mix, type Prim, type Quad, type Slice } from '../../lib/office-iso.ts';

type Opt = { top?: string; o?: number; deco?: Quad[]; solo?: boolean };
const b = (x: number, y: number, z: number, w: number, d: number, h: number, c: string, o: Opt = {}): Prim => ({ t: 'b', x, y, z, w, d, h, c, ...o });
const cy = (x: number, y: number, z: number, r: number, h: number, c: string, o: { r2?: number; top?: string; o?: number; solo?: boolean } = {}): Prim => ({ t: 'c', x, y, z, r, h, c, ...o });
const o = (x: number, y: number, z: number, r: number, c: string, e: { o?: number; glow?: boolean; solo?: boolean } = {}): Prim => ({ t: 'o', x, y, z, r, c, ...e });
const q = (n: Quad['n'], at: number, a: [number, number], bb: [number, number], c: string, glow = false, op?: number): Quad => ({ n, at, a, b: bb, c, glow, ...(op !== undefined ? { o: op } : {}) });

const METAL = '#5d6270';
const PRETO = '#23252e';
const BRANCO = '#dfe2ea';
const FOLHA = '#3f8f5b';

export interface ModelOpts {
  cor: string;
  modelo?: string;
  /** Cor da tela ligada; sem valor, apagada. */
  tela?: string;
  /** Cor da equipe (painel, faixa da mesa). */
  equipe?: string;
  ligado?: boolean;
}

/** Monitor virado para quem trabalha (y-): a tela aparece por trás da mesa e as costas acendem com o estado. */
function monitor(x: number, y: number, z: number, w: number, h: number, tela?: string, corpo = PRETO): Prim[] {
  const c = tela ?? '#2c2f3a';
  const linhas = tela ? [0.22, 0.42, 0.62].map((k, i) => q('y-', y, [x + w * 0.12, z + 0.1 + h * (1 - k) - 0.04], [x + w * (0.5 + 0.13 * i), z + 0.1 + h * (1 - k)], light(c, 0.75), true, 0.85)) : [];
  return [
    b(x + w / 2 - 0.12, y - 0.02, z, 0.24, 0.16, 0.02, METAL),
    b(x + w / 2 - 0.03, y + 0.02, z, 0.06, 0.05, 0.14, METAL),
    b(x, y, z + 0.1, w, 0.06, h, corpo, { deco: [
      q('y-', y, [x + 0.03, z + 0.13], [x + w - 0.03, z + 0.07 + h], c, !!tela), ...linhas,
      ...(tela ? [q('y+', y + 0.06, [x + w * 0.4, z + 0.1 + h * 0.36], [x + w * 0.6, z + 0.1 + h * 0.66], c, true)] : [q('y+', y + 0.06, [x + w * 0.42, z + 0.1 + h * 0.4], [x + w * 0.58, z + 0.1 + h * 0.62], '#3b3f4c')]),
    ] }),
  ];
}
const notebook = (x: number, y: number, z: number, tela?: string): Prim[] => [
  b(x, y - 0.26, z, 0.44, 0.28, 0.03, '#8f95a3'),
  b(x, y, z + 0.02, 0.44, 0.04, 0.3, '#aeb4c0', { deco: [q('y-', y, [x + 0.03, z + 0.05], [x + 0.41, z + 0.29], tela ?? '#2c2f3a', !!tela), q('y+', y + 0.04, [x + 0.18, z + 0.13], [x + 0.26, z + 0.21], tela ?? '#c9ced8', !!tela)] }),
];
const teclado = (x: number, y: number, z: number, c = '#3a3d48'): Prim => b(x, y, z, 0.42, 0.15, 0.025, c, { top: light(c, 0.18) });
const caneca = (x: number, y: number, z: number, c: string): Prim => cy(x, y, z, 0.05, 0.11, c, { top: '#4a3328' });
const livros = (x: number, y: number, z: number, cs: string[], dx = 0.07): Prim[] => cs.map((c, i) => b(x + i * dx, y, z, dx - 0.01, 0.16, 0.2 + ((i * 37) % 5) * 0.018, c));
const plantinha = (x: number, y: number, z: number): Prim[] => [cy(x, y, z, 0.07, 0.1, '#c98a63', { r2: 0.08 }), o(x, y, z + 0.18, 0.1, FOLHA)];
const cadeira = (x: number, y: number, c: string, alta = false): Prim[] => [
  cy(x, y, 0, 0.2, 0.04, '#363944'), cy(x, y, 0.04, 0.035, 0.16, METAL), b(x - 0.24, y - 0.22, 0.2, 0.48, 0.44, 0.1, c),
  b(x - 0.23, y - 0.3, 0.24, 0.46, 0.09, alta ? 0.66 : 0.46, c, { solo: true }),
];
const pes = (x: number, y: number, w: number, d: number, h: number, c: string, e = 0.06): Prim[] => [b(x, y, 0, e, e, h, c), b(x + w - e, y, 0, e, e, h, c), b(x, y + d - e, 0, e, e, h, c), b(x + w - e, y + d - e, 0, e, e, h, c)];

const RGB = ['#7c4dff', '#2f7fe6', '#17b3a3', '#df2986'];

function mesa({ cor, modelo = 'classica', tela, equipe }: ModelOpts): Prim[] {
  const T = 0.42;
  const faixa: Quad[] = equipe ? [q('y+', 1.88, [0.08, T - 0.055], [1.92, T], equipe, true, 0.9)] : [];
  const tampo = (z = T, c = cor, extra: Quad[] = []): Prim => b(0.06, 1.06, z - 0.07, 1.88, 0.82, 0.07, c, { deco: [...faixa.map((f) => ({ ...f, a: [f.a[0], z - 0.055] as [number, number], b: [f.b[0], z] as [number, number] })), ...extra] });
  const pernas = (h = T - 0.07, c = '#3a3d48') => pes(0.12, 1.12, 1.76, 0.7, h, c);
  const gaveta = b(1.36, 1.14, 0, 0.46, 0.68, T - 0.08, dark(cor, 0.12), { deco: [q('y+', 1.82, [1.42, 0.2], [1.76, 0.22], light(cor, 0.4)), q('y+', 1.82, [1.42, 0.09], [1.76, 0.11], light(cor, 0.4))] });
  const S = STANDING.has(modelo) ? 0.62 : T;
  const cad = (c: string, alta = false) => cadeira(1, 0.56, c, alta);
  switch (modelo) {
    case 'analista': return [...cad('#3d5f8a'), ...pernas(), gaveta, tampo(), ...monitor(0.24, 1.42, S, 0.72, 0.42, tela), ...monitor(1.02, 1.42, S, 0.72, 0.42, tela && mix(tela, '#2f7fe6', 0.4)), teclado(0.78, 1.16, S), b(1.62, 1.5, S, 0.22, 0.28, 0.05, BRANCO)];
    case 'dev': return [...cad('#3a3d48'), ...pernas(), tampo(), ...monitor(0.4, 1.4, S, 0.92, 0.46, tela), ...notebook(1.4, 1.5, S, tela), teclado(0.64, 1.14, S, '#2d2f39'), caneca(0.24, 1.3, S, '#7c4dff'), ...plantinha(0.24, 1.66, S)];
    case 'gamer': return [...cad('#7c4dff', true), ...pernas(T - 0.07, '#23252e'), tampo(T, '#2b2d38', [q('y+', 1.88, [0.08, T - 0.05], [1.92, T - 0.02], tela ?? '#7c4dff', true)]), ...monitor(0.36, 1.42, S, 1.06, 0.4, tela, '#1b1c24'), teclado(0.66, 1.14, S, '#7c4dff'),
      b(1.6, 1.3, 0, 0.26, 0.46, 0.38, '#1b1c24', { deco: [q('y+', 1.76, [1.64, 0.06], [1.82, 0.32], '#17b3a3', true, 0.85)] })];
    case 'estudio': return [...cad('#df2986'), ...pernas(), tampo(), ...monitor(0.5, 1.46, S, 0.84, 0.44, tela, '#dfe2ea'), b(0.14, 1.16, S, 0.42, 0.3, 0.03, '#2b2d38', { deco: [q('z+', S + 0.03, [0.18, 1.2], [0.52, 1.42], tela ?? '#494d5c', !!tela)] }), cy(1.62, 1.6, S, 0.07, 0.16, BRANCO), b(1.58, 1.56, S + 0.12, 0.02, 0.02, 0.16, '#efb428'), b(1.64, 1.6, S + 0.12, 0.02, 0.02, 0.2, '#df2986'), b(1.5, 1.2, S, 0.3, 0.22, 0.02, '#f0ede6')];
    case 'trader': return [...cad('#31343f'), ...pernas(), tampo(T, '#3a3d48'), ...[0.12, 0.72, 1.32].flatMap((x, i) => monitor(x, 1.5, S, 0.56, 0.3, tela && [tela, '#22c377', '#e94741'][i])), b(0.4, 1.54, S + 0.42, 0.56, 0.05, 0.26, PRETO, { deco: [q('y-', 1.54, [0.43, S + 0.45], [0.93, S + 0.65], tela ? '#22c377' : '#2c2f3a', !!tela)] }), b(1.04, 1.54, S + 0.42, 0.56, 0.05, 0.26, PRETO, { deco: [q('y-', 1.54, [1.07, S + 0.45], [1.57, S + 0.65], tela ?? '#2c2f3a', !!tela)] }), teclado(0.78, 1.16, S)];
    case 'streamer': return [...cad('#df2986', true), ...pernas(), tampo(T, '#33303f', [q('y+', 1.88, [0.08, T - 0.05], [1.92, T - 0.02], '#df2986', true)]), ...monitor(0.36, 1.46, S, 0.86, 0.44, tela), teclado(0.6, 1.16, S, '#df2986'), b(1.44, 1.2, S, 0.03, 0.03, 0.36, METAL), o(1.42, 1.18, S + 0.4, 0.07, '#23252e'), cy(1.66, 1.62, S, 0.02, 0.5, METAL), o(1.66, 1.62, S + 0.58, 0.13, '#fff3d6', { glow: true, o: 0.95 })];
    case 'retro': return [...cad('#8a5a3f'), ...pernas(T - 0.07, '#6b4a35'), gaveta, tampo(), b(0.56, 1.32, S, 0.62, 0.44, 0.1, '#cfc6ae'), b(0.6, 1.34, S + 0.1, 0.54, 0.4, 0.42, '#d9d0b8', { deco: [q('y-', 1.34, [0.66, S + 0.18], [1.08, S + 0.46], tela ?? '#3a4a3f', !!tela), q('y+', 1.74, [0.7, S + 0.18], [1.04, S + 0.2], '#a89f87'), q('y+', 1.74, [0.7, S + 0.24], [1.04, S + 0.26], '#a89f87')] }), teclado(0.66, 1.12, S, '#cfc6ae'), ...livros(1.36, 1.6, S, ['#8a3f3f', '#3f5f8a', '#8a6a3f', '#3d7a52'])];
    case 'bancada': return [...cad('#c98a3f'), ...pernas(T - 0.07, '#5a4030'), tampo(T, '#a87f52'), b(0.1, 1.8, S, 1.8, 0.05, 0.52, '#6b5138', { deco: [q('y-', 1.8, [0.3, S + 0.2], [0.36, S + 0.44], '#c9ced8'), q('y-', 1.8, [0.5, S + 0.24], [0.62, S + 0.4], '#e45206'), q('y-', 1.8, [1.5, S + 0.18], [1.56, S + 0.46], '#c9ced8')] }), ...notebook(0.76, 1.52, S, tela), b(0.2, 1.2, S, 0.26, 0.2, 0.1, '#e45206'), cy(1.56, 1.36, S, 0.12, 0.06, METAL), b(1.52, 1.34, S + 0.06, 0.08, 0.04, 0.2, '#efb428')];
    case 'aconchego': return [...cad('#a8705a'), ...pernas(T - 0.07, '#8a6547'), tampo(), ...notebook(0.74, 1.5, S, tela), cy(0.3, 1.56, S, 0.08, 0.04, '#6b4a35'), cy(0.3, 1.56, S, 0.015, 0.3, '#6b4a35'), cy(0.3, 1.56, S + 0.28, 0.15, 0.14, '#f3d9a4', { r2: 0.09, top: '#fff3d6' }), ...plantinha(1.62, 1.6, S), ...livros(1.36, 1.2, S, ['#c98a63', '#d9cfbd', '#5b4b8a']), caneca(0.56, 1.24, S, '#e8e2d6')];
    case 'empe': return [...[0.24, 1.6].map((x) => b(x, 1.4, 0, 0.14, 0.14, 0.55, METAL)), ...[0.16, 1.52].map((x) => b(x, 1.14, 0, 0.3, 0.68, 0.04, '#3a3d48')), tampo(S), ...monitor(0.5, 1.44, S, 0.86, 0.44, tela), teclado(0.7, 1.16, S), caneca(1.62, 1.4, S, '#17b3a3'), b(0.7, 0.3, 0, 0.62, 0.42, 0.03, '#31343f')];
    case 'esteira': return [...[0.2, 1.66].map((x) => b(x, 1.4, 0, 0.12, 0.14, 0.55, METAL)), tampo(S), ...monitor(0.5, 1.44, S, 0.86, 0.44, tela), teclado(0.7, 1.16, S), b(0.62, 0.08, 0, 0.76, 0.92, 0.09, '#2b2d38', { deco: [q('z+', 0.09, [0.7, 0.14], [1.3, 0.94], '#3d414e'), ...[0.26, 0.46, 0.66, 0.84].map((y) => q('z+', 0.09, [0.72, y], [1.28, y + 0.02], '#565b6a'))] })];
    case 'balcao': return [b(0.1, 1.12, 0, 1.8, 0.7, S - 0.07, dark(cor, 0.15), { deco: [q('y+', 1.82, [0.2, 0.08], [0.94, S - 0.16], light(cor, 0.05)), q('y+', 1.82, [1.06, 0.08], [1.8, S - 0.16], light(cor, 0.05))] }), tampo(S), ...notebook(0.78, 1.5, S, tela), caneca(1.6, 1.4, S, '#e45206'), ...plantinha(0.3, 1.56, S)];
    default: return [...cad('#4a4d5a'), ...pernas(), gaveta, tampo(), ...monitor(0.42, 1.42, S, 0.84, 0.44, tela), teclado(0.64, 1.15, S), caneca(1.6, 1.32, S, '#e94741'), b(1.44, 1.6, S, 0.3, 0.2, 0.04, BRANCO)];
  }
}

function mesaChefe({ cor, modelo = 'executiva', tela, equipe }: ModelOpts): Prim[] {
  const T = 0.46;
  const S = STANDING.has(modelo) ? 0.64 : T;
  const fx = equipe ?? '#efb428';
  const base = (c = cor, z = S): Prim[] => [
    b(0.12, 1.12, 0, 2.76, 0.72, z - 0.08, dark(c, 0.16), { deco: [q('y+', 1.84, [0.24, 0.07], [0.98, z - 0.15], light(c, 0.04)), q('y+', 1.84, [1.12, 0.07], [1.88, z - 0.15], light(c, 0.04)), q('y+', 1.84, [2.02, 0.07], [2.76, z - 0.15], light(c, 0.04)), q('y+', 1.84, [0.24, z - 0.12], [2.76, z - 0.09], fx, true, 0.85)] }),
    b(0.04, 1.04, z - 0.08, 2.92, 0.88, 0.08, c),
  ];
  const cad = (c: string) => cadeira(1.5, 0.56, c, true);
  const placa = b(1.24, 1.74, S, 0.5, 0.06, 0.1, '#c9a24a', { deco: [q('y+', 1.8, [1.3, S + 0.03], [1.68, S + 0.06], '#5a4520')] });
  switch (modelo) {
    case 'comando': return [...cad('#31343f'), ...base('#2f3340'), ...[0.1, 0.8, 1.5, 2.2].flatMap((x, i) => monitor(x, 1.5, S, 0.64, 0.34, tela && RGB[i]!)), b(0.7, 1.56, S + 0.5, 1.6, 0.05, 0.36, PRETO, { deco: [q('y-', 1.56, [0.74, S + 0.53], [2.26, S + 0.83], tela ?? '#2c2f3a', !!tela), q('y+', 1.61, [1.4, S + 0.62], [1.6, S + 0.76], tela ?? '#3b3f4c', !!tela)] }), teclado(1.28, 1.16, S)];
    case 'vidro': return [...cad('#dfe2ea'), ...[0.3, 2.5].map((x) => b(x, 1.2, 0, 0.16, 0.6, S - 0.06, '#c9ced8')), b(0.04, 1.04, S - 0.06, 2.92, 0.88, 0.05, '#9fd3e6', { o: 0.62 }), ...monitor(1.08, 1.46, S, 0.86, 0.46, tela, '#dfe2ea'), teclado(1.28, 1.16, S, '#dfe2ea'), ...plantinha(2.6, 1.5, S)];
    case 'produtor': return [...cad('#5b4b8a'), ...base('#3a3044'), b(0.3, 1.14, S, 1.1, 0.36, 0.05, '#23252e', { deco: Array.from({ length: 8 }, (_, i) => q('z+', S + 0.05, [0.36 + i * 0.13, 1.18 + (i % 3) * 0.08], [0.42 + i * 0.13, 1.26 + (i % 3) * 0.08], RGB[i % 4]!, true)) }), ...monitor(1.08, 1.52, S, 0.86, 0.42, tela), ...[0.5, 2.3].flatMap((x) => [b(x, 1.5, S, 0.24, 0.24, 0.44, '#23252e', { deco: [q('y-', 1.5, [x + 0.05, S + 0.08], [x + 0.19, S + 0.24], '#565b6a')] })])];
    case 'arquiteto': return [...cad('#a8705a'), ...pes(0.16, 1.16, 2.68, 0.66, S - 0.08, '#6b4a35'), b(0.04, 1.04, S - 0.08, 2.92, 0.88, 0.08, cor), b(0.3, 1.16, S, 1, 0.6, 0.015, '#e8f0f6', { deco: [q('z+', S + 0.015, [0.4, 1.26], [0.9, 1.28], '#2f7fe6'), q('z+', S + 0.015, [0.4, 1.44], [1.16, 1.46], '#2f7fe6'), q('z+', S + 0.015, [0.62, 1.26], [0.64, 1.66], '#2f7fe6')] }), ...notebook(1.6, 1.54, S, tela), ...[0, 1, 2].map((i) => cy(2.5 + i * 0.09, 1.6, S, 0.035, 0.4 - i * 0.06, '#f0ede6'))];
    case 'capitao': return [...cad('#2f3f6a'), ...base('#6b4a35'), ...monitor(0.4, 1.5, S, 0.7, 0.4, tela), o(1.8, 1.5, S + 0.2, 0.17, '#2f7fa6'), cy(1.8, 1.5, S, 0.1, 0.06, '#c9a24a'), b(2.3, 1.3, S, 0.4, 0.3, 0.015, '#d9c79a', { deco: [q('z+', S + 0.015, [2.38, 1.36], [2.62, 1.38], '#8a3f3f')] }), placa];
    case 'zen': return [...cad('#8a9a7a'), ...base('#b08a62'), b(0.3, 1.24, S, 0.9, 0.46, 0.05, '#e3d6b8', { deco: [0, 1, 2, 3].map((i) => q('z+', S + 0.05, [0.36, 1.3 + i * 0.09], [1.14, 1.32 + i * 0.09], '#c9b98f')) }), o(0.56, 1.44, S + 0.1, 0.08, '#6a6e78'), o(0.86, 1.5, S + 0.08, 0.05, '#7d828e'), ...notebook(1.5, 1.5, S, tela), cy(2.6, 1.5, S, 0.09, 0.08, '#6b4a35'), cy(2.6, 1.5, S + 0.08, 0.02, 0.16, '#6b4a35'), o(2.54, 1.5, S + 0.32, 0.12, '#4f8f5b'), o(2.68, 1.52, S + 0.24, 0.08, '#5da36a')];
    case 'dados': return [...cad('#2f7fe6'), ...base('#31343f'), ...monitor(0.3, 1.5, S, 1.1, 0.52, tela), b(1.7, 1.56, S, 1, 0.05, 0.56, PRETO, { deco: [q('y-', 1.56, [1.74, S + 0.04], [2.66, S + 0.52], tela ? '#1f2a44' : '#2c2f3a', !!tela), ...(tela ? [0.14, 0.3, 0.22, 0.4, 0.34].map((h, i) => q('y-', 1.56, [1.8 + i * 0.17, S + 0.06], [1.9 + i * 0.17, S + 0.06 + h], RGB[i % 4]!, true)) : [])] }), teclado(0.7, 1.16, S)];
    case 'trono': return [...cadeira(1.5, 0.56, '#c9343f', true), b(1.2, 0.2, 0.86, 0.6, 0.08, 0.12, '#efb428', { solo: true }), ...base('#2b2d38'), ...monitor(0.86, 1.5, S, 1.28, 0.44, tela, '#1b1c24'), teclado(1.28, 1.16, S, '#c9343f'), b(2.5, 1.3, S, 0.24, 0.44, 0.44, '#1b1c24', { deco: [q('y+', 1.74, [2.54, S + 0.06], [2.7, S + 0.38], '#c9343f', true)] })];
    case 'pulpito': return [b(0.9, 1.2, 0, 1.2, 0.56, S - 0.04, dark(cor, 0.1), { deco: [q('y+', 1.76, [1.3, 0.2], [1.7, 0.44], fx, true, 0.9)] }), b(0.8, 1.14, S - 0.04, 1.4, 0.68, 0.06, cor), ...notebook(1.28, 1.56, S + 0.02, tela), b(1.9, 1.4, S, 0.02, 0.02, 0.3, METAL), o(1.91, 1.41, S + 0.32, 0.05, '#23252e'), ...[0.3, 2.7].map((x) => cy(x, 1.5, 0, 0.14, 0.2, '#d8d2c8')), ...[0.3, 2.7].map((x) => o(x, 1.5, 0.36, 0.22, FOLHA))];
    case 'guerra': return [...base('#4a4030'), b(0.4, 1.14, S, 2.2, 0.68, 0.02, '#5a6a4a', { deco: [q('z+', S + 0.02, [0.7, 1.24], [1.3, 1.5], '#6f8258'), q('z+', S + 0.02, [1.6, 1.4], [2.3, 1.7], '#3f6a7a'), q('z+', S + 0.02, [1.1, 1.6], [1.5, 1.74], '#8a7a4a')] }), ...[[0.8, 1.3, '#e94741'], [1.4, 1.6, '#2f7fe6'], [2, 1.3, '#e94741'], [2.3, 1.6, '#efb428']].map(([x, y, c]) => cy(x as number, y as number, S + 0.02, 0.05, 0.14, c as string, { r2: 0.02 })), ...monitor(1.2, 1.72, S + 0.02, 0.6, 0.3, tela)];
    case 'classica': return [...cad('#6b4a35'), ...base(), ...monitor(1.06, 1.46, S, 0.88, 0.46, tela), teclado(1.28, 1.16, S), ...livros(0.3, 1.5, S, ['#8a3f3f', '#3f5f8a', '#8a6a3f']), placa];
    default: return [...cad('#3a2b26'), ...base('#5a3f30'), ...monitor(0.5, 1.5, S, 0.8, 0.44, tela), teclado(1.28, 1.16, S), cy(2.5, 1.5, S, 0.09, 0.04, '#c9a24a'), cy(2.5, 1.5, S, 0.015, 0.3, '#c9a24a'), cy(2.5, 1.5, S + 0.26, 0.17, 0.12, '#2f6f5f', { r2: 0.1 }), placa, b(1.86, 1.2, S, 0.3, 0.22, 0.03, BRANCO)];
  }
}

const cadeirinha = (x: number, y: number, frente: 1 | -1, c: string): Prim[] => [cy(x, y, 0, 0.16, 0.04, '#363944'), cy(x, y, 0.04, 0.03, 0.16, METAL), b(x - 0.2, y - 0.2, 0.2, 0.4, 0.4, 0.08, c), b(x - 0.2, frente > 0 ? y - 0.28 : y + 0.2, 0.24, 0.4, 0.08, 0.36, c, { solo: true })];

export function model(tipo: FurnitureId, m: ModelOpts): Prim[] {
  const { cor: c, tela } = m;
  switch (tipo) {
    case 'mesa': return mesa(m);
    case 'mesa-chefe': return mesaChefe(m);
    case 'mesa-reuniao': return [
      ...[0.7, 1.57, 2.43, 3.3].flatMap((x) => [...cadeirinha(x, 0.56, 1, '#4a4d5a'), ...cadeirinha(x, 3.44, -1, '#4a4d5a')]),
      ...[0.7, 2.9].map((x) => b(x, 1.6, 0, 0.4, 0.8, 0.36, '#31343f')), b(0.12, 1.1, 0.36, 3.76, 1.8, 0.08, c),
      b(1.6, 1.9, 0.44, 0.8, 0.2, 0.02, '#2b2d38', { deco: [q('z+', 0.46, [1.7, 1.96], [2.3, 2.04], tela ?? '#565b6a', !!tela)] }),
      caneca(0.6, 1.4, 0.44, '#e94741'), caneca(3.2, 2.5, 0.44, '#17b3a3'), b(2.6, 1.3, 0.44, 0.34, 0.24, 0.02, BRANCO), b(1, 2.4, 0.44, 0.34, 0.24, 0.02, BRANCO),
    ];
    case 'mesa-redonda': return [
      ...cadeirinha(1.5, 0.6, 1, '#5b4b8a'), ...cadeirinha(1.5, 2.4, -1, '#5b4b8a'),
      ...[0.6, 2.4].flatMap((x): Prim[] => [cy(x, 1.5, 0, 0.16, 0.04, '#363944'), cy(x, 1.5, 0.04, 0.03, 0.16, METAL), b(x - 0.2, 1.3, 0.2, 0.4, 0.4, 0.08, '#5b4b8a'), b(x < 1.5 ? x - 0.28 : x + 0.2, 1.3, 0.24, 0.08, 0.4, 0.36, '#5b4b8a', { solo: true })]),
      cy(1.5, 1.5, 0, 0.26, 0.05, '#31343f'), cy(1.5, 1.5, 0.05, 0.08, 0.3, METAL), cy(1.5, 1.5, 0.35, 0.68, 0.07, c), caneca(1.3, 1.4, 0.42, '#efb428'), caneca(1.7, 1.66, 0.42, '#df2986'),
    ];
    case 'recepcao': return [
      b(0.06, 0.2, 0, 2.88, 0.62, 0.56, c, { deco: [q('y+', 0.82, [0.2, 0.08], [2.8, 0.46], light(c, 0.08)), q('y+', 0.82, [0.2, 0.05], [2.8, 0.08], '#7c4dff', true), q('y+', 0.82, [1.24, 0.18], [1.76, 0.38], '#7c4dff', true, 0.9)] }),
      b(0, 0.14, 0.56, 3, 0.74, 0.06, light(c, 0.25)), ...notebook(0.5, 0.5, 0.62, tela ?? '#7c4dff'), cy(1.8, 0.56, 0.62, 0.07, 0.05, '#c9a24a', { r2: 0.03 }), ...plantinha(2.6, 0.5, 0.62),
    ];
    // Sofá e poltrona: encosto, braços, base e assento se encostam, sem um entrar no outro. Peças que se atravessam não têm ordem de pintura.
    case 'sofa': return [
      b(0, 0.02, 0.06, 3, 0.24, 0.68, dark(c, 0.06)), b(0.24, 0.26, 0.06, 2.52, 0.64, 0.18, dark(c, 0.14)),
      ...[[0.24, 0.75], [1.01, 0.98], [2.01, 0.75]].map(([x, w]) => b(x!, 0.26, 0.24, w!, 0.66, 0.1, light(c, 0.07))),
      ...[0, 2.76].map((x) => b(x, 0.26, 0.06, 0.24, 0.68, 0.42, c)), b(0.34, 0.28, 0.34, 0.34, 0.14, 0.3, light(c, 0.3)), ...pes(0.1, 0.08, 2.8, 0.8, 0.06, '#2b2d38'),
    ];
    case 'poltrona': return [
      b(0.04, 0.04, 0.06, 0.92, 0.22, 0.72, dark(c, 0.06)), b(0.24, 0.26, 0.06, 0.52, 0.64, 0.18, dark(c, 0.14)), b(0.24, 0.26, 0.24, 0.52, 0.66, 0.1, light(c, 0.1)),
      ...[0.04, 0.76].map((x) => b(x, 0.26, 0.06, 0.2, 0.68, 0.4, c)), ...pes(0.1, 0.1, 0.8, 0.78, 0.06, '#2b2d38'),
    ];
    case 'puff': return [cy(0.5, 0.5, 0, 0.38, 0.16, dark(c, 0.06), { r2: 0.42 }), cy(0.5, 0.5, 0.16, 0.42, 0.14, c, { r2: 0.32, top: light(c, 0.12) })];
    case 'mesa-centro': return [...pes(0.2, 0.2, 1.6, 0.6, 0.2, '#31343f'), b(0.12, 0.12, 0.2, 1.76, 0.76, 0.06, c), b(0.4, 0.3, 0.26, 0.36, 0.26, 0.04, '#2f7fe6'), b(0.42, 0.33, 0.3, 0.34, 0.24, 0.03, '#e8e2d6'), ...plantinha(1.4, 0.5, 0.26)];
    case 'cabine': return [b(0.02, 0.02, 0, 0.96, 0.08, 1.5, c), b(0.02, 0.1, 0, 0.08, 0.86, 1.5, c), b(0.9, 0.1, 0, 0.08, 0.86, 1.5, c, { o: 0.4 }), b(0.12, 0.1, 0.2, 0.78, 0.36, 0.08, light(c, 0.2)), b(0.02, 0.02, 1.5, 0.96, 0.94, 0.06, dark(c, 0.1), { deco: [q('z+', 1.56, [0.4, 0.4], [0.6, 0.6], m.ligado ? '#efb428' : light(c, 0.1), m.ligado)] })];
    case 'bancada': return [b(0.02, 0.06, 0, 1.96, 0.8, 0.5, c, { deco: [0.08, 0.56, 1.04, 1.52].flatMap((x) => [q('y+', 0.86, [x, 0.06], [x + 0.4, 0.44], light(c, 0.07)), q('y+', 0.86, [x + 0.3, 0.22], [x + 0.33, 0.34], '#c9ced8')]) }), b(0, 0.02, 0.5, 2, 0.88, 0.05, '#c9ced8'), b(1.24, 0.24, 0.552, 0.5, 0.4, 0.01, '#8f95a3', { top: '#7d828e' }), b(1.46, 0.14, 0.55, 0.05, 0.05, 0.24, '#aeb4c0'), b(1.46, 0.18, 0.75, 0.05, 0.2, 0.04, '#aeb4c0'), cy(0.3, 0.4, 0.55, 0.1, 0.05, '#e8e2d6'), o(0.26, 0.38, 0.65, 0.06, '#e94741'), o(0.36, 0.42, 0.65, 0.06, '#22c377')];
    case 'geladeira': return [b(0.1, 0.1, 0, 0.8, 0.72, 1.5, c, { deco: [q('y+', 0.82, [0.12, 0.98], [0.88, 1], dark(c, 0.4)), q('y+', 0.82, [0.18, 1.1], [0.22, 1.34], dark(c, 0.3)), q('y+', 0.82, [0.18, 0.6], [0.22, 0.88], dark(c, 0.3)), q('y+', 0.82, [0.5, 1.14], [0.64, 1.28], '#efb428'), q('y+', 0.82, [0.6, 0.66], [0.74, 0.8], '#df2986'), ...(m.ligado ? [q('y+', 0.82, [0.14, 0.04], [0.86, 0.94], '#fff3d6', true, 0.75)] : [])] })];
    case 'cafeteira': return [b(0.08, 0.1, 0, 0.84, 0.74, 0.5, '#6b4a35'), b(0.06, 0.08, 0.5, 0.88, 0.78, 0.04, '#c9ced8'), b(0.26, 0.2, 0.54, 0.48, 0.4, 0.44, c, { deco: [q('y+', 0.6, [0.32, 0.86], [0.68, 0.93], m.ligado ? '#22c377' : '#e45206', true), q('y+', 0.6, [0.34, 0.56], [0.66, 0.78], dark(c, 0.55))] }), cy(0.5, 0.68, 0.54, 0.05, 0.09, BRANCO, { top: '#4a3328' }), caneca(0.8, 0.7, 0.54, '#7c4dff')];
    case 'microondas': return [b(0.06, 0.08, 0, 0.88, 0.78, 0.5, '#6b4a35'), b(0.04, 0.06, 0.5, 0.92, 0.82, 0.04, '#c9ced8'), b(0.14, 0.2, 0.54, 0.72, 0.46, 0.34, c, { deco: [q('y+', 0.66, [0.18, 0.59], [0.62, 0.83], m.ligado ? '#ffd27a' : dark(c, 0.55), !!m.ligado), q('y+', 0.66, [0.68, 0.74], [0.82, 0.82], '#22c377', true)] })];
    case 'maquina': return [b(0.08, 0.1, 0, 0.84, 0.74, 1.46, c, { deco: [q('y+', 0.84, [0.14, 0.42], [0.66, 1.34], '#1b1c24'), ...[0, 1, 2, 3].flatMap((l) => [0, 1, 2].map((k) => q('y+', 0.84, [0.18 + k * 0.16, 0.5 + l * 0.21], [0.28 + k * 0.16, 0.62 + l * 0.21], ['#efb428', '#e94741', '#22c377', '#2f7fe6', '#df2986'][(l * 2 + k) % 5]!, true))), q('y+', 0.84, [0.72, 0.94], [0.86, 1.14], '#dfe2ea', true), q('y+', 0.84, [0.2, 0.12], [0.62, 0.28], '#1b1c24')] })];
    case 'bebedouro': return [b(0.24, 0.24, 0, 0.52, 0.5, 0.74, c, { deco: [q('y+', 0.74, [0.32, 0.44], [0.68, 0.64], dark(c, 0.3)), q('y+', 0.74, [0.36, 0.56], [0.42, 0.62], '#e94741'), q('y+', 0.74, [0.58, 0.56], [0.64, 0.62], '#2f7fe6')] }), cy(0.5, 0.49, 0.74, 0.12, 0.05, '#8fc7e6', { o: 0.9 }), cy(0.5, 0.49, 0.79, 0.22, 0.44, '#6fb6e0', { o: 0.75, r2: 0.2 })];
    case 'mesa-alta': return [cy(0.5, 0.5, 0, 0.24, 0.04, '#31343f'), cy(0.5, 0.5, 0.04, 0.05, 0.56, METAL), cy(0.5, 0.5, 0.6, 0.42, 0.05, c)];
    case 'pingue-pongue': return [...pes(0.3, 0.36, 2.4, 1.28, 0.44, '#31343f', 0.08), b(0.12, 0.2, 0.44, 2.76, 1.6, 0.06, c, { deco: [q('z+', 0.5, [0.12, 0.98], [2.88, 1.02], BRANCO), q('z+', 0.5, [0.12, 0.2], [2.88, 0.24], BRANCO), q('z+', 0.5, [0.12, 1.76], [2.88, 1.8], BRANCO), q('z+', 0.5, [0.12, 0.2], [0.16, 1.8], BRANCO), q('z+', 0.5, [2.84, 0.2], [2.88, 1.8], BRANCO)] }), b(1.49, 0.12, 0.5, 0.03, 1.76, 0.17, BRANCO, { o: 0.75 }), cy(0.5, 1.4, 0.5, 0.12, 0.02, '#e94741'), cy(2.5, 0.6, 0.5, 0.12, 0.02, '#23252e')];
    case 'dardos': return [b(0.1, 0.04, 0, 0.8, 0.12, 1.6, c, { deco: [q('y+', 0.16, [0.2, 0.8], [0.8, 1.42], '#23252e'), q('y+', 0.16, [0.26, 0.86], [0.74, 1.36], '#e8e2d6'), q('y+', 0.16, [0.33, 0.93], [0.67, 1.29], '#2f7a52'), q('y+', 0.16, [0.4, 1], [0.6, 1.22], '#c9343f'), q('y+', 0.16, [0.46, 1.06], [0.54, 1.16], '#efb428', true)] })];
    case 'fliperama': return [b(0.12, 0.1, 0, 0.76, 0.66, 0.66, c, { deco: [q('y+', 0.76, [0.2, 0.1], [0.8, 0.5], dark(c, 0.35)), q('y+', 0.76, [0.34, 0.2], [0.66, 0.4], '#efb428', true)] }), b(0.12, 0.6, 0.6, 0.76, 0.28, 0.08, dark(c, 0.3), { deco: [q('z+', 0.68, [0.24, 0.68], [0.32, 0.76], '#e94741', true), q('z+', 0.68, [0.56, 0.68], [0.62, 0.74], '#efb428', true), q('z+', 0.68, [0.68, 0.72], [0.74, 0.78], '#22c377', true)] }), b(0.12, 0.1, 0.66, 0.76, 0.42, 0.62, c, { deco: [q('y+', 0.52, [0.18, 0.74], [0.82, 1.22], '#12131a'), q('y+', 0.52, [0.22, 0.78], [0.78, 1.18], m.ligado ? '#22c377' : '#3f2f8a', true), q('y+', 0.52, [0.3, 0.9], [0.4, 1], '#efb428', true), q('y+', 0.52, [0.54, 1.02], [0.7, 1.08], '#df2986', true)] }), b(0.12, 0.1, 1.28, 0.76, 0.58, 0.22, dark(c, 0.1), { deco: [q('y+', 0.68, [0.2, 1.32], [0.8, 1.46], '#fff3d6', true)] })];
    case 'tv': return [b(0.1, 0.24, 0, 1.8, 0.5, 0.34, c, { deco: [q('y+', 0.74, [0.2, 0.08], [0.94, 0.26], light(c, 0.07)), q('y+', 0.74, [1.06, 0.08], [1.8, 0.26], light(c, 0.07))] }), b(0.94, 0.4, 0.34, 0.12, 0.12, 0.08, METAL), b(0.14, 0.42, 0.42, 1.72, 0.07, 0.92, PRETO, { deco: [q('y+', 0.49, [0.18, 0.46], [1.82, 1.3], tela ?? '#28304a', true), q('y+', 0.49, [0.34, 0.6], [1.1, 0.68], light(tela ?? '#7c4dff', 0.4), true, 0.7), q('y+', 0.49, [0.34, 0.78], [0.86, 0.84], light(tela ?? '#7c4dff', 0.4), true, 0.45), q('y+', 0.49, [1.3, 0.7], [1.66, 1.12], light(tela ?? '#17b3a3', 0.2), true, 0.6)] })];
    case 'cama-pet': return [cy(0.5, 0.5, 0, 0.44, 0.12, c), cy(0.5, 0.5, 0.07, 0.33, 0.055, light(c, 0.35))];
    case 'tigela': return [cy(0.5, 0.5, 0, 0.17, 0.09, c, { r2: 0.13, top: '#8a6547' }), cy(0.86, 0.5, 0, 0.12, 0.08, c, { r2: 0.1, top: '#6fb6e0' })];
    case 'mural': return [...[0.16, 1.78].map((x) => b(x, 0.4, 0, 0.06, 0.08, 0.5, METAL)), b(0.06, 0.4, 0.46, 1.88, 0.08, 0.98, dark(c, 0.2), { deco: [q('y+', 0.48, [0.12, 0.52], [1.88, 1.38], '#b98a5a'), ...[[0.22, 1.02, '#efb428'], [0.56, 1.08, '#e8e2d6'], [0.94, 0.98, '#8fd3ff'], [1.4, 1.04, '#f2a0c4'], [0.3, 0.62, '#a8e0b0'], [0.78, 0.6, '#e8e2d6'], [1.26, 0.62, '#efb428']].map(([x, z, k]) => q('y+', 0.48, [x as number, z as number], [(x as number) + 0.28, (z as number) + 0.24], k as string))] })];
    case 'quadro': return [...[0.16, 1.78].map((x) => b(x, 0.4, 0, 0.06, 0.08, 0.5, METAL)), b(0.06, 0.4, 0.46, 1.88, 0.07, 1, '#aeb4c0', { deco: [q('y+', 0.47, [0.1, 0.5], [1.9, 1.42], c), ...[0.1, 0.72, 1.34].map((x, i) => q('y+', 0.47, [x + 0.1, 1.28], [x + 0.46, 1.33], ['#e94741', '#efb428', '#22c377'][i]!)), ...[[0.2, 1.06], [0.2, 0.86], [0.82, 1.06], [1.44, 1.06], [1.44, 0.86], [1.44, 0.66]].map(([x, z]) => q('y+', 0.47, [x!, z!], [x! + 0.36, z! + 0.13], mix(c, '#7c4dff', 0.35)))] })];
    case 'painel-equipe': {
      const k = m.equipe ?? '#7c4dff';
      const fundo = m.modelo === 'cortica' ? '#b98a5a' : m.modelo === 'branco' ? '#e8eaf0' : '#171922';
      return [...[0.16, 1.78].map((x) => b(x, 0.4, 0, 0.06, 0.08, 0.5, METAL)), b(0.04, 0.4, 0.46, 1.92, 0.08, 1.04, c, { deco: [q('y+', 0.48, [0.1, 0.52], [1.9, 1.44], fundo, !m.modelo || m.modelo === 'tela'), q('y+', 0.48, [0.1, 1.3], [1.9, 1.44], k, true), ...[0.2, 0.62, 1.04, 1.46].map((x, i) => q('y+', 0.48, [x, 1], [x + 0.26, 1.2], mix(k, '#ffffff', 0.15 + i * 0.1), true, 0.85)), q('y+', 0.48, [0.2, 0.82], [1.5, 0.87], mix(fundo, k, 0.6)), q('y+', 0.48, [0.2, 0.68], [1.1, 0.73], mix(fundo, k, 0.6))] })];
    }
    case 'planta': {
      const vaso = [cy(0.5, 0.5, 0, 0.17, 0.3, c, { r2: 0.23, top: '#4a3328' })];
      if (m.modelo === 'cacto') return [...vaso, cy(0.5, 0.5, 0.3, 0.12, 0.62, '#4f9a62', { r2: 0.11 }), o(0.5, 0.5, 0.94, 0.11, '#4f9a62'), cy(0.72, 0.5, 0.52, 0.06, 0.24, '#5aa86d'), o(0.72, 0.5, 0.78, 0.06, '#5aa86d'), o(0.5, 0.5, 1.06, 0.05, '#df2986')];
      if (m.modelo === 'palmeira') return [...vaso, cy(0.5, 0.5, 0.3, 0.05, 0.7, '#8a6547', { r2: 0.035 }), ...[[-0.28, 0], [0.28, 0], [0, -0.28], [0, 0.28], [-0.18, 0.18], [0.18, -0.18]].map(([dx, dy], i) => o(0.5 + dx!, 0.5 + dy!, 1.05 + (i % 2) * 0.09, 0.17, i % 2 ? '#4f9f63' : '#3a8a55')), o(0.5, 0.5, 1.2, 0.19, '#5fb375')];
      return [...vaso, cy(0.5, 0.5, 0.3, 0.035, 0.3, '#6b4a35'), o(0.4, 0.42, 0.72, 0.22, '#35804f'), o(0.62, 0.56, 0.78, 0.22, '#3f8f5b'), o(0.48, 0.52, 1.02, 0.24, '#4ea069'), o(0.56, 0.44, 1.2, 0.16, '#62b57c')];
    }
    case 'planta-baixa': return [cy(0.5, 0.5, 0, 0.15, 0.2, c, { r2: 0.2, top: '#4a3328' }), o(0.4, 0.5, 0.32, 0.14, '#3f8f5b'), o(0.6, 0.48, 0.34, 0.14, '#4ea069'), o(0.5, 0.52, 0.45, 0.13, '#62b57c')];
    case 'estante': return [b(0.04, 0.12, 0, 1.92, 0.44, 1.56, c, { deco: [0, 1, 2, 3].flatMap((l) => [q('y+', 0.56, [0.1, 0.08 + l * 0.37], [1.9, 0.4 + l * 0.37], dark(c, 0.5)), ...Array.from({ length: 11 }, (_, i) => ((l * 5 + i * 3) % 7 === 0 ? undefined : q('y+', 0.56, [0.14 + i * 0.158, 0.08 + l * 0.37], [0.26 + i * 0.158, 0.27 + l * 0.37 + ((i * 13 + l) % 4) * 0.03], ['#8a4b5b', '#3f5f8a', '#c98a3f', '#3d7a72', '#7c4dff', '#d9cfbd'][(i + l * 2) % 6]!))).filter((x): x is Quad => !!x)]) })];
    case 'luminaria': return [cy(0.5, 0.5, 0, 0.18, 0.04, '#31343f'), cy(0.5, 0.5, 0.04, 0.025, 1.1, METAL), cy(0.5, 0.5, 1.1, 0.26, 0.3, c, { r2: 0.17, top: light(c, 0.6) })];
    case 'aquario': return [b(0.1, 0.16, 0, 1.8, 0.62, 0.42, '#31343f'), b(0.12, 0.18, 0.42, 1.76, 0.58, 0.68, c, { o: 0.82, top: light(c, 0.4), deco: [q('y+', 0.76, [0.14, 0.44], [1.86, 0.52], '#d9c79a'), q('y+', 0.76, [0.4, 0.74], [0.56, 0.82], '#e45206', true), q('y+', 0.76, [1.1, 0.88], [1.24, 0.95], '#efb428', true), q('y+', 0.76, [1.4, 0.64], [1.52, 0.7], '#df2986', true), q('y+', 0.76, [0.8, 0.5], [0.84, 0.86], '#3f9f63'), q('y+', 0.76, [1.66, 0.5], [1.7, 0.78], '#3f9f63')] }), b(0.1, 0.16, 1.1, 1.8, 0.62, 0.06, '#23252e')];
    case 'servidor': return [b(0.14, 0.12, 0, 0.72, 0.72, 1.5, c, { deco: [0, 1, 2, 3, 4, 5].flatMap((l) => [q('y+', 0.84, [0.2, 0.1 + l * 0.23], [0.8, 0.27 + l * 0.23], light(c, 0.09)), q('y+', 0.84, [0.24, 0.17 + l * 0.23], [0.28, 0.21 + l * 0.23], l % 3 ? '#22c377' : '#2f7fe6', true), q('y+', 0.84, [0.32, 0.17 + l * 0.23], [0.36, 0.21 + l * 0.23], l % 2 ? '#efb428' : '#22c377', true)]) })];
    case 'impressora': return [b(0.12, 0.12, 0, 0.76, 0.72, 0.42, '#4a4d5a'), b(0.1, 0.1, 0.42, 0.8, 0.74, 0.34, c, { deco: [q('y+', 0.84, [0.22, 0.48], [0.78, 0.56], '#23252e'), q('y+', 0.84, [0.68, 0.66], [0.8, 0.72], '#22c377', true), q('z+', 0.76, [0.2, 0.2], [0.8, 0.5], dark(c, 0.2))] }), b(0.26, 0.8, 0.48, 0.46, 0.16, 0.015, '#ffffff')];
    case 'lixeira': return [cy(0.5, 0.5, 0, 0.16, 0.42, c, { r2: 0.21, top: '#1b1c24' })];
    case 'relogio': return [b(0.3, 0.2, 0, 0.4, 0.34, 1.4, c, { deco: [q('y+', 0.54, [0.36, 0.2], [0.64, 0.86], dark(c, 0.4)), q('y+', 0.54, [0.48, 0.36], [0.52, 0.8], '#c9a24a'), q('y+', 0.54, [0.44, 0.3], [0.56, 0.4], '#efb428')] }), b(0.24, 0.16, 1.4, 0.52, 0.42, 0.46, c, { deco: [q('y+', 0.58, [0.3, 1.45], [0.7, 1.81], '#f0ede6'), q('y+', 0.58, [0.49, 1.62], [0.51, 1.76], '#23252e'), q('y+', 0.58, [0.49, 1.61], [0.61, 1.63], '#23252e')] })];
    case 'divisoria': return [b(0.02, 0.46, 0, 1.96, 0.08, 0.06, METAL), b(0.04, 0.48, 0.06, 1.92, 0.04, 1.1, c, { o: 0.3 }), b(0.02, 0.46, 1.16, 1.96, 0.08, 0.05, METAL), b(0.02, 0.46, 0, 0.05, 0.08, 1.2, METAL), b(1.93, 0.46, 0, 0.05, 0.08, 1.2, METAL)];
    case 'tapete': return [];
  }
}

const cache = new Map<string, Slice[]>();
/** Móvel desenhado (com cache): muda só com tipo, cor, modelo, estado e ângulo. */
export function sprite(tipo: FurnitureId, rot: Rot, flat: boolean, m: ModelOpts, fi = 45): Slice[] {
  const k = [tipo, rot, flat ? 'p' : fi, m.cor, m.modelo ?? '', m.tela ?? '', m.equipe ?? '', m.ligado ? 1 : 0].join('|');
  let s = cache.get(k);
  if (!s) {
    const { w, h } = FURNITURE[tipo];
    s = buildSprite(model(tipo, m), w, h, addRot(rot, 0), flat, fi);
    if (cache.size > 6000) cache.clear();
    cache.set(k, s);
  }
  return s;
}
