// O trilho de um workflow, pintado no piso junto do cenário (os móveis da frente o cobrem), e o carrinho que leva o trabalho por ele.

import { type AgentKey, type FlowStepState, type OfficeFlow } from '../../../../shared/office';
import type { FlowRoute } from '../../../../shared/office-flow';
import type { Rect } from '../../../../shared/office-layout';
import { depthOf, light, project, zIndex, type View } from '@/lib/office-iso';
import { tapa, type Cena, type Salto } from './cena';

export const FLOW_COR: Record<FlowStepState, string> = { falta: '#5d5a6e', fila: '#5ab4ff', fazendo: '#a585ff', espera: '#ff9412', feito: '#31cf76', pulado: '#5d5a6e', erro: '#ff6069' };

export interface Trilho {
  /** Conversa da execução. */
  id: string;
  nome: string;
  titulo: string;
  cor: string;
  atual: number;
  total: number;
  estado: OfficeFlow['estado'];
  rota: FlowRoute;
  /** Lugar na fila do agente do passo da vez (2 é o primeiro a esperar). */
  fila?: number;
  /** Carrinhos que já estão nessa mesa: este para atrás deles. */
  atras?: number;
  /** Por que ele espera. */
  porque?: string;
  /** Só mostra por onde o workflow passaria: sem carrinho. */
  previa?: boolean;
}

type P = { x: number; y: number };
/** Linha com as quinas arredondadas. */
function risca(g: CanvasRenderingContext2D, ps: readonly P[]): void {
  g.beginPath();
  g.moveTo(ps[0]!.x, ps[0]!.y);
  for (let i = 1; i < ps.length - 1; i++) g.arcTo(ps[i]!.x, ps[i]!.y, ps[i + 1]!.x, ps[i + 1]!.y, 0.4);
  g.lineTo(ps.at(-1)!.x, ps.at(-1)!.y);
  g.stroke();
}
/** Setas ao longo do trecho: para que lado o trabalho anda. */
function setas(g: CanvasRenderingContext2D, ps: readonly P[]): void {
  let falta = 0.9;
  g.beginPath();
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1]!, b = ps[i]!, d = Math.hypot(b.x - a.x, b.y - a.y);
    if (!d) continue;
    const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
    for (; falta < d - 0.1; falta += 1.1) {
      const x = a.x + ux * falta, y = a.y + uy * falta, r = 0.1;
      g.moveTo(x - ux * r - uy * r, y - uy * r + ux * r);
      g.lineTo(x + ux * r * 0.6, y + uy * r * 0.6);
      g.lineTo(x - ux * r + uy * r, y - uy * r - ux * r);
    }
    falta -= d;
  }
  g.stroke();
}

const junto = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y) < 0.05;

/** `deita` põe o pincel em quadrados do piso; fora dele, em pixels do mundo. */
export function pintaTrilhos(g: CanvasRenderingContext2D, view: View, trilhos: readonly Trilho[], deita: () => void): void {
  for (const t of trilhos) {
    const { paradas, trechos } = t.rota;
    g.save();
    deita();
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = 'rgba(10,8,20,.6)'; g.lineWidth = 0.4;
    for (const l of trechos) risca(g, l.pontos);
    // O que falta é um fio apagado; por onde o trabalho já passou, aceso.
    for (const feito of [false, true]) for (const l of trechos) {
      if (l.feito !== feito) continue;
      const aceso = feito || t.previa;
      g.globalAlpha = aceso ? 0.95 : 0.34; g.strokeStyle = t.cor; g.lineWidth = 0.24;
      risca(g, l.pontos);
      g.globalAlpha = aceso ? 0.9 : 0.7; g.strokeStyle = aceso ? '#191427' : light(t.cor, 0.4); g.lineWidth = 0.055;
      // Ida e volta pelo mesmo caminho, as duas por fazer: só as setas da primeira, senão elas se cruzam.
      if (aceso || !trechos.some((o) => !o.feito && o.de < l.de && junto(o.pontos[0]!, l.pontos.at(-1)!) && junto(o.pontos.at(-1)!, l.pontos[0]!))) setas(g, l.pontos);
    }
    g.globalAlpha = 1;
    for (const p of paradas) {
      const cheio = p.estado !== 'falta' && p.estado !== 'pulado';
      g.beginPath(); g.arc(p.x, p.y, 0.44, 0, 2 * Math.PI);
      g.fillStyle = cheio ? FLOW_COR[p.estado] : '#1b1828'; g.fill();
      g.strokeStyle = cheio ? '#1b1828' : t.cor; g.lineWidth = 0.07; g.stroke();
    }
    g.restore();
    // Os números ficam em pé em qualquer ângulo.
    g.save();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const o = project(view, 0, 0), raioY = 0.44 * Math.hypot(project(view, 1, 0)[1] - o[1], project(view, 0, 1)[1] - o[1]);
    for (const p of paradas) {
      const [x, y] = project(view, p.x, p.y), txt = String(p.vez + 1);
      g.font = `800 ${txt.length > 1 ? 12 : 15}px sans-serif`;
      g.fillStyle = p.estado === 'falta' ? '#fff' : p.estado === 'pulado' ? '#8d8a9c' : '#120c22';
      g.fillText(txt, x, y + 0.5);
      // Os outros passos do mesmo agente, pequenos embaixo: verde é o que já foi.
      const outros = p.passos.filter((i) => i !== p.vez), L = 15;
      g.font = '800 9px sans-serif';
      outros.forEach((i, k) => {
        const cx = x + (k - (outros.length - 1) / 2) * (L + 2), cy = y + raioY + 6, foi = i < p.vez;
        g.beginPath(); g.roundRect(cx - L / 2, cy - 6.5, L, 13, 6.5);
        g.fillStyle = foi ? FLOW_COR.feito : '#1b1828'; g.fill();
        g.strokeStyle = foi ? '#1b1828' : t.cor; g.lineWidth = 1.4; g.stroke();
        g.fillStyle = foi ? '#120c22' : '#d9d6e6'; g.fillText(String(i + 1), cx, cy + 0.5);
      });
    }
    g.restore();
  }
}

const RECUO = 0.95;
/** O pedaço de um caminho entre `de` e `ate`, medidos a partir do fim. */
function fatia(ps: readonly P[], de: number, ate: number): P[] {
  const total = ps.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - ps[i]!.x, p.y - ps[i]!.y), 0);
  // Num trecho curto, o carrinho sai um pouco da parada anterior mesmo assim.
  const a = Math.max(0, total - de), b = Math.max(Math.min(total, 0.4), total - ate), out: P[] = [];
  let anda = 0;
  for (let i = 1; i < ps.length; i++) {
    const p = ps[i - 1]!, q = ps[i]!, d = Math.hypot(q.x - p.x, q.y - p.y), em = (s: number) => ({ x: p.x + ((q.x - p.x) * (s - anda)) / d, y: p.y + ((q.y - p.y) * (s - anda)) / d });
    if (d) { if (a >= anda && a < anda + d) out.push(em(a)); if (b > anda && b <= anda + d) { out.push(em(b)); break; } if (anda + d > a) out.push({ x: q.x, y: q.y }); }
    anda += d;
  }
  return out;
}

interface Carro { x: number; y: number; passo: number; /** Distância da parada em que ele espera a vez. */ recuo: number; path: P[]; /** De quem é a parada: ele estaciona do outro lado, sem cobrir o número. */ cadeira?: P; /** Onde sentam os agentes do workflow. */ gente: P[]; /** 0 em cima do trilho, 1 estacionado. */ lado: number; vira: number; el?: HTMLElement | null; tapa?: HTMLCanvasElement | null; onde?: string; cena?: Cena }
export const CAIXA_CARRO: Rect = { x: -24, y: -46, w: 48, h: 52 };
const VEL = 3;
/** Onde ele estaciona em volta da parada, em pixels do mundo: ao lado ou atrás, nunca na frente do número. */
const AO_LADO = 45, ATRAS = 34;
/** A vaga mais longe dos agentes e das placas de nome nesta vista; empatadas, a do lado oposto de quem senta ali. */
function estaciona(view: View, [x, y]: readonly [number, number], cadeira: P, gente: readonly P[]): [number, number] {
  const foge = project(view, cadeira.x, cadeira.y)[0] > x + 1 ? -1 : 1;
  const corpos = gente.map((q) => project(view, q.x, q.y));
  let melhor: [number, number] = [0, 0], livre = -1;
  for (const [dx, dy] of [[foge * AO_LADO, 0], [0, -ATRAS], [-foge * AO_LADO, 0]] as const) {
    const d = Math.min(1, ...corpos.map(([cx, cy]) => { const h = Math.abs(x + dx - cx), v = y + dy - cy; const coberto = Math.min(1, Math.max(0, 54 - h) / 44) * Math.max(0, 1 - Math.max(0, Math.abs(v + 35) - 12) / 20); return Math.min(Math.hypot(h, v) / 40, 1 - coberto); }));
    if (d > livre + 0.02) { livre = d; melhor = [dx, dy]; }
  }
  return melhor;
}

/** Os carrinhos na planta. Como os bonecos, a posição vai direto para o elemento, fora do React. */
export class Carros {
  private carros = new Map<string, Carro>();
  constructor(private crew: { view: View; cena?: Cena; k: number; salto: Salto; acorda: () => void }) {}

  private de(id: string): Carro { let c = this.carros.get(id); if (!c) this.carros.set(id, c = { x: NaN, y: 0, passo: -1, recuo: 0, path: [], vira: 1, gente: [], lado: 0 }); return c; }
  attach(id: string, parte: 'el' | 'tapa', el: HTMLElement | null): void {
    if (!el && !this.carros.has(id)) return;
    const c = this.de(id);
    if (parte === 'el') c.el = el; else c.tapa = el as HTMLCanvasElement | null;
    if (!c.el && !c.tapa) this.carros.delete(id);
  }

  /** Leva cada carrinho à parada do passo da vez. `direto`: sem andar (modo calmo, planta mudada). */
  manda(trilhos: readonly Trilho[], direto: boolean): void {
    for (const t of trilhos) {
      if (t.previa) continue;
      const c = this.de(t.id);
      // Passo pulado não tem parada: o carrinho espera na última.
      let i = t.atual;
      while (i > 0 && !t.rota.paradas.some((p) => p.passos.includes(i))) i--;
      const p = t.rota.paradas.find((q) => q.passos.includes(i));
      if (!p) { c.x = NaN; c.path = []; continue; }
      // Com outro carrinho na mesa, ele para antes, atrás de quem chegou primeiro, e depois anda o resto.
      const chega = t.rota.trechos.findLast((l) => l.para === i), recuo = t.atras && chega ? RECUO * t.atras : 0;
      const nova = Number.isNaN(c.x), trechos = i > c.passo ? t.rota.trechos.filter((l) => l.de >= c.passo && l.para <= i) : [];
      const sai = trechos[0]?.pontos[0], de = c.path.at(-1) ?? c;
      if (!nova && !direto && sai && Math.hypot(sai.x - de.x, sai.y - de.y) < 0.8) c.path.push(...trechos.flatMap((l) => (l === chega && recuo ? fatia(l.pontos, Infinity, recuo) : l.pontos)));
      else if (!nova && !direto && i === c.passo && chega && recuo < c.recuo) c.path.push(...fatia(chega.pontos, c.recuo, recuo));
      else if (nova || direto || i !== c.passo || recuo !== c.recuo || !c.path.length) { const q = recuo ? fatia(chega!.pontos, Infinity, recuo).at(-1)! : p; c.x = q.x; c.y = q.y; c.path = []; }
      c.passo = i;
      c.recuo = recuo;
      c.cadeira = recuo ? undefined : p.cadeira;
      c.gente = t.rota.paradas.map((q) => q.cadeira);
      if (nova || direto) c.lado = c.cadeira ? 1 : 0;
    }
    this.pinta();
    if (this.moving()) this.crew.acorda();
  }
  moving(): boolean { for (const c of this.carros.values()) if (c.path.length || (!Number.isNaN(c.x) && c.lado !== this.vaga(c))) return true; return false; }
  private vaga(c: Carro): number { return c.cadeira && !c.path.length ? 1 : 0; }
  step(dt: number): void {
    for (const c of this.carros.values()) {
      const vaga = this.vaga(c);
      if (Number.isNaN(c.x) || (!c.path.length && c.lado === vaga)) continue;
      const antes = project(this.crew.view, c.x, c.y)[0];
      c.lado = vaga ? Math.min(1, c.lado + 3 * dt) : Math.max(0, c.lado - 3 * dt);
      let falta = VEL * dt;
      while (falta > 0 && c.path.length) {
        const q = c.path[0]!, d = Math.hypot(q.x - c.x, q.y - c.y);
        if (d <= falta) { c.x = q.x; c.y = q.y; falta -= d; c.path.shift(); } else { c.x += ((q.x - c.x) / d) * falta; c.y += ((q.y - c.y) / d) * falta; falta = 0; }
      }
      const dx = project(this.crew.view, c.x, c.y)[0] - antes;
      if (Math.abs(dx) > 0.01) c.vira = dx > 0 ? 1 : -1;
      this.poe(c);
    }
  }
  /** `tudo`: mesmo quem não saiu do lugar, porque o que o cobre mudou. */
  pinta(tudo = false): void { for (const c of this.carros.values()) this.poe(c, tudo); }
  private poe(c: Carro, tudo = false): void {
    const { view, cena, k, salto } = this.crew;
    if (!c.el || !view) return;
    if (Number.isNaN(c.x)) { c.el.style.display = 'none'; c.onde = undefined; return; }
    const p = project(view, c.x, c.y), [dx, dy] = c.lado && c.cadeira ? estaciona(view, p, c.cadeira, c.gente) : [0, 0];
    const sx = p[0] + dx * c.lado, sy = p[1] + dy * c.lado, z = zIndex(depthOf(view, c.x, c.y)) + 4, anda = c.path.length > 0;
    const onde = `${sx.toFixed(1)}|${sy.toFixed(1)}|${z}|${c.vira}|${k}|${anda}`;
    if (!tudo && onde === c.onde && cena === c.cena) return;
    c.onde = onde;
    c.cena = cena;
    Object.assign(c.el.style, { display: '', transform: `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0)`, zIndex: String(z) });
    c.el.style.setProperty('--vira', String(c.vira));
    c.el.toggleAttribute('data-anda', anda);
    if (c.tapa && cena) tapa(c.tapa, cena, sx, sy, z, k, CAIXA_CARRO, salto);
  }
}

/** Quem trabalha neste trilho. */
export const doTrilho = (t: Trilho): AgentKey[] => t.rota.paradas.filter((p) => p.estado !== 'pulado').map((p) => p.agente);
