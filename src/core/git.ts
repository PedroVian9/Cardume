// Git do repositório de configuração: clonar, checar se há atualização e o "Carregar" (pull).
// Usa o `git` instalado na máquina, com as credenciais que o dev já tem.

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPO_TEMPLATE } from '../shared/template.ts';
import { countChanges, diffConfig, readConfig } from './config.ts';
import type { ConfigChanges, ConfigProblem } from './config.ts';

export function git(cwd: string, args: string[], timeout = 120_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', args, {
      cwd, timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024,
      // Nunca abrir prompt de senha escondido: falha e mostra a mensagem.
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    }, (err, stdout, stderr) => {
      if (err) {
        const msg = String(stderr || err.message).trim();
        reject(new Error(msg || `git ${args[0]} falhou`));
      } else resolve(String(stdout));
    });
  });
}

/** Clona a URL em `dir`. A pasta não pode existir com conteúdo. */
export async function cloneRepo(url: string, dir: string): Promise<void> {
  if (!url.trim()) throw new Error('Informe a URL do repositório.');
  if (existsSync(dir) && readdirSync(dir).length) throw new Error(`A pasta ${dir} já existe e não está vazia.`);
  mkdirSync(dirname(dir), { recursive: true });
  await git(dirname(dir), ['clone', url.trim(), dir], 600_000);
}

/**
 * Cria um repositório da equipe do zero em `dir`: `git init`, pastas agents/skills/workflows e um README.
 * Com `url`, já liga o remoto `origin` (o primeiro envio cria o branch lá). A pasta não pode ter conteúdo.
 */
export async function initRepo(dir: string, url?: string): Promise<void> {
  if (existsSync(dir) && readdirSync(dir).length) throw new Error(`A pasta ${dir} já existe e não está vazia.`);
  mkdirSync(dir, { recursive: true });
  await git(dir, ['init', '-b', 'main']);
  for (const [rel, text] of Object.entries(REPO_TEMPLATE)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text, 'utf8');
  }
  if (url?.trim()) await git(dir, ['remote', 'add', 'origin', url.trim()]);
  await git(dir, ['add', '-A']);
  // Sem nome/e-mail do Git configurados o commit falha: os arquivos ficam e entram no primeiro envio.
  await git(dir, ['commit', '-m', 'Estrutura inicial do Cardume']).catch(() => undefined);
}

export async function isRepo(dir: string): Promise<boolean> {
  if (!existsSync(dir)) return false;
  try {
    return (await git(dir, ['rev-parse', '--is-inside-work-tree'])).trim() === 'true';
  } catch {
    return false;
  }
}

export async function remoteUrl(dir: string): Promise<string | undefined> {
  try {
    return (await git(dir, ['remote', 'get-url', 'origin'])).trim() || undefined;
  } catch {
    return undefined;
  }
}

export interface RepoStatus {
  /** Commits no remoto que ainda não estão aqui. */
  behind: number;
  /** Commits locais ainda não enviados. */
  ahead: number;
  /** Arquivos alterados e não commitados. */
  dirty: string[];
  branch?: string;
  /** Erro do fetch (sem rede, sem acesso): o status local continua valendo. */
  fetchError?: string;
  hasUpstream: boolean;
}

/** `git fetch` + quanto falta puxar. Não muda nenhum arquivo. */
export async function repoStatus(dir: string, fetch = true): Promise<RepoStatus> {
  let fetchError: string | undefined;
  if (fetch) {
    try {
      await git(dir, ['fetch', '--quiet'], 60_000);
    } catch (err) {
      fetchError = (err as Error).message;
    }
  }
  const branch = (await git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => '')).trim() || undefined;
  let behind = 0;
  let ahead = 0;
  let hasUpstream = true;
  try {
    const out = (await git(dir, ['rev-list', '--left-right', '--count', 'HEAD...@{u}'])).trim();
    const [a, b] = out.split(/\s+/).map(Number);
    ahead = a ?? 0;
    behind = b ?? 0;
  } catch {
    hasUpstream = false;
  }
  const dirty = (await git(dir, ['status', '--porcelain']).catch(() => ''))
    .split('\n').map((l) => l.trimEnd()).filter(Boolean).map((l) => l.slice(3));
  return { behind, ahead, dirty, branch, fetchError, hasUpstream };
}

export interface LoadResult {
  /** Commits que chegaram, do mais novo ao mais velho: "abc1234 mensagem". */
  commits: string[];
  changes: ConfigChanges;
  total: number;
  antes?: string;
  depois?: string;
  /** Problemas da configuração depois do pull (YAML quebrado, skill ou agente que não existe...). */
  problemas: ConfigProblem[];
}

/**
 * O botão "Carregar": `git pull` (só fast-forward, guardando e devolvendo edições locais)
 * e compara o que mudou em agentes, skills e workflows.
 */
export async function loadUpdates(dir: string): Promise<LoadResult> {
  const before = readConfig(dir);
  const antes = (await git(dir, ['rev-parse', 'HEAD']).catch(() => '')).trim() || undefined;
  await git(dir, ['pull', '--ff-only', '--autostash'], 300_000);
  const depois = (await git(dir, ['rev-parse', 'HEAD']).catch(() => '')).trim() || undefined;
  const commits = antes && depois && antes !== depois
    ? (await git(dir, ['log', '--oneline', '--no-decorate', `${antes}..${depois}`])).split('\n').filter(Boolean)
    : [];
  const after = readConfig(dir);
  const changes = diffConfig(before, after);
  return { commits, changes, total: countChanges(changes), antes, depois, problemas: after.problemas };
}
