// Dados locais do Cardume (nunca versionados): projetos, chats, mensagens, sessões dos CLIs e ajustes.
// SQLite pelo módulo nativo do Node (node:sqlite), que o Electron também traz.

import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { EngineName, PermissionLevel } from '../engine/types.ts';
import type { FileChange } from './changes.ts';

export interface Project {
  id: string;
  nome: string;
  pasta: string;
  criadoEm: number;
}

export type ChatTarget =
  | { tipo: 'agente'; nome: string }
  | { tipo: 'workflow'; nome: string }
  | { tipo: 'direto'; motor: EngineName };

export interface Chat {
  id: string;
  projetoId: string;
  titulo: string;
  alvo: ChatTarget;
  /** Modelo escolhido no chat (vale para agente chamado direto e para o modo direto). */
  modelo?: string;
  /** Esforço escolhido no chat. */
  esforco?: string;
  criadoEm: number;
  atualizadoEm: number;
  /** Começo da última mensagem, para a lista. */
  previa?: string;
  /** Fixada no topo da lista. */
  fixado?: boolean;
}

/** info: aviso do Cardume na conversa (ex.: passo de workflow pulado). */
export type MessageRole = 'user' | 'assistant' | 'error' | 'info';

export interface ToolUse {
  name: string;
  detail?: string;
}

export interface Message {
  id: string;
  chatId: string;
  papel: MessageRole;
  /** Quem respondeu: nome do agente, ou o motor no modo direto. */
  autor?: string;
  texto: string;
  /** Passo do workflow (1-based) e total, quando veio de um workflow. */
  passo?: number;
  totalPassos?: number;
  workflow?: string;
  modelo?: string;
  esforco?: string;
  /** Nível de permissão com que o turno rodou. */
  permissao?: PermissionLevel;
  ferramentas?: ToolUse[];
  /** Respostas estruturadas que o passo devolveu (campo → valor). */
  respostas?: Record<string, string | number | boolean>;
  /** Tipo do aviso (papel 'info'): passo pulado, refazer a partir de um passo, troca de conta. */
  evento?: 'pulado' | 'refazer' | 'conta';
  /** Arquivos que o agente mexeu neste turno (pasta do projeto no Git). */
  arquivos?: FileChange[];
  criadoEm: number;
}

/** Mensagem encontrada na busca: o chat e um trecho em volta do termo. */
export interface MessageHit {
  chatId: string;
  projetoId: string;
  titulo: string;
  trecho: string;
  criadoEm: number;
}

export interface SessionRow {
  sessionId: string;
  motor: EngineName;
  conta: string;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, pasta TEXT NOT NULL, criado_em INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY,
  projeto_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL,
  alvo TEXT NOT NULL,
  modelo TEXT,
  esforco TEXT,
  fixado INTEGER NOT NULL DEFAULT 0,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS chats_projeto ON chats(projeto_id, atualizado_em DESC);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  papel TEXT NOT NULL,
  autor TEXT,
  texto TEXT NOT NULL,
  meta TEXT,
  criado_em INTEGER NOT NULL,
  seq INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_chat ON messages(chat_id, seq);
CREATE TABLE IF NOT EXISTS sessions (
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  chave TEXT NOT NULL,
  motor TEXT NOT NULL,
  conta TEXT NOT NULL,
  session_id TEXT NOT NULL,
  atualizado_em INTEGER NOT NULL,
  PRIMARY KEY (chat_id, chave)
);
`;

type Row = Record<string, unknown>;

export class Store {
  readonly db: DatabaseSync;
  private seq = 0;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA);
    // Bancos criados antes da coluna de esforço.
    const cols = (this.db.prepare('PRAGMA table_info(chats)').all() as Row[]).map((c) => String(c.name));
    if (!cols.includes('esforco')) this.db.exec('ALTER TABLE chats ADD COLUMN esforco TEXT');
    if (!cols.includes('fixado')) this.db.exec('ALTER TABLE chats ADD COLUMN fixado INTEGER NOT NULL DEFAULT 0');
    const r = this.db.prepare('SELECT MAX(seq) AS s FROM messages').get() as Row | undefined;
    this.seq = Number(r?.s ?? 0);
  }

  close(): void {
    this.db.close();
  }

  // Ajustes ------------------------------------------------------------------

  getSetting<T>(key: string): T | undefined {
    const r = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as Row | undefined;
    return r ? (JSON.parse(String(r.value)) as T) : undefined;
  }

  setSetting(key: string, value: unknown): void {
    if (value === undefined) {
      this.db.prepare('DELETE FROM settings WHERE key = ?').run(key);
      return;
    }
    this.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(key, JSON.stringify(value));
  }

  // Projetos -----------------------------------------------------------------

  listProjects(): Project[] {
    return (this.db.prepare('SELECT * FROM projects ORDER BY nome COLLATE NOCASE').all() as Row[]).map(toProject);
  }

  getProject(id: string): Project | undefined {
    const r = this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Row | undefined;
    return r && toProject(r);
  }

  /** Projeto da pasta (a mesma pasta não vira dois projetos). */
  findProjectByFolder(pasta: string): Project | undefined {
    const norm = (x: string) => x.replace(/[\\/]+$/, '').toLowerCase();
    return this.listProjects().find((p) => norm(p.pasta) === norm(pasta));
  }

  addProject(nome: string, pasta: string): Project {
    const p: Project = { id: randomUUID(), nome: nome.trim() || pasta, pasta, criadoEm: Date.now() };
    this.db.prepare('INSERT INTO projects (id, nome, pasta, criado_em) VALUES (?, ?, ?, ?)').run(p.id, p.nome, p.pasta, p.criadoEm);
    return p;
  }

  renameProject(id: string, nome: string): void {
    this.db.prepare('UPDATE projects SET nome = ? WHERE id = ?').run(nome.trim(), id);
  }

  deleteProject(id: string): void {
    this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  }

  // Chats --------------------------------------------------------------------

  listChats(projetoId: string): Chat[] {
    return (this.db.prepare(`SELECT c.*, (SELECT substr(m.texto, 1, 160) FROM messages m WHERE m.chat_id = c.id ORDER BY m.seq DESC LIMIT 1) AS previa
      FROM chats c WHERE c.projeto_id = ? ORDER BY c.atualizado_em DESC`).all(projetoId) as Row[]).map(toChat);
  }

  getChat(id: string): Chat | undefined {
    const r = this.db.prepare('SELECT * FROM chats WHERE id = ?').get(id) as Row | undefined;
    return r && toChat(r);
  }

  createChat(projetoId: string, alvo: ChatTarget, modelo?: string): Chat {
    const now = Date.now();
    const c: Chat = { id: randomUUID(), projetoId, titulo: 'Nova conversa', alvo, modelo, criadoEm: now, atualizadoEm: now };
    this.db.prepare('INSERT INTO chats (id, projeto_id, titulo, alvo, modelo, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(c.id, projetoId, c.titulo, JSON.stringify(alvo), modelo ?? null, now, now);
    return c;
  }

  updateChat(id: string, patch: Partial<Pick<Chat, 'titulo' | 'alvo' | 'modelo' | 'esforco' | 'fixado'>>): Chat {
    const c = this.getChat(id);
    if (!c) throw new Error('Chat não encontrado.');
    const next = { ...c, ...patch };
    this.db.prepare('UPDATE chats SET titulo = ?, alvo = ?, modelo = ?, esforco = ?, fixado = ? WHERE id = ?')
      .run(next.titulo.trim() || c.titulo, JSON.stringify(next.alvo), next.modelo || null, next.esforco || null, next.fixado ? 1 : 0, id);
    next.titulo = next.titulo.trim() || c.titulo;
    return { ...next, modelo: next.modelo || undefined, esforco: next.esforco || undefined };
  }

  touchChat(id: string): void {
    this.db.prepare('UPDATE chats SET atualizado_em = ? WHERE id = ?').run(Date.now(), id);
  }

  deleteChat(id: string): void {
    this.db.prepare('DELETE FROM chats WHERE id = ?').run(id);
  }

  // Mensagens ----------------------------------------------------------------

  listMessages(chatId: string): Message[] {
    return (this.db.prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY seq').all(chatId) as Row[]).map(toMessage);
  }

  addMessage(m: Omit<Message, 'id' | 'criadoEm'>): Message {
    const msg: Message = { ...m, id: randomUUID(), criadoEm: Date.now() };
    const { id, chatId, papel, autor, texto, criadoEm, ...meta } = msg;
    this.db.prepare('INSERT INTO messages (id, chat_id, papel, autor, texto, meta, criado_em, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, chatId, papel, autor ?? null, texto, JSON.stringify(meta), criadoEm, ++this.seq);
    this.touchChat(chatId);
    return msg;
  }

  /** Busca no texto das mensagens (a mais nova de cada chat primeiro). */
  searchMessages(termo: string, limite = 40): MessageHit[] {
    const t = termo.trim();
    if (!t) return [];
    const like = `%${t.replace(/[!%_]/g, (c) => `!${c}`)}%`;
    const rows = this.db.prepare(`SELECT m.chat_id, m.texto, m.criado_em, c.projeto_id, c.titulo FROM messages m
      JOIN chats c ON c.id = m.chat_id
      WHERE m.papel IN ('user', 'assistant') AND m.texto LIKE ? ESCAPE '!'
      ORDER BY m.seq DESC LIMIT ?`).all(like, limite * 5) as Row[];
    const out: MessageHit[] = [];
    const seen = new Set<string>();
    for (const r of rows) {
      const chatId = String(r.chat_id);
      if (seen.has(chatId)) continue;
      seen.add(chatId);
      out.push({ chatId, projetoId: String(r.projeto_id), titulo: String(r.titulo), trecho: snippet(String(r.texto), t), criadoEm: Number(r.criado_em) });
      if (out.length >= limite) break;
    }
    return out;
  }

  // Sessões dos CLIs ---------------------------------------------------------

  getSession(chatId: string, chave: string): SessionRow | undefined {
    const r = this.db.prepare('SELECT * FROM sessions WHERE chat_id = ? AND chave = ?').get(chatId, chave) as Row | undefined;
    return r && { sessionId: String(r.session_id), motor: r.motor as EngineName, conta: String(r.conta) };
  }

  setSession(chatId: string, chave: string, s: SessionRow): void {
    this.db.prepare(`INSERT INTO sessions (chat_id, chave, motor, conta, session_id, atualizado_em) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(chat_id, chave) DO UPDATE SET motor = excluded.motor, conta = excluded.conta,
      session_id = excluded.session_id, atualizado_em = excluded.atualizado_em`)
      .run(chatId, chave, s.motor, s.conta, s.sessionId, Date.now());
  }

  clearSession(chatId: string, chave: string): void {
    this.db.prepare('DELETE FROM sessions WHERE chat_id = ? AND chave = ?').run(chatId, chave);
  }
}

/** Trecho de ~120 caracteres em volta do termo, numa linha só. */
export function snippet(texto: string, termo: string): string {
  const flat = texto.replace(/\s+/g, ' ').trim();
  const i = flat.toLowerCase().indexOf(termo.toLowerCase());
  if (i < 0) return flat.slice(0, 120);
  const ini = Math.max(0, i - 40);
  const fim = Math.min(flat.length, i + termo.length + 80);
  return `${ini > 0 ? '…' : ''}${flat.slice(ini, fim)}${fim < flat.length ? '…' : ''}`;
}

function toProject(r: Row): Project {
  return { id: String(r.id), nome: String(r.nome), pasta: String(r.pasta), criadoEm: Number(r.criado_em) };
}

function toChat(r: Row): Chat {
  return {
    id: String(r.id),
    projetoId: String(r.projeto_id),
    titulo: String(r.titulo),
    alvo: JSON.parse(String(r.alvo)) as ChatTarget,
    modelo: r.modelo ? String(r.modelo) : undefined,
    esforco: r.esforco ? String(r.esforco) : undefined,
    criadoEm: Number(r.criado_em),
    atualizadoEm: Number(r.atualizado_em),
    ...(Number(r.fixado) ? { fixado: true } : {}),
    ...(r.previa ? { previa: String(r.previa).replace(/\s+/g, ' ').trim() } : {}),
  };
}

function toMessage(r: Row): Message {
  const meta = r.meta ? (JSON.parse(String(r.meta)) as Partial<Message>) : {};
  return {
    ...meta,
    id: String(r.id),
    chatId: String(r.chat_id),
    papel: r.papel as MessageRole,
    autor: r.autor ? String(r.autor) : undefined,
    texto: String(r.texto),
    criadoEm: Number(r.criado_em),
  };
}
