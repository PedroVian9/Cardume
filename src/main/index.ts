// Processo principal do Cardume: janela, dados locais e ponte (IPC) para a interface.

import { app, BrowserWindow, dialog, ipcMain, Notification, shell } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, join } from 'node:path';
import { configPaths, readConfig, saveAgent, saveSkill, saveWorkflow, deleteFile, deleteSkill } from '../core/config.ts';
import { Store } from '../core/db.ts';
import { cloneRepo, git, initRepo, isRepo, loadUpdates, remoteUrl, repoStatus } from '../core/git.ts';
import { Runner } from '../core/runner.ts';
import { changesSince, fileDiff, snapshot } from '../core/changes.ts';
import { findTarget, isRiskyFile, parseTarget, stageBytes, stageFile, type Staged } from '../core/stage.ts';
import { migrateHome, migrateUserData, rebase } from '../core/migrate.ts';
import { appUpdate, installUpdate, startUpdater } from './updater.ts';
import {
  accountStatus, addAccount, appHome, LEGACY_HOME, listModels, loadAccounts, createUsageGate, readUsage, removeAccount, resolveAccountDir, runTurn, setDefaultAccount, startLogin,
} from '../engine/index.ts';
import type { LoginRun } from '../engine/login.ts';
import { chooseAccount, LIMITE_TROCA } from '../engine/switch.ts';
import { isPermissionLevel, type PermissionLevel } from '../engine/types.ts';
import { DEFAULT_APPROVAL_COMMANDS, parseApprovalCommands } from '../engine/approvals.ts';
import { findOnPath, isWin, killTree, spawnable } from '../engine/platform.ts';
import type { AccountInfo, AutoSwitchConfig, CliVersionInfo, ConfigRepo, UsageInfo, EngineName, ModelInfo, RunEvent } from '../shared/api.ts';

// Um app aberto pelo Finder/menu não herda o PATH do terminal: acrescenta onde os CLIs costumam ficar.
function widenPath(): void {
  const home = homedir();
  const extra = [
    join(home, '.local', 'bin'),
    ...(isWin
      ? [process.env.APPDATA && join(process.env.APPDATA, 'npm'), 'C:\\Program Files\\nodejs']
      : ['/opt/homebrew/bin', '/usr/local/bin', join(home, '.npm-global', 'bin')]),
  ].filter((d): d is string => !!d && existsSync(d));
  const key = isWin && process.env.Path !== undefined ? 'Path' : 'PATH';
  const have = (process.env[key] ?? '').split(delimiter).filter(Boolean);
  process.env[key] = [...have, ...extra.filter((d) => !have.includes(d))].join(delimiter);
}
widenPath();

const DB_FILE = 'cardume.db';

// Dados de quando o app se chamava Orca. Precisa rodar antes do app ficar pronto (localStorage).
let homeMovida = false;
try {
  homeMovida = migrateHome(LEGACY_HOME, join(homedir(), '.cardume')) === 'movida';
} catch (err) {
  console.error('Migração de ~/.orca falhou:', err);
}
try {
  for (const antigo of ['Orca', 'orca']) {
    if (migrateUserData(join(app.getPath('appData'), antigo), app.getPath('userData'), DB_FILE)) break;
  }
} catch (err) {
  console.error('Migração dos dados locais do Orca falhou:', err);
}

let win: BrowserWindow | null = null;
let store: Store;
let runner: Runner;

const REPO_KEY = 'configRepo';
const repo = (): ConfigRepo | null => store.getSetting<ConfigRepo>(REPO_KEY) ?? null;
const agentRepo = (): string | undefined => {
  const r = repo();
  return r?.url || r?.pasta;
};
const repoDir = (): string => {
  const r = repo();
  if (!r) throw new Error('Configure o repositório da equipe primeiro.');
  if (!existsSync(r.pasta)) throw new Error(`A pasta do repositório de configuração não existe mais: ${r.pasta}`);
  return r.pasta;
};

// Anexos do chat: cópias dos arquivos, para o agente ler sem mexer no projeto.
const attachmentsRoot = () => join(appHome(), 'anexos');

/** Pasta onde o agente do chat trabalha (a do projeto, ou a própria do chat de agente). */
function chatCwd(chatId: string): string | undefined {
  const chat = store.getChat(chatId);
  if (!chat) return undefined;
  if (chat.repoAgente) return join(app.getPath('userData'), 'agent-chats', chat.id);
  return chat.projetoId ? store.getProject(chat.projetoId)?.pasta : undefined;
}

function emit(ev: RunEvent): void {
  if (win && !win.isDestroyed()) win.webContents.send('run-event', ev);
  trackForNotification(ev);
}

// Notificação do sistema quando uma execução longa termina com a janela em segundo plano.
const NOTIFY_AFTER_MS = 30_000;
const runStarted = new Map<string, number>();
const runFailed = new Set<string>();
function trackForNotification(ev: RunEvent): void {
  if (ev.tipo === 'inicio' && !runStarted.has(ev.chatId)) runStarted.set(ev.chatId, Date.now());
  if (ev.tipo === 'mensagem' && ev.mensagem.papel === 'error') runFailed.add(ev.chatId);
  const pergunta = ev.tipo === 'mensagem' ? ev.mensagem.pergunta?.pergunta : undefined;
  const aprovar = ev.tipo === 'approval' && !!ev.pedido;
  if (ev.tipo !== 'fim' && !pergunta && !aprovar) return;
  const inicio = runStarted.get(ev.chatId);
  const falhou = runFailed.has(ev.chatId);
  if (!aprovar) {
    runStarted.delete(ev.chatId);
    runFailed.delete(ev.chatId);
  }
  if ((!pergunta && !aprovar && (!inicio || Date.now() - inicio < NOTIFY_AFTER_MS || store.getPause(ev.chatId))) || !Notification.isSupported()) return;
  if (!pergunta && !aprovar && win && !win.isDestroyed() && win.isFocused()) return;
  const chat = store.getChat(ev.chatId);
  if (!chat) return;
  const quem = chat.alvo.tipo === 'workflow' ? `Workflow ${chat.alvo.nome}` : chat.alvo.tipo === 'agente' ? chat.alvo.nome : chat.alvo.motor;
  const n = new Notification({
    title: aprovar ? `${quem} aguarda aprovação` : pergunta ? `${quem} precisa de você` : falhou ? `${quem}: terminou com erro` : `${quem} terminou`,
    body: pergunta ?? chat.titulo,
    icon: join(import.meta.dirname, '../../resources/icon.png'),
  });
  n.on('click', () => {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    const current = store.getChat(chat.id);
    if (current && (!current.repoAgente || current.repoAgente === agentRepo())) {
      win.webContents.send('open-chat', { chatId: current.id, projetoId: current.projetoId, alvo: current.alvo });
    }
  });
  n.show();
}

// Catálogo de modelos: guardado nos ajustes para abrir rápido; a interface pede a versão nova ao abrir.
const modelCache = new Map<string, Promise<ModelInfo[]>>();
function modelsFor(motor: EngineName, dir: string | undefined, atualizar: boolean): Promise<ModelInfo[]> {
  const key = `modelos:${motor}:${dir ?? ''}`;
  const cached = modelCache.get(key);
  if (cached && !atualizar) return cached;
  const saved = atualizar ? undefined : store.getSetting<ModelInfo[]>(key);
  const p = saved?.length
    ? Promise.resolve(saved)
    : listModels(motor, dir).then((list) => {
      if (list.length) store.setSetting(key, list);
      return list;
    });
  modelCache.set(key, p);
  return p;
}

// Limites de uso: o ritmo das leituras e a última boa ficam no usage-gate.
const usageGate = createUsageGate();
const emailCache = new Map<string, string>();
/** E-mail da conta pelo status do CLI; só guarda quando achou (conta logada depois também aparece). */
async function emailOf(motor: EngineName, dir: string | undefined): Promise<string | undefined> {
  const key = `${motor}:${dir ?? ''}`;
  const hit = emailCache.get(key);
  if (hit) return hit;
  const email = await accountStatus(motor, dir).then((s) => s.email).catch(() => undefined);
  if (email) emailCache.set(key, email);
  return email;
}
function usageFor(motor: EngineName, dir: string | undefined, atualizar: boolean): Promise<UsageInfo> {
  return usageGate.get(`${motor}:${dir ?? ''}`, () => readUsage(motor, dir), atualizar);
}

// Teto de permissão dos agentes nesta máquina (nunca vai para o Git). Padrão: editar.
const PERM_KEY = 'permissaoMaxima';
const APPROVAL_COMMANDS_KEY = 'comandosComAprovacao';
const approvalCommands = () => store.getSetting<string[]>(APPROVAL_COMMANDS_KEY) ?? [...DEFAULT_APPROVAL_COMMANDS];
const permissionCeiling = (): PermissionLevel => {
  const v = store.getSetting<string>(PERM_KEY);
  return isPermissionLevel(v) ? v : 'editar';
};

// Troca automática de conta perto do limite: configurável na tela de Contas (dados locais).
const SWITCH_KEY = 'trocaConta';
const autoSwitch = (): AutoSwitchConfig => ({ ativo: true, limite: LIMITE_TROCA, ...store.getSetting<Partial<AutoSwitchConfig>>(SWITCH_KEY) });

/** Uso para decidir a troca: espera no máximo 8 s (sem leitura, fica na conta padrão). */
function usageQuick(motor: EngineName, dir: string | undefined): Promise<UsageInfo | undefined> {
  return Promise.race([
    usageFor(motor, dir, false),
    new Promise<undefined>((r) => setTimeout(() => r(undefined), 8_000)),
  ]);
}

async function turnAccount(motor: EngineName, preferir?: string, escolhida?: string): Promise<{ dir?: string; aviso?: string }> {
  const data = await loadAccounts();
  // Conta escolhida no chat: vale sem troca automática (se ela sumiu, volta ao automático).
  if (escolhida && data[motor]?.accounts[escolhida]) return { dir: resolveAccountDir(data, motor, escolhida) };
  const cfg = autoSwitch();
  if (!cfg.ativo) return { dir: resolveAccountDir(data, motor) };
  const c = await chooseAccount(data, motor, (dir) => usageQuick(motor, dir), { preferir, limite: cfg.limite });
  return { dir: c.dir, aviso: c.aviso };
}

// Contas: nome vazio é o login padrão da máquina (~/.claude, ~/.codex), sem pasta própria.
const MACHINE_HOME: Record<EngineName, string> = { claude: join(homedir(), '.claude'), codex: join(homedir(), '.codex') };

async function accountDir(motor: EngineName, nome: string): Promise<string | undefined> {
  if (!nome) return undefined;
  return resolveAccountDir(await loadAccounts(), motor, nome);
}

// Logins em andamento (um por conta), para colar código e cancelar.
const logins = new Map<string, LoginRun>();

function sendToUi(canal: string, payload: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(canal, payload);
}

/** Roda um comando curto e devolve a saída (versão do CLI, npm view...). */
function capture(bin: string, args: string[], timeoutMs = 20_000): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    let target;
    try { target = spawnable(bin, args); } catch { resolve({ code: -1, out: '' }); return; }
    const child = spawn(target.file, target.args, { env: { ...process.env, ...target.env }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const timer = setTimeout(() => { if (child.pid) killTree(child.pid); }, timeoutMs);
    child.stdout.setEncoding('utf8').on('data', (c: string) => { out += c; });
    child.stderr.setEncoding('utf8').on('data', (c: string) => { out += c; });
    child.on('error', () => { clearTimeout(timer); resolve({ code: -1, out }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
  });
}

const NPM_PACKAGE: Record<EngineName, string> = { claude: '@anthropic-ai/claude-code', codex: '@openai/codex' };
const semver = (s: string) => s.match(/\d+\.\d+\.\d+/)?.[0];
const newer = (a: string, b: string) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
};

/** Última versão publicada no npm (registro público, só o nome do pacote vai na URL). */
async function latestVersion(pkg: string): Promise<string | undefined> {
  try {
    const r = await fetch(`https://registry.npmjs.org/${pkg.replace('/', '%2F')}/latest`, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return undefined;
    return semver(String(((await r.json()) as { version?: unknown }).version ?? ''));
  } catch {
    return undefined;
  }
}

/** O npm no Windows é um .cmd que o spawnable não abre: roda o npm-cli.js com o Node do Electron. */
function npmBin(): string {
  const npm = findOnPath('npm');
  if (isWin && npm) {
    const cli = join(npm, '..', 'node_modules', 'npm', 'bin', 'npm-cli.js');
    if (existsSync(cli)) return cli;
  }
  return 'npm';
}

async function cliVersion(motor: EngineName): Promise<CliVersionInfo> {
  if (!findOnPath(motor)) return { instalado: false };
  const [atual, ultima] = await Promise.all([
    capture(motor, ['--version']).then((r) => semver(r.out)),
    latestVersion(NPM_PACKAGE[motor]),
  ]);
  return { instalado: true, versao: atual, ultima, desatualizado: !!(atual && ultima && newer(ultima, atual)) };
}

type Handler = (...args: any[]) => unknown;
const handlers: Record<string, Handler> = {
  // Repositório de configuração ------------------------------------------------
  repo: () => repo(),
  defaultRepoDir: (url: string) => {
    const nome = basename(String(url).trim().replace(/[\\/]+$/, '').replace(/\.git$/, '')) || 'config';
    return join(appHome(), 'repos', nome.replace(/[^\w.-]/g, '-'));
  },
  cloneRepo: async (url: string, pasta: string) => {
    await cloneRepo(url, pasta);
    const r: ConfigRepo = { url: url.trim(), pasta };
    store.setSetting(REPO_KEY, r);
    return r;
  },
  createRepo: async (pasta: string, url?: string) => {
    await initRepo(pasta, url);
    const r: ConfigRepo = { url: url?.trim() || undefined, pasta };
    store.setSetting(REPO_KEY, r);
    return r;
  },
  useRepo: async (pasta: string) => {
    if (!(await isRepo(pasta))) throw new Error('Essa pasta não é um repositório Git.');
    const r: ConfigRepo = { url: await remoteUrl(pasta), pasta };
    store.setSetting(REPO_KEY, r);
    return r;
  },
  forgetRepo: () => store.setSetting(REPO_KEY, undefined),
  config: () => readConfig(repoDir()),
  repoStatus: (fetch: boolean) => repoStatus(repoDir(), fetch),
  loadUpdates: () => loadUpdates(repoDir()),
  pushChanges: async (mensagem: string) => {
    const dir = repoDir();
    const paths = configPaths(dir);
    await git(dir, ['add', '-A', '--', ...paths]);
    const staged = (await git(dir, ['diff', '--cached', '--name-only'])).trim();
    if (staged) await git(dir, ['commit', '-m', mensagem.trim() || 'Atualiza agentes e workflows']);
    // Repositório criado aqui ainda não tem branch no remoto: o primeiro envio cria e liga.
    if ((await repoStatus(dir, false)).hasUpstream) await git(dir, ['push'], 300_000);
    else if (await remoteUrl(dir)) await git(dir, ['push', '-u', 'origin', 'HEAD'], 300_000);
    else throw new Error('Este repositório não tem remoto. Crie o repositório no GitHub e rode: git remote add origin <url>');
  },
  saveAgent: (a, antigo?: string) => {
    const dir = repoDir();
    const anterior = antigo ? readConfig(dir).agents.find((agent) => agent.arquivo === antigo) : undefined;
    const arquivo = saveAgent(dir, a, antigo);
    if (anterior && anterior.nome !== a.nome) store.renameChatAgent(agentRepo()!, anterior.nome, a.nome);
    return arquivo;
  },
  saveWorkflow: (w, antigo?: string) => saveWorkflow(repoDir(), w, antigo),
  deleteConfigFile: (arquivo: string) => deleteFile(repoDir(), arquivo),
  saveSkill: (k, antigo?: string) => saveSkill(repoDir(), k, antigo),
  deleteSkill: (arquivo: string) => deleteSkill(repoDir(), arquivo),

  // Projetos e chats -------------------------------------------------------------
  projects: () => store.listProjects(),
  addProject: (pasta: string, nome?: string) => {
    if (!existsSync(pasta)) throw new Error('A pasta não existe.');
    const existente = store.findProjectByFolder(pasta);
    if (existente) return existente;
    return store.addProject(nome?.trim() || basename(pasta), pasta);
  },
  renameProject: (id: string, nome: string) => store.renameProject(id, nome),
  deleteProject: (id: string) => {
    for (const c of store.listChats(id)) runner.cancel(c.id);
    store.deleteProject(id);
  },
  projectBranch: async (projetoId: string) => {
    const project = store.getProject(projetoId);
    if (!project) return undefined;
    return git(project.pasta, ['branch', '--show-current'], 5000).then((branch) => branch.trim() || undefined).catch(() => undefined);
  },
  chats: (projetoId: string) => store.listChats(projetoId),
  agentChats: () => {
    const key = agentRepo();
    return key ? store.listAgentChats(key) : [];
  },
  createChat: (projetoId: string, alvo, modelo?: string) => store.createChat(projetoId, alvo, modelo),
  createAgentChat: (nome: string, modelo?: string, esforco?: string) => {
    if (!readConfig(repoDir()).agents.some((a) => a.nome === nome)) throw new Error('Agente não encontrado.');
    return store.createAgentChat(agentRepo()!, nome, modelo, esforco);
  },
  updateChat: (id: string, patch, descartarPausa) => {
    if (patch.alvo && JSON.stringify(store.getChat(id)?.alvo) !== JSON.stringify(patch.alvo)) {
      if (runner.isRunning(id)) throw new Error('Esta conversa já está rodando.');
      const pausa = store.getPause(id);
      if (pausa && pausa.mensagemId !== descartarPausa) throw new Error('Confirme o descarte da pergunta pendente.');
      if (pausa) runner.discardPause(id);
    }
    return store.updateChat(id, patch);
  },
  deleteChat: (id: string) => {
    if (store.getChat(id)?.repoAgente && runner.isRunning(id)) throw new Error('Pare a conversa antes de apagar.');
    runner.cancel(id);
    store.deleteChat(id);
    rmSync(join(attachmentsRoot(), String(id).replace(/[^\w-]/g, '_')), { recursive: true, force: true });
  },
  messages: (chatId: string) => store.listMessages(chatId),
  searchMessages: (termo: string) => store.searchMessages(String(termo ?? ''), 40, agentRepo()),
  fileDiff: async (projetoId: string, caminho: string) => {
    const p = store.getProject(projetoId);
    if (!p) throw new Error('Projeto não encontrado.');
    if (/^([\\/]|[a-z]:)|(^|[\\/])\.\.([\\/]|$)/i.test(caminho)) throw new Error('Caminho fora do projeto.');
    return fileDiff(git, p.pasta, caminho);
  },
  send: (chatId: string, texto: string) => {
    // Rodando: a mensagem vai para a fila. Não espera a resposta: ela chega em streaming pelos eventos.
    void runner.submit(chatId, texto).catch((err) => {
      emit({ tipo: 'mensagem', chatId, mensagem: store.addMessage({ chatId, papel: 'error', texto: (err as Error).message }) });
      emit({ tipo: 'fim', chatId });
    });
  },
  rerun: (chatId: string, passo: number, descartarPausa?: string) => {
    if (runner.isRunning(chatId)) throw new Error('Esta conversa já está rodando.');
    const pausa = store.getPause(chatId);
    if (pausa && pausa.mensagemId !== descartarPausa) throw new Error('Confirme o descarte da pergunta pendente.');
    void runner.rerun(chatId, passo).catch((err) => {
      emit({ tipo: 'mensagem', chatId, mensagem: store.addMessage({ chatId, papel: 'error', texto: (err as Error).message }) });
      emit({ tipo: 'fim', chatId });
    });
  },
  pause: (chatId: string) => {
    const pausa = store.getPause(chatId);
    if (!pausa) return;
    const wf = pausa.workflow;
    return { mensagemId: pausa.mensagemId, workflow: wf && { definicao: wf.definicao, passo: wf.passo } };
  },
  discardPause: (chatId: string) => runner.discardPause(chatId),
  confirmProposal: (chatId: string, mensagemId: string, resumo: string) => {
    const { chat, execucao } = runner.confirmProposal(chatId, repoDir(), mensagemId, resumo);
    void execucao.catch((err) => {
      emit({ tipo: 'mensagem', chatId, mensagem: store.addMessage({ chatId, papel: 'error', texto: (err as Error).message }) });
    });
    return chat;
  },
  cancel: (chatId: string) => runner.cancel(chatId),
  running: () => runner.runningChats(),
  pendingApproval: (chatId: string) => runner.pendingApproval(chatId) ?? null,
  answerApproval: (chatId: string, id: string, approved: boolean) => runner.answerApproval(chatId, id, approved === true),
  liveState: (chatId: string) => runner.liveState(chatId) ?? null,
  queue: (chatId: string) => runner.queue(chatId),
  unqueue: (chatId: string, id: string) => runner.unqueue(chatId, id),
  steerNow: (chatId: string, id: string) => runner.steerNow(chatId, id),

  // Contas -----------------------------------------------------------------------
  accounts: async () => {
    const data = await loadAccounts();
    const out: AccountInfo[] = [];
    for (const motor of ['claude', 'codex'] as EngineName[]) {
      const entry = data[motor];
      for (const nome of Object.keys(entry?.accounts ?? {})) {
        out.push({ motor, nome, pasta: resolveAccountDir(data, motor, nome)!, padrao: entry?.default === nome });
      }
      // Sem contas cadastradas, vale o login padrão da máquina: aparece como uma linha própria.
      if (!Object.keys(entry?.accounts ?? {}).length) out.push({ motor, nome: '', pasta: MACHINE_HOME[motor], padrao: true, maquina: true });
    }
    return out;
  },
  accountStatus: async (motor: EngineName, nome: string) => {
    const dir = await accountDir(motor, nome);
    return accountStatus(motor, dir).catch((err) => ({ loggedIn: false, detail: (err as Error).message }));
  },
  addAccount: async (motor: EngineName, nome: string, pasta?: string) => {
    await addAccount(motor, nome, pasta?.trim() || undefined);
  },
  removeAccount: (motor: EngineName, nome: string) => removeAccount(motor, nome),
  setDefaultAccount: (motor: EngineName, nome: string) => setDefaultAccount(motor, nome),
  // Login como o OpenBot: o CLI oficial roda em segundo plano, abre o navegador e o Cardume
  // só mostra o progresso (endereço, código do dispositivo, pedido de código colado).
  loginAccount: async (motor: EngineName, nome: string, opcoes?: { dispositivo?: boolean }) => {
    const dir = await accountDir(motor, nome);
    if (dir) mkdirSync(dir, { recursive: true });
    const key = `${motor}/${nome}`;
    logins.get(key)?.cancel();
    const run = startLogin(motor, dir, {
      device: !!opcoes?.dispositivo,
      onProgress: (p) => sendToUi('login-progress', { motor, nome, ...p }),
    });
    logins.set(key, run);
    try {
      await run.done;
      // Conta nova logada: o catálogo de modelos pode ter mudado.
      for (const k of [...modelCache.keys()]) if (k.startsWith(`modelos:${motor}:`)) modelCache.delete(k);
      usageGate.clear();
    } finally {
      if (logins.get(key) === run) logins.delete(key);
    }
  },
  loginSubmit: async (motor: EngineName, nome: string, codigo: string) => {
    logins.get(`${motor}/${nome}`)?.submit(codigo);
  },
  loginCancel: async (motor: EngineName, nome: string) => {
    logins.get(`${motor}/${nome}`)?.cancel();
  },
  logoutAccount: async (motor: EngineName, nome: string) => {
    const dir = await accountDir(motor, nome);
    const target = spawnable(motor, motor === 'claude' ? ['auth', 'logout'] : ['logout']);
    await new Promise<void>((resolve) => {
      const env: NodeJS.ProcessEnv = { ...process.env, ...target.env };
      if (dir) env[motor === 'claude' ? 'CLAUDE_CONFIG_DIR' : 'CODEX_HOME'] = dir;
      spawn(target.file, target.args, { env, windowsHide: true, stdio: 'ignore' }).on('close', () => resolve()).on('error', () => resolve());
    });
    usageGate.clear();
  },
  cliVersions: async () => {
    const [claude, codex] = await Promise.all([cliVersion('claude'), cliVersion('codex')]);
    return { claude, codex };
  },
  // Atualiza o CLI oficial (pedido explícito do usuário, pelo botão "Atualizar").
  updateCli: async (motor: EngineName) => {
    const r = motor === 'claude'
      ? await capture('claude', ['update'], 5 * 60_000)
      : await capture(npmBin(), ['install', '-g', `${NPM_PACKAGE.codex}@latest`], 5 * 60_000);
    if (r.code !== 0) throw new Error(r.out.trim().split('\n').slice(-3).join('\n') || `Falhou (código ${r.code}).`);
    modelCache.clear();
    usageGate.clear();
    return cliVersion(motor);
  },
  models: async (atualizar?: boolean) => {
    const data = await loadAccounts();
    const dir = (m: EngineName) => { try { return resolveAccountDir(data, m); } catch { return undefined; } };
    const [claude, codex] = await Promise.all([modelsFor('claude', dir('claude'), !!atualizar), modelsFor('codex', dir('codex'), !!atualizar)]);
    return { claude, codex };
  },
  usage: async (atualizar?: boolean) => {
    const data = await loadAccounts();
    // Uma leitura por conta cadastrada; sem contas, o login padrão da máquina.
    const reads = (m: EngineName): Promise<UsageInfo[]> => {
      const nomes = Object.keys(data[m]?.accounts ?? {});
      if (!nomes.length) return Promise.all([usageFor(m, undefined, !!atualizar).then(async (u) => ({ ...u, email: await emailOf(m, undefined) }))]);
      return Promise.all(nomes.map(async (nome) => {
        let dir: string | undefined;
        try { dir = resolveAccountDir(data, m, nome); } catch { /* conta sem pasta: lê o padrão */ }
        const [u, email] = await Promise.all([usageFor(m, dir, !!atualizar), emailOf(m, dir)]);
        return { ...u, conta: nome, email, pasta: dir };
      }));
    };
    const [claude, codex] = await Promise.all([reads('claude'), reads('codex')]);
    return { claude, codex };
  },
  permissionCeiling: () => permissionCeiling(),
  approvalCommands,
  setApprovalCommands: (value: unknown) => {
    const commands = parseApprovalCommands(value);
    store.setSetting(APPROVAL_COMMANDS_KEY, commands);
    return commands;
  },
  setPermissionCeiling: (nivel: string) => {
    if (!isPermissionLevel(nivel)) throw new Error('Nível de permissão inválido.');
    store.setSetting(PERM_KEY, nivel);
    return nivel;
  },
  autoSwitch: () => autoSwitch(),
  setAutoSwitch: (c: Partial<AutoSwitchConfig>) => {
    const atual = autoSwitch();
    const limite = Math.round(Number(c.limite ?? atual.limite));
    const next: AutoSwitchConfig = {
      ativo: c.ativo ?? atual.ativo,
      limite: Number.isFinite(limite) ? Math.max(50, Math.min(99, limite)) : atual.limite,
    };
    store.setSetting(SWITCH_KEY, next);
    return next;
  },
  engines: () => ({ claude: !!findOnPath('claude'), codex: !!findOnPath('codex') }),

  // Anexos e links do chat ---------------------------------------------------------
  pickAttachments: async (chatId: string): Promise<Staged[]> => {
    const r = await dialog.showOpenDialog(win!, { title: 'Anexar arquivos', properties: ['openFile', 'multiSelections'] });
    return r.canceled ? [] : r.filePaths.map((f) => stageFile(attachmentsRoot(), chatId, f));
  },
  stageAttachments: (chatId: string, caminhos: string[]): Staged[] =>
    (Array.isArray(caminhos) ? caminhos : []).filter((c) => typeof c === 'string' && c).map((c) => stageFile(attachmentsRoot(), chatId, c)),
  stageAttachmentData: (chatId: string, nome: string, bytes: ArrayBuffer): Staged =>
    stageBytes(attachmentsRoot(), chatId, String(nome), new Uint8Array(bytes)),
  openTarget: async (chatId: string, alvo: string) => {
    const t = parseTarget(alvo);
    if (t.tipo === 'url') return void (await shell.openExternal(t.url));
    const caminho = findTarget(chatCwd(chatId), t.candidatos);
    if (!caminho) throw new Error(`Não achei ${t.candidatos[0]}.`);
    // Programas e scripts não rodam por clique: o Cardume só mostra onde estão.
    if (isRiskyFile(caminho) && !statSync(caminho).isDirectory()) return shell.showItemInFolder(caminho);
    const erro = await shell.openPath(caminho);
    if (erro) throw new Error(erro);
  },
  resolveTarget: (chatId: string, alvo: string): string | null => {
    try {
      const t = parseTarget(alvo);
      return t.tipo === 'arquivo' ? findTarget(chatCwd(chatId), t.candidatos) ?? null : null;
    } catch {
      return null;
    }
  },

  // Sistema ----------------------------------------------------------------------
  pickFolder: async (titulo?: string) => {
    const r = await dialog.showOpenDialog(win!, { title: titulo ?? 'Escolher pasta', properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0] ?? null;
  },
  openPath: async (pasta: string) => {
    await shell.openPath(pasta);
  },

  // Atualização do app -------------------------------------------------------------
  appUpdate: () => appUpdate(),
  installUpdate: () => installUpdate(),
};

function registerIpc(): void {
  for (const [canal, fn] of Object.entries(handlers)) {
    ipcMain.handle(canal, async (_e, ...args) => {
      try {
        return await fn(...args);
      } catch (err) {
        // Só a mensagem atravessa: o Electron prefixa o resto com "Error invoking remote method".
        throw new Error((err as Error).message);
      }
    });
  }
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 900,
    minHeight: 560,
    show: false,
    backgroundColor: '#0d0d0d',
    title: 'Cardume',
    // Ícone da janela e da barra de tarefas (no macOS quem manda é o pacote do app).
    icon: join(import.meta.dirname, '../../resources', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    autoHideMenuBar: true,
    // Moldura própria: a barra de título vira parte da interface (área de arrastar no topo).
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 14, y: 12 } }
      : { titleBarOverlay: { color: '#0d0d0d', symbolColor: '#979797', height: 38 } }),
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.once('ready-to-show', () => win?.show());
  win.on('closed', () => {
    win = null;
    runner.denyApprovals();
  });
  win.webContents.on('render-process-gone', () => runner.denyApprovals());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'));
}

app.whenReady().then(() => {
  // No Windows, as notificações saem com o nome do app (o mesmo appId do instalador).
  if (isWin) app.setAppUserModelId('dev.cardume.app');
  store = new Store(join(app.getPath('userData'), DB_FILE));
  // O repositório de configuração clonado em ~/.cardume/repos mudou de lugar junto com a pasta.
  const r = repo();
  if (homeMovida && r) {
    const pasta = rebase(r.pasta, LEGACY_HOME, join(homedir(), '.cardume'));
    if (pasta !== r.pasta) store.setSetting(REPO_KEY, { ...r, pasta });
  }
  runner = new Runner({
    store,
    agentChatDir: (chat) => {
      if (chat.repoAgente !== agentRepo()) throw new Error('Esta conversa pertence a outro repositório de configuração.');
      const pasta = join(app.getPath('userData'), 'agent-chats', chat.id);
      mkdirSync(pasta, { recursive: true });
      return pasta;
    },
    config: () => readConfig(repoDir()),
    plannerConfig: () => {
      const pasta = repo()?.pasta;
      return { config: pasta ? readConfig(pasta) : { agents: [], skills: [], workflows: [], problemas: [] }, repo: pasta };
    },
    runTurn: (opts) => {
      // O Claude só lê fora da pasta do projeto se a pasta for liberada: os anexos ficam em ~/.cardume/anexos.
      const anexos = attachmentsRoot();
      mkdirSync(anexos, { recursive: true });
      return runTurn({ ...opts, addDirs: [...(opts.addDirs ?? []), anexos] });
    },
    accountDir: turnAccount,
    permissionCeiling,
    approvalCommands,
    canApprove: () => !!win && !win.isDestroyed() && !win.webContents.isDestroyed() && !win.webContents.isCrashed(),
    changes: {
      snapshot: (cwd) => snapshot(git, cwd),
      since: (cwd, antes) => changesSince(git, cwd, antes),
    },
    emit,
  });
  registerIpc();
  createWindow();
  startUpdater((info) => sendToUi('app-update', info));
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => runner?.cancelAll());
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
