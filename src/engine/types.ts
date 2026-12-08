// Tipos compartilhados do motor de execução do Cardume.

export type EngineName = 'claude' | 'codex';

/**
 * O que o agente pode fazer no computador, do menor para o maior:
 * - leitura: só lê (claude --permission-mode plan, codex --sandbox read-only)
 * - editar: edita arquivos na pasta do projeto (claude acceptEdits, codex workspace-write)
 * - comandos: edita e roda comandos (claude acceptEdits + Bash, codex workspace-write)
 * - total: sem checagem nenhuma (claude --dangerously-skip-permissions,
 *   codex --dangerously-bypass-approvals-and-sandbox)
 */
export type PermissionLevel = 'leitura' | 'editar' | 'comandos' | 'total';
export const PERMISSION_LEVELS: PermissionLevel[] = ['leitura', 'editar', 'comandos', 'total'];

export function isPermissionLevel(v: unknown): v is PermissionLevel {
  return typeof v === 'string' && (PERMISSION_LEVELS as string[]).includes(v);
}

/** O menor dos dois níveis. */
export function minPermission(a: PermissionLevel, b: PermissionLevel): PermissionLevel {
  return PERMISSION_LEVELS.indexOf(a) <= PERMISSION_LEVELS.indexOf(b) ? a : b;
}

export interface RunOptions {
  /** Qual CLI usar. */
  engine: EngineName;
  /** Mensagem do usuário para este turno. */
  prompt: string;
  /** Pasta do projeto onde o agente trabalha. */
  cwd: string;
  /** ID da sessão do CLI para continuar uma conversa. */
  sessionId?: string;
  /** Modelo (alias ou nome completo). Sem valor, o CLI usa o padrão dele. */
  model?: string;
  /** Nível de esforço (raciocínio): low, medium, high, xhigh, max... Sem valor, o padrão do CLI. */
  effort?: string;
  /** Instruções do agente + skills. */
  instructions?: string;
  /** Nível de permissão. Sem valor: editar. */
  permission?: PermissionLevel;
  /**
   * Diretório de configuração da conta (CLAUDE_CONFIG_DIR ou CODEX_HOME).
   * Sem valor, usa a conta padrão já logada na máquina.
   */
  accountDir?: string;
  /** Caminho do executável, para testes ou instalações fora do PATH. */
  bin?: string;
  /** Cancela a execução. */
  signal?: AbortSignal;
}

export interface Usage {
  inputTokens?: number;
  outputTokens?: number;
}

export type EngineEvent =
  | { type: 'session'; sessionId: string }
  | { type: 'text'; text: string }
  | { type: 'tool'; name: string; input?: unknown }
  | { type: 'done'; sessionId?: string; text: string; usage?: Usage }
  | { type: 'error'; message: string };

export interface CommandSpec {
  bin: string;
  args: string[];
  env: Record<string, string>;
  /** Texto para a entrada padrão (prompt longo: no Windows a linha de comando tem ~32 mil caracteres). */
  stdin?: string;
}

/** Acima disto, texto não vai como argumento: vai pela entrada padrão ou por arquivo. */
export const MAX_ARG_CHARS = 8000;

/** Cada motor sabe montar o comando e traduzir uma linha JSON em eventos. */
export interface EngineAdapter {
  name: EngineName;
  buildCommand(opts: RunOptions): CommandSpec;
  /** Recebe um objeto JSON de uma linha da saída e devolve zero ou mais eventos. */
  parse(line: Record<string, unknown>, state: ParseState): EngineEvent[];
}

/** Estado acumulado durante um turno, usado para montar o evento 'done'. */
export interface ParseState {
  sessionId?: string;
  text: string;
  finished: boolean;
}
