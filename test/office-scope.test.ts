import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLayout, type OfficeLayout } from '../src/shared/office-layout.ts';
import { agendaInScope, centralTable, roomScope, setCentral, tableScope, taskInScope } from '../src/shared/office-scope.ts';
import { agentKey, type OfficeAgenda, type OfficeTask, type OfficeTeam } from '../src/shared/office.ts';
import { officeAgenda } from '../src/core/office/agenda.ts';
import type { Schedule } from '../src/core/schedule.ts';

const ANA = agentKey('ana', '/e'), BIA = agentKey('bia', '/e'), CAIO = agentKey('caio', '/e');
const equipe = (id: string, membros: string[]): OfficeTeam => ({ id, nome: id, cor: '#7c4dff', membros, aceita: 'todos', autonomia: 'perguntar', revisao: 'ninguem', turnosHora: 5, criadoEm: 0 });
const equipes = [equipe('back', [ANA, BIA]), equipe('qa', [CAIO])];
const planta = (): OfficeLayout => cleanLayout({
  piso: 'concreto', parede: '#2b2b36', pintura: {}, ligacoes: [['s1', 'co'], ['co', 's2']],
  espacos: [{ id: 's1', nome: 'API', projeto: 'p1', x: 0, y: 0, w: 10, h: 10 }, { id: 'co', nome: 'Corredor', corredor: true, x: 10, y: 0, w: 3, h: 10 }, { id: 's2', nome: 'QA', x: 13, y: 0, w: 10, h: 10 }, { id: 'copa', nome: 'Copa', x: 0, y: 10, w: 10, h: 10 }],
  itens: [
    { id: 'm1', tipo: 'mesa', x: 1, y: 1, rot: 0, agente: ANA }, { id: 'r1', tipo: 'mesa-redonda', x: 5, y: 5, rot: 0, central: true },
    { id: 'p2', tipo: 'painel-equipe', x: 14, y: 1, rot: 0, equipe: 'qa' }, { id: 'r2', tipo: 'mesa-redonda', x: 17, y: 5, rot: 0, central: true },
    { id: 'r3', tipo: 'mesa-reuniao', x: 2, y: 13, rot: 0 }, { id: 'l1', tipo: 'planta', x: 9, y: 1, rot: 0, central: true },
  ],
});
const tarefa = (x: Partial<OfficeTask>): OfficeTask => ({ id: 't', projetoId: 'x', titulo: 't', coluna: 'fazer', ordem: 1, prioridade: 'media', voltas: 0, historico: [], criadoEm: 0, atualizadoEm: 0, ...x });

test('recorte da sala: equipes de quem senta nela ou com painel, e a sala comum é de todos', () => {
  const l = planta();
  const api = roomScope(l, 's1', equipes)!;
  assert.deepEqual(api.equipes.map((e) => e.id), ['back']);
  assert.deepEqual(api.agentes, [ANA, BIA]);
  assert.deepEqual(roomScope(l, 's2', equipes)!.agentes, [CAIO]);
  assert.equal(roomScope(l, 'copa', equipes), undefined);
  assert.equal(roomScope(l, 'co', equipes), undefined);
  assert.equal(roomScope({ ...l, espacos: [l.espacos![0]!] }, 's1', equipes), undefined, 'uma sala só é o escritório inteiro');
  assert.ok(taskInScope(tarefa({ projetoId: 'p1' }), api));
  assert.ok(taskInScope(tarefa({ equipe: 'back' }), api));
  assert.ok(taskInScope(tarefa({ responsavel: CAIO, etapas: [{ id: 'a', agente: CAIO }, { id: 'b', agente: BIA }] }), api));
  assert.ok(!taskInScope(tarefa({ responsavel: CAIO }), api));
});

test('mesa central: uma por planta, a escolhida vale, e sem escolha fica a da sala comum', () => {
  const l = planta();
  assert.deepEqual(l.itens.filter((i) => i.central).map((i) => i.id), ['r1'], 'a primeira fica e só mesas podem ser');
  assert.equal(centralTable(l)!.id, 'r1');
  assert.equal(tableScope(l, l.itens.find((i) => i.id === 'r1')!, equipes), undefined);
  assert.equal(tableScope(l, l.itens.find((i) => i.id === 'r2')!, equipes)!.sala.id, 's2');
  const livre = setCentral(l, undefined);
  assert.equal(centralTable(livre)!.id, 'r3');
  assert.equal(tableScope(livre, livre.itens.find((i) => i.id === 'r1')!, equipes)!.sala.id, 's1');
  assert.deepEqual(setCentral(l, 'r2').itens.filter((i) => i.central).map((i) => i.id), ['r2']);
});

test('agendamento no escritório: o agente, os agentes do workflow e a sala de cada um', () => {
  const ag = (nome: string) => ({ nome, motor: 'claude' as const, skills: [], instrucoes: '', arquivo: '', origem: '/e' });
  const cfg = { agents: [ag('ana'), ag('bia'), ag('caio')], skills: [], problemas: [], workflows: [{ nome: 'dupla', origem: '/e', arquivo: '', passos: [{ agente: 'ana' }, { agente: 'caio' }, { agente: 'ana' }] }] };
  const s = (id: string, alvo: Schedule['alvo'], ativo = true): Schedule => ({ id, nome: id, alvo, projetoId: 'px', mensagem: 'segredo do pedido', regra: { tipo: 'horarios', horarios: ['09:00'], dias: [1] } as Schedule['regra'], ativo, recuperar: true, proximaEm: 50, criadoEm: 0, atualizadoEm: 0 });
  const xs: OfficeAgenda[] = officeAgenda([s('a', { tipo: 'agente', nome: 'bia', pasta: '/e' }), s('w', { tipo: 'workflow', nome: 'dupla', pasta: '/e' }), s('d', { tipo: 'direto', motor: 'claude' } as Schedule['alvo'], false)],
    { a: { id: 'r', agendamentoId: 'a', chatId: 'c', inicio: 9, status: 'rodando', origem: 'agenda' } }, cfg as never, () => '/x');
  assert.deepEqual(xs.map((x) => x.agentes), [[BIA], [ANA, CAIO], []]);
  assert.deepEqual(xs[0]!.ultima, { estado: 'rodando', em: 9, chatId: 'c' });
  assert.equal(xs[2]!.proximaEm, undefined);
  assert.ok(!JSON.stringify(xs).includes('segredo'), 'o pedido não sai da agenda');
  const api = roomScope(planta(), 's1', equipes)!;
  assert.deepEqual(xs.filter((x) => agendaInScope(x, api)).map((x) => x.id), ['a', 'w']);
});
