import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { AppUpdateInfo, LoginProgressEvent, CardumeApi, RunEvent } from '../shared/api.ts';

const call = (canal: string) => (...args: unknown[]) => ipcRenderer.invoke(canal, ...args);

const METODOS = [
  'repo', 'defaultRepoDir', 'cloneRepo', 'createRepo', 'useRepo', 'forgetRepo', 'config', 'repoStatus', 'loadUpdates', 'pushChanges',
  'saveAgent', 'saveWorkflow', 'deleteConfigFile', 'saveSkill', 'deleteSkill',
  'projects', 'projectBranch', 'addProject', 'renameProject', 'deleteProject',
  'chats', 'agentChats', 'createChat', 'createAgentChat', 'updateChat', 'deleteChat', 'messages', 'searchMessages', 'fileDiff', 'send', 'rerun', 'cancel', 'running', 'liveState', 'queue', 'unqueue', 'steerNow',
  'pause', 'discardPause', 'confirmProposal',
  'pendingApproval', 'answerApproval', 'approvalCommands', 'setApprovalCommands',
  'accounts', 'accountStatus', 'addAccount', 'removeAccount', 'setDefaultAccount', 'loginAccount', 'loginSubmit', 'loginCancel', 'logoutAccount',
  'cliVersions', 'updateCli', 'engines', 'models', 'usage', 'autoSwitch', 'setAutoSwitch', 'permissionCeiling', 'setPermissionCeiling',
  'pickAttachments', 'stageAttachments', 'stageAttachmentData', 'openTarget', 'resolveTarget',
  'pickFolder', 'openPath', 'appUpdate', 'installUpdate',
] as const;

const api = Object.fromEntries(METODOS.map((m) => [m, call(m)])) as unknown as CardumeApi;
// O renderer em sandbox não vê o caminho de um File: só o preload consegue.
api.pathForFile = (file) => { try { return webUtils.getPathForFile(file); } catch { return ''; } };
api.onRunEvent = (fn) => {
  const h = (_: unknown, ev: RunEvent) => fn(ev);
  ipcRenderer.on('run-event', h);
  return () => ipcRenderer.removeListener('run-event', h);
};

api.onOpenChat = (fn) => {
  const h = (_: unknown, ev: Parameters<typeof fn>[0]) => fn(ev);
  ipcRenderer.on('open-chat', h);
  return () => ipcRenderer.removeListener('open-chat', h);
};

api.onLoginProgress = (fn) => {
  const h = (_: unknown, ev: LoginProgressEvent) => fn(ev);
  ipcRenderer.on('login-progress', h);
  return () => ipcRenderer.removeListener('login-progress', h);
};

api.onAppUpdate = (fn) => {
  const h = (_: unknown, info: AppUpdateInfo) => fn(info);
  ipcRenderer.on('app-update', h);
  return () => ipcRenderer.removeListener('app-update', h);
};

contextBridge.exposeInMainWorld('cardume', api);
