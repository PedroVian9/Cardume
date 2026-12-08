// Contrato entre a interface (renderer) e o processo principal.
// Só tipos: o renderer nunca importa código do Node.

import type { AgentInput, Config, SkillInput, WorkflowStep } from '../core/config.ts';
import type { Chat, ChatTarget, Message, MessageHit, Project } from '../core/db.ts';
import type { LoadResult, RepoStatus } from '../core/git.ts';
import type { RunEvent } from '../core/runner.ts';
import type { EngineName, PermissionLevel } from '../engine/types.ts';
import type { ModelInfo } from '../engine/models.ts';
import type { UsageInfo } from '../engine/usage.ts';

export type { Agent, AgentInput, Config, Skill, SkillInput, Workflow, WorkflowStep, ConfigChanges } from '../core/config.ts';
export type { AnswerField, AnswerValue, Condition, FieldType, Operator, Recebe, Rule } from '../core/workflow.ts';
export type { Chat, ChatTarget, Message, MessageHit, Project, ToolUse } from '../core/db.ts';
export type { FileChange } from '../core/changes.ts';
export type { LoadResult, RepoStatus } from '../core/git.ts';
export type { RunEvent } from '../core/runner.ts';
export type { EngineName, PermissionLevel } from '../engine/types.ts';
export type { ModelInfo } from '../engine/models.ts';
export type { UsageInfo, UsageWindow } from '../engine/usage.ts';

export interface ConfigRepo {
  url?: string;
  pasta: string;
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
  addProject(pasta: string, nome?: string): Promise<Project>;
  renameProject(id: string, nome: string): Promise<void>;
  deleteProject(id: string): Promise<void>;
  chats(projetoId: string): Promise<Chat[]>;
  createChat(projetoId: string, alvo: ChatTarget, modelo?: string): Promise<Chat>;
  updateChat(id: string, patch: Partial<Pick<Chat, 'titulo' | 'alvo' | 'modelo' | 'esforco' | 'fixado'>>): Promise<Chat>;
  deleteChat(id: string): Promise<void>;
  messages(chatId: string): Promise<Message[]>;
  /** Diff de um arquivo do projeto em relação ao último commit. */
  fileDiff(projetoId: string, caminho: string): Promise<string>;
  /** Busca no texto das mensagens de todos os chats. */
  searchMessages(termo: string): Promise<MessageHit[]>;
  send(chatId: string, texto: string): Promise<void>;
  /** Refaz o último pedido do workflow a partir do passo (1-based). */
  rerun(chatId: string, passo: number): Promise<void>;
  cancel(chatId: string): Promise<void>;
  running(): Promise<string[]>;
  onRunEvent(fn: (ev: RunEvent) => void): () => void;
  /** Pedido para abrir um chat (clique numa notificação do sistema). */
  onOpenChat(fn: (ev: { chatId: string; projetoId: string }) => void): () => void;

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
  setPermissionCeiling(nivel: PermissionLevel): Promise<PermissionLevel>;
  autoSwitch(): Promise<AutoSwitchConfig>;
  setAutoSwitch(c: Partial<AutoSwitchConfig>): Promise<AutoSwitchConfig>;
  /** Catálogo de modelos de cada motor (versão e esforços), da conta padrão. `atualizar` ignora o cache. */
  models(atualizar?: boolean): Promise<Record<EngineName, ModelInfo[]>>;
  /** Limites de uso da conta padrão de cada motor (5 horas, semanal...). Guardado por 2 minutos; `atualizar` ignora. */
  usage(atualizar?: boolean): Promise<Record<EngineName, UsageInfo>>;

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
