// Processo principal do Orca: janela, dados locais e ponte (IPC) para a interface.

import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, join } from 'node:path';
import { readConfig, saveAgent, saveWorkflow, deleteFile } from '../core/config.ts';
import { Store } from '../core/db.ts';
import { cloneRepo, git, isRepo, loadUpdates, remoteUrl, repoStatus } from '../core/git.ts';
import { Runner } from '../core/runner.ts';
import {
  accountStatus, addAccount, listModels, loadAccounts, removeAccount, resolveAccountDir, runTurn, setDefaultAccount,
} from '../engine/index.ts';
import { findOnPath, isWin } from '../engine/platform.ts';
import type { AccountInfo, ConfigRepo, EngineName, ModelInfo, RunEvent } from '../shared/api.ts';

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

let win: BrowserWindow | null = null;
let store: Store;
let runner: Runner;

const REPO_KEY = 'configRepo';
const repo = (): ConfigRepo | null => store.getSetting<ConfigRepo>(REPO_KEY) ?? null;
const repoDir = (): string => {
  const r = repo();
  if (!r) throw new Error('Configure o repositório da equipe primeiro.');
  if (!existsSync(r.pasta)) throw new Error(`A pasta do repositório de configuração não existe mais: ${r.pasta}`);
  return r.pasta;
};

function emit(ev: RunEvent): void {
  if (win && !win.isDestroyed()) win.webContents.send('run-event', ev);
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

function openLoginTerminal(motor: EngineName, pasta: string): void {
  const envVar = motor === 'claude' ? 'CLAUDE_CONFIG_DIR' : 'CODEX_HOME';
  const cmd = motor === 'claude' ? 'claude auth login' : 'codex login';
  const env = { ...process.env, [envVar]: pasta };
  if (isWin) {
    spawn('cmd.exe', ['/c', 'start', 'Orca - login', 'cmd', '/k', cmd], { env, detached: true, windowsHide: false }).unref();
  } else if (process.platform === 'darwin') {
    const line = `export ${envVar}=${JSON.stringify(pasta)}; ${cmd}`;
    spawn('osascript', ['-e', `tell application "Terminal" to do script ${JSON.stringify(line)}`, '-e', 'tell application "Terminal" to activate'], { detached: true }).unref();
  } else {
    spawn('x-terminal-emulator', ['-e', 'sh', '-c', `${cmd}; exec sh`], { env, detached: true }).unref();
  }
}

type Handler = (...args: any[]) => unknown;
const handlers: Record<string, Handler> = {
  // Repositório de configuração ------------------------------------------------
  repo: () => repo(),
  defaultRepoDir: (url: string) => {
    const nome = basename(String(url).trim().replace(/[\\/]+$/, '').replace(/\.git$/, '')) || 'config';
    return join(process.env.ORCA_HOME ?? join(homedir(), '.orca'), 'repos', nome.replace(/[^\w.-]/g, '-'));
  },
  cloneRepo: async (url: string, pasta: string) => {
    await cloneRepo(url, pasta);
    const r: ConfigRepo = { url: url.trim(), pasta };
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
    const paths = ['agents', 'skills', 'workflows'].filter((p) => existsSync(join(dir, p)));
    await git(dir, ['add', '-A', '--', ...paths]);
    const staged = (await git(dir, ['diff', '--cached', '--name-only'])).trim();
    if (staged) await git(dir, ['commit', '-m', mensagem.trim() || 'Atualiza agentes e workflows']);
    await git(dir, ['push'], 300_000);
  },
  saveAgent: (a, antigo?: string) => saveAgent(repoDir(), a, antigo),
  saveWorkflow: (w, antigo?: string) => saveWorkflow(repoDir(), w, antigo),
  deleteConfigFile: (arquivo: string) => deleteFile(repoDir(), arquivo),

  // Projetos e chats -------------------------------------------------------------
  projects: () => store.listProjects(),
  addProject: (pasta: string, nome?: string) => {
    if (!existsSync(pasta)) throw new Error('A pasta não existe.');
    return store.addProject(nome?.trim() || basename(pasta), pasta);
  },
  renameProject: (id: string, nome: string) => store.renameProject(id, nome),
  deleteProject: (id: string) => {
    for (const c of store.listChats(id)) runner.cancel(c.id);
    store.deleteProject(id);
  },
  chats: (projetoId: string) => store.listChats(projetoId),
  createChat: (projetoId: string, alvo, modelo?: string) => store.createChat(projetoId, alvo, modelo),
  updateChat: (id: string, patch) => store.updateChat(id, patch),
  deleteChat: (id: string) => {
    runner.cancel(id);
    store.deleteChat(id);
  },
  messages: (chatId: string) => store.listMessages(chatId),
  send: (chatId: string, texto: string) => {
    if (runner.isRunning(chatId)) throw new Error('Esta conversa já está rodando.');
    // Não espera a resposta: ela chega em streaming pelos eventos.
    void runner.send(chatId, texto).catch((err) => {
      emit({ tipo: 'mensagem', chatId, mensagem: store.addMessage({ chatId, papel: 'error', texto: (err as Error).message }) });
      emit({ tipo: 'fim', chatId });
    });
  },
  cancel: (chatId: string) => runner.cancel(chatId),
  running: () => runner.runningChats(),

  // Contas -----------------------------------------------------------------------
  accounts: async () => {
    const data = await loadAccounts();
    const out: AccountInfo[] = [];
    for (const motor of ['claude', 'codex'] as EngineName[]) {
      const entry = data[motor];
      for (const nome of Object.keys(entry?.accounts ?? {})) {
        out.push({ motor, nome, pasta: resolveAccountDir(data, motor, nome)!, padrao: entry?.default === nome });
      }
    }
    return out;
  },
  accountStatus: async (motor: EngineName, nome: string) => {
    const dir = resolveAccountDir(await loadAccounts(), motor, nome)!;
    return accountStatus(motor, dir).catch((err) => ({ loggedIn: false, detail: (err as Error).message }));
  },
  addAccount: async (motor: EngineName, nome: string, pasta?: string) => {
    await addAccount(motor, nome, pasta?.trim() || undefined);
  },
  removeAccount: (motor: EngineName, nome: string) => removeAccount(motor, nome),
  setDefaultAccount: (motor: EngineName, nome: string) => setDefaultAccount(motor, nome),
  loginAccount: async (motor: EngineName, nome: string) => {
    const dir = resolveAccountDir(await loadAccounts(), motor, nome)!;
    mkdirSync(dir, { recursive: true });
    openLoginTerminal(motor, dir);
  },
  models: async (atualizar?: boolean) => {
    const data = await loadAccounts();
    const dir = (m: EngineName) => { try { return resolveAccountDir(data, m); } catch { return undefined; } };
    const [claude, codex] = await Promise.all([modelsFor('claude', dir('claude'), !!atualizar), modelsFor('codex', dir('codex'), !!atualizar)]);
    return { claude, codex };
  },
  engines: () => ({ claude: !!findOnPath('claude'), codex: !!findOnPath('codex') }),

  // Sistema ----------------------------------------------------------------------
  pickFolder: async (titulo?: string) => {
    const r = await dialog.showOpenDialog(win!, { title: titulo ?? 'Escolher pasta', properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0] ?? null;
  },
  openPath: async (pasta: string) => {
    await shell.openPath(pasta);
  },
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
    title: 'Orca',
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
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'));
}

app.whenReady().then(() => {
  store = new Store(join(app.getPath('userData'), 'orca.db'));
  runner = new Runner({
    store,
    config: () => readConfig(repoDir()),
    runTurn,
    accountDir: async (motor) => resolveAccountDir(await loadAccounts(), motor),
    emit,
  });
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => runner?.cancelAll());
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
