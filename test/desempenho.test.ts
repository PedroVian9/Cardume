// O que mantém o app leve: avisos só quando algo mudou, busca em pedaços, respostas ao vivo por blocos.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Store } from '../src/core/db.ts';
import type { Config } from '../src/core/config.ts';
import { Office } from '../src/core/office/index.ts';
import { Scheduler, ScheduleStore } from '../src/core/schedule.ts';
import { applyDelta, type OfficeDelta, type OfficeSnapshot, type OfficeTask } from '../src/shared/office.ts';
import { markdownBlocks } from '../src/renderer/src/lib/markdown-blocks.ts';

const vazio: Config = { agents: [], skills: [], workflows: [], problemas: [] };
const novoOffice = (store: Store) => new Office({
  store, runner: { submit: async () => {}, isRunning: () => false, cancel: () => {} } as never, config: () => vazio, changed: () => {}, event: () => {}, line: () => {},
});
const tarefa = (id: string, projetoId: string, n: number): OfficeTask => ({ id, projetoId, titulo: id, coluna: 'fazer', prioridade: 'media', ordem: n, historico: [], criadoEm: n, atualizadoEm: n }) as unknown as OfficeTask;
/** Como chega do outro lado do IPC. */
const ipc = <T>(v: T): T => structuredClone(v);

test('agenda: o relógio só avisa quando algo venceu', () => {
  const store = new Store(':memory:');
  const p = store.addProject('p', 'C:/p');
  const agenda = new ScheduleStore(store.db);
  let agora = new Date(2026, 11, 29, 8, 0).getTime();
  let avisos = 0;
  const s = new Scheduler({
    store: agenda, now: () => agora, createChat: () => store.createChat(p.id, { tipo: 'direto', motor: 'claude' }), submit: async () => {}, isRunning: () => false, changed: () => { avisos++; },
  });
  agenda.save({ nome: 'x', projetoId: p.id, alvo: { tipo: 'direto', motor: 'claude' }, mensagem: 'oi', regra: { tipo: 'horarios', horarios: ['09:00'], dias: [0, 1, 2, 3, 4, 5, 6] }, ativo: true, recuperar: true } as never, undefined, agora);
  s.tick(); s.tick();
  assert.equal(avisos, 0);
  agora = new Date(2026, 11, 29, 9, 0, 5).getTime();
  s.tick();
  assert.ok(avisos > 0);
  store.close();
});

test('escritório: manda só o que mudou, e o resultado é igual ao estado inteiro', () => {
  const store = new Store(':memory:');
  const a = store.addProject('a', 'C:/a'), b = store.addProject('b', 'C:/b');
  const o = novoOffice(store);
  for (let i = 0; i < 20; i++) o.data.saveTask(tarefa(`t${i}`, i < 15 ? a.id : b.id, i));
  let tela: OfficeSnapshot = ipc(o.full());
  assert.equal(tela.tarefas.length, 20);
  assert.equal(o.delta(), undefined);
  const aplica = (): OfficeDelta => { const d = ipc(o.delta()!); tela = applyDelta(tela, d); assert.deepEqual(tela.tarefas, o.data.tasks()); return d; };

  o.data.saveTask({ ...o.data.task('t3')!, titulo: 'outro' });
  const d = aplica();
  assert.deepEqual(Object.keys(d), ['tarefasMudou']);
  assert.deepEqual(d.tarefasMudou!.map((t) => t.id), ['t3']);

  o.data.deleteTask('t4');
  o.data.saveTask(tarefa('nova', a.id, 99));
  assert.deepEqual(aplica().tarefasSaiu, ['t4']);

  // Apagar o projeto leva as tarefas por cascata, sem passar pelo quadro.
  store.db.prepare('DELETE FROM projects WHERE id = ?').run(b.id);
  assert.equal(aplica().tarefasSaiu!.length, 5);

  o.saveSettings({ pausado: true });
  const e = aplica();
  assert.equal(e.ajustes?.pausado, true);
  assert.equal(e.tarefasMudou, undefined);
  // Uma janela que abre de novo recebe tudo outra vez.
  assert.equal(o.full().tarefas.length, tela.tarefas.length);
  o.stop(); store.close();
});

test('busca: acha em qualquer pedaço, da mais nova para a mais velha, uma vez por conversa', async () => {
  const store = new Store(':memory:');
  const p = store.addProject('p', 'C:/p');
  const velha = store.createChat(p.id, { tipo: 'direto', motor: 'claude' }), meio = store.createChat(p.id, { tipo: 'direto', motor: 'claude' });
  store.addMessage({ chatId: velha.id, papel: 'user', texto: 'a Agulha 100% antiga' });
  store.db.exec('BEGIN');
  const ins = store.db.prepare("INSERT INTO messages (id, chat_id, papel, texto, criado_em, seq) VALUES (?, ?, 'assistant', 'palha', 1, ?)");
  for (let i = 2; i <= 5000; i++) ins.run(`m${i}`, meio.id, i);
  store.db.exec('COMMIT');
  (store as unknown as { seq: number }).seq = 5000;
  store.addMessage({ chatId: meio.id, papel: 'assistant', texto: 'outra agulha' });
  store.addMessage({ chatId: meio.id, papel: 'assistant', texto: 'agulha de novo' });
  store.addMessage({ chatId: meio.id, papel: 'info', texto: 'agulha no aviso' });
  const direto = store.searchMessages('agulha');
  assert.deepEqual(direto.map((h) => h.chatId), [meio.id, velha.id]);
  assert.match(direto[0]!.trecho, /de novo/);
  assert.deepEqual(await store.searchMessagesSoon('agulha'), direto);
  assert.equal(store.searchMessages('100%').length, 1);
  assert.equal(store.searchMessages('agulha', 1).length, 1);
  assert.deepEqual(store.searchMessages('  '), []);
  assert.equal(store.lastReply(meio.id)?.texto, 'agulha de novo');
  assert.equal(store.lastReply(velha.id), undefined);
  store.close();
});

test('resposta ao vivo: os blocos juntos são o texto, e código, lista e tabela não são cortados', () => {
  const md = '# Título\n\nUm parágrafo.\n\n- item\n\n- outro\n\n  dentro\n\nDepois.\n\n```ts\nconst a = 1;\n\n\nconst b = 2;\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nFim\n\n```\naberto\n\nsem fechar';
  const b = markdownBlocks(md);
  assert.equal(b.join('\n\n'), md);
  assert.ok(b.length > 4);
  for (const junto of ['```ts\nconst a = 1;\n\n\nconst b = 2;\n```', '| a | b |\n|---|---|\n| 1 | 2 |', '- item\n\n- outro\n\n  dentro']) assert.ok(b.some((x) => x.includes(junto)), junto);
  assert.equal(b.at(-1), '```\naberto\n\nsem fechar');
  // Uma letra a mais mexe no máximo nos dois últimos blocos (um "-" que vira item se junta ao de cima).
  for (let i = 1; i < md.length; i++) {
    const x = markdownBlocks(md.slice(0, i)), y = markdownBlocks(md.slice(0, i + 1));
    assert.deepEqual(y.slice(0, Math.max(0, x.length - 2)), x.slice(0, -2));
  }
});
