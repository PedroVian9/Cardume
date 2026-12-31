// Quem está onde: decide para onde cada agente vai (mesa, fila da frente, reunião, torneio, café) e anda pelo caminho,
// escrevendo a posição direto no DOM a cada quadro. O React só cria e tira os elementos.

import { findPath, frontSpots, isDesk, isTable, nearestFree, seatsOf, spin, usesOf, type FurnitureId, type OfficeItem, type OfficeLayout, type Rect } from '../../../../shared/office-layout';
import { centralTable } from '../../../../shared/office-scope';
import { originShift, walkGrid, type WalkGrid } from '../../../../shared/office-spaces';
import type { AgentKey, DailyLive, OfficeSettings, Tournament } from '../../../../shared/office';
import type { OfficeAgent } from '@/lib/office';
import { depthOf, project, rawDepth, zIndex, type View } from '@/lib/office-iso';
import { tapa, type Cena, type Salto } from './cena';
import { Carros } from './trilho';

export type Doing = 'mesa' | 'fila' | 'daily' | 'reuniao' | 'jogo' | 'torcida' | 'visita' | FurnitureId | 'papo' | 'bicho';
export const DOING_LABEL: Partial<Record<Doing, string>> = {
  cafeteira: 'Passando um café', geladeira: 'Procurando um lanche', microondas: 'Esquentando o almoço', maquina: 'Escolhendo um doce', bebedouro: 'Bebendo água', bancada: 'Na copa',
  sofa: 'Descansando', poltrona: 'Descansando', puff: 'Descansando', cabine: 'No modo foco', fliperama: 'Batendo recorde', tv: 'Vendo TV', aquario: 'Vendo os peixes', estante: 'Lendo',
  quadro: 'Rabiscando ideias', mural: 'Lendo os avisos', 'painel-equipe': 'Vendo o painel', 'mesa-alta': 'Papo na copa', papo: 'De papo', bicho: 'Brincando com o bicho', daily: 'Na daily', reuniao: 'Em reunião', jogo: 'No torneio', torcida: 'Torcendo', impressora: 'Imprimindo', recepcao: 'Na recepção',
};

interface Dest { key: string; x: number; y: number; z: number; doing: Doing; /** Assento com encosto: para que lado olha (giro do móvel). */ frente?: number; /** O móvel em que está sentado: sobe e desce com ele. */ em?: string }
export interface Actor {
  id: string;
  x: number; y: number; z: number;
  path: { x: number; y: number }[];
  dest?: Dest;
  /** Parado no lugar para onde ia. */
  chegou: boolean;
  body?: HTMLElement | null;
  tag?: HTMLElement | null;
  /** Retalho com os móveis que estão na frente dele. */
  tapa?: HTMLCanvasElement | null;
  passo: number;
  anda?: boolean;
  lazer?: { ate: number; dest?: Dest };
  velocidade: number;
}

export interface Scene {
  agentes: OfficeAgent[];
  ajustes: OfficeSettings;
  daily?: DailyLive;
  torneio?: Tournament;
  /** Quem está numa sala em andamento, na ordem. */
  reunidos: AgentKey[];
  /** Os próximos passos dos workflows: ficam na mesa para receber o trabalho. */
  proximos: AgentKey[];
  pausado?: boolean;
}

const LAZER = new Set<FurnitureId>(['cafeteira', 'geladeira', 'microondas', 'maquina', 'bebedouro', 'sofa', 'poltrona', 'puff', 'cabine', 'fliperama', 'tv', 'aquario', 'estante', 'quadro', 'mural', 'mesa-alta']);
const ESTOFADO = new Set<FurnitureId>(['sofa', 'poltrona', 'puff', 'cabine']);
const VEL = 2.3;
/** Caixa em volta de um boneco (o chão dele é o 0,0) que os móveis da frente podem cobrir. */
export const CAIXA = { x: -34, y: -62, w: 68, h: 72 };

/** Cadeiras na ordem de ocupar: a próxima é sempre a mais longe das já usadas, para um grupo pequeno não se amontoar numa ponta. */
function spread<T extends { x: number; y: number }>(l: T[]): T[] {
  const falta = [...l];
  const out = falta.splice(0, 1);
  while (falta.length) {
    const perto = (a: T) => Math.min(...out.map((b) => Math.hypot(a.x - b.x, a.y - b.y)));
    const melhor = falta.reduce((m, a) => (perto(a) > perto(m) + 1e-6 ? a : m));
    out.push(...falta.splice(falta.indexOf(melhor), 1));
  }
  return out;
}

export class Crew {
  actors = new Map<string, Actor>();
  private layout!: OfficeLayout;
  private blocked: boolean[] = [];
  private passa: WalkGrid['passa'] = () => true;
  view!: View;
  private mesas = new Map<AgentKey, OfficeItem>();
  private frente: { x: number; y: number }[] = [];
  private quieto = false;
  pet?: { x: number; y: number };
  /** Os carrinhos dos workflows andam no mesmo passo. */
  carros = new Carros(this);
  /** O cenário na tela e quantos pixels por unidade: é de onde sai o que cobre cada um. */
  cena?: Cena;
  k = 1;
  /** Móveis clicados, no meio do pulinho. */
  salto: Salto = new Map();
  /** Alguém vai andar: a tela liga o quadro a quadro. */
  acorda: () => void = () => {};
  /** Um agente chegou ou mudou de lugar: quem mostra "o que está fazendo" se atualiza. */
  onChange: () => void = () => {};

  setLayout(l: OfficeLayout, v: View): void {
    const mudou = this.layout !== l;
    // A planta cresceu para a esquerda ou para cima: todo mundo acompanha a origem nova.
    const d = mudou && this.layout ? originShift(l, this.layout) : undefined;
    if (d) for (const a of this.actors.values()) { a.x += d.dx; a.y += d.dy; a.path = []; }
    this.layout = l;
    this.view = v;
    if (mudou) {
      ({ blocked: this.blocked, passa: this.passa } = walkGrid(l));
      this.mesas = new Map(l.itens.filter((i) => isDesk(i.tipo) && i.agente).map((i) => [i.agente!, i]));
      this.frente = frontSpots(l, this.blocked);
      // Planta nova: os destinos são refeitos.
      for (const a of this.actors.values()) { a.dest = undefined; a.lazer = undefined; }
    }
    for (const a of this.actors.values()) this.paint(a, true);
    this.carros.pinta();
  }
  setQuiet(q: boolean): void { this.quieto = q; }

  repinta(): void { for (const a of this.actors.values()) this.paint(a, true); this.carros.pinta(true); }
  /** Repinta quem está nestas partes da tela do mundo. */
  repintaEm(partes: Rect[]): void {
    for (const a of this.actors.values()) {
      if (Number.isNaN(a.x) || !this.view) continue;
      const [x, y] = project(this.view, a.x, a.y, a.z), m = 10;
      if (partes.some((p) => x + CAIXA.x - m < p.x + p.w && x + CAIXA.x + CAIXA.w + m > p.x && y + CAIXA.y - m < p.y + p.h && y + CAIXA.y + CAIXA.h + m > p.y)) this.paint(a, true);
    }
    this.carros.pinta(true);
  }

  attach(id: string, parte: 'body' | 'tag' | 'tapa', el: HTMLElement | null): void {
    let a = this.actors.get(id);
    if (!a) {
      if (!el) return;
      a = { id, x: NaN, y: 0, z: 0, path: [], chegou: false, passo: Math.random() * 6, velocidade: VEL * (0.9 + Math.random() * 0.25) };
      this.actors.set(id, a);
    }
    if (parte === 'tapa') a.tapa = el as HTMLCanvasElement | null; else a[parte] = el;
    if (!a.body && !a.tag && !a.tapa) this.actors.delete(id);
    else if (el && !Number.isNaN(a.x)) this.paint(a, true);
  }

  private free(p: { x: number; y: number }) { return nearestFree(this.blocked, this.layout.largura, this.layout.altura, p); }
  private around(c: { x: number; y: number }, i: number, n: number, r = 1.6) {
    const ang = (i / Math.max(1, n)) * Math.PI * 2 + 0.6;
    return this.free({ x: c.x + Math.cos(ang) * r, y: c.y + Math.sin(ang) * r });
  }
  private desk(k: AgentKey): Dest | undefined {
    const m = this.mesas.get(k);
    const s = m && seatsOf(m)[0];
    return m && s ? { key: `m:${m.id}`, x: s.x, y: s.y, z: s.z, doing: 'mesa', em: m.id } : undefined;
  }

  /** Decide o destino de todo mundo. Chamado a cada segundo e quando o estado muda. */
  direct(c: Scene, agora = performance.now()): void {
    if (!this.layout) return;
    const { ajustes } = c;
    const ocupados = new Set<string>();
    const destino = new Map<string, Dest>();
    const poe = (id: string, d: Dest) => { destino.set(id, d); ocupados.add(d.key); };
    const itens = this.layout.itens;
    const central = centralTable(this.layout);
    const mesaDaily = itens.find((i) => i.id === c.daily?.mesa && isTable(i.tipo)) ?? central;
    const vivo = ajustes.vida;

    // 1. Quem precisa de você: fila na frente, na ordem de chegada.
    if (vivo && ajustes.placas && !ajustes.calmo) {
      const fila = c.agentes.filter((a) => a.live.espera).sort((a, b) => a.live.espera!.desde - b.live.espera!.desde).slice(0, this.frente.length);
      fila.forEach((a, i) => poe(a.chave, { key: `f:${i}`, ...this.frente[i]!, z: 0, doing: 'fila' }));
    }
    // 2. Reunião ou daily: as cadeiras da mesa, e em volta dela quando faltam.
    const roda = (ids: AgentKey[], doing: 'reuniao' | 'daily', mesaR = central) => {
      const assentosR = mesaR ? spread(seatsOf(mesaR)) : [];
      const centro = mesaR ? { x: assentosR.reduce((s, a) => s + a.x, 0) / assentosR.length, y: assentosR.reduce((s, a) => s + a.y, 0) / assentosR.length } : { x: this.layout.largura / 2, y: this.layout.altura / 2 };
      ids.filter((k) => !destino.has(k)).forEach((k, i) => {
        const s = assentosR[i];
        // Quem não senta fica em volta, em rodas de dez.
        const pe = i - assentosR.length;
        const p = s ?? this.around(centro, pe % 10, Math.min(10, Math.max(6, ids.length - assentosR.length)), (mesaR ? 3 : 1.8) + Math.floor(pe / 10) * 1.2);
        poe(k, { key: `r:${doing}:${mesaR?.id}:${i}`, x: p.x, y: p.y, z: s?.z ?? 0, doing, ...(s ? { em: mesaR!.id } : {}) });
      });
    };
    const existe = new Set(c.agentes.map((a) => a.chave));
    if (vivo && !ajustes.calmo) {
      if (c.reunidos.length) roda(c.reunidos.filter((k) => existe.has(k)), 'reuniao');
      if (c.daily && !(c.reunidos.length && mesaDaily === central)) roda(c.daily.falas.filter((f) => !f.remoto && existe.has(f.agente)).map((f) => f.agente), 'daily', mesaDaily);
    }
    // 3. Torneio: os dois da partida no jogo, os outros torcem por perto.
    const t = c.torneio;
    if (vivo && !ajustes.calmo && t) {
      const mesa = itens.find((i) => i.tipo === (t.jogo === 'dardos' ? 'dardos' : 'pingue-pongue')) ?? itens.find((i) => i.tipo === 'pingue-pongue' || i.tipo === 'dardos');
      const lugares = mesa ? usesOf(mesa) : [{ x: this.layout.largura / 2 - 1, y: this.layout.altura - 2 }, { x: this.layout.largura / 2 + 1, y: this.layout.altura - 2 }];
      const p = t.partidas.find((x) => !x.vencedor && x.a && x.b) ?? t.partidas.at(-1);
      const jogando = [p?.a, p?.b].filter((k): k is string => !!k && !t.campeao);
      jogando.forEach((k, i) => { if (!destino.has(k) && existe.has(k) && lugares[i]) poe(k, { key: `t:${i}`, ...this.free(lugares[i]!), z: 0, doing: 'jogo' }); });
      const centro = mesa ? this.free(lugares[0]!) : lugares[0]!;
      t.jogadores.filter((k) => !destino.has(k) && existe.has(k)).forEach((k, i) => poe(k, { key: `tt:${i}`, ...this.around(centro, i + 1, 5, 2.2), z: 0, doing: 'torcida' }));
    }
    // 4. Quem trabalha, dorme, deu erro ou é visita.
    const visitas = itens.flatMap((i) => (ESTOFADO.has(i.tipo) && i.tipo !== 'cabine' ? seatsOf(i).map((s, n) => ({ i, s, n })) : []));
    let nv = 0;
    for (const a of c.agentes) {
      if (destino.has(a.chave)) continue;
      if (a.visitante) {
        const v = visitas[visitas.length - 1 - nv++];
        poe(a.chave, v ? { key: `v:${v.i.id}:${v.n}`, x: v.s.x, y: v.s.y, z: v.s.z, doing: 'visita', frente: v.i.rot, em: v.i.id } : { key: `v:${nv}`, ...this.around(this.frente[0]!, nv, 6), z: 0, doing: 'visita' });
        if (v) ocupados.add(`s:${v.i.id}:${v.n}`);
        continue;
      }
      if (a.live.estado !== 'livre' || a.live.humor === 'dormindo' || c.proximos.includes(a.chave) || !vivo || ajustes.calmo || c.pausado) {
        const d = this.desk(a.chave);
        if (d) poe(a.chave, d);
      }
    }
    // 5. O resto está livre: fica na mesa um tempo e passeia outro.
    const passeando = [...this.actors.values()].filter((x) => x.lazer?.dest && x.lazer.ate > agora);
    for (const x of passeando) if (!destino.has(x.id) && existe.has(x.id) && !ocupados.has(x.lazer!.dest!.key)) poe(x.id, x.lazer!.dest!);
    const livres = c.agentes.filter((a) => !destino.has(a.chave));
    const teto = Math.max(1, Math.ceil(c.agentes.length * 0.4));
    let fora = passeando.length;
    for (const a of livres) {
      const x = this.actors.get(a.chave);
      if (x && (!x.lazer || x.lazer.ate <= agora)) {
        const vinha = !!x.lazer?.dest;
        const sai = !vinha && !!x.lazer && fora < teto && Math.random() < 0.7;
        x.lazer = { ate: agora + (sai ? 18_000 + Math.random() * 26_000 : 14_000 + Math.random() * 50_000), dest: sai ? this.leisure(ocupados, c) : undefined };
        if (x.lazer.dest) { fora++; poe(a.chave, x.lazer.dest); continue; }
      }
      const d = this.desk(a.chave) ?? { key: `n:${a.chave}`, ...this.around({ x: this.layout.largura / 2, y: this.layout.altura / 2 }, [...existe].indexOf(a.chave), existe.size, 3), z: 0, doing: 'mesa' as const };
      poe(a.chave, d);
    }
    let mudou = false;
    for (const [id, d] of destino) mudou = this.go(id, d) || mudou;
    if (mudou) this.onChange();
  }

  private leisure(ocupados: Set<string>, c: Scene): Dest | undefined {
    const ops: Dest[] = [];
    for (const i of this.layout.itens) {
      if (!LAZER.has(i.tipo)) continue;
      const ass = seatsOf(i);
      if (ass.length) ass.forEach((s, n) => ops.push({ key: `s:${i.id}:${n}`, x: s.x, y: s.y, z: s.z, doing: i.tipo, frente: i.rot, em: i.id }));
      else usesOf(i).forEach((u, n) => { const p = this.free(u); if (Math.hypot(p.x - u.x, p.y - u.y) < 1.2) ops.push({ key: `u:${i.id}:${n}`, ...p, z: 0, doing: i.tipo }); });
    }
    if (this.pet && c.ajustes.pet.tipo !== 'nenhum') ops.push({ key: 'pet', ...this.free({ x: this.pet.x + 0.9, y: this.pet.y }), z: 0, doing: 'bicho' });
    // Papo: ao lado de alguém que está passeando.
    const outro = [...this.actors.values()].find((x) => x.lazer?.dest && x.chegou && x.z === 0 && x.dest?.doing !== 'papo');
    if (outro) ops.push({ key: `p:${outro.id}`, ...this.free({ x: outro.x + 1, y: outro.y }), z: 0, doing: 'papo' });
    const livres = ops.filter((o) => !ocupados.has(o.key) && ![...this.actors.values()].some((a) => a.dest && Math.hypot(a.dest.x - o.x, a.dest.y - o.y) < 0.6));
    return livres[Math.floor(Math.random() * livres.length)];
  }

  private go(id: string, d: Dest): boolean {
    const a = this.actors.get(id);
    if (!a || a.dest?.key === d.key) return false;
    a.dest = d;
    if (Number.isNaN(a.x) || this.quieto) {
      Object.assign(a, { x: d.x, y: d.y, z: d.z, path: [], chegou: true });
      this.paint(a, true);
      return true;
    }
    const path = this.route(a, d);
    if (!path && (this.layout.espacos?.length ?? 0) > 1) {
      // Escritórios sem ligação: aparece lá, em vez de atravessar o vazio.
      Object.assign(a, { x: d.x, y: d.y, z: d.z, path: [], chegou: true });
      this.paint(a, true);
      return true;
    }
    a.path = path ?? [{ x: d.x, y: d.y }];
    a.chegou = false;
    a.z = 0;
    this.acorda();
    return true;
  }

  /** Anda um quadro. Devolve se alguém se mexeu. */
  step(dt: number): boolean {
    let mexeu = this.carros.moving();
    this.carros.step(dt);
    for (const a of this.actors.values()) {
      if (a.chegou || !a.dest) continue;
      mexeu = true;
      let falta = a.velocidade * dt * (a.path.length > 14 ? 1.4 : 1);
      while (falta > 0 && a.path.length) {
        const p = a.path[0]!;
        const d = Math.hypot(p.x - a.x, p.y - a.y);
        if (d <= falta) { a.x = p.x; a.y = p.y; falta -= d; a.path.shift(); } else { a.x += ((p.x - a.x) / d) * falta; a.y += ((p.y - a.y) / d) * falta; falta = 0; }
      }
      a.passo += dt * 9.5;
      if (!a.path.length) { a.chegou = true; a.z = a.dest.z; this.onChange(); }
      this.paint(a, false);
    }
    return mexeu;
  }

  moving(): boolean { for (const a of this.actors.values()) if (!a.chegou && a.dest) return true; return this.carros.moving(); }

  paint(a: Actor, tudo: boolean): void {
    if (Number.isNaN(a.x) || !this.view) return;
    const [sx, chao] = project(this.view, a.x, a.y, a.z);
    const sy = chao + (a.chegou && a.dest?.em ? this.salto.get(a.dest.em) ?? 0 : 0);
    let prof = depthOf(this.view, a.x, a.y);
    if (a.chegou && a.dest?.frente !== undefined) {
      // Num sofá virado para a câmera a pessoa fica na frente do encosto; de costas, atrás.
      const f = spin(0.5, 1, 1, 1, ((a.dest.frente + this.view.rot) % 4) as 0 | 1 | 2 | 3);
      prof += rawDepth(this.view, f.x - 0.5, f.y - 0.5) > -0.01 ? 0.6 : -0.6;
    }
    const pulo = a.chegou ? 0 : Math.abs(Math.sin(a.passo));
    if (a.body) {
      a.body.style.transform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0)`;
      const z = zIndex(prof) + 3, zs = String(z);
      if (a.body.style.zIndex !== zs) a.body.style.zIndex = zs;
      if (a.tapa && this.cena) tapa(a.tapa, this.cena, sx, sy, z, this.k, CAIXA, this.salto);
      const dentro = a.body.firstElementChild as HTMLElement | null;
      if (dentro && (tudo || !a.chegou || dentro.dataset.anda)) {
        dentro.style.transform = a.chegou ? '' : `translateY(${(-pulo * 7).toFixed(1)}px) rotate(${(Math.sin(a.passo) * 4).toFixed(1)}deg) scale(${(1 + (1 - pulo) * 0.05).toFixed(3)},${(1 - (1 - pulo) * 0.05).toFixed(3)})`;
        if (a.chegou) delete dentro.dataset.anda; else dentro.dataset.anda = '1';
      }
    }
    // Quem anda tem uma camada própria: a planta não é refeita a cada passo.
    if (tudo || !a.anda !== a.chegou) { a.anda = !a.chegou; for (const el of [a.body, a.tag]) el?.toggleAttribute('data-anda', a.anda); }
    if (a.tag) a.tag.style.transform = `translate3d(${sx.toFixed(1)}px,${(sy - 52 - pulo * 4).toFixed(1)}px,0)`;
  }

  /** Centro do corpo de um agente, na tela do mundo. */
  screen(id: string): [number, number] | undefined {
    const a = this.actors.get(id);
    if (!a || Number.isNaN(a.x)) return undefined;
    const [x, y] = project(this.view, a.x, a.y, a.z);
    return [x, y - 24];
  }
  doing(id: string): Doing | undefined { const a = this.actors.get(id); return a?.chegou ? a.dest?.doing : undefined; }
  walking(id: string): boolean { const a = this.actors.get(id); return !!a && !a.chegou && !!a.dest; }
  randomFree(): { x: number; y: number } {
    for (let i = 0; i < 40; i++) {
      const x = Math.floor(Math.random() * this.layout.largura), y = Math.floor(Math.random() * this.layout.altura);
      if (!this.blocked[y * this.layout.largura + x]) return { x: x + 0.5, y: y + 0.5 };
    }
    return this.frente[0] ?? { x: 0.5, y: 0.5 };
  }
  route(de: { x: number; y: number }, ate: { x: number; y: number }) { return findPath(this.blocked, this.layout.largura, this.layout.altura, de, ate, this.passa); }
}
