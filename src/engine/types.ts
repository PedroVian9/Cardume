// Tipos compartilhados do motor de execução do Orca.

export type EngineName = 'claude' | 'codex';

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
}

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
