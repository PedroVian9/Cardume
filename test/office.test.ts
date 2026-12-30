import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/core/db.ts';
import { Runner } from '../src/core/runner.ts';
import type { Config } from '../src/core/config.ts';
import type { EngineEvent, RunOptions } from '../src/engine/types.ts';
import { Office } from '../src/core/office/index.ts';
import { breakMinute } from '../src/core/office/life.ts';
import { listFiles, readFile } from '../src/core/office/files.ts';
import { advanceTournament, buildPaper, dailyLine, newTournament } from '../src/core/office/paper.ts';
import {
  activityOf, agentKey, cleanLook, cleanSettings, dayDecor, daylight, DEFAULT_SETTINGS, extractWork, guestKey, keyName, levelOf, mentioned, patchSettings, seasonOf, stepsOf,
  type OfficeEvent, type OfficeRoom,
} from '../src/shared/office.ts';

const pasta = mkdtempSync(join(tmpdir(), 'cardume-esc-'));
const bloco = (x: unknown) => `Pronto.\n\n\`\`\`escritorio\n${JSON.stringify(x)}\n\`\`\``;
const ag = (nome: string, titulo?: string) => ({ nome, titulo, motor: 'claude' as const, skills: [], instrucoes: nome, arquivo: `agents/${nome}.md`, origem: '/equipe' });
const config: Config = { agents: [ag('ana', 'Ana Backend'), ag('bia'), ag('caio')], skills: [], workflows: [
  { nome: 'dupla', origem: '/equipe', passos: [{ agente: 'ana' }, { agente: 'bia' }], arquivo: 'workflows/dupla.yaml' },
], problemas: [] };
const ANA = agentKey('ana', '/equipe');
const BIA = agentKey('bia', '/equipe');
const CAIO = agentKey('caio', '/equipe');

type Script = (opts: RunOptions, n: number) => EngineEvent[] | Promise<EngineEvent[]>;
function setup(script: Script, now: () => number = Date.now) {
  const store = new Store(':memory:');
  const calls: RunOptions[] = [];
  const eventos: OfficeEvent[] = [];
  let office: Office | undefined;
  const runner = new Runner({
    store, config: () => config, accountDir: async () => undefined, permissionCeiling: () => 'editar',
    emit: (e) => office?.onEvent(e),
    runTurn: async function* (opts) { calls.push(opts); for (const e of await script(opts, calls.length)) yield e; },
  });
  const proj = store.addProject('api', pasta);
  const abre = () => (office = new Office({ store, runner, config: () => config, changed: () => {}, event: (e) => eventos.push(e), line: () => {}, now, random: () => 0.3 }));
  return { store, runner, calls, eventos, proj, office: abre(), abre };
}
async function until(cond: () => boolean, oque: string): Promise<void> {
  for (let i = 0; i < 400; i++) { if (cond()) return; await new Promise((r) => setTimeout(r, 5)); }
  assert.fail(`não aconteceu: ${oque}`);
}
const done = (text: string): EngineEvent[] => [{ type: 'done', sessionId: 's', text }];

// ------------------------------------------------------------------------- regras puras

test('chaves: mesmo agente em outra grafia da pasta, e o nome de volta', () => {
  assert.equal(agentKey('qa', 'C:\\Time\\'), agentKey('qa', 'c:/time'));
  assert.notEqual(agentKey('qa', '/a'), agentKey('qa', '/b'));
  assert.equal(keyName(agentKey('qa', '/a')), 'qa');
});

test('ferramentas viram atividades', () => {
  const casos: [string, string][] = [['PowerShell', 'comando'], ['Edit', 'arquivo'], ['Read', 'lendo'], ['Grep', 'busca'], ['mcp__cardume_navegador__ler', 'web'], ['Task', 'delegando'], ['TodoWrite', 'plano'], ['TaskUpdate', 'plano'], ['caso_ler', 'ferramenta']];
  for (const [t, a] of casos) assert.equal(activityOf(t), a, t);
});

test('ajustes: valor inválido fica como estava e patch não apaga o resto', () => {
  const a = patchSettings(DEFAULT_SETTINGS, { daily: { hora: '25:00', ativo: false }, maxAjudantes: 999, datas: [{ nome: 'Ana', dia: '03-14', icone: 'bolo' }, { nome: 'x', dia: '14/03' }], lixo: 1 });
  assert.equal(a.daily.hora, '09:30');
  assert.equal(a.daily.ativo, false);
  assert.deepEqual(a.daily.dias, [1, 2, 3, 4, 5]);
  assert.equal(a.maxAjudantes, 48);
  assert.deepEqual(a.datas, [{ nome: 'Ana', dia: '03-14', icone: 'bolo' }]);
  assert.ok(!('lixo' in a));
  assert.equal(patchSettings(a, { calmo: true }).datas.length, 1);
  assert.equal(patchSettings(patchSettings(a, { pet: { favorito: ANA } }), { pet: { favorito: undefined } }).pet.favorito, undefined);
  assert.deepEqual(cleanSettings(undefined), DEFAULT_SETTINGS);
  assert.deepEqual(cleanLook({ chapeu: 'cartola', oculos: 'zzz', tom: 9, corChapeu: 'red' }), { chapeu: 'cartola', tom: 2 });
});

test('calendário: estação do hemisfério, feriado que vira o ano, sexta e a sua data', () => {
  const em = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
  assert.equal(seasonOf(em(2026, 7, 1), 'sul'), 'inverno');
  assert.equal(seasonOf(em(2026, 7, 1), 'norte'), 'verao');
  assert.equal(dayDecor(em(2027, 1, 1), DEFAULT_SETTINGS).feriado, 'anoNovo');
  assert.equal(dayDecor(em(2026, 12, 25), DEFAULT_SETTINGS).feriado, 'natal');
  assert.equal(dayDecor(em(2026, 3, 13, 9), DEFAULT_SETTINGS).rosquinhas, true);
  assert.equal(dayDecor(em(2026, 3, 13, 18), DEFAULT_SETTINGS).rosquinhas, false);
  assert.equal(dayDecor(em(2026, 3, 14), patchSettings(DEFAULT_SETTINGS, { datas: [{ nome: 'Ana', dia: '03-14', icone: 'bolo' }] })).ocasiao?.nome, 'Ana');
  assert.equal(daylight(em(2026, 3, 13, 12)), 1);
  assert.equal(daylight(em(2026, 3, 13, 23)), 0);
});

test('bloco escritorio: lê do fim, corta pedidos e deixa bloco inválido como texto', () => {
  const r = extractWork(bloco({ pedidos: Array.from({ length: 5 }, (_, i) => ({ para: 'bia', titulo: `t${i}` })) }));
  assert.equal(r.texto, 'Pronto.');
  assert.equal(r.bloco?.pedidos?.length, 3);
  assert.equal(extractWork('```escritorio\n{oi\n```').bloco, undefined);
  assert.equal(extractWork(bloco({ nada: 1 })).bloco, undefined);
});

test('menções e níveis', () => {
  const ps = [{ chave: 'a', nome: 'ana', titulo: 'Ana Backend' }, { chave: 'b', nome: 'ana-qa' }];
  assert.deepEqual(mentioned('oi @ana, veja', ps), ['a']);
  assert.deepEqual(mentioned('oi @ana-qa', ps), ['b']);
  assert.deepEqual(mentioned('@Ana Backend?', ps), ['a']);
  assert.deepEqual(mentioned('e-mail ana', ps), []);
  assert.deepEqual(levelOf(0), { nivel: 1, atual: 0, meta: 50 });
  assert.deepEqual(levelOf(160), { nivel: 3, atual: 10, meta: 150 });
});

test('daily e jornal saem do diário', () => {
  let id = 0;
  const e = (tipo: OfficeEvent['tipo'], agente: string, x: Partial<OfficeEvent> = {}): OfficeEvent => ({ id: ++id, dia: '2026-03-13', em: new Date(2026, 2, 13, 10, id).getTime(), tipo, agente, ...x });
  const evs = [e('ok', ANA, { n: 600_000, atividade: 'arquivo' }), e('tarefa', ANA, { titulo: 'Login', n: 15 }), e('erro', BIA), e('ok', guestKey('Claude'), { n: 1000 })];
  assert.match(dailyLine(evs, ANA), /^Terminei 1 tarefa: Login; respondi 1 pedido/);
  assert.match(dailyLine(evs, BIA), /ainda vendo isso/);
  assert.match(dailyLine(evs, CAIO), /quieto/);
  const p = buildPaper('2026-03-13', evs, 0);
  assert.equal(p.manchete, 'Entregue: Login');
  assert.equal(p.destaque?.agente, ANA);
  assert.deepEqual(p.colunas.map((c) => c.agente), [ANA, BIA]);
});

test('torneio: chave de 4 fecha com campeão, e quem foi trabalhar perde por W.O.', () => {
  let t = newTournament('t', 'dardos', ['a', 'b', 'c', 'd'], 0, () => 0.4);
  const fim = (i: number) => t.partidas[i]!.fim;
  t = advanceTournament(t, fim(0), () => false);
  assert.equal(t.partidas[0]!.vencedor, 'a');
  t = advanceTournament(t, t.partidas[1]!.inicio, (k) => k === 'c');
  assert.equal(t.partidas[1]!.vencedor, 'd');
  assert.equal(t.partidas[1]!.wo, true);
  assert.deepEqual([t.partidas[2]!.a, t.partidas[2]!.b], ['a', 'd']);
  t = advanceTournament(t, fim(2), () => false);
  assert.equal(t.campeao, 'a');
  const m = breakMinute('2026-03-13', 1, 2);
  assert.ok(m >= 720 && m < 17 * 60);
});

// ------------------------------------------------------------------------- vida

test('conversa de verdade vira estado vivo, espera e diário sem texto de mensagem', async () => {
  let solta: () => void = () => {};
  const segura = new Promise<void>((r) => { solta = r; });
  const x = setup(async (_o, n) => {
    if (n === 1) { await segura; return [{ type: 'tool', name: 'Edit', detail: 'segredo.ts' } as EngineEvent, ...done('SEGREDO pronto')]; }
    return done('Certo.\n\n```pergunta\n{"pergunta":"Qual SEGREDO?"}\n```');
  });
  const chat = x.store.createChat(x.proj.id, { tipo: 'agente', nome: 'ana', pasta: '/equipe' });
  const p = x.runner.submit(chat.id, 'SEGREDO');
  await until(() => x.calls.length === 1, 'turno começar');
  const vivo = x.office.snapshot().agentes[ANA]!;
  assert.equal(vivo.estado, 'trabalhando');
  assert.equal(vivo.chatId, chat.id);
  solta();
  await p;
  assert.equal(x.office.snapshot().agentes[ANA]!.estado, 'livre');
  await x.runner.submit(chat.id, 'de novo');
  const esp = x.office.snapshot().agentes[ANA]!;
  assert.equal(esp.estado, 'esperando');
  assert.equal(esp.espera?.tipo, 'pergunta');
  x.runner.discardPause(chat.id);
  assert.equal(x.office.snapshot().agentes[ANA]!.espera, undefined);
  assert.ok(!JSON.stringify(x.eventos).includes('SEGREDO'));
  assert.ok(!JSON.stringify(x.office.snapshot().agentes).includes('SEGREDO'));
  x.store.close();
});

test('workflow passa a pasta de um para o outro; três erros travam e um acerto recupera', async () => {
  let falha = false;
  const x = setup(() => (falha ? [{ type: 'error', message: 'caiu' } as EngineEvent] : done('ok')));
  const wf = x.store.createChat(x.proj.id, { tipo: 'workflow', nome: 'dupla', pasta: '/equipe' });
  await x.runner.submit(wf.id, 'vai');
  const entrega = x.eventos.find((e) => e.tipo === 'entrega');
  assert.deepEqual([entrega?.agente, entrega?.para], [ANA, BIA]);
  const c = x.store.createChat(x.proj.id, { tipo: 'agente', nome: 'caio', pasta: '/equipe' });
  falha = true;
  for (let i = 0; i < 3; i++) await x.runner.submit(c.id, 'x');
  assert.equal(x.office.snapshot().agentes[CAIO]?.humor, 'travado');
  falha = false;
  await x.runner.submit(c.id, 'x');
  assert.ok(x.eventos.some((e) => e.tipo === 'recuperou' && e.agente === CAIO));
  assert.notEqual(x.office.snapshot().agentes[CAIO]?.humor, 'travado');
  x.store.close();
});

test('daily na hora uma vez por dia, jornal no fim do dia e torneio na pausa', () => {
  let t = new Date(2026, 2, 13, 9, 29).getTime(); // sexta
  const x = setup(() => done('ok'), () => t);
  x.office.tick();
  assert.equal(x.office.snapshot().daily, undefined);
  t += 2 * 60_000;
  x.office.tick();
  assert.equal(x.office.snapshot().daily?.falas.length, 3);
  t += 2 * 60_000;
  x.office.tick();
  assert.equal(x.office.snapshot().daily, undefined);
  assert.equal(x.office.snapshot().salas.filter((s) => s.tipo === 'daily').length, 1);
  t = new Date(2026, 2, 13, 16, 40).getTime();
  x.office.tick();
  const torneio = x.office.snapshot().torneio!;
  assert.equal(torneio.jogadores.length, 3);
  for (let i = 0; i < 40; i++) { t += 5000; x.office.tick(); }
  assert.equal(x.office.data.scores().reduce((s, r) => s + r.trofeus, 0), 1);
  t = new Date(2026, 2, 13, 18, 1).getTime();
  x.office.tick();
  x.office.tick();
  assert.equal(x.eventos.filter((e) => e.tipo === 'jornal').length, 1);
  assert.ok(x.office.data.paper('2026-03-13'));
  x.store.close();
});

test('daily de uma sala: só quem é dela, na mesa dela, sem gastar a daily geral do dia', async () => {
  let t = new Date(2026, 2, 13, 8, 0).getTime();
  const x = setup(() => done('ok'), () => t);
  const c = x.store.createChat(x.proj.id, { tipo: 'agente', nome: 'bia', pasta: '/equipe' });
  await x.runner.submit(c.id, 'oi');
  await until(() => x.eventos.some((e) => e.tipo === 'ok'), 'bia respondeu');
  t += 60_000;
  assert.deepEqual(Object.keys(x.office.life.dailyPreview()), [BIA]);
  const d = x.office.life.startDaily({ agentes: [ANA, BIA], titulo: 'API', mesa: 'r1' });
  assert.deepEqual(d.falas.map((f) => f.agente), [BIA, ANA], 'quem trabalhou fala primeiro');
  assert.equal(d.mesa, 'r1');
  assert.match(x.office.snapshot().salas.find((s) => s.id === d.id)!.titulo, /^Daily · API · /);
  t = d.fim + 1;
  x.office.tick();
  assert.equal(x.office.snapshot().daily, undefined);
  // Outra daily da sala não repete; a geral ainda acontece na hora dela e conta tudo, porque os outros não ouviram a da sala.
  assert.match(x.office.life.startDaily({ agentes: [BIA], titulo: 'API' }).falas[0]!.texto, /Tudo quieto/);
  t += 60 * 60_000;
  x.office.tick();
  t = new Date(2026, 2, 13, 9, 31).getTime();
  x.office.tick();
  const geral = x.office.snapshot().daily!;
  assert.equal(geral.falas.length, 3);
  assert.match(geral.falas.find((f) => f.agente === BIA)!.texto, /Respondi 1 pedido/);
  assert.ok(x.office.life.dailyPreview()[BIA]);
  assert.equal(x.calls.length, 1, 'daily não gasta turno');
  assert.throws(() => x.office.life.startDaily({ agentes: ['ninguem|/x'] }), /desta sala/);
  x.store.close();
});

// ------------------------------------------------------------------------- quadro

test('tarefa: conversa no projeto, conclusão, pontos e projeto fechado', async () => {
  const x = setup(() => done(bloco({ situacao: 'feita', resumo: 'Login no ar.' })));
  const a = x.office.board.add({ projetoId: x.proj.id, titulo: 'Login', responsavel: ANA });
  x.office.board.add({ projetoId: x.proj.id, titulo: 'Tela', responsavel: BIA, prioridade: 'alta' });
  assert.equal(x.office.board.start(a.id).coluna, 'fazendo');
  await until(() => x.office.data.task(a.id)?.coluna === 'feito', 'primeira feita');
  assert.equal(x.office.data.task(a.id)!.resumo, 'Login no ar.');
  assert.equal(x.store.getChat(x.office.data.task(a.id)!.chatId!)?.titulo, 'Tarefa: Login');
  assert.ok(!x.eventos.some((e) => e.tipo === 'projeto'));
  x.office.board.setAuto(x.proj.id, true);
  await until(() => x.office.data.tasks().every((t) => t.coluna === 'feito'), 'automático terminar');
  assert.deepEqual(x.eventos.filter((e) => e.tipo === 'projeto').map((e) => e.agente).sort(), [ANA, BIA].sort());
  assert.equal(x.office.data.scores().find((s) => s.agente === BIA)?.xp, 75);
  assert.equal(x.office.snapshot().bolo, true);
  x.store.close();
});

test('pedido entre agentes espera o OK, volta para quem pediu e respeita a equipe fechada', async () => {
  const x = setup((o) => {
    if (o.prompt.includes('Respostas dos colegas')) return done(bloco({ situacao: 'feita', resumo: o.prompt.includes('Desenho pronto') ? 'com desenho' : 'sem' }));
    if (o.prompt.includes('Pedido de Ana Backend')) return done(bloco({ situacao: 'feita', resumo: 'Desenho pronto' }));
    return done(bloco({ pedidos: [{ para: 'bia', titulo: 'Desenhar' }, { para: 'caio', titulo: 'Testar' }] }));
  });
  x.office.board.saveTeam({ nome: 'QA', cor: '#22c377', membros: [CAIO], aceita: 'equipe', autonomia: 'auto', revisao: 'ninguem', turnosHora: 5 });
  const a = x.office.board.add({ projetoId: x.proj.id, titulo: 'Tela', responsavel: ANA });
  x.office.board.start(a.id);
  await until(() => x.office.data.tasks().length === 2, 'pedido criado');
  const filha = x.office.data.tasks().find((t) => t.pai === a.id)!;
  assert.equal(filha.responsavel, BIA);
  assert.equal(filha.aguardaOk, true);
  assert.equal(x.calls.length, 1, 'nada roda antes do OK');
  x.office.board.answer(filha.id, true);
  await until(() => x.office.data.task(a.id)?.coluna === 'feito', 'mãe terminar');
  assert.equal(x.office.data.task(a.id)!.resumo, 'com desenho');
  x.store.close();
});

test('revisão por colega devolve uma vez e aprova; erro trava a tarefa', async () => {
  let revisoes = 0;
  const x = setup((o) => {
    if (o.prompt.includes('# Revisão:')) return done(bloco(++revisoes === 1 ? { veredito: 'devolvido', motivo: 'Falta teste' } : { veredito: 'aprovado' }));
    if (o.prompt.includes('quebra')) return [{ type: 'error', message: 'sem limite' } as EngineEvent];
    return done(bloco({ situacao: 'feita', resumo: o.prompt.includes('Falta teste') ? 'v2' : 'v1' }));
  });
  x.office.board.saveTeam({ nome: 'Dev', cor: '#7c4dff', membros: [ANA, BIA], lider: BIA, aceita: 'todos', autonomia: 'perguntar', revisao: 'colega', turnosHora: 50 });
  const a = x.office.board.add({ projetoId: x.proj.id, titulo: 'API', responsavel: ANA });
  x.office.board.start(a.id);
  await until(() => x.office.data.task(a.id)?.coluna === 'feito', 'aprovada');
  const t = x.office.data.task(a.id)!;
  assert.equal(t.resumo, 'v2');
  assert.equal(t.voltas, 1);
  const b = x.office.board.add({ projetoId: x.proj.id, titulo: 'quebra', responsavel: CAIO });
  x.office.board.start(b.id);
  await until(() => !!x.office.data.task(b.id)?.bloqueio, 'travar');
  assert.match(x.office.data.task(b.id)!.bloqueio!, /sem limite/);
  x.store.close();
});

test('limites: uma por vez entra na fila, a pausa segura e o limite por hora segura o automático', async () => {
  const soltas: (() => void)[] = [];
  const x = setup(async () => { await new Promise<void>((r) => soltas.push(r)); return done(bloco({ situacao: 'feita' })); });
  x.office.saveSettings({ simultaneas: 1, turnosHora: 2 });
  const ids = ['a', 'b', 'c'].map((titulo) => x.office.board.add({ projetoId: x.proj.id, titulo, responsavel: ANA }).id);
  x.office.board.start(ids[0]!);
  assert.equal(x.office.board.start(ids[1]!).naFila, true);
  await until(() => soltas.length === 1, 'primeira');
  soltas[0]!();
  await until(() => soltas.length === 2, 'segunda sai da fila');
  x.office.board.setAuto(x.proj.id, true);
  soltas[1]!();
  await until(() => x.office.data.task(ids[1]!)?.coluna === 'feito', 'segunda feita');
  assert.equal(x.office.data.task(ids[2]!)?.coluna, 'fazer', 'limite por hora');
  x.office.saveSettings({ pausado: true, turnosHora: 50 });
  assert.throws(() => x.office.board.start(ids[2]!), /pausa/);
  x.office.saveSettings({ pausado: false });
  await until(() => soltas.length === 3, 'volta da pausa');
  soltas[2]!();
  await until(() => x.office.data.task(ids[2]!)?.coluna === 'feito', 'terceira');
  x.store.close();
});

test('tarefa de vários agentes em ordem: cada parte recebe as anteriores e quem fecha recebe todas', async () => {
  const { office, calls, store, proj, eventos } = setup((o, n) => done(n === 3 ? bloco({ situacao: 'feita', resumo: 'tudo junto' }) : bloco({ situacao: 'feita', resumo: `parte ${n} pronta` })));
  const t = office.board.create({ projetoId: proj.id, titulo: 'Tela de login', detalhe: 'Login com e-mail', criterios: ['Testes passam', ' '], etapas: [{ agente: ANA, oque: 'Criar a API' }, { agente: BIA, oque: 'Fazer a tela' }], responsavel: ANA }, true);
  assert.equal(t.coluna, 'fazendo');
  assert.deepEqual(t.criterios, ['Testes passam']);
  await until(() => office.data.task(t.id)?.coluna === 'feito', 'fechou');
  assert.equal(calls.length, 3);
  assert.match(calls[0]!.prompt, /Sua parte na tarefa: Tela de login[\s\S]*Criar a API[\s\S]*Login com e-mail[\s\S]*Testes passam/);
  assert.doesNotMatch(calls[0]!.prompt, /O que já está pronto/);
  assert.match(calls[1]!.prompt, /Fazer a tela[\s\S]*O que já está pronto[\s\S]*parte 1 pronta/);
  assert.match(calls[2]!.prompt, /Testes passam[\s\S]*O que cada um fez[\s\S]*parte 1 pronta[\s\S]*parte 2 pronta[\s\S]*Você fecha/);
  const fim = office.data.task(t.id)!;
  assert.equal(fim.resumo, 'tudo junto');
  assert.ok(stepsOf(fim, office.data.tasks()).every((p) => p.feita));
  // Cada um na sua conversa, e as partes não contam como tarefas do projeto.
  assert.equal(store.listChats(proj.id).length, 3);
  assert.equal(eventos.filter((e) => e.tipo === 'projeto').length, 0);
  assert.throws(() => office.board.remove(fim.etapas![0]!.tarefaId!), /parte de outra tarefa/);
  office.board.remove(t.id);
  assert.equal(office.data.tasks().length, 0);
});

test('partes ao mesmo tempo respeitam o limite, a que falha segura o fechamento e recomeça sozinha', async () => {
  let falha = true;
  const { office, calls, proj } = setup((o) => (/A sua parte\nFazer a tela/.test(o.prompt) && falha ? [{ type: 'error', message: 'caiu' }] : done(bloco({ situacao: 'feita', resumo: 'ok' }))));
  office.saveSettings({ simultaneas: 1 });
  const t = office.board.create({ projetoId: proj.id, titulo: 'Tela', ritmo: 'juntos', etapas: [{ agente: ANA, oque: 'Criar a API' }, { agente: BIA, oque: 'Fazer a tela' }] }, true);
  assert.equal(t.responsavel, ANA);
  assert.equal(office.data.tasks().filter((x) => x.etapa && x.coluna === 'fazendo').length, 1);
  const parte = () => stepsOf(office.data.task(t.id)!, office.data.tasks())[1]!.tarefa!;
  await until(() => !!parte().bloqueio, 'a parte travou');
  assert.equal(calls.length, 2);
  assert.equal(office.data.task(t.id)!.coluna, 'fazendo');
  falha = false;
  office.board.start(parte().id);
  await until(() => office.data.task(t.id)!.coluna === 'feito', 'fechou depois de tentar de novo');
  assert.equal(calls.length, 4);
});

test('parar segura as partes, editar troca quem participa e começar segue do que falta', async () => {
  let solta = () => {};
  const { office, calls, proj } = setup(async (o, n) => { if (n === 2) await new Promise<void>((r) => { solta = r; o.signal?.addEventListener('abort', () => r()); }); return done(bloco({ situacao: 'feita', resumo: `r${n}` })); });
  const t = office.board.create({ projetoId: proj.id, titulo: 'Tela', etapas: [{ agente: ANA, oque: 'API' }, { agente: BIA, oque: 'Tela' }] }, true);
  await until(() => calls.length === 2, 'segunda parte');
  assert.throws(() => office.board.update(t.id, { etapas: [{ agente: ANA }, { agente: CAIO }] }), /Pare a tarefa/);
  office.board.stop(t.id);
  solta();
  await until(() => office.data.tasks().every((x) => x.coluna !== 'fazendo'), 'parou tudo');
  const [api] = office.data.task(t.id)!.etapas!;
  const mudou = office.board.update(t.id, { etapas: [api!, { agente: CAIO, oque: 'Tela' }] });
  assert.equal(mudou.etapas![0]!.tarefaId, api!.tarefaId);
  assert.equal(office.data.tasks().length, 2);
  office.board.start(t.id);
  await until(() => office.data.task(t.id)!.coluna === 'feito', 'terminou');
  // API não repetiu: uma vez cada parte, a que foi parada, a do Caio e o fechamento.
  assert.equal(calls.length, 4);
  assert.match(calls[2]!.prompt, /O que já está pronto[\s\S]*r1/);
});

test('criar e começar: em pausa ou sem quem faça, nada fica no quadro; só com a equipe, alguém dela pega', async () => {
  const { office, proj } = setup(() => done('ok'));
  office.saveSettings({ pausado: true });
  assert.throws(() => office.board.create({ projetoId: proj.id, titulo: 'x', responsavel: ANA }, true), /em pausa/);
  office.saveSettings({ pausado: false });
  assert.throws(() => office.board.create({ projetoId: proj.id, titulo: 'x' }, true), /Escolha quem/);
  assert.throws(() => office.board.create({ projetoId: proj.id, titulo: 'x', etapas: [{ agente: ANA }, { agente: 'sumiu|/x' }] }, true), /não está mais/);
  assert.equal(office.data.tasks().length, 0);
  const eq = office.board.saveTeam({ nome: 'Back', cor: '#7c4dff', membros: [BIA], aceita: 'todos', autonomia: 'perguntar', revisao: 'ninguem', turnosHora: 10 });
  const t = office.board.create({ projetoId: proj.id, titulo: 'x', equipe: eq.id }, true);
  assert.equal(t.responsavel, BIA);
  await until(() => office.data.task(t.id)!.coluna === 'feito', 'feita pela equipe');
});

test('app fechado no meio: a tarefa fica travada e a sala reabre parada', () => {
  const x = setup(() => done('ok'));
  const t = x.office.board.add({ projetoId: x.proj.id, titulo: 'a', responsavel: ANA });
  x.office.data.saveTask({ ...t, coluna: 'fazendo' });
  x.office.data.saveRoom({ id: 'r', tipo: 'grupo', titulo: 'x', participantes: [ANA, BIA], rodadas: 1, estado: 'rodando', chats: {}, criadoEm: 0, atualizadoEm: 0 } as OfficeRoom);
  const o = x.abre();
  assert.match(o.data.task(t.id)!.bloqueio!, /fechou/);
  assert.equal(o.data.room('r')!.estado, 'aberta');
  x.store.close();
});

// ------------------------------------------------------------------------- reuniões

test('reunião: cada um lê só o que é novo, encerra com resumo e as ações viram tarefas', async () => {
  const x = setup((o, n) => (o.prompt.includes('Encerramento')
    ? done(bloco({ resumo: 'Combinado.', decisoes: ['Usar SQLite'], acoes: [{ titulo: 'Criar tabela', responsavel: 'Ana Backend' }] }))
    : done(o.prompt.includes('Conversa até aqui') ? `fala ${n}` : '(passo)')));
  const r = x.office.rooms.create({ tipo: 'reuniao', titulo: 'Plano', projetoId: x.proj.id, participantes: [ANA, BIA], pauta: 'Banco', rodadas: 3 });
  await until(() => x.office.data.room(r.id)?.estado === 'aberta' && x.calls.length >= 4, 'rodadas');
  assert.equal(x.calls.length, 4, 'para quando ninguém tem nada a acrescentar');
  assert.match(x.calls[1]!.prompt, /fala 1/);
  assert.match(x.calls[2]!.prompt, /fala 2/);
  assert.ok(!x.calls[2]!.prompt.includes('fala 1'), 'não repete a própria fala');
  await x.office.rooms.end(r.id, true);
  const fim = x.office.data.room(r.id)!;
  assert.equal(fim.estado, 'encerrada');
  assert.deepEqual(fim.decisoes, ['Usar SQLite']);
  assert.equal(fim.acoes?.[0]?.responsavel, ANA);
  const com = x.office.rooms.actionsToTasks(r.id, [0]);
  assert.ok(com.acoes?.[0]?.tarefaId);
  x.office.rooms.actionsToTasks(r.id, [0]);
  assert.equal(x.office.data.tasks().length, 1);
  x.store.close();
});

test('grupo: só quem foi chamado responde e o erro de um não para a conversa', async () => {
  const x = setup((o) => (o.prompt.includes('como bia') ? [{ type: 'error', message: 'caiu' } as EngineEvent] : done('oi')));
  const r = x.office.rooms.create({ tipo: 'grupo', titulo: 'Papo', projetoId: x.proj.id, participantes: [ANA, BIA, CAIO] });
  assert.equal(x.calls.length, 0);
  x.office.rooms.speak(r.id, '@caio opina');
  await until(() => x.office.data.lines(r.id).length === 2, 'uma resposta');
  assert.equal(x.office.data.lines(r.id)[1]!.autor, CAIO);
  await until(() => x.office.data.room(r.id)?.estado === 'aberta', 'parar');
  x.office.rooms.speak(r.id, 'todos');
  await until(() => x.office.data.lines(r.id).length === 6, 'três respostas');
  assert.equal(x.office.data.lines(r.id)[4]!.tipo, 'erro');
  x.store.close();
});

test('arquivos do PC: nada fora da pasta, nem por link, e segredos não abrem', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'cardume-pc-'));
  const fora = mkdtempSync(join(tmpdir(), 'cardume-fora-'));
  writeFileSync(join(fora, 'x.txt'), 'fora');
  mkdirSync(join(raiz, 'src'));
  mkdirSync(join(raiz, '.git'));
  writeFileSync(join(raiz, 'src', 'a.ts'), 'const a = 1;');
  writeFileSync(join(raiz, '.env'), 'SENHA=1');
  writeFileSync(join(raiz, 'b.bin'), Buffer.from([1, 0, 2]));
  assert.deepEqual(listFiles(raiz, '').map((e) => e.caminho), ['src', '.env', 'b.bin']);
  assert.deepEqual(readFile(raiz, 'src/a.ts'), { tipo: 'texto', texto: 'const a = 1;', cortado: false });
  assert.equal(readFile(raiz, 'b.bin').tipo, 'binario');
  assert.throws(() => readFile(raiz, '.env'), /senhas/);
  assert.throws(() => listFiles(raiz, '..'), /fora da pasta/);
  assert.throws(() => readFile(raiz, join(fora, 'x.txt')), /fora da pasta/);
  symlinkSync(fora, join(raiz, 'link'), 'junction');
  assert.throws(() => listFiles(raiz, 'link'), /fora da pasta/);
});
