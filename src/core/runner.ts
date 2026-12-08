// Execução das conversas: agente direto, modo direto (só o motor) e workflow sequencial.
//
// Regras (CLAUDE.md, "Regras de execução"):
// - Workflow: modelo = override do passo, senão o do agente. Sequencial: cada passo recebe o
//   a própria instrução + o que ele recebe (padrão: pedido original e saída do passo anterior). Um
//   passo pode pedir respostas estruturadas e rodar só se as regras sobre elas derem verdadeiro;
//   passo com condição falsa é pulado. Sem desvios nem laços.
// - Agente direto no chat: modelo selecionado no chat; o agente entra com instruções e skills.
// - Esforço segue a mesma prioridade (passo/chat, senão o do agente).
// - Os agentes rodam na pasta do projeto do chat.

import { existsSync } from 'node:fs';
import { workflowProblems, type Agent, type Config, type Skill } from './config.ts';
import { answersInstruction, describeCondition, evalCondition, extractAnswers, formatValue, RECEBE_PADRAO, type AnswerField, type Recebe, type Vars } from './workflow.ts';
import type { Chat, Message, Store, ToolUse } from './db.ts';
import type { FileChange, Snapshot } from './changes.ts';
import { minPermission, type EngineEvent, type EngineName, type PermissionLevel, type RunOptions } from '../engine/types.ts';

export type RunTurn = (opts: RunOptions) => AsyncIterable<EngineEvent>;

export type RunEvent =
  | { tipo: 'inicio'; chatId: string; autor: string; modelo?: string; esforco?: string; permissao?: PermissionLevel; passo?: number; totalPassos?: number; workflow?: string }
  | { tipo: 'texto'; chatId: string; texto: string }
  | { tipo: 'ferramenta'; chatId: string; ferramenta: ToolUse }
  | { tipo: 'mensagem'; chatId: string; mensagem: Message }
  | { tipo: 'fim'; chatId: string };

export interface RunnerDeps {
  store: Store;
  config: () => Config;
  runTurn: RunTurn;
  /**
   * Conta do turno: a pasta ('' / undefined = login padrão do CLI), ou a escolha com um aviso
   * (troca automática perto do limite). `preferir` é a pasta da sessão em andamento.
   */
  accountDir: (motor: EngineName, preferir?: string) => Promise<string | undefined | { dir?: string; aviso?: string }>;
  emit: (ev: RunEvent) => void;
  /** Teto de permissão desta máquina (ajuste local). Sem isso: editar. */
  permissionCeiling?: () => PermissionLevel;
  /** Resumo do que o agente mexeu (Git da pasta do projeto). Sem isso, as mensagens não trazem arquivos. */
  changes?: {
    snapshot: (cwd: string) => Promise<Snapshot | undefined>;
    since: (cwd: string, antes: Snapshot) => Promise<FileChange[]>;
  };
}

/** Instruções do agente com o conteúdo das skills que ele usa. */
export function buildInstructions(agent: Pick<Agent, 'nome' | 'instrucoes' | 'skills'>, skills: Skill[]): string {
  const parts = [agent.instrucoes.trim()];
  const used = agent.skills.map((n) => skills.find((s) => s.nome === n)).filter((s): s is Skill => !!s);
  if (used.length) {
    parts.push('# Skills', 'Você tem as skills abaixo. Use cada uma quando o pedido combinar com ela.');
    for (const s of used) {
      parts.push([
        `## Skill: ${s.nome}`,
        s.descricao ? `Quando usar: ${s.descricao}` : '',
        `Arquivos de apoio desta skill ficam em: ${s.pasta}`,
        '',
        s.conteudo,
      ].filter((l, i) => l !== '' || i === 3).join('\n'));
    }
  }
  return parts.filter(Boolean).join('\n\n');
}

/**
 * Prompt de um passo de workflow: a instrução do passo e, em seções com título, o que ele recebe
 * (pedido, saída anterior, respostas anteriores); no fim, o pedido de respostas.
 */
export function stepTask(
  passo: { instrucao?: string; recebe?: Recebe[]; respostas?: AnswerField[] },
  original: string,
  anterior: { agente: string; saida: string } | undefined,
  vars: Vars,
): string {
  const recebe = passo.recebe ?? RECEBE_PADRAO;
  const instrucao = passo.instrucao?.trim();
  const respostas = recebe.includes('respostas')
    ? Object.entries(vars).filter(([k, v]) => !['pedido', 'anterior'].includes(k) && v !== undefined)
    : [];
  const secoes: string[] = [];
  const pedido = recebe.includes('pedido');
  const comAnterior = recebe.includes('anterior') && !!anterior;
  // Só o pedido, sem mais nada: vai puro, como numa conversa direta.
  if (pedido && !instrucao && !comAnterior && !respostas.length) {
    secoes.push(original);
  } else {
    if (instrucao) secoes.push(instrucao);
    if (pedido) secoes.push(['## Pedido original', original].join('\n'));
    if (comAnterior) secoes.push([`## Saída do passo anterior (agente ${anterior!.agente})`, anterior!.saida].join('\n'));
    if (respostas.length) secoes.push(['## Respostas dos passos anteriores', ...respostas.map(([k, v]) => `- ${k}: ${formatValue(v)}`)].join('\n'));
  }
  if (passo.respostas?.length) secoes.push(answersInstruction(passo.respostas));
  return secoes.join('\n\n');
}

export function toolDetail(input: unknown): string | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const i = input as Record<string, unknown>;
  for (const k of ['command', 'file_path', 'path', 'pattern', 'url', 'query', 'description', 'prompt']) {
    const v = i[k];
    if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 300);
  }
  if (Array.isArray(i.changes)) {
    return i.changes.map((c) => (c && typeof c === 'object' ? String((c as Record<string, unknown>).path ?? '') : '')).filter(Boolean).join(', ').slice(0, 300) || undefined;
  }
  return undefined;
}

const SESSAO_PERDIDA = /no conversation found|session.*not found|could not find session|thread.*not found|no rollout found/i;

export class Runner {
  private running = new Map<string, AbortController>();
  private readonly deps: RunnerDeps;

  constructor(deps: RunnerDeps) {
    this.deps = deps;
  }

  isRunning(chatId: string): boolean {
    return this.running.has(chatId);
  }

  runningChats(): string[] {
    return [...this.running.keys()];
  }

  cancel(chatId: string): void {
    this.running.get(chatId)?.abort();
  }

  cancelAll(): void {
    for (const c of this.running.values()) c.abort();
  }

  /** Grava a mensagem do usuário e roda a resposta. Resolve quando tudo termina. */
  async send(chatId: string, texto: string): Promise<void> {
    const { store, emit } = this.deps;
    if (this.running.has(chatId)) throw new Error('Esta conversa já está rodando.');
    const chat = store.getChat(chatId);
    if (!chat) throw new Error('Chat não encontrado.');
    const project = store.getProject(chat.projetoId);
    if (!project) throw new Error('Projeto não encontrado.');
    if (!existsSync(project.pasta)) throw new Error(`A pasta do projeto não existe: ${project.pasta}`);
    if (!texto.trim()) return;

    const ctrl = new AbortController();
    this.running.set(chatId, ctrl);
    try {
      emit({ tipo: 'mensagem', chatId, mensagem: store.addMessage({ chatId, papel: 'user', texto }) });
      if (chat.titulo === 'Nova conversa') store.updateChat(chatId, { titulo: titleFrom(texto) });

      const alvo = chat.alvo;
      if (alvo.tipo === 'workflow') await this.runWorkflow(chat, project.pasta, alvo.nome, texto, ctrl.signal);
      else await this.runChatTurn(chat, project.pasta, texto, ctrl.signal);
    } finally {
      this.running.delete(chatId);
      emit({ tipo: 'fim', chatId });
    }
  }

  /**
   * Refaz o último pedido de um workflow a partir do passo `desde` (1-based). Os passos antes dele
   * valem como estão: as respostas e a saída do último passo feito entram nas variáveis.
   */
  async rerun(chatId: string, desde: number): Promise<void> {
    const { store, emit } = this.deps;
    if (this.running.has(chatId)) throw new Error('Esta conversa já está rodando.');
    const chat = store.getChat(chatId);
    if (!chat) throw new Error('Chat não encontrado.');
    if (chat.alvo.tipo !== 'workflow') throw new Error('Só dá para refazer passos de um workflow.');
    const project = store.getProject(chat.projetoId);
    if (!project) throw new Error('Projeto não encontrado.');
    if (!existsSync(project.pasta)) throw new Error(`A pasta do projeto não existe: ${project.pasta}`);
    const msgs = store.listMessages(chatId);
    const ultimo = msgs.findLastIndex((m) => m.papel === 'user');
    if (ultimo < 0) throw new Error('Nenhum pedido para refazer.');
    const original = msgs[ultimo]!.texto;
    const nome = chat.alvo.nome;

    // Estado dos passos anteriores no último pedido (refazer de novo zera o que vem depois).
    const porPasso = new Map<number, Message>();
    for (const m of msgs.slice(ultimo + 1)) {
      if (m.workflow !== nome || !m.passo) continue;
      if (m.evento === 'refazer') {
        for (const k of [...porPasso.keys()]) if (k >= m.passo) porPasso.delete(k);
      } else if (m.papel === 'assistant') {
        porPasso.set(m.passo, m);
      }
    }
    const vars: Vars = { pedido: original };
    let anterior: { agente: string; saida: string } | undefined;
    for (const [n, m] of [...porPasso.entries()].sort((a, b) => a[0] - b[0])) {
      if (n >= desde) break;
      Object.assign(vars, m.respostas);
      vars.anterior = m.texto;
      anterior = { agente: m.autor ?? '', saida: m.texto };
    }

    const ctrl = new AbortController();
    this.running.set(chatId, ctrl);
    try {
      const total = this.deps.config().workflows.find((w) => w.nome === nome)?.passos.length;
      emit({ tipo: 'mensagem', chatId, mensagem: store.addMessage({
        chatId, papel: 'info', evento: 'refazer', texto: `Refazendo a partir do passo ${desde}.`, passo: desde, totalPassos: total, workflow: nome,
      }) });
      await this.runWorkflow(chat, project.pasta, nome, original, ctrl.signal, { desde, vars, anterior });
    } finally {
      this.running.delete(chatId);
      emit({ tipo: 'fim', chatId });
    }
  }

  private async runChatTurn(chat: Chat, cwd: string, texto: string, signal: AbortSignal): Promise<void> {
    const alvo = chat.alvo;
    if (alvo.tipo === 'agente') {
      const cfg = this.deps.config();
      const agent = cfg.agents.find((a) => a.nome === alvo.nome);
      if (!agent) return this.fail(chat.id, `O agente "${alvo.nome}" não existe mais no repositório de configuração.`);
      await this.turn({
        chatId: chat.id, cwd, prompt: texto, signal,
        motor: agent.motor,
        modelo: chat.modelo || agent.modelo,
        esforco: chat.esforco || agent.esforco,
        instructions: buildInstructions(agent, cfg.skills),
        autor: agent.nome,
        permissao: this.permission(agent),
        chave: `agente:${agent.nome}`,
      });
    } else if (alvo.tipo === 'direto') {
      await this.turn({
        chatId: chat.id, cwd, prompt: texto, signal,
        motor: alvo.motor, modelo: chat.modelo, esforco: chat.esforco, autor: alvo.motor, permissao: this.permission(), chave: `direto:${alvo.motor}`,
      });
    }
  }

  private async runWorkflow(
    chat: Chat, cwd: string, nome: string, original: string, signal: AbortSignal,
    retomar?: { desde: number; vars: Vars; anterior?: { agente: string; saida: string } },
  ): Promise<void> {
    const cfg = this.deps.config();
    const wf = cfg.workflows.find((w) => w.nome === nome);
    if (!wf) return this.fail(chat.id, `O workflow "${nome}" não existe mais no repositório de configuração.`);
    if (!wf.passos.length) return this.fail(chat.id, `O workflow "${nome}" não tem passos.`);
    const faltando = wf.passos.map((p) => p.agente).filter((n) => !cfg.agents.some((a) => a.nome === n));
    if (faltando.length) return this.fail(chat.id, `O workflow "${nome}" usa agentes que não existem: ${[...new Set(faltando)].join(', ')}.`);
    // Valida antes de rodar: um erro no meio do caminho gastaria os passos anteriores à toa.
    const problemas = workflowProblems(wf, cfg.agents);
    if (problemas.length) return this.fail(chat.id, [`O workflow "${nome}" tem problemas; corrija antes de rodar:`, ...problemas.map((p) => `- ${p}`)].join('\n'));

    if (retomar && (retomar.desde < 1 || retomar.desde > wf.passos.length)) return this.fail(chat.id, `O workflow "${nome}" não tem o passo ${retomar.desde}.`);

    let anterior = retomar?.anterior;
    // Variáveis do workflow: o pedido, a saída anterior e as respostas de cada passo (a mais nova vale).
    const vars: Vars = retomar ? { ...retomar.vars } : { pedido: original };
    for (const [i, passo] of wf.passos.entries()) {
      if (retomar && i + 1 < retomar.desde) continue;
      if (signal.aborted) return;
      const agent = cfg.agents.find((a) => a.nome === passo.agente)!;
      if (passo.se) {
        const c = evalCondition(passo.se, vars);
        if (!c.ok) {
          const falta = c.faltando.length ? ` (sem resposta para ${c.faltando.join(', ')})` : '';
          this.deps.emit({ tipo: 'mensagem', chatId: chat.id, mensagem: this.deps.store.addMessage({
            chatId: chat.id, papel: 'info', autor: agent.nome, evento: 'pulado',
            texto: `Passo ${i + 1} pulado: a condição (${describeCondition(passo.se)}) deu falso${falta}.`,
            passo: i + 1, totalPassos: wf.passos.length, workflow: wf.nome,
          }) });
          continue;
        }
      }
      const saida = await this.turn({
        chatId: chat.id, cwd, signal,
        prompt: stepTask(passo, original, anterior, vars),
        respostas: passo.respostas,
        motor: agent.motor,
        modelo: passo.modelo || agent.modelo,
        esforco: passo.esforco || agent.esforco,
        instructions: buildInstructions(agent, cfg.skills),
        autor: agent.nome,
        permissao: this.permission(agent),
        passo: i + 1,
        totalPassos: wf.passos.length,
        workflow: wf.nome,
      });
      if (saida === undefined) return; // erro ou cancelado: o workflow para aqui
      anterior = { agente: agent.nome, saida: saida.texto };
      vars.anterior = saida.texto;
      Object.assign(vars, saida.respostas);
    }
  }

  /** Um turno do motor. Devolve o texto final, ou undefined se deu erro ou foi cancelado. */
  private async turn(t: {
    chatId: string; cwd: string; prompt: string; signal: AbortSignal;
    motor: EngineName; modelo?: string; esforco?: string; instructions?: string; autor: string; permissao: PermissionLevel;
    /** Chave da sessão a manter (conversa); sem chave, o turno começa do zero (passo de workflow). */
    chave?: string;
    passo?: number; totalPassos?: number; workflow?: string;
    /** Campos que o agente devolve num bloco JSON no fim (passo de workflow). */
    respostas?: AnswerField[];
  }): Promise<{ texto: string; respostas: Vars } | undefined> {
    const { store, emit } = this.deps;
    const meta = { passo: t.passo, totalPassos: t.totalPassos, workflow: t.workflow, modelo: t.modelo, esforco: t.esforco, permissao: t.permissao };
    let saved = t.chave ? store.getSession(t.chatId, t.chave) : undefined;
    let conta: string;
    let aviso: string | undefined;
    try {
      const r = await this.deps.accountDir(t.motor, saved?.motor === t.motor ? saved.conta : undefined);
      if (r && typeof r === 'object') {
        conta = r.dir ?? '';
        aviso = r.aviso;
      } else conta = r ?? '';
    } catch (err) {
      emit({ tipo: 'mensagem', chatId: t.chatId, mensagem: store.addMessage({ chatId: t.chatId, papel: 'error', autor: t.autor, texto: `Conta do ${t.motor}: ${(err as Error).message}`, ...meta }) });
      return undefined;
    }

    // Sessão de outra conta ou motor não continua (o histórico fica na pasta da conta).
    const trocou = !!saved && saved.motor === t.motor && saved.conta !== conta;
    if (saved && (saved.conta !== conta || saved.motor !== t.motor)) saved = undefined;
    if (aviso) {
      const texto = trocou ? `${aviso} O CLI começa uma sessão nova nesta conta.` : aviso;
      emit({ tipo: 'mensagem', chatId: t.chatId, mensagem: store.addMessage({ chatId: t.chatId, papel: 'info', autor: t.autor, evento: 'conta', texto, ...meta }) });
    }

    // Estado dos arquivos antes do turno, para dizer no fim o que o agente mexeu.
    const antes = await this.deps.changes?.snapshot(t.cwd).catch(() => undefined);
    const arquivosDoTurno = async (): Promise<{ arquivos?: FileChange[] }> => {
      if (!antes || !this.deps.changes) return {};
      const arquivos = await this.deps.changes.since(t.cwd, antes).catch(() => []);
      return arquivos.length ? { arquivos } : {};
    };

    for (let tentativa = 0; tentativa < 2; tentativa++) {
      emit({ tipo: 'inicio', chatId: t.chatId, autor: t.autor, ...meta });
      const ferramentas: ToolUse[] = [];
      let texto = '';
      let erro: string | undefined;
      let sessionId: string | undefined;
      try {
        for await (const ev of this.deps.runTurn({
          engine: t.motor, prompt: t.prompt, cwd: t.cwd, model: t.modelo || undefined, effort: t.esforco || undefined, permission: t.permissao,
          instructions: t.instructions, sessionId: saved?.sessionId, accountDir: conta || undefined, signal: t.signal,
        })) {
          if (ev.type === 'session') sessionId = ev.sessionId;
          else if (ev.type === 'text') {
            texto += ev.text;
            emit({ tipo: 'texto', chatId: t.chatId, texto: ev.text });
          } else if (ev.type === 'tool') {
            const f = { name: ev.name, detail: toolDetail(ev.input) };
            ferramentas.push(f);
            emit({ tipo: 'ferramenta', chatId: t.chatId, ferramenta: f });
          } else if (ev.type === 'done') {
            texto = ev.text || texto;
            sessionId = ev.sessionId ?? sessionId;
          } else if (ev.type === 'error') erro = ev.message;
        }
      } catch (err) {
        erro = (err as Error).message;
      }

      if (t.signal.aborted) {
        const parcial = texto.trim() ? `${texto}\n\n_(interrompido)_` : '_(interrompido)_';
        emit({ tipo: 'mensagem', chatId: t.chatId, mensagem: store.addMessage({ chatId: t.chatId, papel: 'assistant', autor: t.autor, texto: parcial, ferramentas, ...meta, ...(await arquivosDoTurno()) }) });
        if (t.chave && sessionId) store.setSession(t.chatId, t.chave, { sessionId, motor: t.motor, conta });
        return undefined;
      }
      if (erro !== undefined) {
        // Sessão sumiu do disco (CLI limpou, outra máquina): começa uma nova uma vez.
        if (saved && tentativa === 0 && SESSAO_PERDIDA.test(erro) && t.chave) {
          store.clearSession(t.chatId, t.chave);
          saved = undefined;
          continue;
        }
        emit({ tipo: 'mensagem', chatId: t.chatId, mensagem: store.addMessage({ chatId: t.chatId, papel: 'error', autor: t.autor, texto: erro, ferramentas, ...meta, ...(await arquivosDoTurno()) }) });
        return undefined;
      }
      if (t.chave && sessionId) store.setSession(t.chatId, t.chave, { sessionId, motor: t.motor, conta });
      const r = extractAnswers(texto, t.respostas ?? []);
      const respostas = Object.keys(r.respostas).length ? r.respostas as Record<string, string | number | boolean> : undefined;
      emit({ tipo: 'mensagem', chatId: t.chatId, mensagem: store.addMessage({ chatId: t.chatId, papel: 'assistant', autor: t.autor, texto: r.texto, ferramentas, respostas, ...meta, ...(await arquivosDoTurno()) }) });
      return r;
    }
    return undefined;
  }

  /** Nível do turno: o que o agente pede, limitado pelo teto da máquina. Sem pedido, o próprio teto. */
  private permission(agent?: Pick<Agent, 'permissao'>): PermissionLevel {
    const teto = this.deps.permissionCeiling?.() ?? 'editar';
    return agent?.permissao ? minPermission(agent.permissao, teto) : teto;
  }

  private fail(chatId: string, texto: string): void {
    this.deps.emit({ tipo: 'mensagem', chatId, mensagem: this.deps.store.addMessage({ chatId, papel: 'error', texto }) });
  }
}

export function titleFrom(texto: string): string {
  const line = texto.trim().split('\n')[0]!.trim();
  return line.length > 60 ? `${line.slice(0, 57)}…` : line || 'Nova conversa';
}
