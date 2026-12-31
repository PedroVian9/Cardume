// Projeção do escritório: o mesmo modelo (caixas, cilindros e bolas em quadrados do piso) visto por uma câmera inclinada que
// gira em volta da planta (de frente, de lado, na diagonal), ou de cima ("Planta"). Sem WebGL: cada fatia de móvel vira um SVG
// com z-index pela profundidade.
//
// O ângulo da câmera se divide em quartos de volta (`rot`, que gira a planta) e o resto (`fi`, de 0 a 90 graus). Depois de girar
// os quartos, só as faces x+ e y+ das caixas aparecem, em qualquer `fi`: 0 é de frente (só a y+) e 45 é a isometria.

import { addRot, footprint, FURNITURE, spin, spinRect, type OfficeItem, type Rot } from '../../../shared/office-layout.ts';

export const TW = 64;
export const TH = 32;
/** Altura de 1 quadrado para cima, em pixels. */
export const ZH = 38;
/** Quadrado visto de cima. */
export const FT = 46;
const FZ = 17;
const R2 = Math.SQRT2;
/** Quadrado visto de frente. */
const FW = TW / R2;
/** A câmera para de 15 em 15 graus; no caminho, passa por todos os graus. */
export const ANG_STEP = 15;

export interface View { rot: Rot; /** Resto do ângulo da câmera, em graus: 0 de frente, 45 na diagonal. */ fi: number; flat: boolean; w: number; h: number }
export const normAngle = (a: number, passo = ANG_STEP): number => (((Math.round(a / passo) * passo) % 360) + 360) % 360;
/** Vista de uma planta w x h num ângulo: 0 é de frente, 90 e 270 de lado, 180 de costas. */
export function viewAt(ang: number, flat: boolean, w: number, h: number): View {
  const a = normAngle(ang, 1);
  return { rot: Math.floor(a / 90) as Rot, fi: a % 90, flat, w, h };
}
const sen = (fi: number) => Math.sin((fi * Math.PI) / 180);
const cos = (fi: number) => Math.cos((fi * Math.PI) / 180);
/** Medidas da planta depois de virada. */
export const turned = (v: View) => (v.rot % 2 ? { w: v.h, h: v.w } : { w: v.w, h: v.h });

/** A câmera sobe um pouco ao ficar de frente ou de lado, para uma fila de mesas não cobrir a de trás: quanto o piso aparece e a altura das coisas. */
const sobe = (fi: number) => cos(2 * fi) ** 2;
const piso = (fi: number) => 0.5 + 0.2 * sobe(fi);
export const alto = (fi: number) => ZH * (1 - 0.1 * sobe(fi));

type Cam = Pick<View, 'flat' | 'fi'>;
/** Ponto da planta já girada nos quartos de volta para a tela. */
export function raw(v: Cam, x: number, y: number, z: number): [number, number] {
  if (v.flat) return [x * FT, y * FT - z * FZ];
  const s = sen(v.fi), c = cos(v.fi);
  return [(x * c - y * s) * FW, (x * s + y * c) * FW * piso(v.fi) - z * alto(v.fi)];
}
/** Profundidade de um ponto da planta já girada. Na diagonal, um quadrado a mais em x ou em y conta 1. */
export const rawDepth = (v: Cam, x: number, y: number): number => (v.flat ? y : (x * sen(v.fi) + y * cos(v.fi)) * R2);
export function project(v: View, x: number, y: number, z = 0): [number, number] {
  const p = spin(x, y, v.w, v.h, v.rot);
  return raw(v, p.x, p.y, z);
}
export function unproject(v: View, sx: number, sy: number): { x: number; y: number } {
  const t = turned(v);
  const s = sen(v.fi), c = cos(v.fi), u = sx / FW, w = sy / (FW * piso(v.fi));
  const rx = v.flat ? sx / FT : u * c + w * s;
  const ry = v.flat ? sy / FT : w * c - u * s;
  return spin(rx, ry, t.w, t.h, addRot(4 - v.rot, 0));
}
/** Profundidade de um ponto: maior fica na frente. */
export function depthOf(v: View, x: number, y: number): number {
  const p = spin(x, y, v.w, v.h, v.rot);
  return rawDepth(v, p.x, p.y);
}
export const zIndex = (d: number): number => Math.round(d * 100) + 1000;

/** Área do escritório na tela, com as paredes. */
export function stageBounds(v: View): { x: number; y: number; w: number; h: number } {
  const t = turned(v);
  if (v.flat) return { x: -10, y: -WALL * FZ - 10, w: t.w * FT + 20, h: t.h * FT + WALL * FZ + 20 };
  const [x0] = raw(v, 0, t.h, 0), [x1] = raw(v, t.w, 0, 0), [, y1] = raw(v, t.w, t.h, 0);
  const topo = WALL * alto(v.fi);
  return { x: x0 - 12, y: -topo - 12, w: x1 - x0 + 24, h: y1 + topo + 34 };
}
/** Altura das paredes do fundo, em quadrados. */
export const WALL = 2.5;

// ---------------------------------------------------------------------------------- cores

const hex = (c: string): [number, number, number] => { const n = parseInt(c.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export function mix(a: string, b: string, t: number): string {
  const x = hex(a), y = hex(b);
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
export const light = (c: string, t: number) => mix(c, '#ffffff', t);
export const dark = (c: string, t: number) => mix(c, '#0b0a12', t);

// ---------------------------------------------------------------------------------- peças

export type Normal = 'x+' | 'x-' | 'y+' | 'y-' | 'z+';
/** Desenho sobre a face de uma caixa: u,v no plano da face (y± usa x,z; x± usa y,z; z+ usa x,y). */
export interface Quad { n: Normal; at: number; a: [number, number]; b: [number, number]; c: string; glow?: boolean; o?: number }
export interface Box { t: 'b'; x: number; y: number; z: number; w: number; d: number; h: number; c: string; top?: string; o?: number; deco?: Quad[]; solo?: boolean }
export interface Cyl { t: 'c'; x: number; y: number; z: number; r: number; h: number; c: string; r2?: number; top?: string; o?: number; solo?: boolean }
export interface Ball { t: 'o'; x: number; y: number; z: number; r: number; c: string; o?: number; glow?: boolean; solo?: boolean }
export type Prim = Box | Cyl | Ball;

export interface Shape { d: string; f: string; o?: number; g?: boolean; /** Área na tela, em pixels do mundo: detalhe que sumiria não é desenhado. */ a?: number }
export interface Slice { depth: number; shapes: Shape[]; x: number; y: number; w: number; h: number }

const VIEW_OF: Record<Normal, [number, number]> = { 'x+': [1, 0], 'x-': [-1, 0], 'y+': [0, 1], 'y-': [0, -1], 'z+': [0, 0] };
function faceOfNormal(n: Normal, rot: Rot): 'x' | 'y' | 'z' | undefined {
  if (n === 'z+') return 'z';
  let [x, y] = VIEW_OF[n];
  for (let i = 0; i < rot; i++) [x, y] = [-y, x];
  return x === 1 ? 'x' : y === 1 ? 'y' : undefined;
}
/** Quanto uma face de lado olha para a direita da tela (-1 a 1). A luz vem da esquerda. */
const olhaDireita = (face: 'x' | 'y', fi: number) => (face === 'x' ? cos(fi) : -sen(fi));
const sombra = (n: number) => 0.16 + 0.1414 * n + 0.16 * n * n;
function cuts(a: number, b: number): [number, number][] {
  const out: [number, number][] = [];
  let i = a;
  while (i < b - 1e-6) { const f = Math.min(b, Math.floor(i + 1e-6) + 1); out.push([i, f]); i = f; }
  return out;
}

/** Toda caixa que passa de um quadrado do piso para outro é cortada na divisa, por menor que seja: inteira num lado só, o tampo do quadrado vizinho a cobriria. */
function split(p: Prim): Prim[] {
  if (p.t !== 'b' || p.solo) return [p];
  const xs = cuts(p.x, p.x + p.w), ys = cuts(p.y, p.y + p.d);
  if (xs.length < 2 && ys.length < 2) return [p];
  const out: Prim[] = [];
  for (const [x0, x1] of xs) for (const [y0, y1] of ys) {
    const deco = p.deco?.flatMap((q): Quad[] => {
      const lim = q.n === 'z+' ? [[x0, x1], [y0, y1]] as const : q.n[0] === 'y' ? [[x0, x1], undefined] as const : [[y0, y1], undefined] as const;
      if (q.n === 'y+' && y1 < p.y + p.d - 1e-6) return [];
      if (q.n === 'y-' && y0 > p.y + 1e-6) return [];
      if (q.n === 'x+' && x1 < p.x + p.w - 1e-6) return [];
      if (q.n === 'x-' && x0 > p.x + 1e-6) return [];
      const u0 = Math.max(q.a[0], lim[0][0]), u1 = Math.min(q.b[0], lim[0][1]);
      const v0 = lim[1] ? Math.max(q.a[1], lim[1][0]) : q.a[1], v1 = lim[1] ? Math.min(q.b[1], lim[1][1]) : q.b[1];
      return u1 - u0 > 1e-3 && v1 - v0 > 1e-3 ? [{ ...q, a: [u0, v0], b: [u1, v1] }] : [];
    });
    out.push({ ...p, x: x0, y: y0, w: x1 - x0, d: y1 - y0, deco });
  }
  return out;
}

/** Polígono convexo um fio maior para cada lado: as faces vizinhas se cobrem e a emenda some. */
function folga(pts: [number, number][], e: number): { pts: [number, number][]; a: number } {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i]!, q = pts[(i + 1) % pts.length]!; s += p[0] * q[1] - q[0] * p[1]; }
  const a = Math.abs(s) / 2, lado = s < 0 ? -1 : 1;
  if (a < 0.02) return { pts, a };
  return { a, pts: pts.map((p, i): [number, number] => {
    const ant = pts[(i + pts.length - 1) % pts.length]!, prox = pts[(i + 1) % pts.length]!;
    const l1 = Math.hypot(p[0] - ant[0], p[1] - ant[1]) || 1, l2 = Math.hypot(prox[0] - p[0], prox[1] - p[1]) || 1;
    // Normais para fora das duas arestas que se encontram aqui.
    const nx = (lado * (p[1] - ant[1])) / l1 + (lado * (prox[1] - p[1])) / l2, ny = (-lado * (p[0] - ant[0])) / l1 - (lado * (prox[0] - p[0])) / l2;
    const m = (nx * nx + ny * ny) / 2;
    const k = e / Math.max(0.35, m);
    return [p[0] + nx * k, p[1] + ny * k];
  }) };
}

interface Placed { p: Prim; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }

/** Modelo pronto para a tela, em volta do canto (0,0) da área do móvel já virado. */
export function buildSprite(prims: Prim[], w: number, h: number, rot: Rot, flat: boolean, fi = 45): Slice[] {
  const cam: Cam = { flat, fi };
  const semX = flat || fi === 0;
  const lum = { x: sombra(olhaDireita('x', fi)), y: flat ? 0.14 : sombra(olhaDireita('y', fi)) };
  const deco = Math.min(0.24, Math.max(0, olhaDireita('x', fi) * 0.28));
  const at = (x: number, y: number, z: number): [number, number] => { const s = spin(x, y, w, h, rot); return raw(cam, s.x, s.y, z); };
  const placed: Placed[] = prims.flatMap(split).map((p) => {
    const r = p.t === 'b' ? spinRect({ x: p.x, y: p.y, w: p.w, h: p.d }, w, h, rot)
      : (() => { const c = spin(p.x, p.y, w, h, rot); return { x: c.x - p.r, y: c.y - p.r, w: 2 * p.r, h: 2 * p.r }; })();
    const z0 = p.t === 'o' ? p.z - p.r : p.z;
    return { p, x0: r.x, y0: r.y, z0, x1: r.x + r.w, y1: r.y + r.h, z1: p.t === 'o' ? p.z + p.r : p.z + p.h };
  });
  const groups = new Map<string, { depth: number; ps: Placed[] }>();
  let solo = 0;
  for (const q of placed) {
    const cx = (q.x0 + q.x1) / 2, cy = (q.y0 + q.y1) / 2;
    const ix = Math.floor(cx - 1e-4), iy = Math.floor(cy - 1e-4);
    const key = q.p.solo ? `s${solo++}` : `${ix},${iy}`;
    const depth = q.p.solo ? rawDepth(cam, cx, cy) : rawDepth(cam, ix + 0.5, iy + 0.5);
    const g = groups.get(key) ?? { depth, ps: [] };
    g.ps.push(q);
    groups.set(key, g);
  }
  const E = 1e-3;
  const behind = (a: Placed, b: Placed) => a.x1 <= b.x0 + E || a.y1 <= b.y0 + E || a.z1 <= b.z0 + E;
  const out: Slice[] = [];
  for (const g of groups.values()) {
    const order: Placed[] = [];
    const seen = new Set<Placed>();
    const visit = (q: Placed) => {
      if (seen.has(q)) return;
      seen.add(q);
      for (const o of g.ps) if (o !== q && behind(o, q) && !behind(q, o)) visit(o);
      order.push(q);
    };
    g.ps.forEach(visit);
    const shapes: Shape[] = [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const see = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    const poly = (pts: [number, number][], f: string, o?: number, gl?: boolean) => {
      pts.forEach(([x, y]) => see(x, y));
      const m = folga(pts, 0.25);
      if (m.a < 0.02) return;
      shapes.push({ a: m.a, d: `M${m.pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`, f, ...(o !== undefined ? { o } : {}), ...(gl ? { g: true } : {}) });
    };
    for (const { p } of order) {
      if (p.t === 'b') {
        const X = p.x + p.w, Y = p.y + p.d, Z = p.z + p.h;
        const quad = (n: Normal, c: string, u0: number, v0: number, u1: number, v1: number, pos: number, o?: number, gl?: boolean) => {
          const pts: [number, number][] = n === 'z+' ? [at(u0, v0, pos), at(u1, v0, pos), at(u1, v1, pos), at(u0, v1, pos)]
            : n[0] === 'y' ? [at(u0, pos, v0), at(u1, pos, v0), at(u1, pos, v1), at(u0, pos, v1)] : [at(pos, u0, v0), at(pos, u1, v0), at(pos, u1, v1), at(pos, u0, v1)];
          poly(pts, c, o, gl);
        };
        const sides: [Normal, number, number, number][] = [['x+', X, p.y, Y], ['x-', p.x, p.y, Y], ['y+', Y, p.x, X], ['y-', p.y, p.x, X]];
        for (const [n, pos, u0, u1] of sides) {
          const f = faceOfNormal(n, rot);
          if (!f || f === 'z' || (semX && f === 'x')) continue;
          quad(n, dark(p.c, lum[f]), u0, p.z, u1, Z, pos, p.o);
        }
        quad('z+', p.top ?? light(p.c, 0.1), p.x, p.y, X, Y, Z, p.o);
        for (const q of p.deco ?? []) {
          const f = faceOfNormal(q.n, rot);
          if (!f || (semX && f === 'x')) continue;
          quad(q.n, q.glow ? q.c : f === 'x' ? dark(q.c, deco) : q.c, q.a[0], q.a[1], q.b[0], q.b[1], q.at, q.o ?? p.o, q.glow);
        }
      } else {
        const rx = flat ? p.r * FT : p.r * TW * 0.7071, ry = flat ? p.r * FT : p.r * FW * piso(fi);
        if (p.t === 'o') {
          const [cx, cy] = at(p.x, p.y, p.z);
          const r = p.r * (flat ? FT : ZH * 1.08);
          see(cx - r, cy - r); see(cx + r, cy + r);
          const circ = (x: number, y: number, q: number) => `M${(x - q).toFixed(1)} ${y.toFixed(1)}a${q.toFixed(1)} ${q.toFixed(1)} 0 1 0 ${(2 * q).toFixed(1)} 0a${q.toFixed(1)} ${q.toFixed(1)} 0 1 0 ${(-2 * q).toFixed(1)} 0Z`;
          shapes.push({ d: circ(cx, cy, r), f: p.glow ? p.c : dark(p.c, 0.18), ...(p.o !== undefined ? { o: p.o } : {}), ...(p.glow ? { g: true } : {}) });
          if (!p.glow) shapes.push({ d: circ(cx - r * 0.14, cy - r * 0.18, r * 0.78), f: light(p.c, 0.07), ...(p.o !== undefined ? { o: p.o } : {}) });
          continue;
        }
        const k = (p.r2 ?? p.r) / p.r;
        const [bx, by] = at(p.x, p.y, p.z);
        const [tx, ty] = at(p.x, p.y, p.z + p.h);
        see(bx - rx, by - ry); see(bx + rx, by + ry); see(tx - rx * k, ty - ry * k); see(tx + rx * k, ty + ry * k);
        const n = (v: number) => v.toFixed(1);
        shapes.push({ d: `M${n(bx - rx)} ${n(by)}A${n(rx)} ${n(ry)} 0 0 0 ${n(bx + rx)} ${n(by)}L${n(tx + rx * k)} ${n(ty)}A${n(rx * k)} ${n(ry * k)} 0 0 1 ${n(tx - rx * k)} ${n(ty)}Z`, f: dark(p.c, 0.2), ...(p.o !== undefined ? { o: p.o } : {}) });
        shapes.push({ d: `M${n(tx - rx * k)} ${n(ty)}a${n(rx * k)} ${n(ry * k)} 0 1 0 ${n(2 * rx * k)} 0a${n(rx * k)} ${n(ry * k)} 0 1 0 ${n(-2 * rx * k)} 0Z`, f: p.top ?? light(p.c, 0.1), ...(p.o !== undefined ? { o: p.o } : {}) });
      }
    }
    const pad = 2;
    out.push({ depth: g.depth, shapes, x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad });
  }
  return out;
}

/** Onde fica o canto da área do móvel depois de virar a câmera, na tela e em profundidade. */
export function placeSprite(v: View, i: Pick<OfficeItem, 'tipo' | 'x' | 'y' | 'rot'>): { left: number; top: number; depth: number; rot: Rot } {
  const f = footprint(i);
  const r = spinRect(f, v.w, v.h, v.rot);
  const [left, top] = raw(v, r.x, r.y, 0);
  return { left, top, depth: rawDepth(v, r.x, r.y), rot: addRot(i.rot, v.rot) };
}
/** Contorno da área de um móvel no chão. */
export function outline(v: View, r: { x: number; y: number; w: number; h: number }): string {
  const pts = [project(v, r.x, r.y), project(v, r.x + r.w, r.y), project(v, r.x + r.w, r.y + r.h), project(v, r.x, r.y + r.h)];
  return pts.map((p) => p.join(',')).join(' ');
}
export const specSize = (t: OfficeItem['tipo']) => ({ w: FURNITURE[t].w, h: FURNITURE[t].h });
