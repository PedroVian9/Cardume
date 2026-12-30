// O que fazer com cada pedido de permissão que o Claude Code manda ao Cardume (`can_use_tool`, níveis Editar e Comandos).
// Regra geral: o que o Claude Code perguntaria no terminal, o Cardume pergunta na conversa. Fora isso:
// - credenciais dos CLIs, chaves SSH e os dados do Cardume nunca são lidos, nem com aprovação;
// - uma aprovação vale para aquele pedido. Só a de leitura abre algo a mais: a pasta do arquivo, até o fim do turno, e nunca uma
//   que guarda credenciais (a de usuário, ~/.claude, a da conta...). Quem guarda isso é o Cardume (`liberadas`): nenhuma regra
//   volta para o CLI, então cada leitura continua passando por aqui;
// - todo caminho é olhado duas vezes: como foi escrito e para onde ele leva de verdade (links simbólicos e junções).

import { lstatSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import type { AskQuestion, PermissionLevel } from './types.ts';

export interface HostRequest {
  subtype?: string;
  tool_name?: string;
  display_name?: string;
  input?: Record<string, unknown>;
  description?: string;
  decision_reason?: string;
  permission_suggestions?: unknown[];
  requires_user_interaction?: boolean;
}

export interface HostContext {
  permission: PermissionLevel;
  /** Pasta da conta do Claude (CLAUDE_CONFIG_DIR) do turno, se houver. */
  accountDir?: string;
  /** Pasta de usuário (para testes). */
  home?: string;
  /** Pasta da conversa: base dos caminhos relativos e o limite de onde um `.env` pode ser lido. */
  cwd?: string;
  /**
   * Pastas liberadas para leitura sem cartão: as da lista da máquina (Contas > Leitura liberada) e as que a pessoa aprovou
   * no cartão neste turno (o CLI aplica a liberação só depois da resposta: leituras pedidas ao mesmo tempo chegariam todas ao cartão).
   */
  liberadas?: string[];
}

export type HostDecision =
  | { action: 'deny'; message: string }
  | { action: 'allow' }
  | { action: 'question'; questions: AskQuestion[] }
  | { action: 'approval'; kind: 'comando' | 'arquivo' | 'leitura' | 'ferramenta'; command: string; detail?: string; libera?: string };

const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const READ_TOOLS = new Set(['Read', 'Glob', 'Grep', 'LS', 'NotebookRead']);
const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);

const WIN = process.platform === 'win32';

type Ctx = Pick<HostContext, 'accountDir' | 'home' | 'cwd'>;

/** Caminho completo do que o CLI pediu: relativo à pasta da conversa, com `~` e, no Windows, as outras grafias do mesmo lugar. */
function absolute(path: string, ctx: Ctx): string {
  let p = path.trim();
  if (/^~(?=$|[\\/])/.test(p)) p = `${ctx.home ?? homedir()}${p.slice(1)}`;
  if (WIN) {
    p = p.replace(/\\/g, '/')
      .replace(/^\/\/[?.]\/(?:UNC\/)?/i, (m) => (/unc/i.test(m) ? '//' : ''))
      .replace(/^\/\/(?:localhost|127\.0\.0\.1|\[?::1\]?)\/([a-z])\$(?=\/|$)/i, '$1:')
      .replace(/^\/([a-z])(?=\/|$)/i, '$1:/');
  }
  return resolve(ctx.cwd ?? process.cwd(), p);
}

/** Forma comparável: barras normais, minúsculas e, no Windows, sem o que o sistema ignora (ponto e espaço no fim, `:fluxo`). */
function norm(path: string): string {
  let p = resolve(path).replace(/\\/g, '/').toLowerCase();
  if (WIN) p = p.split('/').map((s, i) => (i ? s.replace(/:.*$/, '').replace(/[. ]+$/, '') : s)).join('/');
  return p.replace(/\/+$/, '');
}

const dentro = (p: string, pasta: string) => p === pasta || p.startsWith(`${pasta}/`);

/** Para onde o caminho leva de verdade. O que ainda não existe vale pela primeira pasta acima que existe. */
function real(path: string): string {
  const resto: string[] = [];
  let p = resolve(path);
  for (;;) {
    try {
      return join(realpathSync.native(p), ...resto);
    } catch { /* não existe ou não abre: sobe um nível */ }
    // Link quebrado: não dá para saber aonde leva, então fica o próprio caminho.
    const acima = dirname(p);
    if (acima === p) return resolve(path);
    resto.unshift(basename(p));
    p = acima;
  }
}

const exists = (p: string) => !!lstatSync(p, { throwIfNoEntry: false });

/** O caminho como foi escrito e o de verdade, na forma comparável. */
const views = (path: string, ctx: Ctx): string[] => {
  const p = absolute(path, ctx);
  return [...new Set([norm(p), norm(real(p))])];
};

/** Pastas dentro da de usuário que guardam chaves, logins de outros programas ou cookies: nada dentro delas é lido. */
const SECRET_DIRS = [
  '.ssh', '.aws', '.azure', '.gnupg', '.kube', '.docker', '.password-store', '.config/gh', '.config/gcloud', '.config/git',
  'appdata/roaming/github cli', 'appdata/roaming/gcloud', 'appdata/roaming/gnupg', 'appdata/roaming/microsoft/credentials', 'appdata/roaming/microsoft/protect',
  'appdata/local/microsoft/credentials', 'appdata/local/google/chrome/user data', 'appdata/local/microsoft/edge/user data', 'appdata/roaming/mozilla',
  '.config/google-chrome', '.config/chromium', '.mozilla', 'library/keychains', 'library/application support/google/chrome', 'library/application support/firefox',
];
/** Arquivos soltos na pasta de usuário com token ou senha. */
const SECRET_FILES = new Set(['.netrc', '_netrc', '.npmrc', '.yarnrc.yml', '.pypirc', '.pgpass', '.git-credentials', '.claude.json', '.vault-token']);
/** Dados do app Cardume (bancos, cofre e os cookies do navegador embutido). */
const APP_DIRS = ['appdata/roaming/cardume', 'library/application support/cardume', '.config/cardume'];
/** Chave privada e arquivo de ambiente: no projeto da conversa o agente lê (é o trabalho dele); fora, não. */
const SECRET_NAME_RE = /^(\.env(\..+)?|id_(rsa|dsa|ecdsa|ed25519)|.+\.(pem|pfx|p12|ppk))$/;
const EXAMPLE_ENV_RE = /^\.env\.(example|sample|template|exemplo|dist)$/;

/** Pastas de configuração dos CLIs e do Cardume: os arquivos da raiz delas guardam login e segredos. */
function configDirs(ctx: Ctx): { homes: string[]; dirs: string[]; cardumes: string[]; secretos: string[] } {
  const home = ctx.home ?? homedir();
  const homes = [...new Set([norm(home), norm(real(home))])];
  const cardumes = [...homes.flatMap((h) => [`${h}/.cardume`, `${h}/.orca`]), ...(process.env.CARDUME_HOME ? views(process.env.CARDUME_HOME, {}) : [])];
  return {
    homes,
    cardumes,
    dirs: [...homes.flatMap((h) => [`${h}/.claude`, `${h}/.codex`]), ...cardumes, ...(ctx.accountDir ? views(ctx.accountDir, {}) : [])],
    secretos: homes.flatMap((h) => SECRET_DIRS.map((d) => `${h}/${d}`)),
  };
}

/**
 * Arquivo que o agente nunca lê nem grava: os da raiz das pastas de configuração (login do CLI, configuração com os segredos dos
 * MCPs), qualquer coisa nas pastas das contas do Cardume fora de skills e plugins, chaves e logins de outros programas
 * (`SECRET_DIRS`, `SECRET_FILES`), os dados do Cardume e, fora da pasta da conversa, `.env` e chaves privadas.
 */
export function isSensitivePath(path: string, ctx: Ctx = {}): boolean {
  const { homes, dirs, cardumes, secretos } = configDirs(ctx);
  const cwds = ctx.cwd ? views(ctx.cwd, {}) : [];
  return views(path, ctx).some((p) => {
    const nome = p.split('/').pop() ?? '';
    if (nome === '.credentials.json' || nome === '.claude.json' || nome.startsWith('.claude.json.')) return true;
    if (secretos.some((d) => dentro(p, d))) return true;
    if (homes.some((h) => p.startsWith(`${h}/`) && SECRET_FILES.has(p.slice(h.length + 1)))) return true;
    // Dados do app: só as pastas de trabalho das conversas antigas (`agent-chats/<id>`).
    for (const h of homes) for (const d of APP_DIRS) if (dentro(p, `${h}/${d}`) && !p.startsWith(`${h}/${d}/agent-chats/`)) return true;
    if (cwds.length && SECRET_NAME_RE.test(nome) && !EXAMPLE_ENV_RE.test(nome) && !cwds.some((c) => dentro(p, c))) return true;
    // Arquivo solto na raiz de uma pasta de configuração.
    if (dirs.some((d) => p.startsWith(`${d}/`) && !p.slice(d.length + 1).includes('/'))) return true;
    // Pastas das contas do Cardume (cada uma é uma pasta de configuração do CLI): só skills e plugins.
    const contas = cardumes.map((c) => `${c}/accounts/`).find((c) => p.startsWith(c));
    if (contas) {
      const resto = p.slice(contas.length).split('/'); // motor, nome, ...
      return !(resto.length > 3 && (resto[2] === 'skills' || resto[2] === 'plugins'));
    }
    return false;
  });
}

/** Pastas que uma aprovação nunca libera inteiras: a de usuário, as de configuração e as de chaves (e qualquer pasta acima delas). */
function guardsFolder(path: string, ctx: Ctx): boolean {
  const { homes, dirs, cardumes, secretos } = configDirs(ctx);
  const apps = homes.flatMap((h) => APP_DIRS.map((d) => `${h}/${d}`));
  return views(path, ctx).some((p) => {
    if (/^[a-z]:$/.test(p) || p === '' || p === '/') return true;
    if ([...cardumes, ...secretos].some((d) => dentro(p, d))) return true;
    if (apps.some((d) => dentro(p, d) && !p.startsWith(`${d}/agent-chats/`))) return true;
    return [...homes, ...dirs, ...secretos, ...apps].some((d) => dentro(d, p));
  });
}

/** Até quantas pastas a lista de leitura liberada da máquina aceita. */
export const MAX_READ_FOLDERS = 30;

/**
 * Lista de pastas que os agentes leem sem o cartão (Contas > Leitura liberada, por máquina). Cada pasta: caminho completo,
 * nunca a raiz do disco, a pasta de usuário, as de configuração inteiras (~/.claude, ~/.codex), ~/.cardume ou as de chaves (~/.ssh, ~/.aws...).
 * Uma subpasta de ~/.claude (como ~/.claude/minha-skill) pode; os arquivos de credenciais continuam bloqueados (`isSensitivePath`).
 */
export function parseReadFolders(value: unknown, ctx: Ctx = {}): string[] {
  if (!Array.isArray(value) || value.length > MAX_READ_FOLDERS) throw new Error(`Informe até ${MAX_READ_FOLDERS} pastas.`);
  const out: string[] = [];
  for (const linha of value) {
    const bruto = typeof linha === 'string' ? linha.trim().replace(/^"(.*)"$/, '$1') : '';
    if (!bruto) continue;
    const expandido = bruto === '~' || bruto.startsWith('~/') || bruto.startsWith('~\\') ? `${ctx.home ?? homedir()}${bruto.slice(1)}` : bruto;
    if (!isAbsolute(expandido) || bruto.length > 500) throw new Error(`Use o caminho completo da pasta: ${bruto}`);
    const pasta = resolve(expandido);
    if (guardsFolder(pasta, ctx)) {
      throw new Error(`Esta pasta não pode ser liberada inteira porque guarda logins e credenciais: ${pasta}. Escolha uma subpasta específica.`);
    }
    if (!out.some((p) => norm(p) === norm(pasta))) out.push(pasta);
  }
  return out;
}

/** Caminho de uma regra do CLI (`//c/Users/x/pasta/**`, `~/pasta/**`, `/home/x/pasta/**`) como pasta; undefined se não for caminho. */
function ruleFolder(rule: string, ctx: Ctx): string | undefined {
  let r = rule.replace(/\/\*\*$/, '').replace(/\/\*$/, '');
  const drive = /^\/\/([a-z])(\/.*)?$/i.exec(r);
  if (drive) r = `${drive[1]}:${drive[2] ?? '/'}`;
  else if (r.startsWith('~/')) r = `${ctx.home ?? homedir()}/${r.slice(2)}`;
  else if (!r.startsWith('/')) return undefined;
  return r;
}

/**
 * Pasta que a aprovação de uma leitura pode abrir até o fim do turno: a da sugestão de sessão do CLI, só se a sugestão for de
 * leitura, cobrir tudo o que foi pedido (`alvos`) e não guardar credenciais. Regra de outra ferramenta (Bash, um MCP) que venha
 * junto é ignorada: aprovar uma leitura nunca libera outra coisa.
 */
export function readGrant(suggestions: unknown[] | undefined, alvos: string[], ctx: Ctx): string | undefined {
  if (!alvos.length) return undefined;
  for (const s of suggestions ?? []) {
    if (!s || typeof s !== 'object') continue;
    const sug = s as { type?: string; behavior?: string; destination?: string; rules?: { toolName?: string; ruleContent?: string }[] };
    if (sug.type !== 'addRules' || sug.behavior !== 'allow' || sug.destination !== 'session' || !Array.isArray(sug.rules)) continue;
    for (const r of sug.rules) {
      const pasta = READ_TOOLS.has(r?.toolName ?? '') && typeof r.ruleContent === 'string' ? ruleFolder(r.ruleContent, ctx) : undefined;
      if (pasta && !guardsFolder(pasta, ctx) && alvos.every((a) => covers(pasta, a, ctx))) return pasta;
    }
  }
  return undefined;
}

/** `path` fica dentro da pasta, como foi escrito e de verdade? Um link dentro dela que leva para fora não conta. */
function covers(pasta: string, path: string, ctx: Ctx): boolean {
  const p = absolute(path, ctx);
  const f = absolute(pasta, ctx);
  return dentro(norm(p), norm(f)) && dentro(norm(real(p)), norm(real(f)));
}

/** Alternativas de `{a,b}` num padrão de busca. Muitas demais: undefined (não dá para conferir, então não passa). */
function braces(padrao: string): string[] | undefined {
  let lista = [padrao];
  for (let volta = 0; volta < 8; volta++) {
    if (!lista.some((p) => /\{[^{}]*\}/.test(p))) return lista;
    lista = lista.flatMap((p) => {
      const m = /\{([^{}]*)\}/.exec(p);
      return m ? m[1]!.split(',').map((x) => p.slice(0, m.index) + x + p.slice(m.index + m[0].length)) : [p];
    });
    if (lista.length > 64) return undefined;
  }
  return undefined;
}

/**
 * Onde uma busca olha de verdade: o padrão do Glob pode subir pastas (`../../.ssh/**`) ou ser um caminho completo.
 * `pastas`: a parte fixa de cada alternativa; `nomes`: o que ela procura, para reconhecer um `.env*`. undefined: não dá para saber.
 */
function searchTargets(base: string, padrao: string, ctx: Ctx): { pastas: string[]; nomes: string[] } | undefined {
  const alternativas = braces(padrao.replace(/^!/, ''));
  if (!alternativas) return undefined;
  const pastas: string[] = [];
  const nomes: string[] = [];
  for (const alt of alternativas) {
    const partes = (WIN ? alt.replace(/\\/g, '/') : alt).split('/');
    const curinga = partes.findIndex((s) => /[*?[\]()!+@]/.test(s));
    // `*/../..`: a subida depois de um curinga não tem destino conhecido.
    if (curinga >= 0 && partes.slice(curinga).includes('..')) return undefined;
    const fixo = (curinga < 0 ? partes : partes.slice(0, curinga)).join('/');
    const raiz = alt.startsWith('/') || /^[a-z]:/i.test(alt) || alt.startsWith('~') ? fixo || '/' : `${base}/${fixo}`;
    pastas.push(absolute(raiz, { ...ctx, cwd: base }));
    nomes.push(absolute(curinga < 0 ? raiz : `${raiz}/${partes.slice(curinga).map((s) => s.replace(/[*?]/g, '')).filter(Boolean).join('/')}`, { ...ctx, cwd: base }));
  }
  return { pastas, nomes };
}

/** O caminho como aparece no cartão: se um link leva a outro lugar, mostra aonde. */
function shown(path: string, ctx: Ctx): string {
  const p = absolute(path, ctx);
  const destino = real(p);
  if (norm(destino) === norm(p)) return path;
  // Só a pasta de usuário ou a da conversa ficarem atrás de um link (como /tmp no macOS) não é novidade.
  for (const base of [ctx.cwd, ctx.home ?? homedir()]) {
    if (base && dentro(norm(p), norm(base)) && norm(destino) === norm(real(base)) + norm(p).slice(norm(base).length)) return path;
  }
  return exists(p) || exists(dirname(p)) ? `${path}  →  ${destino}` : path;
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v ? v : undefined;
}

/** As perguntas do AskUserQuestion, validadas (até 4, cada uma com texto e opções com rótulo). */
export function parseQuestions(input: Record<string, unknown> | undefined): AskQuestion[] {
  const lista = Array.isArray(input?.questions) ? input.questions : [];
  const out: AskQuestion[] = [];
  for (const q of lista.slice(0, 4)) {
    if (!q || typeof q !== 'object') continue;
    const o = q as Record<string, unknown>;
    const question = str(o.question);
    if (!question) continue;
    const options: AskQuestion['options'] = [];
    for (const x of Array.isArray(o.options) ? o.options : []) {
      const label = x && typeof x === 'object' ? str((x as Record<string, unknown>).label) : str(x);
      const description = x && typeof x === 'object' ? str((x as Record<string, unknown>).description) : undefined;
      if (label) options.push(description ? { label, description } : { label });
    }
    const header = str(o.header);
    out.push({ question, ...(header ? { header } : {}), options, ...(o.multiSelect === true ? { multiSelect: true } : {}) });
  }
  return out;
}

/** Resumo de uma ferramenta para o cartão: o nome e o que ela vai fazer. */
function toolSummary(req: HostRequest): string {
  const nome = req.display_name || req.tool_name || 'ferramenta';
  const input = req.input ?? {};
  const alvo = str(input.url) ?? str(input.query) ?? str(input.command) ?? str(input.file_path) ?? str(input.path);
  const descricao = str(req.description);
  if (alvo) return `${nome}: ${alvo}`;
  if (descricao && descricao !== nome) return `${nome}: ${descricao}`;
  const json = JSON.stringify(input);
  return json && json !== '{}' ? `${nome} ${json.length > 400 ? `${json.slice(0, 400)}…` : json}` : nome;
}

/** Decide o que fazer com um pedido `can_use_tool`. Só chega aqui nos níveis Editar e Comandos. */
export function claudeHostDecision(req: HostRequest, ctx: HostContext): HostDecision {
  if (req.subtype !== 'can_use_tool') return { action: 'deny', message: 'Pedido não reconhecido pelo Cardume.' };
  const tool = req.tool_name ?? '';
  const input = req.input ?? {};

  // Perguntas de uma skill ao usuário: respondidas no cartão da conversa, no meio do turno.
  if (tool === 'AskUserQuestion') {
    const questions = parseQuestions(input);
    return questions.length ? { action: 'question', questions } : { action: 'deny', message: 'Pergunta sem texto: refaça com a pergunta e as opções.' };
  }
  if (SHELL_TOOLS.has(tool)) {
    const command = str(input.command);
    if (ctx.permission !== 'comandos' || !command) {
      return { action: 'deny', message: 'Comandos não rodam neste nível de permissão do Cardume: diga ao usuário qual comando rodar e que o nível Comandos libera.' };
    }
    // Comando da lista de aprovação (git push, gh pr create...) ou um que o CLI ainda quer confirmar: a pessoa decide, uma vez.
    return { action: 'approval', kind: 'comando', command };
  }
  if (WRITE_TOOLS.has(tool)) {
    const file = str(input.file_path) ?? str(input.notebook_path) ?? str(input.path);
    if (!file) return { action: 'deny', message: 'Gravação sem arquivo.' };
    if (isSensitivePath(file, ctx)) return { action: 'deny', message: 'Este arquivo guarda credenciais ou configuração do CLI: o Cardume não deixa os agentes mexerem nele.' };
    return { action: 'approval', kind: 'arquivo', command: shown(file, ctx) };
  }
  if (READ_TOOLS.has(tool)) {
    const path = str(input.file_path) ?? str(input.notebook_path) ?? str(input.path);
    const base = path ? absolute(path, ctx) : ctx.cwd;
    // Glob: o próprio padrão diz onde procurar. Grep: o filtro de arquivos (`glob`).
    const padrao = tool === 'Glob' ? str(input.pattern) : tool === 'Grep' ? str(input.glob) : undefined;
    const busca = padrao && base ? searchTargets(base, padrao, ctx) : { pastas: [], nomes: [] };
    if (!busca) return { action: 'deny', message: 'O Cardume não consegue conferir onde este padrão procura. Informe a pasta em `path` e um padrão sem `..`.' };
    const alvos = [...(path ? [path] : []), ...busca.pastas];
    if ([...alvos, ...busca.nomes].some((p) => isSensitivePath(p, ctx))) {
      return { action: 'deny', message: 'Este caminho guarda credenciais ou dados do Cardume: os agentes não leem, nem com aprovação.' };
    }
    // Grep lê o conteúdo de tudo o que está abaixo: numa pasta com credenciais, nem pergunta.
    if (tool === 'Grep' && alvos.some((p) => guardsFolder(p, ctx))) {
      return { action: 'deny', message: 'Busca de conteúdo numa pasta com credenciais (a de usuário ou a de configuração do Claude): busque numa subpasta específica.' };
    }
    if (alvos.length && alvos.every((p) => ctx.liberadas?.some((f) => covers(f, p, ctx)))) return { action: 'allow' };
    const procura = str(input.pattern);
    const command = path ? (procura && tool !== 'Read' ? `${shown(path, ctx)}  (${procura})` : shown(path, ctx)) : procura ?? toolSummary(req);
    const pasta = readGrant(req.permission_suggestions, alvos, ctx);
    return { action: 'approval', kind: 'leitura', command, ...(pasta ? { detail: pasta, libera: pasta } : {}) };
  }
  // Qualquer outra ferramenta que o CLI perguntaria (endereço da web, MCP registrado na conta...).
  const motivo = str(req.decision_reason);
  return { action: 'approval', kind: 'ferramenta', command: toolSummary(req), ...(motivo ? { detail: motivo } : {}) };
}
