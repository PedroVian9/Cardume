// O cenário inteiro (piso, paredes, divisórias e móveis) num canvas só. Os bonecos e as placas continuam na página, por cima.
// Antes cada fatia de móvel era um SVG com centenas de formas: girar ou aproximar a planta refazia milhares de elementos.
//
// - O piso é pintado uma vez, visto de cima, e deitado em cada ângulo com uma transformação (a projeção do chão é linear).
// - Móveis e divisórias são fatias em ordem de profundidade.
// - Quem fica atrás de um móvel recebe por cima um retalho com as fatias que estão na frente (`tapa`).

import { FURNITURE, footprint, spacesOf, spinRect, type FloorId, type OfficeItem, type OfficeLayout, type Rect } from '../../../../shared/office-layout';
import { passages } from '../../../../shared/office-spaces';
import type { HolidayId, OfficeDay, Season, Weather } from '../../../../shared/office';
import { dark, light, mix, placeSprite, project, raw, rawDepth, stageBounds, TW, unproject, WALL, zIndex, type Shape, type View } from '@/lib/office-iso';
import { sprite } from './furniture';
import { pintaTrilhos, type Trilho } from './trilho';

export type P2 = [number, number];
type G = CanvasRenderingContext2D;

// ---------------------------------------------------------------------------------- piso (visto de cima)

const PISO: Record<FloorId, [string, string]> = {
  concreto: ['#2c2d39', '#2e2f3c'], madeira: ['#6a503c', '#63492f'], carpete: ['#3a3557', '#3c375a'], azulejo: ['#465061', '#4d5869'], xadrez: ['#565a6a', '#31343f'], grama: ['#33684a', '#38704f'],
};
export interface AreaDeEquipe { cor: string; x: number; y: number; w: number; h: number }
const isBig = (i: OfficeItem) => i.tipo === 'cama-pet' || i.tipo === 'tigela';

/** Pinta o piso em quadrados da planta: quem chama põe a transformação. `so` limita aos quadrados à vista. */
function pintaPiso(g: G, layout: OfficeLayout, times: AreaDeEquipe[], so?: Rect): void {
  const caixa = (x: number, y: number, w: number, h: number, f: string | CanvasGradient) => { g.fillStyle = f; g.fillRect(x, y, w, h); };
  const vista = (x: number, y: number, w: number, h: number) => !so || (x < so.x + so.w && y < so.y + so.h && x + w > so.x && y + h > so.y);
  const espacos = spacesOf(layout);
  const { passarela, portas } = passages(layout);
  for (const e of espacos) for (let y = e.y; y < e.y + e.h; y++) for (let x = e.x; x < e.x + e.w; x++) {
    if (!vista(x, y, 1, 1)) continue;
    const id = layout.pintura[`${x},${y}`] ?? e.piso ?? layout.piso;
    const [c1, c2] = PISO[id];
    const n = ((x * 73856093) ^ (y * 19349663)) >>> 0;
    const base = id === 'madeira' ? mix(c1, c2, (n % 5) / 6) : (x + y) % 2 ? c1 : c2;
    // Um fio a mais em cada lado: sem emendas entre quadrados.
    caixa(x - 0.01, y - 0.01, 1.02, 1.02, base);
    if (id === 'madeira') for (let i = 0; i < 3; i++) {
      caixa(x, y + i / 3, 1, 0.025, dark(base, 0.35));
      caixa(x + (((n >> (i * 3)) % 7) / 7) * 0.98, y + i / 3, 0.02, 1 / 3, dark(base, 0.35));
    } else if (id === 'azulejo') { caixa(x, y, 1, 0.035, light(base, 0.12)); caixa(x, y, 0.035, 1, light(base, 0.12)); }
    else if (id === 'concreto') { caixa(x, y, 1, 0.02, dark(base, 0.3)); caixa(x, y, 0.02, 1, dark(base, 0.3)); }
    else if (id === 'grama') for (let i = 0; i < 4; i++) caixa(x + ((n >> (i * 4)) % 10) / 11, y + ((n >> (i * 4 + 2)) % 10) / 11, 0.09, 0.05, light(base, 0.12));
    else if (id === 'carpete' && n % 3 === 0) caixa(x + 0.3, y + 0.4, 0.4, 0.05, light(base, 0.05));
  }
  // Passarelas: deque com um fio de luz nas bordas que dão para o vazio.
  const deque = new Set(passarela.map((q) => `${q.x},${q.y}`));
  const vao = new Set(portas.map(({ a, b: o }) => `${o.x},${o.y}>${a.x},${a.y}`));
  for (const q of passarela) {
    caixa(q.x - 0.01, q.y - 0.01, 1.02, 1.02, '#4a3f78');
    for (const i of [0.2, 0.5, 0.8]) caixa(q.x + 0.06, q.y + i, 0.88, 0.03, '#5b4e92');
    for (const [dx, dy, x, y, w, h] of [[1, 0, q.x + 0.93, q.y, 0.07, 1], [-1, 0, q.x, q.y, 0.07, 1], [0, 1, q.x, q.y + 0.93, 1, 0.07], [0, -1, q.x, q.y, 1, 0.07]] as const) {
      if (!deque.has(`${q.x + dx},${q.y + dy}`) && !vao.has(`${q.x},${q.y}>${q.x + dx},${q.y + dy}`)) caixa(x, y, w, h, '#a585ff');
    }
  }
  // Corredor: um fio de luz ao longo das duas paredes e uma faixa no meio mostram para onde ele vai.
  for (const e of espacos) {
    if (!e.corredor) continue;
    const deitado = e.w >= e.h, n = Math.max(e.w, e.h), larg = Math.min(e.w, e.h);
    const faixa = (de: number, ate: number, o: number, esp: number, f: string) => (deitado ? caixa(e.x + de, e.y + o, ate - de, esp, f) : caixa(e.x + o, e.y + de, esp, ate - de, f));
    for (const o of [0.16, larg - 0.23]) faixa(0.1, n - 0.1, o, 0.07, '#a585ff');
    for (let k = 0.5; k + 0.5 <= n; k += 1.5) faixa(k, k + 0.7, larg / 2 - 0.05, 0.1, '#7a6bb8');
  }
  // Rodapé de cada escritório: com mais de um, é o que separa os que se encostam em qualquer vista.
  if (espacos.length > 1) for (const e of espacos) {
    const c = dark(e.parede ?? layout.parede, 0.35);
    caixa(e.x, e.y, e.w, 0.1, c); caixa(e.x, e.y + e.h - 0.1, e.w, 0.1, c); caixa(e.x, e.y, 0.1, e.h, c); caixa(e.x + e.w - 0.1, e.y, 0.1, e.h, c);
  }
  // Soleira das portas: uma faixa clara no lugar da parede.
  for (const { a, b: o } of portas) {
    const x = Math.max(a.x, o.x), y = Math.max(a.y, o.y);
    if (a.x !== o.x) caixa(x - 0.12, a.y, 0.24, 1, '#a585ff'); else caixa(a.x, y - 0.12, 1, 0.24, '#a585ff');
  }
  // Área de cada equipe: um halo da cor dela embaixo das mesas. As bordas macias são camadas, sem desfoque.
  for (const t of times) {
    g.globalAlpha = 0.085;
    for (const e of [0.42, 0.32, 0.22, 0.12]) { g.beginPath(); g.roundRect(t.x - e, t.y - e, t.w + 2 * e, t.h + 2 * e, e); g.fillStyle = t.cor; g.fill(); }
    g.globalAlpha = 1;
  }
  // Tapetes, em cima do halo.
  for (const i of layout.itens) {
    if (i.tipo !== 'tapete') continue;
    const r = footprint(i);
    const c = i.cor ?? FURNITURE.tapete.cores[0]!;
    if (i.modelo === 'redondo') {
      for (const [q, f] of [[1, dark(c, 0.15)], [0.9, c], [0.62, light(c, 0.1)], [0.54, c]] as const) { g.beginPath(); g.arc(r.x + r.w / 2, r.y + r.h / 2, (Math.min(r.w, r.h) / 2) * q, 0, 2 * Math.PI); g.fillStyle = f; g.fill(); }
    } else for (const [m, f] of [[0.05, dark(c, 0.18)], [0.16, light(c, 0.12)], [0.24, c]] as const) caixa(r.x + m, r.y + m, r.w - 2 * m, r.h - 2 * m, f);
  }
  // Sombra de contato dos móveis.
  g.fillStyle = '#06050e';
  for (const i of layout.itens) {
    const s = FURNITURE[i.tipo];
    if (s.plano) continue;
    for (const p of s.partes) {
      if (p.anda && !isBig(i)) continue;
      const r = i.rot % 2 ? footprint(i) : { x: i.x + p.x, y: i.y + p.y, w: p.w, h: p.h };
      if (!vista(r.x - 0.2, r.y - 0.2, r.w + 0.4, r.h + 0.4)) continue;
      g.globalAlpha = 0.13;
      for (const e of [0.13, 0.07, 0.01, -0.05]) { g.beginPath(); g.roundRect(r.x + 0.02 - e, r.y + 0.06 - e, r.w + 2 * e, r.h + 2 * e, Math.max(0.02, e)); g.fill(); }
      g.globalAlpha = 1;
    }
  }
  // Luz de cima, suave, no meio de cada escritório.
  for (const e of espacos) {
    if (!vista(e.x, e.y, e.w, e.h)) continue;
    const mx = e.x + e.w / 2, my = e.y + e.h / 2;
    const lg = g.createRadialGradient(mx, my, 0, mx, my, (e.w + e.h) * 0.52);
    lg.addColorStop(0, 'rgba(180,165,255,.10)'); lg.addColorStop(0.6, 'rgba(180,165,255,0)'); lg.addColorStop(1, 'rgba(0,0,0,.28)');
    caixa(e.x, e.y, e.w, e.h, lg);
  }
}

/** Piso pronto, visto de cima. Muda só com a planta e as cores das equipes. */
let piso: { layout: OfficeLayout; times: AreaDeEquipe[]; el: HTMLCanvasElement; t: number; /** O piso em tamanhos menores, para quando a planta está longe. */ menores: { el: HTMLCanvasElement; t: number }[] } | undefined;
function pisoPronto(layout: OfficeLayout, times: AreaDeEquipe[]) {
  if (!piso || piso.layout !== layout || piso.times !== times) {
    const t = Math.max(8, Math.min(64, Math.floor(4096 / Math.max(layout.largura, layout.altura))));
    const el = piso?.el ?? document.createElement('canvas');
    el.width = layout.largura * t;
    el.height = layout.altura * t;
    const g = el.getContext('2d')!;
    g.scale(t, t);
    pintaPiso(g, layout, times);
    const menores = piso?.menores ?? [];
    let de = el;
    for (let i = 0, q = t / 2; i < 2; i++, q /= 2) {
      const m = menores[i] ??= { el: document.createElement('canvas'), t: q };
      m.t = q;
      m.el.width = Math.ceil(layout.largura * q);
      m.el.height = Math.ceil(layout.altura * q);
      m.el.getContext('2d')!.drawImage(de, 0, 0, layout.largura * q, layout.altura * q);
      de = m.el;
    }
    piso = { layout, times, el, t, menores };
  }
  return piso;
}

// ---------------------------------------------------------------------------------- paredes

const CEU: Record<Weather, [string, string]> = { limpo: ['#5fb0ff', '#bfe2ff'], nublado: ['#7d8ba1', '#b9c3d1'], chuva: ['#4b5870', '#7f8ea6'], neve: ['#93a5bf', '#dfe8f3'] };

/** Dois polígonos convexos se cobrem? Encostar não conta. */
function overlap(a: P2[], b: P2[]): boolean {
  for (const l of [a, b]) for (let i = 0; i < l.length; i++) {
    const p = l[i]!, q = l[(i + 1) % l.length]!;
    const nx = q[1] - p[1], ny = p[0] - q[0];
    const m = Math.hypot(nx, ny);
    if (m < 1e-6) continue;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, y] of a) { const v = (x * nx + y * ny) / m; if (v < a0) a0 = v; if (v > a1) a1 = v; }
    for (const [x, y] of b) { const v = (x * nx + y * ny) / m; if (v < b0) b0 = v; if (v > b1) b1 = v; }
    if (a1 <= b0 + 1 || b1 <= a0 + 1) return false;
  }
  return true;
}

type Trecho = { tipo: 'parede' | 'vidro' | 'porta'; de: number; ate: number };
export interface Wall { id: string; lado: 'x' | 'y'; cor: string; at: (u: number, z: number) => P2; prof: (u: number) => number; trechos: Trecho[] }
/** Altura da divisória de vidro. */
const VIDRO = 1.45;

/**
 * As paredes do fundo de cada escritório na vista atual. O pedaço que esconderia outro escritório ou uma passarela vira
 * divisória de vidro, e onde há porta fica o vão.
 */
export function wallsOf(layout: OfficeLayout, view: View): Wall[] {
  const W = layout.largura, H = layout.altura;
  const { portas, passarela } = passages(layout);
  const gira = (r: Rect) => spinRect(r, W, H, view.rot);
  const chao = (r: Rect): P2[] => [raw(view, r.x, r.y, 0), raw(view, r.x + r.w, r.y, 0), raw(view, r.x + r.w, r.y + r.h, 0), raw(view, r.x, r.y + r.h, 0)];
  const espacos = spacesOf(layout);
  const chaos = [...espacos.map((e) => ({ id: e.id, p: chao(gira(e)) })), ...passarela.map((q) => ({ id: '', p: chao(gira({ ...q, w: 1, h: 1 })) }))];
  // Portas na planta girada: "eixo|linha|quadrado".
  const vaos = new Set(portas.map(({ a, b }) => {
    const p = gira({ ...a, w: 1, h: 1 }), q = gira({ ...b, w: 1, h: 1 });
    return p.y !== q.y ? `x|${Math.max(p.y, q.y)}|${p.x}` : `y|${Math.max(p.x, q.x)}|${p.y}`;
  }));
  return espacos.flatMap((e) => {
    const r = gira(e);
    const cor = light(e.parede ?? layout.parede, 0.05);
    return (['y', 'x'] as const).filter((l) => l === 'x' || (!view.flat && view.fi > 0)).map((lado): Wall => {
      const n = lado === 'x' ? r.w : r.h;
      const at = (u: number, z: number): P2 => (lado === 'x' ? raw(view, r.x + u, r.y, z) : raw(view, r.x, r.y + u, z));
      const inteira = [at(0, 0), at(n, 0), at(n, WALL), at(0, WALL)];
      const outros = chaos.filter((o) => o.id !== e.id && overlap(inteira, o.p));
      const trechos: Trecho[] = [];
      for (let u = 0; u < n; u++) {
        const quad = [at(u, 0), at(u + 1, 0), at(u + 1, WALL), at(u, WALL)];
        const tipo = vaos.has(lado === 'x' ? `x|${r.y}|${r.x + u}` : `y|${r.x}|${r.y + u}`) ? 'porta' : outros.some((o) => overlap(quad, o.p)) ? 'vidro' : 'parede';
        const t = trechos.at(-1);
        if (t?.tipo === tipo) t.ate = u + 1; else trechos.push({ tipo, de: u, ate: u + 1 });
      }
      // Um toco de parede cheia entre vidros fica melhor de vidro também.
      for (const t of trechos) if (t.tipo === 'parede' && t.ate - t.de < 3 && (t.ate - t.de < n || e.corredor)) t.tipo = 'vidro';
      // A parede que olha para a direita pega menos luz; quase de frente, clareia.
      const vira = lado === 'y' ? Math.min(1, Math.cos((view.fi * Math.PI) / 180) * Math.SQRT2) : 0;
      return { id: `${e.id}|${lado}`, lado, cor: dark(cor, 0.25 * vira), at, trechos, prof: (u) => (lado === 'x' ? rawDepth(view, r.x + u + 0.5, r.y) : rawDepth(view, r.x, r.y + u + 0.5)) };
    });
  });
}

/** Onde ficam as janelas de um trecho de parede com `n` quadrados. */
export const janelas = (n: number): number[] => Array.from({ length: Math.max(0, Math.floor((n - 0.6) / 3)) }, (_, i) => 0.9 + i * 3 + ((n - 0.6) % 3) / 2 - 0.3);

const LUZES = ['#ff5a5f', '#ffd23f', '#3ddc84', '#5aa9ff', '#c77dff'];
const FESTA_COR: Record<HolidayId, string[]> = {
  anoNovo: ['#ffd23f', '#f5f0dc', '#c9a24a'], namorados: ['#ff5a7a', '#ff9ab0', '#e2365c'], junina: ['#ff5a5f', '#ffd23f', '#3ddc84', '#5aa9ff', '#ff9a3d'], halloween: ['#ff8a1f', '#7c4dff', '#ff8a1f'], natal: LUZES,
};
const ESTACAO_COR: Record<Season, string[]> = { primavera: ['#ff9ac1', '#fff', '#ffd23f'], verao: ['#ffd23f', '#ff9a3d', '#5ad1e8'], outono: ['#d9772b', '#b5492a', '#e0a93b'], inverno: ['#cfe6ff', '#fff', '#9cc4f0'] };

/** O fio de enfeites preso no alto da parede: onde fica cada peça e a cor dela. */
export function enfeites(n: number, dia: OfficeDay): { tipo: string; pecas: { u: number; z: number; cor: string }[]; cai: (u: number) => number } | undefined {
  const tipo = dia.ocasiao ? 'ocasiao' : dia.feriado ?? dia.estacao;
  if (!tipo) return undefined;
  const cores = dia.ocasiao ? ['#a585ff', '#ffd23f', '#ff9ac1', '#5ad1e8'] : dia.feriado ? FESTA_COR[dia.feriado] : ESTACAO_COR[dia.estacao!];
  const passo = dia.ocasiao || dia.feriado ? 0.42 : 0.9;
  const cai = (u: number) => 2.36 - Math.sin(((u % 3) / 3) * Math.PI) * 0.2;
  return { tipo, cai, pecas: Array.from({ length: Math.max(0, Math.floor((n - 0.3) / passo)) }, (_, i) => ({ u: 0.25 + i * passo, z: cai(0.25 + i * passo), cor: cores[i % cores.length]! })) };
}

const CORACAO = 'M0 9C-7 4-5-1-2.4-1C-1 -1 0 .6 0 1.4C0 .6 1 -1 2.4-1C5-1 7 4 0 9Z', FOLHA = 'M0 0C4 2 4 7 0 10C-4 7-4 2 0 0Z', MORCEGO = 'M0 3C-3-1-8 0-9 4C-6 3-5 4-4 6C-2 5-1 6 0 8C1 6 2 5 4 6C5 4 6 3 9 4C8 0 3-1 0 3Z', BANDEIRA = 'M-4.5 0H4.5V10L0 6.5L-4.5 10Z';
const guardados = new Map<string, Path2D>();
const caminho = (d: string) => { let p = guardados.get(d); if (!p) guardados.set(d, p = new Path2D(d)); return p; };
const bola = (g: G, x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill(); };

function pintaEnfeites(g: G, n: number, at: Wall['at'], dia: OfficeDay): void {
  const f = enfeites(n, dia);
  if (!f) return;
  g.beginPath();
  for (let i = 0; i <= Math.ceil(n * 4); i++) { const u = Math.min(n, i / 4), [x, y] = at(u, f.cai(u)); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
  g.strokeStyle = f.tipo === 'natal' ? '#2f7a4f' : '#8b8fa3';
  g.lineWidth = f.tipo === 'natal' ? 3 : 1;
  g.stroke();
  f.pecas.forEach(({ u, z, cor }, i) => {
    const [x, y] = at(u, z);
    g.save();
    g.translate(x, y);
    g.fillStyle = cor;
    if (f.tipo === 'junina' || f.tipo === 'ocasiao' || f.tipo === 'anoNovo') g.fill(caminho(BANDEIRA));
    else if (f.tipo === 'namorados') g.fill(caminho(CORACAO));
    else if (f.tipo === 'halloween') {
      if (i % 3 === 1) { g.fillStyle = '#6a55b0'; g.fill(caminho(MORCEGO)); } else { g.beginPath(); g.ellipse(0, 5, 5, 4.2, 0, 0, 2 * Math.PI); g.fill(); g.fillStyle = '#2a1600'; g.fill(caminho('M-2.6 4L-1.4 5H-3.2ZM2.6 4L1.4 5H3.2ZM-2.6 6.6H2.6L1.4 7.8H-1.4Z')); }
    } else if (f.tipo === 'primavera') {
      for (let r = 0; r < 5; r++) { const a = (r * 72 * Math.PI) / 180; g.beginPath(); g.ellipse(Math.sin(a) * 2.6, 4 - Math.cos(a) * 2.6, 1.5, 2.7, a, 0, 2 * Math.PI); g.fill(); }
      g.fillStyle = '#efb428'; bola(g, 0, 4, 1.4);
    } else if (f.tipo === 'outono') { g.rotate(((((i * 47) % 60) - 30) * Math.PI) / 180); g.fill(caminho(FOLHA)); }
    else if (f.tipo === 'inverno') { g.strokeStyle = cor; g.lineWidth = 1.1; g.beginPath(); for (const r of [0, 60, 120]) { const a = (r * Math.PI) / 180; g.moveTo(Math.sin(a) * 3.6, 5 - Math.cos(a) * 3.6); g.lineTo(-Math.sin(a) * 3.6, 5 + Math.cos(a) * 3.6); } g.stroke(); }
    else bola(g, 0, 4, 2.6);
    g.restore();
  });
}

/** Um trecho de parede cheia, com janelas a cada três quadrados. */
function pintaParede(g: G, n: number, cor: string, at: Wall['at'], c: Cena, longe: boolean): void {
  const quad = (u0: number, z0: number, u1: number, z1: number, f: string | CanvasGradient, o = 1) => { poli(g, [at(u0, z0), at(u1, z0), at(u1, z1), at(u0, z1)], f, o); };
  const noite = 1 - c.luz;
  quad(0, 0, n, WALL, cor);
  quad(0, 0, n, 0.14, dark(cor, 0.35));
  quad(0, WALL - 0.06, n, WALL, light(cor, 0.22));
  quad(0, 0.14, n, 0.17, '#7c4dff', 0.55);
  const [c0, c1] = CEU[c.tempo];
  const topo = mix(c0, '#0b1030', noite * 0.88);
  const baixo = mix(mix(c1, '#ff9a62', c.luz > 0 && c.luz < 1 ? 0.55 : 0), '#1c2350', noite * 0.85);
  const predio = mix('#5a6684', '#0e1230', noite * 0.8), moldura = light(cor, 0.28);
  janelas(n).forEach((u, i) => {
    quad(u - 0.06, 1.02, u + 1.86, 2.16, moldura);
    const cantos = [at(u, 1.08), at(u + 1.8, 1.08), at(u + 1.8, 2.1), at(u, 2.1)];
    const x0 = Math.min(...cantos.map((q) => q[0])), x1 = Math.max(...cantos.map((q) => q[0])), y0 = Math.min(...cantos.map((q) => q[1])), y1 = Math.max(...cantos.map((q) => q[1]));
    const ceu = g.createLinearGradient(0, y0, 0, y1);
    ceu.addColorStop(0, topo); ceu.addColorStop(1, baixo);
    poli(g, cantos, ceu);
    if (noite > 0.6 && !longe) { g.fillStyle = '#fff'; g.globalAlpha = 0.75; for (const [x, z] of [[0.3, 1.9], [0.7, 1.74], [1.2, 1.96], [1.56, 1.8]] as const) { const q = at(u + x, z); bola(g, q[0], q[1], 1); } g.globalAlpha = 1; }
    [0.1, 0.42, 0.7, 1.05, 1.42].forEach((x, k) => {
      const alt = 1.08 + [0.34, 0.52, 0.26, 0.6, 0.4][(k + i) % 5]!;
      quad(u + x, 1.08, u + x + 0.28, alt, predio, 0.75);
      if (noite > 0.4 && !longe) quad(u + x + 0.08, alt - 0.14, u + x + 0.14, alt - 0.08, '#ffd98a', 0.9);
    });
    const br = g.createLinearGradient(x0, y0, x1, y1);
    br.addColorStop(0, 'rgba(255,255,255,.28)'); br.addColorStop(0.45, 'rgba(255,255,255,0)');
    poli(g, cantos, br);
    quad(u + 0.87, 1.08, u + 0.93, 2.1, moldura);
    quad(u - 0.1, 0.96, u + 1.9, 1.04, light(cor, 0.36));
  });
  pintaEnfeites(g, n, at, c.dia);
}
function poli(g: G, pts: readonly P2[], f: string | CanvasGradient, o = 1): void {
  g.beginPath();
  pts.forEach(([x, y], i) => { if (i) g.lineTo(x, y); else g.moveTo(x, y); });
  g.closePath();
  g.fillStyle = f;
  if (o !== 1) g.globalAlpha = o;
  g.fill();
  if (o !== 1) g.globalAlpha = 1;
}

/** As divisórias de vidro e os batentes das portas, um quadrado por fatia. */
function vidros(paredes: Wall[]): Fatia[] {
  const out: Fatia[] = [];
  for (const w of paredes) for (const t of w.trechos) {
    if (t.tipo === 'parede') continue;
    for (let u = t.de; u < t.ate; u++) {
      const ini = u === t.de, fim = u === t.ate - 1;
      if (t.tipo === 'porta' && !ini && !fim) continue;
      const quad = (a: number, z0: number, c: number, z1: number, f: string, o?: number): Shape => ({ d: `M${[w.at(u + a, z0), w.at(u + c, z0), w.at(u + c, z1), w.at(u + a, z1)].map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`, f, ...(o ? { o } : {}) });
      const shapes = t.tipo === 'porta' ? [...(ini ? [quad(0, 0, 0.09, VIDRO, '#a585ff')] : []), ...(fim ? [quad(0.91, 0, 1, VIDRO, '#a585ff')] : [])] : [
        quad(0, 0, 1, 0.16, dark(w.cor, 0.1)), quad(0, 0.16, 1, VIDRO, '#b9c6ff', 0.09), quad(0.12, 0.3, 0.34, VIDRO - 0.12, '#ffffff', 0.05), quad(0, VIDRO - 0.06, 1, VIDRO, light(w.cor, 0.35)),
        ...(u % 2 === 0 || ini ? [quad(0, 0.16, 0.05, VIDRO, light(w.cor, 0.25))] : []), ...(fim ? [quad(0.95, 0.16, 1, VIDRO, light(w.cor, 0.25))] : []),
      ];
      const x = Math.min(w.at(u, 0)[0], w.at(u + 1, 0)[0]) - 1, y = Math.min(w.at(u, VIDRO)[1], w.at(u + 1, VIDRO)[1]) - 1;
      out.push({ left: 0, top: 0, x, y, x1: Math.max(w.at(u, 0)[0], w.at(u + 1, 0)[0]) + 1, y1: Math.max(w.at(u, 0)[1], w.at(u + 1, 0)[1]) + 1, z: zIndex(w.prof(u)), shapes });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------- cena

/** Um móvel e o que ele mostra agora. */
export interface Movel { item: OfficeItem; tela?: string; equipe?: string; ligado?: boolean; escolhido?: boolean; ruim?: boolean; fantasma?: boolean }
interface Fatia { left: number; top: number; /** Caixa na tela do mundo. */ x: number; y: number; x1: number; y1: number; z: number; shapes: Shape[]; movel?: Movel }
export interface Cena {
  /** Workflows em andamento, no piso. */
  trilhos?: readonly Trilho[];
  layout: OfficeLayout; view: View; times: AreaDeEquipe[]; moveis: Movel[]; dia: OfficeDay; luz: number; tempo: Weather; grade: boolean;
  fatias: Fatia[]; paredes: Wall[];
}

export function montaCena(c: Omit<Cena, 'fatias' | 'paredes'>): Cena {
  const paredes = wallsOf(c.layout, c.view);
  const fatias = vidros(paredes);
  for (const m of c.moveis) {
    const { item } = m;
    const at = placeSprite(c.view, item);
    for (const s of sprite(item.tipo, at.rot, c.view.flat, { cor: item.cor ?? FURNITURE[item.tipo].cores[0]!, modelo: item.modelo, tela: m.tela, equipe: m.equipe, ligado: m.ligado }, c.view.fi)) {
      const x = at.left + s.x, y = at.top + s.y;
      fatias.push({ left: at.left, top: at.top, x, y, x1: x + s.w, y1: y + s.h, z: zIndex(at.depth + s.depth), shapes: s.shapes, movel: m });
    }
  }
  fatias.sort((a, b) => a.z - b.z);
  return { ...c, paredes, fatias };
}

const formas = new WeakMap<Shape, Path2D>();
const forma = (s: Shape) => { let p = formas.get(s); if (!p) formas.set(s, p = new Path2D(s.d)); return p; };
const acesas = new Map<string, string>();
/** Partes acesas (telas, luzes): 12% mais claras. */
function acende(c: string): string {
  let r = acesas.get(c);
  if (!r) { const n = parseInt(c.slice(1, 7), 16); acesas.set(c, r = `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * 1.12))).join(',')})`); }
  return r;
}
/** `pouco`: formas com área menor que isto não são desenhadas. `opaco`: nem as mais transparentes que isto. */
function pintaFatia(g: G, f: Fatia, sy: number, alfa: number, pouco: number, opaco = 0): void {
  g.translate(f.left, f.top + sy);
  for (const s of f.shapes) {
    if ((s.a !== undefined && s.a < pouco) || (opaco && (s.o ?? 1) < opaco)) continue;
    const p = forma(s);
    g.globalAlpha = (s.o ?? 1) * alfa;
    g.fillStyle = s.g ? acende(s.f) : s.f;
    g.fill(p);
  }
  g.globalAlpha = 1;
  g.translate(-f.left, -f.top - sy);
}

/** Área do mundo que o cenário ocupa, com a sombra. */
export function areaDaCena(v: View): Rect { const b = stageBounds(v); return { x: b.x - 60, y: b.y - 50, w: b.w + 120, h: b.h + 130 }; }

/** Móveis no meio de um pulinho: quanto cada um está fora do lugar, na tela do mundo. O cenário, o retalho na frente dos bonecos e quem está sentado leem daqui. */
export type Salto = ReadonlyMap<string, number>;
const alturaDe = (f: Fatia, salto?: Salto) => (salto?.size && f.movel ? salto.get(f.movel.item.id) ?? 0 : 0);

/** Pinta a parte `r` do mundo com `k` pixels por unidade. `rapido`: a câmera está girando. `salto` levanta os móveis clicados; `so`: repinta só essa parte. */
export function pintaCena(g: G, c: Cena, r: Rect, k: number, rapido: boolean, salto?: Salto, so?: Rect): void {
  const { layout, view } = c;
  const W = layout.largura, H = layout.altura;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.save();
  if (so) {
    // Em pixels inteiros: a borda do pedaço não aparece.
    const x = Math.max(0, Math.floor((so.x - r.x) * k) - 1), y = Math.max(0, Math.floor((so.y - r.y) * k) - 1);
    const x1 = Math.min(g.canvas.width, Math.ceil((so.x + so.w - r.x) * k) + 1), y1 = Math.min(g.canvas.height, Math.ceil((so.y + so.h - r.y) * k) + 1);
    if (x1 <= x || y1 <= y) { g.restore(); return; }
    g.beginPath(); g.rect(x, y, x1 - x, y1 - y); g.clip();
    g.clearRect(x, y, x1 - x, y1 - y);
    so = { x: r.x + x / k, y: r.y + y / k, w: (x1 - x) / k, h: (y1 - y) / k };
  } else g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  const v = so ?? r;
  const mundo = () => g.setTransform(k, 0, 0, k, -r.x * k, -r.y * k);
  mundo();
  // Laje de cada escritório e das passarelas, de trás para a frente: sombra no chão de fora e a espessura nos lados da câmera.
  const { passarela } = passages(layout);
  const chao = (e: Rect): P2[] => [project(view, e.x, e.y), project(view, e.x + e.w, e.y), project(view, e.x + e.w, e.y + e.h), project(view, e.x, e.y + e.h)];
  const lajes = [...spacesOf(layout).map((e) => ({ x: e.x, y: e.y, w: e.w, h: e.h, e: 12, cor: '#20202b' })), ...passarela.map((q) => ({ x: q.x, y: q.y, w: 1, h: 1, e: 7, cor: '#3b3266' }))]
    .map((e) => ({ ...e, v: spinRect(e, W, H, view.rot) })).sort((a, b) => rawDepth(view, a.v.x + a.v.w / 2, a.v.y + a.v.h / 2) - rawDepth(view, b.v.x + b.v.w / 2, b.v.y + b.v.h / 2));
  g.save();
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 40 * k; g.shadowOffsetY = 20 * k;
  g.beginPath();
  for (const e of lajes) { chao(e).forEach(([x, y], i) => { if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); }
  g.fillStyle = '#1a1a22';
  g.fill();
  g.restore();
  if (!view.flat) for (const { v, e, cor } of lajes) {
    const a = raw(view, v.x, v.y + v.h, 0), b = raw(view, v.x + v.w, v.y + v.h, 0), d = raw(view, v.x + v.w, v.y, 0);
    poli(g, [a, b, [b[0], b[1] + e], [a[0], a[1] + e]], cor);
    poli(g, [b, d, [d[0], d[1] + e], [b[0], b[1] + e]], dark(cor, 0.35));
  }
  // O chão da planta deitado na tela: três pontos dizem a transformação inteira.
  const o = project(view, 0, 0), ex = project(view, 1, 0), ey = project(view, 0, 1);
  const deita = () => g.transform(ex[0] - o[0], ex[1] - o[1], ey[0] - o[0], ey[1] - o[1], o[0], o[1]);
  const p = pisoPronto(layout, c.times);
  g.save();
  deita();
  if (!rapido && k * TW > p.t * 1.7) {
    // De perto o piso pronto ficaria borrado: pinta só os quadrados à vista.
    const cantos = [[v.x, v.y], [v.x + v.w, v.y], [v.x + v.w, v.y + v.h], [v.x, v.y + v.h]].map(([x, y]) => unproject(view, x!, y!));
    const x = Math.min(...cantos.map((q) => q.x)), y = Math.min(...cantos.map((q) => q.y));
    pintaPiso(g, layout, c.times, { x, y, w: Math.max(...cantos.map((q) => q.x)) - x, h: Math.max(...cantos.map((q) => q.y)) - y });
  } else {
    const q = [...p.menores].reverse().find((m) => m.t >= k * TW * 0.8) ?? p;
    g.scale(1 / q.t, 1 / q.t);
    g.drawImage(q.el, 0, 0);
  }
  g.restore();
  if (c.grade) {
    g.save(); deita(); g.beginPath();
    for (const e of spacesOf(layout)) { for (let i = 0; i <= e.w; i++) { g.moveTo(e.x + i, e.y); g.lineTo(e.x + i, e.y + e.h); } for (let i = 0; i <= e.h; i++) { g.moveTo(e.x, e.y + i); g.lineTo(e.x + e.w, e.y + i); } }
    g.restore(); g.strokeStyle = 'rgba(255,255,255,.09)'; g.lineWidth = 1; g.stroke();
  }
  if (c.trilhos?.length) pintaTrilhos(g, view, c.trilhos, deita);
  for (const w of c.paredes) for (const t of w.trechos) {
    if (t.tipo !== 'parede') continue;
    const cs = [w.at(t.de, 0), w.at(t.ate, 0), w.at(t.de, WALL), w.at(t.ate, WALL)];
    if (Math.min(...cs.map((q) => q[0])) > v.x + v.w || Math.max(...cs.map((q) => q[0])) < v.x || Math.min(...cs.map((q) => q[1])) > v.y + v.h || Math.max(...cs.map((q) => q[1])) < v.y) continue;
    pintaParede(g, t.ate - t.de, w.cor, (u, z) => w.at(t.de + u, z), c, k < 0.6);
  }
  // Contorno do que está escolhido, com problema ou sendo colocado.
  for (const m of c.moveis) if (m.escolhido || m.ruim || m.fantasma) {
    const pts = chao(footprint(m.item));
    poli(g, pts, m.ruim ? 'rgba(253,47,59,.22)' : 'rgba(124,77,255,.2)');
    g.strokeStyle = m.ruim ? '#ff6069' : '#a585ff'; g.lineWidth = 1.6; g.stroke();
  }
  const pouco = (rapido ? 2.2 : 0.4) / (k * k);
  for (const f of c.fatias) {
    const sy = alturaDe(f, salto);
    if (f.x > v.x + v.w || f.y + sy > v.y + v.h || f.x1 < v.x || f.y1 + sy < v.y) continue;
    pintaFatia(g, f, sy, f.movel?.fantasma ? 0.75 : 1, pouco);
  }
  g.restore();
}

/** A parte da tela em que duas cenas diferem, quando só mudou o que alguns móveis mostram. `undefined`: mudou mais que isso. */
export function mudou(a: Cena, b: Cena): Rect[] | undefined {
  if (a.view !== b.view || a.layout !== b.layout || a.times !== b.times || a.dia !== b.dia || a.luz !== b.luz || a.tempo !== b.tempo || a.grade || b.grade || a.trilhos !== b.trilhos || a.moveis.length !== b.moveis.length) return undefined;
  const ids = new Set<string>();
  for (let i = 0; i < a.moveis.length; i++) {
    const p = a.moveis[i]!, q = b.moveis[i]!;
    if (p.item !== q.item || p.fantasma || q.fantasma) return undefined;
    if (p.tela !== q.tela || p.equipe !== q.equipe || p.ligado !== q.ligado) ids.add(p.item.id);
  }
  return ids.size > 12 ? undefined : [...ids].map((id) => areaDoMovel(id, a, b));
}
/** Onde um móvel aparece na tela do mundo. */
export function areaDoMovel(id: string, ...cenas: Cena[]): Rect {
  let x = Infinity, y = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of cenas) for (const f of c.fatias) if (f.movel?.item.id === id) { x = Math.min(x, f.x); y = Math.min(y, f.y); x1 = Math.max(x1, f.x1); y1 = Math.max(y1, f.y1); }
  return { x, y, w: Math.max(0, x1 - x), h: Math.max(0, y1 - y) };
}

/** Retalho com o que está na frente de quem está em (sx, sy), na profundidade `z`. `cx`..`ch` é a caixa em volta do boneco. */
export function tapa(el: HTMLCanvasElement, c: Cena, sx: number, sy: number, z: number, k: number, caixa: Rect, salto?: Salto): void {
  const x = sx + caixa.x, y = sy + caixa.y, x1 = x + caixa.w, y1 = y + caixa.h;
  const frente = c.fatias.filter((f) => f.z > z && f.x < x1 && f.x1 > x && f.y + alturaDe(f, salto) < y1 && f.y1 + alturaDe(f, salto) > y);
  if (!frente.length) { if (el.style.display !== 'none') el.style.display = 'none'; return; }
  const w = Math.ceil(caixa.w * k), h = Math.ceil(caixa.h * k);
  const g = el.getContext('2d')!;
  if (el.width !== w || el.height !== h) { el.width = w; el.height = h; } else { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); }
  if (el.style.display) el.style.display = '';
  g.setTransform(w / caixa.w, 0, 0, h / caixa.h, (-x * w) / caixa.w, (-y * h) / caixa.h);
  const pouco = 0.8 / (k * k);
  // O vidro não cobre ninguém: já está pintado no cenário.
  for (const f of frente) pintaFatia(g, f, alturaDe(f, salto), 1, pouco, 0.6);
}

/** O móvel sob um ponto do mundo, do mais perto para o mais longe. Tapetes só na edição. */
export function movelEm(g: G, c: Cena, x: number, y: number, chao: { x: number; y: number }, tapetes: boolean): OfficeItem | undefined {
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = c.fatias.length - 1; i >= 0; i--) {
    const f = c.fatias[i]!;
    if (!f.movel || f.movel.fantasma || x < f.x || y < f.y || x > f.x1 || y > f.y1) continue;
    if (f.shapes.some((s) => g.isPointInPath(forma(s), x - f.left, y - f.top))) return f.movel.item;
  }
  if (!tapetes) return undefined;
  return c.layout.itens.findLast((i) => { if (i.tipo !== 'tapete') return false; const r = footprint(i); return chao.x >= r.x && chao.y >= r.y && chao.x < r.x + r.w && chao.y < r.y + r.h; });
}
