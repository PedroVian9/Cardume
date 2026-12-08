// Cadastro e login de contas. Cada conta é um diretório de configuração próprio do CLI,
// então o login de uma nunca sobrescreve o da outra. O Orca só chama o login oficial
// de cada CLI; ele nunca lê nem guarda os tokens.

import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { loadAccounts, saveAccounts, accountsPath } from './accounts.ts';
import type { AccountsFile } from './accounts.ts';
import type { EngineName } from './types.ts';
import { spawnable } from './platform.ts';

const ENV_VAR: Record<EngineName, string> = {
  claude: 'CLAUDE_CONFIG_DIR',
  codex: 'CODEX_HOME',
};

const NAME_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** Pasta padrão de uma conta nova: ~/.orca/accounts/<motor>/<nome>. */
export function defaultAccountDir(engine: EngineName, name: string): string {
  const base = process.env.ORCA_HOME ?? join(homedir(), '.orca');
  return join(base, 'accounts', engine, name);
}

export async function addAccount(
  engine: EngineName,
  name: string,
  dir = defaultAccountDir(engine, name),
  path = accountsPath(),
): Promise<AccountsFile> {
  if (!NAME_RE.test(name)) {
    throw new Error('Nome de conta inválido: use letras minúsculas, números e hífen.');
  }
  const data = await loadAccounts(path);
  const entry = (data[engine] ??= { accounts: {} });
  if (entry.accounts[name]) throw new Error(`A conta "${name}" já existe para ${engine}.`);
  entry.accounts[name] = dir;
  entry.default ??= name;
  await mkdir(expandHome(dir), { recursive: true });
  await saveAccounts(data, path);
  return data;
}

export async function removeAccount(engine: EngineName, name: string, path = accountsPath()) {
  const data = await loadAccounts(path);
  const entry = data[engine];
  if (!entry?.accounts[name]) throw new Error(`Conta "${name}" não encontrada para ${engine}.`);
  delete entry.accounts[name];
  if (entry.default === name) entry.default = Object.keys(entry.accounts)[0];
  await saveAccounts(data, path);
  // A pasta da conta fica no disco: apagar o login é decisão do usuário.
  return data;
}

export async function setDefaultAccount(engine: EngineName, name: string, path = accountsPath()) {
  const data = await loadAccounts(path);
  if (!data[engine]?.accounts[name]) throw new Error(`Conta "${name}" não encontrada para ${engine}.`);
  data[engine]!.default = name;
  await saveAccounts(data, path);
  return data;
}

/**
 * Abre o login oficial do CLI para a conta (abre o navegador).
 * Roda com o terminal do usuário, porque o CLI pode pedir para colar um código.
 */
export function loginAccount(engine: EngineName, dir: string, bin?: string): Promise<void> {
  const args = engine === 'claude' ? ['auth', 'login'] : ['login'];
  return runCli(engine, dir, args, bin, 'inherit').then(({ code }) => {
    if (code !== 0) throw new Error(`O login do ${engine} terminou com código ${code}.`);
  });
}

export interface AccountStatus {
  loggedIn: boolean;
  detail: string;
}

/** Verifica se a conta está logada, sem gastar cota. */
export async function accountStatus(engine: EngineName, dir: string, bin?: string): Promise<AccountStatus> {
  const args = engine === 'claude' ? ['auth', 'status', '--json'] : ['login', 'status'];
  const { code, stdout, stderr } = await runCli(engine, dir, args, bin, 'pipe');
  const out = (stdout || stderr).trim();

  if (engine === 'claude') {
    try {
      const json = JSON.parse(stdout);
      const loggedIn = code === 0 && json.loggedIn !== false;
      const who = json.email ?? json.account?.email ?? json.subscriptionType ?? '';
      return { loggedIn, detail: loggedIn ? String(who || 'logado') : 'não logado' };
    } catch {
      return { loggedIn: false, detail: out || `código ${code}` };
    }
  }
  return { loggedIn: code === 0, detail: out || (code === 0 ? 'logado' : 'não logado') };
}

function runCli(
  engine: EngineName,
  dir: string,
  args: string[],
  bin: string | undefined,
  stdio: 'inherit' | 'pipe',
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    let target;
    try {
      target = spawnable(bin ?? engine, args);
    } catch (err) {
      reject(err);
      return;
    }
    const child = spawn(target.file, target.args, {
      env: { ...process.env, ...target.env, [ENV_VAR[engine]]: expandHome(dir) },
      windowsHide: true,
      stdio: stdio === 'inherit' ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.setEncoding('utf8').on('data', (c: string) => { stdout += c; });
    child.stderr?.setEncoding('utf8').on('data', (c: string) => { stderr += c; });
    child.on('error', (err) => {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        reject(new Error(`Não encontrei o executável "${bin ?? engine}". Instale o CLI primeiro.`));
      } else reject(err);
    });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function expandHome(dir: string): string {
  return dir.startsWith('~') ? join(homedir(), dir.slice(1)) : dir;
}
