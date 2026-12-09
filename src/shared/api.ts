// Contrato entre a interface (renderer) e o processo principal.
// Só tipos: o renderer nunca importa código do Node.

import type { AgentInput, Config, SkillInput, WorkflowStep } from '../core/config.ts';
import type { Chat, ChatTarget, Message, MessageHit, Pause, Project } from '../core/db.ts';
import type { LoadResult, RepoStatus } from '../core/git.ts';
import type { LiveState, PendingApproval, QueuedMessage, RunEvent } from '../core/runner.ts';
import type { EngineName, PermissionLevel } from '../engine/types.ts';
import type { ModelInfo } from '../engine/models.ts';
import type { UsageInfo } from '../engine/usage.ts';

export type { Agent, AgentInput, Config, Skill, SkillInput, Workflow, WorkflowStep, ConfigChanges } from '../core/config.ts';
export type { AnswerField, AnswerValue, Condition, FieldType, Operator, Recebe, Rule } from '../core/workflow.ts';
export type { Chat, ChatTarget, Message, MessageHit, Project, TaskItem, ToolUse } from '../core/db.ts';
export type { FileChange } from '../core/changes.ts';
export type { LoadResult, RepoStatus } from '../core/git.ts';
export type { LiveState, PendingApproval, QueuedMessage, RunEvent } from '../core/runner.ts';
export type { Proposal } from '../core/planner.ts';
export type { EngineName, PermissionLevel, SubagentActivity } from '../engine/types.ts';
export type { ModelInfo } from '../engine/models.ts';
export type { UsageInfo, UsageWindow } from '../engine/usage.ts';

export type { Staged } from '../core/stage.ts';
import type { Staged } from '../core/stage.ts';

export interface ConfigRepo {
  url?: string;
  pasta: string;
}

export interface PauseInfo {
  mensagemId: string;
  workflow?: Pick<NonNullable<Pause['workflow']>, 'definicao' | 'passo'>;
}

export interface AccountInfo {
  motor: EngineName;
  nome: string;
  pasta: string;
  padrao: boolean;
  /** Login padrão da máquina (sem conta cadastrada no Cardume). */
  maquina?: boolean;
}

export interface LoginProgressEvent {
  motor: EngineName;
  nome: string;
  url?: string;
  code?: string;
  needsCode?: boolean;
  output: string;
}

export interface CliVersionInfo {
  instalado: boolean;
  versao?: string;
  ultima?: string;
  desatualizado?: boolean;
}

export interface AccountStatusInfo {
  loggedIn: boolean;
  detail: string;
  email?: string;
  plano?: string;
}

/** Troca automática de conta perto do limite da janela de 5 horas. */
export interface AutoSwitchConfig {
  ativo: boolean;
  /** Porcentagem da janela de 5 horas a partir da qual troca (50 a 99). */
  limite: number;
}

export interface EnginesInfo {
  claude: boolean;
  codex: boolean;
}

export interface CardumeApi {
  // Repositório de configuração
  repo(): Promise<ConfigRepo | null>;
  defaultRepoDir(url: string): Promise<string>;
  cloneRepo(url: string, pasta: string): Promise<ConfigRepo>;
  /** Cria um repositório novo com a estrutura do Cardume; `url` opcional liga o remoto. */
  createRepo(pasta: string, url?: string): Promise<ConfigRepo>;
  useRepo(pasta: string): Promise<ConfigRepo>;
  forgetRepo(): Promise<void>;
  config(): Promise<Config>;
  repoStatus(fetch: boolean): Promise<RepoStatus>;
  loadUpdates(): Promise<LoadResult>;
  pushChanges(mensagem: string): Promise<void>;
  saveAgent(a: AgentInput, antigo?: string): Promise<string>;
  saveWorkflow(w: { nome: string; descricao?: string; passos: WorkflowStep[] }, antigo?: string): Promise<string>;
  deleteConfigFile(arquivo: string): Promise<void>;
  /** Grava a skill; devolve o caminho do SKILL.md. `antigo` é o SKILL.md atual, para editar ou renomear. */
  saveSkill(k: SkillInput, antigo?: string): Promise<string>;
  /** Apaga a pasta da skill inteira. */
  deleteSkill(arquivo: string): Promise<void>;

  // Projetos e chats
  projects(): Promise<Project[]>;
  projectBranch(projetoId: string): Promise<string | undefined>;
  addProject(pasta: string, nome?: string): Promise<Project>;
  renameProject(id: string, nome: string): Promise<void>;
  deleteProject(id: string): Promise<void>;
  chats(projetoId: string): Promise<Chat[]>;
  agentChats(): Promise<Chat[]>;
  createChat(projetoId: string, alvo: ChatTarget, modelo?: string): Promise<Chat>;
  createAgentChat(nome: string, modelo?: string, esforco?: string): Promise<Chat>;
  updateChat(id: string, patch: Partial<Pick<Chat, 'titulo' | 'alvo' | 'modelo' | 'motor' | 'esforco' | 'conta' | 'fixado'>>, descartarPausa?: string): Promise<Chat>;
  deleteChat(id: string): Promise<void>;
  messages(chatId: string): Promise<Message[]>;
  /** Diff de um arquivo do projeto em relação ao último commit. */
  fileDiff(projetoId: string, caminho: string): Promise<string>;
  /** Busca no texto das mensagens de todos os chats. */
  searchMessages(termo: string): Promise<MessageHit[]>;
  send(chatId: string, texto: string): Promise<void>;
  /** Refaz o último pedido do workflow a partir do passo (1-based). */
  rerun(chatId: string, passo: number, descartarPausa?: string): Promise<void>;
  pause(chatId: string): Promise<PauseInfo | undefined>;
  discardPause(chatId: string): Promise<void>;
  confirmProposal(chatId: string, mensagemId: string, resumo: string): Promise<Chat>;
  cancel(chatId: string): Promise<void>;
  running(): Promise<string[]>;
  /** O turno em andamento da conversa (texto e ações até agora), para reabrir a conversa no meio dele. */
  liveState(chatId: string): Promise<LiveState | null>;
  /** Mensagens esperando o turno acabar. `agora`: o turno em andamento aceita mensagem no meio. */
  queue(chatId: string): Promise<{ fila: QueuedMessage[]; agora: boolean }>;
  unqueue(chatId: string, id: string): Promise<void>;
  /** Manda a mensagem da fila no meio do turno (ou na hora, se parada). False: o turno não aceita agora. */
  steerNow(chatId: string, id: string): Promise<boolean>;
  pendingApproval(chatId: string): Promise<PendingApproval | null>;
  answerApproval(chatId: string, id: string, approved: boolean): Promise<boolean>;
  onRunEvent(fn: (ev: RunEvent) => void): () => void;
  /** Pedido para abrir um chat (clique numa notificação do sistema). */
  onOpenChat(fn: (ev: Pick<MessageHit, 'chatId' | 'projetoId' | 'alvo'>) => void): () => void;

  // Contas
  accounts(): Promise<AccountInfo[]>;
  accountStatus(motor: EngineName, nome: string): Promise<AccountStatusInfo>;
  addAccount(motor: EngineName, nome: string, pasta?: string): Promise<void>;
  removeAccount(motor: EngineName, nome: string): Promise<void>;
  setDefaultAccount(motor: EngineName, nome: string): Promise<void>;
  /** Login oficial em segundo plano; o progresso chega por onLoginProgress. Termina quando o CLI termina. */
  loginAccount(motor: EngineName, nome: string, opcoes?: { dispositivo?: boolean }): Promise<void>;
  loginSubmit(motor: EngineName, nome: string, codigo: string): Promise<void>;
  loginCancel(motor: EngineName, nome: string): Promise<void>;
  logoutAccount(motor: EngineName, nome: string): Promise<void>;
  onLoginProgress(fn: (ev: LoginProgressEvent) => void): () => void;
  cliVersions(): Promise<Record<EngineName, CliVersionInfo>>;
  updateCli(motor: EngineName): Promise<CliVersionInfo>;
  engines(): Promise<EnginesInfo>;
  /** Teto de permissão dos agentes nesta máquina. */
  permissionCeiling(): Promise<PermissionLevel>;
  approvalCommands(): Promise<string[]>;
  setApprovalCommands(commands: string[]): Promise<string[]>;
  setPermissionCeiling(nivel: PermissionLevel): Promise<PermissionLevel>;
  autoSwitch(): Promise<AutoSwitchConfig>;
  setAutoSwitch(c: Partial<AutoSwitchConfig>): Promise<AutoSwitchConfig>;
  /** Catálogo de modelos de cada motor (versão e esforços), da conta padrão. `atualizar` ignora o cache. */
  models(atualizar?: boolean): Promise<Record<EngineName, ModelInfo[]>>;
  /** Limites de uso da conta padrão de cada motor (5 horas, semanal...). Guardado por 2 minutos; `atualizar` ignora. */
  usage(atualizar?: boolean): Promise<Record<EngineName, UsageInfo[]>>;

  // Anexos e links do chat
  /** Abre o seletor de arquivos e copia os escolhidos para a pasta de anexos da conversa. */
  pickAttachments(chatId: string): Promise<Staged[]>;
  /** Copia arquivos do computador (arrastados ou colados) para a pasta de anexos da conversa. */
  stageAttachments(chatId: string, caminhos: string[]): Promise<Staged[]>;
  /** Grava uma imagem ou arquivo colado que não tem caminho no disco. */
  stageAttachmentData(chatId: string, nome: string, bytes: ArrayBuffer): Promise<Staged>;
  /** Caminho no disco de um arquivo arrastado ou colado ('' se não houver). */
  pathForFile(file: File): string;
  /** Abre o que o agente devolveu: link web ou arquivo (relativo à pasta da conversa). Executáveis só são mostrados na pasta. */
  openTarget(chatId: string, alvo: string): Promise<void>;
  /** O caminho existe? Devolve o caminho absoluto, para o chat mostrar como link. */
  resolveTarget(chatId: string, alvo: string): Promise<string | null>;

  // Sistema
  pickFolder(titulo?: string): Promise<string | null>;
  openPath(pasta: string): Promise<void>;

  // Atualização do próprio app (releases do GitHub)
  appUpdate(): Promise<AppUpdateInfo>;
  /** Fecha e instala a versão já baixada. */
  installUpdate(): Promise<void>;
  onAppUpdate(fn: (info: AppUpdateInfo) => void): () => void;
}

/** nada: em dia (ou no modo dev); baixando: versão nova chegando; pronta: instala ao reiniciar. */
export interface AppUpdateInfo {
  estado: 'nada' | 'baixando' | 'pronta';
  versao?: string;
}

declare global {
  interface Window {
    cardume: CardumeApi;
  }
}

/** Separa mensagens que o motor mandou em sequência no mesmo turno (cada uma vira uma bolha no chat). */
export const MESSAGE_BREAK = '\n\n\u2063\n\n';
export const splitMessages = (texto: string): string[] => texto.split(MESSAGE_BREAK).filter((t) => t.trim());

/**
 * Mensagem que conta como pedido (do workflow): do usuário, sem ser resposta a uma pergunta
 * nem chamada de um agente com `@`.
 */
/**
 * Separa o texto da mensagem em volta do `@nome` do agente chamado (a mesma regra do runner:
 * início do texto ou depois de espaço, sem diferenciar maiúsculas). Sem a menção, `undefined`.
 */
export function splitMention(texto: string, nome: string): { antes: string; depois: string } | undefined {
  const escaped = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(^|\\s)@${escaped}(?![\\w-])`, 'i').exec(texto);
  if (!m) return undefined;
  const inicio = m.index + m[1]!.length;
  return { antes: texto.slice(0, inicio), depois: texto.slice(inicio + 1 + nome.length) };
}

export function isRequest(m: Pick<Message, 'papel' | 'respostaPara' | 'chamado'>): boolean {
  return m.papel === 'user' && !m.respostaPara && !m.chamado;
}
