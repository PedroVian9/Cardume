import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { FOLDERS_KEY, migrateConfigRepo, REPO_KEY } from '../src/core/config-repo.ts';
import { Store } from '../src/core/db.ts';
import { normalizeFolder } from '../src/core/library.ts';
import { migrateHome, migrateUserData, rebase } from '../src/core/migrate.ts';

test('migra chats de projeto e preserva mensagens e sessões existentes', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'cardume-chat-mig-')), 'cardume.db');
  const antigo = new DatabaseSync(path);
  antigo.exec(`
    CREATE TABLE projects (id TEXT PRIMARY KEY, nome TEXT NOT NULL, pasta TEXT NOT NULL, criado_em INTEGER NOT NULL);
    CREATE TABLE chats (
      id TEXT PRIMARY KEY, projeto_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      titulo TEXT NOT NULL, alvo TEXT NOT NULL, modelo TEXT, criado_em INTEGER NOT NULL, atualizado_em INTEGER NOT NULL
    );
    CREATE TABLE messages (
      id TEXT PRIMARY KEY, chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      papel TEXT NOT NULL, autor TEXT, texto TEXT NOT NULL, meta TEXT, criado_em INTEGER NOT NULL, seq INTEGER NOT NULL
    );
    CREATE TABLE sessions (
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE, chave TEXT NOT NULL, motor TEXT NOT NULL,
      conta TEXT NOT NULL, session_id TEXT NOT NULL, atualizado_em INTEGER NOT NULL, PRIMARY KEY (chat_id, chave)
    );
    INSERT INTO projects VALUES ('p', 'projeto', '.', 1);
    INSERT INTO chats VALUES ('c', 'p', 'histórico', '{"tipo":"agente","nome":"qa"}', 'sonnet', 1, 2);
    INSERT INTO messages VALUES ('m', 'c', 'user', NULL, 'mensagem antiga', NULL, 1, 1);
    INSERT INTO sessions VALUES ('c', 'agente:qa', 'claude', '', 'cli', 2);
  `);
  antigo.close();

  const store = new Store(path);
  assert.equal(store.listChats('p')[0]?.previa, 'mensagem antiga');
  assert.equal(store.getChat('c')?.modelo, 'sonnet');
  assert.equal(store.getSession('c', 'agente:qa')?.sessionId, 'cli');
  const novo = store.createAgentChat('equipe', 'qa');
  store.updateChat('c', { conta: 'conta-1', motor: 'codex' });
  store.close();

  // Banco de antes do Maestro: a regra da tabela não aceita a conversa dele.
  const v2 = new DatabaseSync(path);
  const sql = (v2.prepare("SELECT sql FROM sqlite_master WHERE name = 'chats'").get() as { sql: string }).sql;
  const velho = sql.replace("IN ('agente', 'maestro')", "IS 'agente'").replace(/CREATE TABLE "?chats"?/, 'CREATE TABLE velha');
  assert.ok(!velho.includes('maestro'));
  v2.exec(`PRAGMA foreign_keys = OFF; ${velho}; INSERT INTO velha SELECT * FROM chats; DROP TABLE chats; ALTER TABLE velha RENAME TO chats;`);
  v2.close();

  const reaberto = new Store(path);
  assert.deepEqual(reaberto.db.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(reaberto.listAgentChats('equipe')[0]?.id, novo.id);
  assert.equal(reaberto.getChat('c')?.conta, 'conta-1');
  assert.equal(reaberto.getChat('c')?.motor, 'codex', 'o motor escolhido na conversa continua');
  const m = reaberto.createMaestroChat('codex');
  assert.deepEqual(reaberto.listAgentChats('@maestro').map((c) => c.id), [m.id]);
  assert.throws(() => reaberto.updateChat(m.id, { alvo: { tipo: 'direto', motor: 'claude' } }), /pertence/);
  reaberto.deleteProject('p');
  assert.deepEqual(reaberto.listMessages('c'), []);
  assert.equal(reaberto.getSession('c', 'agente:qa'), undefined);
  assert.ok(reaberto.getChat(novo.id));
  reaberto.close();
});

test('rebase troca só o prefixo da pasta antiga, com ou sem ~', () => {
  const antiga = join(homedir(), '.orca');
  const nova = join(homedir(), '.cardume');
  assert.equal(rebase(join(antiga, 'accounts', 'claude', 'c1'), antiga, nova), join(nova, 'accounts', 'claude', 'c1'));
  assert.equal(rebase('~/.orca/repos/cfg', antiga, nova), join(nova, 'repos', 'cfg'));
  assert.equal(rebase(join(homedir(), '.orcax', 'a'), antiga, nova), join(homedir(), '.orcax', 'a'));
  assert.equal(rebase('/existente/.codex', antiga, nova), '/existente/.codex');
});

test('move ~/.orca para ~/.cardume e corrige os caminhos das contas', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'cardume-mig-'));
  const antiga = join(raiz, '.orca');
  const nova = join(raiz, '.cardume');
  mkdirSync(join(antiga, 'accounts', 'claude', 'c1'), { recursive: true });
  writeFileSync(join(antiga, 'accounts.json'), JSON.stringify({
    claude: { default: 'c1', accounts: { c1: join(antiga, 'accounts', 'claude', 'c1') } },
    codex: { accounts: { p: '/existente/.codex' } },
  }));

  assert.equal(migrateHome(antiga, nova), 'movida');
  assert.ok(!existsSync(antiga));
  const data = JSON.parse(readFileSync(join(nova, 'accounts.json'), 'utf8'));
  assert.equal(data.claude.accounts.c1, join(nova, 'accounts', 'claude', 'c1'));
  assert.equal(data.claude.default, 'c1');
  assert.equal(data.codex.accounts.p, '/existente/.codex');

  // Segunda abertura: nada a fazer.
  assert.equal(migrateHome(antiga, nova), 'nada');
});

test('copia o userData antigo e renomeia o banco; não repete', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'cardume-ud-'));
  const antiga = join(raiz, 'Orca');
  const nova = join(raiz, 'cardume');
  mkdirSync(join(antiga, 'Local Storage'), { recursive: true });
  writeFileSync(join(antiga, 'orca.db'), 'banco');
  writeFileSync(join(antiga, 'orca.db-wal'), 'wal');
  writeFileSync(join(antiga, 'Local Storage', 'x.ldb'), 'ls');

  assert.equal(migrateUserData(antiga, nova, 'cardume.db'), true);
  assert.equal(readFileSync(join(nova, 'cardume.db'), 'utf8'), 'banco');
  assert.equal(readFileSync(join(nova, 'cardume.db-wal'), 'utf8'), 'wal');
  assert.ok(existsSync(join(nova, 'Local Storage', 'x.ldb')));
  assert.ok(!existsSync(join(nova, 'orca.db')));
  assert.ok(existsSync(join(antiga, 'orca.db')), 'o antigo fica como backup');

  assert.equal(migrateUserData(antiga, nova, 'cardume.db'), false);
});

test('repositório único vira a primeira pasta, com as conversas de agente dele, uma vez só', () => {
  const repo = join(tmpdir(), 'cardume-equipe', 'agentes');
  const pasta = normalizeFolder(repo);
  const URL_REPO = 'https://github.com/exemplo/agentes.git';
  const novo = () => new Store(join(mkdtempSync(join(tmpdir(), 'cardume-repo-')), 'cardume.db'));

  // Clonado pela URL: as conversas eram guardadas por ela, com mensagens e sessão.
  const s = novo();
  const chat = s.createAgentChat(URL_REPO, 'qa');
  s.addMessage({ chatId: chat.id, papel: 'user', texto: 'mensagem antiga' });
  s.setSession(chat.id, 'agente:qa', { motor: 'claude', conta: '', sessionId: 'sessao-cli' });
  const antesDaUrl = s.createAgentChat(repo, 'qa');
  const deOutro = s.createAgentChat('https://github.com/exemplo/outro.git', 'qa');
  s.setSetting(REPO_KEY, { url: URL_REPO, pasta: repo });
  migrateConfigRepo(s);
  assert.deepEqual(s.getSetting(FOLDERS_KEY), [{ pasta, url: URL_REPO }]);
  assert.deepEqual(s.listAgentChats(pasta).map((c) => c.id).sort(), [chat.id, antesDaUrl.id].sort());
  assert.equal(s.listMessages(chat.id)[0]?.texto, 'mensagem antiga');
  assert.equal(s.getSession(chat.id, 'agente:qa')?.sessionId, 'sessao-cli');
  assert.equal(s.getChat(deOutro.id)?.repoAgente, 'https://github.com/exemplo/outro.git');
  assert.ok(s.getSetting(REPO_KEY), 'o ajuste antigo não é apagado');

  // De novo: quem tirou a pasta da lista não a vê voltar.
  s.setSetting(FOLDERS_KEY, []);
  migrateConfigRepo(s);
  assert.deepEqual(s.getSetting(FOLDERS_KEY), []);
  s.close();

  // Pasta local, sem URL.
  const local = novo();
  const c2 = local.createAgentChat(repo, 'dev');
  local.setSetting(REPO_KEY, { pasta: repo });
  migrateConfigRepo(local);
  assert.deepEqual(local.getSetting(FOLDERS_KEY), [{ pasta }]);
  assert.deepEqual(local.listAgentChats(pasta).map((c) => c.id), [c2.id]);
  local.close();

  // Instalação nova: lista vazia.
  const vazio = novo();
  migrateConfigRepo(vazio);
  assert.deepEqual(vazio.getSetting(FOLDERS_KEY), []);
  vazio.close();
});
