// Escritório virtual: junta a vida (quem faz o quê), o quadro, as equipes e as salas em cima do Runner.

import type { Agent, Config } from '../config.ts';
import type { ChatTarget, Store } from '../db.ts';
import type { RunEvent, Runner } from '../runner.ts';
import { cleanLayout, type OfficeLayout } from '../../shared/office-layout.ts';
import {
  agentKey, cleanLook, cleanSettings, dayKey, patchSettings,
  type AgentKey, type OfficeAgenda, type OfficeDelta, type OfficeEvent, type OfficeLine, type OfficeLook, type OfficeSettings, type OfficeSnapshot, type OfficeTask, type SavedLayout, type SharedFolder,
} from '../../shared/office.ts';
import type { Schedule, ScheduleRun } from '../schedule.ts';
import { officeAgenda } from './agenda.ts';
import { Budget, OfficeBoard } from './board.ts';
import { OfficeLife } from './life.ts';
import { AgentQueue } from './queue.ts';
import { OfficeRooms } from './rooms.ts';
import { OfficeStore } from './store.ts';

const K = { ajustes: 'escritorio:ajustes', looks: 'escritorio:looks', layout: 'escritorio:layout', layouts: 'escritorio:layouts' };

export interface OfficeDeps {
  store: Store;
  runner: Pick<Runner, 'submit' | 'rerun' | 'isRunning' | 'cancel' | 'discardPause'>;
  config: () => Config;
  scheduleName?: (chatId: string) => string | undefined;
  schedules?: () => { lista: Schedule[]; ultimas: Record<string, ScheduleRun> };
  /** O estado mudou (quem ouve junta várias mudanças numa só). */
  changed: () => void;
  event: (e: OfficeEvent) => void;
  line: (l: OfficeLine) => void;
  /** Conversa criada pelo escritório: a lista de conversas precisa se atualizar. */
  chatCreated?: () => void;
  now?: () => number;
  random?: () => number;
}

export class Office {
  readonly data: OfficeStore;
  readonly life: OfficeLife;
  readonly board: OfficeBoard;
  readonly rooms: OfficeRooms;
  private readonly deps: OfficeDeps;
  private readonly budget: Budget;
  private readonly vez: AgentQueue;
  private ajustes: OfficeSettings;
  private looks: Record<AgentKey, OfficeLook>;
  private planta?: OfficeLayout | null;
  /** O que a interface já tem: cada parte em JSON e cada tarefa como foi mandada. */
  private mandado?: { partes: Map<string, string>; tarefas: Map<string, OfficeTask> };
  private timer?: ReturnType<typeof setInterval>;
  private esperas = new Map<string, Set<() => void>>();

  constructor(deps: OfficeDeps) {
    this.deps = deps;
    const { store, runner } = deps;
    const now = deps.now ?? Date.now;
    this.data = new OfficeStore(store.db);
    this.ajustes = cleanSettings(store.getSetting(K.ajustes));
    this.looks = store.getSetting<Record<AgentKey, OfficeLook>>(K.looks) ?? {};
    this.data.prune(this.ajustes.guardarDias, now());
    this.budget = new Budget(now);
    // Quem solta um agente pode ter liberado uma tarefa da fila.
    this.vez = new AgentQueue(() => this.ajustes.umPorAgente, () => { deps.changed(); this.pumpSoon(); });
    const base = {
      office: this.data, config: deps.config, settings: () => this.ajustes, chat: (id: string) => store.getChat(id),
      isRunning: (id: string) => runner.isRunning(id), changed: deps.changed, now,
      getSetting: <T>(k: string) => store.getSetting<T>(k), setSetting: (k: string, v: unknown) => store.setSetting(k, v),
    };
    this.life = new OfficeLife({
      ...base, random: deps.random, event: deps.event, scheduleName: deps.scheduleName,
      projectFolder: (id) => store.getProject(id)?.pasta, hidden: (k) => !!this.looks[k]?.oculto,
      flow: (f, feito) => this.board?.followFlow(f, feito), waiting: (k) => this.vez.waiting(k),
    });
    const abre = (projetoId: string, alvo: ChatTarget, titulo: string) => {
      const chat = store.updateChat(store.createChat(projetoId, alvo).id, { titulo: titulo.slice(0, 120) });
      deps.chatCreated?.();
      return chat;
    };
    const trabalho = {
      ...base, budget: this.budget, project: (id: string) => store.getProject(id), lastReply: (id: string) => store.lastReply(id),
      cancel: (id: string) => runner.cancel(id), name: this.life.displayName, log: (e: Parameters<OfficeLife['log']>[0]) => this.life.log(e),
      createChat: (projetoId: string, a: Agent, titulo: string) => abre(projetoId, { tipo: 'agente', nome: a.nome, ...(a.origem ? { pasta: a.origem } : {}) }, titulo),
    };
    this.board = new OfficeBoard({
      ...trabalho, vez: this.vez, who: (id, autor) => this.life.who(id, autor), paused: (id) => !!store.getPause(id), dropPause: (id) => runner.discardPause(id),
      // Devolvida na revisão ou refeita do começo: roda também num workflow que já tinha terminado.
      submit: (id, t) => runner.submit(id, t, true),
      rerun: (id, desde) => runner.rerun(id, desde),
      createFlowChat: (projetoId, f, titulo) => abre(projetoId, { tipo: 'workflow', nome: f.nome, ...(f.pasta ? { pasta: f.pasta } : {}) }, titulo),
    });
    this.rooms = new OfficeRooms({ ...trabalho, ask: (id, t, s) => this.ask(id, t, s), addTask: (t) => this.board.add(t), line: deps.line });
    this.life.catchUpPapers();
  }

  /** Manda e espera a conversa assentar: turno acabado e nenhuma pergunta aberta (respondida na própria conversa). */
  private async ask(chatId: string, texto: string, signal: AbortSignal): Promise<void> {
    const { runner, store } = this.deps;
    const assentou = new Promise<void>((ok) => {
      const fim = () => { this.esperas.get(chatId)?.delete(fim); signal.removeEventListener('abort', parar); ok(); };
      const parar = () => { if (!runner.isRunning(chatId)) fim(); };
      const xs = this.esperas.get(chatId) ?? new Set();
      xs.add(fim);
      this.esperas.set(chatId, xs);
      signal.addEventListener('abort', parar);
    });
    if (store.getPause(chatId)) throw new Error('ainda espera a sua resposta na conversa dele.');
    await runner.submit(chatId, texto);
    await assentou;
  }

  onEvent(ev: RunEvent): void {
    // O Maestro não é um agente do escritório: não tem mesa nem aparece como visitante.
    if (this.doMaestro(ev.chatId)) return;
    this.life.onEvent(ev);
    const encerrada = ev.tipo === 'mensagem' && ev.mensagem.evento === 'encerrado';
    if (ev.tipo !== 'fim' && !encerrada) return;
    if (this.deps.runner.isRunning(ev.chatId) || this.deps.store.getPause(ev.chatId)) return;
    for (const f of [...(this.esperas.get(ev.chatId) ?? [])]) f();
    if (ev.tipo === 'fim') this.board.turnEnded(ev.chatId);
  }

  /** Guardado por conversa: o texto ao vivo passa por aqui a cada pedaço, e o `fim` pode chegar com a conversa já apagada. */
  private maestros = new Map<string, boolean>();
  private doMaestro(chatId: string): boolean {
    let v = this.maestros.get(chatId);
    if (v === undefined) { v = this.deps.store.getChat(chatId)?.alvo.tipo === 'maestro'; this.maestros.set(chatId, v); }
    return v;
  }

  /** O Runner pergunta antes de cada turno. Um erro aqui não segura o turno. */
  gate(g: Parameters<OfficeBoard['gate']>[0]): ReturnType<OfficeBoard['gate']> {
    try { return this.board.gate(g); } catch { return undefined; }
  }
  private bombeia = false;
  private pumpSoon(): void {
    if (this.bombeia) return;
    this.bombeia = true;
    queueMicrotask(() => { this.bombeia = false; try { this.board.pump(); } catch { /* banco fechando */ } });
  }

  start(ms = 5000): void {
    this.timer = setInterval(() => { try { this.tick(); } catch { /* banco fechando: tenta na próxima */ } }, ms);
    this.timer.unref?.();
  }
  tick(): void { this.life.tick(); this.board.pump(); }
  stop(): void { if (this.timer) clearInterval(this.timer); this.rooms.stopAll(); }

  // ------------------------------------------------------------------------------- estado e ajustes

  /** Quem tem lugar na planta: os agentes das pastas, menos os que a pessoa tirou dela. */
  present(): AgentKey[] { return [...new Set([...this.deps.config().agents.map((a) => agentKey(a.nome, a.origem)), ...this.novos])].filter((k) => !this.looks[k]?.oculto); }
  /** Agentes que o Maestro criou agora há pouco: a tela guarda a mesa deles até reler as pastas. */
  private novos = new Set<AgentKey>();
  welcome(k: AgentKey): void { this.novos.add(k); setTimeout(() => { this.novos.delete(k); }, 60_000).unref?.(); }
  farewell(k: AgentKey): void { this.novos.delete(k); }
  touch(): void { this.deps.changed(); }

  settings(): OfficeSettings { return this.ajustes; }
  saveSettings(patch: unknown): OfficeSettings {
    const antes = this.ajustes;
    this.ajustes = patchSettings(antes, patch);
    this.deps.store.setSetting(K.ajustes, this.ajustes);
    if (this.ajustes.pausado && !antes.pausado) this.rooms.stopAll();
    if (this.ajustes.guardarDias !== antes.guardarDias) this.data.prune(this.ajustes.guardarDias, (this.deps.now ?? Date.now)());
    this.deps.changed();
    this.vez.refresh();
    this.board.pump();
    return this.ajustes;
  }
  saveLook(k: AgentKey, look: unknown): OfficeLook {
    const limpo = cleanLook(look);
    const { [String(k)]: _antes, ...resto } = this.looks;
    this.looks = Object.keys(limpo).length ? { ...resto, [String(k)]: limpo } : resto;
    this.deps.store.setSetting(K.looks, this.looks);
    this.deps.changed();
    return limpo;
  }
  layout(): OfficeLayout | null { return (this.planta ??= this.deps.store.getSetting<OfficeLayout>(K.layout) ?? null); }
  saveLayout(l: unknown): void { this.planta = cleanLayout(l); this.deps.store.setSetting(K.layout, this.planta); this.deps.changed(); }
  /** A tela pôs ou tirou mesas por conta própria, em cima da planta `base`. Se a planta já é outra, vale a daqui. */
  fitLayout(l: unknown, base: unknown): void {
    // A planta gravada por uma versão antiga pode ter outra forma: compara as duas já limpas.
    const forma = (x: unknown) => JSON.stringify(x ? cleanLayout(x) : null);
    if (forma(this.layout()) === forma(base)) this.saveLayout(l);
    else this.deps.changed();
  }
  layouts(): SavedLayout[] { return this.deps.store.getSetting<SavedLayout[]>(K.layouts) ?? []; }
  storeLayout(nome: string, l: unknown): SavedLayout[] {
    const n = String(nome ?? '').trim().slice(0, 40);
    if (!n) throw new Error('Dê um nome para a planta.');
    const lista = [{ nome: n, layout: cleanLayout(l), em: (this.deps.now ?? Date.now)() }, ...this.layouts().filter((x) => x.nome !== n)].slice(0, 20);
    this.deps.store.setSetting(K.layouts, lista);
    return lista;
  }
  dropLayout(nome: string): SavedLayout[] {
    const lista = this.layouts().filter((x) => x.nome !== nome);
    this.deps.store.setSetting(K.layouts, lista);
    return lista;
  }

  private agenda?: { lista: OfficeAgenda[]; em: number };
  /** Um agendamento mudou ou rodou. */
  agendaChanged(): void { this.agenda = undefined; this.deps.changed(); }
  private schedules(): OfficeAgenda[] {
    const agora = Date.now();
    // Relida de vez em quando: um agente pode ter mudado de pasta sem a agenda mudar.
    if (!this.agenda || agora - this.agenda.em > 60_000) {
      const { lista, ultimas } = this.deps.schedules?.() ?? { lista: [], ultimas: {} };
      this.agenda = { em: agora, lista: lista.length ? officeAgenda(lista, ultimas, this.deps.config(), (id) => this.deps.store.getProject(id)?.pasta) : [] };
    }
    return this.agenda.lista;
  }

  /** O estado inteiro, para uma interface que acabou de abrir. */
  full(): OfficeSnapshot {
    this.mandado = undefined;
    const { tarefasMudou, tarefasSaiu, ...s } = this.delta()!;
    void tarefasSaiu;
    return { ...s, tarefas: tarefasMudou ?? [] } as OfficeSnapshot;
  }
  /** Só o que mudou desde o último envio. `undefined`: nada. */
  delta(): OfficeDelta | undefined {
    const m = (this.mandado ??= { partes: new Map(), tarefas: new Map() });
    const { tarefas, ...s } = this.snapshot();
    const out: Record<string, unknown> = {};
    const partes = { daily: undefined, torneio: undefined, ...s } as Record<string, unknown>;
    for (const [k, v] of Object.entries(partes)) {
      const j = JSON.stringify(v) ?? '';
      if (m.partes.get(k) === j) continue;
      m.partes.set(k, j);
      out[k] = v;
    }
    const mudou = tarefas.filter((t) => m.tarefas.get(t.id) !== t);
    const ids = new Set(tarefas.map((t) => t.id));
    const saiu = [...m.tarefas.keys()].filter((id) => !ids.has(id));
    for (const t of mudou) m.tarefas.set(t.id, t);
    for (const id of saiu) m.tarefas.delete(id);
    if (mudou.length) out.tarefasMudou = mudou;
    if (saiu.length) out.tarefasSaiu = saiu;
    return Object.keys(out).length ? (out as OfficeDelta) : undefined;
  }

  /** Projetos com mais de um trabalho ao mesmo tempo. Uma tarefa com várias partes é um trabalho só, e quem está em reunião não mexe nos arquivos. */
  private shared(): SharedFolder[] {
    const emReuniao = new Set(this.data.rooms().filter((r) => r.estado !== 'encerrada').flatMap((r) => Object.values(r.chats)));
    const por = new Map<string, Set<string>>();
    for (const r of this.life.working()) if (!emReuniao.has(r.chatId)) por.set(r.projetoId, (por.get(r.projetoId) ?? new Set()).add(this.board.jobOf(r.chatId) ?? r.chatId));
    return [...por].filter(([, xs]) => xs.size > 1).map(([projetoId, xs]) => ({ projetoId, n: xs.size }));
  }

  snapshot(): OfficeSnapshot {
    const hoje = dayKey((this.deps.now ?? Date.now)());
    return {
      agentes: this.life.agents(), equipes: this.data.teams(), tarefas: this.data.tasks(), salas: this.data.rooms(), placar: this.data.scores(),
      ajustes: this.ajustes, looks: this.looks, layout: this.layout(), automatico: this.board.auto(), agenda: this.schedules(), fluxos: this.life.flows(), filas: this.board.waits(), juntos: this.shared(), novos: [...this.novos],
      ...(this.life.daily ? { daily: this.life.daily } : {}), ...(this.life.torneio ? { torneio: this.life.torneio } : {}),
      jornalDeHoje: !!this.data.paper(hoje), bolo: this.data.hasEvent(hoje, 'projeto'), turnosUltimaHora: this.budget.count(),
    };
  }
}
