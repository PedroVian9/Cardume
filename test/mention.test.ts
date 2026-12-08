import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitMention } from '../src/shared/api.ts';

test('splitMention separa o texto em volta do @nome chamado', () => {
  assert.deepEqual(splitMention('@gav-devops o que acha?', 'gav-devops'), { antes: '', depois: ' o que acha?' });
  assert.deepEqual(splitMention('pede pro @QA conferir', 'qa'), { antes: 'pede pro ', depois: ' conferir' });
});

test('splitMention ignora e-mail e nome mais comprido', () => {
  assert.equal(splitMention('manda para fulano@qa.com', 'qa'), undefined);
  assert.equal(splitMention('@qa-front confere', 'qa'), undefined);
  assert.equal(splitMention('sem menção', 'qa'), undefined);
});
