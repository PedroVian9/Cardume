import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/core/db.ts';
import { Runner, buildInstructions, stepPrompt } from '../src/core/runner.ts';
import type { RunEvent } from '../src/core/runner.ts';
import type { Config } from '../src/core/config.ts';
import type { EngineEvent, RunOptions } from '../src/engine/types.ts';

const pasta = mkdtempSync(join(tmpdir(), 'orca-proj-'));

const config: Config = {
  agents: [
    { nome: 'backend', motor: 'claude', modelo: 'opus', skills: ['api'], instrucoes: 'Cuide da API.', arquivo: 'agents/backend.md' },
    { nome: 'qa', motor: 'codex', modelo: 'gpt-5', skills: [], instrucoes: 'Teste.', arquivo: 'agents/qa.md' },
  ],
  skills: [{ nome: 'api', descricao: 'REST', conteudo: 'Use JSON.', pasta: '/skills/api', arquivo: 'skills/api/SKILL.md' }],
  workflows: [{ nome: 'corrigir', passos: [{ agente: 'backend' }, { agente: 'qa', modelo: 'sonnet' }], arquivo: 'workflows/corrigir.yaml' }],
  problemas: [],
};

function setup(script: (opts: RunOptions, n: number) => EngineEvent[]) {
  const store = new Store(':memory:');
  const calls: RunOptions[] = [];
  const events: RunEvent[] = [];
  const runner = new Runner({
    store,
    config: () => config,
    accountDir: async (m) => (m === 'claude' ? '/contas/c1' : undefined),
    emit: (e) => events.push(e),
    runTurn: async function* (opts) {
      calls.push(opts);
      for (const e of script(opts, calls.length)) yield e;
    },
  });
  const proj = store.addProject('api', pasta);
  return { store, runner, calls, events, proj };
}

test('agente direto: modelo do chat, instruções com skills, sessão guardada e retomada', async () => {
  const { store, runner, calls, proj } = setup((_o, n) => [
    { type: 'session', sessionId: 's1' },
    { type: 'text', text: `resposta ${n}` },
    { type: 'done', sessionId: 's1', text: `resposta ${n}` },
  ]);
  const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'backend' }, 'sonnet');
  await runner.send(chat.id, 'oi');
  await runner.send(chat.id, 'e aí?');

  assert.equal(calls[0]!.engine, 'claude');
  assert.equal(calls[0]!.model, 'sonnet');
  assert.equal(calls[0]!.cwd, pasta);
  assert.equal(calls[0]!.accountDir, '/contas/c1');
  assert.match(calls[0]!.instructions!, /Cuide da API[\s\S]*Skill: api[\s\S]*Use JSON/);
  assert.equal(calls[0]!.sessionId, undefined);
  assert.equal(calls[1]!.sessionId, 's1');

  const msgs = store.listMessages(chat.id);
  assert.deepEqual(msgs.map((m) => [m.papel, m.texto]), [['user', 'oi'], ['assistant', 'resposta 1'], ['user', 'e aí?'], ['assistant', 'resposta 2']]);
  assert.equal(store.getChat(chat.id)!.titulo, 'oi');
});

test('agente sem modelo no chat usa o do agente', async () => {
  const { store, runner, calls, proj } = setup(() => [{ type: 'done', text: 'ok' }]);
  const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'backend' });
  await runner.send(chat.id, 'oi');
  assert.equal(calls[0]!.model, 'opus');
});

test('workflow: sequencial, override do passo e saída do anterior no prompt', async () => {
  const { store, runner, calls, proj } = setup((o) => [{ type: 'done', text: `feito por ${o.engine}` }]);
  const chat = store.createChat(proj.id, { tipo: 'workflow', nome: 'corrigir' });
  await runner.send(chat.id, 'corrija o bug 42');

  assert.equal(calls.length, 2);
  assert.equal(calls[0]!.model, 'opus');
  assert.equal(calls[0]!.prompt, 'corrija o bug 42');
  assert.equal(calls[1]!.engine, 'codex');
  assert.equal(calls[1]!.model, 'sonnet');
  assert.equal(calls[1]!.prompt, stepPrompt('corrija o bug 42', { agente: 'backend', saida: 'feito por claude' }));
  assert.ok(calls.every((c) => c.sessionId === undefined));
  const msgs = store.listMessages(chat.id).filter((m) => m.papel === 'assistant');
  assert.deepEqual(msgs.map((m) => [m.autor, m.passo, m.totalPassos]), [['backend', 1, 2], ['qa', 2, 2]]);
});

test('workflow para no passo com erro', async () => {
  const { store, runner, calls, proj } = setup(() => [{ type: 'error', message: 'Limite de uso atingido' }]);
  const chat = store.createChat(proj.id, { tipo: 'workflow', nome: 'corrigir' });
  await runner.send(chat.id, 'x');
  assert.equal(calls.length, 1);
  const last = store.listMessages(chat.id).at(-1)!;
  assert.equal(last.papel, 'error');
  assert.equal(last.texto, 'Limite de uso atingido');
});

test('sessão perdida no CLI: recomeça uma vez sem sessão', async () => {
  const { store, runner, calls, proj } = setup((o) =>
    o.sessionId ? [{ type: 'error', message: 'No conversation found with session ID: s-old' }] : [{ type: 'done', sessionId: 's-new', text: 'ok' }]);
  const chat = store.createChat(proj.id, { tipo: 'direto', motor: 'claude' });
  store.setSession(chat.id, 'direto:claude', { sessionId: 's-old', motor: 'claude', conta: '/contas/c1' });
  await runner.send(chat.id, 'oi');
  assert.deepEqual(calls.map((c) => c.sessionId), ['s-old', undefined]);
  assert.equal(store.getSession(chat.id, 'direto:claude')!.sessionId, 's-new');
});

test('trocar de conta começa sessão nova', async () => {
  const { store, runner, calls, proj } = setup(() => [{ type: 'done', sessionId: 's2', text: 'ok' }]);
  const chat = store.createChat(proj.id, { tipo: 'direto', motor: 'claude' });
  store.setSession(chat.id, 'direto:claude', { sessionId: 's1', motor: 'claude', conta: '/contas/outra' });
  await runner.send(chat.id, 'oi');
  assert.equal(calls[0]!.sessionId, undefined);
});

test('cancelar guarda o texto parcial', async () => {
  const { store, runner, proj, events } = setup(() => []);
  const chat = store.createChat(proj.id, { tipo: 'direto', motor: 'codex' });
  // runTurn que espera o cancelamento
  (runner as any).deps.runTurn = async function* (o: RunOptions) {
    yield { type: 'text', text: 'meio' } as EngineEvent;
    await new Promise((r) => o.signal!.addEventListener('abort', r));
    yield { type: 'error', message: 'Execução cancelada.' } as EngineEvent;
  };
  const p = runner.send(chat.id, 'oi');
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(runner.isRunning(chat.id));
  runner.cancel(chat.id);
  await p;
  assert.match(store.listMessages(chat.id).at(-1)!.texto, /meio[\s\S]*interrompido/);
  assert.equal(events.at(-1)!.tipo, 'fim');
});

test('buildInstructions sem skills devolve só as instruções', () => {
  assert.equal(buildInstructions({ nome: 'x', instrucoes: ' oi ', skills: [] }, []), 'oi');
});
