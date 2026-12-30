import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { callCaseTool, caseTools, listCases, parseCase, readCase, saveCase, searchCases, serializeCase, validCaseId } from '../src/core/cases.ts';
import { agentToolsModule, TOOLS_SERVER } from '../src/core/agent-tools.ts';

// Tudo aqui é sintético: clientes, ambientes e pessoas inventados.

const tmp = () => mkdtempSync(join(tmpdir(), 'cardume-casos-'));

test('casos: grava mascarando dados pessoais, acrescenta andamento e lê de volta', () => {
  const raiz = tmp();
  try {
    const c = saveCase(raiz, {
      id: '#4521', titulo: 'Horas extras zeradas no fechamento', desfecho: 'bug', certeza: 'alta', versao: '3.2.0',
      tags: ['fechamento', 'horas-extras'],
      conteudo: 'Colaboradora maria@empresa.com, CPF 123.456.789-09, viu o total zerado. token=abc123segredo',
    }, 'analista', new Date('2026-12-10T12:00:00Z'));
    assert.equal(c.id, '4521');
    assert.equal(c.arquivo, 'casos/4521.md');
    const texto = readFileSync(join(raiz, 'casos', '4521.md'), 'utf8');
    assert.doesNotMatch(texto, /maria@empresa|123\.456\.789-09|abc123segredo/);
    assert.match(texto, /<cpf>/);
    assert.match(texto, /caso: "4521"/);

    const depois = saveCase(raiz, { id: '4521', conteudo: 'Confirmado no código.', modo: 'acrescentar' }, 'revisor', new Date('2026-12-11T12:00:00Z'));
    assert.equal(depois.titulo, 'Horas extras zeradas no fechamento');
    assert.equal(depois.desfecho, 'bug');
    assert.match(depois.corpo, /viu o total zerado[\s\S]*## Andamento 11\/12\/2026 \(revisor\)\n\nConfirmado no código\./);
    assert.equal(depois.autor, 'revisor');

    const lido = readCase(raiz, '4521')!;
    assert.deepEqual(lido.tags, ['fechamento', 'horas-extras']);
    assert.equal(lido.atualizado, '2026-12-11');
    assert.deepEqual(parseCase(serializeCase(lido), lido.arquivo), lido);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('casos: identificador inválido é recusado (sem sair da pasta)', () => {
  for (const id of ['../x', 'a/b', '..', '', 'x'.repeat(61), 'C:\\x']) assert.throws(() => validCaseId(id), /inválido/);
  assert.equal(validCaseId(' 77-A '), '77-A');
});

test('casos: busca pesa título e tags e devolve trecho', () => {
  const raiz = tmp();
  try {
    saveCase(raiz, { id: '1', titulo: 'Banco de horas negativo', tags: ['banco-de-horas'], conteudo: 'Saldo negativo após importar marcações.' });
    saveCase(raiz, { id: '2', titulo: 'Relatório lento', conteudo: 'Consulta sem índice. O banco de horas não tem relação.' });
    saveCase(raiz, { id: '3', titulo: 'Escala noturna', conteudo: 'Nada a ver.' });
    const casos = listCases(raiz);
    assert.equal(casos.length, 3);
    const hits = searchCases(casos, 'banco de horas', 5);
    assert.deepEqual(hits.map((h) => h.caso.id), ['1', '2']);
    assert.ok(hits[1]!.trecho?.includes('banco de horas'));
    assert.equal(searchCases(casos, '3')[0]!.caso.id, '3');
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('casos: no nível leitura não há caso_gravar, e a ferramenta recusa', () => {
  const raiz = tmp();
  try {
    assert.deepEqual(caseTools({ leitura: true }).map((t) => t.name), ['casos_buscar', 'caso_ler']);
    assert.ok(caseTools({ leitura: false }).some((t) => t.name === 'caso_gravar'));
    assert.throws(() => callCaseTool({ raiz, leitura: true, autor: 'a' }, 'caso_gravar', { caso: '1', titulo: 't', conteudo: 'c' }), /não liberada/);
    const r = callCaseTool({ raiz, leitura: false, autor: 'a' }, 'caso_gravar', { caso: '9', titulo: 'Teste', conteudo: 'Ficha', tags: 'a, b' });
    assert.match(r.content[0]!.type === 'text' ? r.content[0]!.text : '', /Caso 9 gravado/);
    const busca = callCaseTool({ raiz, leitura: true, autor: 'a' }, 'casos_buscar', { consulta: 'teste' });
    assert.match(busca.content[0]!.type === 'text' ? busca.content[0]!.text : '', /- 9: Teste/);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

// ---------- servidor ----------

test('servidor de ferramentas: só sobe para quem tem casos; token vale até o fim do turno', async () => {
  const raiz = tmp();
  const mod = agentToolsModule({ version: 'teste' });
  try {
    assert.equal(await mod.access({ chatId: 'c', agente: 'a', permissao: 'editar' }), undefined);
    const acesso = (await mod.access({ chatId: 'c', agente: 'a', permissao: 'leitura', casos: raiz }))!;
    assert.equal(acesso.server.name, TOOLS_SERVER);
    assert.match(acesso.instructions!, /casos_buscar/);
    const rpc = (body: object, token = acesso.server.token) => fetch(acesso.server.url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const lista = await (await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).json() as { result: { tools: { name: string }[] } };
    const nomes = lista.result.tools.map((t) => t.name);
    assert.ok(nomes.includes('casos_buscar'));
    assert.ok(!nomes.includes('caso_gravar'), 'leitura não grava');
    const call = await (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'casos_buscar', arguments: {} } })).json() as { result: { content: { text: string }[] } };
    assert.match(call.result.content[0]!.text, /vazia/);
    acesso.release();
    assert.equal((await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' })).status, 401);
    assert.equal(mod.active(), 0);
  } finally {
    mod.stop();
    rmSync(raiz, { recursive: true, force: true });
  }
});
