import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { claudeAdapter } from '../src/engine/claude.ts';
import { codexAdapter } from '../src/engine/codex.ts';
import { minPermission, type PermissionLevel, type RunOptions } from '../src/engine/types.ts';
import { parseAgent, serializeAgent } from '../src/core/config.ts';
import { Store } from '../src/core/db.ts';
import { Runner } from '../src/core/runner.ts';
import type { Config } from '../src/core/config.ts';

const base: RunOptions = { engine: 'claude', prompt: 'oi', cwd: '.' };
const args = (a: typeof claudeAdapter, o: Partial<RunOptions>) => a.buildCommand({ ...base, ...o }).args.join(' ');

test('permissão: flags do claude por nível', () => {
  assert.match(args(claudeAdapter, {}), /--permission-mode acceptEdits/);
  assert.doesNotMatch(args(claudeAdapter, {}), /Bash/);
  assert.match(args(claudeAdapter, { permission: 'leitura' }), /--permission-mode plan/);
  assert.match(args(claudeAdapter, { permission: 'comandos' }), /--permission-mode acceptEdits --allowedTools Bash PowerShell/);
  const total = args(claudeAdapter, { permission: 'total' });
  assert.match(total, /--dangerously-skip-permissions/);
  assert.doesNotMatch(total, /--permission-mode/);
});

test('permissão: flags do codex por nível, inclusive ao retomar', () => {
  assert.match(args(codexAdapter, {}), /--sandbox workspace-write/);
  assert.match(args(codexAdapter, { permission: 'leitura' }), /--sandbox read-only/);
  assert.match(args(codexAdapter, { permission: 'comandos', sessionId: 's1' }), /-c sandbox_mode="workspace-write"/);
  assert.match(args(codexAdapter, { permission: 'total', sessionId: 's1' }), /--dangerously-bypass-approvals-and-sandbox/);
  assert.doesNotMatch(args(codexAdapter, { permission: 'total' }), /--sandbox/);
});

test('permissão: campo do agente lido, gravado e validado', () => {
  const a = parseAgent('---\nnome: qa\nmotor: claude\npermissao: comandos\n---\nTeste.', 'agents/qa.md');
  assert.equal(a.permissao, 'comandos');
  assert.match(serializeAgent(a), /permissao: comandos/);
  assert.throws(() => parseAgent('---\nnome: qa\npermissao: root\n---\n', 'agents/qa.md'), /permissao "root" inválida/);
  assert.equal(minPermission('total', 'editar'), 'editar');
  assert.equal(minPermission('leitura', 'total'), 'leitura');
});

test('permissão: vale o menor entre o agente e o teto da máquina', async () => {
  const config: Config = {
    agents: [
      { nome: 'livre', motor: 'claude', skills: [], instrucoes: '', arquivo: 'agents/livre.md' },
      { nome: 'quer-total', motor: 'claude', permissao: 'total', skills: [], instrucoes: '', arquivo: 'agents/quer-total.md' },
      { nome: 'leitor', motor: 'claude', permissao: 'leitura', skills: [], instrucoes: '', arquivo: 'agents/leitor.md' },
    ],
    skills: [], workflows: [], problemas: [],
  };
  const run = async (teto: PermissionLevel, agente: string) => {
    const store = new Store(':memory:');
    const calls: RunOptions[] = [];
    const runner = new Runner({
      store, config: () => config, accountDir: async () => undefined, emit: () => {}, permissionCeiling: () => teto,
      runTurn: async function* (o) { calls.push(o); yield { type: 'done', text: 'ok' }; },
    });
    const p = store.addProject('p', mkdtempSync(join(tmpdir(), 'cardume-perm-')));
    const c = store.createChat(p.id, { tipo: 'agente', nome: agente });
    await runner.send(c.id, 'oi');
    return [calls[0]!.permission, store.listMessages(c.id).at(-1)!.permissao];
  };
  assert.deepEqual(await run('total', 'livre'), ['total', 'total']);
  assert.deepEqual(await run('comandos', 'quer-total'), ['comandos', 'comandos']);
  assert.deepEqual(await run('total', 'leitor'), ['leitura', 'leitura']);
});
