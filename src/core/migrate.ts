// Migração de quando o app se chamava Orca: roda uma vez, no início, antes de abrir o banco.
// - ~/.orca vira ~/.cardume (move, não copia: as pastas de login das contas não se duplicam).
// - O userData antigo (banco orca.db, localStorage) é copiado para o novo; o antigo fica como backup.

import { cpSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, sep } from 'node:path';

/** Troca o prefixo `de` por `para` num caminho; aceita também a forma com `~`. */
export function rebase(path: string, de: string, para: string): string {
  const home = homedir();
  const abs = path.startsWith('~') ? join(home, path.slice(1)) : path;
  const norm = (p: string) => p.replace(/[\\/]+/g, sep).toLowerCase();
  const a = norm(abs);
  const d = norm(de);
  if (a === d || a.startsWith(d + sep)) return para + abs.slice(de.length);
  return path;
}

/**
 * Move a pasta antiga para a nova e corrige os caminhos das contas no accounts.json.
 * Se a pasta estiver presa (um CLI aberto usando uma conta), não faz nada: o app continua
 * usando a antiga e tenta de novo na próxima abertura.
 */
export function migrateHome(antiga: string, nova: string): 'movida' | 'nada' | 'presa' {
  if (existsSync(nova) || !existsSync(antiga)) return 'nada';
  try {
    renameSync(antiga, nova);
  } catch {
    return 'presa';
  }
  const arquivo = join(nova, 'accounts.json');
  if (existsSync(arquivo)) {
    const data = JSON.parse(readFileSync(arquivo, 'utf8')) as Record<string, { accounts?: Record<string, string> }>;
    for (const entry of Object.values(data)) {
      for (const [nome, dir] of Object.entries(entry?.accounts ?? {})) entry.accounts![nome] = rebase(dir, antiga, nova);
    }
    writeFileSync(arquivo, JSON.stringify(data, null, 2) + '\n', 'utf8');
  }
  return 'movida';
}

/**
 * Copia o userData antigo para o novo e renomeia o banco (orca.db → cardume.db).
 * Roda antes do app ficar pronto: sem o banco novo, o que houver na pasta nova é de agora
 * e pode ser sobrescrito pelo antigo (localStorage incluído).
 */
export function migrateUserData(antiga: string, nova: string, banco: string): boolean {
  if (existsSync(join(nova, banco)) || !existsSync(join(antiga, 'orca.db'))) return false;
  cpSync(antiga, nova, { recursive: true, force: true });
  for (const ext of ['', '-wal', '-shm']) {
    const de = join(nova, 'orca.db' + ext);
    if (existsSync(de) && !existsSync(join(nova, banco + ext))) renameSync(de, join(nova, banco + ext));
  }
  return true;
}
