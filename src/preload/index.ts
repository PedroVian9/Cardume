import { contextBridge, ipcRenderer } from 'electron';
import type { LoginProgressEvent, OrcaApi, RunEvent } from '../shared/api.ts';

const call = (canal: string) => (...args: unknown[]) => ipcRenderer.invoke(canal, ...args);

const METODOS = [
  'repo', 'defaultRepoDir', 'cloneRepo', 'useRepo', 'forgetRepo', 'config', 'repoStatus', 'loadUpdates', 'pushChanges',
  'saveAgent', 'saveWorkflow', 'deleteConfigFile',
  'projects', 'addProject', 'renameProject', 'deleteProject',
  'chats', 'createChat', 'updateChat', 'deleteChat', 'messages', 'send', 'cancel', 'running',
  'accounts', 'accountStatus', 'addAccount', 'removeAccount', 'setDefaultAccount', 'loginAccount', 'loginSubmit', 'loginCancel', 'logoutAccount',
  'cliVersions', 'updateCli', 'engines', 'models', 'usage',
  'pickFolder', 'openPath',
] as const;

const api = Object.fromEntries(METODOS.map((m) => [m, call(m)])) as unknown as OrcaApi;
api.onRunEvent = (fn) => {
  const h = (_: unknown, ev: RunEvent) => fn(ev);
  ipcRenderer.on('run-event', h);
  return () => ipcRenderer.removeListener('run-event', h);
};

api.onLoginProgress = (fn) => {
  const h = (_: unknown, ev: LoginProgressEvent) => fn(ev);
  ipcRenderer.on('login-progress', h);
  return () => ipcRenderer.removeListener('login-progress', h);
};

contextBridge.exposeInMainWorld('orca', api);
