// IPC e relógio do escritório virtual. Regras em src/core/office/.

import { cpus, freemem, totalmem, uptime } from 'node:os';
import type { Config } from '../core/config.ts';
import type { Store } from '../core/db.ts';
import type { Runner } from '../core/runner.ts';
import { listFiles, readFile } from '../core/office/files.ts';
import { Office } from '../core/office/index.ts';
import { Maestro, type MaestroDeps } from '../core/office/maestro.ts';
import type { ScheduleStore } from '../core/schedule.ts';
import type { AgentKey, DailyInput, OfficeMetrics, OfficeRoomInput, OfficeTaskInput, OfficeTaskPatch, OfficeTeamInput } from '../shared/office.ts';
import { dayKey, minuteOfDay, parseHour } from '../shared/office.ts';
import { cleanLookAt, MAESTRO_REPO } from '../shared/office-maestro.ts';

export function officeModule(deps: {
  store: Store;
  runner: Runner;
  config: () => Config;
  scheduleName: (chatId: string) => string | undefined;
  schedules: () => { lista: ReturnType<ScheduleStore['list']>; ultimas: ReturnType<ScheduleStore['lastRuns']> };
  /** Pasta onde a conversa trabalha. */
  folder: (chatId: string) => string | undefined;
  send: (canal: string, payload: unknown) => void;
  /** O que o Maestro usa fora do escritório: gravar agentes e workflows e mexer na agenda. */
  maestro: Pick<MaestroDeps, 'config' | 'saveAgent' | 'saveWorkflow' | 'deleteFile' | 'schedules' | 'saveSchedule' | 'deleteSchedule' | 'configChanged'>;
}) {
  // Várias mudanças seguidas viram um aviso só.
  let aviso: ReturnType<typeof setTimeout> | undefined;
  let office: Office | undefined;
  const flush = () => {
    if (aviso) clearTimeout(aviso);
    aviso = undefined;
    if (!office) return;
    try { const d = office.delta(); if (d) deps.send('office-state', d); } catch { /* banco fechando */ }
  };
  const changed = () => { aviso ??= setTimeout(flush, 120); };
  office = new Office({
    store: deps.store, runner: deps.runner, config: deps.config, scheduleName: deps.scheduleName, schedules: deps.schedules, changed,
    event: (e) => deps.send('office-event', e), line: (l) => deps.send('office-line', l), chatCreated: () => deps.send('chats-changed', null),
  });
  const o = office;
  o.start();
  const maestro = new Maestro({ ...deps.maestro, office: o, projects: () => deps.store.listProjects(), action: (a) => deps.send('maestro-action', a) });

  // O escritório é um extra: um erro nele nunca derruba o turno de um agente.
  const onEvent = (ev: Parameters<Office['onEvent']>[0]) => {
    try { o.onEvent(ev); } catch (err) { console.error('escritório:', err); }
  };

  let antes = sample();
  const metrics = (): OfficeMetrics => {
    const agora = sample();
    const total = agora.total - antes.total;
    const cpu = total > 0 ? 1 - (agora.livre - antes.livre) / total : 0;
    if (total > 0) antes = agora;
    return { cpu: Math.round(cpu * 100), memoria: totalmem() - freemem(), memoriaTotal: totalmem(), nucleos: cpus().length, modelo: cpus()[0]?.model.trim() ?? '', tempoLigado: uptime() };
  };
  const pasta = (chatId: string): string => {
    const p = deps.folder(String(chatId));
    if (!p) throw new Error('Esta conversa não tem pasta de trabalho.');
    return p;
  };
  const dia = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : dayKey(Date.now()));

  return {
    maestro,
    /** Manda já o que mudou: a planta com a mesa nova chega antes da lista de agentes nova. */
    flush,
    onEvent,
    gate: (g: Parameters<Office['gate']>[0]) => o.gate(g),
    agendaChanged: () => o.agendaChanged(),
    stop: () => { if (aviso) clearTimeout(aviso); o.stop(); },
    handlers: {
      maestroChats: () => deps.store.listAgentChats(MAESTRO_REPO),
      createMaestroChat: (motor: string, modelo?: string, esforco?: string) => deps.store.createMaestroChat(motor === 'codex' ? 'codex' : 'claude', modelo || undefined, esforco || undefined),
      maestroActions: (chatId: string) => maestro.actions(String(chatId)),
      maestroUndo: (id: string) => maestro.undo(String(id)),
      maestroLook: (v: unknown) => maestro.look(cleanLookAt(v)),
      office: () => o.full(),
      officeSaveSettings: (p: unknown) => o.saveSettings(p),
      officeSaveLayout: (l: unknown) => o.saveLayout(l),
      officeFitLayout: (l: unknown, base: unknown) => o.fitLayout(l, base),
      officeLayouts: () => o.layouts(),
      officeStoreLayout: (nome: string, l: unknown) => o.storeLayout(nome, l),
      officeDropLayout: (nome: string) => o.dropLayout(String(nome)),
      officeSaveLook: (k: AgentKey, l: unknown) => o.saveLook(k, l),
      officeSaveTeam: (t: OfficeTeamInput, id?: string) => o.board.saveTeam(t, id),
      officeDeleteTeam: (id: string) => o.board.deleteTeam(String(id)),
      officeAddTask: (t: OfficeTaskInput, comecar?: boolean) => o.board.create({
        projetoId: t.projetoId, titulo: t.titulo, detalhe: t.detalhe, prioridade: t.prioridade, responsavel: t.responsavel, equipe: t.equipe, revisor: t.revisor,
        criterios: t.criterios, etapas: t.etapas, ritmo: t.ritmo, fluxo: t.fluxo,
      }, comecar === true),
      officeUpdateTask: (id: string, p: OfficeTaskPatch) => o.board.update(id, p),
      officeDeleteTask: (id: string) => o.board.remove(id),
      officeStartTask: (id: string) => o.board.start(id),
      officeStopTask: (id: string) => o.board.stop(id),
      officeAnswerTask: (id: string, ok: boolean, nota?: string) => o.board.answer(id, ok === true, typeof nota === 'string' ? nota : ''),
      officeAutoBoard: (projetoId: string, on: boolean) => o.board.setAuto(String(projetoId), on === true),
      officeCreateRoom: (r: OfficeRoomInput) => o.rooms.create(r),
      officeLines: (id: string) => o.data.lines(String(id)),
      officeSpeak: (id: string, texto: string) => o.rooms.speak(id, texto),
      officeStopRoom: (id: string) => o.rooms.stop(id),
      officeEndRoom: (id: string, resumo: boolean) => o.rooms.end(id, resumo === true),
      officeDeleteRoom: (id: string) => o.rooms.remove(id),
      officeActionsToTasks: (id: string, xs: number[]) => o.rooms.actionsToTasks(id, xs),
      officeDailyNow: (d?: DailyInput) => {
        o.life.startDaily({ ...(Array.isArray(d?.agentes) ? { agentes: d.agentes.map(String) } : {}), titulo: d?.titulo, mesa: d?.mesa });
      },
      officeDailyPreview: () => o.life.dailyPreview(),
      officeTournament: () => { o.life.startTournament(true); },
      officeDays: () => o.data.days(),
      officePaper: (d: string) => o.data.paper(dia(d)) ?? null,
      /** Antes da hora: prévia (não vai para o arquivo). Depois: refaz o de hoje. */
      officePrintPaper: () => {
        const hoje = dayKey(Date.now());
        return minuteOfDay(Date.now()) >= parseHour(o.settings().jornal.hora) ? o.life.printPaper(hoje) : { ...o.life.paperFor(hoje), previa: true };
      },
      officeJournal: (d: string) => o.data.journal(dia(d)),
      officeCheer: (k: AgentKey) => o.life.log({ tipo: 'torcida', agente: String(k) }),
      officeMetrics: metrics,
      officeFiles: (chatId: string, caminho: string) => listFiles(pasta(chatId), String(caminho ?? '')),
      officeFile: (chatId: string, caminho: string) => readFile(pasta(chatId), String(caminho ?? '')),
    },
  };
}

function sample(): { livre: number; total: number } {
  let livre = 0;
  let total = 0;
  for (const c of cpus()) { livre += c.times.idle; total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq; }
  return { livre, total };
}
