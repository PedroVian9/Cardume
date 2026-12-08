import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  diffConfig, parseAgent, parseWorkflow, readConfig, saveAgent, saveWorkflow, serializeAgent, serializeWorkflow,
} from '../src/core/config.ts';
import { cloneRepo, loadUpdates, repoStatus } from '../src/core/git.ts';

function write(root: string, rel: string, text: string) {
  mkdirSync(join(root, rel, '..'), { recursive: true });
  writeFileSync(join(root, rel), text);
}

function sampleRepo(): string {
  const root = mkdtempSync(join(tmpdir(), 'orca-cfg-'));
  write(root, 'agents/backend.md', '---\nnome: backend\nmotor: claude   # claude | codex\nmodelo: opus\nskills: [backend, testes]\n---\nVocê cuida da API.\n');
  write(root, 'agents/qa.md', '---\nnome: qa\nmotor: codex\nskills: [testes]\n---\nVocê testa.\n');
  write(root, 'skills/backend/SKILL.md', '---\nname: backend\ndescription: Padrões da API\n---\nUse Fastify.\n');
  write(root, 'skills/testes/SKILL.md', 'Rode npm test.\n');
  write(root, 'workflows/corrigir-tarefa.yaml', 'nome: corrigir-tarefa\npassos:\n  - agente: backend\n  - agente: qa\n    modelo: sonnet   # override opcional\n');
  return root;
}

test('lê agentes, skills e workflows no formato do escopo', () => {
  const cfg = readConfig(sampleRepo());
  assert.deepEqual(cfg.problemas, []);
  const backend = cfg.agents.find((a) => a.nome === 'backend')!;
  assert.equal(backend.motor, 'claude');
  assert.equal(backend.modelo, 'opus');
  assert.deepEqual(backend.skills, ['backend', 'testes']);
  assert.equal(backend.instrucoes, 'Você cuida da API.');
  assert.equal(cfg.skills.find((s) => s.nome === 'backend')!.descricao, 'Padrões da API');
  assert.equal(cfg.skills.find((s) => s.nome === 'testes')!.conteudo, 'Rode npm test.');
  assert.deepEqual(cfg.workflows[0]!.passos, [{ agente: 'backend' }, { agente: 'qa', modelo: 'sonnet' }]);
});

test('problemas ficam listados sem derrubar o resto', () => {
  const root = sampleRepo();
  write(root, 'agents/ruim.md', '---\nnome: ruim\nmotor: gpt\n---\nx');
  write(root, 'workflows/quebrado.yaml', 'nome: quebrado\npassos:\n  - agente: fantasma\n');
  const cfg = readConfig(root);
  assert.equal(cfg.agents.length, 2);
  assert.ok(cfg.problemas.some((p) => p.arquivo === 'agents/ruim.md' && /motor/.test(p.mensagem)));
  assert.ok(cfg.problemas.some((p) => p.arquivo === 'workflows/quebrado.yaml' && /fantasma/.test(p.mensagem)));
});

test('agente e workflow: gravar e ler de volta dá o mesmo', () => {
  const a = { nome: 'front', motor: 'codex' as const, modelo: 'gpt-5.5', skills: ['ui', 'a b'], instrucoes: 'Faça telas.\n\nCom carinho.' };
  const back = parseAgent(serializeAgent(a), 'agents/front.md');
  assert.deepEqual({ ...back, arquivo: undefined }, { ...a, arquivo: undefined });
  const w = { nome: 'novo', passos: [{ agente: 'front' }, { agente: 'qa', modelo: 'haiku' }] };
  assert.deepEqual(parseWorkflow(serializeWorkflow(w), 'workflows/novo.yaml').passos, w.passos);
});

test('saveAgent renomeia o arquivo e recusa nome repetido', () => {
  const root = sampleRepo();
  const arq = saveAgent(root, { nome: 'api', motor: 'claude', skills: [], instrucoes: 'x' }, 'agents/backend.md');
  assert.equal(arq, 'agents/api.md');
  assert.ok(!existsSync(join(root, 'agents/backend.md')));
  assert.throws(() => saveAgent(root, { nome: 'qa', motor: 'claude', skills: [], instrucoes: '' }), /Já existe/);
  assert.throws(() => saveAgent(root, { nome: 'Nome Ruim', motor: 'claude', skills: [], instrucoes: '' }), /Nome inválido/);
  assert.throws(() => saveWorkflow(root, { nome: 'vazio', passos: [] }), /pelo menos um passo/);
});

test('diffConfig aponta adicionados, removidos e alterados', () => {
  const root = sampleRepo();
  const a = readConfig(root);
  write(root, 'agents/qa.md', '---\nnome: qa\nmotor: codex\n---\nVocê testa tudo.\n');
  write(root, 'agents/front.md', '---\nnome: front\n---\nx\n');
  saveWorkflow(root, { nome: 'outro', passos: [{ agente: 'qa' }] });
  const d = diffConfig(a, readConfig(root));
  assert.deepEqual(d.agents, { adicionados: ['front'], removidos: [], alterados: ['qa'] });
  assert.deepEqual(d.workflows.adicionados, ['outro']);
});

function g(cwd: string, ...args: string[]) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
}

test('Carregar: clona, detecta atualização e faz pull mostrando o que mudou', async () => {
  const origin = sampleRepo();
  g(origin, 'init', '-q', '-b', 'main');
  g(origin, 'add', '.');
  g(origin, 'commit', '-qm', 'inicial');

  const local = join(mkdtempSync(join(tmpdir(), 'orca-clone-')), 'cfg');
  await cloneRepo(origin, local);
  assert.equal(readConfig(local).agents.length, 2);

  write(origin, 'agents/front.md', '---\nnome: front\nmotor: claude\n---\nTelas.\n');
  g(origin, 'add', '.');
  g(origin, 'commit', '-qm', 'agente front');

  // Edição local não commitada sobrevive ao pull.
  writeFileSync(join(local, 'agents/qa.md'), '---\nnome: qa\nmotor: codex\n---\nEditado aqui.\n');

  const st = await repoStatus(local);
  assert.equal(st.behind, 1);
  assert.deepEqual(st.dirty, ['agents/qa.md']);

  const r = await loadUpdates(local);
  assert.equal(r.commits.length, 1);
  assert.match(r.commits[0]!, /agente front/);
  assert.deepEqual(r.changes.agents.adicionados, ['front']);
  assert.match(readFileSync(join(local, 'agents/qa.md'), 'utf8'), /Editado aqui/);
  assert.equal((await repoStatus(local)).behind, 0);
});
