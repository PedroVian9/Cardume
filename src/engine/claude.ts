// Adaptador do Claude Code (`claude -p --output-format stream-json`).
// Usa sempre o CLI oficial: o Orca nunca lê nem reaproveita o token da assinatura.

import type { EngineAdapter, EngineEvent, RunOptions } from './types.ts';

export const claudeAdapter: EngineAdapter = {
  name: 'claude',

  buildCommand(opts: RunOptions) {
    const args = [
      '-p', opts.prompt,
      '--output-format', 'stream-json',
      '--verbose',
      '--include-partial-messages',
      // Edita arquivos na pasta do projeto sem pedir confirmação a cada passo.
      '--permission-mode', 'acceptEdits',
    ];
    if (opts.sessionId) args.push('--resume', opts.sessionId);
    if (opts.model) args.push('--model', opts.model);
    if (opts.effort) args.push('--effort', opts.effort);
    if (opts.instructions) args.push('--append-system-prompt', opts.instructions);

    const env: Record<string, string> = {};
    if (opts.accountDir) env.CLAUDE_CONFIG_DIR = opts.accountDir;

    return { bin: opts.bin ?? 'claude', args, env };
  },

  parse(line, state) {
    const events: EngineEvent[] = [];
    const type = line.type;

    if (type === 'system' && line.subtype === 'init' && typeof line.session_id === 'string') {
      state.sessionId = line.session_id;
      events.push({ type: 'session', sessionId: line.session_id });
      return events;
    }

    // Pedaços de texto em tempo real (--include-partial-messages).
    if (type === 'stream_event') {
      const ev = line.event as Record<string, any> | undefined;
      if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
        const text = String(ev.delta.text ?? '');
        if (text) {
          state.text += text;
          events.push({ type: 'text', text });
        }
      }
      return events;
    }

    // Mensagem completa do assistente: só aproveitamos as chamadas de ferramenta,
    // porque o texto já chegou pelos stream_event.
    if (type === 'assistant') {
      const content = (line.message as any)?.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block?.type === 'tool_use') {
            events.push({ type: 'tool', name: String(block.name), input: block.input });
          }
        }
      }
      return events;
    }

    if (type === 'result') {
      state.finished = true;
      if (typeof line.session_id === 'string') state.sessionId = line.session_id;
      if (line.is_error || (line.subtype && line.subtype !== 'success')) {
        events.push({ type: 'error', message: String(line.result ?? line.subtype ?? 'erro desconhecido') });
        return events;
      }
      const usage = line.usage as Record<string, number> | undefined;
      const finalText = typeof line.result === 'string' ? line.result : state.text;
      events.push({
        type: 'done',
        sessionId: state.sessionId,
        text: finalText,
        usage: usage && { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens },
      });
    }

    return events;
  },
};
