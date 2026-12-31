import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commitPaths, git } from '../src/core/git.ts';

test('enviar: uma pasta vazia não impede o commit dos outros arquivos', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cardume-git-'));
  try {
    await git(dir, ['init', '-q', '-b', 'main']);
    await git(dir, ['config', 'user.email', 'teste@exemplo.com']);
    await git(dir, ['config', 'user.name', 'Teste']);
    mkdirSync(join(dir, 'agents'));
    mkdirSync(join(dir, 'skills'));
    writeFileSync(join(dir, 'agents', 'a.md'), 'um');
    writeFileSync(join(dir, 'codigo.txt'), 'fora do envio');
    await git(dir, ['add', '--', 'codigo.txt']);

    await commitPaths(dir, ['agents', 'skills'], 'envio');
    assert.equal((await git(dir, ['log', '--name-only', '--format=%s'])).trim(), 'envio\n\nagents/a.md');

    // Nada novo nos caminhos (só o arquivo de fora preparado): sem commit e sem erro.
    await commitPaths(dir, ['agents', 'skills'], 'de novo');
    assert.equal((await git(dir, ['rev-list', '--count', 'HEAD'])).trim(), '1');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
