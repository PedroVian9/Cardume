// Adaptador do Codex (`codex exec --json`).

import { MESSAGE_BREAK } from '../shared/api.ts';
import { MAX_ARG_CHARS, type EngineAdapter, type EngineEvent, type PermissionLevel, type RunOptions } from './types.ts';

/**
 * Sandbox do Codex pelo nível. `exec resume` não aceita --sandbox: vai como -c sandbox_mode.
 * editar e comandos são o mesmo para o Codex (workspace-write já roda comandos na pasta).
 */
export function codexPermissionArgs(level: PermissionLevel, resume: boolean): string[] {
  if (level === 'total') return ['--dangerously-bypass-approvals-and-sandbox'];
  const mode = level === 'leitura' ? 'read-only' : 'workspace-write';
  return resume ? ['-c', `sandbox_mode="${mode}"`] : ['--sandbox', mode];
}

export const codexAdapter: EngineAdapter = {
  name: 'codex',

  buildCommand(opts: RunOptions) {
    // O `codex exec` não tem flag de prompt de sistema: no primeiro turno as
    // instruções do agente vão na frente da mensagem. Ao retomar, a sessão já as tem.
    const prompt = opts.instructions && !opts.sessionId
      ? `${opts.instructions}\n\n---\n\n${opts.prompt}`
      : opts.prompt;

    const args = ['exec'];
    if (opts.sessionId) args.push('resume', opts.sessionId);
    args.push('--json', '--skip-git-repo-check');
    args.push(...codexPermissionArgs(opts.permission ?? 'editar', !!opts.sessionId));
    if (opts.model) args.push('-m', opts.model);
    if (opts.effort) args.push('-c', `model_reasoning_effort="${opts.effort.replace(/[^\w-]/g, '')}"`);
    // Prompt longo vai pela entrada padrão ("-" faz o `codex exec` ler o stdin).
    const longPrompt = prompt.length > MAX_ARG_CHARS;
    args.push(longPrompt ? '-' : prompt);

    const env: Record<string, string> = {};
    if (opts.accountDir) env.CODEX_HOME = opts.accountDir;

    return { bin: opts.bin ?? 'codex', args, env, ...(longPrompt ? { stdin: prompt } : {}) };
  },

  parse(line, state) {
    const events: EngineEvent[] = [];
    const type = line.type;

    if (type === 'thread.started' && typeof line.thread_id === 'string') {
      state.sessionId = line.thread_id;
      events.push({ type: 'session', sessionId: line.thread_id });
      return events;
    }

    if (type === 'item.completed') {
      const item = line.item as Record<string, any> | undefined;
      if (item?.type === 'agent_message' && typeof item.text === 'string') {
        const text = state.text ? `${MESSAGE_BREAK}${item.text}` : item.text;
        state.text += text;
        events.push({ type: 'text', text });
      } else if (item?.type === 'command_execution') {
        events.push({ type: 'tool', name: 'command', input: { command: item.command } });
      } else if (item?.type === 'file_change') {
        events.push({ type: 'tool', name: 'file_change', input: { changes: item.changes } });
      }
      return events;
    }

    if (type === 'turn.completed') {
      state.finished = true;
      const usage = line.usage as Record<string, number> | undefined;
      events.push({
        type: 'done',
        sessionId: state.sessionId,
        text: state.text,
        usage: usage && { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens },
      });
      return events;
    }

    if (type === 'turn.failed' || type === 'error') {
      // O Codex manda `error` e logo depois `turn.failed` com a mesma mensagem: só a primeira conta.
      if (state.finished) return events;
      state.finished = true;
      const message = (line.error as any)?.message ?? line.message ?? 'erro desconhecido';
      events.push({ type: 'error', message: String(message) });
    }

    return events;
  },
};
