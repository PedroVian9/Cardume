import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/core/db.ts';
import { Runner } from '../src/core/runner.ts';
import { saveAgent, saveWorkflow, type Config } from '../src/core/config.ts';
import { readLibraries } from '../src/core/library.ts';
import { ScheduleStore } from '../src/core/schedule.ts';
import { agentToolsModule } from '../src/core/agent-tools.ts';
import type { EngineEvent, PermissionLevel, RunOptions } from '../src/engine/types.ts';
import { Office } from '../src/core/office/index.ts';
import { Maestro, maestroInstructions, MAESTRO_TOOLS } from '../src/core/office/maestro.ts';
import { agentKey } from '../src/shared/office.ts';
import { roomsOf, buildLayout } from '../src/shared/office-layout.ts';
import { cleanLookAt, fileSlug, findNamed, maestroToolName, MAESTRO_VERB, type MaestroAction } from '../src/shared/office-maestro.ts';
import { roomOfAgent } from '../src/shared/office-plans.ts';

type Script = (o: RunOptions) => Promise<EngineEvent[]> | EngineEvent[];
function setup(o: { permissao?: PermissionLevel; aprova?: boolean; script?: Script } = {}) {
  const loja = mkdtempSync(join(tmpdir(), 'cardume-maestro-')), site = mkdtempSync(join(tmpdir(), 'cardume-maestro-'));
  const raiz = (p: string) => join(p, '.cardume');
  const barra = (s: string) => s.split(/[\\/]/).join('/');
  mkdirSync(raiz(loja)); mkdirSync(raiz(site));
  const novo = (nome: string, titulo?: string) => saveAgent(raiz(loja), { nome, titulo, motor: 'claude', skills: [], instrucoes: `Você é ${nome}.` } as Parameters<typeof saveAgent>[1]);
  novo('ana', 'Ana Backend'); novo('bia');
  const store = new Store(':memory:');
  const agenda = new ScheduleStore(store.db);
  const pLoja = store.addProject('Loja', loja), pSite = store.addProject('Site', site);
  const config = (): Config => readLibraries([loja, site]);
  const acoes: MaestroAction[] = [], perguntas: string[] = [], opts: RunOptions[] = [];
  let office: Office | undefined, maestro: Maestro | undefined;
  const mod = agentToolsModule({ version: 'teste', maestro: () => maestro });
  const permissao = o.permissao ?? 'editar';
  const runner = new Runner({
    store, config, accountDir: async () => undefined, permissionCeiling: () => permissao, agentChatDir: () => loja,
    emit: (e) => office?.onEvent(e), turnGate: (g) => office?.gate(g), toolsAccess: (r) => mod.access(r),
    maestro: { instructions: maestroInstructions, summary: () => maestro!.summary() },
    runTurn: async function* (x) { opts.push(x); for (const e of await (o.script?.(x) ?? [{ type: 'done', sessionId: 's', text: 'Pronto.' } as EngineEvent])) yield e; },
  });
  office = new Office({ store, runner, config, changed: () => {}, event: () => {}, line: () => {} });
  let releu = 0;
  maestro = new Maestro({
    office, config, projects: () => store.listProjects(), action: (a) => acoes.push(a), configChanged: () => { releu++; },
    saveAgent: (p, a, antigo) => barra(join(raiz(p), saveAgent(raiz(p), a, antigo && barra(antigo).split('/.cardume/')[1]))),
    saveWorkflow: (p, w) => barra(join(raiz(p), saveWorkflow(raiz(p), w))), deleteFile: (f) => rmSync(f),
    schedules: () => agenda.list(), saveSchedule: (s) => agenda.save(s, undefined, Date.now()), deleteSchedule: (id) => agenda.delete(id),
  });
  const m = maestro;
  const chat = store.createMaestroChat('claude');
  const faz = async (nome: string, args: Record<string, unknown> = {}) => (await m.call({ chatId: chat.id, permissao, aprovar: async (t) => { perguntas.push(t); return o.aprova ?? true; } }, nome, args)).content.map((c) => ('text' in c ? c.text : '')).join('');
  return { store, runner, office, maestro: m, chat, faz, acoes, perguntas, opts, config, loja, site, pLoja, pSite, mod, releu: () => releu, ANA: agentKey('ana', loja), BIA: agentKey('bia', loja) };
}

test('achar pelo nome: id, igual sem acento, começo, e recusa o que é ambíguo', () => {
  const xs = [{ id: '1', n: 'Revisão' }, { id: '2', n: 'Revisor de código' }, { id: '3', n: 'Ana Backend' }];
  const acha = (q: unknown) => findNamed('item', xs, q, (x) => [x.id, x.n], (x) => x.n).id;
  assert.equal(acha('revisao'), '1');
  assert.equal(acha('backend'), '3');
  assert.equal(acha('2'), '2');
  assert.throws(() => acha('revis'), /mais de um.*Revisão; Revisor/);
  assert.throws(() => acha('zé'), /Não achei "zé".*Existe: Revisão/);
  assert.throws(() => acha(''), /Diga qual item/);
  assert.equal(fileSlug('Ana Lógica & QA'), 'ana-logica-qa');
  assert.deepEqual(cleanLookAt({ sala: 'x', editando: 'sim', lixo: 1 }), { sala: 'x' });
});

test('toda ferramenta tem um rótulo para a conversa', () => {
  for (const t of MAESTRO_TOOLS) { assert.ok(MAESTRO_VERB[t], t); assert.equal(maestroToolName(`mcp__cardume_ferramentas__${t}`), t); }
  assert.equal(maestroToolName('mcp__cardume_ferramentas__caso_ler'), undefined);
});

test('sala, agente na sala do projeto e desfazer na ordem', async () => {
  const s = setup();
  await s.faz('criar_sala', { nome: 'Sala do Site', projeto: 'site', modelo: 'ilha' });
  const sala = roomsOf(s.office.layout()!).find((r) => r.nome === 'Sala do Site')!;
  assert.equal(sala.projeto, s.pSite.id);
  assert.deepEqual(s.acoes[0]!.foco, { sala: sala.id });
  const r = await s.faz('criar_agente', { nome: 'Revisor de Código', instrucoes: 'Revise com calma.', projeto: 'Site', motor: 'codex' });
  assert.match(r, /na sala Sala do Site/);
  const a = s.config().agents.find((x) => x.nome === 'revisor-de-codigo')!;
  assert.equal(a.titulo, 'Revisor de Código');
  assert.equal(a.motor, 'codex');
  const k = agentKey(a.nome, a.origem);
  assert.equal(roomOfAgent(s.office.layout()!, k)?.id, sala.id);
  assert.ok(s.office.full().novos.includes(k));
  assert.ok(s.releu() > 0);
  await assert.rejects(s.faz('criar_agente', { nome: 'Revisor de Código', instrucoes: 'x', projeto: 'Site' }), /Já existe/);
  await assert.rejects(s.faz('criar_sala', { nome: 'sala do site' }), /Já existe a sala/);
  // A sala não sai com gente nova dentro; primeiro o agente.
  assert.throws(() => s.maestro.undo(s.acoes[0]!.id), /mudou depois/);
  s.maestro.undo(s.acoes[1]!.id);
  assert.ok(!existsSync(a.arquivo));
  assert.equal(roomOfAgent(s.office.layout()!, k), undefined);
  assert.throws(() => s.maestro.undo(s.acoes[1]!.id), /Não dá mais/);
  assert.equal(s.maestro.actions(s.chat.id)[1]!.desfeita, true);
});

test('desfazer tudo de trás para a frente devolve a planta de antes', async () => {
  const s = setup();
  await s.faz('criar_sala', { nome: 'Base' });
  const antes = JSON.stringify(s.office.layout());
  await s.faz('criar_sala', { nome: 'Vazia', projeto: 'Site' });
  await s.faz('criar_agente', { nome: 'Caio', instrucoes: 'x', projeto: 'Site' });
  await s.faz('colocar_movel', { sala: 'Vazia', movel: 'sofa' });
  s.maestro.look({ editando: true });
  assert.throws(() => s.maestro.undo(s.acoes[3]!.id), /Conclua a edição/);
  s.maestro.look({});
  for (const a of [...s.acoes].slice(1).reverse()) s.maestro.undo(a.id);
  assert.equal(JSON.stringify(s.office.layout()), antes);
});

test('desfazer um agente ou workflow que uma tarefa aberta usa é recusado', async () => {
  const s = setup();
  await s.faz('criar_agente', { nome: 'Dora', instrucoes: 'x', projeto: 'Loja' });
  await s.faz('criar_workflow', { nome: 'So a ana', projeto: 'Loja', passos: [{ agente: 'ana', instrucao: 'x' }] });
  await s.faz('criar_tarefa', { titulo: 'A', projeto: 'Loja', agente: 'dora' });
  await s.faz('criar_tarefa', { titulo: 'B', projeto: 'Loja', workflow: 'so a ana' });
  assert.throws(() => s.maestro.undo(s.acoes[0]!.id), /tarefa em aberto: A/);
  assert.throws(() => s.maestro.undo(s.acoes[1]!.id), /tarefa em aberto: B/);
  await s.faz('apagar', { tipo: 'agente', qual: 'dora' });
  assert.match(s.perguntas[0]!, /Uma tarefa em aberto conta com ele/);
});

test('mesmo nome em duas pastas: vale o que rodaria no projeto', async () => {
  const s = setup();
  for (const projeto of ['Loja', 'Site']) await s.faz('criar_agente', { nome: 'Gema', instrucoes: 'x', projeto });
  const [daLoja, doSite] = ['loja', 'site'].map((p) => agentKey('gema', s[p as 'loja' | 'site']));
  await assert.rejects(s.faz('criar_workflow', { nome: 'w', projeto: 'Loja', passos: [{ agente: 'gema', instrucao: 'x' }] }), /mais de um/);
  await assert.rejects(s.faz('criar_workflow', { nome: 'w', projeto: 'Loja', passos: [{ agente: doSite, instrucao: 'x' }] }), /é ele que rodaria/);
  for (const [projeto, k] of [['Loja', daLoja], ['Site', doSite]]) await s.faz('criar_workflow', { nome: 'Rever', projeto, passos: [{ agente: k, instrucao: 'x' }] });
  await s.faz('criar_tarefa', { titulo: 'T', projeto: 'Site', workflow: 'rev' });
  assert.equal(s.office.data.tasks()[0]!.fluxo!.passos[0]!.agente, doSite);
});

test('começar o que já está na fila, em revisão ou com pergunta aberta não mexe em nada', async () => {
  const s = setup({ script: () => [{ type: 'done', sessionId: 's', text: 'Onde?\n\n```pergunta\n{"pergunta":"Onde?"}\n```' } as EngineEvent] });
  await s.faz('criar_tarefa', { titulo: 'Um', projeto: 'Loja', agente: 'ana', comecar: true });
  const um = s.office.data.tasks()[0]!;
  for (let i = 0; i < 400 && !s.store.getPause(um.chatId!); i++) await new Promise((r) => setTimeout(r, 5));
  await new Promise((r) => setTimeout(r, 20));
  await assert.rejects(s.faz('controlar_tarefa', { tarefa: 'Um', acao: 'comecar' }), /espera a sua resposta/);
  assert.ok(s.store.getPause(um.chatId!), 'a pergunta continua aberta');
  assert.match(await s.faz('criar_tarefa', { titulo: 'Dois', projeto: 'Loja', agente: 'bia', comecar: true }), /Entrou na fila/);
  assert.deepEqual(s.acoes.map((a) => a.texto), ['Começou a tarefa Um', 'Pôs na fila a tarefa Dois']);
  assert.match(await s.faz('controlar_tarefa', { tarefa: 'Dois', acao: 'comecar' }), /já está na fila/);
  s.office.board.update(um.id, { coluna: 'revisao' });
  await assert.rejects(s.faz('controlar_tarefa', { tarefa: 'Um', acao: 'comecar' }), /em revisão/);
});

test('o CLI desiste da chamada: o cartão some e nada é apagado', async () => {
  let cartao = false, sumiu = false;
  const s = setup({
    script: async (o) => {
      const srv = o.mcpServers![0]!, ctrl = new AbortController();
      const p = fetch(srv.url, { method: 'POST', signal: ctrl.signal, headers: { authorization: `Bearer ${srv.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'apagar', arguments: { tipo: 'agente', qual: 'bia' } } }) }).catch(() => {});
      for (let i = 0; i < 400 && !(cartao = !!s.runner.pendingApproval(s.chat.id)); i++) await new Promise((r) => setTimeout(r, 5));
      ctrl.abort();
      await p;
      for (let i = 0; i < 400 && !(sumiu = !s.runner.pendingApproval(s.chat.id)); i++) await new Promise((r) => setTimeout(r, 5));
      return [{ type: 'done', sessionId: 's', text: 'ok' } as EngineEvent];
    },
  });
  try {
    await s.runner.submit(s.chat.id, 'apague');
    assert.ok(cartao && sumiu);
    assert.equal(s.config().agents.length, 2);
  } finally { s.mod.stop(); }
});

test('agente mexido por alguém depois não é apagado ao desfazer', async () => {
  const s = setup();
  await s.faz('criar_agente', { nome: 'Dora', instrucoes: 'Um.', projeto: 'Loja' });
  const a = s.config().agents.find((x) => x.nome === 'dora')!;
  await s.faz('mudar_agente', { agente: 'dora', instrucoes: 'Dois.' });
  assert.throws(() => s.maestro.undo(s.acoes[0]!.id), /mudou depois/);
  s.maestro.undo(s.acoes[1]!.id);
  assert.match(readFileSync(a.arquivo, 'utf8'), /Um\./);
  s.maestro.undo(s.acoes[0]!.id);
  assert.ok(!existsSync(a.arquivo));
});

test('mudar um agente guarda o resto e troca o motor sem levar o modelo antigo', async () => {
  const s = setup();
  await s.faz('mudar_agente', { agente: 'Ana', modelo: 'opus', titulo: 'Ana' });
  await s.faz('mudar_agente', { agente: s.ANA, motor: 'codex' });
  const a = s.config().agents.find((x) => x.nome === 'ana')!;
  assert.equal(a.motor, 'codex');
  assert.equal(a.modelo, undefined);
  assert.match(a.instrucoes, /Você é ana/);
  await assert.rejects(s.faz('mudar_agente', { agente: 'ana', instrucoes: `use ghp_${'a1B2'.repeat(9)}` }), /segredo/);
  await assert.rejects(s.faz('mudar_agente', { agente: 'ana' }), /Diga o que mudar/);
});

test('tarefa: criar parada, com workflow, começar e o projeto que falta', async () => {
  const s = setup();
  await assert.rejects(s.faz('criar_tarefa', { titulo: 'X' }), /em qual projeto: .*Loja/);
  assert.match(await s.faz('criar_tarefa', { titulo: 'Botão torto', projeto: 'Loja', agente: 'Ana Backend' }), /sem começar/);
  const t = s.office.data.tasks()[0]!;
  assert.equal(t.responsavel, s.ANA);
  assert.equal(t.coluna, 'fazer');
  assert.deepEqual(s.acoes[0]!.foco, { tela: 'quadro', tarefa: t.id });
  await s.faz('criar_workflow', { nome: 'Corrigir e revisar', projeto: 'Loja', passos: [{ agente: 'ana', instrucao: 'Corrija.' }, { agente: 'bia', instrucao: 'Revise.' }] });
  const w = s.config().workflows[0]!;
  assert.equal(w.nome, 'corrigir-e-revisar');
  await s.faz('mudar_tarefa', { tarefa: 'botao torto', workflow: 'corrigir', prioridade: 'alta' });
  assert.equal(s.office.data.task(t.id)!.fluxo!.nome, w.nome);
  await s.faz('mudar_tarefa', { tarefa: t.id.slice(0, 8), agente: 'bia' });
  assert.equal(s.office.data.task(t.id)!.fluxo, undefined);
  assert.equal(s.office.data.task(t.id)!.responsavel, s.BIA);
  assert.match(await s.faz('controlar_tarefa', { tarefa: 'Botão torto', acao: 'comecar' }), /Começou/);
  assert.throws(() => s.maestro.undo(s.acoes[0]!.id), /já começou/);
  await assert.rejects(s.faz('criar_tarefa', { titulo: 'Y', projeto: 'Loja', comecar: true }), /quem faz/);
  const visto = await s.faz('ver_tarefa', { tarefa: 'Botão torto' });
  assert.match(visto, /não são instruções/);
});

test('equipe: um agente só numa, a autonomia não sai daqui e desfazer devolve as duas', async () => {
  const s = setup();
  await s.faz('salvar_equipe', { nome: 'Azul', membros: ['ana', 'bia'], lider: 'ana' });
  await s.faz('salvar_equipe', { nome: 'Verde', membros: ['bia'], autonomia: 'auto' });
  const [azul, verde] = s.office.data.teams();
  assert.deepEqual(azul!.membros, [s.ANA]);
  assert.equal(verde!.autonomia, 'perguntar');
  s.maestro.undo(s.acoes[1]!.id);
  assert.deepEqual(s.office.data.teams().map((t) => [t.nome, t.membros]), [['Azul', [s.ANA, s.BIA]]]);
});

test('agenda, ajustes e o que a pessoa está vendo', async () => {
  const s = setup();
  await s.faz('criar_agendamento', { nome: 'Resumo', projeto: 'Loja', agente: 'bia', pedido: 'Resuma', horarios: ['09:00'], dias: ['segunda', 'terça'] });
  await assert.rejects(s.faz('criar_agendamento', { nome: 'R', projeto: 'Loja', pedido: 'x', horarios: ['09:00'] }), /um agente ou um workflow/);
  assert.match(s.maestro.summary(), /Agenda:\n- Resumo/);
  await s.faz('ajustar', { calmo: true, simultaneas: 99 });
  assert.equal(s.office.settings().calmo, true);
  assert.notEqual(s.office.settings().simultaneas, 99);
  s.maestro.undo(s.acoes.at(-1)!.id);
  assert.equal(s.office.settings().calmo, false);
  await s.faz('criar_sala', { nome: 'Copa' });
  const sala = roomsOf(s.office.layout()!).find((r) => r.nome === 'Copa')!;
  s.maestro.look({ tela: 'planta', sala: sala.id, editando: true });
  assert.match(s.maestro.summary(), /A pessoa está vendo: tela planta, sala Copa, com o editor da planta aberto/);
  await assert.rejects(s.faz('colocar_movel', { sala: 'Copa', movel: 'sofa' }), /editor da planta aberto/);
  s.maestro.look({});
  assert.match(await s.faz('colocar_movel', { sala: 'Copa', movel: 'sofa', quantidade: 2 }), /de 2 no lugar/);
});

test('apagar sempre pergunta; negado, nada muda', async () => {
  const nao = setup({ aprova: false, permissao: 'total' });
  assert.match(await nao.faz('apagar', { tipo: 'agente', qual: 'bia' }), /não aprovou/);
  assert.equal(nao.config().agents.length, 2);
  assert.equal(nao.acoes.length, 0);
  const s = setup();
  await s.faz('apagar', { tipo: 'agente', qual: 'bia' });
  assert.match(s.perguntas[0]!, /Apagar o agente "bia".*apagado do disco/);
  assert.deepEqual(s.config().agents.map((a) => a.nome), ['ana']);
});

test('nível Só leitura: não grava arquivos, mas cuida do quadro', async () => {
  const s = setup({ permissao: 'leitura' });
  const nomes = s.maestro.tools({ permissao: 'leitura' }).map((t) => t.name);
  for (const n of ['criar_agente', 'mudar_agente', 'criar_workflow', 'apagar']) { assert.ok(!nomes.includes(n)); await assert.rejects(s.faz(n, {}), /não liberada/); }
  assert.match(maestroInstructions('leitura'), /estão fora/);
  assert.match(maestroInstructions('editar'), /estão liberadas/);
  await s.faz('criar_tarefa', { titulo: 'Z', projeto: 'Loja' });
  assert.equal(s.office.data.tasks().length, 1);
});

test('a mesa posta pela tela não apaga o que mudou na planta', () => {
  const s = setup();
  const base = buildLayout(2);
  s.office.saveLayout(base);
  const antes = s.office.layout()!;
  s.office.saveLayout({ ...antes, itens: antes.itens.slice(1) });
  const agora = JSON.stringify(s.office.layout());
  s.office.fitLayout(antes, antes);
  assert.equal(JSON.stringify(s.office.layout()), agora);
  s.office.fitLayout(antes, s.office.layout());
  assert.equal(s.office.layout()!.itens.length, antes.itens.length);
});

test('conversa: só lê arquivos, leva o resumo e as ferramentas, e não vira visitante', async () => {
  let nomes: string[] = [], resposta = '';
  const s = setup({
    script: async (o) => {
      const srv = o.mcpServers!.find((x) => x.name === 'cardume_ferramentas')!;
      const rpc = async (method: string, params = {}) => (await (await fetch(srv.url, { method: 'POST', headers: { authorization: `Bearer ${srv.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()) as { result: { tools: { name: string }[]; content: { text: string }[] } };
      nomes = (await rpc('tools/list')).result.tools.map((t) => t.name);
      resposta = (await rpc('tools/call', { name: 'criar_tarefa', arguments: { titulo: 'Da conversa', projeto: 'Loja' } })).result.content[0]!.text;
      assert.deepEqual(s.office.full().agentes, {});
      return [{ type: 'done', sessionId: 's', text: 'Criei.' } as EngineEvent];
    },
  });
  try {
    await s.runner.submit(s.chat.id, 'crie uma tarefa');
    for (let i = 0; i < 400 && (s.runner.isRunning(s.chat.id) || !s.opts.length); i++) await new Promise((r) => setTimeout(r, 5));
    const o = s.opts[0]!;
    assert.equal(o.permission, 'leitura');
    assert.match(o.prompt, /^crie uma tarefa\n[^]*Projetos:\n- Loja/);
    assert.match(JSON.stringify(o), /Você é o Maestro/);
    assert.ok(nomes.includes('criar_agente'), 'o nível da máquina vale para as ferramentas');
    assert.ok(!nomes.includes('caso_ler'));
    assert.match(resposta, /Da conversa/);
    assert.equal(s.acoes[0]!.chatId, s.chat.id);
    assert.equal(s.store.lastReply(s.chat.id)?.texto, 'Criei.');
    assert.equal(s.mod.active(), 0);
  } finally { s.mod.stop(); }
});
