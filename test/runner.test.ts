import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/core/db.ts';
import { extractQuestion } from '../src/core/question.ts';
import { Runner, buildInstructions, mentionedAgent } from '../src/core/runner.ts';
import type { BrowserAccessRequest, RunEvent, RunnerDeps } from '../src/core/runner.ts';
import type { Config } from '../src/core/config.ts';
import type { EngineEvent, RunOptions } from '../src/engine/types.ts';

const pasta = mkdtempSync(join(tmpdir(), 'cardume-proj-'));

const question = 'Preciso do ambiente.\n\n```pergunta\n{"pergunta":"Qual ambiente?","opcoes":["Teste","Homologação"]}\n```';

test('lê pergunta final e aceita texto depois do bloco e mantém bloco inválido como texto', () => {
  assert.deepEqual(extractQuestion(question), { texto: 'Preciso do ambiente.', pergunta: { pergunta: 'Qual ambiente?', opcoes: ['Teste', 'Homologação'] } });
  assert.deepEqual(extractQuestion(question + '\nMais texto'), { texto: 'Preciso do ambiente.\n\nMais texto', pergunta: { pergunta: 'Qual ambiente?', opcoes: ['Teste', 'Homologação'] } });
  const eco = 'Veja.\n\nQual ambiente?\n\n```pergunta\n{"pergunta":"Qual ambiente?"}\n```';
  assert.deepEqual(extractQuestion(eco), { texto: 'Veja.', pergunta: { pergunta: 'Qual ambiente?' } });
  const rica = '```pergunta\n{"pergunta":"Quais?","opcoes":[{"rotulo":"A","descricao":"x"},"B"],"multipla":true}\n```';
  assert.deepEqual(extractQuestion(rica), { texto: '', pergunta: { pergunta: 'Quais?', opcoes: ['A', 'B'], descricoes: ['x', ''], multipla: true } });
  const invalida = '```pergunta\n{"pergunta":"", "opcoes":[42]}\n```';
  assert.deepEqual(extractQuestion(invalida), { texto: invalida });
});

const config: Config = {
  agents: [
    { nome: 'backend', motor: 'claude', modelo: 'opus', skills: ['api'], instrucoes: 'Cuide da API.', arquivo: 'agents/backend.md' },
    { nome: 'qa', motor: 'codex', modelo: 'gpt-5', skills: [], instrucoes: 'Teste.', arquivo: 'agents/qa.md' },
    { nome: 'cacador', motor: 'claude', skills: [], instrucoes: 'Ache bugs.', arquivo: 'agents/cacador.md' },
  ],
  skills: [{ nome: 'api', descricao: 'REST', conteudo: 'Use JSON.', pasta: '/skills/api', arquivo: 'skills/api/SKILL.md' }],
  workflows: [
    { nome: 'corrigir', passos: [{ agente: 'backend' }, { agente: 'qa', modelo: 'sonnet' }], arquivo: 'workflows/corrigir.yaml' },
    { nome: 'caca', passos: [{ agente: 'cacador' }, { agente: 'qa' }], arquivo: 'workflows/caca.yaml' },
  ],
  problemas: [],
};

function setup(script: (opts: RunOptions, n: number) => EngineEvent[], extra: Partial<RunnerDeps> = {}) {
  const store = new Store(':memory:');
  const calls: RunOptions[] = [];
  const events: RunEvent[] = [];
  const runner = new Runner({
    store,
    agentChatDir: (chat) => {
      const dir = join(pasta, 'agent-chats', chat.id);
      mkdirSync(dir, { recursive: true });
      return dir;
    },
    config: () => config,
    accountDir: async (m) => (m === 'claude' ? '/contas/c1' : undefined),
    emit: (e) => events.push(e),
    runTurn: async function* (opts) {
      calls.push(opts);
      for (const e of script(opts, calls.length)) yield e;
    },
    ...extra,
  });
  const proj = store.addProject('api', pasta);
  return { store, runner, calls, events, proj };
}

test('atividade de subagente é atualizada ao vivo e preservada no histórico do chat', async () => {
  const activity = { id: 'child', motor: 'codex', nome: 'Subagente Codex', tarefa: 'Revisar diff', status: 'running' } as const;
  const { store, runner, events, proj } = setup(() => [
    { type: 'subagent', activity },
    { type: 'subagent', activity: { id: 'child', motor: 'codex', status: 'completed' } },
    { type: 'done', text: 'Pronto' },
  ]);
  try {
    const chat = store.createChat(proj.id, { tipo: 'direto', motor: 'codex' });
    await runner.send(chat.id, 'Pedido');
    const completed = { ...activity, status: 'completed' };
    assert.deepEqual(events.filter((ev) => ev.tipo === 'subagente').map((ev) => [ev.indice, ev.atividade]), [[0, activity], [0, completed]]);
    assert.deepEqual(store.listMessages(chat.id).at(-1)?.subagentes, [completed]);
    assert.equal(store.listMessages(chat.id).at(-1)?.motor, 'codex');
    assert.equal(runner.liveState(chat.id), undefined);
  } finally {
    store.close();
  }
});

test('modo direto também mostra a pergunta como cartão e guarda a pausa', async () => {
  const { store, runner, calls, proj } = setup(() => [{ type: 'done', sessionId: 's-direto', text: question }]);
  const chat = store.createChat(proj.id, { tipo: 'direto', motor: 'claude' });
  await runner.send(chat.id, 'Pedido');
  assert.match(calls[0]?.instructions ?? '', /pergunta/);
  assert.equal(calls[0]?.ask, true);
  const msg = store.listMessages(chat.id).at(-1);
  assert.equal(msg?.texto, 'Preciso do ambiente.');
  assert.deepEqual(msg?.pergunta, { pergunta: 'Qual ambiente?', opcoes: ['Teste', 'Homologação'] });
  assert.ok(store.getPause(chat.id));
  store.close();
});

for (const motor of ['claude', 'codex'] as const) {
  test(`workflow de ${motor} retoma a conta e a definição gravadas após reabrir o banco`, async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'cardume-pausa-')), 'cardume.db');
    const calls: RunOptions[] = [];
    let conta = '/primeira';
    const cfg = structuredClone(config);
    cfg.agents[0]!.motor = motor;
    const original = cfg.workflows[0]!;
    const deps = {
      config: () => cfg,
      accountDir: async () => conta,
      emit: () => {},
      runTurn: async function* (opts: RunOptions): AsyncGenerator<EngineEvent> {
        calls.push(opts);
        if (calls.length === 1) yield { type: 'done', sessionId: 'pausada', text: question };
        else yield { type: 'done', text: calls.length === 2 ? 'Ambiente definido.' : 'Segundo passo concluído.' };
      },
    };
    let store = new Store(path);
    const project = store.addProject('Projeto', pasta);
    const chat = store.createChat(project.id, { tipo: 'workflow', nome: original.nome });
    await new Runner({ ...deps, store }).send(chat.id, 'Pedido original');
    assert.equal(calls.length, 1);
    assert.equal(store.listChats(project.id)[0]?.aguardando, true);
    assert.equal(store.getPause(chat.id)?.workflow?.passo, 1);
    store.close();

    store = new Store(path);
    try {
      conta = '/segunda';
      cfg.workflows = [{ ...original, passos: [{ agente: 'backend' }] }];
      cfg.agents = [];
      await new Runner({ ...deps, store }).send(chat.id, 'Teste');
      assert.equal(calls.length, 3);
      assert.equal(calls[1]?.sessionId, 'pausada');
      assert.equal(calls[1]?.accountDir, '/primeira');
      assert.equal(calls[1]?.engine, motor);
      assert.equal(calls[1]?.prompt, 'Teste');
      assert.equal(calls[2]?.accountDir, '/segunda');
      assert.match(calls[2]!.prompt, /Pedido original[\s\S]*Ambiente definido/);
      assert.equal(store.getPause(chat.id), undefined);
      assert.equal(store.listChats(project.id)[0]?.aguardando, undefined);
    } finally {
      store.close();
    }
  });
}

test('pergunta tem precedência sobre respostas e sessão perdida usa pergunta e resposta no novo turno', async () => {
  const cfg = structuredClone(config);
  cfg.workflows[0]!.passos[0]!.respostas = [{ nome: 'status', tipo: 'texto' }];
  cfg.workflows[0]!.passos[1]!.recebe = ['respostas'];
  const store = new Store(':memory:');
  const chat = store.createChat(store.addProject('QA', pasta).id, { tipo: 'workflow', nome: 'corrigir' });
  const calls: RunOptions[] = [];
  const runner = new Runner({
    store, config: () => cfg, accountDir: async () => '/conta', emit: () => {},
    runTurn: async function* (opts) {
      calls.push(opts);
      if (calls.length === 1) yield { type: 'done', sessionId: 'antiga', text: question + '\n```json\n{"status":"provisório"}\n```' };
      else if (opts.sessionId) yield { type: 'error', message: 'No conversation found' };
      else if (calls.length === 3) yield { type: 'done', text: '```json\n{"status":"final"}\n```' };
      else yield { type: 'done', text: 'OK' };
    },
  });
  await runner.send(chat.id, 'Pedido singular');
  assert.equal(store.listMessages(chat.id).at(-1)?.respostas, undefined);
  await runner.send(chat.id, 'Ambiente B');
  assert.equal(calls.length, 4);
  assert.equal(calls[2]?.sessionId, undefined);
  assert.equal(calls[2]?.accountDir, '/conta');
  assert.match(calls[2]!.prompt, /Pedido singular[\s\S]*Qual ambiente\?[\s\S]*Ambiente B/);
  assert.match(calls[3]!.prompt, /status: final/);
  store.close();
});

test('encerrar e refazer descartam a pausa e preservam o pedido original para refazer', async () => {
  const { store, runner, calls, proj } = setup((_opts, n) => n === 1 || n === 2 ? [
    { type: 'done', sessionId: 'pausa', text: question },
  ] : [{ type: 'done', text: 'OK' }]);
  const chat = store.createChat(proj.id, { tipo: 'workflow', nome: 'corrigir' });
  await runner.send(chat.id, 'Primeiro pedido');
  runner.discardPause(chat.id);
  assert.equal(store.getPause(chat.id), undefined);
  await runner.send(chat.id, 'Outro pedido');
  await runner.rerun(chat.id, 1);
  assert.equal(calls[2]?.prompt, 'Outro pedido');
  assert.equal(calls[2]?.sessionId, undefined);
  assert.equal(store.getPause(chat.id), undefined);
  store.close();
});

test('workflow concluído: mensagem solta não reinicia; @agente responde e refazer roda de novo', async () => {
  const { store, runner, calls, proj } = setup(() => [{ type: 'done', text: 'OK' }]);
  const chat = store.createChat(proj.id, { tipo: 'workflow', nome: 'corrigir' });
  await runner.send(chat.id, 'Pedido');
  assert.equal(calls.length, 2);
  const antes = store.listMessages(chat.id).length;

  await runner.send(chat.id, 'O QA nunca testa local?');
  assert.equal(calls.length, 2, 'não rodou nenhum passo');
  const msgs = store.listMessages(chat.id);
  assert.equal(msgs.length, antes + 1);
  assert.equal(msgs.at(-1)?.papel, 'info');

  await runner.send(chat.id, '@backend e o QA testa local?');
  assert.equal(calls.length, 3, 'o agente chamado respondeu');

  await runner.rerun(chat.id, 1);
  assert.equal(calls.length, 5, 'refazer roda o workflow de novo');
  store.close();
});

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

test('agente com modelo fixo: o chat escolhe outro modelo e até outro motor', async () => {
  const { store, runner, calls, proj } = setup((_o, n) => [{ type: 'done', sessionId: `s${n}`, text: 'ok' }]);
  const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'backend' });
  store.updateChat(chat.id, { modelo: 'sonnet' });
  await runner.send(chat.id, 'mesmo motor');
  assert.equal(calls[0]!.engine, 'claude');
  assert.equal(calls[0]!.model, 'sonnet');

  // Outro motor: o modelo e o esforço do agente (do Claude) não valem; a sessão do Claude não continua.
  store.updateChat(chat.id, { motor: 'codex', modelo: undefined });
  await runner.send(chat.id, 'sem modelo');
  assert.equal(calls[1]!.engine, 'codex');
  assert.equal(calls[1]!.model, undefined);
  assert.equal(calls[1]!.sessionId, undefined);
  assert.match(calls[1]!.instructions!, /Cuide da API[\s\S]*Skill: api/);

  store.updateChat(chat.id, { modelo: 'gpt-5' });
  await runner.send(chat.id, 'com modelo');
  assert.equal(calls[2]!.engine, 'codex');
  assert.equal(calls[2]!.model, 'gpt-5');
  assert.equal(store.listMessages(chat.id).at(-1)?.motor, 'codex');

  // Trocar de alvo descarta o motor escolhido.
  assert.equal(store.updateChat(chat.id, { alvo: { tipo: 'agente', nome: 'qa' } }).motor, undefined);
  assert.equal(store.getChat(chat.id)!.motor, undefined);
  store.close();
});

test('motor escolhido no chat fica gravado no banco', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'cardume-motor-')), 'cardume.db');
  let store = new Store(path);
  const chat = store.createChat(store.addProject('api', pasta).id, { tipo: 'agente', nome: 'backend' });
  assert.equal(store.updateChat(chat.id, { motor: 'codex', modelo: 'gpt-5' }).motor, 'codex');
  store.close();
  store = new Store(path);
  assert.equal(store.getChat(chat.id)!.motor, 'codex');
  assert.equal(store.getChat(chat.id)!.modelo, 'gpt-5');
  store.close();
});

test('conversas sem projeto têm histórico, pasta e sessão próprios', async () => {
  const { store, runner, calls, proj } = setup((_opts, n) => [{ type: 'done', sessionId: `s${n}`, text: 'ok' }]);
  const normal = store.createChat(proj.id, { tipo: 'agente', nome: 'backend' });
  const chat = store.createAgentChat('equipe', 'backend', 'sonnet', 'high');
  const outra = store.createAgentChat('equipe', 'backend');
  store.createAgentChat('outra-equipe', 'backend');

  await runner.send(chat.id, 'pedido exclusivo');
  await runner.send(outra.id, 'outra conversa');
  await runner.send(chat.id, 'continue');

  assert.equal(chat.projetoId, undefined);
  assert.deepEqual(store.listChats(proj.id).map((c) => c.id), [normal.id]);
  assert.deepEqual(new Set(store.listAgentChats('equipe').map((c) => c.id)), new Set([chat.id, outra.id]));
  assert.equal(calls[0]!.cwd, join(pasta, 'agent-chats', chat.id));
  assert.notEqual(calls[1]!.cwd, calls[0]!.cwd);
  assert.equal(calls[2]!.cwd, calls[0]!.cwd);
  assert.equal(calls[0]!.model, 'sonnet');
  assert.equal(calls[0]!.effort, 'high');
  assert.equal(calls[1]!.sessionId, undefined);
  assert.equal(calls[2]!.sessionId, 's1');
  assert.equal(store.searchMessages('exclusivo', 40, 'equipe')[0]?.chatId, chat.id);
  assert.deepEqual(store.searchMessages('exclusivo', 40, 'outra-equipe'), []);
  assert.throws(() => store.updateChat(chat.id, { alvo: { tipo: 'agente', nome: 'qa' } }), /pertence ao agente/);
  store.renameChatAgent('equipe', 'backend', 'backend-novo');
  assert.deepEqual(store.getChat(chat.id)?.alvo, { tipo: 'agente', nome: 'backend-novo', pasta: 'equipe' });
  assert.equal(store.getSession(chat.id, 'agente')?.sessionId, 's3');
  store.deleteProject(proj.id);
  assert.equal(store.getChat(normal.id), undefined);
  assert.equal(store.listMessages(chat.id).length, 4);
  store.deleteChat(chat.id);
  assert.deepEqual(store.listMessages(chat.id), []);
  assert.equal(store.getSession(chat.id, 'agente'), undefined);
  store.close();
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
  assert.equal(calls[1]!.prompt, '## Pedido original\ncorrija o bug 42\n\n## Saída do passo anterior (agente backend)\nfeito por claude');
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

test('troca de conta: aviso no chat e sessão nova na outra conta', async () => {
  const store = new Store(':memory:');
  const calls: RunOptions[] = [];
  let conta: string | { dir?: string; aviso?: string } = '/c1';
  const runner = new Runner({
    store,
    config: () => config,
    accountDir: async () => conta,
    emit: () => {},
    runTurn: async function* (opts) {
      calls.push(opts);
      yield { type: 'done', sessionId: `s${calls.length}`, text: 'ok' } as EngineEvent;
    },
  });
  const proj = store.addProject('api', pasta);
  const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'backend' });
  await runner.send(chat.id, 'oi');
  conta = { dir: '/c2', aviso: 'Conta c1 no limite.' };
  await runner.send(chat.id, 'de novo');
  assert.equal(calls[1]!.accountDir, '/c2');
  assert.equal(calls[1]!.sessionId, undefined);
  const info = store.listMessages(chat.id).find((m) => m.papel === 'info');
  assert.match(info!.texto, /Conta c1 no limite\. O CLI começa uma sessão nova/);
});

test('workflow: refazer a partir do passo 2 reaproveita a saída do passo 1', async () => {
  const { store, runner, calls, proj } = setup((o, n) => [{ type: 'done', text: `saida ${n} ${o.engine}` }]);
  const chat = store.createChat(proj.id, { tipo: 'workflow', nome: 'corrigir' });
  await runner.send(chat.id, 'corrija o bug 42');
  assert.equal(calls.length, 2);
  await runner.rerun(chat.id, 2);
  assert.equal(calls.length, 3);
  assert.equal(calls[2]!.engine, 'codex');
  assert.match(calls[2]!.prompt, /corrija o bug 42[\s\S]*saida 1 claude/);
  const msgs = store.listMessages(chat.id);
  assert.equal(msgs.filter((m) => m.papel === 'user').length, 1);
  assert.ok(msgs.some((m) => m.evento === 'refazer' && m.passo === 2));
});

test('busca nas mensagens: um resultado por chat, com trecho, e % literal', () => {
  const store = new Store(':memory:');
  const proj = store.addProject('api', pasta);
  const a = store.createChat(proj.id, { tipo: 'direto', motor: 'claude' });
  const b = store.createChat(proj.id, { tipo: 'direto', motor: 'codex' });
  store.addMessage({ chatId: a.id, papel: 'user', texto: 'corrija o endpoint de pagamentos' });
  store.addMessage({ chatId: a.id, papel: 'assistant', texto: 'O endpoint de Pagamentos agora valida 100% dos campos.' });
  store.addMessage({ chatId: b.id, papel: 'user', texto: 'outra coisa' });
  const hits = store.searchMessages('pagamentos');
  assert.equal(hits.length, 1);
  assert.equal(hits[0]!.chatId, a.id);
  assert.match(hits[0]!.trecho, /Pagamentos agora/);
  assert.equal(store.searchMessages('100%').length, 1);
  assert.equal(store.searchMessages('0%d').length, 0);
});

test('ao vivo: inicio sai antes da conta, ação do Claude é atualizada e o estado vivo some no fim', async () => {
  const { store, runner, proj, events } = setup(() => []);
  const chat = store.createChat(proj.id, { tipo: 'direto', motor: 'claude' });
  let vivo: ReturnType<Runner['liveState']>;
  (runner as any).deps.accountDir = async () => {
    assert.ok(events.some((e) => e.tipo === 'inicio'));
    return '';
  };
  (runner as any).deps.runTurn = async function* () {
    yield { type: 'tool', id: 't1', name: 'Write' } as EngineEvent;
    yield { type: 'text', text: 'ok' } as EngineEvent;
    yield { type: 'tool', id: 't1', name: 'Write', input: { file_path: 'a.ts' } } as EngineEvent;
    vivo = runner.liveState(chat.id);
    yield { type: 'done', text: 'ok' } as EngineEvent;
  };
  await runner.send(chat.id, 'oi');
  assert.deepEqual(vivo!.ferramentas, [{ name: 'Write', detail: 'a.ts' }]);
  assert.equal(vivo!.texto, 'ok');
  assert.equal(events.filter((e) => e.tipo === 'ferramenta').length, 2);
  assert.equal(runner.liveState(chat.id), undefined);
});

/** Runner cujo turno espera `liberar()`: dá para mandar mensagens com ele rodando. */
function setupLento() {
  const store = new Store(':memory:');
  const prompts: string[] = [];
  const entregues: string[] = [];
  let liberar!: () => void;
  const runner = new Runner({
    store, config: () => config, accountDir: async () => undefined, emit: () => {},
    runTurn: async function* (opts) {
      prompts.push(opts.prompt);
      const gate = new Promise<void>((r) => { liberar = r; });
      opts.steer?.((t) => { entregues.push(t); return true; });
      await gate;
      opts.steer?.(undefined);
      yield { type: 'done', text: `resposta a ${opts.prompt}` };
    },
  });
  const proj = store.addProject('api', pasta);
  const chat = store.createChat(proj.id, { tipo: 'direto', motor: 'claude' });
  const esperaTurno = async () => { for (let i = 0; i < 50 && !runner.queue(chat.id).agora; i++) await new Promise((r) => setTimeout(r, 2)); };
  return { store, runner, chat, prompts, entregues, liberar: () => liberar(), esperaTurno };
}

test('fila: mensagem enviada com a conversa rodando sai quando o turno acaba', async () => {
  const { store, runner, chat, prompts, liberar, esperaTurno } = setupLento();
  const primeiro = runner.submit(chat.id, 'um');
  await esperaTurno();
  await runner.submit(chat.id, 'dois');
  assert.deepEqual(runner.queue(chat.id).fila.map((q) => q.texto), ['dois']);
  liberar();
  await primeiro;
  await esperaTurno();
  assert.deepEqual(prompts, ['um', 'dois']);
  assert.equal(runner.queue(chat.id).fila.length, 0);
  liberar();
  for (let i = 0; i < 50 && runner.isRunning(chat.id); i++) await new Promise((r) => setTimeout(r, 2));
  assert.deepEqual(store.listMessages(chat.id).map((m) => `${m.papel}:${m.texto}`),
    ['user:um', 'assistant:resposta a um', 'user:dois', 'assistant:resposta a dois']);
});

test('fila: "enviar agora" entrega no meio do turno e grava a mensagem do usuário', async () => {
  const { store, runner, chat, prompts, entregues, liberar, esperaTurno } = setupLento();
  const turno = runner.submit(chat.id, 'um');
  await esperaTurno();
  await runner.submit(chat.id, 'e mais isso');
  const id = runner.queue(chat.id).fila[0]!.id;
  assert.equal(runner.steerNow(chat.id, id), true);
  assert.deepEqual(entregues, ['e mais isso']);
  assert.equal(runner.queue(chat.id).fila.length, 0);
  liberar();
  await turno;
  assert.deepEqual(prompts, ['um']);
  assert.deepEqual(store.listMessages(chat.id).map((m) => `${m.papel}:${m.texto}`), ['user:um', 'user:e mais isso', 'assistant:resposta a um']);
});

test('fila: parar o turno não apaga a fila nem dispara a próxima', async () => {
  const { runner, chat, prompts, liberar, esperaTurno } = setupLento();
  const turno = runner.submit(chat.id, 'um');
  await esperaTurno();
  await runner.submit(chat.id, 'dois');
  runner.cancel(chat.id);
  liberar();
  await turno;
  assert.deepEqual(prompts, ['um']);
  assert.deepEqual(runner.queue(chat.id).fila.map((q) => q.texto), ['dois']);
});

test('skill chamada com /nome entra só naquele turno, sem repetir a do agente', async () => {
  const cfg = structuredClone(config);
  cfg.skills.push({ nome: 'testes', descricao: 'Escreve testes', conteudo: 'Cubra os casos de borda.', pasta: '/skills/testes', arquivo: 'skills/testes/SKILL.md' });
  const calls: RunOptions[] = [];
  const store = new Store(':memory:');
  const runner = new Runner({
    store, config: () => cfg, accountDir: async () => undefined, emit: () => {},
    runTurn: async function* (opts) { calls.push(opts); yield { type: 'done', text: 'ok' } as EngineEvent; },
  });
  const proj = store.addProject('api', pasta);
  const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'backend' });
  await runner.send(chat.id, 'faça /testes e também /api');
  await runner.send(chat.id, 'sem skill agora');
  assert.match(calls[0]!.instructions!, /Skills pedidas neste turno[\s\S]*Cubra os casos de borda/);
  assert.equal(calls[0]!.instructions!.split('## Skill: api').length, 2, 'a skill do agente não repete');
  assert.doesNotMatch(calls[1]!.instructions!, /Skills pedidas neste turno/);
  store.close();
});

test('conta escolhida no chat chega ao accountDir e fica salva', async () => {
  const seen: (string | undefined)[] = [];
  const store = new Store(':memory:');
  const runner = new Runner({
    store, config: () => config, accountDir: async (_m, _p, escolhida) => { seen.push(escolhida); return '/c'; }, emit: () => {},
    runTurn: async function* () { yield { type: 'done', text: 'ok' } as EngineEvent; },
  });
  const proj = store.addProject('api', pasta);
  const chat = store.createChat(proj.id, { tipo: 'direto', motor: 'claude' });
  assert.equal(store.updateChat(chat.id, { conta: 'conta-2' }).conta, 'conta-2');
  await runner.send(chat.id, 'oi');
  assert.equal(store.getChat(chat.id)?.conta, 'conta-2');
  store.updateChat(chat.id, { conta: '' });
  await runner.send(chat.id, 'de novo');
  assert.deepEqual(seen, ['conta-2', undefined]);
  store.close();
});

test('mentionedAgent só vale com @nome no começo da mensagem, sem pegar e-mail', () => {
  assert.equal(mentionedAgent('@QA confere isso', config.agents)?.nome, 'qa');
  assert.equal(mentionedAgent('pede pro @backend olhar', config.agents), undefined);
  assert.equal(mentionedAgent('@ninguem e depois @backend', config.agents), undefined);
  assert.equal(mentionedAgent('manda para fulano@backend.com', config.agents), undefined);
  assert.equal(mentionedAgent('sem menção', config.agents), undefined);
});

test('@agente responde só aquela mensagem, com a última resposta como contexto', async () => {
  const seen: (string | undefined)[] = [];
  const calls: RunOptions[] = [];
  const store = new Store(':memory:');
  const runner = new Runner({
    store, config: () => config, accountDir: async (_m, _p, escolhida) => { seen.push(escolhida); return '/c'; }, emit: () => {},
    runTurn: async function* (opts) { calls.push(opts); yield { type: 'done', sessionId: `s${calls.length}`, text: `resposta ${calls.length}` } as EngineEvent; },
  });
  const proj = store.addProject('api', pasta);
  const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'backend' });
  store.updateChat(chat.id, { conta: 'conta-2', modelo: 'sonnet' });
  await runner.send(chat.id, 'corrige a rota');
  await runner.send(chat.id, '@qa testa a correção');
  await runner.send(chat.id, 'e agora?');

  assert.deepEqual(calls.map((c) => c.engine), ['claude', 'codex', 'claude']);
  assert.equal(calls[1]!.model, 'gpt-5', 'o agente chamado usa o próprio modelo');
  assert.match(calls[1]!.prompt, /## Pedido\n@qa testa a correção[\s\S]*## Última resposta na conversa \(backend\)\nresposta 1/);
  assert.match(calls[1]!.instructions!, /Teste\./);
  assert.deepEqual(seen, ['conta-2', undefined, 'conta-2'], 'a conta do chat só vale para o mesmo motor');
  assert.equal(calls[2]!.sessionId, 's1', 'a conversa volta para a sessão do agente dela');
  assert.deepEqual(store.getChat(chat.id)?.alvo, { tipo: 'agente', nome: 'backend' });
  assert.deepEqual(store.listMessages(chat.id).filter((m) => m.papel === 'assistant').map((m) => m.autor), ['backend', 'qa', 'backend']);
  store.close();
});

test('@agente numa conversa de workflow roda só o agente; menção ao próprio agente segue normal', async () => {
  const calls: RunOptions[] = [];
  const store = new Store(':memory:');
  const runner = new Runner({
    store, config: () => config, accountDir: async () => undefined, emit: () => {},
    runTurn: async function* (opts) { calls.push(opts); yield { type: 'done', text: 'ok' } as EngineEvent; },
  });
  const proj = store.addProject('api', pasta);
  const wf = store.createChat(proj.id, { tipo: 'workflow', nome: 'corrigir' });
  await runner.send(wf.id, '@backend só olha o log');
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.prompt, '@backend só olha o log');
  const solo = store.createChat(proj.id, { tipo: 'agente', nome: 'backend' });
  await runner.send(solo.id, '@backend oi');
  assert.equal(calls[1]!.prompt, '@backend oi');
  store.close();
});

test('@agente no workflow não vira o último pedido: o rerun usa o pedido original', async () => {
  const calls: RunOptions[] = [];
  const store = new Store(':memory:');
  const runner = new Runner({
    store, config: () => config, accountDir: async () => undefined, emit: () => {},
    runTurn: async function* (opts) { calls.push(opts); yield { type: 'done', text: `saída ${calls.length}` } as EngineEvent; },
  });
  const proj = store.addProject('api', pasta);
  const chat = store.createChat(proj.id, { tipo: 'workflow', nome: 'corrigir' });
  await runner.send(chat.id, 'corrige o login');
  await runner.send(chat.id, '@qa olha o log');
  assert.equal(store.listMessages(chat.id).findLast((m) => m.papel === 'user')?.chamado, 'qa');
  await runner.rerun(chat.id, 2);
  const refeito = calls.at(-1)!;
  assert.match(refeito.prompt, /## Pedido original\ncorrige o login/);
  assert.match(refeito.prompt, /## Saída do passo anterior \(agente backend\)\nsaída 1/);
  store.close();
});

test('@agente no Planejar roda só em leitura', async () => {
  const calls: RunOptions[] = [];
  const store = new Store(':memory:');
  const runner = new Runner({
    store, config: () => config, accountDir: async () => undefined, emit: () => {}, permissionCeiling: () => 'total',
    runTurn: async function* (opts) { calls.push(opts); yield { type: 'done', text: 'ok' } as EngineEvent; },
  });
  const proj = store.addProject('api', pasta);
  const chat = store.createChat(proj.id, { tipo: 'planejar', motor: 'claude' });
  await runner.send(chat.id, '@backend vê a estrutura');
  assert.equal(calls[0]!.engine, 'claude');
  assert.equal(calls[0]!.permission, 'leitura');
  assert.equal(store.listMessages(chat.id).at(-1)?.autor, 'backend');
  store.close();
});

test('troca de conta: o turno novo leva a conversa anterior no prompt', async () => {
  const store = new Store(':memory:');
  const calls: RunOptions[] = [];
  let conta: string | { dir?: string; aviso?: string } = '/c1';
  const runner = new Runner({
    store, config: () => config, accountDir: async () => conta, emit: () => {},
    runTurn: async function* (opts) {
      calls.push(opts);
      yield { type: 'done', sessionId: `s${calls.length}`, text: `resposta ${calls.length}` } as EngineEvent;
    },
  });
  const proj = store.addProject('api', pasta);
  const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'backend' });
  await runner.send(chat.id, 'analise o login');
  await runner.send(chat.id, 'concorda?');
  assert.equal(calls[1]!.prompt, 'concorda?'); // mesma conta: a sessão continua, sem repetir o histórico
  conta = { dir: '/c2', aviso: 'Conta c1 no limite.' };
  await runner.send(chat.id, 'e agora, concorda?');
  assert.equal(calls[2]!.sessionId, undefined);
  assert.match(calls[2]!.prompt, /## Conversa até aqui[\s\S]*analise o login[\s\S]*resposta 1[\s\S]*concorda\?[\s\S]*resposta 2[\s\S]*## Pedido atual\ne agora, concorda\?$/);
});

test('agente com navegador: um acesso por turno, encerrado no fim, e retomado após pergunta', async () => {
  const pedidos: { chatId: string; agente: string; permissao: string; sites?: string[] }[] = [];
  let soltos = 0;
  let n = 0;
  const comNavegador: Config = {
    ...config,
    agents: [...config.agents, { nome: 'suporte', motor: 'claude', skills: [], navegador: { sites: ['zendesk.com'] }, instrucoes: 'Analise chamados.', arquivo: 'agents/suporte.md' }],
    workflows: [...config.workflows, { nome: 'chamados', passos: [{ agente: 'suporte' }, { agente: 'qa' }], arquivo: 'workflows/chamados.yaml' }],
  };
  const { store, runner, calls, proj } = setup((_o, i) => (i === 1 ? [{ type: 'done', text: question }] : [{ type: 'done', text: 'ok' }]), {
    config: () => comNavegador,
    browserAccess: (req) => {
      pedidos.push({ chatId: req.chatId, agente: req.agente, permissao: req.permissao, sites: req.navegador.sites });
      const token = `t${++n}`;
      return { server: { name: 'cardume_navegador', url: 'http://127.0.0.1:1/mcp', token }, instructions: 'Navegador do Cardume.', release: () => { soltos++; } };
    },
  });
  const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'suporte' });
  await runner.send(chat.id, 'analise o chamado 1');
  assert.equal(calls[0]!.mcpServers?.[0]?.token, 't1');
  assert.match(calls[0]!.instructions!, /Analise chamados\.[\s\S]*Navegador do Cardume\./);
  assert.equal(soltos, 1, 'o acesso acaba com o turno, mesmo parando numa pergunta');
  // a resposta à pergunta retoma com navegador
  await runner.send(chat.id, 'Teste');
  assert.equal(calls[1]!.mcpServers?.[0]?.token, 't2');
  assert.equal(soltos, 2);
  assert.deepEqual(pedidos[0], { chatId: chat.id, agente: 'suporte', permissao: 'editar', sites: ['zendesk.com'] });

  // workflow: só o passo do agente com navegador recebe o servidor
  const wf = store.createChat(proj.id, { tipo: 'workflow', nome: 'chamados' });
  await runner.send(wf.id, 'chamados de hoje');
  assert.equal(calls[2]!.mcpServers?.[0]?.token, 't3');
  assert.equal(calls[3]!.mcpServers, undefined, 'o qa não tem navegador');
  assert.equal(soltos, 3);

  // agente sem navegador não pede acesso
  const outro = store.createChat(proj.id, { tipo: 'agente', nome: 'backend' });
  await runner.send(outro.id, 'oi');
  assert.equal(pedidos.length, 3);
  assert.equal(calls.at(-1)!.mcpServers, undefined);

  // falha ao abrir o acesso não derruba o turno
  const quebrado = setup(() => [{ type: 'done', text: 'ok' }], { config: () => comNavegador, browserAccess: () => { throw new Error('porta ocupada'); } });
  const c2 = quebrado.store.createChat(quebrado.proj.id, { tipo: 'agente', nome: 'suporte' });
  await quebrado.runner.send(c2.id, 'oi');
  assert.equal(quebrado.calls.length, 1);
  assert.equal(quebrado.calls[0]!.mcpServers, undefined);
  assert.ok(quebrado.store.listMessages(c2.id).some((m) => m.papel === 'info' && /navegador não está disponível neste turno: porta ocupada/.test(m.texto)));
  store.close();
});

test('agente com casos: ferramentas do Cardume num servidor próprio, junto com o navegador, encerradas no fim', async () => {
  const pedidos: { casos?: string; permissao: string }[] = [];
  let soltos = 0;
  const comExtras: Config = {
    ...config,
    agents: [...config.agents, {
      nome: 'analista', motor: 'claude', skills: [], origem: pasta, navegador: { modo: 'leitura' }, casos: true,
      instrucoes: 'Analise chamados.', arquivo: 'agents/analista.md',
    }],
  };
  const { store, runner, calls, proj } = setup(() => [{ type: 'done', text: 'ok', usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 900, cacheCreationTokens: 40 } }], {
    config: () => comExtras,
    browserAccess: () => ({ server: { name: 'cardume_navegador', url: 'http://127.0.0.1:1/mcp', token: 'nav' }, release: () => { soltos++; } }),
    toolsAccess: (req) => {
      pedidos.push({ casos: req.casos, permissao: req.permissao });
      return { server: { name: 'cardume_ferramentas', url: 'http://127.0.0.1:2/mcp', token: 'ferr' }, instructions: 'Ferramentas do Cardume.', release: () => { soltos++; } };
    },
  });
  const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'analista' });
  await runner.send(chat.id, 'chamado 10');
  assert.deepEqual(calls[0]!.mcpServers?.map((s) => s.token), ['nav', 'ferr']);
  assert.match(calls[0]!.instructions!, /Ferramentas do Cardume\./);
  assert.deepEqual(pedidos[0], { casos: join(pasta, '.cardume'), permissao: 'editar' });
  assert.equal(soltos, 2);
  const resposta = store.listMessages(chat.id).find((m) => m.papel === 'assistant')!;
  assert.deepEqual(resposta.uso, { entrada: 10, saida: 5, cacheLida: 900, cacheCriada: 40 });

  // agente sem casos não pede as ferramentas
  const outro = store.createChat(proj.id, { tipo: 'agente', nome: 'backend' });
  await runner.send(outro.id, 'oi');
  assert.equal(pedidos.length, 1);
  store.close();
});

test('limite de ações: o Cardume para o turno do agente que passa do teto, e o workflow para junto', async () => {
  const tool = (id: string, name = 'Read'): EngineEvent => ({ type: 'tool', id, name, input: { file_path: `/x/${id}` } });
  const comLimite: Config = {
    ...config,
    agents: [...config.agents, { nome: 'curioso', motor: 'claude', skills: [], limite: { acoes: 2 }, instrucoes: 'Leia tudo.', arquivo: 'agents/curioso.md' }],
    workflows: [...config.workflows, { nome: 'leitura', passos: [{ agente: 'curioso' }, { agente: 'qa' }], arquivo: 'workflows/leitura.yaml' }],
  };
  // mesma ação repetida (início + detalhe) conta uma vez
  const { store, runner, calls, proj } = setup(() => [
    { type: 'session', sessionId: 's1' }, tool('a'), tool('a'), tool('b'), { type: 'text', text: 'lendo...' }, tool('c'), tool('d'), { type: 'done', text: 'não devia chegar aqui' },
  ], { config: () => comLimite });
  const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'curioso' });
  await runner.send(chat.id, 'leia o projeto');
  const m = store.listMessages(chat.id).find((x) => x.papel === 'assistant')!;
  assert.equal(m.interrompido, true);
  assert.match(m.texto, /lendo\.\.\.[\s\S]*passou do limite de 2 ações/);
  assert.equal(m.ferramentas?.length, 3);
  assert.equal(m.uso?.acoes, 3);
  assert.equal(store.getSession(chat.id, 'agente:curioso')?.sessionId, 's1', 'dá para continuar na mesma sessão');

  const wf = store.createChat(proj.id, { tipo: 'workflow', nome: 'leitura' });
  await runner.send(wf.id, 'leia');
  assert.equal(calls.length, 2, 'o qa não roda depois do corte');
  store.close();
});

test('download e ação no navegador: perguntam na conversa, valem no nível Editar, passam direto no Total e nunca em Só leitura', async () => {
  const comNavegador: Config = {
    ...config,
    agents: [...config.agents, { nome: 'suporte', motor: 'claude', skills: [], navegador: {}, instrucoes: 'Analise chamados.', arquivo: 'agents/suporte.md' }],
  };
  const rodar = async (nivel: 'leitura' | 'editar' | 'total', responder?: boolean, tipo: 'download' | 'navegador' = 'download') => {
    let aprovar: BrowserAccessRequest['aprovar'];
    let cwd: string | undefined;
    const pedidos: unknown[] = [];
    let runner!: Runner;
    const store = new Store(':memory:');
    runner = new Runner({
      store,
      config: () => comNavegador,
      permissionCeiling: () => nivel,
      accountDir: async () => undefined,
      approvalTimeoutMs: 5_000,
      emit: (e) => {
        if (e.tipo !== 'approval' || !e.pedido) return;
        pedidos.push(e.pedido);
        if (responder !== undefined) runner.answerApproval(e.chatId, e.pedido.id, responder);
      },
      browserAccess: (req) => {
        aprovar = req.aprovar;
        cwd = req.cwd;
        return { server: { name: 'cardume_navegador', url: 'http://127.0.0.1:1/mcp', token: 't' }, release: () => {} };
      },
      runTurn: async function* () {
        const ok = await aprovar!(tipo, 'Baixar planilha.xlsx (2 KB) de empresa.zendesk.com para downloads/planilha.xlsx', pasta);
        yield { type: 'done', text: ok ? 'baixou' : 'negado' };
      },
    });
    const proj = store.addProject('api', pasta);
    const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'suporte' });
    await runner.send(chat.id, 'baixe a planilha');
    const resposta = store.listMessages(chat.id).at(-1)?.texto;
    store.close();
    return { resposta, pedidos, cwd };
  };

  const editar = await rodar('editar', true);
  assert.equal(editar.resposta, 'baixou');
  assert.equal(editar.cwd, pasta);
  assert.equal(editar.pedidos.length, 1);
  assert.match(JSON.stringify(editar.pedidos[0]), /"tipo":"download"/);
  assert.equal((await rodar('editar', false)).resposta, 'negado');
  const acao = await rodar('editar', false, 'navegador');
  assert.equal(acao.resposta, 'negado');
  assert.match(JSON.stringify(acao.pedidos[0]), /"tipo":"navegador"/);
  assert.equal((await rodar('leitura', true, 'navegador')).pedidos.length, 0);

  const total = await rodar('total');
  assert.equal(total.resposta, 'baixou');
  assert.equal(total.pedidos.length, 0, 'Total não pergunta');

  const leitura = await rodar('leitura', true);
  assert.equal(leitura.resposta, 'negado');
  assert.equal(leitura.pedidos.length, 0);
});

test('skills do agente: as pastas vão ao CLI como pastas extras (arquivos de apoio sem pedir permissão)', async () => {
  const { store, runner, calls, proj } = setup(() => [{ type: 'done', text: 'ok' }]);
  const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'backend' });
  await runner.send(chat.id, 'oi');
  assert.deepEqual(calls[0]!.addDirs, ['/skills/api']);
  const qa = store.createChat(proj.id, { tipo: 'agente', nome: 'qa' });
  await runner.send(qa.id, 'oi');
  assert.equal(calls[1]!.addDirs, undefined, 'agente sem skills não recebe pastas');
  store.close();
});

test('@agente e motor do chat com pastas de agentes: vale o da pasta da conversa, com as skills e o navegador dele', async () => {
  const outra = mkdtempSync(join(tmpdir(), 'cardume-outra-'));
  const skill = (origem: string, conteudo: string) => ({ nome: 'regras', descricao: '', conteudo, pasta: join(origem, 'skills', 'regras'), arquivo: join(origem, 'skills', 'regras', 'SKILL.md'), origem });
  const agente = (origem: string, nome: string, instrucoes: string) => ({ nome, motor: 'claude' as const, modelo: 'opus', esforco: 'high', skills: ['regras'], navegador: {}, instrucoes, arquivo: join(origem, 'agents', `${nome}.md`), origem });
  const cfg: Config = {
    agents: [agente(outra, 'qa', 'QA de fora.'), agente(outra, 'dev', 'Dev de fora.'), agente(pasta, 'qa', 'QA do projeto.'), agente(pasta, 'dev', 'Dev do projeto.')],
    skills: [skill(outra, 'Regra de fora.'), skill(pasta, 'Regra do projeto.')], workflows: [], problemas: [],
  };
  const acessos: string[] = [];
  const { store, runner, calls, proj } = setup(() => [{ type: 'done', text: 'ok' }], {
    config: () => cfg,
    browserAccess: (req) => { acessos.push(req.agente); return { server: { name: 'cardume_navegador', url: 'http://127.0.0.1:1/mcp', token: 't' }, release: () => {} }; },
  });
  const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'dev' });
  await runner.send(chat.id, '@qa confere');
  assert.match(calls[0]!.instructions!, /QA do projeto\.[\s\S]*Regra do projeto\./);
  assert.doesNotMatch(calls[0]!.instructions!, /de fora/);
  assert.deepEqual(acessos, ['qa'], 'o agente chamado usa o navegador dele');
  store.updateChat(chat.id, { motor: 'codex' });
  await runner.send(chat.id, 'e agora');
  assert.equal(calls[1]!.engine, 'codex');
  assert.equal(calls[1]!.model, undefined, 'o modelo do agente é do outro motor');
  assert.equal(calls[1]!.effort, undefined);
  assert.match(calls[1]!.instructions!, /Dev do projeto\./);
  store.close();
});

test('workflow parado no limite de ações do último passo não conta como concluído', async () => {
  const tool = (id: string): EngineEvent => ({ type: 'tool', id, name: 'Read', input: { file_path: id } });
  const cfg: Config = {
    ...config,
    agents: [{ nome: 'curioso', motor: 'claude', skills: [], limite: { acoes: 1 }, instrucoes: 'Leia.', arquivo: 'agents/curioso.md' }],
    workflows: [{ nome: 'ler', passos: [{ agente: 'curioso' }], arquivo: 'workflows/ler.yaml' }],
  };
  const { store, runner, calls, proj } = setup((_o, i) => (i === 1 ? [tool('a'), tool('b'), { type: 'done', text: 'x' }] : [{ type: 'done', text: 'fim' }]), { config: () => cfg });
  const chat = store.createChat(proj.id, { tipo: 'workflow', nome: 'ler' });
  await runner.send(chat.id, 'leia tudo');
  await runner.send(chat.id, 'continue');
  assert.equal(calls.length, 2, 'a mensagem depois do corte roda');
  await runner.send(chat.id, 'mais uma');
  assert.equal(calls.length, 2, 'concluído: mensagem solta não recomeça');
  store.close();
});

test('fila: com o agente esperando uma resposta, a mensagem da fila não vira a resposta', async () => {
  const store = new Store(':memory:');
  const prompts: string[] = [];
  let liberar!: () => void;
  const gate = new Promise<void>((r) => { liberar = r; });
  const runner = new Runner({
    store, config: () => config, accountDir: async () => undefined, emit: () => {},
    runTurn: async function* (opts) {
      prompts.push(opts.prompt);
      if (prompts.length === 1) await gate;
      yield { type: 'done', sessionId: 's', text: prompts.length === 1 ? question : 'Feito.' } as EngineEvent;
    },
  });
  const proj = store.addProject('api', pasta);
  const chat = store.createChat(proj.id, { tipo: 'agente', nome: 'backend' });
  const turno = runner.submit(chat.id, 'um');
  await runner.submit(chat.id, 'depois atualize o README');
  liberar();
  await turno;
  assert.equal(prompts.length, 1);
  assert.ok(store.getPause(chat.id), 'a pergunta continua em aberto');
  assert.deepEqual(runner.queue(chat.id).fila.map((q) => q.texto), ['depois atualize o README']);
  // Nem pelo botão Enviar da fila.
  assert.equal(runner.steerNow(chat.id, runner.queue(chat.id).fila[0]!.id), false);
  assert.equal(prompts.length, 1);
  assert.equal(runner.queue(chat.id).fila.length, 1);

  // Respondida a pergunta, a fila segue sozinha.
  await runner.submit(chat.id, 'Teste');
  for (let i = 0; i < 50 && (prompts.length < 3 || runner.isRunning(chat.id)); i++) await new Promise((r) => setTimeout(r, 2));
  assert.deepEqual(prompts.slice(1), ['Teste', 'depois atualize o README']);
  store.close();
});

test('workflow: refazer depois de um "enviar agora" usa o pedido original e a saída do passo anterior', async () => {
  const store = new Store(':memory:');
  const prompts: string[] = [];
  let liberar!: () => void;
  const gate = new Promise<void>((r) => { liberar = r; });
  const runner = new Runner({
    store, config: () => config, accountDir: async () => undefined, emit: () => {},
    runTurn: async function* (opts) {
      prompts.push(opts.prompt);
      const n = prompts.length;
      if (n === 2) {
        opts.steer?.(() => true);
        await gate;
        opts.steer?.(undefined);
      }
      yield { type: 'done', text: `saida ${n}` } as EngineEvent;
    },
  });
  const proj = store.addProject('api', pasta);
  const chat = store.createChat(proj.id, { tipo: 'workflow', nome: 'corrigir' });
  const turno = runner.send(chat.id, 'corrija o bug 42');
  for (let i = 0; i < 50 && !runner.queue(chat.id).agora; i++) await new Promise((r) => setTimeout(r, 2));
  await runner.submit(chat.id, 'use tabs');
  assert.equal(runner.steerNow(chat.id, runner.queue(chat.id).fila[0]!.id), true);
  liberar();
  await turno;
  await runner.rerun(chat.id, 2);
  assert.match(prompts[2]!, /corrija o bug 42[\s\S]*saida 1/);
  assert.doesNotMatch(prompts[2]!, /use tabs/);
  store.close();
});

for (const tipo of ['agente', 'direto'] as const) {
  test(`Codex (${tipo}): a skill chamada com /nome vai no pedido, mesmo com a sessão já começada`, async () => {
    const cfg = structuredClone(config);
    cfg.skills.push({ nome: 'testes', descricao: 'Escreve testes', conteudo: 'Cubra os casos de borda.', pasta: '/skills/testes', arquivo: 'skills/testes/SKILL.md' });
    const { store, runner, calls, proj } = setup(() => [{ type: 'done', sessionId: 's', text: 'ok' }], { config: () => cfg, accountDir: async () => undefined });
    const chat = store.createChat(proj.id, tipo === 'agente' ? { tipo, nome: 'qa' } : { tipo, motor: 'codex' });
    await runner.send(chat.id, 'oi');
    await runner.send(chat.id, '/testes faça X');
    await runner.send(chat.id, 'sem skill agora');
    assert.equal(calls[1]!.sessionId, 's');
    assert.match(calls[1]!.prompt, /Cubra os casos de borda[\s\S]*\/testes faça X$/);
    assert.equal(calls[2]!.prompt, 'sem skill agora');
    store.close();
  });
}
