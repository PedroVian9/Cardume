// Ponto de entrada do motor: roda um turno de um agente e entrega os eventos em streaming.

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { claudeAdapter } from './claude.ts';
import { codexAdapter } from './codex.ts';
import { killTree, spawnable } from './platform.ts';
import type { EngineAdapter, EngineEvent, EngineName, ParseState, RunOptions } from './types.ts';

const adapters: Record<EngineName, EngineAdapter> = {
  claude: claudeAdapter,
  codex: codexAdapter,
};

export function getAdapter(engine: EngineName): EngineAdapter {
  const adapter = adapters[engine];
  if (!adapter) throw new Error(`Motor desconhecido: ${engine}`);
  return adapter;
}

/**
 * Roda um turno e devolve os eventos conforme chegam.
 * Sempre termina com exatamente um evento 'done' ou 'error'.
 */
export async function* runTurn(opts: RunOptions): AsyncGenerator<EngineEvent> {
  const adapter = getAdapter(opts.engine);
  const cmd = adapter.buildCommand(opts);
  const state: ParseState = { text: '', finished: false };

  let target;
  try {
    target = spawnable(cmd.bin, cmd.args);
  } catch (err) {
    yield { type: 'error', message: describeSpawnError(cmd.bin, err as Error) };
    return;
  }
  const child = spawn(target.file, target.args, {
    cwd: opts.cwd,
    env: { ...process.env, ...target.env, ...cmd.env },
    stdio: [(cmd.stdin !== undefined ? 'pipe' : 'ignore') as 'pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  if (cmd.stdin !== undefined && child.stdin) {
    child.stdin.on('error', () => { /* o processo saiu antes de ler: o erro chega pelo stderr/código */ });
    child.stdin.end(cmd.stdin, 'utf8');
  }

  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    stderr = (stderr + chunk).slice(-4000);
  });

  let spawnError: Error | undefined;
  child.on('error', (err) => { spawnError = err; });

  const exited = new Promise<number | null>((resolve) => {
    child.on('close', (code) => resolve(code));
  });

  const stop = () => {
    if (child.exitCode !== null) return;
    if (child.pid) killTree(child.pid);
    else child.kill('SIGTERM');
  };
  const onAbort = stop;
  opts.signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    for await (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith('{')) continue;
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }
      yield* adapter.parse(obj, state);
    }

    const code = await exited;
    if (state.finished) return;

    if (opts.signal?.aborted) {
      yield { type: 'error', message: 'Execução cancelada.' };
    } else if (spawnError) {
      yield { type: 'error', message: describeSpawnError(cmd.bin, spawnError) };
    } else {
      const detail = stderr.trim() || `o processo terminou com código ${code}`;
      yield { type: 'error', message: `${adapter.name}: ${detail}` };
    }
  } finally {
    opts.signal?.removeEventListener('abort', onAbort);
    if (child.exitCode === null && !child.killed) stop();
  }
}

/** Conveniência: roda o turno inteiro e devolve só o resultado final. */
export async function runToEnd(opts: RunOptions): Promise<Extract<EngineEvent, { type: 'done' }>> {
  for await (const ev of runTurn(opts)) {
    if (ev.type === 'done') return ev;
    if (ev.type === 'error') throw new Error(ev.message);
  }
  throw new Error('O motor terminou sem resultado.');
}

function describeSpawnError(bin: string, err: Error): string {
  const code = (err as NodeJS.ErrnoException).code;
  if (code === 'ENOENT') {
    return `Não encontrei o executável "${bin}". Instale o CLI e faça login antes de usar o Cardume.`;
  }
  return err.message;
}
