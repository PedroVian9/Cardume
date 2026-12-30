// Várias salas numa planta só: criar ao lado ou no fim de um corredor, mover, mudar de tamanho (as vizinhas se ajeitam) e ligar
// uma à outra. As que se encostam ganham uma porta na parede; as afastadas, um corredor traçado sozinho. Esses corredores e as
// portas não são guardados: saem da posição das salas e desviam dos móveis. O corredor criado pela pessoa é um espaço da planta
// como as salas (`Space.corredor`). Regras puras.

import type { AgentKey } from './office.ts';
import {
  blockedGrid, cross, findSpot, footprint, inside, isDesk, itemId, MAX_SIZE, MAX_SPACES, MAX_WORLD, minSide, roomsOf, spaceAt, spacesOf,
  type OfficeItem, type OfficeLayout, type Rect, type RoomTemplate, type Space,
} from './office-layout.ts';

export type Side = 'cima' | 'baixo' | 'esquerda' | 'direita';
export const SIDES: Side[] = ['direita', 'baixo', 'esquerda', 'cima'];
const DIR: Record<Side, [number, number]> = { direita: [1, 0], baixo: [0, 1], esquerda: [-1, 0], cima: [0, -1] };

// ---------------------------------------------------------------------------------- mudanças

/** A planta com a lista de escritórios escrita (as antigas são um só, sem lista). */
export const withSpaces = (l: OfficeLayout): OfficeLayout => (l.espacos?.length ? l : { ...l, espacos: spacesOf(l), ligacoes: [] });

// Para onde a origem andou ao refazer a planta: a câmera usa para não pular.
const andou = new WeakMap<OfficeLayout, { de: OfficeLayout; dx: number; dy: number }>();
export const originShift = (nova: OfficeLayout, antes: OfficeLayout): { dx: number; dy: number } | undefined => {
  const a = andou.get(nova);
  return a?.de === antes ? a : undefined;
};

/** Refaz a planta com os escritórios em outros retângulos, levando móveis e piso junto. Lança erro se algo não couber. */
function arrange(antes: OfficeLayout, novos: Space[], leva: ReadonlyMap<string, { dx: number; dy: number }> = new Map()): OfficeLayout {
  const l = withSpaces(antes);
  for (const s of novos) {
    const min = minSide(s);
    if (s.w < min || s.h < min || s.w > MAX_SIZE || s.h > MAX_SIZE) throw new Error(`${s.corredor ? 'Cada corredor' : 'Cada sala'} vai de ${min} a ${MAX_SIZE} quadrados de lado.`);
    if (novos.some((o) => o !== s && cross(o, s))) throw new Error('Fica em cima de outra sala.');
  }
  const ox = 0 - Math.min(...novos.map((s) => s.x)), oy = 0 - Math.min(...novos.map((s) => s.y));
  const espacos = novos.map((s) => ({ ...s, x: s.x + ox, y: s.y + oy }));
  const largura = Math.max(...espacos.map((s) => s.x + s.w)), altura = Math.max(...espacos.map((s) => s.y + s.h));
  if (largura > MAX_WORLD || altura > MAX_WORLD) throw new Error(`A planta toda vai até ${MAX_WORLD} quadrados de lado.`);
  const porId = new Map(espacos.map((s) => [s.id, s]));
  const itens: OfficeItem[] = [];
  for (const i of l.itens) {
    const de = l.espacos!.find((s) => inside(s, footprint(i)));
    const para = de && porId.get(de.id);
    if (!para) continue;
    const d = leva.get(para.id);
    const novo = { ...i, x: i.x + (d?.dx ?? 0) + ox, y: i.y + (d?.dy ?? 0) + oy };
    if (!inside(para, footprint(novo))) throw new Error('Há um móvel nessa borda. Tire ele antes de diminuir.');
    itens.push(novo);
  }
  const pintura: OfficeLayout['pintura'] = {};
  for (const [k, p] of Object.entries(l.pintura)) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    const para = porId.get(spaceAt(l, x, y)?.id ?? '');
    if (!para) continue;
    const d = leva.get(para.id);
    const nx = x + (d?.dx ?? 0) + ox, ny = y + (d?.dy ?? 0) + oy;
    if (inside(para, { x: nx, y: ny, w: 1, h: 1 })) pintura[`${nx},${ny}`] = p;
  }
  const out: OfficeLayout = { ...l, largura, altura, itens, pintura, espacos, ligacoes: (l.ligacoes ?? []).filter(([a, b]) => porId.has(a) && porId.has(b)) };
  andou.set(out, { de: antes, dx: ox, dy: oy });
  return out;
}

const alem = (s: Rect, o: Rect, lado: Side): boolean => (lado === 'direita' ? o.x >= s.x + s.w : lado === 'esquerda' ? o.x + o.w <= s.x : lado === 'baixo' ? o.y >= s.y + s.h : o.y + o.h <= s.y);
/** Empurra (ou puxa, com n negativo) tudo que está além de um lado de um escritório. */
function push(l: OfficeLayout, s: Rect & { id: string }, lado: Side, n: number) {
  const [dx, dy] = DIR[lado];
  const leva = new Map<string, { dx: number; dy: number }>();
  const espacos = spacesOf(l).map((o) => {
    if (o.id === s.id || !alem(s, o, lado)) return o;
    leva.set(o.id, { dx: dx * n, dy: dy * n });
    return { ...o, x: o.x + dx * n, y: o.y + dy * n };
  });
  return { espacos, leva };
}

/** Estica (n positivo) ou encolhe um lado de um escritório. Os vizinhos daquele lado acompanham. Lança erro se um móvel ficar de fora. */
export function resizeSpace(l: OfficeLayout, id: string, lado: Side, n: number): OfficeLayout {
  const s = spacesOf(l).find((o) => o.id === id);
  if (!s) throw new Error('Sala não encontrada.');
  if (!n) return l;
  const deitado = lado === 'direita' || lado === 'esquerda';
  const novo: Space = { ...s, w: s.w + (deitado ? n : 0), h: s.h + (deitado ? 0 : n), x: s.x - (lado === 'esquerda' ? n : 0), y: s.y - (lado === 'cima' ? n : 0) };
  const { espacos, leva } = push(l, s, lado, n);
  const juntos = espacos.map((o) => (o.id === id ? novo : o));
  // Ao encolher, puxar o vizinho pode bater em outro: nesse caso ele fica onde está.
  if (n < 0 && juntos.some((a) => juntos.some((b) => a !== b && cross(a, b)))) return arrange(l, spacesOf(l).map((o) => (o.id === id ? novo : o)));
  return arrange(l, juntos, leva);
}

/** Largura e comprimento de uma vez. Cresce para a direita e para baixo; ao encolher, usa o lado que não tiver móvel. */
export function setSpaceSize(l: OfficeLayout, id: string, w: number, h: number): OfficeLayout {
  let out = l;
  for (const [lados, quer] of [[['direita', 'esquerda'], w], [['baixo', 'cima'], h]] as [Side[], number][]) {
    const s = spacesOf(out).find((o) => o.id === id);
    if (!s) throw new Error('Sala não encontrada.');
    const n = quer - (lados[0] === 'direita' ? s.w : s.h);
    if (!n) continue;
    try { out = resizeSpace(out, id, lados[0]!, n); } catch (e) {
      if (n > 0) throw e;
      out = resizeSpace(out, id, lados[1]!, n);
    }
  }
  return out;
}

export function updateSpace(l: OfficeLayout, id: string, p: Partial<Pick<Space, 'nome' | 'piso' | 'parede' | 'projeto'>>): OfficeLayout {
  const c = withSpaces(l);
  return { ...c, espacos: c.espacos!.map((s) => (s.id === id ? { ...s, ...p } : s)) };
}

export function moveSpace(l: OfficeLayout, id: string, x: number, y: number): OfficeLayout {
  const s = spacesOf(l).find((o) => o.id === id);
  if (!s || (s.x === x && s.y === y)) return l;
  return arrange(l, spacesOf(l).map((o) => (o === s ? { ...s, x, y } : o)), new Map([[id, { dx: x - s.x, dy: y - s.y }]]));
}

/** Posição com ímã: encosta nos vizinhos e alinha com as bordas deles. */
export function snapSpace(l: OfficeLayout, id: string, x: number, y: number): { x: number; y: number } {
  const s = spacesOf(l).find((o) => o.id === id)!;
  const ima = (v: number, op: number[]) => op.filter((o) => Math.abs(o - v) <= 1).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0] ?? v;
  const outros = spacesOf(l).filter((o) => o.id !== id);
  return {
    x: ima(x, outros.filter((o) => y < o.y + o.h + 2 && y + s.h > o.y - 2).flatMap((o) => [o.x + o.w, o.x - s.w, o.x, o.x + o.w - s.w])),
    y: ima(y, outros.filter((o) => x < o.x + o.w + 2 && x + s.w > o.x - 2).flatMap((o) => [o.y + o.h, o.y - s.h, o.y, o.y + o.h - s.h])),
  };
}

const lig = (a: string, b: string) => (p: [string, string]) => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a);
export const linked = (l: OfficeLayout, a: string, b: string): boolean => (l.ligacoes ?? []).some(lig(a, b));
export function toggleLink(l: OfficeLayout, a: string, b: string): OfficeLayout {
  const c = withSpaces(l);
  const tem = lig(a, b);
  return { ...c, ligacoes: linked(c, a, b) ? c.ligacoes!.filter((p) => !tem(p)) : [...(c.ligacoes ?? []), [a, b]] };
}

export function removeSpace(l: OfficeLayout, id: string): OfficeLayout {
  const resto = spacesOf(l).filter((s) => s.id !== id);
  if (!resto.some((s) => !s.corredor)) throw new Error('A planta precisa de pelo menos uma sala.');
  return arrange(l, resto);
}

/** Medidas da sala nova: vazia, ou com folga em volta dos móveis do modelo. */
export const newSpaceSize = (t?: RoomTemplate): { w: number; h: number } => (t ? { w: Math.max(9, t.w + 4), h: Math.max(8, t.h + 4) } : { w: 12, h: 10 });
/** Largura e comprimento de um corredor novo. */
export const HALL = { largura: 3, comprimento: 8 };

/**
 * Uma sala nova encostada em `de` e já ligada a ela. Com `corredor`, o que nasce é um corredor saindo da parede. Sem `lado`,
 * procura um que tenha lugar; se o lado pedido estiver ocupado, os vizinhos abrem espaço.
 */
export function addSpace(l: OfficeLayout, o: { de: string; lado?: Side; modelo?: RoomTemplate; nome?: string; corredor?: boolean; comprimento?: number }): { layout: OfficeLayout; id: string; lado: Side } {
  const todos = spacesOf(l);
  const s = todos.find((x) => x.id === o.de) ?? todos[0]!;
  if (todos.length >= MAX_SPACES) throw new Error(`A planta tem lugar para ${MAX_SPACES} salas e corredores.`);
  const medida = (lado: Side): { w: number; h: number } => {
    if (!o.corredor) return newSpaceSize(o.modelo);
    const c = o.comprimento ?? HALL.comprimento;
    return lado === 'direita' || lado === 'esquerda' ? { w: c, h: HALL.largura } : { w: HALL.largura, h: c };
  };
  const usados = new Set(todos.map((x) => x.nome));
  let nome = o.nome?.trim() || (o.corredor ? 'Corredor' : o.modelo?.nome ?? `Sala ${roomsOf(l).length + 1}`);
  for (let k = 2, base = nome; usados.has(nome); k++) nome = `${base} ${k}`;
  const id = `e${itemId()}`;
  const em = (lado: Side, k: number): Rect => { const { w, h } = medida(lado); return { w, h, x: lado === 'direita' ? s.x + s.w : lado === 'esquerda' ? s.x - w : s.x + k, y: lado === 'baixo' ? s.y + s.h : lado === 'cima' ? s.y - h : s.y + k }; };
  /** Encosto da parede de `s` com a do novo, e onde ele começa: no canto, ou no meio quando há corredor (menos ao longo dele). */
  const parede = (lado: Side) => {
    const m = medida(lado);
    const [a, b] = lado === 'direita' || lado === 'esquerda' ? [s.h, m.h] : [s.w, m.w];
    return { a, b, ini: (o.corredor || s.corredor) && !(s.corredor && a >= b && !o.corredor) ? Math.floor((a - b) / 2) : 0 };
  };
  const cabe = (r: Rect) => {
    const x0 = Math.min(0, r.x), y0 = Math.min(0, r.y);
    return !todos.some((x) => cross(x, r)) && Math.max(l.largura, r.x + r.w) - x0 <= MAX_WORLD && Math.max(l.altura, r.y + r.h) - y0 <= MAX_WORLD;
  };
  let lugar: Rect | undefined;
  let onde: Side = o.lado ?? 'direita';
  for (const lado of o.lado ? [o.lado] : SIDES) {
    const { a, b, ini } = parede(lado);
    const encosto = Math.min(3, a, b);
    // Do ponto de partida, deslizando pela parede sem perder o encosto.
    for (let k = 0; k <= a + b && !lugar; k++) for (const d of [ini + k, ini - k]) if (!lugar && d <= a - encosto && d >= encosto - b && cabe(em(lado, d))) lugar = em(lado, d);
    if (lugar) { onde = lado; break; }
  }
  let base = l;
  let espacos = todos;
  let leva: Map<string, { dx: number; dy: number }> | undefined;
  if (!lugar) {
    const m = medida(onde);
    ({ espacos, leva } = push(l, s, onde, onde === 'direita' || onde === 'esquerda' ? m.w : m.h));
    lugar = em(onde, parede(onde).ini);
    base = withSpaces(l);
  }
  const novo: Space = { id, nome, ...lugar, ...(o.corredor ? { corredor: true } : o.modelo?.piso ? { piso: o.modelo.piso } : {}) };
  const feito = arrange(base, [...espacos, novo], leva);
  const d = andou.get(feito);
  const eu = feito.espacos!.find((x) => x.id === id)!;
  const t = o.corredor ? undefined : o.modelo;
  const itens = t ? t.itens.map((i): OfficeItem => ({ ...i, id: itemId(), x: eu.x + Math.floor((eu.w - t.w) / 2) + i.x, y: eu.y + Math.floor((eu.h - t.h) / 2) + i.y })) : [];
  const layout: OfficeLayout = { ...feito, itens: [...feito.itens, ...itens], ligacoes: [...feito.ligacoes!, [s.id, id]] };
  andou.set(layout, { de: l, dx: d!.dx, dy: d!.dy });
  return { layout, id, lado: onde };
}

/** Um corredor saindo de `de` e, no fim dele, uma sala nova. */
export function addRoomByHall(l: OfficeLayout, o: { de: string; lado?: Side; modelo?: RoomTemplate; nome?: string }): { layout: OfficeLayout; id: string } {
  const nome = o.nome?.trim() || (o.modelo ? undefined : `Sala ${roomsOf(l).length + 1}`);
  let erro: unknown;
  // Um lado onde o corredor e a sala cabem em linha; senão, empurrando os vizinhos.
  for (const lado of o.lado ? [o.lado] : SIDES) {
    try {
      const c = addSpace(l, { de: o.de, lado, corredor: true, comprimento: 5 });
      const r = addSpace(c.layout, { de: c.id, lado, modelo: o.modelo, nome });
      const a = andou.get(c.layout)!, b = andou.get(r.layout)!;
      andou.set(r.layout, { de: l, dx: a.dx + b.dx, dy: a.dy + b.dy });
      return { layout: r.layout, id: r.id };
    } catch (e) { erro = e; }
  }
  throw erro;
}

/** Põe um agente para trabalhar numa sala: numa mesa livre de lá ou numa mesa nova (a sala cresce se não couber). A mesa antiga fica livre. */
export function seatAgent(l: OfficeLayout, id: string, agente: AgentKey): OfficeLayout {
  const na = (s: Space, i: OfficeItem) => inside(s, footprint(i));
  let s = spacesOf(l).find((e) => e.id === id);
  if (!s || s.corredor) throw new Error('Escolha uma sala.');
  if (l.itens.some((i) => i.agente === agente && na(s!, i))) return l;
  let out: OfficeLayout = { ...l, itens: l.itens.map((i) => { if (i.agente !== agente) return i; const { agente: _a, ...livre } = i; return livre; }) };
  const livre = out.itens.find((i) => isDesk(i.tipo) && !i.agente && na(s!, i));
  if (livre) return { ...out, itens: out.itens.map((i) => (i === livre ? { ...i, agente } : i)) };
  let spot = findSpot(out, 2, 2, [s]);
  if (!spot) {
    out = resizeSpace(out, id, 'baixo', 3);
    s = spacesOf(out).find((e) => e.id === id)!;
    spot = { x: s.x + 1, y: s.y + s.h - 2 };
  }
  return { ...out, itens: [...out.itens, { id: itemId(), tipo: 'mesa', x: spot.x, y: spot.y, rot: 0, modelo: 'classica', agente }] };
}

// ---------------------------------------------------------------------------------- portas, passarelas e caminhos

/** Passagem entre dois quadrados vizinhos: `a` no escritório, `b` do outro lado da parede. */
export interface Opening { a: { x: number; y: number }; b: { x: number; y: number } }
export interface Passages {
  portas: Opening[];
  /** Quadrados das passarelas, fora dos escritórios. */
  passarela: { x: number; y: number }[];
  /** Pares ligados sem lugar para uma passarela. */
  semCaminho: [string, string][];
}

interface Vao { lado: Side; k: number; larg: number }
const comprimento = (s: Rect, lado: Side) => (lado === 'direita' || lado === 'esquerda' ? s.h : s.w);
/** Quadrado de dentro da parede, na altura k. */
const borda = (s: Rect, lado: Side, k: number) => ({ x: lado === 'direita' ? s.x + s.w - 1 : lado === 'esquerda' ? s.x : s.x + k, y: lado === 'baixo' ? s.y + s.h - 1 : lado === 'cima' ? s.y : s.y + k });
const abre = (s: Rect, v: Vao): Opening[] => Array.from({ length: v.larg }, (_, i) => { const a = borda(s, v.lado, v.k + i); return { a, b: { x: a.x + DIR[v.lado][0], y: a.y + DIR[v.lado][1] } }; });

const passagens = new WeakMap<OfficeLayout, Passages>();
export function passages(l: OfficeLayout): Passages {
  let p = passagens.get(l);
  if (!p) { p = findPassages(l); passagens.set(l, p); }
  return p;
}

function findPassages(l: OfficeLayout): Passages {
  const out: Passages = { portas: [], passarela: [], semCaminho: [] };
  if (!l.espacos?.length || !l.ligacoes?.length) return out;
  const W = l.largura, H = l.altura;
  const cheio = blockedGrid(l);
  const ocupado = (p: { x: number; y: number }) => (cheio[p.y * W + p.x] ? 1 : 0);
  const passarela = new Set<number>();
  for (const [ia, ib] of l.ligacoes) {
    const A = l.espacos.find((s) => s.id === ia), B = l.espacos.find((s) => s.id === ib);
    if (!A || !B) continue;
    // Encostados: uma porta na parede que dividem, onde não há móvel e o mais perto do meio dela.
    const lado: Side | undefined = A.x + A.w === B.x ? 'direita' : B.x + B.w === A.x ? 'esquerda' : A.y + A.h === B.y ? 'baixo' : B.y + B.h === A.y ? 'cima' : undefined;
    if (lado) {
      const deitado = lado === 'direita' || lado === 'esquerda';
      const de = deitado ? Math.max(A.y, B.y) - A.y : Math.max(A.x, B.x) - A.x;
      const ate = deitado ? Math.min(A.y + A.h, B.y + B.h) - A.y : Math.min(A.x + A.w, B.x + B.w) - A.x;
      if (ate > de) {
        const larg = Math.min(2, ate - de);
        let melhor: { o: Opening[]; c: number } | undefined;
        for (let k = de; k + larg <= ate; k++) {
          const o = abre(A, { lado, k, larg });
          const c = o.reduce((n, q) => n + (ocupado(q.a) + ocupado(q.b)) * 1000, 0) + Math.abs(k + larg / 2 - (de + ate) / 2);
          if (!melhor || c < melhor.c) melhor = { o, c };
        }
        out.portas.push(...melhor!.o);
        continue;
      }
    }
    const r = walkway(l.espacos, W, H, A, B, 2, ocupado) ?? walkway(l.espacos, W, H, A, B, 1, ocupado);
    if (!r) { out.semCaminho.push([ia, ib]); continue; }
    out.portas.push(...r.portas);
    for (const q of r.cels) passarela.add(q);
  }
  out.passarela = [...passarela].map((q) => ({ x: q % W, y: Math.floor(q / W) }));
  return out;
}

/** Passarela de `larg` quadrados entre dois escritórios, pelo vazio, com o mínimo de curvas (Dijkstra por quadrado e direção). */
function walkway(espacos: Space[], W: number, H: number, A: Space, B: Space, larg: number, ocupado: (p: { x: number; y: number }) => number): { portas: Opening[]; cels: number[] } | undefined {
  const vazio = new Uint8Array(W * H).fill(1);
  for (const s of espacos) for (let y = s.y; y < s.y + s.h; y++) vazio.fill(0, y * W + s.x, y * W + s.x + s.w);
  const livre = (x: number, y: number) => {
    if (x < 0 || y < 0 || x + larg > W || y + larg > H) return false;
    for (let j = 0; j < larg; j++) for (let i = 0; i < larg; i++) if (!vazio[(y + j) * W + x + i]) return false;
    return true;
  };
  const vaos = (s: Space) => SIDES.flatMap((lado, d) => {
    const n = comprimento(s, lado);
    return Array.from({ length: Math.max(0, n - larg + 1) }, (_, k) => {
      const v: Vao = { lado, k, larg };
      const o = abre(s, v);
      const p = o[0]!.b;
      const x = lado === 'esquerda' ? p.x - larg + 1 : p.x, y = lado === 'cima' ? p.y - larg + 1 : p.y;
      return { v, d, x, y, c: Math.abs(k + larg / 2 - n / 2) * 0.12 + o.reduce((m, q) => m + ocupado(q.a) * 50, 0) };
    }).filter((q) => livre(q.x, q.y));
  });
  const key = (x: number, y: number, d: number) => (y * W + x) * 4 + d;
  const custo = new Map<number, number>();
  const veio = new Map<number, number>();
  const ini = new Map<number, Vao>();
  const fila: [number, number][] = [];
  const poe = (c: number, k: number) => { let i = fila.push([c, k]) - 1; while (i) { const p = (i - 1) >> 1; if (fila[p]![0] <= c) break; fila[i] = fila[p]!; i = p; } fila[i] = [c, k]; };
  const tira = (): [number, number] => {
    const t = fila[0]!, u = fila.pop()!;
    if (fila.length) { let i = 0; for (;;) { let f = 2 * i + 1; if (f >= fila.length) break; if (f + 1 < fila.length && fila[f + 1]![0] < fila[f]![0]) f++; if (fila[f]![0] >= u[0]) break; fila[i] = fila[f]!; i = f; } fila[i] = u; }
    return t;
  };
  for (const q of vaos(A)) { const k = key(q.x, q.y, q.d); if (q.c < (custo.get(k) ?? Infinity)) { custo.set(k, q.c); ini.set(k, q.v); poe(q.c, k); } }
  const fim = new Map<number, { v: Vao; d: number; c: number }[]>();
  for (const q of vaos(B)) { const k = q.y * W + q.x; fim.set(k, [...(fim.get(k) ?? []), q]); }
  let melhor: { k: number; v: Vao; c: number } | undefined;
  while (fila.length) {
    const [c, k] = tira();
    if (c > custo.get(k)!) continue;
    if (melhor && c >= melhor.c) break;
    const d = k & 3, q = k >> 2, x = q % W, y = Math.floor(q / W);
    // Chega de frente para a parede de B (o lado oposto ao do andar) ou paga a curva.
    for (const f of fim.get(q) ?? []) { const t = c + f.c + ((f.d + 2) % 4 === d ? 0 : 1.5); if (!melhor || t < melhor.c) melhor = { k, v: f.v, c: t }; }
    SIDES.forEach((s, nd) => {
      const nx = x + DIR[s][0], ny = y + DIR[s][1];
      if (!livre(nx, ny)) return;
      const nk = key(nx, ny, nd), nc = c + 1 + (nd === d ? 0 : 1.5);
      if (nc < (custo.get(nk) ?? Infinity)) { custo.set(nk, nc); veio.set(nk, k); ini.delete(nk); poe(nc, nk); }
    });
  }
  if (!melhor) return undefined;
  const cels = new Set<number>();
  let k: number = melhor.k;
  for (;;) {
    const q = k >> 2;
    for (let j = 0; j < larg; j++) for (let i = 0; i < larg; i++) cels.add(q + j * W + i);
    const p = ini.has(k) ? undefined : veio.get(k);
    if (p === undefined) break;
    k = p;
  }
  return { portas: [...abre(A, ini.get(k)!), ...abre(B, melhor.v)], cels: [...cels] };
}

export interface WalkGrid { blocked: boolean[]; passa: (a: number, b: number) => boolean }
/** Onde se anda: escritórios e passarelas, atravessando paredes só pelas portas. */
export function walkGrid(l: OfficeLayout): WalkGrid {
  const blocked = blockedGrid(l);
  if (!l.espacos?.length) return { blocked, passa: () => true };
  const W = l.largura;
  const zona = new Int16Array(W * l.altura).fill(-1);
  l.espacos.forEach((s, i) => { for (let y = s.y; y < s.y + s.h; y++) zona.fill(i, y * W + s.x, y * W + s.x + s.w); });
  const p = passages(l);
  for (const q of p.passarela) { zona[q.y * W + q.x] = -2; blocked[q.y * W + q.x] = false; }
  const n = zona.length;
  const portas = new Set(p.portas.flatMap(({ a, b }) => { const i = a.y * W + a.x, j = b.y * W + b.x; return [i * n + j, j * n + i]; }));
  return { blocked, passa: (a, b) => zona[a] === zona[b] || portas.has(a * n + b) };
}

// ---------------------------------------------------------------------------------- mesas

/**
 * Uma mesa para cada agente: quem já tem fica, os outros pegam as mesas livres na ordem e, se faltar, entra uma mesa nova
 * (sem lugar, a sala com mais mesas cresce para baixo). Mesa de agente que não existe mais fica livre. Devolve o mesmo
 * objeto se nada mudou.
 */
export function ensureDesks(layout: OfficeLayout, agentes: AgentKey[]): OfficeLayout {
  const quer = new Set(agentes);
  const tem = new Set<AgentKey>();
  let mudou = false;
  let out: OfficeLayout = {
    ...layout,
    itens: layout.itens.map((i) => {
      if (!isDesk(i.tipo) || !i.agente) return i;
      if (quer.has(i.agente) && !tem.has(i.agente)) { tem.add(i.agente); return i; }
      mudou = true;
      const { agente: _a, ...livre } = i;
      return livre;
    }),
  };
  for (const a of agentes) {
    if (tem.has(a)) continue;
    tem.add(a);
    mudou = true;
    const livre = out.itens.findIndex((i) => isDesk(i.tipo) && !i.agente);
    if (livre >= 0) {
      out = { ...out, itens: out.itens.map((i, k) => (k === livre ? { ...i, agente: a } : i)) };
      continue;
    }
    let spot = findSpot(out, 2, 2);
    if (!spot) {
      const mesas = (s: Space) => out.itens.filter((i) => isDesk(i.tipo) && inside(s, footprint(i))).length;
      for (const s of [...roomsOf(out)].sort((x, y) => mesas(y) - mesas(x))) {
        try { out = resizeSpace(out, s.id, 'baixo', 3); spot = { x: s.x + 1, y: s.y + s.h + 1 }; break; } catch { /* no limite: tenta o próximo */ }
      }
      if (!spot) break;
    }
    out = { ...out, itens: [...out.itens, { id: itemId(), tipo: 'mesa', x: spot.x, y: spot.y, rot: 0, modelo: 'classica', agente: a }] };
  }
  return mudou ? out : layout;
}
