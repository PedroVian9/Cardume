// Dados locais do escritório virtual (SQLite, nunca versionados): equipes, quadro, reuniões, diário, jornais e placar.
// O diário guarda tipos, quem e contagens. Texto de mensagem só existe nas falas das salas, como nas conversas do app.

import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  dayKey, type AgentKey, type OfficeEvent, type OfficeLine, type OfficePaper, type OfficeRoom, type OfficeTask, type OfficeTeam, type ScoreRow,
} from '../../shared/office.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS escritorio_equipes (id TEXT PRIMARY KEY, dados TEXT NOT NULL, criado_em INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS escritorio_tarefas (
  id TEXT PRIMARY KEY, projeto_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, dados TEXT NOT NULL, criado_em INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS escritorio_salas (id TEXT PRIMARY KEY, dados TEXT NOT NULL, atualizado_em INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS escritorio_falas (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sala_id TEXT NOT NULL REFERENCES escritorio_salas(id) ON DELETE CASCADE,
  autor TEXT NOT NULL, texto TEXT NOT NULL, tipo TEXT, em INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS escritorio_falas_sala ON escritorio_falas(sala_id, id);
CREATE TABLE IF NOT EXISTS escritorio_diario (
  id INTEGER PRIMARY KEY AUTOINCREMENT, dia TEXT NOT NULL, em INTEGER NOT NULL, tipo TEXT NOT NULL,
  agente TEXT, para TEXT, titulo TEXT, n INTEGER, atividade TEXT
);
CREATE INDEX IF NOT EXISTS escritorio_diario_dia ON escritorio_diario(dia, id);
CREATE TABLE IF NOT EXISTS escritorio_jornais (dia TEXT PRIMARY KEY, dados TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS escritorio_placar (
  agente TEXT PRIMARY KEY, xp INTEGER NOT NULL DEFAULT 0, tarefas INTEGER NOT NULL DEFAULT 0, projetos INTEGER NOT NULL DEFAULT 0, trofeus INTEGER NOT NULL DEFAULT 0
);
`;

type Row = Record<string, unknown>;
const opt = (v: unknown) => (v == null ? undefined : String(v));
const parse = <T>(r: Row): T => JSON.parse(String(r.dados)) as T;

const toEvent = (r: Row): OfficeEvent => ({
  id: Number(r.id), dia: String(r.dia), em: Number(r.em), tipo: r.tipo as OfficeEvent['tipo'],
  ...(r.agente ? { agente: String(r.agente) } : {}), ...(r.para ? { para: String(r.para) } : {}), ...(r.titulo ? { titulo: String(r.titulo) } : {}),
  ...(r.n != null ? { n: Number(r.n) } : {}), ...(r.atividade ? { atividade: r.atividade as OfficeEvent['atividade'] } : {}),
});

/** Linhas por dia: acima disto o diário só guarda o que conta para o jornal. */
const MAX_DIA = 4000;
const LEVES = new Set(['inicio', 'ajudante', 'torcida', 'parou']);

export class OfficeStore {
  private db: DatabaseSync;
  /** Tarefas já lidas, na ordem do quadro. Quem não mudou é sempre o mesmo objeto: ninguém altera uma tarefa no lugar. */
  private quadro?: Map<string, OfficeTask>;

  constructor(db: DatabaseSync) {
    this.db = db;
    db.exec(SCHEMA);
  }

  // Equipes
  teams(): OfficeTeam[] {
    return (this.db.prepare('SELECT dados FROM escritorio_equipes ORDER BY criado_em').all() as Row[]).map((r) => parse<OfficeTeam>(r));
  }
  saveTeam(t: OfficeTeam): void {
    this.db.prepare('INSERT INTO escritorio_equipes (id, dados, criado_em) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET dados = excluded.dados').run(t.id, JSON.stringify(t), t.criadoEm);
  }
  deleteTeam(id: string): void { this.db.prepare('DELETE FROM escritorio_equipes WHERE id = ?').run(id); }

  // Quadro
  tasks(): OfficeTask[] {
    // Apagar um projeto leva as tarefas dele por cascata, sem passar por aqui: a contagem acusa.
    const n = Number((this.db.prepare('SELECT COUNT(*) AS n FROM escritorio_tarefas').get() as Row).n);
    if (this.quadro?.size !== n) {
      const antes = this.quadro;
      this.quadro = new Map((this.db.prepare('SELECT id, dados FROM escritorio_tarefas ORDER BY criado_em').all() as Row[]).map((r) => [String(r.id), antes?.get(String(r.id)) ?? parse<OfficeTask>(r)]));
    }
    return [...this.quadro.values()];
  }
  task(id: string): OfficeTask | undefined {
    const r = this.db.prepare('SELECT dados FROM escritorio_tarefas WHERE id = ?').get(id) as Row | undefined;
    return r && parse<OfficeTask>(r);
  }
  saveTask(t: OfficeTask): void {
    this.db.prepare('INSERT INTO escritorio_tarefas (id, projeto_id, dados, criado_em) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET dados = excluded.dados')
      .run(t.id, t.projetoId, JSON.stringify(t), t.criadoEm);
    this.quadro?.set(t.id, t);
  }
  deleteTask(id: string): void { this.db.prepare('DELETE FROM escritorio_tarefas WHERE id = ?').run(id); this.quadro?.delete(id); }

  // Salas
  rooms(limite = 200): OfficeRoom[] {
    return (this.db.prepare('SELECT dados FROM escritorio_salas ORDER BY atualizado_em DESC LIMIT ?').all(limite) as Row[]).map((r) => parse<OfficeRoom>(r));
  }
  room(id: string): OfficeRoom | undefined {
    const r = this.db.prepare('SELECT dados FROM escritorio_salas WHERE id = ?').get(id) as Row | undefined;
    return r && parse<OfficeRoom>(r);
  }
  saveRoom(s: OfficeRoom): void {
    this.db.prepare('INSERT INTO escritorio_salas (id, dados, atualizado_em) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET dados = excluded.dados, atualizado_em = excluded.atualizado_em')
      .run(s.id, JSON.stringify(s), s.atualizadoEm);
  }
  deleteRoom(id: string): void { this.db.prepare('DELETE FROM escritorio_salas WHERE id = ?').run(id); }
  lines(salaId: string): OfficeLine[] {
    return (this.db.prepare('SELECT * FROM escritorio_falas WHERE sala_id = ? ORDER BY id').all(salaId) as Row[]).map((r) => ({
      id: Number(r.id), salaId: String(r.sala_id), autor: String(r.autor), texto: String(r.texto), em: Number(r.em), ...(r.tipo ? { tipo: r.tipo as OfficeLine['tipo'] } : {}),
    }));
  }
  addLine(salaId: string, autor: string, texto: string, em: number, tipo?: OfficeLine['tipo']): OfficeLine {
    const r = this.db.prepare('INSERT INTO escritorio_falas (sala_id, autor, texto, tipo, em) VALUES (?, ?, ?, ?, ?)').run(salaId, autor, texto, tipo ?? null, em);
    return { id: Number(r.lastInsertRowid), salaId, autor, texto, em, ...(tipo ? { tipo } : {}) };
  }

  // Diário e jornais
  log(e: Omit<OfficeEvent, 'id' | 'dia'>): OfficeEvent | undefined {
    const dia = dayKey(e.em);
    if (LEVES.has(e.tipo)) {
      const n = Number((this.db.prepare('SELECT COUNT(*) AS n FROM escritorio_diario WHERE dia = ?').get(dia) as Row).n);
      if (n >= MAX_DIA) return { ...e, dia, id: -e.em };
    }
    const r = this.db.prepare('INSERT INTO escritorio_diario (dia, em, tipo, agente, para, titulo, n, atividade) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(dia, e.em, e.tipo, e.agente ?? null, e.para ?? null, e.titulo?.slice(0, 120) ?? null, e.n == null ? null : Math.round(e.n), e.atividade ?? null);
    return { ...e, dia, id: Number(r.lastInsertRowid) };
  }
  journal(dia: string): OfficeEvent[] {
    return (this.db.prepare('SELECT * FROM escritorio_diario WHERE dia = ? ORDER BY id').all(dia) as Row[]).map(toEvent);
  }
  journalSince(em: number): OfficeEvent[] {
    return (this.db.prepare('SELECT * FROM escritorio_diario WHERE dia >= ? AND em > ? ORDER BY dia, id').all(dayKey(em), em) as Row[]).map(toEvent);
  }
  hasEvent(dia: string, tipo: OfficeEvent['tipo']): boolean {
    return !!this.db.prepare('SELECT 1 FROM escritorio_diario WHERE dia = ? AND tipo = ? LIMIT 1').get(dia, tipo);
  }
  days(): { dia: string; jornal: boolean }[] {
    return (this.db.prepare(`SELECT dia, MAX(j) AS jornal FROM (SELECT DISTINCT dia, 0 AS j FROM escritorio_diario UNION ALL SELECT dia, 1 FROM escritorio_jornais)
      GROUP BY dia ORDER BY dia DESC`).all() as Row[]).map((r) => ({ dia: String(r.dia), jornal: !!r.jornal }));
  }
  paper(dia: string): OfficePaper | undefined {
    const r = this.db.prepare('SELECT dados FROM escritorio_jornais WHERE dia = ?').get(dia) as Row | undefined;
    return r && parse<OfficePaper>(r);
  }
  savePaper(p: OfficePaper): void {
    this.db.prepare('INSERT INTO escritorio_jornais (dia, dados) VALUES (?, ?) ON CONFLICT(dia) DO UPDATE SET dados = excluded.dados').run(p.dia, JSON.stringify(p));
  }
  /** Apaga o diário antigo (os jornais ficam mais: são pequenos e só têm números). */
  prune(dias: number, agora: number): void {
    const corte = new Date(agora);
    corte.setDate(corte.getDate() - dias);
    this.db.prepare('DELETE FROM escritorio_diario WHERE dia < ?').run(dayKey(corte.getTime()));
    corte.setDate(corte.getDate() - 90);
    this.db.prepare('DELETE FROM escritorio_jornais WHERE dia < ?').run(dayKey(corte.getTime()));
  }

  // Placar
  scores(): ScoreRow[] {
    return (this.db.prepare('SELECT * FROM escritorio_placar ORDER BY xp DESC, tarefas DESC, trofeus DESC, agente').all() as Row[]).map((r) => ({
      agente: String(r.agente), xp: Number(r.xp), tarefas: Number(r.tarefas), projetos: Number(r.projetos), trofeus: Number(r.trofeus),
    }));
  }
  score(agente: AgentKey, d: Partial<Omit<ScoreRow, 'agente'>>): void {
    this.db.prepare(`INSERT INTO escritorio_placar (agente, xp, tarefas, projetos, trofeus) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(agente) DO UPDATE SET xp = xp + excluded.xp, tarefas = tarefas + excluded.tarefas, projetos = projetos + excluded.projetos, trofeus = trofeus + excluded.trofeus`)
      .run(agente, d.xp ?? 0, d.tarefas ?? 0, d.projetos ?? 0, d.trofeus ?? 0);
  }

  /** Conversas paradas numa pergunta do agente: quem perguntou e desde quando. */
  pauses(): { chatId: string; projetoId?: string; autor: string; alvo: string; desde: number; /** Passo do workflow em que parou. */ passo?: number }[] {
    return (this.db.prepare(`SELECT p.chat_id, c.projeto_id, c.alvo, c.atualizado_em, json_extract(p.dados, '$.autor') AS autor, json_extract(p.dados, '$.workflow.passo') AS passo
      FROM pausas p JOIN chats c ON c.id = p.chat_id`).all() as Row[]).map((r) => ({
      chatId: String(r.chat_id), autor: String(r.autor ?? ''), alvo: String(r.alvo), desde: Number(r.atualizado_em), ...(opt(r.projeto_id) ? { projetoId: opt(r.projeto_id) } : {}),
      ...(r.passo != null ? { passo: Number(r.passo) } : {}),
    }));
  }

  newId(): string { return randomUUID(); }
}
