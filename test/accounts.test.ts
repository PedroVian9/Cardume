import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  accountStatus, addAccount, loadAccounts, loginAccount, removeAccount, setDefaultAccount,
} from '../src/engine/index.ts';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const fakeBin = join(fixtures, 'fake-cli.mjs');

function sandbox() {
  const home = mkdtempSync(join(tmpdir(), 'cardume-acc-'));
  process.env.CARDUME_HOME = home;
  return { home, file: join(home, 'accounts.json'), record: join(home, 'record.json') };
}

test('cadastra duas contas do Claude e uma do Codex, cada uma na sua pasta', async () => {
  const { home, file } = sandbox();
  await addAccount('claude', 'conta-1', undefined, file);
  await addAccount('claude', 'conta-2', undefined, file);
  await addAccount('codex', 'pessoal', join(home, 'existente', '.codex'), file);

  const data = await loadAccounts(file);
  assert.equal(data.claude!.default, 'conta-1');
  assert.equal(data.claude!.accounts['conta-2'], join(home, 'accounts', 'claude', 'conta-2'));
  assert.ok(existsSync(join(home, 'accounts', 'claude', 'conta-2')));
  assert.equal(data.codex!.accounts.pessoal, join(home, 'existente', '.codex'));

  await assert.rejects(addAccount('claude', 'conta-1', undefined, file), /já existe/);
  await assert.rejects(addAccount('claude', 'Conta Ruim', undefined, file), /inválido/);
});

test('troca a padrão e remove reatribuindo a padrão', async () => {
  const { file } = sandbox();
  await addAccount('claude', 'a', undefined, file);
  await addAccount('claude', 'b', undefined, file);
  await setDefaultAccount('claude', 'b', file);
  assert.equal((await loadAccounts(file)).claude!.default, 'b');
  await removeAccount('claude', 'b', file);
  const data = await loadAccounts(file);
  assert.equal(data.claude!.default, 'a');
  assert.equal(data.claude!.accounts.b, undefined);
});

test('login e status rodam o CLI oficial com a pasta da conta', async () => {
  const { record } = sandbox();
  process.env.FAKE_RECORD = record;
  delete process.env.FAKE_OUTPUT;
  delete process.env.FAKE_EXIT;

  await loginAccount('claude', '/contas/c2', fakeBin);
  let r = JSON.parse(readFileSync(record, 'utf8'));
  assert.deepEqual(r.args, ['auth', 'login', '--claudeai']);
  assert.equal(r.claudeConfigDir, '/contas/c2');

  await loginAccount('codex', '/contas/cx', fakeBin);
  r = JSON.parse(readFileSync(record, 'utf8'));
  assert.deepEqual(r.args, ['login']);
  assert.equal(r.codexHome, '/contas/cx');

  process.env.FAKE_OUTPUT = join(fixtures, 'claude-status.json');
  const st = await accountStatus('claude', '/contas/c2', fakeBin);
  assert.equal(st.loggedIn, true);
  assert.equal(st.email, 'pedro@empresa.com');

  process.env.FAKE_EXIT = '1';
  delete process.env.FAKE_OUTPUT;
  const cx = await accountStatus('codex', '/contas/cx', fakeBin);
  assert.equal(cx.loggedIn, false);
  delete process.env.FAKE_EXIT;
});
