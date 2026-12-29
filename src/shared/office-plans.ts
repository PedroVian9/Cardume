// Plantas prontas com uma sala por projeto, ligadas por corredores. Quem fica em cada sala sai dos projetos, das equipes e das
// pastas dos agentes. Regras puras, usadas pelo editor.

import { agentKey, type AgentKey, type OfficeTeam } from './office.ts';
import {
  footprint, FURNITURE, inside, isDesk, MAX_SPACES, ROOM_TEMPLATES, spacesOf, WALLS,
  type FloorId, type FurnitureId, type OfficeItem, type OfficeLayout, type Rect, type Rot, type Space,
} from './office-layout.ts';

/** Uma sala da planta pronta: o projeto e quem trabalha nela. */
export interface ProjectRoom {
  nome: string;
  /** Id do projeto no Cardume. */
  projeto?: string;
  /** Id da equipe, para o painel da parede. */
  equipe?: string;
  agentes: AgentKey[];
}

export type PlanStyle = 'corredor' | 'jardim' | 'praca';
export const PLAN_STYLES: { id: PlanStyle; nome: string; desc: string }[] = [
  { id: 'corredor', nome: 'Corredor central', desc: 'Salas dos dois lados de um corredor, com recepção e copa nas pontas' },
  { id: 'jardim', nome: 'Volta do jardim', desc: 'Um corredor dá a volta num jardim, e as salas ficam em torno dele' },
  { id: 'praca', nome: 'Praça', desc: 'Uma área comum no meio e um corredor até cada sala' },
];
/** Salas de projeto numa planta pronta: o resto do limite fica para os corredores e as áreas comuns. */
export const MAX_PLAN_ROOMS = 12;

const igual = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const pastaDe = (p: string) => agentKey('', p).slice(1);

/**
 * As salas possíveis: uma por projeto (com a equipe de mesmo nome e os agentes das pastas dele), uma por equipe que não é de um
 * projeto e, no fim, uma para quem sobrou. Cada agente entra uma vez só.
 */
export function projectRooms(projetos: { id: string; nome: string; pasta: string }[], equipes: Pick<OfficeTeam, 'id' | 'nome' | 'membros'>[], agentes: AgentKey[]): ProjectRoom[] {
  const livres = new Set(agentes);
  const pega = (ks: AgentKey[]) => ks.filter((k) => livres.delete(k));
  const usadas = new Set<string>();
  const salas = projetos.map((p): ProjectRoom => {
    const e = equipes.find((x) => !usadas.has(x.id) && igual(x.nome) === igual(p.nome));
    if (e) usadas.add(e.id);
    return { nome: p.nome, projeto: p.id, ...(e ? { equipe: e.id } : {}), agentes: pega(e?.membros ?? []) };
  });
  // A pasta mais funda primeiro: um projeto dentro de outro fica com os agentes dele.
  for (const p of [...projetos].sort((a, b) => b.pasta.length - a.pasta.length)) {
    const raiz = pastaDe(p.pasta);
    if (raiz) salas.find((s) => s.projeto === p.id)!.agentes.push(...pega([...livres].filter((k) => { const o = k.slice(k.lastIndexOf('|') + 1); return o === raiz || o.startsWith(`${raiz}/`); })));
  }
  for (const e of equipes) if (!usadas.has(e.id)) salas.push({ nome: e.nome, equipe: e.id, agentes: pega(e.membros) });
  if (livres.size) salas.push({ nome: 'Time geral', agentes: [...livres] });
  return salas;
}

// ---------------------------------------------------------------------------------- móveis de cada sala

type Movel = Omit<OfficeItem, 'id'>;
const m = (tipo: FurnitureId, x: number, y: number, extra: Partial<OfficeItem> = {}, rot: Rot = 0): Movel => ({ tipo, x, y, rot, ...extra });
const MODELOS = ['classica', 'dev', 'aconchego', 'estudio', 'analista', 'gamer', 'empe', 'retro'];
const TEMAS: { piso: FloorId; parede: string; tapete: string }[] = [
  { piso: 'concreto', parede: WALLS[0]!, tapete: '#4a3f78' }, { piso: 'madeira', parede: WALLS[3]!, tapete: '#2f5570' }, { piso: 'carpete', parede: WALLS[1]!, tapete: '#3a3c46' },
  { piso: 'azulejo', parede: WALLS[2]!, tapete: '#3d5a4a' }, { piso: 'concreto', parede: WALLS[5]!, tapete: '#6b3f4f' }, { piso: 'madeira', parede: WALLS[4]!, tapete: '#5a5246' },
];
/** Cantinho ao lado das mesas, 3 x 4: cada sala tem o seu. */
const CANTOS: ((cor: string) => Movel[])[] = [
  () => [m('mesa-redonda', 0, 0)],
  (cor) => [m('tapete', 0, 0, { cor }, 1), m('sofa', 0, 0), m('mesa-centro', 0, 2)],
  () => [m('cabine', 0, 0), m('cabine', 2, 0, { cor: '#3d7a72' }), m('puff', 0, 3, { cor: '#8a6a3f' }), m('puff', 2, 3)],
  (cor) => [m('tapete', 0, 0, { cor, modelo: 'redondo' }, 1), m('poltrona', 0, 1, {}, 3), m('poltrona', 2, 1, { cor: '#8a6a3f' }, 1), m('luminaria', 1, 0)],
];

interface Planned { w: number; h: number; itens: Movel[]; piso: FloorId; parede: string }
const colunasDe = (n: number) => (n <= 4 ? 2 : n <= 9 ? 3 : 4);
/** Medidas mínimas da sala: mesas à esquerda, o cantinho à direita. */
const medidas = (r: ProjectRoom) => { const n = Math.max(2, r.agentes.length), c = colunasDe(n); return { w: 1 + c * 3 + 4, h: Math.max(8, 2 + Math.ceil(n / c) * 3 + 1) }; };
function furnish(r: ProjectRoom, k: number, w: number, h: number): Planned {
  const n = Math.max(2, r.agentes.length), c = colunasDe(n);
  const tema = TEMAS[k % TEMAS.length]!;
  const itens: Movel[] = Array.from({ length: n }, (_, i) => m('mesa', 1 + (i % c) * 3, 2 + Math.floor(i / c) * 3, {
    modelo: MODELOS[(i + k * 3) % MODELOS.length]!, cor: FURNITURE.mesa.cores[(i * 2 + k) % FURNITURE.mesa.cores.length]!, ...(r.agentes[i] ? { agente: r.agentes[i] } : {}),
  }));
  // Parede do fundo: a porta usa o meio, quando ela fica ali.
  itens.push(m('planta', 0, 0, { modelo: k % 2 ? 'palmeira' : 'ficus' }), m('quadro', 1, 0), m('painel-equipe', w - 3, 0, r.equipe ? { equipe: r.equipe } : {}));
  if (w >= 13) itens.push(m(k % 2 ? 'estante' : 'aquario', 3, 0));
  const x0 = w - 4, y0 = 3;
  itens.push(...CANTOS[k % CANTOS.length]!(tema.tapete).map((i) => ({ ...i, x: i.x + x0, y: i.y + y0 })));
  itens.push(m('planta-baixa', w - 1, h - 1));
  return { w, h, itens, piso: tema.piso, parede: tema.parede };
}

const conjunto = (id: string, dx: number, dy: number): Movel[] => ROOM_TEMPLATES.find((t) => t.id === id)!.itens.map((i) => ({ ...i, x: i.x + dx, y: i.y + dy }));

// ---------------------------------------------------------------------------------- montagem

class Planta {
  espacos: Space[] = [];
  ligacoes: [string, string][] = [];
  itens: OfficeItem[] = [];
  private n = 0;
  sala(id: string, nome: string, r: Rect, extra: Partial<Space> = {}, itens: Movel[] = []) {
    this.espacos.push({ id, nome, ...r, ...extra });
    this.poe(itens, r.x, r.y);
  }
  corredor(id: string, nome: string, r: Rect, de?: string) {
    this.sala(id, nome, r, { corredor: true, piso: 'carpete', parede: WALLS[1]! });
    if (de) this.liga(de, id);
  }
  projeto(k: number, r: ProjectRoom, x: number, y: number, w: number, h: number, de: string): string {
    const f = furnish(r, k, w, h);
    const id = `s${k + 1}`;
    this.sala(id, r.nome.slice(0, 30), { x, y, w, h }, { piso: f.piso, parede: f.parede, ...(r.projeto ? { projeto: r.projeto } : {}) }, f.itens);
    this.liga(de, id);
    return id;
  }
  liga(a: string, b: string) { this.ligacoes.push([a, b]); }
  poe(itens: Movel[], dx: number, dy: number) { for (const i of itens) this.itens.push({ ...i, id: `p${this.n++}`, x: i.x + dx, y: i.y + dy }); }
  /** Vasos pelos corredores, longe das portas: a cada tantos quadrados, encostados numa parede. */
  verde() {
    for (const s of this.espacos.filter((e) => e.corredor && Math.max(e.w, e.h) >= 12)) {
      const deitado = s.w > s.h, n = Math.max(s.w, s.h);
      for (let k = 0; k < n; k += n - 1) this.poe([m('planta', deitado ? k : 0, deitado ? 0 : k, { modelo: 'cacto' })], s.x, s.y);
    }
  }
  pronta(): OfficeLayout {
    const x0 = Math.min(...this.espacos.map((s) => s.x)), y0 = Math.min(...this.espacos.map((s) => s.y));
    const espacos = this.espacos.map((s) => ({ ...s, x: s.x - x0, y: s.y - y0 }));
    return {
      largura: Math.max(...espacos.map((s) => s.x + s.w)), altura: Math.max(...espacos.map((s) => s.y + s.h)), piso: 'concreto', parede: WALLS[0]!, pintura: {},
      itens: this.itens.map((i) => ({ ...i, x: i.x - x0, y: i.y - y0 })), espacos, ligacoes: this.ligacoes,
    };
  }
}

const LARG = 3;
/** Uma fileira de salas com a mesma profundidade, esticadas para ocupar `total` quadrados. */
function fileira(salas: { k: number; r: ProjectRoom }[], total: number): { k: number; r: ProjectRoom; x: number; w: number }[] {
  const ms = salas.map(({ r }) => medidas(r).w);
  const sobra = Math.max(0, total - ms.reduce((a, b) => a + b, 0));
  let x = 0;
  return salas.map((s, i) => {
    const w = ms[i]! + Math.floor(sobra / salas.length) + (i < sobra % salas.length ? 1 : 0);
    const f = { ...s, x, w };
    x += w;
    return f;
  });
}
const somaW = (l: { r: ProjectRoom }[]) => l.reduce((a, s) => a + medidas(s.r).w, 0);
const maxH = (l: { r: ProjectRoom }[]) => Math.max(8, ...l.map((s) => medidas(s.r).h));
/** Salas de cima e de baixo, com larguras parecidas: a próxima vai para a fileira mais curta. */
function reparte(salas: ProjectRoom[]) {
  const cima: { k: number; r: ProjectRoom }[] = [], baixo: { k: number; r: ProjectRoom }[] = [];
  salas.forEach((r, k) => (somaW(cima) <= somaW(baixo) ? cima : baixo).push({ k, r }));
  return { cima, baixo };
}
const recepcao = (): Movel[] => [...conjunto('recepcao', 2, 2), m('tapete', 2, 5, { cor: '#4a3f78' }), m('sofa', 2, 8), m('impressora', 0, 0), m('relogio', 8, 0)];
const copa = (): Movel[] => [...conjunto('copa', 2, 0), m('mesa-alta', 4, 4), m('maquina', 8, 0), m('mesa-redonda', 4, 7), m('fliperama', 9, 8), m('planta', 0, 0)];

function central(salas: ProjectRoom[]): OfficeLayout {
  const p = new Planta();
  const { cima, baixo } = reparte(salas);
  const total = Math.max(somaW(cima), somaW(baixo), 14);
  const h1 = maxH(cima), h2 = maxH(baixo);
  // Corredor comprido demais vira dois, um na continuação do outro.
  const partes = Math.ceil(total / 48);
  const passo = Math.ceil(total / partes);
  const seg = Array.from({ length: partes }, (_, i) => ({ id: `c${i + 1}`, x: i * passo, w: Math.min(passo, total - i * passo) }));
  seg.forEach((s, i) => p.corredor(s.id, partes > 1 ? `Corredor ${i + 1}` : 'Corredor', { x: s.x, y: 0, w: s.w, h: LARG }, i ? seg[i - 1]!.id : undefined));
  const doTrecho = (x: number, w: number) => [...seg].sort((a, b) => Math.min(x + w, b.x + b.w) - Math.max(x, b.x) - (Math.min(x + w, a.x + a.w) - Math.max(x, a.x)))[0]!.id;
  for (const s of cima) { const f = fileira(cima, total).find((x) => x.k === s.k)!; p.projeto(s.k, s.r, f.x, -h1, f.w, h1, doTrecho(f.x, f.w)); }
  for (const s of baixo) { const f = fileira(baixo, total).find((x) => x.k === s.k)!; p.projeto(s.k, s.r, f.x, LARG, f.w, h2, doTrecho(f.x, f.w)); }
  p.sala('recepcao', 'Recepção', { x: -9, y: -4, w: 9, h: 11 }, { piso: 'madeira' }, recepcao());
  p.liga(seg[0]!.id, 'recepcao');
  p.sala('copa', 'Copa', { x: total, y: -4, w: 11, h: 11 }, { piso: 'azulejo', parede: WALLS[2]! }, copa());
  p.liga(seg.at(-1)!.id, 'copa');
  p.verde();
  return p.pronta();
}

function jardim(salas: ProjectRoom[]): OfficeLayout {
  const p = new Planta();
  const { cima, baixo } = reparte(salas);
  const total = Math.min(60, Math.max(somaW(cima), somaW(baixo), 22));
  const h1 = maxH(cima), h2 = maxH(baixo), g = 9;
  const y2 = LARG + g;
  p.corredor('c1', 'Corredor de cima', { x: 0, y: 0, w: total, h: LARG });
  p.corredor('c2', 'Corredor de baixo', { x: 0, y: y2, w: total, h: LARG });
  p.corredor('c3', 'Corredor da esquerda', { x: 0, y: LARG, w: LARG, h: g }, 'c1');
  p.corredor('c4', 'Corredor da direita', { x: total - LARG, y: LARG, w: LARG, h: g }, 'c1');
  p.liga('c3', 'c2'); p.liga('c4', 'c2');
  const jw = total - 2 * LARG;
  const verde: Movel[] = [m('planta', 0, 0, { modelo: 'ficus' }), m('planta', jw - 1, 0, { modelo: 'palmeira' }), m('planta', 0, g - 1, { modelo: 'palmeira' }), m('planta', jw - 1, g - 1, { modelo: 'ficus' })];
  const meio = Math.floor(jw / 2);
  verde.push(m('mesa-redonda', meio - 5, 3), m('mesa-redonda', meio + 2, 3), m('planta', meio - 1, 4, { modelo: 'ficus' }), m('puff', 2, 2), m('puff', 2, 6, { cor: '#8a6a3f' }), m('puff', jw - 3, 2, { cor: '#3d7a72' }), m('puff', jw - 3, 6));
  if (jw >= 26) verde.push(m('pingue-pongue', 5, 3), m('tapete', jw - 9, 3, { cor: '#3d5a4a', modelo: 'redondo' }), m('planta-baixa', jw - 7, 4));
  p.sala('jardim', 'Jardim', { x: LARG, y: LARG, w: jw, h: g }, { piso: 'grama', parede: WALLS[5]! }, verde);
  p.liga('c1', 'jardim'); p.liga('c2', 'jardim');
  for (const f of fileira(cima, total)) p.projeto(f.k, f.r, f.x, -h1, f.w, h1, 'c1');
  for (const f of fileira(baixo, total)) p.projeto(f.k, f.r, f.x, y2 + LARG, f.w, h2, 'c2');
  p.sala('recepcao', 'Recepção', { x: -9, y: 2, w: 9, h: 11 }, { piso: 'madeira' }, recepcao());
  p.liga('c3', 'recepcao');
  p.sala('copa', 'Copa', { x: total, y: 2, w: 11, h: 11 }, { piso: 'azulejo', parede: WALLS[2]! }, copa());
  p.liga('c4', 'copa');
  p.verde();
  return p.pronta();
}

function praca(salas: ProjectRoom[]): OfficeLayout {
  const p = new Planta();
  type S = { k: number; r: ProjectRoom };
  const lados: Record<'cima' | 'baixo' | 'esquerda' | 'direita', S[]> = { cima: [], baixo: [], esquerda: [], direita: [] };
  const ordem = ['cima', 'baixo', 'cima', 'baixo', 'esquerda', 'direita', 'cima', 'baixo', 'esquerda', 'direita', 'cima', 'baixo'] as const;
  salas.forEach((r, k) => lados[ordem[k % ordem.length]!].push({ k, r }));
  const VAO = 2, LONGE = 4;
  const largura = (l: S[]) => somaW(l) + Math.max(0, l.length - 1) * VAO;
  const altura = (l: S[]) => l.reduce((a, s) => a + medidas(s.r).h, 0) + Math.max(0, l.length - 1) * VAO;
  const W = Math.min(60, Math.max(20, largura(lados.cima), largura(lados.baixo))), H = Math.max(14, altura(lados.esquerda), altura(lados.direita));
  const cx = Math.floor(W / 2);
  p.sala('praca', 'Praça', { x: 0, y: 0, w: W, h: H }, { piso: 'concreto' }, [
    // O contorno fica livre: é por ele que os corredores chegam.
    ...conjunto('copa', 1, 2), m('mesa-alta', 4, 5),
    ...conjunto('lounge', W - 8, 1),
    m('recepcao', cx - 1, 5), m('planta-baixa', cx - 2, 5), m('planta-baixa', cx + 2, 5),
    m('mesa-reuniao', 2, H - 6), m('pingue-pongue', W - 6, H - 5), m('fliperama', W - 2, H - 3), m('impressora', cx + 4, H - 3),
    m('planta', 0, 0, { modelo: 'palmeira' }), m('planta', W - 1, 0), m('planta', 0, H - 1), m('tapete', cx - 2, 7, { cor: '#4a3f78' }),
  ]);
  let c = 0;
  const ponte = (r: Rect) => { const id = `c${++c}`; p.corredor(id, `Corredor ${c}`, r, 'praca'); return id; };
  for (const lado of ['cima', 'baixo'] as const) {
    let x = Math.floor((W - largura(lados[lado])) / 2);
    for (const { k, r } of lados[lado]) {
      const d = medidas(r);
      const mx = x + Math.floor((d.w - LARG) / 2);
      const id = ponte({ x: mx, y: lado === 'cima' ? -LONGE : H, w: LARG, h: LONGE });
      p.projeto(k, r, x, lado === 'cima' ? -LONGE - d.h : H + LONGE, d.w, d.h, id);
      x += d.w + VAO;
    }
  }
  for (const lado of ['esquerda', 'direita'] as const) {
    let y = Math.floor((H - altura(lados[lado])) / 2);
    for (const { k, r } of lados[lado]) {
      const d = medidas(r);
      const id = ponte({ x: lado === 'esquerda' ? -LONGE : W, y: y + Math.floor((d.h - LARG) / 2), w: LONGE, h: LARG });
      p.projeto(k, r, lado === 'esquerda' ? -LONGE - d.w : W + LONGE, y, d.w, d.h, id);
      y += d.h + VAO;
    }
  }
  return p.pronta();
}

/** Planta pronta com uma sala para cada projeto, já com os agentes nas mesas. */
export function buildProjects(salas: ProjectRoom[], estilo: PlanStyle): OfficeLayout {
  const lista = salas.slice(0, MAX_PLAN_ROOMS);
  if (!lista.length) throw new Error('Escolha pelo menos uma sala.');
  const l = estilo === 'corredor' ? central(lista) : estilo === 'jardim' ? jardim(lista) : praca(lista);
  if (l.espacos!.length > MAX_SPACES) throw new Error('Salas demais para esta planta.');
  return l;
}

/** Agentes com mesa numa sala. */
export const seatedIn = (l: OfficeLayout, s: Space): AgentKey[] => l.itens.flatMap((i) => (i.agente && isDesk(i.tipo) && inside(s, footprint(i)) ? [i.agente] : []));
/** Sala onde fica a mesa de um agente. */
export const roomOfAgent = (l: OfficeLayout, k: AgentKey): Space | undefined => { const i = l.itens.find((x) => x.agente === k); return i && spacesOf(l).find((s) => inside(s, footprint(i))); };
