import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Agent, Chat, Config, Project } from '../../../shared/api';
import {
  ACTIVITY_LABEL, agentKey, applyDelta, isGuest, keyName, MOOD_LABEL,
  type AgentKey, type OfficeAgentLive, type OfficeEvent, type OfficeLook, type OfficeSnapshot, type OfficeTeam, type ScoreRow,
} from '../../../shared/office';
import { agentTitle } from '@/components/ui/face';
import { agentHistory } from './agent-chats';

/** Um agente como o escritório o vê: o arquivo dele, o que está fazendo, a aparência e a equipe. */
export interface OfficeAgent {
  chave: AgentKey;
  nome: string;
  titulo: string;
  agente?: Agent;
  live: OfficeAgentLive;
  look: OfficeLook;
  equipe?: OfficeTeam;
  placar?: ScoreRow;
  visitante?: boolean;
  /** Conversa em que ele respondeu e você ainda não viu. */
  respondeu?: string;
}

/** As conversas do app, para o chat na ficha do agente: as mesmas da aba Agentes e dos projetos. */
export interface OfficeChats {
  todos: Chat[];
  rodando: ReadonlySet<string>;
  naoLidas: ReadonlySet<string>;
  rele: (projetoId?: string) => Promise<void>;
  configMudou: () => Promise<void>;
  /** A conversa que está à vista na ficha (deixa de ser "não lida"). */
  visivel: (chatId?: string) => void;
  /** Abre a conversa na aba do agente, na tela toda. */
  abre: (c: Chat) => void;
}
const SEM_CHATS: OfficeChats = { todos: [], rodando: new Set(), naoLidas: new Set(), rele: async () => {}, configMudou: async () => {}, visivel: () => {}, abre: () => {} };

interface OfficeCtx {
  st: OfficeSnapshot | null;
  /** Quem aparece no escritório (visitantes por último). */
  agentes: OfficeAgent[];
  /** Todos os agentes das pastas, inclusive os escondidos. */
  todos: OfficeAgent[];
  porChave: Map<AgentKey, OfficeAgent>;
  config: Config | null;
  projects: Project[];
  conversas: OfficeChats;
  nome: (k: AgentKey) => string;
}
const Ctx = createContext<OfficeCtx>({ st: null, agentes: [], todos: [], porChave: new Map(), config: null, projects: [], conversas: SEM_CHATS, nome: keyName });
export const useOffice = () => useContext(Ctx);

/** O estado novo com as partes que não mudaram trocadas pelas que já estavam na tela: quem não mudou não se redesenha. */
export function reaproveita<T>(antes: unknown, novo: T): T {
  if (Object.is(antes, novo)) return novo;
  if (typeof antes !== 'object' || typeof novo !== 'object' || !antes || !novo || Array.isArray(antes) !== Array.isArray(novo)) return novo;
  if (Array.isArray(novo)) {
    const a = antes as unknown[];
    const r = novo.map((x, i) => reaproveita(a[i], x));
    return (r.length === a.length && r.every((x, i) => x === a[i]) ? a : r) as T;
  }
  const a = antes as Record<string, unknown>, n = novo as Record<string, unknown>;
  const ks = Object.keys(n);
  const r: Record<string, unknown> = {};
  let igual = ks.length === Object.keys(a).length;
  for (const k of ks) { r[k] = reaproveita(a[k], n[k]); if (r[k] !== a[k] || !(k in a)) igual = false; }
  return (igual ? a : r) as T;
}
const SEM_LOOK: OfficeLook = {};
const LIVRES = new Map<AgentKey, OfficeAgentLive>();

const livre = (chave: AgentKey): OfficeAgentLive => { let l = LIVRES.get(chave); if (!l) LIVRES.set(chave, l = { chave, estado: 'livre', rodando: 0, ajudantes: [], ultimaAtividade: 0 }); return l; };

/** Junta o estado vivo com os agentes das pastas. */
export function mergeAgents(config: Config | null, st: Pick<OfficeSnapshot, 'agentes' | 'looks' | 'equipes' | 'placar'> | null): OfficeAgent[] {
  const placar = new Map(st?.placar.map((p) => [p.agente, p]));
  const time = new Map(st?.equipes.flatMap((e) => e.membros.map((m) => [m, e] as const)));
  const out: OfficeAgent[] = (config?.agents ?? []).map((a) => {
    const chave = agentKey(a.nome, a.origem);
    return { chave, nome: a.nome, titulo: a.titulo ?? a.nome, agente: a, live: st?.agentes[chave] ?? livre(chave), look: st?.looks[chave] ?? SEM_LOOK, equipe: time.get(chave), placar: placar.get(chave) };
  });
  for (const l of Object.values(st?.agentes ?? {})) {
    if (isGuest(l.chave) && l.estado !== 'livre') out.push({ chave: l.chave, nome: keyName(l.chave), titulo: guestTitle(keyName(l.chave)), live: l, look: {}, visitante: true });
  }
  return out;
}
const guestTitle = (n: string) => (n === 'claude' ? 'Claude Code' : n === 'codex' ? 'Codex' : agentTitle(n));

export function OfficeProvider({ config, projects, conversas = SEM_CHATS, children }: { config: Config | null; projects: Project[]; conversas?: OfficeChats; children: ReactNode }) {
  const [st, setSt] = useState<OfficeSnapshot | null>(null);
  useEffect(() => {
    let vivo = true;
    void window.cardume.office().then((s) => { if (vivo) setSt(s); }).catch(() => {});
    const off = window.cardume.onOfficeState((d) => setSt((a) => a && reaproveita(a, applyDelta(a, d))));
    return () => { vivo = false; off(); };
  }, []);
  // Outra pasta de agentes ou outro nome: o estado é o mesmo, mas quem aparece muda. Quem não mudou continua o mesmo objeto.
  const antes = useRef<{ todos: OfficeAgent[]; agentes: OfficeAgent[] }>({ todos: [], agentes: [] });
  const value = useMemo<OfficeCtx>(() => {
    const novas = conversas.todos.filter((c) => conversas.naoLidas.has(c.id));
    const velhos = new Map(antes.current.todos.map((a) => [a.chave, a]));
    const lista = mergeAgents(config, st).map((a) => {
      const c = novas.length && a.agente ? agentHistory(novas, a.nome, a.agente.origem, projects)[0] : undefined;
      const novo: OfficeAgent = c ? { ...a, respondeu: c.id } : a, v = velhos.get(a.chave);
      return v && (Object.keys({ ...v, ...novo }) as (keyof OfficeAgent)[]).every((k) => v[k] === novo[k]) ? v : novo;
    });
    const mesma = (a: OfficeAgent[], b: OfficeAgent[]) => (a.length === b.length && a.every((x, i) => x === b[i]) ? a : b);
    const todos = mesma(antes.current.todos, lista);
    const porChave = new Map(todos.map((a) => [a.chave, a]));
    const agentes = mesma(antes.current.agentes, todos.filter((a) => !a.look.oculto && (!a.visitante || st?.ajustes.visitantes)));
    antes.current = { todos, agentes };
    return { st, todos, agentes, porChave, config, projects, conversas, nome: (k) => porChave.get(k)?.titulo ?? keyName(k) };
  }, [st, config, projects, conversas]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Acontecimentos do escritório (festa, entrega, erro...) enquanto a tela está aberta. */
export function useOfficeEvent(fn: (e: OfficeEvent) => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => window.cardume.onOfficeEvent((e) => ref.current(e)), []);
}

/** Uma linha sobre o que o agente está fazendo. */
export function statusText(a: OfficeAgent): string {
  const l = a.live;
  if (l.espera) return l.espera.tipo === 'aprovacao' ? 'Espera a sua aprovação' : l.espera.n > 1 ? `${l.espera.n} perguntas para você` : 'Fez uma pergunta para você';
  if (l.estado === 'trabalhando') {
    const base = l.atividade ? ACTIVITY_LABEL[l.atividade] : 'Trabalhando';
    return l.total ? `${base} · ${l.feitas ?? 0}/${l.total}` : l.workflow?.passo ? `${base} · ${l.workflow.nome} ${l.workflow.passo}/${l.workflow.total}` : base;
  }
  if (l.estado === 'falhou') return 'O último pedido deu erro';
  if (l.humor) return MOOD_LABEL[l.humor];
  return 'Livre';
}
export const STATUS_COLOR = { livre: '#6a6a6a', trabalhando: '#a585ff', esperando: '#ff9412', falhou: '#fd2f3b' } as const;

export function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim();
}
