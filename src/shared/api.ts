// Contrato entre a interface (renderer) e o processo principal.
// Só tipos: o renderer nunca importa código do Node.

import type { AgentInput, Config, SkillInput, WorkflowStep } from '../core/config.ts';
import type { Chat, ChatTarget, Message, MessageHit, Pause, Project } from '../core/db.ts';
import type { LoadResult, RepoStatus } from '../core/git.ts';
import type { LiveState, PendingApproval, QueuedMessage, RunEvent } from '../core/runner.ts';
import type { EngineName, PermissionLevel } from '../engine/types.ts';
import type { InstallPlan, InstallStage } from '../engine/install.ts';
import type { ModelInfo } from '../engine/models.ts';
import type { UsageInfo } from '../engine/usage.ts';
import type { Profile } from './profile.ts';

export type { Agent, AgentInput, AgentLimit, Config, Skill, SkillInput, Workflow, WorkflowStep, ConfigChanges } from '../core/config.ts';
export type { AnswerField, AnswerValue, Condition, FieldType, Operator, Recebe, Rule } from '../core/workflow.ts';
export type { Chat, ChatTarget, Message, MessageHit, Project, TaskItem, ToolUse } from '../core/db.ts';
export type { FileChange } from '../core/changes.ts';
export type { LoadResult, RepoStatus } from '../core/git.ts';
export type { LiveState, PendingApproval, QueuedMessage, RunEvent } from '../core/runner.ts';
export type { Proposal } from '../core/planner.ts';
export type { EngineName, PermissionLevel, SubagentActivity } from '../engine/types.ts';
export type { ModelInfo } from '../engine/models.ts';
export type { UsageCredit, UsageInfo, UsageWindow } from '../engine/usage.ts';

export type { Staged } from '../core/stage.ts';
import type { Staged } from '../core/stage.ts';
export type { GithubMode, GithubRepo, GithubStatus, GithubUser } from '../core/github.ts';
import type { GithubRepo, GithubStatus } from '../core/github.ts';
export type { Schedule, ScheduleInput, ScheduleRun, ScheduleTarget, RunStatus } from '../core/schedule.ts';
export type { ScheduleRule, Weekday } from './schedule-rule.ts';
import type { Schedule, ScheduleInput, ScheduleRun } from '../core/schedule.ts';
export type * from './browser.ts';
import type { BrowserActivity, BrowserAgentRules, BrowserBounds, BrowserState } from './browser.ts';
import type { CaseSummary } from '../core/cases.ts';
export type * from './hub.ts';
export type * from './office.ts';
export type { OfficeLayout, OfficeItem } from './office-layout.ts';
import type { OfficeApi } from './office.ts';
import type {
  HubComment, HubHighlights, HubInstalled, HubInstallItem, HubInstallResult, HubItemDetail,
  HubItemQuery, HubItemSummary, HubPackage, HubProduct, HubPublishForm, HubPublishPreview, HubPublishResult, HubStatus, HubTipo,
} from './hub.ts';

import type { SupportProfile, SupportTeamItem } from './support-profile.ts';

/** Python 3 na máquina: versão e o comando que respondeu. */
export interface PythonStatus {
  ok: boolean;
  versao?: string;
  comando?: string;
}
/** Formato antigo (um repositório só); lido uma vez para migrar para as pastas de agentes. */
export interface ConfigRepo {
  url?: string;
  pasta: string;
}

/** Pasta onde moram agentes, skills e workflows (a de um projeto ou a de um repositório da equipe). */
export interface AgentFolderInfo {
  pasta: string;
  /** Remoto de onde foi clonada, quando foi pelo Cardume. */
  url?: string;
  /** Nome do projeto com essa pasta, ou o nome da pasta. */
  nome: string;
  /** Onde os arquivos ficam, relativo à pasta: `.cardume` ou `.` (repositório da equipe no formato antigo). */
  local: string;
  existe: boolean;
  projetoId?: string;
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

export type { InstallPlan, InstallStage } from '../engine/install.ts';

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

export interface CardumeApi extends OfficeApi {
  // Quem usa este computador (nome pedido no primeiro acesso)
  profile(): Promise<Profile>;
  saveProfile(nome: string): Promise<Profile>;

  // Pastas de agentes (cada item mora numa pasta, escolhida ao criar)
  agentFolders(): Promise<AgentFolderInfo[]>;
  addAgentFolder(pasta: string): Promise<AgentFolderInfo>;
  /** Tira a pasta da lista; os arquivos ficam onde estão. */
  removeAgentFolder(pasta: string): Promise<void>;
  defaultRepoDir(url: string): Promise<string>;
  cloneRepo(url: string, pasta: string): Promise<AgentFolderInfo>;
  /** Cria um repositório novo com a estrutura do Cardume; `url` opcional liga o remoto. */
  createRepo(pasta: string, url?: string): Promise<AgentFolderInfo>;
  useRepo(pasta: string): Promise<AgentFolderInfo>;
  /** Agentes, skills e workflows de todas as pastas (`origem` diz de qual). */
  config(): Promise<Config>;
  /** null: a pasta não é um repositório Git. */
  repoStatus(pasta: string, fetch: boolean): Promise<RepoStatus | null>;
  loadUpdates(pasta: string): Promise<LoadResult>;
  pushChanges(pasta: string, mensagem: string): Promise<void>;
  /** Grava na pasta; devolve o caminho absoluto. `antigo` é o arquivo atual (absoluto), para editar ou renomear. */
  saveAgent(pasta: string, a: AgentInput, antigo?: string): Promise<string>;
  saveWorkflow(pasta: string, w: { nome: string; descricao?: string; passos: WorkflowStep[] }, antigo?: string): Promise<string>;
  deleteConfigFile(arquivo: string): Promise<void>;
  /** Grava a skill; devolve o caminho absoluto do SKILL.md. */
  saveSkill(pasta: string, k: SkillInput, antigo?: string): Promise<string>;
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
  createAgentChat(pasta: string, nome: string, modelo?: string, esforco?: string): Promise<Chat>;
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
  /** Resposta da pergunta que o agente fez no meio do turno (texto da pergunta -> resposta); null dispensa. */
  answerQuestion(chatId: string, id: string, respostas: Record<string, string> | null): Promise<boolean>;
  /** Skills que o Claude Code carregou no último turno (menu "/" da conversa). */
  nativeSkills(): Promise<string[]>;
  onRunEvent(fn: (ev: RunEvent) => void): () => void;
  /** Pedido para abrir um chat (clique numa notificação do sistema). */
  onOpenChat(fn: (ev: Pick<MessageHit, 'chatId' | 'projetoId' | 'alvo'>) => void): () => void;

  // Contas
  accounts(): Promise<AccountInfo[]>;
  accountStatus(motor: EngineName, nome: string): Promise<AccountStatusInfo>;
  addAccount(motor: EngineName, nome: string, pasta?: string): Promise<void>;
  removeAccount(motor: EngineName, nome: string): Promise<void>;
  /** Troca só o nome; a pasta de login continua a mesma. */
  renameAccount(motor: EngineName, nome: string, novo: string): Promise<void>;
  setDefaultAccount(motor: EngineName, nome: string): Promise<void>;
  /** Login oficial em segundo plano; o progresso chega por onLoginProgress. Termina quando o CLI termina. */
  loginAccount(motor: EngineName, nome: string, opcoes?: { dispositivo?: boolean }): Promise<void>;
  loginSubmit(motor: EngineName, nome: string, codigo: string): Promise<void>;
  loginCancel(motor: EngineName, nome: string): Promise<void>;
  logoutAccount(motor: EngineName, nome: string): Promise<void>;
  onLoginProgress(fn: (ev: LoginProgressEvent) => void): () => void;
  cliVersions(): Promise<Record<EngineName, CliVersionInfo>>;
  /** Instala pelo instalador oficial. Termina com o programa conferido; o andamento chega por onInstallProgress. */
  installCli(motor: EngineName): Promise<CliVersionInfo>;
  /** Endereço e comando que o Instalar vai rodar, para mostrar antes do clique. */
  installPlan(motor: EngineName): Promise<InstallPlan>;
  cancelInstall(motor: EngineName): Promise<void>;
  onInstallProgress(fn: (ev: { motor: EngineName; etapa: InstallStage }) => void): () => void;
  updateCli(motor: EngineName): Promise<CliVersionInfo>;
  engines(): Promise<EnginesInfo>;
  /** Teto de permissão dos agentes nesta máquina. */
  permissionCeiling(): Promise<PermissionLevel>;
  approvalCommands(): Promise<string[]>;
  setApprovalCommands(commands: string[]): Promise<string[]>;
  /** Pastas que os agentes leem sem o cartão Aprovar leitura (nesta máquina). */
  readFolders(): Promise<string[]>;
  setReadFolders(pastas: string[]): Promise<string[]>;
  setPermissionCeiling(nivel: PermissionLevel): Promise<PermissionLevel>;
  autoSwitch(): Promise<AutoSwitchConfig>;
  setAutoSwitch(c: Partial<AutoSwitchConfig>): Promise<AutoSwitchConfig>;
  /** Catálogo de modelos de cada motor (versão e esforços), da conta padrão. `atualizar` ignora o cache. */
  models(atualizar?: boolean): Promise<Record<EngineName, ModelInfo[]>>;
  /** Limites de uso da conta padrão de cada motor (5 horas, semanal...). Guardado por 2 minutos; `atualizar` ignora. */
  /** `emUso`: contas que acabaram de responder ou estão respondendo (relidas depois de 1 minuto). */
  usage(atualizar?: boolean): Promise<Record<EngineName, UsageInfo[]>>;
  /** O uso de uma conta mudou (o CLI informou no meio de um turno). */
  onUsageChanged(fn: () => void): () => void;

  // GitHub
  /** Conta ligada (sem token). `conferir` pergunta de novo ao GitHub ou ao gh. */
  githubStatus(conferir?: boolean): Promise<GithubStatus>;
  /** Usa o login do gh / Git desta máquina (apaga um token gravado). */
  githubUseMachine(): Promise<GithubStatus>;
  /** Confere o token no GitHub e, se aceito, guarda cifrado. O token nunca volta. */
  githubSaveToken(token: string): Promise<GithubStatus>;
  githubDisconnect(): Promise<GithubStatus>;
  /** Repositórios da conta ligada (para escolher o repositório da equipe). */
  githubRepos(): Promise<GithubRepo[]>;

  // Agendamentos (rodam só com o app aberto)
  /** Todos os agendamentos e a última execução de cada um. */
  schedules(): Promise<{ lista: Schedule[]; ultimas: Record<string, ScheduleRun> }>;
  scheduleRuns(id: string): Promise<ScheduleRun[]>;
  saveSchedule(s: ScheduleInput, id?: string): Promise<Schedule>;
  deleteSchedule(id: string): Promise<void>;
  /** Roda agora, fora do horário (abre a conversa da execução). */
  runSchedule(id: string): Promise<ScheduleRun>;
  /** A agenda mudou (disparo, fim de execução, edição). */
  onSchedulesChanged(fn: () => void): () => void;

  // Navegador embutido (as abas moram no processo principal; a interface só mostra e manda ações)
  browserState(): Promise<BrowserState>;
  /** Área onde a página aparece na janela; null quando o painel do navegador não está na tela. */
  browserLayout(bounds: BrowserBounds | null): Promise<void>;
  /** Algo da interface cobre a página (menu, diálogo): tira a página e devolve uma foto dela (data URL), ou null. */
  browserCover(on: boolean): Promise<string | null>;
  browserNewTab(url?: string): Promise<number>;
  browserCloseTab(id: number): Promise<void>;
  browserSelectTab(id: number): Promise<void>;
  /** Endereço ou busca digitada na barra (sem aba: abre uma). */
  browserNavigate(id: number | undefined, texto: string): Promise<void>;
  browserGo(id: number | undefined, acao: 'voltar' | 'avancar' | 'recarregar' | 'parar'): Promise<void>;
  browserFocus(): Promise<void>;
  browserSetFollow(on: boolean): Promise<void>;
  browserAddFavorite(url: string, titulo: string): Promise<void>;
  browserRemoveFavorite(url: string): Promise<void>;
  /** Para o acesso de um agente ao navegador até o turno acabar. */
  browserRevoke(id: string): Promise<void>;
  browserOpenExternal(id?: number): Promise<void>;
  browserDevTools(id?: number): Promise<void>;
  /** Apaga cookies, armazenamento e cache da sessão do navegador (sai de todos os sites). */
  browserClearData(): Promise<void>;
  /** Regras do navegador para os agentes nesta máquina (consultas POST liberadas, downloads, máscara). */
  browserSetRules(regras: BrowserAgentRules): Promise<BrowserAgentRules>;
  /** Perfil da equipe de suporte gravado na pasta (skill perfil-da-equipe), se houver. */
  supportProfile(pasta: string): Promise<SupportProfile | null>;
  /** O que "Montar o time de suporte" faria na pasta com este perfil, sem gravar nada. */
  supportTeamPlan(motor: EngineName, pasta: string, perfil: SupportProfile): Promise<SupportTeamItem[]>;
  /** Grava o time de suporte: cria o que falta, regrava o perfil e substitui os itens pedidos; devolve os arquivos gravados. */
  createSupportTeam(motor: EngineName, pasta: string, perfil?: SupportProfile, substituir?: string[]): Promise<string[]>;
  /** Python 3 nesta máquina (as ferramentas da equipe rodam scripts .py). */
  pythonStatus(): Promise<PythonStatus>;
  /** Casos da base da pasta de agentes (mais recentes primeiro), com busca opcional. */
  listCases(pasta: string, consulta?: string): Promise<CaseSummary[]>;

  // Hub de agentes e de skills (servidor à parte; o processo principal faz as chamadas e grava nas pastas).
  // O que trabalha com um id não leva o tipo: ele sai do id (`tipoOfId`).
  /** Situação do servidor cadastrado (sem servidor, `configurado: false`). */
  hubStatus(): Promise<HubStatus>;
  /** Cadastra o servidor; `token` vai só para o cofre. Vazio mantém o atual se o endereço não mudou. `aceitaSemTls`: outra máquina sem HTTPS. */
  hubSaveServer(url: string, token?: string, aceitaSemTls?: boolean): Promise<HubStatus>;
  /** Esquece o servidor e o token. */
  hubForgetServer(): Promise<HubStatus>;
  hubProducts(): Promise<HubProduct[]>;
  hubCreateProduct(nome: string, descricao?: string): Promise<HubProduct>;
  hubHighlights(tipo: HubTipo): Promise<HubHighlights>;
  hubItems(tipo: HubTipo, q?: HubItemQuery): Promise<HubItemSummary[]>;
  hubItem(id: string): Promise<HubItemDetail>;
  /** Arquivos de uma versão (a atual sem `versao`), para revisar antes de instalar. */
  hubFiles(id: string, versao?: number): Promise<HubPackage>;
  hubComments(id: string): Promise<HubComment[]>;
  hubComment(id: string, texto: string, respostaA?: string): Promise<HubComment>;
  hubDeleteComment(id: string): Promise<{ ok: true }>;
  /** Nota de 1 a 5; 0 tira a sua. */
  hubRate(id: string, nota: number): Promise<HubItemDetail>;
  hubUnpublish(id: string): Promise<{ ok: true }>;
  /** O que vai no pacote do agente ou da skill (arquivo absoluto) e se já está na pasta do produto. */
  hubPublishPreview(tipo: HubTipo, arquivo: string, produto: string): Promise<HubPublishPreview>;
  hubPublish(tipo: HubTipo, arquivo: string, form: HubPublishForm): Promise<HubPublishResult>;
  /** O que instalar faria na pasta (novo, igual ou diferente), sem gravar. */
  hubInstallPlan(id: string, versao: number, pasta: string): Promise<(HubInstallItem & { chave: string })[]>;
  /** Grava na pasta (sem commit). `substituir`: chaves dos itens diferentes que podem ser trocados. */
  hubInstall(id: string, versao: number, pasta: string, substituir?: string[]): Promise<HubInstallResult>;
  /** Agentes e skills instalados do hub nesta máquina (do hub configurado agora). */
  hubInstalled(): Promise<HubInstalled[]>;
  onBrowserState(fn: (estado: BrowserState) => void): () => void;
  /** Um agente fez algo no navegador (a conversa dele pode abrir o painel). */
  onBrowserActivity(fn: (ev: BrowserActivity) => void): () => void;
  /** Ctrl+L dentro da página: foco na barra de endereço. */
  onBrowserFocusAddress(fn: () => void): () => void;
  /** Ctrl+Shift+B dentro da página: abre ou fecha o navegador ao lado da conversa. */
  onBrowserToggleDock(fn: () => void): () => void;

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
 * Separa o texto da mensagem em volta do `@nome` do agente chamado (a mesma regra do runner:
 * só vale no começo da mensagem, sem diferenciar maiúsculas). Sem a chamada, `undefined`.
 */
export function splitMention(texto: string, nome: string): { antes: string; depois: string } | undefined {
  const escaped = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`^(\\s*)@${escaped}(?![\\w-])`, 'i').exec(texto);
  if (!m) return undefined;
  const inicio = m.index + m[1]!.length;
  return { antes: texto.slice(0, inicio), depois: texto.slice(inicio + 1 + nome.length) };
}

/**
 * Mensagem que conta como pedido (do workflow): do usuário, sem ser resposta a uma pergunta,
 * chamada de um agente com `@` nem texto mandado no meio de um turno.
 */
export function isRequest(m: Pick<Message, 'papel' | 'respostaPara' | 'chamado' | 'noMeio'>): boolean {
  return m.papel === 'user' && !m.respostaPara && !m.chamado && !m.noMeio;
}
