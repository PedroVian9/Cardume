import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentHistory, pickChat } from '../src/renderer/src/lib/agent-chats.ts';
import type { Chat } from '../src/shared/api.ts';

const c = (id: string, em: number, x: Partial<Chat>): Chat => ({ id, titulo: id, criadoEm: em, atualizadoEm: em, alvo: { tipo: 'agente', nome: 'beto', pasta: 'C:\\time' }, ...x });
const projetos = [{ id: 'p1', pasta: 'C:/time/' }, { id: 'p2', pasta: 'C:/outro' }];

test('o histórico do agente junta a aba Agentes e os projetos, sem misturar pastas, agentes e workflows', () => {
  const todos = [
    c('agentes', 1, { repoAgente: 'c:/time', alvo: { tipo: 'agente', nome: 'beto' } }), c('projeto', 5, { projetoId: 'p2' }),
    c('sem-pasta', 3, { projetoId: 'p1', alvo: { tipo: 'agente', nome: 'beto' } }), c('de-outra', 9, { projetoId: 'p2', alvo: { tipo: 'agente', nome: 'beto' } }),
    c('outro', 8, { alvo: { tipo: 'agente', nome: 'ana', pasta: 'C:/time' } }), c('fluxo', 7, { alvo: { tipo: 'workflow', nome: 'beto' } }),
  ];
  assert.deepEqual(agentHistory(todos, 'beto', 'C:/time', projetos).map((x) => x.id), ['projeto', 'sem-pasta', 'agentes']);
});

test('ao abrir o agente: a que espera, a que roda, a não lida e, por fim, a última', () => {
  const l = ['a', 'b', 'c', 'd'].map((id, i) => c(id, 9 - i, {}));
  const nada = new Set<string>();
  assert.equal(pickChat(l, { espera: 'd', rodando: new Set(['c']), naoLidas: new Set(['b']) })?.id, 'd');
  assert.equal(pickChat(l, { rodando: new Set(['c']), naoLidas: new Set(['b']) })?.id, 'c');
  assert.equal(pickChat(l, { rodando: nada, naoLidas: new Set(['b']) })?.id, 'b');
  assert.equal(pickChat(l, { rodando: nada, naoLidas: nada })?.id, 'a');
  assert.equal(pickChat([], { rodando: nada, naoLidas: nada }), undefined);
});
