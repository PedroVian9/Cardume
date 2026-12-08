// Adaptador do Codex (`codex exec --json`).

import type { EngineAdapter, EngineEvent, RunOptions } from './types.ts';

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
    if (!opts.sessionId) args.push('--sandbox', 'workspace-write');
    if (opts.model) args.push('-m', opts.model);
    if (opts.effort) args.push('-c', `model_reasoning_effort="${opts.effort.replace(/[^\w-]/g, '')}"`);
    args.push(prompt);

    const env: Record<string, string> = {};
    if (opts.accountDir) env.CODEX_HOME = opts.accountDir;

    return { bin: opts.bin ?? 'codex', args, env };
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
        const text = state.text ? `\n\n${item.text}` : item.text;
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
