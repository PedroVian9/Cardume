import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrateHome, migrateUserData, rebase } from '../src/core/migrate.ts';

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
