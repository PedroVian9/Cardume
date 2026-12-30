// Planta do escritório virtual: catálogo de móveis (medidas, assentos), colisão, caminhos, plantas prontas e salas
// prontas. Regras puras, usadas pela interface (desenho e edição) e pelo processo principal (torneio e mesas).
// Os vários escritórios da planta (criar, mover, ligar por portas e passarelas) ficam em office-spaces.ts.
//
// Unidade: 1 = um quadrado do piso. x cresce para a direita da planta e y para baixo. `rot` gira de 90 em 90 graus.

import type { AgentKey } from './office.ts';

export type Rot = 0 | 1 | 2 | 3;
export type FloorId = 'concreto' | 'madeira' | 'carpete' | 'azulejo' | 'xadrez' | 'grama';
export const FLOORS: { id: FloorId; nome: string }[] = [
  { id: 'concreto', nome: 'Concreto' }, { id: 'madeira', nome: 'Madeira' }, { id: 'carpete', nome: 'Carpete' },
  { id: 'azulejo', nome: 'Azulejo' }, { id: 'xadrez', nome: 'Xadrez' }, { id: 'grama', nome: 'Grama' },
];
export const WALLS = ['#2b2a35', '#33303f', '#26313a', '#35302a', '#3a2b33', '#2a352e'];

export type FurnitureCategory = 'mesas' | 'reuniao' | 'descanso' | 'copa' | 'lazer' | 'paineis' | 'decoracao';
export const CATEGORIES: { id: FurnitureCategory; nome: string }[] = [
  { id: 'mesas', nome: 'Mesas' }, { id: 'reuniao', nome: 'Reunião' }, { id: 'descanso', nome: 'Descanso' }, { id: 'copa', nome: 'Copa' },
  { id: 'lazer', nome: 'Lazer' }, { id: 'paineis', nome: 'Painéis' }, { id: 'decoracao', nome: 'Decoração' },
];

export interface Rect { x: number; y: number; w: number; h: number }
export interface Seat { x: number; y: number; /** Altura do assento, em quadrados. */ z: number }
export interface Part extends Rect {
  /** Dá para andar por cima (cadeira, tapete). */
  anda?: boolean;
}

export type FurnitureId =
  | 'mesa' | 'mesa-chefe' | 'mesa-reuniao' | 'mesa-redonda' | 'recepcao'
  | 'sofa' | 'poltrona' | 'puff' | 'mesa-centro' | 'cabine'
  | 'bancada' | 'geladeira' | 'cafeteira' | 'maquina' | 'bebedouro' | 'mesa-alta' | 'microondas'
  | 'pingue-pongue' | 'dardos' | 'fliperama' | 'tv' | 'cama-pet' | 'tigela'
  | 'mural' | 'quadro' | 'painel-equipe'
  | 'tapete' | 'planta' | 'planta-baixa' | 'estante' | 'luminaria' | 'aquario' | 'servidor' | 'impressora' | 'lixeira' | 'relogio' | 'divisoria';

export interface FurnitureSpec {
  nome: string;
  categoria: FurnitureCategory;
  w: number;
  h: number;
  partes: Part[];
  assentos?: Seat[];
  /** Fica no chão, embaixo de tudo (tapete). */
  plano?: boolean;
  cores: string[];
  modelos?: { id: string; nome: string }[];
  /** Onde alguém para para usar (café, fliperama): do lado da frente (y para baixo). */
  uso?: { x: number; y: number }[];
}

const MESA_MODELOS = [
  ['classica', 'Clássica'], ['analista', 'Analista'], ['dev', 'Dev'], ['gamer', 'Gamer'], ['estudio', 'Estúdio criativo'], ['trader', 'Trader'],
  ['streamer', 'Streamer'], ['retro', 'Retrô'], ['bancada', 'Bancada maker'], ['aconchego', 'Aconchego'], ['empe', 'Em pé'], ['esteira', 'Com esteira'], ['balcao', 'Balcão'],
].map(([id, nome]) => ({ id: id!, nome: nome! }));
const CHEFE_MODELOS = [
  ['executiva', 'Executiva'], ['comando', 'Central de comando'], ['vidro', 'Vidro'], ['produtor', 'Produtor'], ['arquiteto', 'Arquiteto'],
  ['capitao', 'Capitão'], ['zen', 'Jardim zen'], ['dados', 'Dados'], ['trono', 'Trono gamer'], ['pulpito', 'Púlpito'], ['guerra', 'Mesa de guerra'], ['classica', 'Clássica'],
].map(([id, nome]) => ({ id: id!, nome: nome! }));
/** Modelos em que se trabalha de pé: sem cadeira. */
export const STANDING = new Set(['empe', 'esteira', 'balcao', 'pulpito', 'guerra']);

const solid = (w: number, h: number): Part[] => [{ x: 0, y: 0, w, h }];
const TECIDO = ['#5b4b8a', '#3f5f8a', '#3d7a72', '#8a4b5b', '#8a6a3f', '#4a4d57'];
const MADEIRA = ['#8a6547', '#6b4a35', '#b08a62', '#4b4350', '#d8d2c8', '#2f3440'];

export const FURNITURE: Record<FurnitureId, FurnitureSpec> = {
  mesa: {
    nome: 'Mesa de trabalho', categoria: 'mesas', w: 2, h: 2, cores: MADEIRA, modelos: MESA_MODELOS,
    partes: [{ x: 0.5, y: 0, w: 1, h: 1, anda: true }, { x: 0, y: 1, w: 2, h: 1 }], assentos: [{ x: 1, y: 0.56, z: 0.32 }],
  },
  'mesa-chefe': {
    nome: 'Mesa de chefe', categoria: 'mesas', w: 3, h: 2, cores: MADEIRA, modelos: CHEFE_MODELOS,
    partes: [{ x: 1, y: 0, w: 1, h: 1, anda: true }, { x: 0, y: 1, w: 3, h: 1 }], assentos: [{ x: 1.5, y: 0.56, z: 0.34 }],
  },
  'mesa-reuniao': {
    nome: 'Mesa de reunião', categoria: 'reuniao', w: 4, h: 4, cores: MADEIRA,
    partes: [{ x: 0, y: 0, w: 4, h: 1, anda: true }, { x: 0, y: 1, w: 4, h: 2 }, { x: 0, y: 3, w: 4, h: 1, anda: true }],
    assentos: [
      { x: 0.7, y: 0.56, z: 0.3 }, { x: 1.57, y: 0.56, z: 0.3 }, { x: 2.43, y: 0.56, z: 0.3 }, { x: 3.3, y: 0.56, z: 0.3 },
      { x: 0.7, y: 3.44, z: 0.3 }, { x: 1.57, y: 3.44, z: 0.3 }, { x: 2.43, y: 3.44, z: 0.3 }, { x: 3.3, y: 3.44, z: 0.3 },
    ],
  },
  'mesa-redonda': {
    nome: 'Mesa redonda', categoria: 'reuniao', w: 3, h: 3, cores: MADEIRA,
    partes: [{ x: 1, y: 0, w: 1, h: 1, anda: true }, { x: 0, y: 1, w: 1, h: 1, anda: true }, { x: 1, y: 1, w: 1, h: 1 }, { x: 2, y: 1, w: 1, h: 1, anda: true }, { x: 1, y: 2, w: 1, h: 1, anda: true }],
    assentos: [{ x: 1.5, y: 0.6, z: 0.3 }, { x: 0.6, y: 1.5, z: 0.3 }, { x: 2.4, y: 1.5, z: 0.3 }, { x: 1.5, y: 2.4, z: 0.3 }],
  },
  recepcao: { nome: 'Recepção', categoria: 'reuniao', w: 3, h: 1, cores: MADEIRA, partes: solid(3, 1), uso: [{ x: 0.5, y: 1.5 }, { x: 1.5, y: 1.5 }, { x: 2.5, y: 1.5 }] },
  sofa: { nome: 'Sofá', categoria: 'descanso', w: 3, h: 1, cores: TECIDO, partes: solid(3, 1), assentos: [{ x: 0.75, y: 0.66, z: 0.34 }, { x: 1.5, y: 0.66, z: 0.34 }, { x: 2.25, y: 0.66, z: 0.34 }] },
  poltrona: { nome: 'Poltrona', categoria: 'descanso', w: 1, h: 1, cores: TECIDO, partes: solid(1, 1), assentos: [{ x: 0.5, y: 0.62, z: 0.34 }] },
  puff: { nome: 'Puff', categoria: 'descanso', w: 1, h: 1, cores: TECIDO, partes: solid(1, 1), assentos: [{ x: 0.5, y: 0.5, z: 0.3 }] },
  'mesa-centro': { nome: 'Mesa de centro', categoria: 'descanso', w: 2, h: 1, cores: MADEIRA, partes: solid(2, 1) },
  cabine: { nome: 'Cabine de foco', categoria: 'descanso', w: 1, h: 1, cores: ['#3a3d4a', '#5b4b8a', '#3d7a72'], partes: solid(1, 1), assentos: [{ x: 0.5, y: 0.55, z: 0.26 }] },
  bancada: { nome: 'Bancada da copa', categoria: 'copa', w: 2, h: 1, cores: MADEIRA, partes: solid(2, 1), uso: [{ x: 0.5, y: 1.5 }, { x: 1.5, y: 1.5 }] },
  geladeira: { nome: 'Geladeira', categoria: 'copa', w: 1, h: 1, cores: ['#aeb4c0', '#c9584f', '#3d7a72', '#3a3d4a'], partes: solid(1, 1), uso: [{ x: 0.5, y: 1.5 }] },
  cafeteira: { nome: 'Cafeteira', categoria: 'copa', w: 1, h: 1, cores: ['#3a3d4a', '#8a3f3f', '#aeb4c0'], partes: solid(1, 1), uso: [{ x: 0.5, y: 1.5 }] },
  microondas: { nome: 'Micro-ondas', categoria: 'copa', w: 1, h: 1, cores: ['#3a3d4a', '#aeb4c0'], partes: solid(1, 1), uso: [{ x: 0.5, y: 1.5 }] },
  maquina: { nome: 'Máquina de lanches', categoria: 'copa', w: 1, h: 1, cores: ['#7c4dff', '#c9584f', '#2f7fe6'], partes: solid(1, 1), uso: [{ x: 0.5, y: 1.5 }] },
  bebedouro: { nome: 'Bebedouro', categoria: 'copa', w: 1, h: 1, cores: ['#d5dae3', '#3a3d4a'], partes: solid(1, 1), uso: [{ x: 0.5, y: 1.5 }] },
  'mesa-alta': { nome: 'Mesa alta', categoria: 'copa', w: 1, h: 1, cores: MADEIRA, partes: solid(1, 1), uso: [{ x: 0.5, y: 1.5 }, { x: -0.5, y: 0.5 }, { x: 1.5, y: 0.5 }] },
  'pingue-pongue': { nome: 'Mesa de pingue-pongue', categoria: 'lazer', w: 3, h: 2, cores: ['#2f6f5f', '#2f5f9a', '#6a3f8a'], partes: solid(3, 2), uso: [{ x: -0.5, y: 1 }, { x: 3.5, y: 1 }] },
  dardos: { nome: 'Alvo de dardos', categoria: 'lazer', w: 1, h: 1, cores: ['#8a6547', '#3a3d4a'], partes: solid(1, 1), uso: [{ x: 0.5, y: 2.5 }, { x: 1.5, y: 2.5 }] },
  fliperama: { nome: 'Fliperama', categoria: 'lazer', w: 1, h: 1, cores: ['#7c4dff', '#df2986', '#17b3a3'], partes: solid(1, 1), uso: [{ x: 0.5, y: 1.5 }] },
  tv: { nome: 'TV', categoria: 'lazer', w: 2, h: 1, cores: ['#2f3440', '#8a6547'], partes: solid(2, 1), uso: [{ x: 1, y: 2.5 }] },
  'cama-pet': { nome: 'Cama do bicho', categoria: 'lazer', w: 1, h: 1, cores: TECIDO, partes: [{ x: 0, y: 0, w: 1, h: 1, anda: true }] },
  tigela: { nome: 'Tigela do bicho', categoria: 'lazer', w: 1, h: 1, cores: ['#c9584f', '#2f7fe6', '#22c377'], partes: [{ x: 0, y: 0, w: 1, h: 1, anda: true }] },
  mural: { nome: 'Mural de avisos', categoria: 'paineis', w: 2, h: 1, cores: ['#8a6547', '#3a3d4a'], partes: solid(2, 1), uso: [{ x: 1, y: 1.5 }] },
  quadro: { nome: 'Quadro branco', categoria: 'paineis', w: 2, h: 1, cores: ['#e8eaf0', '#23262f'], partes: solid(2, 1), uso: [{ x: 1, y: 1.5 }] },
  'painel-equipe': { nome: 'Painel da equipe', categoria: 'paineis', w: 2, h: 1, cores: ['#23262f', '#8a6547', '#e8eaf0'], partes: solid(2, 1), modelos: [{ id: 'tela', nome: 'Tela' }, { id: 'cortica', nome: 'Cortiça' }, { id: 'branco', nome: 'Quadro' }], uso: [{ x: 1, y: 1.5 }] },
  tapete: { nome: 'Tapete', categoria: 'decoracao', w: 4, h: 3, plano: true, cores: ['#4a3f78', '#2f5570', '#6b3f4f', '#3d5a4a', '#5a5246', '#3a3c46'], partes: [{ x: 0, y: 0, w: 4, h: 3, anda: true }], modelos: [{ id: 'grande', nome: 'Grande' }, { id: 'redondo', nome: 'Redondo' }] },
  planta: { nome: 'Planta alta', categoria: 'decoracao', w: 1, h: 1, cores: ['#d8d2c8', '#4a4d57', '#b0664a'], partes: solid(1, 1), modelos: [{ id: 'ficus', nome: 'Ficus' }, { id: 'palmeira', nome: 'Palmeira' }, { id: 'cacto', nome: 'Cacto' }] },
  'planta-baixa': { nome: 'Vaso pequeno', categoria: 'decoracao', w: 1, h: 1, cores: ['#b0664a', '#d8d2c8', '#5b4b8a'], partes: solid(1, 1) },
  estante: { nome: 'Estante', categoria: 'decoracao', w: 2, h: 1, cores: MADEIRA, partes: solid(2, 1), uso: [{ x: 1, y: 1.5 }] },
  luminaria: { nome: 'Luminária', categoria: 'decoracao', w: 1, h: 1, cores: ['#f3d9a4', '#a585ff', '#8fd3ff'], partes: solid(1, 1) },
  aquario: { nome: 'Aquário', categoria: 'decoracao', w: 2, h: 1, cores: ['#2f7fa6', '#3d7a72'], partes: solid(2, 1), uso: [{ x: 1, y: 1.5 }] },
  servidor: { nome: 'Servidor', categoria: 'decoracao', w: 1, h: 1, cores: ['#23262f', '#3a3d4a'], partes: solid(1, 1), uso: [{ x: 0.5, y: 1.5 }] },
  impressora: { nome: 'Impressora', categoria: 'decoracao', w: 1, h: 1, cores: ['#c9ced8', '#3a3d4a'], partes: solid(1, 1), uso: [{ x: 0.5, y: 1.5 }] },
  lixeira: { nome: 'Lixeira', categoria: 'decoracao', w: 1, h: 1, cores: ['#4a4d57', '#3d7a72'], partes: solid(1, 1) },
  relogio: { nome: 'Relógio de pé', categoria: 'decoracao', w: 1, h: 1, cores: MADEIRA, partes: solid(1, 1) },
  divisoria: { nome: 'Divisória de vidro', categoria: 'decoracao', w: 2, h: 1, cores: ['#a585ff', '#8fd3ff', '#aeb4c0'], partes: [{ x: 0, y: 0.4, w: 2, h: 0.2 }] },
};
export const FURNITURE_IDS = Object.keys(FURNITURE) as FurnitureId[];
export const isDesk = (t: FurnitureId): boolean => t === 'mesa' || t === 'mesa-chefe';
/** Mesas onde se faz reunião e daily. */
export const isTable = (t: FurnitureId): boolean => t === 'mesa-reuniao' || t === 'mesa-redonda';

export interface OfficeItem {
  id: string;
  tipo: FurnitureId;
  x: number;
  y: number;
  rot: Rot;
  cor?: string;
  modelo?: string;
  /** Dono da mesa. */
  agente?: AgentKey;
  /** Equipe do painel. */
  equipe?: string;
  /** Mesa da daily geral, com todas as equipes. Uma por planta. */
  central?: boolean;
}

/** Uma sala (ou um corredor) da planta: um retângulo com piso e paredes próprios. */
export interface Space extends Rect {
  id: string;
  nome: string;
  piso?: FloorId;
  parede?: string;
  /** Corredor: pode ser estreito, não recebe mesas e não entra na lista de salas. */
  corredor?: boolean;
  /** Projeto da sala (id nos dados locais): o pedido rápido aos agentes dela já começa nele. */
  projeto?: string;
}

export interface OfficeLayout {
  /** Medidas da planta toda, de ponta a ponta dos escritórios. */
  largura: number;
  altura: number;
  piso: FloorId;
  parede: string;
  /** Quadrados pintados: "x,y" para o piso. */
  pintura: Record<string, FloorId>;
  itens: OfficeItem[];
  /** As salas e os corredores da planta. Sem a lista, a planta é uma sala só (`spacesOf`). O que está fora deles é vazio. */
  espacos?: Space[];
  /** Pares ligados: por uma porta quando se encostam, por um corredor traçado sozinho quando não. */
  ligacoes?: [string, string][];
}

export const MIN_SIZE = 8;
/** Lado de uma sala, em quadrados. */
export const MIN_SPACE = 5;
/** Lado de um corredor. */
export const MIN_HALL = 2;
export const minSide = (s: Pick<Space, 'corredor'>): number => (s.corredor ? MIN_HALL : MIN_SPACE);
export const MAX_SIZE = 60;
/** Salas e corredores somados. */
export const MAX_SPACES = 32;
/** Lado da planta com todas as salas. */
export const MAX_WORLD = 140;
export const MAIN_SPACE = 'principal';

export const spacesOf = (l: OfficeLayout): Space[] => (l.espacos?.length ? l.espacos : [{ id: MAIN_SPACE, nome: 'Escritório principal', x: 0, y: 0, w: l.largura, h: l.altura }]);
/** Só as salas, sem os corredores. */
export const roomsOf = (l: OfficeLayout): Space[] => { const s = spacesOf(l).filter((e) => !e.corredor); return s.length ? s : spacesOf(l); };
export const inside = (s: Rect, r: Rect): boolean => r.x >= s.x && r.y >= s.y && r.x + r.w <= s.x + s.w && r.y + r.h <= s.y + s.h;
/** Escritório onde fica um quadrado do piso. */
export const spaceAt = (l: OfficeLayout, x: number, y: number): Space | undefined => spacesOf(l).find((s) => inside(s, { x, y, w: 1, h: 1 }));

// ---------------------------------------------------------------------------------- geometria

/** Um ponto dentro de uma área w x h, depois de girar `rot` vezes 90 graus (sentido horário). */
export function spin(x: number, y: number, w: number, h: number, rot: Rot): { x: number; y: number } {
  if (rot === 1) return { x: h - y, y: x };
  if (rot === 2) return { x: w - x, y: h - y };
  if (rot === 3) return { x: y, y: w - x };
  return { x, y };
}
export function spinRect(r: Rect, w: number, h: number, rot: Rot): Rect {
  const a = spin(r.x, r.y, w, h, rot);
  const b = spin(r.x + r.w, r.y + r.h, w, h, rot);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}
export const addRot = (a: number, b: number): Rot => ((((a + b) % 4) + 4) % 4) as Rot;

/** Área do móvel na planta. */
export function footprint(i: Pick<OfficeItem, 'tipo' | 'x' | 'y' | 'rot'>): Rect {
  const s = FURNITURE[i.tipo];
  return i.rot % 2 ? { x: i.x, y: i.y, w: s.h, h: s.w } : { x: i.x, y: i.y, w: s.w, h: s.h };
}
/** Ponto do móvel (medidas dele, sem giro) na planta. */
export function itemPoint(i: Pick<OfficeItem, 'tipo' | 'x' | 'y' | 'rot'>, x: number, y: number): { x: number; y: number } {
  const s = FURNITURE[i.tipo];
  const p = spin(x, y, s.w, s.h, i.rot);
  return { x: i.x + p.x, y: i.y + p.y };
}
export function seatsOf(i: OfficeItem): Seat[] {
  const de_pe = isDesk(i.tipo) && STANDING.has(i.modelo ?? '');
  return (FURNITURE[i.tipo].assentos ?? []).map((a) => ({ ...itemPoint(i, a.x, a.y), z: de_pe ? 0 : a.z }));
}
export const usesOf = (i: OfficeItem): { x: number; y: number }[] => (FURNITURE[i.tipo].uso ?? []).map((u) => itemPoint(i, u.x, u.y));

export const cross = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export type PlaceProblem = 'fora' | 'sobre';
/** Por que o móvel não cabe ali; undefined se cabe. Tapete pode ficar embaixo de tudo. */
export function placeProblem(layout: OfficeLayout, i: Pick<OfficeItem, 'tipo' | 'x' | 'y' | 'rot'>, ignorar: ReadonlySet<string> = new Set()): { tipo: PlaceProblem; com?: OfficeItem } | undefined {
  const r = footprint(i);
  if (!spacesOf(layout).some((s) => inside(s, r))) return { tipo: 'fora' };
  if (FURNITURE[i.tipo].plano) return undefined;
  const com = layout.itens.find((o) => !ignorar.has(o.id) && !FURNITURE[o.tipo].plano && cross(footprint(o), r));
  return com ? { tipo: 'sobre', com } : undefined;
}

/** Quadrados onde não dá para andar: móveis e o vazio entre os escritórios. */
export function blockedGrid(layout: OfficeLayout): boolean[] {
  const g = new Array<boolean>(layout.largura * layout.altura).fill(!!layout.espacos?.length);
  for (const s of layout.espacos ?? []) for (let y = s.y; y < s.y + s.h; y++) g.fill(false, y * layout.largura + s.x, y * layout.largura + s.x + s.w);
  for (const i of layout.itens) {
    const s = FURNITURE[i.tipo];
    if (s.plano) continue;
    for (const p of s.partes) {
      if (p.anda) continue;
      const r = spinRect(p, s.w, s.h, i.rot);
      for (let y = Math.max(0, Math.floor(i.y + r.y)); y < Math.min(layout.altura, Math.ceil(i.y + r.y + r.h)); y++) {
        for (let x = Math.max(0, Math.floor(i.x + r.x)); x < Math.min(layout.largura, Math.ceil(i.x + r.x + r.w)); x++) g[y * layout.largura + x] = true;
      }
    }
  }
  return g;
}

const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]] as const;

/**
 * Caminho entre dois pontos da planta, em volta dos móveis (A*). O ponto de partida e o de chegada podem ser um assento em cima
 * de um móvel. `passa` diz se dá para ir de um quadrado ao vizinho (paredes e portas). Sem caminho: undefined.
 */
export function findPath(blocked: readonly boolean[], w: number, h: number, de: { x: number; y: number }, ate: { x: number; y: number }, passa: (a: number, b: number) => boolean = () => true): { x: number; y: number }[] | undefined {
  const cell = (v: number, max: number) => Math.min(max - 1, Math.max(0, Math.floor(v)));
  const sx = cell(de.x, w), sy = cell(de.y, h), tx = cell(ate.x, w), ty = cell(ate.y, h);
  const start = sy * w + sx, goal = ty * w + tx;
  if (start === goal) return [ate];
  const free = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && (!blocked[y * w + x] || y * w + x === goal || y * w + x === start);
  const cost = new Float64Array(w * h).fill(Infinity);
  const from = new Int32Array(w * h).fill(-1);
  const done = new Uint8Array(w * h);
  const est = (i: number) => { const dx = Math.abs((i % w) - tx), dy = Math.abs(Math.floor(i / w) - ty); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  const open: number[] = [start];
  cost[start] = 0;
  while (open.length) {
    let bi = 0;
    let bf = Infinity;
    for (let k = 0; k < open.length; k++) { const f = cost[open[k]!]! + est(open[k]!); if (f < bf) { bf = f; bi = k; } }
    const cur = open.splice(bi, 1)[0]!;
    if (cur === goal) {
      const out: { x: number; y: number }[] = [];
      for (let i = from[goal]!; i !== start && i >= 0; i = from[i]!) out.push({ x: (i % w) + 0.5, y: Math.floor(i / w) + 0.5 });
      out.reverse();
      // Pontos em linha reta viram um trecho só.
      const reto = out.filter((p, i) => { const a = out[i - 1], b = out[i + 1]; return !a || !b || (b.x - p.x) !== (p.x - a.x) || (b.y - p.y) !== (p.y - a.y); });
      return [...reto, ate];
    }
    if (done[cur]) continue;
    done[cur] = 1;
    const cx = cur % w, cy = Math.floor(cur / w);
    for (const [dx, dy, c] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (!free(nx, ny)) continue;
      const n = ny * w + nx;
      if (dx && dy) {
        // Não corta quina de móvel nem de parede.
        const a = cy * w + nx, b = ny * w + cx;
        if (!free(nx, cy) || !free(cx, ny) || !passa(cur, a) || !passa(cur, b) || !passa(a, n) || !passa(b, n)) continue;
      } else if (!passa(cur, n)) continue;
      const g = cost[cur]! + c;
      if (g < cost[n]!) { cost[n] = g; from[n] = cur; if (!done[n]) open.push(n); }
    }
  }
  return undefined;
}

/** Quadrado livre mais perto de um ponto. */
export function nearestFree(blocked: readonly boolean[], w: number, h: number, p: { x: number; y: number }, fora: ReadonlySet<number> = new Set()): { x: number; y: number } {
  let best = { x: Math.min(w - 0.5, Math.max(0.5, p.x)), y: Math.min(h - 0.5, Math.max(0.5, p.y)) };
  let bd = Infinity;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (blocked[y * w + x] || fora.has(y * w + x)) continue;
    const d = (x + 0.5 - p.x) ** 2 + (y + 0.5 - p.y) ** 2;
    if (d < bd) { bd = d; best = { x: x + 0.5, y: y + 0.5 }; }
  }
  return best;
}

/** A frente do escritório, onde quem precisa de você faz fila: na frente da recepção, ou no meio da borda de baixo. */
export function frontSpots(layout: OfficeLayout, blocked: readonly boolean[], n = 5): { x: number; y: number }[] {
  const desk = layout.itens.find((i) => i.tipo === 'recepcao');
  const base = desk ? usesOf(desk) : [];
  const out: { x: number; y: number }[] = [];
  const usados = new Set<number>();
  const sp = roomsOf(layout)[0]!;
  const alvo = desk ? base[1]! : { x: sp.x + sp.w / 2, y: sp.y + sp.h - 0.5 };
  for (let k = 0; k < n; k++) {
    const p = nearestFree(blocked, layout.largura, layout.altura, base[k] ?? alvo, usados);
    usados.add(Math.floor(p.y) * layout.largura + Math.floor(p.x));
    out.push(p);
  }
  return out;
}

// ---------------------------------------------------------------------------------- salas prontas

export interface RoomTemplate { id: string; nome: string; w: number; h: number; piso?: FloorId; itens: Omit<OfficeItem, 'id'>[] }
const it = (tipo: FurnitureId, x: number, y: number, rot: Rot = 0, extra: Partial<OfficeItem> = {}): Omit<OfficeItem, 'id'> => ({ tipo, x, y, rot, ...extra });

export const ROOM_TEMPLATES: RoomTemplate[] = [
  { id: 'ilha', nome: 'Ilha de 4 mesas', w: 5, h: 5, itens: [it('mesa', 0, 0), it('mesa', 3, 0), it('mesa', 0, 3), it('mesa', 3, 3)] },
  { id: 'fileira', nome: 'Fileira de mesas', w: 8, h: 2, itens: [it('mesa', 0, 0), it('mesa', 3, 0), it('mesa', 6, 0)] },
  { id: 'reuniao', nome: 'Sala de reunião', w: 6, h: 6, piso: 'carpete', itens: [it('mesa-reuniao', 1, 1), it('quadro', 2, 0), it('planta', 0, 0), it('planta', 5, 0)] },
  { id: 'canto', nome: 'Canto de reunião', w: 4, h: 4, piso: 'carpete', itens: [it('mesa-redonda', 0, 1), it('luminaria', 3, 0)] },
  { id: 'copa', nome: 'Copa', w: 6, h: 3, piso: 'azulejo', itens: [it('geladeira', 0, 0), it('bancada', 1, 0), it('cafeteira', 3, 0), it('microondas', 4, 0), it('bebedouro', 5, 0)] },
  { id: 'lounge', nome: 'Lounge', w: 6, h: 5, piso: 'madeira', itens: [it('tapete', 1, 1), it('sofa', 1, 0), it('mesa-centro', 2, 2), it('poltrona', 5, 2, 1), it('luminaria', 0, 0), it('planta', 5, 0)] },
  { id: 'recepcao', nome: 'Recepção', w: 5, h: 3, itens: [it('recepcao', 1, 0), it('planta', 0, 0), it('planta', 4, 0)] },
  { id: 'jogos', nome: 'Canto de jogos', w: 8, h: 4, piso: 'carpete', itens: [it('pingue-pongue', 1, 1), it('fliperama', 6, 0), it('dardos', 7, 0)] },
];

let seq = 0;
export const itemId = (): string => `i${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Um canto livre onde caibam w x h quadrados, com um de folga em volta quando der. Só nas salas (ou nas indicadas). */
export function findSpot(layout: OfficeLayout, w: number, h: number, em?: Space[]): { x: number; y: number } | undefined {
  const ocup = layout.itens.filter((i) => !FURNITURE[i.tipo].plano).map(footprint);
  for (const folga of [1, 0]) {
    for (const s of em ?? roomsOf(layout)) for (let y = s.y; y + h <= s.y + s.h; y++) for (let x = s.x; x + w <= s.x + s.w; x++) {
      const r = { x: x - folga, y: y - folga, w: w + 2 * folga, h: h + 2 * folga };
      if (!ocup.some((o) => cross(o, r))) return { x, y };
    }
  }
  return undefined;
}

export function applyTemplate(layout: OfficeLayout, t: RoomTemplate, x: number, y: number): OfficeLayout {
  const pintura = { ...layout.pintura };
  if (t.piso) for (let j = 0; j < t.h; j++) for (let i = 0; i < t.w; i++) pintura[`${x + i},${y + j}`] = t.piso;
  return { ...layout, pintura, itens: [...layout.itens, ...t.itens.map((i) => ({ ...i, id: itemId(), x: i.x + x, y: i.y + y }))] };
}

// ---------------------------------------------------------------------------------- plantas prontas

export type LayoutStyle = 'estudio' | 'aberto' | 'compacto';
export const LAYOUT_STYLES: { id: LayoutStyle; nome: string; desc: string }[] = [
  { id: 'estudio', nome: 'Estúdio', desc: 'Mesas de um lado; reunião, lounge, copa e jogos do outro' },
  { id: 'aberto', nome: 'Andar aberto', desc: 'Corredores largos, copa completa e muito verde' },
  { id: 'compacto', nome: 'Compacto', desc: 'Só o essencial, para poucos agentes' },
];

/** Planta pronta com mesas para `n` agentes. */
export function buildLayout(n: number, estilo: LayoutStyle = 'estudio'): OfficeLayout {
  const mesas = Math.max(2, Math.min(60, n));
  const passoX = estilo === 'aberto' ? 4 : 3;
  const passoY = estilo === 'aberto' ? 4 : 3;
  const colunas = Math.max(2, Math.min(8, Math.ceil(Math.sqrt(mesas * 1.2))));
  const linhas = Math.ceil(mesas / colunas);
  const areaW = 1 + colunas * passoX;
  const areaH = 2 + linhas * passoY;
  let k = 0;
  const itens: OfficeItem[] = [];
  const add = (tipo: FurnitureId, x: number, y: number, rot: Rot = 0, extra: Partial<OfficeItem> = {}) => itens.push({ id: `p${k++}`, tipo, x, y, rot, ...extra });
  const pintura: Record<string, FloorId> = {};
  const pinta = (piso: FloorId, x: number, y: number, w: number, h: number) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) pintura[`${i},${j}`] = piso; };
  const modelos = ['classica', 'dev', 'aconchego', 'estudio', 'analista', 'gamer', 'empe', 'retro'];
  const mesasEm = (x0: number, y0: number) => {
    for (let i = 0; i < mesas; i++) add('mesa', x0 + (i % colunas) * passoX, y0 + Math.floor(i / colunas) * passoY, 0, { modelo: modelos[i % modelos.length], cor: MADEIRA[(i * 2 + Math.floor(i / colunas)) % MADEIRA.length] });
  };

  if (estilo === 'compacto') {
    const w = Math.max(12, areaW + 1);
    const h = areaH + 5;
    mesasEm(1, 2);
    add('estante', 1, 0); add('quadro', 4, 0); add('planta', 0, 0); add('relogio', w - 1, 0);
    pinta('madeira', 0, h - 4, w, 4);
    add('tapete', 1, h - 4); add('sofa', 1, h - 4); add('mesa-centro', 2, h - 2);
    add('cafeteira', w - 2, h - 4); add('bebedouro', w - 1, h - 4); add('luminaria', 0, h - 4);
    add('recepcao', w - 5, h - 2);
    return { largura: w, altura: h, piso: 'concreto', parede: WALLS[0]!, pintura, itens };
  }

  // Lado direito: reunião em cima, lounge embaixo. Rodapé: copa, recepção e jogos.
  const ladoX = areaW + 1;
  const w = Math.max(ladoX + 7, 21);
  const topo = Math.max(areaH, 13);
  const h = topo + 5;
  mesasEm(1, 2);
  add('estante', 1, 0); add('quadro', 4, 0); add('planta', 0, 0);
  if (areaW >= 10) { add('aquario', 7, 0); }
  add('planta', areaW - 1, 0, 0, { modelo: 'palmeira' });

  pinta('carpete', ladoX, 0, w - ladoX, 6);
  add('mesa-reuniao', ladoX + 1, 1); add('mural', ladoX + 2, 0); add('planta', w - 1, 0); add('luminaria', ladoX, 0, 0, { cor: '#a585ff' });

  pinta('madeira', ladoX, 7, w - ladoX, topo - 7);
  add('tapete', ladoX + 1, 8); add('sofa', ladoX + 1, 7); add('mesa-centro', ladoX + 2, 9); add('poltrona', ladoX + 5, 9, 1, { cor: '#8a6a3f' });
  add('puff', ladoX, 10, 0, { cor: '#3d7a72' }); add('luminaria', ladoX, 7); add('planta', w - 1, 7, 0, { modelo: 'ficus' });

  pinta('azulejo', 0, topo + 1, 8, 4);
  add('geladeira', 0, topo + 1); add('bancada', 1, topo + 1); add('cafeteira', 3, topo + 1); add('microondas', 4, topo + 1); add('maquina', 5, topo + 1); add('bebedouro', 6, topo + 1);
  add('mesa-alta', 3, topo + 3);
  add('recepcao', 9, topo + 1); add('planta-baixa', 12, topo + 1); add('cama-pet', 8, topo + 1); add('tigela', 7, topo + 3);
  add('pingue-pongue', w - 6, topo + 1, 0); add('fliperama', w - 1, topo);
  if (estilo === 'aberto') { add('planta', 0, topo - 1, 0, { modelo: 'palmeira' }); add('cabine', areaW - 1, topo - 1); add('cabine', areaW - 2, topo - 1, 0, { cor: '#5b4b8a' }); }
  return { largura: w, altura: h, piso: 'concreto', parede: WALLS[0]!, pintura, itens };
}

/** Planta vinda de um arquivo ou da interface: medidas, tipos e posições conferidos. Lança erro se não for uma planta. */
export function cleanLayout(value: unknown): OfficeLayout {
  const v = value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined;
  if (!v || !Array.isArray(v.itens)) throw new Error('O arquivo não é uma planta do escritório.');
  const lado = (x: unknown, min = MIN_SIZE) => Math.min(MAX_SIZE, Math.max(min, Math.round(Number(x)) || min));
  const cor = (x: unknown): string | undefined => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : undefined);
  const piso = (x: unknown): FloorId | undefined => FLOORS.find((f) => f.id === x)?.id;
  const out: OfficeLayout = {
    largura: lado(v.largura), altura: lado(v.altura), piso: piso(v.piso) ?? 'concreto',
    parede: cor(v.parede) ?? WALLS[0]!, pintura: {}, itens: [],
  };
  const espacos: Space[] = [];
  for (const raw of Array.isArray(v.espacos) ? v.espacos.slice(0, MAX_SPACES) : []) {
    const e = raw as Record<string, unknown> | null;
    if (!e || typeof e.id !== 'string' || !e.id || espacos.some((o) => o.id === e.id)) continue;
    const corredor = e.corredor === true;
    const w = lado(e.w, minSide({ corredor })), h = lado(e.h, minSide({ corredor }));
    const em = (x: unknown, n: number) => Math.min(MAX_WORLD - n, Math.max(0, Math.round(Number(x)) || 0));
    const s: Space = {
      id: e.id.slice(0, 40), nome: String(e.nome ?? '').trim().slice(0, 30) || (corredor ? 'Corredor' : 'Sala'), x: em(e.x, w), y: em(e.y, h), w, h,
      ...(piso(e.piso) ? { piso: piso(e.piso) } : {}), ...(cor(e.parede) ? { parede: cor(e.parede) } : {}),
      ...(corredor ? { corredor } : {}), ...(!corredor && typeof e.projeto === 'string' && e.projeto ? { projeto: e.projeto.slice(0, 60) } : {}),
    };
    if (!espacos.some((o) => cross(o, s))) espacos.push(s);
  }
  if (espacos.length) {
    out.largura = Math.max(...espacos.map((s) => s.x + s.w));
    out.altura = Math.max(...espacos.map((s) => s.y + s.h));
    out.espacos = espacos;
    const pares = new Map<string, [string, string]>();
    for (const l of Array.isArray(v.ligacoes) ? v.ligacoes : []) {
      if (!Array.isArray(l) || l[0] === l[1] || ![l[0], l[1]].every((id) => espacos.some((s) => s.id === id))) continue;
      const k = [l[0], l[1]].sort().join('\n');
      if (!pares.has(k)) pares.set(k, [l[0], l[1]]);
    }
    out.ligacoes = [...pares.values()];
  }
  for (const [k, p] of Object.entries(v.pintura && typeof v.pintura === 'object' ? v.pintura : {})) {
    const m = /^(\d+),(\d+)$/.exec(k);
    const id = piso(p);
    if (m && id && spaceAt(out, Number(m[1]), Number(m[2]))) out.pintura[k] = id;
  }
  const ids = new Set<string>();
  for (const raw of v.itens.slice(0, 600)) {
    const i = raw as Record<string, unknown> | null;
    if (!i || !FURNITURE_IDS.includes(i.tipo as FurnitureId)) continue;
    const spec = FURNITURE[i.tipo as FurnitureId];
    let id = typeof i.id === 'string' && i.id ? i.id.slice(0, 40) : itemId();
    if (ids.has(id)) id = itemId();
    const item: OfficeItem = {
      id, tipo: i.tipo as FurnitureId, x: Math.round(Number(i.x)) || 0, y: Math.round(Number(i.y)) || 0, rot: addRot(Math.round(Number(i.rot)) || 0, 0),
      ...(cor(i.cor) ? { cor: cor(i.cor) } : {}),
      ...(spec.modelos?.some((m) => m.id === i.modelo) ? { modelo: String(i.modelo) } : {}),
      ...(isDesk(i.tipo as FurnitureId) && typeof i.agente === 'string' && i.agente ? { agente: i.agente } : {}),
      ...(i.tipo === 'painel-equipe' && typeof i.equipe === 'string' && i.equipe ? { equipe: i.equipe } : {}),
      ...(i.central === true && isTable(i.tipo as FurnitureId) && !out.itens.some((o) => o.central) ? { central: true } : {}),
    };
    if (placeProblem(out, item)) continue;
    ids.add(id);
    out.itens.push(item);
  }
  return out;
}
