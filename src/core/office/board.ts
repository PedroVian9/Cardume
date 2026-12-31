// Quadro de tarefas e equipes: abre a conversa do responsável, lê o bloco `escritorio` do fim da resposta, leva pedidos
// aos colegas, passa pela revisão e soma os pontos. Tudo roda pelo Runner, com a permissão da máquina.

import { workflowProblems, type Agent, type Config } from '../config.ts';
import type { Chat, Message, Project } from '../db.ts';
import {
  agentKey, extractWork, keyName, MAX_ETAPAS, PROJECT_XP, stepDone, stepsOf, TASK_XP, taskAuthor, taskWorkers,
  type AgentKey, type FlowRef, type FlowStep, type OfficeEvent, type OfficeFlow, type OfficeSettings, type OfficeTask, type OfficeTaskInput, type OfficeTaskPatch, type OfficeTeam, type OfficeTeamInput, type TaskLogKind, type TaskRequest, type TaskStep, type TaskWait,
} from '../../shared/office.ts';
import { samePath } from '../library.ts';
import { findFlow, type FoundFlow } from './flow.ts';
import { findByKey } from './life.ts';
import { flowPrompt, resultsPrompt, returnedPrompt, reviewPrompt, stepPrompt, taskPrompt, type StepResult } from './prompts.ts';
import type { AgentQueue } from './queue.ts';
import type { OfficeStore } from './store.ts';

/** Pedido de um pedido de um pedido: para aqui. */
const MAX_FUNDO = 2;
/** Vezes que uma tarefa pode pedir ajuda, e voltas de revisão entre agentes. */
const MAX_RODADAS = 3;
const MAX_VOLTAS = 2;
/** Quanto da resposta de cada passo de workflow fica na tarefa. A inteira está na conversa. */
const RESUMO_PASSO = 600;
const zerados = (ps: FlowStep[]): FlowStep[] => ps.map(({ resumo: _r, ...p }) => ({ ...p, estado: 'falta' }));
/** Parou no meio: o passo da vez volta a faltar, os prontos ficam. */
const soltos = (t: OfficeTask): Pick<OfficeTask, 'fluxo'> => (t.fluxo ? { fluxo: { ...t.fluxo, passos: t.fluxo.passos.map((p) => (stepDone(p) ? p : { ...p, estado: 'falta' })) } } : {});

/** Turnos que o quadro e as salas abriram sozinhos na última hora. */
export class Budget {
  private usados: { em: number; equipe?: string }[] = [];
  private readonly now: () => number;
  constructor(now: () => number) { this.now = now; }
  private clean(): void { const corte = this.now() - 3_600_000; this.usados = this.usados.filter((u) => u.em > corte); }
  count(equipe?: string): number { this.clean(); return equipe ? this.usados.filter((u) => u.equipe === equipe).length : this.usados.length; }
  spend(equipe?: string): void { this.usados.push({ em: this.now(), ...(equipe ? { equipe } : {}) }); }
}

export interface BoardDeps {
  office: OfficeStore;
  config: () => Config;
  settings: () => OfficeSettings;
  project: (id: string) => Project | undefined;
  createChat: (projetoId: string, a: Agent, titulo: string) => Chat;
  /** Conversa com um workflow. */
  createFlowChat: (projetoId: string, f: FlowRef, titulo: string) => Chat;
  chat: (id: string) => Chat | undefined;
  /** A última resposta (ou erro) da conversa. */
  lastReply: (chatId: string) => Message | undefined;
  paused: (chatId: string) => boolean;
  submit: (chatId: string, texto: string) => Promise<void>;
  /** Refaz o último pedido de um workflow a partir de um passo. */
  rerun: (chatId: string, desde: number) => Promise<void>;
  isRunning: (chatId: string) => boolean;
  cancel: (chatId: string) => void;
  /** Descarta a pergunta em aberto de uma conversa. */
  dropPause: (chatId: string) => void;
  name: (k: AgentKey) => string;
  /** O agente por trás de um nome numa conversa. */
  who: (chatId: string, autor: string) => AgentKey;
  /** A vez de cada agente nas tarefas. */
  vez: AgentQueue;
  budget: Budget;
  getSetting: <T>(k: string) => T | undefined;
  setSetting: (k: string, v: unknown) => void;
  now?: () => number;
  log: (e: Omit<OfficeEvent, 'id' | 'dia' | 'em'>) => void;
  changed: () => void;
}

export class OfficeBoard {
  private readonly deps: BoardDeps;
  private readonly now: () => number;

  constructor(deps: BoardDeps) {
    this.deps = deps;
    this.now = deps.now ?? Date.now;
    // O app fechou com tarefa rodando: ela não continua sozinha.
    for (const t of deps.office.tasks()) {
      if (t.coluna === 'fazendo' && !t.bloqueio && !t.naFila && !t.espera?.length && !(t.chatId && deps.paused(t.chatId))) {
        this.save({ ...t, ...soltos(t), bloqueio: 'O Cardume fechou no meio desta tarefa.' }, 'travada');
      } else if (t.revisando && !(t.chatRevisao && deps.paused(t.chatRevisao))) this.save({ ...t, revisando: undefined });
    }
  }

  // ------------------------------------------------------------------------------- equipes

  saveTeam(input: OfficeTeamInput, id?: string): OfficeTeam {
    const nome = String(input?.nome ?? '').trim().slice(0, 40);
    if (!nome) throw new Error('Dê um nome para a equipe.');
    const atual = id ? this.deps.office.teams().find((t) => t.id === id) : undefined;
    if (id && !atual) throw new Error('Equipe não encontrada.');
    const membros = [...new Set((Array.isArray(input.membros) ? input.membros : []).filter((m): m is string => typeof m === 'string' && !!m))];
    // Cada agente fica numa equipe só: entrar nesta tira da outra.
    for (const o of this.deps.office.teams()) {
      if (o.id === id || !o.membros.some((m) => membros.includes(m))) continue;
      const restam = o.membros.filter((m) => !membros.includes(m));
      this.deps.office.saveTeam({ ...o, membros: restam, lider: o.lider && restam.includes(o.lider) ? o.lider : undefined });
    }
    const turnos = Math.round(Number(input.turnosHora));
    const proposito = String(input.proposito ?? '').trim().slice(0, 1000);
    const t: OfficeTeam = {
      id: atual?.id ?? this.deps.office.newId(), nome, membros,
      cor: /^#[0-9a-f]{6}$/i.test(input.cor) ? input.cor : '#7c4dff',
      ...(proposito ? { proposito } : {}),
      ...(input.lider && membros.includes(input.lider) ? { lider: input.lider } : {}),
      aceita: input.aceita === 'equipe' ? 'equipe' : 'todos',
      autonomia: input.autonomia === 'auto' ? 'auto' : 'perguntar',
      revisao: input.revisao === 'colega' || input.revisao === 'voce' ? input.revisao : 'ninguem',
      turnosHora: Number.isFinite(turnos) ? Math.min(100, Math.max(1, turnos)) : 12,
      criadoEm: atual?.criadoEm ?? this.now(),
    };
    this.deps.office.saveTeam(t);
    this.deps.changed();
    return t;
  }
  deleteTeam(id: string): void {
    this.deps.office.deleteTeam(id);
    for (const t of this.deps.office.tasks()) if (t.equipe === id) this.save({ ...t, equipe: undefined });
    this.deps.changed();
  }
  teamOf(k?: AgentKey): OfficeTeam | undefined { return k ? this.deps.office.teams().find((t) => t.membros.includes(k)) : undefined; }

  // ------------------------------------------------------------------------------- tarefas

  private save(t: OfficeTask, tipo?: TaskLogKind, extra: { agente?: AgentKey; texto?: string } = {}): OfficeTask {
    const limpa = JSON.parse(JSON.stringify(t)) as OfficeTask;
    limpa.atualizadoEm = this.now();
    if (tipo) limpa.historico = [...limpa.historico, { em: this.now(), tipo, ...(extra.agente ? { agente: extra.agente } : {}), ...(extra.texto ? { texto: extra.texto.slice(0, 600) } : {}) }].slice(-60);
    this.deps.office.saveTask(limpa);
    this.deps.changed();
    return limpa;
  }
  private must(id: string): OfficeTask {
    const t = this.deps.office.task(String(id));
    if (!t) throw new Error('Tarefa não encontrada.');
    return t;
  }

  /** Partes conferidas. A que não mudou continua ligada à tarefa filha dela. Com menos de duas, é uma tarefa comum. */
  private steps(input: unknown, antes: TaskStep[] = []): TaskStep[] | undefined {
    const livres = [...antes];
    const xs = (Array.isArray(input) ? input : []).filter((e): e is TaskStep => typeof e?.agente === 'string' && !!e.agente).slice(0, MAX_ETAPAS).map((e): TaskStep => {
      const oque = String(e.oque ?? '').trim().slice(0, 4000);
      const i = livres.findIndex((a) => a.id === e.id);
      const velha = i >= 0 ? livres.splice(i, 1)[0] : undefined;
      const igual = velha?.agente === e.agente && (velha.oque ?? '') === oque;
      return { id: igual ? velha.id : this.deps.office.newId(), agente: e.agente, ...(oque ? { oque } : {}), ...(igual && velha.tarefaId ? { tarefaId: velha.tarefaId } : {}) };
    });
    return xs.length > 1 ? xs : undefined;
  }
  private criteria(v: unknown): string[] | undefined {
    const xs = (Array.isArray(v) ? v : []).map((c) => String(c ?? '').trim().slice(0, 300)).filter(Boolean).slice(0, 12);
    return xs.length ? xs : undefined;
  }
  /** Quem fecha, se a pessoa não escolheu: quem lidera a equipe, se participa, ou o primeiro. */
  private closer(etapas: TaskStep[], equipe?: string): AgentKey {
    const lider = this.deps.office.teams().find((x) => x.id === equipe)?.lider;
    return lider && etapas.some((e) => e.agente === lider) ? lider : etapas[0]!.agente;
  }

  /** Pela pessoa: cria e, se pedido, começa. Sem dar para começar, a tarefa não fica criada pela metade no quadro. */
  create(input: OfficeTaskInput, comecar = false): OfficeTask {
    if (comecar && this.deps.settings().pausado) throw new Error('O escritório está em pausa. Tire a pausa para começar tarefas.');
    const nova = this.add(input);
    if (!comecar) return nova;
    const t = this.must(nova.id);
    if (t.coluna !== 'fazer' || t.naFila) return t;
    try { return this.start(t.id); } catch (err) {
      this.remove(t.id);
      throw err;
    }
  }

  add(input: OfficeTaskInput, extra: Partial<OfficeTask> = {}): OfficeTask {
    const titulo = String(input?.titulo ?? '').trim().slice(0, 160);
    if (!titulo) throw new Error('Escreva o título da tarefa.');
    if (!this.deps.project(input.projetoId)) throw new Error('Escolha o projeto da tarefa.');
    const agora = this.now();
    const detalhe = String(input.detalhe ?? '').trim().slice(0, 20_000);
    const ordem = Math.max(0, ...this.deps.office.tasks().filter((t) => t.projetoId === input.projetoId).map((t) => t.ordem)) + 1;
    const fluxo = input.fluxo ? this.flowOf(input.fluxo, input.projetoId) : undefined;
    const etapas = fluxo ? undefined : this.steps(input.etapas);
    const criterios = this.criteria(input.criterios);
    const t: OfficeTask = {
      id: this.deps.office.newId(), projetoId: input.projetoId, titulo, coluna: 'fazer', ordem,
      ...(detalhe ? { detalhe } : {}), ...(criterios ? { criterios } : {}), ...(etapas ? { etapas, ritmo: input.ritmo === 'juntos' ? 'juntos' : 'ordem' } : {}), ...(fluxo ? { fluxo } : {}),
      prioridade: input.prioridade === 'alta' || input.prioridade === 'baixa' ? input.prioridade : 'media',
      responsavel: fluxo ? undefined : input.responsavel || (etapas ? this.closer(etapas, input.equipe) : undefined), equipe: input.equipe, revisor: input.revisor,
      voltas: 0, historico: [], criadoEm: agora, atualizadoEm: agora, ...extra,
    };
    const salva = this.save(t, 'criada', { agente: extra.pedidoPor });
    this.pump();
    return salva;
  }

  update(id: string, patch: OfficeTaskPatch): OfficeTask {
    let t = this.must(id);
    const texto = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
    const pedido = () => JSON.stringify([t.titulo, t.detalhe, t.criterios]);
    const antes = pedido();
    if (patch.titulo !== undefined) { const v = texto(patch.titulo, 160); if (!v) throw new Error('Escreva o título da tarefa.'); t.titulo = v; }
    if ('detalhe' in patch) t.detalhe = texto(patch.detalhe, 20_000) || undefined;
    if ('criterios' in patch) t.criterios = this.criteria(patch.criterios);
    if (patch.prioridade) t.prioridade = patch.prioridade;
    // Os passos prontos responderam ao pedido antigo: com outro texto, o workflow recomeça.
    if (pedido() !== antes) t.recado = undefined;
    if (t.fluxo && t.coluna === 'fazer' && pedido() !== antes) t.fluxo = { ...t.fluxo, passos: zerados(t.fluxo.passos) };
    if (patch.fluxo !== undefined) t = this.changeFlow(t, patch.fluxo);
    if ('etapas' in patch && !t.fluxo) t = this.changeSteps(t, patch);
    if ('responsavel' in patch && !t.fluxo && patch.responsavel !== t.responsavel) {
      if (this.active(t)) throw new Error('Pare a tarefa antes de trocar o responsável.');
      // A conversa é do responsável anterior: o novo começa a dele.
      t = { ...t, responsavel: patch.responsavel || undefined, chatId: undefined, bloqueio: undefined };
    }
    if ('equipe' in patch) t.equipe = patch.equipe || undefined;
    if ('revisor' in patch) t.revisor = patch.revisor || undefined;
    if (patch.ordem !== undefined && Number.isFinite(patch.ordem)) t.ordem = patch.ordem;
    const coluna = patch.coluna;
    t = this.save(t);
    if (!coluna || coluna === t.coluna) return t;
    if (coluna === 'fazendo') return this.start(id);
    if (coluna === 'fazer') return this.stop(id);
    this.halt(t);
    if (coluna === 'feito') return this.finish(this.must(id));
    return this.save({ ...this.must(id), coluna: 'revisao', revisando: undefined, bloqueio: undefined, naFila: undefined, aguardaOk: undefined, espera: undefined });
  }

  private changeFlow(t: OfficeTask, ref: FlowRef | null): OfficeTask {
    if (!ref && !t.fluxo) return t;
    const fluxo = ref ? this.flowOf(ref, t.projetoId) : undefined;
    if (fluxo && t.fluxo && fluxo.nome === t.fluxo.nome && fluxo.pasta === t.fluxo.pasta) return t;
    if (t.coluna !== 'fazer') throw new Error('Pare a tarefa antes de trocar o workflow.');
    const semPartes = this.changeSteps(t, { etapas: [] });
    return { ...semPartes, fluxo, responsavel: undefined, chatId: undefined, bloqueio: undefined, naFila: undefined };
  }
  /** O workflow como a tarefa o guarda: onde ele mora e os passos, ainda sem rodar. */
  private flowOf(ref: FlowRef, projetoId: string): NonNullable<OfficeTask['fluxo']> {
    const { wf, passos } = this.found(ref, projetoId);
    return { nome: wf.nome, ...(wf.origem ? { pasta: wf.origem } : {}), passos };
  }
  private found(ref: FlowRef, projetoId: string): FoundFlow {
    const nome = String(ref?.nome ?? '');
    const f = findFlow(this.deps.config(), nome, ref?.pasta || this.deps.project(projetoId)?.pasta);
    if (!f) throw new Error(`O workflow "${nome}" não está mais nas pastas de agentes.`);
    return f;
  }
  /** O workflow pronto para rodar. O Runner confere o mesmo, mas só depois de a tarefa já ter começado. */
  private readyFlow(t: OfficeTask): FoundFlow {
    const f = this.found(t.fluxo!, t.projetoId);
    if (!f.wf.passos.length) throw new Error(`O workflow "${f.wf.nome}" não tem passos.`);
    const problemas = workflowProblems(f.wf, f.agentes);
    if (problemas.length) throw new Error(`O workflow "${f.wf.nome}" precisa de ajuste: ${problemas.slice(0, 3).join('; ')}.`);
    return f;
  }

  private changeSteps(t: OfficeTask, patch: OfficeTaskPatch): OfficeTask {
    const etapas = this.steps(patch.etapas, t.etapas);
    const ritmo = etapas ? (patch.ritmo ?? t.ritmo) === 'juntos' ? 'juntos' as const : 'ordem' as const : undefined;
    if (ritmo === t.ritmo && JSON.stringify(etapas) === JSON.stringify(t.etapas)) return t;
    if (t.coluna !== 'fazer') throw new Error('Pare a tarefa antes de mudar quem participa.');
    const ficam = new Set(etapas?.map((e) => e.tarefaId));
    for (const { tarefa } of stepsOf(t, this.deps.office.tasks())) if (tarefa && !ficam.has(tarefa.id)) this.deps.office.deleteTask(tarefa.id);
    return { ...t, etapas, ritmo, ...(etapas && !t.responsavel ? { responsavel: this.closer(etapas, t.equipe) } : {}) };
  }

  remove(id: string): void {
    const t = this.must(id);
    if (t.etapa && t.pai && this.deps.office.task(t.pai)) throw new Error('Esta é uma parte de outra tarefa. Edite a tarefa para tirar a parte.');
    this.halt(t);
    for (const { tarefa } of stepsOf(t, this.deps.office.tasks())) if (tarefa) this.deps.office.deleteTask(tarefa.id);
    this.deps.office.deleteTask(id);
    // Quem esperava esta tarefa recebe a notícia.
    if (t.pai) this.childDone({ ...t, coluna: 'feito', resumo: 'O pedido foi apagado do quadro.', historico: [{ em: this.now(), tipo: 'recusada' }] });
    this.deps.changed();
    this.pump();
  }

  /** Rodando, na fila de resposta ou esperando colega. */
  private active(t: OfficeTask): boolean {
    return [t.chatId, t.chatRevisao].some((c) => !!c && this.deps.isRunning(c));
  }
  private halt(t: OfficeTask): void {
    // Parada, a tarefa também não espera mais resposta: senão o agente seguiria na fila da frente por ela.
    for (const c of [t.chatId, t.chatRevisao]) if (c) { if (this.deps.isRunning(c)) this.deps.cancel(c); else if (this.deps.paused(c)) this.deps.dropPause(c); }
    // As partes ainda abertas param junto e ficam prontas para recomeçar.
    for (const { tarefa, feita } of stepsOf(t, this.deps.office.tasks())) if (tarefa && !feita) {
      this.halt(tarefa);
      this.save({ ...tarefa, coluna: 'fazer', naFila: undefined, espera: undefined, bloqueio: undefined });
    }
  }

  /** Começa (ou recomeça) pelo clique da pessoa: respeita só a pausa geral e o limite de tarefas ao mesmo tempo. */
  start(id: string): OfficeTask {
    const t = this.must(id);
    if (this.active(t)) return t;
    // O texto de retomar viraria a resposta da pergunta.
    if (t.coluna === 'fazendo' && t.chatId && this.deps.paused(t.chatId)) throw new Error('A tarefa espera a sua resposta a uma pergunta. Responda na conversa dela ou pare a tarefa.');
    if (this.deps.settings().pausado) throw new Error('O escritório está em pausa. Tire a pausa para começar tarefas.');
    if (t.fluxo) {
      this.readyFlow(t);
      const pronta = { ...t, aguardaOk: undefined, bloqueio: undefined, revisando: undefined, espera: undefined };
      return this.wait(t) ? this.save({ ...pronta, coluna: 'fazer', naFila: true }) : this.begin(pronta);
    }
    // Uma parte só anda com a tarefa dela em andamento.
    const mae = t.etapa && t.pai ? this.deps.office.task(t.pai) : undefined;
    if (mae && mae.coluna !== 'fazendo') { this.start(mae.id); return this.must(id); }
    const responsavel = t.responsavel ?? this.pick(t);
    if (!responsavel) throw new Error('Escolha quem vai fazer esta tarefa.');
    if (!findByKey(this.deps.config(), responsavel)) throw new Error(`${this.deps.name(responsavel)} não está mais nas pastas de agentes.`);
    const falta = stepsOf(t, this.deps.office.tasks()).find((p) => !p.feita && !findByKey(this.deps.config(), p.etapa.agente));
    if (falta) throw new Error(`${this.deps.name(falta.etapa.agente)} não está mais nas pastas de agentes.`);
    const pronta = { ...t, responsavel, aguardaOk: undefined, bloqueio: undefined, revisando: undefined, espera: undefined };
    if (this.wait(pronta)) return this.save({ ...pronta, coluna: 'fazer', naFila: true });
    return this.begin(pronta);
  }

  stop(id: string): OfficeTask {
    const t = this.must(id);
    this.halt(t);
    const parada = this.save({ ...t, ...soltos(t), coluna: 'fazer', naFila: undefined, revisando: undefined, espera: undefined, aguardaOk: undefined, bloqueio: undefined }, t.coluna === 'feito' ? 'reaberta' : undefined);
    this.pump();
    return parada;
  }

  /** Alguém livre da equipe da tarefa: quem lidera distribui para quem tem menos trabalho aberto. */
  private pick(t: OfficeTask): AgentKey | undefined {
    const eq = this.deps.office.teams().find((x) => x.id === t.equipe);
    if (!eq) return undefined;
    const abertas = this.deps.office.tasks().filter((x) => x.coluna !== 'feito' && (!x.etapa || x.coluna === 'fazendo' || x.naFila));
    const carga = (k: AgentKey) => abertas.filter((x) => x.responsavel === k).length;
    return eq.membros.filter((k) => findByKey(this.deps.config(), k)).sort((a, b) => carga(a) - carga(b) || Number(a === eq.lider) - Number(b === eq.lider))[0];
  }

  // ------------------------------------------------------------------------------- quem espera quem

  /** A tarefa que a pessoa vê no quadro: a de quem pediu ajuda ou dividiu o trabalho. */
  private root(t: OfficeTask): OfficeTask {
    let r = t;
    for (let n = 0, p = r.pai ? this.deps.office.task(r.pai) : undefined; p && n < 10; n++, p = r.pai ? this.deps.office.task(r.pai) : undefined) r = p;
    return r;
  }
  /**
   * Outra tarefa que está com a pasta do projeto. Partes e pedidos de ajuda são a mesma tarefa. Uma pergunta em aberto continua com a
   * pasta (o trabalho está pela metade); uma tarefa travada ou esperando a sua revisão a libera.
   */
  private holder(t: OfficeTask): OfficeTask | undefined {
    if (!this.deps.settings().umPorProjeto) return undefined;
    const pasta = this.deps.project(t.projetoId)?.pasta;
    const minha = this.root(t).id;
    const grupos = new Map<string, OfficeTask[]>();
    for (const x of this.deps.office.tasks()) {
      if (x.coluna === 'feito' || (x.projetoId !== t.projetoId && !samePath(this.deps.project(x.projetoId)?.pasta, pasta))) continue;
      const r = this.root(x).id;
      if (r !== minha) grupos.set(r, [...(grupos.get(r) ?? []), x]);
    }
    for (const [r, xs] of grupos) {
      const viva = xs.some((x) => x.coluna !== 'fazer' && (this.active(x) || [x.chatId, x.chatRevisao].some((c) => !!c && this.deps.paused(c))));
      if (viva || (!xs.some((x) => x.bloqueio) && xs.some((x) => x.coluna === 'fazendo' && !x.naFila))) return this.deps.office.task(r) ?? xs[0];
    }
    return undefined;
  }
  /** O agente do próximo turno. Sem ele numa tarefa com partes por fazer: cada parte espera pelo seu. */
  private nextAgent(t: OfficeTask): AgentKey | undefined {
    return t.fluxo ? (t.fluxo.passos.find((p) => !stepDone(p)) ?? t.fluxo.passos[0])?.agente : this.pendingSteps(t) ? undefined : t.responsavel;
  }
  /** O que falta para a tarefa poder começar ou continuar. */
  private wait(t: OfficeTask): TaskWait | undefined {
    const dona = this.holder(t);
    if (dona) return { motivo: 'projeto', tarefa: dona.id };
    const k = this.nextAgent(t);
    const com = k && this.deps.vez.holder(k);
    if (com) { const x = this.byChat(com); return { motivo: 'agente', agente: k, ...(x ? { tarefa: this.root(x).id } : {}) }; }
    return (t.fluxo || !this.pendingSteps(t)) && this.slots() <= 0 ? { motivo: 'vagas' } : undefined;
  }
  /** O que cada tarefa parada na fila espera, para o quadro e a planta. */
  waits(): Record<string, TaskWait> {
    const out: Record<string, TaskWait> = {};
    const lugares = new Map<string, number>();
    for (const t of this.queued()) {
      const w = this.wait(t) ?? (this.canSpend(t.fluxo ? this.flowTeam(t) : this.teamOf(t.responsavel)) ? undefined : { motivo: 'turnos' as const });
      if (!w) continue;
      const fila = w.motivo === 'projeto' ? w.tarefa! : w.motivo === 'agente' ? w.agente! : undefined;
      // Quem já está no meio da tarefa passa na frente de quem ainda não começou.
      const lugar = fila && (lugares.get(fila) ?? 1 + (w.motivo === 'agente' ? this.deps.vez.waiting(w.agente!) : 0)) + 1;
      if (fila) lugares.set(fila, lugar as number);
      out[t.id] = { ...w, ...(lugar ? { lugar } : {}) };
    }
    for (const t of this.deps.office.tasks()) for (const c of [t.chatId, t.chatRevisao]) {
      const p = c && this.deps.vez.place(c);
      if (!p) continue;
      const com = this.deps.vez.holder(p.agente), x = com ? this.byChat(com) : undefined;
      out[t.id] = { motivo: 'agente', ...p, ...(x ? { tarefa: this.root(x).id } : {}) };
    }
    return out;
  }
  /** Antes de cada turno de uma tarefa: espera o agente terminar o que faz em outra. Conversas e agendamentos passam direto. */
  gate(g: { chatId: string; autor: string; signal: AbortSignal; espera: (texto: string) => void }): (() => void) | Promise<(() => void) | undefined> | undefined {
    const t = this.byChat(g.chatId);
    if (!t || (t.chatRevisao === g.chatId ? !t.revisando : t.coluna !== 'fazendo')) return undefined;
    const k = this.deps.who(g.chatId, g.autor);
    return this.deps.vez.enter(k, g.chatId, g.signal, () => {
      const com = this.deps.vez.holder(k), x = com ? this.byChat(com) : undefined;
      g.espera(`Na fila: ${this.deps.name(k)} está em ${x ? `“${this.root(x).titulo}”` : 'outra tarefa'}…`);
    });
  }
  /** A tarefa de uma conversa, contando as partes como uma só. */
  jobOf(chatId: string): string | undefined { const t = this.byChat(chatId); return t && this.root(t).id; }

  private slots(): number {
    const rodando = this.deps.office.tasks().filter((t) => this.active(t)).length;
    return this.deps.settings().simultaneas - rodando;
  }
  private canSpend(equipe?: OfficeTeam): boolean {
    return this.deps.budget.count() < this.deps.settings().turnosHora && (!equipe || this.deps.budget.count(equipe.id) < equipe.turnosHora);
  }

  private depth(t: OfficeTask): number {
    let n = 0;
    for (let p = t.pai ? this.deps.office.task(t.pai) : undefined; p && n < 10; p = p.pai ? this.deps.office.task(p.pai) : undefined) n++;
    return n;
  }
  private rounds(t: OfficeTask): number { return t.historico.filter((h) => h.tipo === 'pedido').length; }
  private canAsk(t: OfficeTask): boolean { return this.depth(t) < MAX_FUNDO && this.rounds(t) < MAX_RODADAS; }

  /** Para quem esta tarefa pode pedir ajuda: a própria equipe e as que aceitam pedidos de todos. */
  colleagues(de: AgentKey): { chave: AgentKey; nome: string; titulo?: string; equipe?: string }[] {
    const minha = this.teamOf(de);
    return this.deps.config().agents.flatMap((a) => {
      const chave = agentKey(a.nome, a.origem);
      const eq = this.teamOf(chave);
      if (chave === de || (eq && eq.aceita === 'equipe' && eq.id !== minha?.id)) return [];
      return [{ chave, nome: a.nome, titulo: a.titulo, equipe: eq?.nome }];
    }).sort((a, b) => Number(b.equipe === minha?.nome && !!minha) - Number(a.equipe === minha?.nome && !!minha)).slice(0, 40);
  }

  private begin(t: OfficeTask): OfficeTask {
    if (t.fluxo) return this.beginFlow(t);
    const agente = findByKey(this.deps.config(), t.responsavel!)!;
    const projeto = this.deps.project(t.projetoId);
    if (!projeto) throw new Error('O projeto desta tarefa não existe mais.');
    if (this.pendingSteps(t)) return this.advance(t);
    const equipe = this.teamOf(t.responsavel) ?? this.deps.office.teams().find((x) => x.id === t.equipe);
    const existente = t.chatId ? this.deps.chat(t.chatId) : undefined;
    const chat = existente ?? this.deps.createChat(t.projetoId, agente, `Tarefa: ${t.titulo}`);
    const recado = existente && t.recado;
    const pedido = this.stepText(t, projeto.nome, equipe) ?? taskPrompt(t, this.promptCtx(t, projeto.nome, equipe));
    const texto = recado || (existente ? `Retome a tarefa "${t.titulo}" de onde parou.\n\n${pedido}` : pedido);
    const salva = this.save({ ...t, coluna: 'fazendo', chatId: chat.id, naFila: undefined, recado: undefined, aguardaOk: undefined, bloqueio: undefined }, 'iniciada', { agente: t.responsavel });
    this.run(chat.id, texto, equipe?.id);
    return salva;
  }
  private promptCtx(t: OfficeTask, projeto: string, equipe?: OfficeTeam) {
    return {
      projeto, colegas: this.colleagues(t.responsavel!), equipe: equipe?.nome, proposito: equipe?.proposito,
      pedidoPor: t.pedidoPor ? this.deps.name(t.pedidoPor) : undefined, podePedir: this.canAsk(t),
      partes: this.stepResults(t),
    };
  }

  // ------------------------------------------------------------------------------- tarefa de workflow

  private flowTeam(t: OfficeTask): OfficeTeam | undefined { return this.deps.office.teams().find((x) => x.id === t.equipe); }
  private flowText(t: OfficeTask, devolvida?: { nota: string; quem: string }): string {
    const equipe = this.flowTeam(t);
    return flowPrompt(t, { projeto: this.deps.project(t.projetoId)?.nome ?? '', equipe: equipe?.nome, proposito: equipe?.proposito, devolvida });
  }
  /** Uma conversa só, com o workflow. Se ela parou no meio, continua do passo que falta; o que já ficou pronto vale. */
  private beginFlow(t: OfficeTask): OfficeTask {
    const { wf, passos } = this.readyFlow(t);
    const antes = t.fluxo!.passos;
    const existente = t.chatId ? this.deps.chat(t.chatId) : undefined;
    // O workflow mudou de passos, já tinha terminado ou nem andou: do começo.
    const mesmo = antes.length === passos.length && antes.every((p, i) => p.agente === passos[i]!.agente);
    const falta = antes.findIndex((p) => !stepDone(p));
    const desde = existente && mesmo && falta > 0 ? falta + 1 : 1;
    const ref = { nome: wf.nome, ...(wf.origem ? { pasta: wf.origem } : {}) };
    const chat = existente ?? this.deps.createFlowChat(t.projetoId, ref, `Tarefa: ${t.titulo}`);
    const fluxo = { ...ref, passos: passos.map((p, i) => (i + 1 < desde ? antes[i]! : p)) };
    const salva = this.save({ ...t, fluxo, coluna: 'fazendo', chatId: chat.id, naFila: undefined, recado: undefined, aguardaOk: undefined, bloqueio: undefined }, 'iniciada', { agente: passos[desde - 1]!.agente });
    this.run(chat.id, desde > 1 ? { desde } : (existente && t.recado) || this.flowText(salva), this.flowTeam(t)?.id);
    return salva;
  }
  /** O workflow andou na conversa de uma tarefa: os passos dela acompanham. */
  followFlow(f: OfficeFlow, feito?: { passo: number; texto: string }): void {
    const t = this.deps.office.tasks().find((x) => x.chatId === f.chatId);
    if (!t?.fluxo || t.coluna !== 'fazendo') return;
    const antes = t.fluxo.passos;
    const passos = f.passos.map((p, i): FlowStep => {
      const resumo = feito?.passo === i + 1 ? extractWork(feito.texto).texto.trim().slice(0, RESUMO_PASSO) : p.estado === 'feito' ? antes[i]?.resumo : undefined;
      return { ...p, ...(resumo ? { resumo } : {}) };
    });
    // Cada passo é um turno. O primeiro já foi contado ao começar a tarefa, e a resposta a uma pergunta continua o mesmo.
    if (passos[f.atual]?.estado === 'fila' && antes[f.atual]?.estado === 'espera') this.contados.add(f.chatId);
    const comecou = passos[f.atual]?.estado === 'fazendo' && antes[f.atual]?.estado !== 'fazendo' && antes[f.atual]?.estado !== 'espera';
    if (comecou && !this.contados.delete(f.chatId)) this.deps.budget.spend(this.flowTeam(t)?.id);
    const parou = f.estado === 'parou';
    this.save({ ...t, fluxo: { ...t.fluxo, passos }, bloqueio: parou ? 'O workflow parou antes do fim.' : f.estado === 'erro' ? t.bloqueio : undefined });
  }
  /** Conversas de workflow com o primeiro turno já contado no limite por hora. */
  private contados = new Set<string>();
  private flowEnded(t: OfficeTask, m: Message): void {
    const passos = t.fluxo!.passos;
    const erro = m.papel === 'error' ? m.texto : m.interrompido || !passos.every(stepDone) ? 'O workflow parou antes do fim.' : undefined;
    if (!erro) { this.delivered({ ...t, resumo: extractWork(m.texto).texto.slice(0, 4000) }); return; }
    const i = passos.findIndex((p) => !stepDone(p));
    const motivo = `${i >= 0 ? `Passo ${i + 1}: ` : ''}${erro}`.slice(0, 300);
    this.save({ ...t, bloqueio: motivo }, 'travada', { agente: passos[i]?.agente, texto: motivo });
  }

  // ------------------------------------------------------------------------------- tarefa de vários agentes

  private pendingSteps(t: OfficeTask): boolean { return stepsOf(t, this.deps.office.tasks()).some((p) => !p.feita); }
  private stepResults(t: OfficeTask): StepResult[] {
    return stepsOf(t, this.deps.office.tasks()).filter((p) => p.feita).map((p) => ({ quem: this.deps.name(p.etapa.agente), oque: p.etapa.oque, texto: p.tarefa?.resumo ?? 'Sem resumo.' }));
  }
  /** Põe a próxima parte (ou todas, no ritmo `juntos`) na fila. A tarefa espera sem ocupar vaga. */
  private advance(t: OfficeTask): OfficeTask {
    const faltam = stepsOf(t, this.deps.office.tasks()).filter((p) => !p.feita);
    const vez = (t.ritmo === 'juntos' ? faltam : faltam.slice(0, 1)).map((p) => ({ ...p, id: p.tarefa?.id ?? this.deps.office.newId() }));
    this.save({
      ...t, coluna: 'fazendo', naFila: undefined, aguardaOk: undefined, bloqueio: undefined, espera: vez.map((p) => p.id),
      etapas: t.etapas!.map((e) => { const p = vez.find((x) => x.etapa.id === e.id); return p ? { ...e, tarefaId: p.id } : e; }),
    }, t.coluna === 'fazendo' ? undefined : 'iniciada', { agente: t.responsavel });
    for (const { etapa, tarefa, id } of vez) {
      if (!tarefa) {
        const titulo = etapa.oque?.split('\n')[0]!.slice(0, 160) || `Parte de ${this.deps.name(etapa.agente)}`;
        this.add({ projetoId: t.projetoId, titulo, detalhe: etapa.oque, prioridade: t.prioridade, responsavel: etapa.agente, equipe: t.equipe }, { id, pai: t.id, etapa: etapa.id, naFila: true });
      } else if (!this.active(tarefa) && !tarefa.espera?.length && !(tarefa.chatId && this.deps.paused(tarefa.chatId))) this.save({ ...tarefa, coluna: 'fazer', naFila: true, bloqueio: undefined });
    }
    this.pump();
    return this.must(t.id);
  }
  private stepText(t: OfficeTask, projeto: string, equipe?: OfficeTeam): string | undefined {
    const mae = t.etapa && t.pai ? this.deps.office.task(t.pai) : undefined;
    if (!mae) return undefined;
    return stepPrompt(t, {
      mae, projeto, antes: this.stepResults(mae), fecha: this.deps.name(mae.responsavel ?? t.responsavel!), souEu: mae.responsavel === t.responsavel,
      outros: (mae.etapas ?? []).filter((e) => e.id !== t.etapa).map((e) => ({ quem: this.deps.name(e.agente), oque: e.oque, junto: mae.ritmo === 'juntos' })),
      colegas: this.colleagues(t.responsavel!), equipe: equipe?.nome, proposito: equipe?.proposito, podePedir: this.canAsk(t),
    });
  }

  private run(chatId: string, pedido: string | { desde: number }, equipe?: string): void {
    this.deps.budget.spend(equipe);
    if (this.deps.office.tasks().some((t) => t.chatId === chatId && t.fluxo)) this.contados.add(chatId);
    void (typeof pedido === 'string' ? this.deps.submit(chatId, pedido) : this.deps.rerun(chatId, pedido.desde)).catch((err) => {
      const t = this.byChat(chatId);
      if (t) this.save({ ...t, bloqueio: (err as Error).message.slice(0, 300), revisando: undefined }, 'travada');
      this.pump();
    });
  }

  private byChat(chatId: string): OfficeTask | undefined {
    return this.deps.office.tasks().find((t) => t.chatId === chatId || t.chatRevisao === chatId);
  }

  // ------------------------------------------------------------------------------- fim de turno

  /** Um turno acabou numa conversa. Se é de uma tarefa em andamento, segue o fluxo dela. */
  turnEnded(chatId: string): void {
    const t = this.byChat(chatId);
    if (!t || this.deps.isRunning(chatId) || this.deps.paused(chatId)) return;
    const m = this.deps.lastReply(chatId);
    if (!m) return;
    const revisao = t.chatRevisao === chatId && t.revisando;
    if (!revisao && (t.chatId !== chatId || t.coluna !== 'fazendo' || t.espera?.length)) return;
    if (t.fluxo && !revisao) { this.contados.delete(chatId); this.flowEnded(t, m); this.pump(); return; }
    if (m.papel === 'error' || m.interrompido) {
      const motivo = m.interrompido ? 'O turno foi parado.' : m.texto.slice(0, 300);
      this.save({ ...t, revisando: undefined, bloqueio: motivo }, 'travada', { agente: revisao ? t.revisando : t.responsavel, texto: motivo });
      this.pump();
      return;
    }
    const { texto, bloco } = extractWork(m.texto);
    if (revisao) this.reviewed(t, bloco?.veredito, bloco?.motivo ?? bloco?.resumo ?? texto);
    else if (bloco?.situacao === 'travada') {
      const motivo = bloco.motivo ?? bloco.resumo ?? 'O agente disse que travou.';
      this.save({ ...t, bloqueio: motivo.slice(0, 600) }, 'travada', { agente: t.responsavel, texto: motivo });
    } else if (bloco?.pedidos?.length && !bloco.situacao) this.request(t, bloco.pedidos);
    else this.delivered({ ...t, resumo: (bloco?.resumo ?? texto).slice(0, 4000) });
    this.pump();
  }

  private request(t: OfficeTask, pedidos: TaskRequest[]): void {
    const de = t.responsavel!;
    const equipe = this.teamOf(de);
    const colegas = this.colleagues(de);
    const pode = this.canAsk(t);
    const recusados: { titulo: string; quem: string; ok: boolean; texto: string }[] = [];
    const filhos: string[] = [];
    let mae = this.save(t, 'pedido', { agente: de, texto: pedidos.map((p) => `${p.para}: ${p.titulo}`).join('; ') });
    for (const p of pedidos) {
      const alvo = p.para.replace(/^@/, '').trim().toLowerCase();
      const c = colegas.find((x) => x.nome.toLowerCase() === alvo) ?? colegas.find((x) => x.titulo?.toLowerCase() === alvo);
      if (!pode || !c) {
        recusados.push({ titulo: p.titulo, quem: p.para, ok: false, texto: pode ? 'Este colega não existe ou não aceita pedidos da sua equipe.' : 'Limite de pedidos desta tarefa atingido. Termine com o que tem ou diga que travou.' });
        continue;
      }
      const filha = this.add(
        { projetoId: t.projetoId, titulo: p.titulo, detalhe: p.detalhe, prioridade: t.prioridade, responsavel: c.chave },
        { pai: t.id, pedidoPor: de, ...(equipe?.autonomia === 'auto' ? { naFila: true } : { aguardaOk: true }) },
      );
      filhos.push(filha.id);
      this.deps.log({ tipo: 'pedido', agente: de, para: c.chave, titulo: p.titulo });
    }
    mae = this.must(mae.id);
    if (filhos.length) { this.save({ ...mae, espera: filhos }); return; }
    this.run(mae.chatId!, resultsPrompt(recusados, this.canAsk(mae)), equipe?.id);
  }

  private delivered(t: OfficeTask): void {
    const equipe = this.teamOf(t.responsavel) ?? this.deps.office.teams().find((x) => x.id === t.equipe);
    const autor = taskAuthor(t), fizeram = taskWorkers(t);
    const revisor = t.revisor ?? (equipe?.revisao === 'colega' && !t.pai ? [equipe.lider, ...equipe.membros].find((k) => !!k && !fizeram.includes(k) && !!findByKey(this.deps.config(), k)) : undefined);
    const salva = this.save({ ...t, bloqueio: undefined }, 'entregue', { agente: autor, texto: t.resumo });
    if (revisor && revisor !== autor && findByKey(this.deps.config(), revisor)) {
      const agente = findByKey(this.deps.config(), revisor)!;
      const existente = salva.chatRevisao ? this.deps.chat(salva.chatRevisao) : undefined;
      const mesmo = existente && 'nome' in existente.alvo && existente.alvo.nome === agente.nome ? existente : undefined;
      const chat = mesmo ?? this.deps.createChat(salva.projetoId, agente, `Revisão: ${salva.titulo}`);
      this.save({ ...salva, coluna: 'revisao', revisando: revisor, chatRevisao: chat.id });
      this.deps.log({ tipo: 'entrega', agente: autor, para: revisor, titulo: t.titulo });
      this.run(chat.id, reviewPrompt(salva, { projeto: this.deps.project(salva.projetoId)?.nome ?? '', autor: t.fluxo ? `O workflow ${t.fluxo.nome}` : this.deps.name(t.responsavel!) }), equipe?.id);
      return;
    }
    if (equipe?.revisao === 'voce' && !t.pai) { this.save({ ...salva, coluna: 'revisao' }); return; }
    this.finish(salva);
  }

  private reviewed(t: OfficeTask, veredito: 'aprovado' | 'devolvido' | undefined, nota: string): void {
    const quem = t.revisando!;
    this.deps.log({ tipo: 'revisao', agente: quem, para: taskAuthor(t), titulo: t.titulo });
    if (veredito === 'aprovado') { this.finish(this.save({ ...t, revisando: undefined }, 'aprovada', { agente: quem, texto: nota })); return; }
    // Sem veredito claro, ou voltas demais: decide a pessoa.
    if (veredito !== 'devolvido' || t.voltas >= MAX_VOLTAS) {
      this.save({ ...t, revisando: undefined }, veredito === 'devolvido' ? 'devolvida' : undefined, { agente: quem, texto: nota });
      return;
    }
    this.giveBack(t, nota, quem);
  }

  private giveBack(t: OfficeTask, nota: string, quem?: AgentKey): OfficeTask {
    const salva = this.save({ ...t, coluna: 'fazendo', revisando: undefined, bloqueio: undefined, voltas: t.voltas + 1 }, 'devolvida', { agente: quem, texto: nota });
    if (!salva.chatId) return this.save({ ...salva, coluna: 'fazer' });
    const de = quem ? this.deps.name(quem) : 'quem pediu';
    if (salva.fluxo) {
      // Num workflow a volta é o pedido de novo, com o que faltou: cada passo recebe os dois.
      const s = this.save({ ...salva, fluxo: { ...salva.fluxo, passos: zerados(salva.fluxo.passos) } });
      return this.goOn(s, this.flowText(s, { nota, quem: de }), this.flowTeam(s)?.id);
    }
    return this.goOn(salva, returnedPrompt(nota, de), this.teamOf(t.responsavel)?.id);
  }
  /** Continua a conversa da tarefa. Com o projeto em outra tarefa, ela volta para a fila e o texto vai quando a vez chegar. */
  private goOn(t: OfficeTask, texto: string, equipe?: string): OfficeTask {
    if (this.holder(t)) return this.save({ ...t, naFila: true, recado: texto });
    this.run(t.chatId!, texto, equipe);
    return t;
  }

  /** Aprovar ou devolver uma entrega; liberar ou recusar um pedido entre agentes. */
  answer(id: string, ok: boolean, nota = ''): OfficeTask {
    const t = this.must(id);
    if (t.aguardaOk) {
      if (ok) {
        const s = this.save({ ...t, aguardaOk: undefined, naFila: true });
        this.pump();
        return this.deps.office.task(s.id) ?? s;
      }
      const texto = nota.trim() || 'A pessoa não liberou este pedido.';
      const s = this.save({ ...t, aguardaOk: undefined, coluna: 'feito', resumo: texto, pontuada: true }, 'recusada', { texto });
      this.childDone(s);
      this.pump();
      return s;
    }
    if (t.coluna !== 'revisao') throw new Error('Esta tarefa não está em revisão.');
    this.halt(t);
    if (ok) return this.finish(this.save({ ...t, revisando: undefined }, 'aprovada', { texto: nota }));
    if (this.deps.settings().pausado) throw new Error('O escritório está em pausa. Tire a pausa para devolver a tarefa.');
    return this.giveBack({ ...t, voltas: 0 }, nota);
  }

  private finish(t: OfficeTask): OfficeTask {
    const quem = taskAuthor(t);
    const pontos = TASK_XP[t.prioridade];
    const conta = !t.pontuada && !!quem;
    const s = this.save({ ...t, coluna: 'feito', bloqueio: undefined, naFila: undefined, aguardaOk: undefined, revisando: undefined, espera: undefined, pontuada: true }, 'concluida', { agente: quem });
    if (conta) {
      for (const k of taskWorkers(t)) this.deps.office.score(k, { xp: pontos, tarefas: 1 });
      this.deps.log({ tipo: 'tarefa', agente: quem, titulo: t.titulo, n: pontos });
    }
    const mae = t.etapa && t.pai ? this.deps.office.task(t.pai) : undefined;
    if (mae) {
      // A pasta vai para a mesa de quem continua: a próxima parte ou quem fecha.
      const para = (mae.ritmo === 'juntos' ? undefined : stepsOf(mae, this.deps.office.tasks()).find((p) => !p.feita)?.etapa.agente) ?? mae.responsavel;
      if (para && para !== quem) this.deps.log({ tipo: 'entrega', agente: quem, para, titulo: mae.titulo, n: 0 });
    }
    if (t.pai) { if (t.pedidoPor) this.deps.log({ tipo: 'entrega', agente: quem, para: t.pedidoPor, titulo: t.titulo }); this.childDone(s); }
    this.projectDone(t.projetoId);
    this.pump();
    return s;
  }

  /** Um pedido terminou (ou foi recusado): com todos prontos, quem pediu continua. */
  private childDone(f: OfficeTask): void {
    const mae = f.pai ? this.deps.office.task(f.pai) : undefined;
    if (!mae?.espera?.includes(f.id) || mae.coluna !== 'fazendo') return;
    const irmas = mae.espera.map((id) => (id === f.id ? f : this.deps.office.task(id))).filter((x): x is OfficeTask => !!x);
    if (irmas.some((x) => x.coluna !== 'feito')) return;
    const s = this.save({ ...mae, espera: undefined });
    if (f.etapa) {
      if (this.pendingSteps(s)) { this.advance(s); return; }
      // Partes prontas: quem fecha entra na fila como qualquer turno do quadro (pausa e limites valem).
      this.save({ ...s, naFila: true });
      this.pump();
      return;
    }
    if (!s.chatId) return;
    this.goOn(s, resultsPrompt(irmas.map((x) => ({
      titulo: x.titulo, quem: x.responsavel ? this.deps.name(x.responsavel) : 'colega', ok: x.historico.at(-1)?.tipo !== 'recusada', texto: x.resumo ?? 'Sem resumo.',
    })), this.canAsk(s)), this.teamOf(s.responsavel)?.id);
  }

  /** Quadro do projeto todo em Feito (duas tarefas ou mais desde a última vez): festa e pontos para quem participou. */
  private projectDone(projetoId: string): void {
    const ts = this.deps.office.tasks().filter((t) => t.projetoId === projetoId && !t.etapa);
    if (ts.some((t) => t.coluna !== 'feito')) return;
    const vistos = this.deps.getSetting<Record<string, string[]>>('escritorio:projetosFeitos') ?? {};
    const antes = new Set(vistos[projetoId] ?? []);
    const novas = ts.filter((t) => !antes.has(t.id) && t.historico.some((h) => h.tipo === 'concluida'));
    if (novas.length < 2) return;
    this.deps.setSetting('escritorio:projetosFeitos', { ...vistos, [projetoId]: ts.map((t) => t.id) });
    const nome = this.deps.project(projetoId)?.nome;
    for (const k of new Set(novas.flatMap(taskWorkers))) {
      this.deps.office.score(k, { xp: PROJECT_XP, projetos: 1 });
      this.deps.log({ tipo: 'projeto', agente: k, titulo: nome, n: PROJECT_XP });
    }
  }

  // ------------------------------------------------------------------------------- fila e modo automático

  auto(): string[] { return this.deps.getSetting<string[]>('escritorio:automatico') ?? []; }
  setAuto(projetoId: string, ligado: boolean): string[] {
    const s = new Set(this.auto());
    if (ligado) s.add(projetoId); else s.delete(projetoId);
    this.deps.setSetting('escritorio:automatico', [...s]);
    this.deps.changed();
    this.pump();
    return [...s];
  }

  private pumping = false;
  private denovo = false;
  /** Começa o que está na fila, e nos projetos em modo automático o que está em A fazer, dentro dos limites. */
  pump(): void {
    if (this.pumping) { this.denovo = true; return; }
    if (this.deps.settings().pausado) return;
    this.pumping = true;
    try {
      // Começar uma tarefa de vários agentes põe as partes dela na fila: olha de novo.
      do { this.denovo = false; this.drain(); } while (this.denovo);
    } finally {
      this.pumping = false;
    }
  }
  /** O que está na fila, na ordem em que sai. */
  private queued(): OfficeTask[] {
    const auto = new Set(this.auto());
    const peso = { alta: 0, media: 1, baixa: 2 } as const;
    return this.deps.office.tasks()
      .filter((t) => (t.coluna === 'fazer' || (t.coluna === 'fazendo' && t.naFila)) && !t.aguardaOk && !t.bloqueio && (t.naFila || (!t.etapa && auto.has(t.projetoId) && (t.responsavel || t.equipe || t.fluxo) && !t.historico.some((h) => h.tipo === 'recusada'))))
      .sort((a, b) => Number(!!b.naFila) - Number(!!a.naFila) || peso[a.prioridade] - peso[b.prioridade] || a.ordem - b.ordem);
  }
  private drain(): void {
    for (const t of this.queued()) {
      if (t.fluxo) {
        if (this.wait(t) || !this.canSpend(this.flowTeam(t))) continue;
        try { this.begin(t); } catch (err) { this.save({ ...t, naFila: undefined, bloqueio: (err as Error).message.slice(0, 300) }, 'travada'); }
        continue;
      }
      const emPartes = this.pendingSteps(t);
      const responsavel = t.responsavel ?? this.pick(t);
      if (!responsavel || !findByKey(this.deps.config(), responsavel)) {
        if (t.naFila) this.save({ ...t, naFila: undefined, bloqueio: responsavel ? `${keyName(responsavel)} não está mais nas pastas de agentes.` : 'Sem ninguém para fazer.' }, 'travada');
        continue;
      }
      if (this.wait({ ...t, responsavel }) || (!emPartes && !this.canSpend(this.teamOf(responsavel)))) continue;
      try { this.begin({ ...t, responsavel }); } catch (err) { this.save({ ...t, naFila: undefined, bloqueio: (err as Error).message.slice(0, 300) }, 'travada'); }
    }
  }
}
