// Vida do escritório: ouve os eventos das conversas e guarda quem está fazendo o quê, o diário do dia, a daily,
// o jornal e os torneios. Não chama modelo nenhum: tudo sai do que já aconteceu.

import type { Config, Agent } from '../config.ts';
import type { Chat } from '../db.ts';
import { samePath } from '../library.ts';
import type { RunEvent } from '../runner.ts';
import {
  activityOf, agentKey, dayKey, guestKey, isGuest, keyName, minuteOfDay, parseHour, stepDone,
  type AgentKey, type FlowStep, type OfficeFlow, type DailyInput, type DailyLive, type OfficeActivity, type OfficeAgentLive, type OfficeEvent, type OfficeHelper, type OfficeMood, type OfficePaper, type OfficeRoom, type OfficeSettings, type Tournament,
} from '../../shared/office.ts';
import { isRequest } from '../../shared/api.ts';
import { findFlow } from './flow.ts';
import { advanceTournament, buildPaper, dailyLine, newTournament } from './paper.ts';
import type { OfficeStore } from './store.ts';

const MIN = 60_000;
export const FOCO_MS = 15 * MIN;
export const TRABALHO_LONGO_MS = 5 * MIN;
const ALIVIO_MS = 3 * MIN;
const FALHA_MS = 5 * MIN;
/** Tempo de cada fala na daily, e o da daily inteira. */
const FALA_MS = 7_500;
const DAILY_MS = [30_000, 180_000] as const;
const MAX_DAILY = 40;
/** Depois da hora marcada, a daily ainda acontece por este tempo (app aberto um pouco atrasado). */
const DAILY_JANELA = 20;
/** Quanto uma execução de workflow continua à vista depois de acabar. */
const FLUXO_FICA = { pronto: 90_000, erro: 5 * MIN, parou: 8_000 } as const;

export interface LifeDeps {
  office: OfficeStore;
  chat: (id: string) => Chat | undefined;
  config: () => Config;
  settings: () => OfficeSettings;
  /** Pasta do projeto da conversa. */
  projectFolder: (projetoId: string) => string | undefined;
  isRunning: (chatId: string) => boolean;
  hidden: (k: AgentKey) => boolean;
  /** Nome do agendamento que abriu a conversa. */
  scheduleName?: (chatId: string) => string | undefined;
  getSetting: <T>(k: string) => T | undefined;
  setSetting: (k: string, v: unknown) => void;
  now?: () => number;
  random?: () => number;
  /** Algo mudou: a interface recebe o estado novo. */
  changed: () => void;
  event: (e: OfficeEvent) => void;
  /** Um workflow andou. `feito`: o passo que acabou de responder e o texto dele. */
  flow?: (f: OfficeFlow, feito?: { passo: number; texto: string }) => void;
  /** Tarefas esperando a vez de um agente. */
  waiting?: (k: AgentKey) => number;
}

interface Run {
  chatId: string;
  projetoId?: string;
  agente: AgentKey;
  inicio: number;
  atividade: OfficeActivity;
  usos: Map<OfficeActivity, number>;
  ajudantes: Map<string, OfficeHelper>;
  feitas?: number;
  total?: number;
  agenda?: string;
  workflow?: OfficeAgentLive['workflow'];
  espera?: { tipo: 'aprovacao' | 'pergunta'; desde: number };
}
interface Hist { ultimos: { em: number; ok: boolean }[]; falhouEm?: number; aliviadoEm?: number; ultima: number }

/** O agente (chave) por trás de um nome numa conversa: a pasta do alvo, a da conversa, a do projeto e depois qualquer uma. */
export function resolveAgent(cfg: Config, nome: string, pastas: (string | undefined)[]): Agent | undefined {
  const xs = cfg.agents.filter((a) => a.nome === nome);
  for (const p of pastas) {
    const a = p && xs.find((x) => samePath(x.origem, p));
    if (a) return a;
  }
  return xs[0];
}
export const findByKey = (cfg: Config, k: AgentKey): Agent | undefined => cfg.agents.find((a) => agentKey(a.nome, a.origem) === k);

export class OfficeLife {
  private readonly deps: LifeDeps;
  private readonly now: () => number;
  private runs = new Map<string, Run>();
  /** Último agente que falou em cada conversa de workflow (para a pasta que passa de mesa em mesa). */
  private anterior = new Map<string, AgentKey>();
  private hist = new Map<AgentKey, Hist>();
  private fluxos = new Map<string, OfficeFlow>();
  private pausas: ReturnType<OfficeStore['pauses']> = [];
  private readonly aberto: number;
  daily?: DailyLive;
  torneio?: Tournament;

  constructor(deps: LifeDeps) {
    this.deps = deps;
    this.now = deps.now ?? Date.now;
    this.aberto = this.now();
    // O dia continua de onde parou: humores e "última atividade" vêm do diário.
    for (const e of deps.office.journalSince(this.aberto - 24 * 60 * MIN)) this.remember(e);
    this.pausas = deps.office.pauses();
    // Workflow que ficou numa pergunta com o app fechado: volta para a planta no mesmo passo.
    for (const p of this.pausas) {
      const f = p.passo ? this.openFlow(p.chatId, p.passo) : undefined;
      if (!f) continue;
      f.estado = 'esperando';
      f.inicio = p.desde;
      if (f.passos[f.atual]) f.passos[f.atual]!.estado = 'espera';
    }
  }

  private remember(e: OfficeEvent): void {
    if (!e.agente) return;
    const h = this.hist.get(e.agente) ?? { ultimos: [], ultima: 0 };
    if (e.tipo === 'ok' || e.tipo === 'erro') {
      h.ultimos = [...h.ultimos, { em: e.em, ok: e.tipo === 'ok' }].slice(-5);
      if (e.tipo === 'erro') h.falhouEm = e.em;
      else {
        delete h.falhouEm;
        if ((e.n ?? 0) >= TRABALHO_LONGO_MS) h.aliviadoEm = e.em;
      }
    }
    if (e.tipo === 'inicio' || e.tipo === 'ok' || e.tipo === 'erro' || e.tipo === 'parou') h.ultima = e.em;
    this.hist.set(e.agente, h);
  }

  /** Escreve no diário, atualiza os humores e avisa a interface. */
  log(e: Omit<OfficeEvent, 'id' | 'dia' | 'em'>): void {
    const ev = this.deps.office.log({ ...e, em: this.now() });
    if (!ev) return;
    this.remember(ev);
    this.deps.event(ev);
    this.deps.changed();
  }

  who(chatId: string, autor: string): AgentKey {
    const chat = this.deps.chat(chatId);
    const cfg = this.deps.config();
    const pastas = [chat && 'pasta' in chat.alvo ? chat.alvo.pasta : undefined, chat?.repoAgente, chat?.projetoId ? this.deps.projectFolder(chat.projetoId) : undefined];
    // Num workflow o agente é o da pasta do workflow, que pode não ser a do projeto.
    const fluxo = chat?.alvo.tipo === 'workflow' ? findFlow(cfg, chat.alvo.nome, pastas.find(Boolean)) : undefined;
    const a = fluxo?.agentes.find((x) => x.nome === autor) ?? resolveAgent(cfg, autor, pastas);
    return a ? agentKey(a.nome, a.origem) : guestKey(autor);
  }

  private stuck(h: Hist | undefined, agora: number): boolean {
    const tres = h?.ultimos.slice(-3) ?? [];
    return tres.length === 3 && tres.every((x) => !x.ok && agora - x.em < 60 * MIN);
  }

  // ------------------------------------------------------------------------------- workflows

  /** Execução nova a partir do passo `desde`: os de antes valem como estavam. */
  private openFlow(chatId: string, desde = 1): OfficeFlow | undefined {
    const chat = this.deps.chat(chatId);
    if (chat?.alvo.tipo !== 'workflow') return undefined;
    const achado = findFlow(this.deps.config(), chat.alvo.nome, chat.alvo.pasta ?? (chat.projetoId ? this.deps.projectFolder(chat.projetoId) : undefined));
    const antes = this.fluxos.get(chatId)?.passos ?? this.deps.office.tasks().find((t) => t.chatId === chatId && t.fluxo)?.fluxo?.passos;
    const passos = (achado?.passos ?? []).map((p, i): FlowStep => (i + 1 < desde ? { ...p, estado: antes?.[i]?.estado === 'pulado' ? 'pulado' : 'feito' } : p));
    const agenda = this.deps.scheduleName?.(chatId);
    const f: OfficeFlow = {
      chatId, nome: chat.alvo.nome, passos, atual: desde - 1, estado: 'rodando', inicio: this.now(),
      ...(chat.projetoId ? { projetoId: chat.projetoId } : {}), ...(agenda ? { agenda } : {}),
    };
    this.fluxos.set(chatId, f);
    return f;
  }

  /** Acompanha uma execução pelos eventos da conversa dela. */
  private follow(ev: RunEvent): void {
    let f = this.fluxos.get(ev.chatId);
    if (ev.tipo === 'inicio' || ev.tipo === 'vez') {
      if (!ev.workflow || !ev.passo) return;
      f ??= this.openFlow(ev.chatId, ev.passo);
      if (!f) return;
      const agente = this.who(ev.chatId, ev.autor);
      // Uma pausa roda a definição que guardou: o arquivo pode ter mudado de tamanho desde então.
      if (ev.totalPassos && f.passos.length !== ev.totalPassos) f.passos = Array.from({ length: ev.totalPassos }, (_, i) => f!.passos[i] ?? { agente, estado: 'falta' });
      f.passos[ev.passo - 1] = { ...f.passos[ev.passo - 1]!, agente, estado: ev.tipo === 'vez' ? 'fila' : 'fazendo' };
      f.atual = ev.passo - 1;
      f.estado = 'rodando';
      delete f.fim;
      this.deps.flow?.(f);
      return;
    }
    if (ev.tipo === 'mensagem') {
      const m = ev.mensagem;
      // Pedido novo recomeça do primeiro passo. Com o turno rodando, é uma mensagem mandada no meio dele.
      if (m.papel === 'user') { if (isRequest(m) && f?.estado !== 'rodando') this.openFlow(ev.chatId); return; }
      if (m.evento === 'refazer') { this.openFlow(ev.chatId, m.passo); return; }
      // Execução já encerrada: o que vem depois é de um agente chamado com `@`.
      if (!f || f.fim) return;
      if (m.evento === 'encerrado') return this.closeFlow(f, 'parou');
      const p = m.passo ? f.passos[m.passo - 1] : undefined;
      if (m.evento === 'pulado' && p) p.estado = 'pulado';
      else if (m.papel === 'error') { if (p) p.estado = 'erro'; return this.closeFlow(f, 'erro'); }
      else if (m.papel === 'assistant' && p) {
        if (m.interrompido) { p.estado = 'falta'; return this.closeFlow(f, 'parou'); }
        if (m.pergunta) { p.estado = 'espera'; f.estado = 'esperando'; } else {
          p.estado = 'feito';
          this.deps.flow?.(f, { passo: m.passo!, texto: m.texto });
          return;
        }
      } else return;
      this.deps.flow?.(f);
      return;
    }
    if (ev.tipo === 'fim' && f?.estado === 'rodando') this.closeFlow(f, f.passos.every(stepDone) ? 'pronto' : 'parou');
  }
  private closeFlow(f: OfficeFlow, estado: 'pronto' | 'erro' | 'parou'): void {
    if (estado === 'parou') for (const p of f.passos) if (!stepDone(p)) p.estado = 'falta';
    f.estado = estado;
    f.fim = this.now();
    this.deps.flow?.(f);
    const ultimo = f.passos.findLast((p) => p.estado === 'feito')?.agente;
    if (estado === 'pronto' && ultimo) this.log({ tipo: 'workflow', agente: ultimo, titulo: f.nome, n: f.fim - f.inicio });
    else this.deps.changed();
  }
  /** As execuções à vista, a mais antiga primeiro. */
  flows(): OfficeFlow[] {
    const tarefas = this.deps.office.tasks();
    return [...this.fluxos.values()].filter((f) => f.passos.length).sort((a, b) => a.inicio - b.inicio).map((f) => {
      const t = tarefas.find((x) => x.chatId === f.chatId);
      return t ? { ...f, tarefa: { id: t.id, titulo: t.titulo } } : f;
    });
  }

  onEvent(ev: RunEvent): void {
    this.follow(ev);
    const agora = this.now();
    if (ev.tipo === 'inicio') {
      const chat = this.deps.chat(ev.chatId);
      const agente = this.who(ev.chatId, ev.autor);
      const agenda = this.deps.scheduleName?.(ev.chatId);
      const antes = this.anterior.get(ev.chatId);
      if (ev.workflow && antes && antes !== agente && (ev.passo ?? 1) > 1) this.log({ tipo: 'entrega', agente: antes, para: agente, titulo: ev.workflow });
      this.runs.set(ev.chatId, {
        chatId: ev.chatId, projetoId: chat?.projetoId, agente, inicio: agora, atividade: 'pensando', usos: new Map(), ajudantes: new Map(), agenda,
        ...(ev.workflow ? { workflow: { nome: ev.workflow, passo: ev.passo, total: ev.totalPassos } } : {}),
      });
      if (ev.workflow) this.anterior.set(ev.chatId, agente);
      if (agenda && (ev.passo ?? 1) === 1) this.log({ tipo: 'agenda', agente, titulo: agenda });
      this.log({ tipo: 'inicio', agente });
      return;
    }
    const run = this.runs.get(ev.chatId);
    if (ev.tipo === 'fim') {
      this.runs.delete(ev.chatId);
      this.anterior.delete(ev.chatId);
      this.refreshPauses();
      return;
    }
    if (ev.tipo === 'mensagem') {
      const m = ev.mensagem;
      if (m.papel === 'info' || m.papel === 'user') { this.refreshPauses(); return; }
      if (!run) return;
      const dur = agora - run.inicio;
      const atividade = [...run.usos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      this.runs.delete(ev.chatId);
      if (m.interrompido) this.log({ tipo: 'parou', agente: run.agente, n: dur });
      else if (m.papel === 'error') this.log({ tipo: 'erro', agente: run.agente, n: dur });
      else {
        const travado = this.stuck(this.hist.get(run.agente), agora);
        this.log({ tipo: 'ok', agente: run.agente, n: dur, ...(atividade ? { atividade } : {}) });
        if (travado) this.log({ tipo: 'recuperou', agente: run.agente });
      }
      return;
    }
    if (!run) return;
    if (ev.tipo === 'texto') {
      if (run.atividade !== 'escrevendo') { run.atividade = 'escrevendo'; this.deps.changed(); }
    } else if (ev.tipo === 'ferramenta') {
      const a = activityOf(ev.ferramenta.name);
      run.usos.set(a, (run.usos.get(a) ?? 0) + 1);
      if (run.atividade !== a) { run.atividade = a; this.deps.changed(); }
    } else if (ev.tipo === 'subagente') {
      const s = ev.atividade;
      const vivo = !s.status || s.status === 'running';
      const antes = run.ajudantes.get(s.id);
      if (vivo) {
        run.ajudantes.set(s.id, { id: s.id, nome: s.nome ?? antes?.nome ?? 'Ajudante', ...(s.tarefa ?? antes?.tarefa ? { tarefa: s.tarefa ?? antes?.tarefa } : {}) });
        if (!antes) this.log({ tipo: 'ajudante', agente: run.agente });
      } else run.ajudantes.delete(s.id);
      this.deps.changed();
    } else if (ev.tipo === 'tarefas') {
      run.total = ev.tarefas.length;
      run.feitas = ev.tarefas.filter((t) => t.estado === 'feita').length;
      this.deps.changed();
    } else if (ev.tipo === 'approval') {
      if (ev.pedido) {
        const tipo = ev.pedido.tipo === 'pergunta' ? 'pergunta' : 'aprovacao';
        run.espera = { tipo, desde: agora };
        this.log({ tipo: 'espera', agente: run.agente });
      } else if (run.espera) {
        const ms = agora - run.espera.desde;
        delete run.espera;
        this.log({ tipo: 'resposta', agente: run.agente, n: ms });
      }
    }
  }

  /** Conversas paradas numa pergunta (respondidas, descartadas ou apagadas em outra tela). */
  refreshPauses(): void {
    const novas = this.deps.office.pauses();
    const antes = new Set(this.pausas.map((p) => p.chatId));
    const entraram = novas.filter((p) => !antes.has(p.chatId));
    this.pausas = novas;
    // Pergunta que sumiu sem resposta (conversa apagada): a execução sai da planta.
    for (const f of this.fluxos.values()) if (f.estado === 'esperando' && !novas.some((p) => p.chatId === f.chatId) && !this.deps.isRunning(f.chatId)) this.fluxos.delete(f.chatId);
    for (const p of entraram) this.log({ tipo: 'espera', agente: this.who(p.chatId, p.autor) });
    this.deps.changed();
  }

  /** Conversas com um turno rodando num projeto. O modo Planejar só lê. */
  working(): { chatId: string; projetoId: string }[] {
    return [...this.runs.values()].flatMap((r) => (r.projetoId && this.deps.chat(r.chatId)?.alvo.tipo !== 'planejar' ? [{ chatId: r.chatId, projetoId: r.projetoId }] : []));
  }
  busy(k: AgentKey): boolean {
    for (const r of this.runs.values()) if (r.agente === k) return true;
    return false;
  }

  /** Quem tem algo para mostrar. Agente fora daqui está livre. */
  agents(): Record<AgentKey, OfficeAgentLive> {
    const agora = this.now();
    const s = this.deps.settings();
    const out: Record<AgentKey, OfficeAgentLive> = {};
    const get = (k: AgentKey): OfficeAgentLive => (out[k] ??= { chave: k, estado: 'livre', rodando: 0, ajudantes: [], ultimaAtividade: this.hist.get(k)?.ultima ?? 0 });
    for (const [k] of this.hist) if (!isGuest(k)) get(k);
    for (const r of [...this.runs.values()].sort((a, b) => a.inicio - b.inicio)) {
      const a = get(r.agente);
      a.estado = 'trabalhando';
      a.rodando++;
      a.atividade = r.atividade;
      a.chatId = r.chatId;
      a.projetoId = r.projetoId;
      a.desde = Math.min(a.desde ?? r.inicio, r.inicio);
      a.ultimaAtividade = agora;
      a.ajudantes.push(...r.ajudantes.values());
      if (r.total) { a.feitas = r.feitas; a.total = r.total; }
      if (r.agenda) a.agenda = r.agenda;
      if (r.workflow) a.workflow = r.workflow;
      if (r.espera) a.espera = { tipo: r.espera.tipo, chatId: r.chatId, desde: Math.min(a.espera?.desde ?? r.espera.desde, r.espera.desde), n: (a.espera?.n ?? 0) + 1 };
    }
    for (const a of this.deps.config().agents) {
      const k = agentKey(a.nome, a.origem), fila = this.deps.waiting?.(k);
      if (fila) get(k).fila = fila;
    }
    for (const p of this.pausas) {
      if (this.deps.isRunning(p.chatId)) continue;
      const a = get(this.who(p.chatId, p.autor));
      a.espera = { tipo: 'pergunta', chatId: a.espera?.chatId ?? p.chatId, desde: Math.min(a.espera?.desde ?? p.desde, p.desde), n: (a.espera?.n ?? 0) + 1 };
      a.chatId ??= p.chatId;
      a.projetoId ??= p.projetoId;
    }
    for (const a of Object.values(out)) {
      const h = this.hist.get(a.chave);
      if (a.espera) a.estado = 'esperando';
      else if (a.estado === 'livre' && h?.falhouEm && agora - h.falhouEm < FALHA_MS) a.estado = 'falhou';
      if (!s.humores) continue;
      const humor = this.mood(a, h, agora, s);
      if (humor) a.humor = humor;
    }
    return out;
  }

  private mood(a: OfficeAgentLive, h: Hist | undefined, agora: number, s: OfficeSettings): OfficeMood | undefined {
    if (a.espera) return 'esperando';
    if (this.stuck(h, agora)) return 'travado';
    if (a.estado === 'trabalhando') return a.desde && agora - a.desde >= FOCO_MS ? 'focado' : undefined;
    if (h?.aliviadoEm && agora - h.aliviadoEm < ALIVIO_MS) return 'aliviado';
    if (agora - Math.max(a.ultimaAtividade, this.aberto) >= s.cochilo * MIN) return 'dormindo';
    return undefined;
  }

  /** Agentes da pasta que aparecem no escritório. */
  present(): AgentKey[] {
    return this.deps.config().agents.map((a) => agentKey(a.nome, a.origem)).filter((k) => !this.deps.hidden(k));
  }

  displayName = (k: AgentKey): string => {
    const a = findByKey(this.deps.config(), k);
    return a?.titulo ?? a?.nome ?? keyName(k);
  };

  // ------------------------------------------------------------------------------- relógio

  /** A cada poucos segundos: horários do dia, fim da daily, partidas do torneio. */
  tick(): void {
    const agora = this.now();
    const s = this.deps.settings();
    const d = new Date(agora);
    const hoje = dayKey(agora);
    const min = minuteOfDay(agora);

    for (const f of this.fluxos.values()) if (f.fim && agora - f.fim > FLUXO_FICA[f.estado as keyof typeof FLUXO_FICA]) { this.fluxos.delete(f.chatId); this.deps.changed(); }
    if (this.daily && agora >= this.daily.fim) { this.daily = undefined; this.deps.changed(); }
    if (s.vida && s.daily.ativo && s.daily.dias.includes(d.getDay()) && !this.daily && this.deps.getSetting('escritorio:daily') !== hoje) {
      const m = min - parseHour(s.daily.hora);
      if (m >= 0 && m <= DAILY_JANELA) this.startDaily();
    }

    if (s.vida && s.jornal.ativo && min >= parseHour(s.jornal.hora) && !this.deps.office.paper(hoje)) this.printPaper(hoje);

    if (this.torneio) {
      const t = advanceTournament(this.torneio, agora, (k) => this.busy(k));
      if (t !== this.torneio) {
        this.torneio = t;
        if (t.campeao) {
          this.deps.office.score(t.campeao, { trofeus: 1 });
          this.log({ tipo: 'torneio', agente: t.campeao, titulo: t.jogo });
        }
        this.deps.changed();
      }
      const acabou = t.campeao ? t.partidas.at(-1)!.fim + 30_000 : t.fim + 120_000;
      if (agora > acabou) { this.torneio = undefined; this.deps.changed(); }
    } else if (s.vida && !s.calmo && s.torneios && d.getDay() >= 1 && d.getDay() <= 5 && !this.daily) {
      const feitos = this.deps.getSetting<{ dia: string; n: number }>('escritorio:torneios');
      const n = feitos?.dia === hoje ? feitos.n : 0;
      if (n < s.torneios && min >= breakMinute(hoje, n, s.torneios) && min < 17 * 60) this.startTournament(false);
    }
  }

  /** Desde quando vale o relato de cada um, até quatro dias atrás. Numa daily de sala, a última dele, de sala ou geral; na geral, só a última geral: quem está nela não ouviu as das salas. */
  private sinceDaily(sala: boolean): (k: AgentKey) => number {
    const geral = this.deps.getSetting<number>('escritorio:dailyEm') ?? 0;
    const de = (sala && this.deps.getSetting<Record<AgentKey, number>>('escritorio:dailyDe')) || {};
    const min = this.now() - 4 * 24 * 60 * MIN;
    return (k) => Math.max(min, geral, de[k] ?? 0);
  }
  /** O que cada um diria agora. Quem não fez nada fica de fora. */
  dailyPreview(): Record<AgentKey, string> {
    const hoje = new Date(this.now()).setHours(0, 0, 0, 0);
    const desde = this.sinceDaily(true);
    const eventos = this.deps.office.journalSince(Math.min(hoje, this.now() - 4 * 24 * 60 * MIN));
    const out: Record<AgentKey, string> = {};
    for (const k of this.present()) {
      const em = Math.min(hoje, desde(k));
      const texto = dailyLine(eventos.filter((e) => e.agente === k && e.em > em), k, '');
      if (texto) out[k] = texto;
    }
    return out;
  }

  /** Sem `agentes`, é a daily geral. A de uma sala não conta como a do dia. */
  startDaily(input: DailyInput = {}): DailyLive {
    const so = Array.isArray(input.agentes) ? new Set(input.agentes) : undefined;
    if (this.daily && !so && !input.mesa) return this.daily;
    const agora = this.now();
    const hoje = dayKey(agora);
    const desde = this.sinceDaily(!!so);
    const eventos = this.deps.office.journalSince(agora - 4 * 24 * 60 * MIN).filter((e) => e.agente && e.em > desde(e.agente));
    const ativos = new Set(eventos.map((e) => e.agente));
    const presentes = this.present().filter((k) => !so || so.has(k));
    const quem = [...presentes.filter((k) => ativos.has(k)), ...presentes.filter((k) => !ativos.has(k))].slice(0, MAX_DAILY);
    if (!quem.length) throw new Error(so ? 'Não há agentes desta sala no escritório para a daily.' : 'Não há agentes no escritório para a daily.');
    const falas = quem.map((k) => ({ agente: k, texto: dailyLine(eventos, k), ...(this.busy(k) ? { remoto: true } : {}) }));
    const id = this.deps.office.newId();
    const titulo = String(input.titulo ?? '').trim().slice(0, 40);
    const sala: OfficeRoom = {
      id, tipo: 'daily', titulo: `Daily${titulo ? ` · ${titulo}` : ''} · ${new Date(agora).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`,
      participantes: quem, rodadas: 1, estado: 'encerrada', chats: {}, criadoEm: agora, atualizadoEm: agora,
    };
    this.deps.office.saveRoom(sala);
    for (const f of falas) this.deps.office.addLine(id, f.agente, f.texto, agora);
    if (so) this.deps.setSetting('escritorio:dailyDe', { ...this.deps.getSetting<Record<AgentKey, number>>('escritorio:dailyDe'), ...Object.fromEntries(quem.map((k) => [k, agora])) });
    else {
      this.deps.setSetting('escritorio:daily', hoje);
      this.deps.setSetting('escritorio:dailyEm', agora);
    }
    this.daily = {
      id, inicio: agora, fim: agora + Math.min(DAILY_MS[1], Math.max(DAILY_MS[0], quem.length * FALA_MS)), falas,
      ...(titulo ? { titulo } : {}), ...(typeof input.mesa === 'string' && input.mesa ? { mesa: input.mesa.slice(0, 40) } : {}),
    };
    this.log({ tipo: 'daily', titulo: sala.titulo, n: quem.length });
    return this.daily;
  }

  /** `manual`: pedido da pessoa, não conta no limite do dia. */
  startTournament(manual: boolean): Tournament | undefined {
    if (this.torneio && !this.torneio.campeao) throw new Error('Já tem um torneio rolando.');
    const acaso = this.deps.random ?? Math.random;
    const livres = this.present().filter((k) => !this.busy(k)).map((k) => ({ k, r: acaso() })).sort((a, b) => a.r - b.r).map((x) => x.k);
    if (!manual) {
      const hoje = dayKey(this.now());
      const f = this.deps.getSetting<{ dia: string; n: number }>('escritorio:torneios');
      this.deps.setSetting('escritorio:torneios', { dia: hoje, n: (f?.dia === hoje ? f.n : 0) + 1 });
    }
    if (livres.length < 2) {
      if (manual) throw new Error('O torneio precisa de dois agentes livres.');
      return undefined;
    }
    this.torneio = newTournament(this.deps.office.newId(), acaso() < 0.5 ? 'pingue-pongue' : 'dardos', livres.slice(0, 4), this.now(), acaso);
    this.deps.changed();
    return this.torneio;
  }

  paperFor(dia: string): OfficePaper {
    return buildPaper(dia, this.deps.office.journal(dia), this.now(), this.displayName);
  }
  printPaper(dia: string): OfficePaper {
    const p = this.paperFor(dia);
    this.deps.office.savePaper(p);
    this.log({ tipo: 'jornal', titulo: p.manchete });
    return p;
  }
  /** Dias com diário e sem jornal (app fechado na hora de imprimir). */
  catchUpPapers(): void {
    const hoje = dayKey(this.now());
    for (const d of this.deps.office.days()) if (!d.jornal && d.dia < hoje) this.deps.office.savePaper(this.paperFor(d.dia));
  }
}

/** Minuto do dia em que sai o torneio `n` (12h às 16h30), sempre o mesmo para o mesmo dia. */
export function breakMinute(dia: string, n: number, total: number): number {
  let h = 7;
  for (const c of `${dia}#${n}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const faixa = 270 / Math.max(1, total);
  return 720 + Math.floor(n * faixa + (h % Math.max(1, Math.floor(faixa - 15))));
}
