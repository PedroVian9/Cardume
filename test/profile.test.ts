import { test } from 'node:test';
import assert from 'node:assert/strict';
import { machineUser, sameUser, splitLogin } from '../src/core/machine-login.ts';
import { hubIdentity, profileHandlers } from '../src/main/profile.ts';
import { cleanName, MAX_NAME } from '../src/shared/profile.ts';
import type { Store } from '../src/core/db.ts';

function fakeStore(): Store {
  const m = new Map<string, unknown>();
  return { getSetting: (k: string) => m.get(k), setSetting: (k: string, v: unknown) => { if (v === undefined) m.delete(k); else m.set(k, v); } } as unknown as Store;
}

test('formatos do usuário do sistema', () => {
  assert.deepEqual(splitLogin('EMPRESA\\Ana.Dev'), { nome: 'Ana.Dev', dominio: 'EMPRESA', login: 'EMPRESA\\ana.dev' });
  assert.deepEqual(splitLogin('ana@empresa.com'), { nome: 'ana@empresa.com', login: 'ana@empresa.com' });
  assert.equal(splitLogin('ana', 'empresa').login, 'EMPRESA\\ana');
  assert.throws(() => splitLogin('  '), /usuário/);
  assert.equal(machineUser({ USERDOMAIN: 'EMPRESA', USERNAME: 'ana' }, true), 'EMPRESA\\ana');
  assert.equal(machineUser({ USER: 'ana' }, false), 'ana');
  assert.ok(sameUser('EMPRESA\\Ana', 'empresa\\ana'));
  assert.ok(sameUser('.\\ana', 'PC1\\ana', 'PC1'));
  assert.ok(!sameUser('EMPRESA\\ana', 'EMPRESA\\bia'));
});

test('nome: uma linha, sem espaço sobrando, com limite', () => {
  assert.equal(cleanName('  Ana \n  Dias\t'), 'Ana Dias');
  assert.equal(cleanName('João 😀'), 'João 😀');
  assert.equal(cleanName(undefined), '');
  assert.equal([...cleanName('é'.repeat(200))].length, MAX_NAME);
});

test('primeiro acesso pede o nome; depois abre direto e dá para mudar', () => {
  const store = fakeStore();
  assert.deepEqual(profileHandlers({ store }).profile(), {});
  assert.throws(() => profileHandlers({ store }).saveProfile('   '), /nome/);
  assert.deepEqual(profileHandlers({ store }).profile(), {});
  assert.deepEqual(profileHandlers({ store }).saveProfile(' Ana '), { nome: 'Ana' });
  assert.deepEqual(profileHandlers({ store }).profile(), { nome: 'Ana' });
  profileHandlers({ store }).saveProfile('Ana Dias');
  assert.deepEqual(profileHandlers({ store }).profile(), { nome: 'Ana Dias' });
});

test('autor no hub é o usuário do sistema, igual ao das versões com login', () => {
  const store = fakeStore();
  const env = { USERDOMAIN: 'empresa', USERNAME: 'Ana', COMPUTERNAME: 'PC1' };
  profileHandlers({ store }).saveProfile('Aninha');
  assert.equal(hubIdentity(store, env, true), 'EMPRESA\\ana');
  assert.equal(hubIdentity(store, { USER: 'ana' }, false), 'ana');
  // Quem entrava com o e-mail da empresa continua sendo o mesmo autor.
  store.setSetting('sessao:lembrado', { login: 'ana@empresa.com', sistema: 'EMPRESA\\Ana' });
  assert.equal(hubIdentity(store, env, true), 'ana@empresa.com');
  // Login guardado de outro usuário do sistema não vale.
  store.setSetting('sessao:lembrado', { login: 'bia@empresa.com', sistema: 'EMPRESA\\bia' });
  assert.equal(hubIdentity(store, env, true), 'EMPRESA\\ana');
});
