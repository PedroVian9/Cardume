// Copyright Tucano contributors (https://github.com/eduwxyz/tucano)
// Licensed under the Apache License, Version 2.0. See LICENSES/Apache-2.0.txt.
//
// Modificado pelo Cardume: adaptado de src/core/platform.ts do Tucano (findOnPath,
// shimTarget, spawnable, killTree). Removida a parte do cmd.exe com escape de
// argumentos: aqui um shim que não for do npm é recusado com mensagem clara.
// Acrescentado: scripts .js/.mjs rodam com o Node atual (usado pelos testes).

import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, isAbsolute, join } from 'node:path';

export const isWin = process.platform === 'win32';

/**
 * Um app aberto pelo Finder/menu não herda o PATH do terminal: acrescenta onde os CLIs costumam ficar.
 * Chamada de novo depois de instalar um CLI pelo app, para achá-lo sem reabrir.
 */
export function widenPath(): void {
  const home = homedir();
  const extra = [
    join(home, '.local', 'bin'),
    ...(isWin
      ? [
          // Onde o instalador oficial do Codex grava.
          process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'OpenAI', 'Codex', 'bin'),
          process.env.APPDATA && join(process.env.APPDATA, 'npm'),
          'C:\\Program Files\\nodejs',
        ]
      : ['/opt/homebrew/bin', '/usr/local/bin', join(home, '.npm-global', 'bin')]),
  ].filter((d): d is string => !!d && existsSync(d));
  const key = isWin && process.env.Path !== undefined ? 'Path' : 'PATH';
  const have = (process.env[key] ?? '').split(delimiter).filter(Boolean);
  process.env[key] = [...have, ...extra.filter((d) => !have.includes(d))].join(delimiter);
}

export interface Spawnable {
  file: string;
  args: string[];
  env: Record<string, string>;
}

const pathDirs = (env: NodeJS.ProcessEnv = process.env): string[] =>
  (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean);

function executableNames(cmd: string): string[] {
  if (!isWin) return [cmd];
  const exts = (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .filter((e) => /^\.(com|exe|bat|cmd)$/i.test(e));
  return [cmd, ...exts.map((e) => cmd + e.toLowerCase())];
}

/** O programa com esse nome no PATH, como o shell acharia. */
export function findOnPath(cmd: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  for (const dir of pathDirs(env)) {
    for (const name of executableNames(cmd)) {
      const full = join(dir, name);
      // No Windows, "claude" sem extensão costuma ser o script sh do npm: só vale com extensão.
      if (isWin && name === cmd && !/\.(exe|com|cmd|bat)$/i.test(name)) continue;
      if (existsSync(full)) return full;
    }
  }
  return undefined;
}

/**
 * O que um shim do npm roda. O npm (e pnpm, yarn) escreve um .cmd que termina em
 * `"%dp0%\node_modules\…\cli.js" %*`: node com o script do pacote, ou o .exe do pacote.
 */
function shimTarget(shim: string): { file: string; args: string[] } | undefined {
  let text: string;
  try {
    text = readFileSync(shim, 'utf8');
  } catch {
    return undefined;
  }
  const target = [...text.matchAll(/"%~?dp0%?\\([^"%]+)"\s+%\*/g)].at(-1)?.[1];
  if (!target) return undefined;
  const dir = dirname(shim);
  const file = join(dir, target);
  if (!existsSync(file)) return undefined;
  if (/\.(exe|com)$/i.test(file)) return { file, args: [] };
  const named = /SET "_prog=([\w.-]+)"/i.exec(text)?.[1] ?? 'node';
  const prog = existsSync(join(dir, 'node.exe'))
    ? join(dir, 'node.exe')
    : findOnPath(named.replace(/\.exe$/i, ''));
  return prog ? { file: prog, args: [file] } : undefined;
}

/**
 * Como rodar `bin args` sem shell. Um script .js/.mjs roda com o Node atual
 * (no Electron, com ELECTRON_RUN_AS_NODE). No Windows, um shim .cmd do npm roda
 * direto o alvo dele, então argumentos com quebra de linha chegam inteiros.
 */
export function spawnable(bin: string, args: string[]): Spawnable {
  if (/\.(m?js|cjs)$/i.test(bin)) {
    return { file: process.execPath, args: [bin, ...args], env: { ELECTRON_RUN_AS_NODE: '1' } };
  }
  let path = bin;
  if (!isAbsolute(bin) && !/[\\/]/.test(bin)) path = findOnPath(bin) ?? bin;
  if (isWin && /\.(cmd|bat)$/i.test(path)) {
    const direct = shimTarget(path);
    if (!direct) {
      throw Object.assign(new Error(`Não sei rodar "${path}" sem o cmd.exe.`), { code: 'EFTYPE' });
    }
    return { file: direct.file, args: [...direct.args, ...args], env: {} };
  }
  return { file: path, args, env: {} };
}

/** Para o processo e os filhos. No Windows não há sinais: o taskkill leva a árvore toda. */
export function killTree(pid: number): void {
  if (isWin) {
    const task = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    task.once('error', () => { try { process.kill(pid); } catch { /* já saiu */ } });
    task.unref();
    return;
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    /* já saiu */
  }
}
