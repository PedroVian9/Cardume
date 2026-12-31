import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { AppUpdateInfo, BrowserActivity, BrowserState, LoginProgressEvent, CardumeApi, RunEvent } from '../shared/api.ts';

const call = (canal: string) => (...args: unknown[]) => ipcRenderer.invoke(canal, ...args);

const METODOS = [
  'profile', 'saveProfile',
  'agentFolders', 'addAgentFolder', 'removeAgentFolder', 'defaultRepoDir', 'cloneRepo', 'createRepo', 'useRepo', 'config', 'repoStatus', 'loadUpdates', 'pushChanges',
  'saveAgent', 'saveWorkflow', 'deleteConfigFile', 'saveSkill', 'deleteSkill',
  'projects', 'projectBranch', 'addProject', 'renameProject', 'deleteProject',
  'chats', 'agentChats', 'createChat', 'createAgentChat', 'updateChat', 'deleteChat', 'messages', 'searchMessages', 'fileDiff', 'send', 'rerun', 'cancel', 'running', 'liveState', 'queue', 'unqueue', 'steerNow',
  'pause', 'discardPause', 'confirmProposal',
  'pendingApproval', 'answerApproval', 'answerQuestion', 'nativeSkills', 'approvalCommands', 'setApprovalCommands', 'readFolders', 'setReadFolders',
  'accounts', 'accountStatus', 'addAccount', 'removeAccount', 'renameAccount', 'setDefaultAccount', 'loginAccount', 'loginSubmit', 'loginCancel', 'logoutAccount',
  'cliVersions', 'installCli', 'installPlan', 'cancelInstall', 'updateCli', 'engines', 'models', 'usage', 'autoSwitch', 'setAutoSwitch', 'permissionCeiling', 'setPermissionCeiling',
  'pickAttachments', 'stageAttachments', 'stageAttachmentData', 'openTarget', 'resolveTarget',
  'pickFolder', 'openPath', 'appUpdate', 'installUpdate',
  'githubStatus', 'githubUseMachine', 'githubSaveToken', 'githubDisconnect', 'githubRepos',
  'schedules', 'scheduleRuns', 'saveSchedule', 'deleteSchedule', 'runSchedule',
  'browserState', 'browserLayout', 'browserCover', 'browserNewTab', 'browserCloseTab', 'browserSelectTab', 'browserNavigate', 'browserGo', 'browserFocus',
  'browserSetFollow', 'browserAddFavorite', 'browserRemoveFavorite', 'browserRevoke', 'browserOpenExternal', 'browserDevTools', 'browserClearData',
  'browserSetRules', 'createSupportTeam', 'supportTeamPlan', 'supportProfile', 'listCases', 'pythonStatus',
  'hubStatus', 'hubSaveServer', 'hubForgetServer', 'hubProducts', 'hubCreateProduct', 'hubHighlights', 'hubItems', 'hubItem', 'hubFiles',
  'hubComments', 'hubComment', 'hubDeleteComment', 'hubRate', 'hubUnpublish', 'hubPublishPreview', 'hubPublish', 'hubInstallPlan', 'hubInstall', 'hubInstalled',
  'maestroChats', 'createMaestroChat', 'maestroActions', 'maestroUndo', 'maestroLook',
  'office', 'officeSaveSettings', 'officeSaveLayout', 'officeFitLayout', 'officeLayouts', 'officeStoreLayout', 'officeDropLayout', 'officeSaveLook', 'officeSaveTeam', 'officeDeleteTeam',
  'officeAddTask', 'officeUpdateTask', 'officeDeleteTask', 'officeStartTask', 'officeStopTask', 'officeAnswerTask', 'officeAutoBoard',
  'officeCreateRoom', 'officeLines', 'officeSpeak', 'officeStopRoom', 'officeEndRoom', 'officeDeleteRoom', 'officeActionsToTasks',
  'officeDailyNow', 'officeDailyPreview', 'officeTournament', 'officeDays', 'officePaper', 'officePrintPaper', 'officeJournal', 'officeCheer', 'officeMetrics', 'officeFiles', 'officeFile',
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

api.onInstallProgress = (fn) => {
  const h = (_: unknown, ev: Parameters<typeof fn>[0]) => fn(ev);
  ipcRenderer.on('install-progress', h);
  return () => ipcRenderer.removeListener('install-progress', h);
};

api.onAppUpdate = (fn) => {
  const h = (_: unknown, info: AppUpdateInfo) => fn(info);
  ipcRenderer.on('app-update', h);
  return () => ipcRenderer.removeListener('app-update', h);
};

api.onUsageChanged = (fn) => {
  const h = () => fn();
  ipcRenderer.on('usage-changed', h);
  return () => ipcRenderer.removeListener('usage-changed', h);
};

api.onSchedulesChanged = (fn) => {
  const h = () => fn();
  ipcRenderer.on('schedules-changed', h);
  return () => ipcRenderer.removeListener('schedules-changed', h);
};

api.onBrowserState = (fn) => {
  const h = (_e: unknown, estado: BrowserState) => fn(estado);
  ipcRenderer.on('browser-state', h);
  return () => ipcRenderer.removeListener('browser-state', h);
};

api.onOfficeState = (fn) => {
  const h = (_e: unknown, estado: Parameters<typeof fn>[0]) => fn(estado);
  ipcRenderer.on('office-state', h);
  return () => ipcRenderer.removeListener('office-state', h);
};

api.onOfficeEvent = (fn) => {
  const h = (_e: unknown, ev: Parameters<typeof fn>[0]) => fn(ev);
  ipcRenderer.on('office-event', h);
  return () => ipcRenderer.removeListener('office-event', h);
};

api.onOfficeLine = (fn) => {
  const h = (_e: unknown, l: Parameters<typeof fn>[0]) => fn(l);
  ipcRenderer.on('office-line', h);
  return () => ipcRenderer.removeListener('office-line', h);
};

api.onChatsChanged = (fn) => {
  const h = () => fn();
  ipcRenderer.on('chats-changed', h);
  return () => ipcRenderer.removeListener('chats-changed', h);
};

api.onMaestroAction = (fn) => {
  const h = (_e: unknown, a: Parameters<typeof fn>[0]) => fn(a);
  ipcRenderer.on('maestro-action', h);
  return () => ipcRenderer.removeListener('maestro-action', h);
};

api.onConfigChanged = (fn) => {
  const h = () => fn();
  ipcRenderer.on('config-changed', h);
  return () => ipcRenderer.removeListener('config-changed', h);
};

api.onBrowserActivity = (fn) => {
  const h = (_e: unknown, ev: BrowserActivity) => fn(ev);
  ipcRenderer.on('browser-activity', h);
  return () => ipcRenderer.removeListener('browser-activity', h);
};

api.onBrowserFocusAddress = (fn) => {
  const h = () => fn();
  ipcRenderer.on('browser-focus-address', h);
  return () => ipcRenderer.removeListener('browser-focus-address', h);
};

api.onBrowserToggleDock = (fn) => {
  const h = () => fn();
  ipcRenderer.on('browser-toggle-dock', h);
  return () => ipcRenderer.removeListener('browser-toggle-dock', h);
};

contextBridge.exposeInMainWorld('cardume', api);
