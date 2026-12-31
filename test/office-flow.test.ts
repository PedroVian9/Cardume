import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentKey, flowColor, type FlowStep } from '../src/shared/office.ts';
import { flowRoute, flowSteps } from '../src/shared/office-flow.ts';
import { buildLayout, isDesk } from '../src/shared/office-layout.ts';
import { ensureDesks, walkGrid } from '../src/shared/office-spaces.ts';

const chaves = ['a', 'b', 'c'].map((n) => agentKey(n, 'C:/time'));
const planta = ensureDesks(buildLayout(3), chaves);
const passo = (i: number, estado: FlowStep['estado'] = 'falta'): FlowStep => ({ agente: chaves[i]!, estado });

test('todo workflow tem cor, seja qual for o nome', () => {
  for (const n of ['caca-aos-bugs', 'chamado-ate-pr', 'parecer-de-bug', '', 'ação 🚀', ...Array.from({ length: 3000 }, (_, i) => `wf-${i}`)]) assert.match(flowColor(n) ?? 'sem cor', /^#[0-9a-f]{6}$/, n);
});

test('os passos usam o agente da pasta do workflow e trazem a condição', () => {
  const passos = flowSteps({ origem: 'C:/time', passos: [{ agente: 'a', instrucao: 'Corrija.\nDepois avise.' }, { agente: 'so-fora', se: { modo: 'todas', regras: [{ campo: 'ok', op: '=', valor: 'sim' }] } }] },
    [{ nome: 'a', origem: 'C:/outra' }, { nome: 'a', origem: 'C:/time' }, { nome: 'so-fora', origem: 'C:/outra' }]);
  assert.equal(passos[0]!.agente, agentKey('a', 'C:/time'));
  assert.equal(passos[0]!.oque, 'Corrija.');
  assert.equal(passos[1]!.agente, agentKey('so-fora', 'C:/outra'));
  assert.match(passos[1]!.se ?? '', /ok/);
});

test('o trilho liga as mesas na ordem dos passos sem atravessar móvel', () => {
  const r = flowRoute(planta, [passo(0, 'feito'), passo(1, 'fazendo'), passo(2)]);
  assert.deepEqual(r.paradas.map((p) => p.agente), chaves);
  assert.deepEqual(r.trechos.map((t) => [t.de, t.para, t.feito]), [[0, 1, true], [1, 2, false]]);
  const { blocked } = walkGrid(planta);
  for (const p of [...r.paradas, ...r.trechos.flatMap((t) => t.pontos)]) assert.equal(blocked[Math.floor(p.y) * planta.largura + Math.floor(p.x)], false);
  // Cada mesa tem a sua parada: nenhuma em cima da outra.
  assert.equal(new Set(r.paradas.map((p) => `${p.x},${p.y}`)).size, 3);
});

test('passo pulado sai do caminho, quem volta tem uma parada só e quem não tem mesa não tem parada', () => {
  const pulou = flowRoute(planta, [passo(0, 'feito'), passo(1, 'pulado'), passo(2, 'fazendo')]);
  assert.deepEqual(pulou.trechos.map((t) => [t.de, t.para]), [[0, 2]]);
  const volta = flowRoute(planta, [passo(0), passo(1), passo(0)]);
  assert.deepEqual(volta.paradas.map((p) => p.passos), [[0, 2], [1]]);
  const vez = (...e: FlowStep['estado'][]) => flowRoute(planta, [passo(0, e[0]), passo(1, e[1]), passo(0, e[2])]).paradas[0]!.vez;
  assert.deepEqual([vez('fazendo', 'falta', 'falta'), vez('feito', 'fazendo', 'falta'), vez('feito', 'feito', 'fazendo'), vez('feito', 'feito', 'feito')], [0, 2, 2, 2], 'a placa mostra o passo da vez');
  assert.equal(volta.trechos.length, 2);
  const semMesa = { ...planta, itens: planta.itens.filter((i) => !(isDesk(i.tipo) && i.agente === chaves[1])) };
  assert.deepEqual(flowRoute(semMesa, [passo(0), passo(1), passo(2)]).paradas.map((p) => p.agente), [chaves[0], chaves[2]]);
});

test('trilhos de workflows diferentes andam em faixas separadas', () => {
  const [x, y] = [0, 1].map((f) => flowRoute(planta, [passo(0), passo(1)], f).paradas[0]!);
  assert.notEqual(x!.x, y!.x);
});
