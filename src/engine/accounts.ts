// Contas por máquina: qual diretório de configuração usar para cada motor.
// Fica em ~/.cardume/accounts.json, fora de qualquer repositório.
//
// Exemplo:
// {
//   "claude": { "default": "conta-1", "accounts": { "conta-1": "~/.claude-conta1", "conta-2": "~/.claude-conta2" } },
//   "codex":  { "default": "pessoal", "accounts": { "pessoal": "~/.codex" } }
// }

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { EngineName } from './types.ts';

export interface EngineAccounts {
  default?: string;
  accounts: Record<string, string>;
}

export type AccountsFile = Partial<Record<EngineName, EngineAccounts>>;

/** Pasta antiga, de quando o app se chamava Orca. */
export const LEGACY_HOME = join(homedir(), '.orca');

/**
 * Pasta de dados do Cardume: ~/.cardume (ou CARDUME_HOME).
 * Se a migração de ~/.orca não deu certo (pasta presa por outro processo), continua na antiga.
 */
export function appHome(): string {
  if (process.env.CARDUME_HOME) return process.env.CARDUME_HOME;
  const nova = join(homedir(), '.cardume');
  return existsSync(nova) || !existsSync(LEGACY_HOME) ? nova : LEGACY_HOME;
}

export function accountsPath(): string {
  return join(appHome(), 'accounts.json');
}

export async function loadAccounts(path = accountsPath()): Promise<AccountsFile> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as AccountsFile;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw err;
  }
}

export async function saveAccounts(data: AccountsFile, path = accountsPath()): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

/**
 * Devolve o diretório de configuração da conta pedida (ou da conta padrão do motor).
 * `undefined` significa "usar a conta padrão já logada no CLI".
 */
export function resolveAccountDir(
  data: AccountsFile,
  engine: EngineName,
  account?: string,
): string | undefined {
  const entry = data[engine];
  const name = account ?? entry?.default;
  if (!name) return undefined;
  const dir = entry?.accounts[name];
  if (!dir) throw new Error(`Conta "${name}" não configurada para ${engine}.`);
  return dir.startsWith('~') ? join(homedir(), dir.slice(1)) : dir;
}
