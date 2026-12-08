// Adaptador do Claude Code (`claude -p --output-format stream-json`).
// Usa sempre o CLI oficial: o Cardume nunca lê nem reaproveita o token da assinatura.

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_ARG_CHARS, type EngineAdapter, type EngineEvent, type PermissionLevel, type RunOptions } from './types.ts';

/** Grava o texto num arquivo temporário (nome pelo conteúdo: o mesmo texto reaproveita o arquivo). */
function textFile(text: string): string {
  const dir = join(tmpdir(), 'cardume-prompts');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${createHash('sha1').update(text).digest('hex').slice(0, 16)}.md`);
  writeFileSync(file, text, 'utf8');
  return file;
}

/** No modo -p não há pergunta: o que o nível não libera é negado na hora. */
export function claudePermissionArgs(level: PermissionLevel): string[] {
  switch (level) {
    case 'leitura': return ['--permission-mode', 'plan'];
    // Edita arquivos na pasta do projeto sem pedir confirmação a cada passo.
    case 'editar': return ['--permission-mode', 'acceptEdits'];
    // No Windows o Claude Code roda comandos pela ferramenta PowerShell; no resto, pela Bash.
    case 'comandos': return ['--permission-mode', 'acceptEdits', '--allowedTools', 'Bash', 'PowerShell'];
    case 'total': return ['--dangerously-skip-permissions'];
  }
}

export const claudeAdapter: EngineAdapter = {
  name: 'claude',

  buildCommand(opts: RunOptions) {
    // Prompt longo vai pela entrada padrão (`claude -p` lê o stdin quando não recebe o texto).
    const longPrompt = opts.prompt.length > MAX_ARG_CHARS;
    const args = [
      '-p', ...(longPrompt ? [] : [opts.prompt]),
      '--output-format', 'stream-json',
      '--verbose',
      '--include-partial-messages',
      ...claudePermissionArgs(opts.permission ?? 'editar'),
    ];
    if (opts.sessionId) args.push('--resume', opts.sessionId);
    if (opts.model) args.push('--model', opts.model);
    if (opts.effort) args.push('--effort', opts.effort);
    // Instruções longas (agente com várias skills) vão por arquivo.
    if (opts.instructions) {
      if (opts.instructions.length > MAX_ARG_CHARS) args.push('--append-system-prompt-file', textFile(opts.instructions));
      else args.push('--append-system-prompt', opts.instructions);
    }

    const env: Record<string, string> = {};
    if (opts.accountDir) env.CLAUDE_CONFIG_DIR = opts.accountDir;

    return { bin: opts.bin ?? 'claude', args, env, ...(longPrompt ? { stdin: opts.prompt } : {}) };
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
