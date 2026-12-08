import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  conditionFields, evalCondition, extractAnswers, parseFields, renderTemplate,
} from '../src/core/workflow.ts';
import { parseWorkflow, serializeWorkflow } from '../src/core/config.ts';
import { Store } from '../src/core/db.ts';
import { Runner } from '../src/core/runner.ts';
import type { Config } from '../src/core/config.ts';
import type { EngineEvent, RunOptions } from '../src/engine/types.ts';

test('condições: e/ou, negação, comparação e campos faltando', () => {
  const v = { plano_pronto: true, fazer_back: false, nota: 8, status: 'Aprovado' };
  assert.equal(evalCondition('plano_pronto', v).ok, true);
  assert.equal(evalCondition('não fazer_back', v).ok, true);
  assert.equal(evalCondition('!fazer_back', v).ok, true);
  assert.equal(evalCondition('plano_pronto = true and fazer_back = true', v).ok, false);
  assert.equal(evalCondition('plano_pronto = sim e fazer_back = não', v).ok, true);
  assert.equal(evalCondition('fazer_back or nota >= 7', v).ok, true);
  assert.equal(evalCondition('status = aprovado', v).ok, true);
  assert.equal(evalCondition('status != aprovado', v).ok, false);
  const r = evalCondition('fazer_front = true', v);
  assert.deepEqual(r, { ok: false, faltando: ['fazer_front'] });
  assert.deepEqual(conditionFields('a = 1 ou não b'), ['a', 'b']);
  assert.throws(() => conditionFields('a = 1 e ???'));
});

test('respostas: lê o último bloco JSON, converte tipos e limpa o texto', () => {
  const fields = parseFields({ plano_pronto: 'yes/no', resumo: 'text', nota: 'número' });
  assert.deepEqual(fields.map((f) => f.tipo), ['sim/nao', 'texto', 'numero']);
  const out = extractAnswers('Feito.\n\n```json\n{"plano_pronto": "sim", "resumo": "ok", "nota": "7,5"}\n```', fields);
  assert.equal(out.texto, 'Feito.');
  assert.deepEqual(out.respostas, { plano_pronto: true, resumo: 'ok', nota: 7.5 });
  assert.deepEqual(extractAnswers('sem bloco', fields), { texto: 'sem bloco', respostas: {} });
  assert.equal(renderTemplate('Tarefa {{ pedido }} / {{plano_pronto}} / {{x}}', { pedido: 'P', plano_pronto: false }), 'Tarefa P / não / ');
});

test('YAML do workflow: ida e volta com tarefa, respostas e condição', () => {
  const yaml = serializeWorkflow({
    nome: 'entregar',
    descricao: 'Do plano ao QA',
    passos: [
      { agente: 'backend', tarefa: 'Planeje: {{pedido}}', respostas: [{ nome: 'plano_pronto', tipo: 'sim/nao' }] },
      { agente: 'qa', se: 'plano_pronto', modelo: 'sonnet' },
    ],
  });
  assert.match(yaml, /tarefa: \|/);
  const wf = parseWorkflow(yaml, 'workflows/entregar.yaml');
  assert.equal(wf.descricao, 'Do plano ao QA');
  assert.deepEqual(wf.passos, [
    { agente: 'backend', tarefa: 'Planeje: {{pedido}}', respostas: [{ nome: 'plano_pronto', tipo: 'sim/nao' }] },
    { agente: 'qa', modelo: 'sonnet', se: 'plano_pronto' },
  ]);
  assert.throws(() => parseWorkflow('nome: x\npassos:\n  - agente: a\n    se: "a = 1 e ???"\n', 'workflows/x.yaml'), /condição inválida/);
});

test('runner: respostas passam adiante e passo com condição falsa é pulado', async () => {
  const config: Config = {
    agents: [
      { nome: 'plan', motor: 'claude', skills: [], instrucoes: 'Planeje.', arquivo: 'agents/plan.md' },
      { nome: 'back', motor: 'claude', skills: [], instrucoes: 'Back.', arquivo: 'agents/back.md' },
      { nome: 'front', motor: 'claude', skills: [], instrucoes: 'Front.', arquivo: 'agents/front.md' },
    ],
    skills: [],
    workflows: [{
      nome: 'fluxo',
      passos: [
        { agente: 'plan', respostas: [{ nome: 'fazer_back', tipo: 'sim/nao' }, { nome: 'fazer_front', tipo: 'sim/nao' }] },
        { agente: 'back', se: 'fazer_back', tarefa: 'Back para {{pedido}}' },
        { agente: 'front', se: 'fazer_front' },
      ],
      arquivo: 'workflows/fluxo.yaml',
    }],
    problemas: [],
  };
  const store = new Store(':memory:');
  const calls: RunOptions[] = [];
  const reply = (t: string): EngineEvent[] => [{ type: 'text', text: t }, { type: 'done', text: t }];
  const runner = new Runner({
    store, config: () => config, accountDir: async () => undefined, emit: () => {},
    runTurn: async function* (opts) {
      calls.push(opts);
      const script = calls.length === 1
        ? reply('Plano feito.\n```json\n{"fazer_back": true, "fazer_front": false}\n```')
        : reply('feito');
      for (const e of script) yield e;
    },
  });
  const proj = store.addProject('p', mkdtempSync(join(tmpdir(), 'cardume-wf-')));
  const chat = store.createChat(proj.id, { tipo: 'workflow', nome: 'fluxo' });
  await runner.send(chat.id, 'login novo');

  assert.equal(calls.length, 2);
  assert.match(calls[0]!.prompt, /fazer_back: true ou false/);
  assert.equal(calls[1]!.prompt, 'Back para login novo');
  const msgs = store.listMessages(chat.id);
  const plan = msgs.find((m) => m.autor === 'plan')!;
  assert.equal(plan.texto, 'Plano feito.');
  assert.deepEqual(plan.respostas, { fazer_back: true, fazer_front: false });
  const skip = msgs.at(-1)!;
  assert.equal(skip.papel, 'info');
  assert.match(skip.texto, /Passo 3 pulado/);
});
