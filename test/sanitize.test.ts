import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskEmails, sanitize } from '../src/core/sanitize.ts';

test('máscara de dados pessoais e segredos', () => {
  const s = sanitize('[Usu: maria] cpf 123.456.789-09 cnpj 12.345.678/0001-95 email a.b@x.com password=abc123 Authorization: Bearer abcdefghijklmnop token ghp_abcdefghijklmnopqrstuvwxyz0123');
  assert.doesNotMatch(s, /maria|123\.456|12\.345|a\.b@x|abc123|abcdefghijklmnop|ghp_/);
  assert.match(s, /\[Usu: \*\*\*\]/);
});

test('e-mails: varredura linear dá o mesmo resultado da regex', () => {
  const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/g;
  const casos = ['ana.dev+x@exemplo.com.br e b@c.d', 'x@y', '@a.b', 'a@b.'];
  const partes = ['a', 'B', '_', '9', '.', '$', ' ', ':', '(', "'", '"', '-', '@', '+', '..', '\n'];
  let seed = 11;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 20000; i++) {
    let s = '';
    for (let k = 1 + Math.floor(rnd() * 12); k > 0; k--) s += partes[Math.floor(rnd() * partes.length)];
    casos.push(s);
  }
  for (const s of casos) assert.equal(maskEmails(s), s.replace(EMAIL, '<email>'), JSON.stringify(s));
});
