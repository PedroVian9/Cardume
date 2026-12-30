// Reuniões e conversas em grupo: cada participante tem a própria conversa no projeto, e o Cardume passa a palavra de um
// para o outro, levando o que foi dito desde a última vez.

import type { Agent, Config } from '../config.ts';
import type { Chat, Message, Project } from '../db.ts';
import { extractWork, mentioned, type AgentKey, type OfficeEvent, type OfficeLine, type OfficeRoom, type OfficeRoomInput, type OfficeSettings, type OfficeTask, type OfficeTaskInput } from '../../shared/office.ts';
import type { Budget } from './board.ts';
import { findByKey } from './life.ts';
import { closingPrompt, roomPrompt, SILENCIO } from './prompts.ts';
import type { OfficeStore } from './store.ts';

export interface RoomDeps {
  office: OfficeStore;
  config: () => Config;
  settings: () => OfficeSettings;
  project: (id: string) => Project | undefined;
  createChat: (projetoId: string, a: Agent, titulo: string) => Chat;
  chat: (id: string) => Chat | undefined;
  /** A última resposta (ou erro) da conversa. */
  lastReply: (chatId: string) => Message | undefined;
  /** Manda e espera a resposta de verdade (inclusive uma pergunta no meio, respondida na conversa). */
  ask: (chatId: string, texto: string, signal: AbortSignal) => Promise<void>;
  isRunning: (chatId: string) => boolean;
  cancel: (chatId: string) => void;
  name: (k: AgentKey) => string;
  budget: Budget;
  addTask: (t: OfficeTaskInput) => OfficeTask;
  now?: () => number;
  log: (e: Omit<OfficeEvent, 'id' | 'dia' | 'em'>) => void;
  line: (l: OfficeLine) => void;
  changed: () => void;
}

export const MAX_PARTICIPANTES = 10;

export class OfficeRooms {
  private readonly deps: RoomDeps;
  private readonly now: () => number;
  private rodando = new Map<string, AbortController>();
  /** Até que fala cada participante já leu (nesta execução do app; depois disso, relê a conversa). */
  private lido = new Map<string, number>();

  constructor(deps: RoomDeps) {
    this.deps = deps;
    this.now = deps.now ?? Date.now;
    for (const r of deps.office.rooms(1000)) if (r.estado === 'rodando') this.save({ ...r, estado: 'aberta', falando: undefined });
  }

  private save(r: OfficeRoom): OfficeRoom {
    const limpa = JSON.parse(JSON.stringify({ ...r, atualizadoEm: this.now() })) as OfficeRoom;
    this.deps.office.saveRoom(limpa);
    this.deps.changed();
    return limpa;
  }
  private must(id: string): OfficeRoom {
    const r = this.deps.office.room(String(id));
    if (!r) throw new Error('Conversa não encontrada.');
    return r;
  }
  private say(salaId: string, autor: string, texto: string, tipo?: OfficeLine['tipo']): OfficeLine {
    const l = this.deps.office.addLine(salaId, autor, texto, this.now(), tipo);
    this.deps.line(l);
    return l;
  }
  private who = (autor: string): string => (autor === 'voce' ? 'A pessoa' : autor === 'sistema' ? 'Cardume' : this.deps.name(autor));

  create(input: OfficeRoomInput): OfficeRoom {
    const titulo = String(input?.titulo ?? '').trim().slice(0, 80);
    if (!titulo) throw new Error('Dê um título.');
    if (!this.deps.project(input.projetoId)) throw new Error('Escolha o projeto da conversa: é na pasta dele que os agentes leem os arquivos.');
    const participantes = [...new Set(input.participantes ?? [])].filter((k) => findByKey(this.deps.config(), k)).slice(0, MAX_PARTICIPANTES);
    if (participantes.length < 2) throw new Error('Escolha pelo menos dois agentes.');
    const agora = this.now();
    const pauta = String(input.pauta ?? '').trim().slice(0, 8000);
    const r = this.save({
      id: this.deps.office.newId(), tipo: input.tipo === 'grupo' ? 'grupo' : 'reuniao', titulo, projetoId: input.projetoId, participantes,
      ...(input.equipe ? { equipe: input.equipe } : {}), ...(pauta ? { pauta } : {}),
      rodadas: Math.min(5, Math.max(1, Math.round(Number(input.rodadas)) || 2)), estado: 'aberta', chats: {}, criadoEm: agora, atualizadoEm: agora,
    });
    if (r.tipo === 'reuniao') void this.run(r.id, r.participantes, r.rodadas);
    return this.must(r.id);
  }

  /** Fala da pessoa. Texto vazio: deixa a conversa seguir mais uma rodada. Com @nome, só quem foi chamado responde. */
  speak(id: string, texto: string): void {
    const r = this.must(id);
    if (r.tipo === 'daily' || r.estado === 'encerrada') throw new Error('Esta conversa já terminou.');
    const t = String(texto ?? '').trim().slice(0, 20_000);
    if (t) this.say(id, 'voce', t);
    this.save(r);
    if (this.rodando.has(id)) return; // quem ainda vai falar já lê
    const cfg = this.deps.config();
    const chamados = t ? mentioned(t, r.participantes.flatMap((k) => { const a = findByKey(cfg, k); return a ? [{ chave: k, nome: a.nome, titulo: a.titulo }] : []; })) : [];
    void this.run(id, chamados.length ? chamados : r.participantes, 1);
  }

  stop(id: string): void {
    this.rodando.get(id)?.abort();
    const r = this.must(id);
    for (const c of Object.values(r.chats)) if (this.deps.isRunning(c)) this.deps.cancel(c);
  }

  remove(id: string): void {
    this.stop(id);
    this.deps.office.deleteRoom(id);
    this.deps.changed();
  }

  stopAll(): void { for (const id of [...this.rodando.keys()]) this.stop(id); }

  private blocked(r: OfficeRoom): string | undefined {
    const s = this.deps.settings();
    if (s.pausado) return 'O escritório está em pausa.';
    const eq = r.equipe ? this.deps.office.teams().find((t) => t.id === r.equipe) : undefined;
    if (this.deps.budget.count() >= s.turnosHora || (eq && this.deps.budget.count(eq.id) >= eq.turnosHora)) return 'O limite de turnos por hora do escritório foi atingido. Aumente nos ajustes ou espere um pouco.';
    return undefined;
  }

  /** Pergunta a um participante, na conversa dele. */
  private async turn(id: string, k: AgentKey, montar: (r: OfficeRoom, novas: OfficeLine[], primeira: boolean) => string, signal: AbortSignal): Promise<{ texto?: string; erro?: string }> {
    let r = this.must(id);
    const agente = findByKey(this.deps.config(), k);
    if (!agente) return { erro: 'não está mais nas pastas de agentes.' };
    const guardada = r.chats[k];
    let chat = guardada ? this.deps.chat(guardada) : undefined;
    const chave = `${id}:${k}`;
    if (!chat) {
      chat = this.deps.createChat(r.projetoId!, agente, `${r.tipo === 'grupo' ? 'Grupo' : 'Reunião'}: ${r.titulo}`);
      this.lido.delete(chave);
      r = { ...r, chats: { ...r.chats, [k]: chat.id } };
    }
    r = this.save({ ...r, falando: k });
    const linhas = this.deps.office.lines(id).filter((l) => l.tipo !== 'silencio' && l.tipo !== 'erro');
    const ate = this.lido.get(chave);
    const novas = linhas.filter((l) => l.id > (ate ?? 0) && l.autor !== k);
    this.lido.set(chave, linhas.at(-1)?.id ?? 0);
    this.deps.budget.spend(r.equipe);
    try { await this.deps.ask(chat.id, montar(r, novas, ate === undefined), signal); } catch (err) { return { erro: (err as Error).message }; }
    if (signal.aborted) return {};
    const m = this.deps.lastReply(chat.id);
    if (!m || m.interrompido) return { erro: 'a fala foi interrompida.' };
    return m.papel === 'error' ? { erro: m.texto.slice(0, 300) } : { texto: m.texto.trim() };
  }

  private async run(id: string, quem: AgentKey[], rodadas: number): Promise<void> {
    if (this.rodando.has(id)) return;
    const ctrl = new AbortController();
    this.rodando.set(id, ctrl);
    this.save({ ...this.must(id), estado: 'rodando' });
    try {
      for (let n = 0; n < rodadas && !ctrl.signal.aborted; n++) {
        let falaram = 0;
        for (const k of quem) {
          if (ctrl.signal.aborted) break;
          const motivo = this.blocked(this.must(id));
          if (motivo) { this.say(id, 'sistema', motivo, 'erro'); ctrl.abort(); break; }
          const r = await this.turn(id, k, (sala, novas, primeira) =>
            roomPrompt(sala, this.deps.name(k), novas, this.who, primeira, sala.participantes.filter((x) => x !== k).map(this.deps.name)), ctrl.signal);
          if (ctrl.signal.aborted) break;
          if (r.erro) this.say(id, k, r.erro, 'erro');
          else if (!r.texto || r.texto.replace(/[.\s]+$/, '').toLowerCase() === SILENCIO) this.say(id, k, 'Nada a acrescentar.', 'silencio');
          else {
            falaram++;
            this.say(id, k, r.texto);
            this.deps.log({ tipo: 'reuniao', agente: k, titulo: this.must(id).titulo });
          }
        }
        if (!falaram) break;
      }
    } catch { /* a sala foi apagada no meio */ } finally {
      this.rodando.delete(id);
      const r = this.deps.office.room(id);
      if (r && r.estado !== 'encerrada') this.save({ ...r, estado: 'aberta', falando: undefined });
    }
  }

  /** Encerra. Com resumo, quem lidera a equipe (ou o primeiro da lista) escreve resumo, decisões e ações. */
  async end(id: string, comResumo: boolean): Promise<void> {
    let r = this.must(id);
    if (r.estado === 'encerrada') return;
    if (this.rodando.has(id)) {
      this.stop(id);
      for (let i = 0; i < 100 && this.rodando.has(id); i++) await new Promise((ok) => setTimeout(ok, 50));
      r = this.must(id);
    }
    if (!comResumo) { this.save({ ...r, estado: 'encerrada', falando: undefined }); return; }
    const motivo = this.blocked(r);
    if (motivo) throw new Error(motivo);
    const lider = this.deps.office.teams().find((t) => t.id === r.equipe)?.lider;
    const quem = lider && r.participantes.includes(lider) ? lider : r.participantes[0]!;
    const ctrl = new AbortController();
    this.rodando.set(id, ctrl);
    this.save({ ...r, estado: 'rodando' });
    try {
      const nomes = r.participantes.flatMap((k) => findByKey(this.deps.config(), k)?.nome ?? []);
      const f = await this.turn(id, quem, (sala, novas) => closingPrompt(sala, novas, this.who, nomes), ctrl.signal);
      r = this.must(id);
      if (ctrl.signal.aborted) { this.save({ ...r, estado: 'aberta', falando: undefined }); return; }
      if (f.erro || !f.texto) {
        this.say(id, quem, f.erro ?? 'Sem resumo.', 'erro');
        this.save({ ...r, estado: 'aberta', falando: undefined });
        return;
      }
      const { texto, bloco } = extractWork(f.texto);
      const acoes = bloco?.acoes?.map((a) => {
        const k = r.participantes.find((p) => { const x = findByKey(this.deps.config(), p); const n = a.responsavel?.replace(/^@/, '').toLowerCase(); return !!n && (x?.nome.toLowerCase() === n || x?.titulo?.toLowerCase() === n); });
        return { titulo: a.titulo, ...(a.detalhe ? { detalhe: a.detalhe } : {}), ...(k ? { responsavel: k } : {}) };
      });
      this.save({ ...r, estado: 'encerrada', falando: undefined, resumo: bloco?.resumo ?? texto, ...(bloco?.decisoes ? { decisoes: bloco.decisoes } : {}), ...(acoes?.length ? { acoes } : {}) });
    } finally {
      this.rodando.delete(id);
    }
  }

  actionsToTasks(id: string, indices: number[]): OfficeRoom {
    const r = this.must(id);
    const quais = new Set(Array.isArray(indices) ? indices : []);
    const acoes = (r.acoes ?? []).map((a, i) => {
      if (!quais.has(i) || a.tarefaId) return a;
      const t = this.deps.addTask({ projetoId: r.projetoId!, titulo: a.titulo, detalhe: [a.detalhe, `Decidido em: ${r.titulo}.`].filter(Boolean).join('\n\n'), responsavel: a.responsavel, equipe: r.equipe });
      return { ...a, tarefaId: t.id };
    });
    return this.save({ ...r, acoes });
  }
}
