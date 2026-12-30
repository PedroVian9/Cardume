import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isLoopback, startHubServer, type HubServer, type HubServerOptions } from '../src/hub/server.ts';
import { HubStore } from '../src/hub/store.ts';
import { DatabaseSync } from 'node:sqlite';
import { applyInstall, buildPackage, buildSkillPackage, installPlan, packageHash } from '../src/core/hub.ts';
import { folderRoot, readLibraries } from '../src/core/library.ts';
import { devHub, hubModule } from '../src/main/hub.ts';
import type { Store } from '../src/core/db.ts';
import type { Secrets } from '../src/main/secrets.ts';
import {
  badgesOf, bayesNota, HUB_HEADER_NOME, HUB_HEADER_USUARIO, itemId, nameFromLogin, normalizeHubUrl, packagePathProblem, packageProblems, scanSecrets, skillKey, sortItems, tipoOfId,
  type HubAgentDetail, type HubAgentSummary, type HubComment, type HubFile, type HubItemSummary, type HubProduct, type HubSkillDetail,
} from '../src/shared/hub.ts';

function temp(prefixo: string): string {
  return mkdtempSync(join(tmpdir(), `cardume-hub-${prefixo}-`));
}

async function comHub(fn: (hub: HubServer, pedir: Pedir) => Promise<void>, opts: Partial<HubServerOptions> = {}) {
  const dados = temp('dados');
  const hub = await startHubServer({ dados, porta: 0, ...opts });
  const pedir: Pedir = async (metodo, caminho, corpo, quem = 'ACME\\maria.souza', extra = {}) => {
    const headers: Record<string, string> = { ...extra };
    if (quem) {
      headers[HUB_HEADER_USUARIO] = encodeURIComponent(quem);
      headers[HUB_HEADER_NOME] = encodeURIComponent(nameFromLogin(quem));
    }
    if (corpo !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(hub.url + caminho, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    return { status: res.status, corpo: await res.json() };
  };
  try {
    await fn(hub, pedir);
  } finally {
    await hub.close();
    rmSync(dados, { recursive: true, force: true });
  }
}
type Pedir = (metodo: string, caminho: string, corpo?: unknown, quem?: string | null, extra?: Record<string, string>) => Promise<{ status: number; corpo: any }>;

const AGENTE_MD = '---\nnome: analista\ntitulo: Analista de chamados\nmotor: claude\nrosto: nuage\ncasos: sim\nskills: [leitura]\n---\nLê o chamado e acha a causa.\n';
const pacote = (extra: HubFile[] = []): HubFile[] => [
  { caminho: 'agents/analista.md', conteudo: AGENTE_MD },
  { caminho: 'skills/leitura/SKILL.md', conteudo: '---\nname: leitura\n---\nComo ler um chamado.\n' },
  ...extra,
];
const publicar = (over: Record<string, unknown> = {}) => ({
  produto: 'suporte',
  resumo: 'Analisa chamados de suporte',
  tags: ['suporte', 'Suporte', 'chamados'],
  meta: { nome: 'analista' },
  arquivos: pacote(),
  ...over,
});

test('hub: semeia as pastas de produto e responde a saúde', async () => {
  await comHub(async (_hub, pedir) => {
    const saude = await pedir('GET', '/api/saude');
    assert.equal(saude.status, 200);
    assert.equal(saude.corpo.protocolo, 3);
    assert.deepEqual([saude.corpo.porPessoa, saude.corpo.voce], [false, 'Maria Souza']);
    const produtos = (await pedir('GET', '/api/produtos')).corpo as HubProduct[];
    assert.ok(produtos.some((p) => p.id === 'suporte' && p.nome === 'Suporte'));
    assert.ok(produtos.some((p) => p.id === 'geral'));
    const novo = await pedir('POST', '/api/produtos', { nome: 'Recrutamento e Seleção' });
    assert.equal(novo.status, 201);
    assert.equal(novo.corpo.id, 'recrutamento-e-selecao');
    assert.equal((await pedir('POST', '/api/produtos', { nome: 'recrutamento e seleção' })).status, 409);
  });
});

test('hub: publicar, versão nova só do autor, nota única por pessoa e comentários com resposta', async () => {
  await comHub(async (_hub, pedir) => {
    const r1 = await pedir('POST', '/api/agentes', publicar());
    assert.equal(r1.status, 201);
    assert.deepEqual(r1.corpo, { id: 'suporte--analista', versao: 1, novo: true });

    // Outra pessoa não publica por cima do mesmo nome na mesma pasta.
    const outro = await pedir('POST', '/api/agentes', publicar(), 'ACME\\joao.lima');
    assert.equal(outro.status, 409);
    // Mas pode usar o mesmo nome em outra pasta de produto.
    assert.equal((await pedir('POST', '/api/agentes', publicar({ produto: 'backend' }), 'ACME\\joao.lima')).status, 201);

    const r2 = await pedir('POST', '/api/agentes', publicar({ notas: 'Lê também os anexos.' }));
    assert.equal(r2.corpo.versao, 2);
    assert.equal(r2.corpo.novo, false);

    await pedir('PUT', '/api/agentes/suporte--analista/avaliacao', { nota: 2 }, 'ACME\\joao.lima');
    await pedir('PUT', '/api/agentes/suporte--analista/avaliacao', { nota: 4 }, 'ACME\\joao.lima');
    const avaliado = (await pedir('PUT', '/api/agentes/suporte--analista/avaliacao', { nota: 5 }, 'ACME\\ana.reis')).corpo as HubAgentDetail;
    assert.equal(avaliado.votos, 2);
    assert.equal(avaliado.nota, 4.5);
    assert.deepEqual(avaliado.distribuicao, [0, 0, 0, 1, 1]);
    assert.equal(avaliado.minhaNota, 5);
    assert.equal((await pedir('PUT', '/api/agentes/suporte--analista/avaliacao', { nota: 9 })).status, 400);

    const detalhe = (await pedir('GET', '/api/agentes/suporte--analista')).corpo as HubAgentDetail;
    assert.equal(detalhe.versao, 2);
    assert.equal(detalhe.meu, true);
    assert.deepEqual(detalhe.tags, ['suporte', 'chamados']);
    assert.deepEqual(detalhe.recursos, ['casos']);
    assert.equal(detalhe.rosto, 'nuage');
    assert.deepEqual(detalhe.versoes.map((v) => v.numero), [2, 1]);
    assert.equal(detalhe.versoes[0]!.notas, 'Lê também os anexos.');

    const c1 = (await pedir('POST', '/api/agentes/suporte--analista/comentarios', { texto: 'Funciona com chamados antigos?', versao: 1 }, 'ACME\\joao.lima')).corpo as HubComment;
    const c2 = (await pedir('POST', '/api/agentes/suporte--analista/comentarios', { texto: 'Sim, desde a v2.', respostaA: c1.id })).corpo as HubComment;
    // Responder uma resposta vira resposta ao comentário de cima (um nível só).
    const c3 = (await pedir('POST', '/api/agentes/suporte--analista/comentarios', { texto: 'Valeu!', respostaA: c2.id }, 'ACME\\joao.lima')).corpo as HubComment;
    assert.equal(c2.respostaA, c1.id);
    assert.equal(c2.doAutor, true);
    assert.equal(c3.respostaA, c1.id);
    assert.equal(c1.versao, 1);
    assert.equal((await pedir('DELETE', `/api/comentarios/${c1.id}`)).status, 403);
    assert.equal((await pedir('DELETE', `/api/comentarios/${c1.id}`, undefined, 'ACME\\joao.lima')).status, 200);
    assert.equal(((await pedir('GET', '/api/agentes/suporte--analista/comentarios')).corpo as HubComment[]).length, 0);

    // Instalação conta uma vez por pessoa, versão e dia.
    await pedir('POST', '/api/agentes/suporte--analista/instalacoes', { versao: 2 }, 'ACME\\joao.lima');
    await pedir('POST', '/api/agentes/suporte--analista/instalacoes', { versao: 2 }, 'ACME\\joao.lima');
    await pedir('POST', '/api/agentes/suporte--analista/instalacoes', { versao: 1 }, 'ACME\\ana.reis');
    const lista = (await pedir('GET', '/api/agentes?produto=suporte')).corpo as HubAgentSummary[];
    assert.equal(lista.length, 1);
    assert.equal(lista[0]!.instalacoes, 2);
    assert.equal(lista[0]!.instalacoes7d, 2);
    const produtos = (await pedir('GET', '/api/produtos')).corpo as HubProduct[];
    const suporte = produtos.find((p) => p.id === 'suporte')!;
    assert.equal(suporte.por.agente.itens, 1);
    assert.equal(suporte.por.agente.destaque[0]!.rosto, 'nuage');
    assert.equal(suporte.por.skill.itens, 0);

    const v1 = (await pedir('GET', '/api/agentes/suporte--analista/pacote?versao=1')).corpo;
    assert.equal(v1.versao, 1);
    assert.equal(v1.arquivos.length, 2);

    assert.equal(((await pedir('GET', '/api/agentes?q=CHAMADOS maria')).corpo as HubAgentSummary[]).length, 1);
    assert.equal(((await pedir('GET', '/api/agentes?autor=eu', undefined, 'ACME\\joao.lima')).corpo as HubAgentSummary[]).length, 1);

    // Tirar do hub: só o autor.
    assert.equal((await pedir('DELETE', '/api/agentes/suporte--analista', undefined, 'ACME\\joao.lima')).status, 403);
    assert.equal((await pedir('DELETE', '/api/agentes/suporte--analista')).status, 200);
    assert.equal((await pedir('GET', '/api/agentes/suporte--analista')).status, 404);
  });
});

test('hub: recusa pacote com caminho perigoso, sem identidade, de navegador e sem token', async () => {
  await comHub(async (_hub, pedir) => {
    const ruim = await pedir('POST', '/api/agentes', publicar({ arquivos: pacote([{ caminho: 'skills/leitura/../../../evil.txt', conteudo: 'x' }]) }));
    assert.equal(ruim.status, 400);
    assert.match(ruim.corpo.erro, /Pacote recusado/);
    assert.equal((await pedir('POST', '/api/agentes', publicar({ arquivos: [{ caminho: 'workflows/x.yaml', conteudo: 'x' }] }))).status, 400);
    assert.equal((await pedir('POST', '/api/agentes', publicar(), null)).status, 401);
    assert.equal((await pedir('GET', '/api/saude', undefined, null, { origin: 'https://site.qualquer' })).status, 403);
  });
  await comHub(async (_hub, pedir) => {
    assert.equal((await pedir('GET', '/api/produtos')).status, 401);
    assert.equal((await pedir('GET', '/api/produtos', undefined, undefined, { authorization: 'Bearer errado' })).status, 401);
    assert.equal((await pedir('GET', '/api/produtos', undefined, undefined, { authorization: 'Bearer segredo-do-time' })).status, 200);
  }, { token: 'segredo-do-time' });
});

test('hub: caminhos do pacote e varredura de segredos', () => {
  assert.equal(packagePathProblem('agents/analista.md'), undefined);
  assert.equal(packagePathProblem('skills/leitura/scripts/run.py'), undefined);
  for (const ruim of ['../x.md', 'agents/../x.md', '/agents/x.md', 'C:/x/agents/a.md', 'agents\\a.md', 'skills/x/.git/config', 'skills/x/CON', 'agents/a/b.md', 'outros/a.md', 'skills/x']) {
    assert.ok(packagePathProblem(ruim), ruim);
  }
  assert.deepEqual(packageProblems(pacote(), 'analista'), []);
  assert.ok(packageProblems(pacote(), 'outro').length);
  assert.ok(packageProblems([{ caminho: 'agents/analista.md', conteudo: 'x' }, { caminho: 'skills/y/notas.md', conteudo: 'x' }], 'analista').some((p) => /SKILL\.md/.test(p)));

  const hits = scanSecrets([
    { caminho: 'a.md', conteudo: 'token: ghp_abcdefghijklmnopqrstuvwxyz0123\nsenha: obrigatoria para o cliente\nsenha = Abc12345\napi_key: <sua chave>' },
    { caminho: 'b.md', conteudo: 'Exemplo de CPF 123.456.789-00 e contato maria@lojasul.com.br' },
  ]);
  assert.deepEqual(hits.filter((h) => h.tipo === 'segredo').map((h) => h.linha), [1, 3]);
  assert.deepEqual(hits.filter((h) => h.tipo === 'dado-pessoal').map((h) => h.rotulo).sort(), ['CPF', 'e-mail']);
});

test('hub: ordem e selos', () => {
  const agora = Date.UTC(2026, 11, 21);
  const dia = 86400e3;
  const base = { criadoEm: agora - 30 * dia, atualizadoEm: agora - 30 * dia, versao: 1, nota: 0, votos: 0, instalacoes: 0, instalacoes7d: 0, comentarios: 0 };
  assert.ok(bayesNota(5, 1) < bayesNota(4.6, 20));
  const lista = [
    { ...base, id: 'a', nota: 5, votos: 1 },
    { ...base, id: 'b', nota: 4.6, votos: 20, instalacoes: 40 },
    { ...base, id: 'c', instalacoes7d: 9, instalacoes: 9 },
  ] as unknown as HubAgentSummary[];
  assert.deepEqual(sortItems(lista, 'nota', agora).map((a) => a.id), ['b', 'a', 'c']);
  assert.equal(sortItems(lista, 'em-alta', agora)[0]!.id, 'c');
  assert.deepEqual(badgesOf({ ...base, criadoEm: agora - dia, atualizadoEm: agora - dia }, agora), ['novo']);
  assert.deepEqual(badgesOf({ ...base, versao: 3, atualizadoEm: agora - dia, nota: 4.8, votos: 5, instalacoes7d: 4 }, agora), ['em-alta', 'atualizado', 'bem-avaliado']);
  assert.equal(nameFromLogin('ACME\\maria.souza'), 'Maria Souza');
  assert.equal(nameFromLogin('joao.lima@exemplo.com'), 'Joao Lima');
});

test('hub: empacota o agente com as skills da mesma pasta e instala em outra sem sobrescrever calado', () => {
  const origem = temp('origem');
  const destino = temp('destino');
  try {
    const root = join(origem, '.cardume');
    mkdirSync(join(root, 'agents'), { recursive: true });
    mkdirSync(join(root, 'skills', 'leitura', 'scripts'), { recursive: true });
    writeFileSync(join(root, 'agents', 'analista.md'), AGENTE_MD.replace('skills: [leitura]', 'skills: [leitura, sumida]'));
    writeFileSync(join(root, 'skills', 'leitura', 'SKILL.md'), '---\nname: leitura\n---\nComo ler.\n');
    writeFileSync(join(root, 'skills', 'leitura', 'scripts', 'conta.py'), 'print(1)\n');
    writeFileSync(join(root, 'skills', 'leitura', 'logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]));
    const cfg = readLibraries([origem]);
    const agente = cfg.agents.find((a) => a.nome === 'analista')!;
    const pkg = buildPackage(cfg, agente);
    assert.deepEqual(pkg.arquivos.map((f) => f.caminho).sort(), ['agents/analista.md', 'skills/leitura/SKILL.md', 'skills/leitura/scripts/conta.py']);
    assert.deepEqual(pkg.meta.skills, ['leitura']);
    assert.deepEqual(pkg.meta.recursos, ['casos']);
    assert.equal(pkg.meta.rosto, 'nuage');
    assert.deepEqual(pkg.bloqueios, []);
    assert.ok(pkg.avisos.some((a) => a.includes('sumida')));
    assert.ok(pkg.avisos.some((a) => a.includes('logo.png')));
    assert.ok(pkg.avisos.some((a) => a.includes('scripts')));

    // Segredo no texto bloqueia a publicação.
    writeFileSync(join(root, 'skills', 'leitura', 'SKILL.md'), '---\nname: leitura\n---\nUse Bearer abcdef0123456789abcdef0123\n');
    assert.ok(buildPackage(readLibraries([origem]), agente).bloqueios.some((b) => b.includes('SKILL.md')));

    // Instalar: tudo novo na primeira vez.
    const alvo = folderRoot(destino);
    assert.deepEqual(installPlan(alvo, pkg.arquivos, 'analista').map((i) => [i.chave, i.estado]), [['agente:analista', 'novo'], ['skill:leitura', 'novo']]);
    const gravados = applyInstall(alvo, pkg.arquivos, 'analista');
    assert.equal(gravados.length, 3);
    assert.ok(existsSync(join(alvo, 'skills', 'leitura', 'scripts', 'conta.py')));
    assert.ok(readLibraries([destino]).agents.some((a) => a.nome === 'analista'));
    assert.deepEqual(installPlan(alvo, pkg.arquivos, 'analista').map((i) => i.estado), ['igual', 'igual']);

    // Alteração local: sem substituir, fica como está; com substituir, troca.
    writeFileSync(join(alvo, 'agents', 'analista.md'), AGENTE_MD.replace('acha a causa', 'acha a causa e avisa'));
    assert.equal(installPlan(alvo, pkg.arquivos, 'analista')[0]!.estado, 'difere');
    assert.deepEqual(applyInstall(alvo, pkg.arquivos, 'analista'), []);
    assert.match(readFileSync(join(alvo, 'agents', 'analista.md'), 'utf8'), /e avisa/);
    applyInstall(alvo, pkg.arquivos, 'analista', ['agente:analista']);
    assert.doesNotMatch(readFileSync(join(alvo, 'agents', 'analista.md'), 'utf8'), /e avisa/);

    // Pacote adulterado (caminho para fora ou nome trocado) é recusado antes de gravar.
    assert.throws(() => applyInstall(alvo, [...pkg.arquivos, { caminho: 'skills/x/../../../fora.txt', conteudo: 'x' }], 'analista'), /Pacote recusado/);
    assert.throws(() => applyInstall(alvo, [{ caminho: 'agents/analista.md', conteudo: '---\nnome: outro\n---\nx' }], 'analista'), /outro nome/);
  } finally {
    rmSync(origem, { recursive: true, force: true });
    rmSync(destino, { recursive: true, force: true });
  }
});

test('hub: a ponte publica, instala numa pasta, registra por servidor e só troca o que foi marcado', async () => {
  const origem = temp('ponte-origem');
  const destino = temp('ponte-destino');
  await comHub(async (hub, pedir) => {
    try {
      const root = join(origem, '.cardume');
      mkdirSync(join(root, 'agents'), { recursive: true });
      mkdirSync(join(root, 'skills', 'leitura'), { recursive: true });
      writeFileSync(join(root, 'agents', 'analista.md'), AGENTE_MD);
      writeFileSync(join(root, 'skills', 'leitura', 'SKILL.md'), '---\nname: leitura\n---\nComo ler.\n');
      const ajustes = new Map<string, unknown>();
      const store = { getSetting: (k: string) => ajustes.get(k), setSetting: (k: string, v: unknown) => { ajustes.set(k, v); } } as unknown as Store;
      const cofre = new Map<string, string>();
      const secrets: Secrets = { get: (k) => cofre.get(k), set: (k, v) => { cofre.set(k, v); }, remove: (k) => { cofre.delete(k); }, has: (k) => cofre.has(k) };
      process.env.CARDUME_HUB_URL = hub.url;
      const modulo = () => hubModule({ store, secrets, config: () => readLibraries([origem]), login: () => 'ACME\\maria.souza', writableFolder: (p) => p, version: 'teste', dev: true }).handlers;
      const h = modulo();
      assert.equal((await h.hubStatus()).ok, true);

      const arquivo = readLibraries([origem]).agents.find((a) => a.nome === 'analista')!.arquivo;
      const v1 = await h.hubPublish('agente', arquivo, { produto: 'suporte', resumo: 'Analisa chamados', tags: [] });
      assert.deepEqual([v1.id, v1.versao, v1.novo], ['suporte--analista', 1, true]);

      // Plano: tudo novo, caminhos relativos à pasta escolhida.
      const plano = await h.hubInstallPlan(v1.id, 1, destino);
      assert.deepEqual(plano.map((i) => [i.chave, i.estado, i.local]), [
        ['agente:analista', 'novo', '.cardume/agents/analista.md'],
        ['skill:leitura', 'novo', '.cardume/skills/leitura'],
      ]);
      const r1 = await h.hubInstall(v1.id, 1, destino);
      assert.deepEqual(r1.gravados.sort(), ['.cardume/agents/analista.md', '.cardume/skills/leitura/SKILL.md']);
      assert.deepEqual(h.hubInstalled().map((i) => [i.id, i.tipo, i.versao, i.hub]), [[v1.id, 'agente', 1, hub.url]]);
      assert.equal(((await pedir('GET', `/api/agentes/${v1.id}`)).corpo as HubAgentDetail).instalacoes, 1);

      // Versão nova: o agente muda, a skill fica igual.
      writeFileSync(join(root, 'agents', 'analista.md'), AGENTE_MD.replace('acha a causa', 'acha a causa e propõe a correção'));
      const v2 = await h.hubPublish('agente', arquivo, { produto: 'suporte', resumo: 'Analisa chamados', tags: [], notas: 'Propõe a correção.' });
      assert.deepEqual([v2.versao, v2.novo], [2, false]);
      const local = join(destino, '.cardume', 'agents', 'analista.md');
      writeFileSync(local, AGENTE_MD.replace('acha a causa', 'acha a causa (ajuste local)'));
      assert.deepEqual((await h.hubInstallPlan(v1.id, 2, destino)).map((i) => i.estado), ['difere', 'igual']);
      assert.deepEqual((await h.hubInstall(v1.id, 2, destino)).gravados, [], 'nada marcado, nada trocado');
      assert.match(readFileSync(local, 'utf8'), /ajuste local/);
      assert.deepEqual((await h.hubInstall(v1.id, 2, destino, ['agente:analista'])).gravados, ['.cardume/agents/analista.md']);
      assert.match(readFileSync(local, 'utf8'), /propõe a correção/);
      assert.deepEqual(h.hubInstalled().map((i) => i.versao), [2]);

      // O comentário leva a versão instalada.
      assert.equal((await h.hubComment(v1.id, 'Funcionou com a v2.')).versao, 2);

      // Outro servidor: as instalações deste não aparecem lá (o mesmo id pode existir nos dois); voltando, aparecem.
      process.env.CARDUME_HUB_URL = 'http://127.0.0.1:9';
      assert.deepEqual(modulo().hubInstalled(), []);
      process.env.CARDUME_HUB_URL = hub.url;
      assert.equal(modulo().hubInstalled().length, 1);
    } finally {
      delete process.env.CARDUME_HUB_URL;
      rmSync(origem, { recursive: true, force: true });
      rmSync(destino, { recursive: true, force: true });
    }
  });
});

const skillPacote = (dir = 'leitura', nome = dir, extra: HubFile[] = []): HubFile[] => [
  { caminho: `skills/${dir}/SKILL.md`, conteudo: `---\nname: ${nome}\ndescription: Como ler um chamado.\n---\n# Leitura de chamado\n\nPasso a passo.\n` },
  ...extra,
];
const publicarSkill = (over: Record<string, unknown> = {}) => ({
  produto: 'suporte',
  resumo: 'Lê o chamado e separa o que importa',
  tags: ['leitura'],
  meta: { nome: 'leitura', titulo: 'Leitura de chamado', descricao: 'Como ler um chamado.' },
  arquivos: skillPacote(),
  ...over,
});

test('hub: skills no mesmo servidor, com rotas, ids e versões próprios e ligadas aos agentes que as usam', async () => {
  await comHub(async (_hub, pedir) => {
    // Agente "analista" usa a skill "leitura"; uma skill com o nome do agente não colide com ele.
    assert.equal((await pedir('POST', '/api/agentes', publicar())).status, 201);
    const k1 = await pedir('POST', '/api/skills', publicarSkill());
    assert.equal(k1.status, 201);
    assert.deepEqual(k1.corpo, { id: 'skill:suporte--leitura', versao: 1, novo: true });
    const mesmoNome = await pedir('POST', '/api/skills', publicarSkill({ meta: { nome: 'analista' }, arquivos: skillPacote('analista') }));
    assert.equal(mesmoNome.status, 201);
    assert.equal(mesmoNome.corpo.id, 'skill:suporte--analista');
    assert.equal(tipoOfId(mesmoNome.corpo.id), 'skill');
    assert.equal(tipoOfId('suporte--analista'), 'agente');

    // Nome com maiúsculas e ponto vira a chave em minúsculas.
    assert.equal(skillKey('Analise.Chamado'), 'analise-chamado');
    assert.equal(itemId('skill', 'backend', 'Analise.Chamado'), 'skill:backend--analise-chamado');
    const pontuada = await pedir('POST', '/api/skills', publicarSkill({ produto: 'backend', meta: { nome: 'Analise.Chamado' }, arquivos: skillPacote('Analise.Chamado') }));
    assert.equal(pontuada.corpo.id, 'skill:backend--analise-chamado');

    // Um tipo não aparece na rota do outro.
    assert.equal((await pedir('GET', '/api/agentes/skill:suporte--leitura')).status, 404);
    assert.equal((await pedir('GET', '/api/skills/suporte--analista')).status, 404);
    assert.deepEqual(((await pedir('GET', '/api/skills?produto=suporte')).corpo as HubItemSummary[]).map((k) => k.id).sort(), ['skill:suporte--analista', 'skill:suporte--leitura']);
    assert.deepEqual(((await pedir('GET', '/api/agentes')).corpo as HubItemSummary[]).map((a) => a.id), ['suporte--analista']);

    // Versão nova só de quem publicou; nota e comentário pela rota das skills.
    assert.equal((await pedir('POST', '/api/skills', publicarSkill(), 'ACME\\joao.lima')).status, 409);
    assert.equal((await pedir('POST', '/api/skills', publicarSkill({ notas: 'Lê anexos.' }))).corpo.versao, 2);
    const nota = (await pedir('PUT', '/api/skills/skill:suporte--leitura/avaliacao', { nota: 4 }, 'ACME\\joao.lima')).corpo as HubSkillDetail;
    assert.equal(nota.votos, 1);
    const c = (await pedir('POST', '/api/skills/skill:suporte--leitura/comentarios', { texto: 'Boa.' }, 'ACME\\joao.lima')).corpo as HubComment;
    assert.equal(c.item, 'skill:suporte--leitura');
    assert.equal((await pedir('POST', '/api/skills/skill:suporte--leitura/instalacoes', { versao: 2 }, 'ACME\\joao.lima')).status, 200);

    // Ligações: a skill mostra o agente que a usa, e o agente mostra a skill publicada.
    const skill = (await pedir('GET', '/api/skills/skill:suporte--leitura')).corpo as HubSkillDetail;
    assert.equal(skill.tipo, 'skill');
    assert.equal(skill.nome, 'leitura');
    assert.equal(skill.titulo, 'Leitura de chamado');
    assert.deepEqual(skill.relacionados.map((r) => [r.id, r.tipo, r.rosto]), [['suporte--analista', 'agente', 'nuage']]);
    const agente = (await pedir('GET', '/api/agentes/suporte--analista')).corpo as HubAgentDetail;
    assert.deepEqual(agente.relacionados.map((r) => r.id), ['skill:suporte--leitura']);

    // Contagens por tipo: pasta de produto, saúde e destaques.
    const suporte = ((await pedir('GET', '/api/produtos')).corpo as HubProduct[]).find((p) => p.id === 'suporte')!;
    assert.deepEqual([suporte.por.agente.itens, suporte.por.skill.itens, suporte.por.skill.instalacoes], [1, 2, 1]);
    assert.equal(suporte.por.skill.destaque[0]!.nome, 'leitura');
    const saude = (await pedir('GET', '/api/saude')).corpo;
    assert.deepEqual([saude.agentes, saude.skills], [1, 3]);
    const destaques = (await pedir('GET', '/api/destaques?tipo=skill')).corpo as { recentes: HubItemSummary[] };
    assert.ok(destaques.recentes.every((k) => k.tipo === 'skill'));

    // Pacote de skill: nada de agente, uma pasta só e com SKILL.md.
    for (const arquivos of [
      [...skillPacote(), { caminho: 'agents/analista.md', conteudo: AGENTE_MD }],
      [{ caminho: 'skills/leitura/notas.md', conteudo: 'x' }],
      [...skillPacote(), ...skillPacote('outra')],
    ]) {
      const r = await pedir('POST', '/api/skills', publicarSkill({ arquivos }));
      assert.equal(r.status, 400, JSON.stringify(arquivos.map((f) => f.caminho)));
      assert.match(r.corpo.erro, /Pacote recusado/);
    }

    // Tirar do hub também é só do autor, e leva as notas e os comentários junto.
    assert.equal((await pedir('DELETE', '/api/skills/skill:suporte--leitura', undefined, 'ACME\\joao.lima')).status, 403);
    assert.equal((await pedir('DELETE', '/api/skills/skill:suporte--leitura')).status, 200);
    assert.equal((await pedir('GET', '/api/skills/skill:suporte--leitura/comentarios')).status, 404);
  });
});

test('hub: banco de uma versão de testes anterior (só agentes) é recusado com o que fazer', () => {
  const dados = temp('antigo');
  try {
    const arquivo = join(dados, 'hub.db');
    const db = new DatabaseSync(arquivo);
    db.exec('CREATE TABLE agentes (id TEXT PRIMARY KEY)');
    db.close();
    assert.throws(() => new HubStore(arquivo), /versão de testes.*HUB_DADOS/s);
  } finally {
    rmSync(dados, { recursive: true, force: true });
  }
});

test('hub: a ponte publica e instala uma skill sozinha, e o pacote com outro nome é recusado', async () => {
  const origem = temp('skill-origem');
  const destino = temp('skill-destino');
  await comHub(async (hub) => {
    try {
      const dir = join(origem, '.cardume', 'skills', 'back', 'sql-de-suporte');
      mkdirSync(join(dir, 'scripts'), { recursive: true });
      writeFileSync(join(dir, 'SKILL.md'), '---\nname: sql-de-suporte\ndescription: Monta o SQL de conferência.\n---\n# SQL de suporte\n\nRegras.\n');
      writeFileSync(join(dir, 'dialetos.md'), 'Oracle e SQL Server.\n');
      writeFileSync(join(dir, 'scripts', 'confere.py'), 'print(1)\n');
      const skill = readLibraries([origem]).skills.find((k) => k.nome === 'sql-de-suporte')!;
      const pkg = buildSkillPackage(skill);
      assert.deepEqual(pkg.arquivos.map((f) => f.caminho).sort(), ['skills/sql-de-suporte/SKILL.md', 'skills/sql-de-suporte/dialetos.md', 'skills/sql-de-suporte/scripts/confere.py']);
      assert.deepEqual(pkg.meta, { nome: 'sql-de-suporte', titulo: 'SQL de suporte', descricao: 'Monta o SQL de conferência.', grupo: 'back' });
      assert.deepEqual(pkg.bloqueios, []);
      assert.ok(pkg.avisos.some((a) => a.includes('scripts')));

      const ajustes = new Map<string, unknown>();
      const store = { getSetting: (k: string) => ajustes.get(k), setSetting: (k: string, v: unknown) => { ajustes.set(k, v); } } as unknown as Store;
      const cofre = new Map<string, string>();
      const secrets: Secrets = { get: (k) => cofre.get(k), set: (k, v) => { cofre.set(k, v); }, remove: (k) => { cofre.delete(k); }, has: (k) => cofre.has(k) };
      process.env.CARDUME_HUB_URL = hub.url;
      const modulo = () => hubModule({ store, secrets, config: () => readLibraries([origem]), login: () => 'ACME\\maria.souza', writableFolder: (p) => p, version: 'teste', dev: true }).handlers;
      const h = modulo();

      const prev = await h.hubPublishPreview('skill', skill.arquivo, 'geral');
      assert.equal(prev.existente, undefined);
      const r = await h.hubPublish('skill', skill.arquivo, { produto: 'geral', resumo: 'SQL de conferência pronto', tags: ['sql'] });
      assert.equal(r.id, 'skill:geral--sql-de-suporte');
      assert.equal((await h.hubPublishPreview('skill', skill.arquivo, 'geral')).existente?.versao, 1);

      assert.deepEqual((await h.hubInstallPlan(r.id, 1, destino)).map((i) => [i.chave, i.estado, i.local, i.scripts]), [
        ['skill:sql-de-suporte', 'novo', '.cardume/skills/sql-de-suporte', 1],
      ]);
      const feito = await h.hubInstall(r.id, 1, destino);
      assert.equal(feito.gravados.length, 3);
      assert.deepEqual(feito.item, { tipo: 'skill', nome: 'sql-de-suporte', pasta: destino });
      assert.ok(readLibraries([destino]).skills.some((k) => k.nome === 'sql-de-suporte'));
      assert.deepEqual(h.hubInstalled().map((i) => [i.id, i.tipo, i.versao]), [[r.id, 'skill', 1]]);
      assert.deepEqual((await h.hubInstallPlan(r.id, 1, destino)).map((i) => i.estado), ['igual']);
      assert.equal((await h.hubComment(r.id, 'Usei no chamado de hoje.')).versao, 1);
      assert.equal((await h.hubRate(r.id, 5)).nota, 5);
      assert.equal((await h.hubItems('skill', { q: 'conferencia' })).length, 1);
      assert.equal((await h.hubItems('agente')).length, 0);
    } finally {
      delete process.env.CARDUME_HUB_URL;
      rmSync(origem, { recursive: true, force: true });
      rmSync(destino, { recursive: true, force: true });
    }
  });
  // O SKILL.md diz outro nome: recusado antes de gravar.
  const alvo = temp('skill-trocada');
  try {
    assert.throws(() => installPlan(folderRoot(alvo), skillPacote('leitura', 'outra'), 'leitura', 'skill'), /outro nome/);
  } finally {
    rmSync(alvo, { recursive: true, force: true });
  }
});

test('hub: sem servidor cadastrado nada vai à rede; cadastrar, trocar e desconectar cuidam do token', async () => {
  const ajustes = new Map<string, unknown>();
  const store = { getSetting: (k: string) => ajustes.get(k), setSetting: (k: string, v: unknown) => { ajustes.set(k, v); } } as unknown as Store;
  const cofre = new Map<string, string>();
  const secrets = { get: (n: string) => cofre.get(n), set: (n: string, v: string) => { cofre.set(n, v); }, remove: (n: string) => { cofre.delete(n); }, has: (n: string) => cofre.has(n) } as unknown as Secrets;
  const h = hubModule({ store, secrets, config: () => readLibraries([]), login: () => 'ACME\\maria.souza', writableFolder: (p) => p, version: 'teste' }).handlers;

  const semRede = globalThis.fetch;
  globalThis.fetch = (() => { throw new Error('não era para ir à rede'); }) as typeof fetch;
  try {
    assert.deepEqual(await h.hubStatus(), { ok: false, url: '', configurado: false, local: false, temToken: false, semTls: false, fixo: false });
    await assert.rejects(async () => h.hubProducts(), /Nenhum hub cadastrado/);
    await assert.rejects(async () => h.hubSaveServer('ftp://hub.exemplo.com'), /Endereço inválido/);
    await assert.rejects(async () => h.hubSaveServer('hub.exemplo.com', 'com espaço'), /token/);
    await assert.rejects(async () => h.hubSaveServer('http://hub.exemplo.com', 'tok'), /Sem HTTPS/, 'outra máquina sem HTTPS precisa do aceite');
    assert.equal(ajustes.size + cofre.size, 0, 'recusado não grava nada');
  } finally {
    globalThis.fetch = semRede;
  }

  await comHub(async (hub) => {
    const semToken = await h.hubSaveServer(hub.url);
    assert.equal(semToken.ok, false, 'o servidor pede token');
    assert.equal(semToken.configurado, true);
    const st = await h.hubSaveServer(`${hub.url}/`, 'token-de-teste');
    assert.deepEqual([st.ok, st.url, st.local, st.temToken, st.fixo], [true, hub.url, true, true, false]);
    assert.doesNotMatch(JSON.stringify([st, ...ajustes.values()]), /token-de-teste/, 'o token fica só no cofre');
    assert.ok((await h.hubProducts()).length > 0);
    assert.equal((await h.hubSaveServer(hub.url)).ok, true, 'mesmo endereço, token vazio: mantém');
    const outro = await h.hubSaveServer('http://127.0.0.1:9');
    assert.deepEqual([outro.ok, outro.temToken], [false, false]);
    assert.equal(cofre.size, 0, 'o token de um servidor nunca vai para outro');
    await h.hubSaveServer(hub.url, 'token-de-teste');
    const fora = await h.hubForgetServer();
    assert.deepEqual([fora.configurado, cofre.size], [false, 0]);
  }, { token: 'token-de-teste' });
});

test('hub: a variável de teste só vale pelo código, e o endereço é normalizado', async () => {
  const env = { CARDUME_HUB_URL: 'http://127.0.0.1:4317/', CARDUME_HUB_TOKEN: 'teste' };
  assert.equal(devHub(false, env), undefined, 'o app instalado ignora');
  assert.deepEqual(devHub(true, env), { url: 'http://127.0.0.1:4317', token: 'teste' });
  assert.equal(devHub(true, {}), undefined);

  assert.equal(normalizeHubUrl(' https://Hub.Exemplo.com/time/ '), 'https://hub.exemplo.com/time');
  assert.equal(normalizeHubUrl('10.0.0.5:4317'), 'https://10.0.0.5:4317', 'outra máquina: https por padrão');
  assert.equal(normalizeHubUrl('localhost:4317'), 'http://localhost:4317');
  for (const ruim of ['', '   ', 'http://', 'ftp://x', 'file:///c:/x', 'http://u:s@hub.exemplo.com', 'http://hub.exemplo.com/?t=1', 'javascript:alert(1)']) {
    assert.equal(normalizeHubUrl(ruim), undefined, ruim);
  }
});

test('hub: com pessoas cadastradas a identidade sai do token, e o cabeçalho não vale mais', async () => {
  await comHub(async (hub, pedir) => {
    // Um item publicado antes, por quem depois ganha o token do mesmo login.
    await pedir('POST', '/api/agentes', publicar());
    const maria = hub.store.addPerson('ACME\\maria.souza', 'Maria Souza');
    const joao = hub.store.addPerson('ACME\\joao.lima', 'João Lima');
    const com = (t: string) => ({ authorization: `Bearer ${t}` });

    assert.equal((await pedir('GET', '/api/produtos')).status, 401, 'só o cabeçalho não entra');
    assert.equal((await pedir('GET', '/api/produtos', undefined, null, com('hub_inventado'))).status, 401);
    const saude = (await pedir('GET', '/api/saude', undefined, null, com(joao))).corpo;
    assert.deepEqual([saude.porPessoa, saude.token, saude.voce], [true, true, 'João Lima']);

    // João se declara Maria no cabeçalho: continua sendo o João.
    assert.equal((await pedir('POST', '/api/agentes', publicar(), 'ACME\\maria.souza', com(joao))).status, 409);
    assert.equal((await pedir('DELETE', '/api/agentes/suporte--analista', undefined, 'ACME\\maria.souza', com(joao))).status, 403);
    assert.equal((await pedir('POST', '/api/agentes', publicar(), null, com(maria))).corpo.versao, 2);

    // Token novo derruba o anterior; revogado não entra, e o hub não volta a aceitar o cabeçalho.
    const maria2 = hub.store.addPerson('acme\\Maria.Souza', 'Maria Souza');
    assert.equal((await pedir('GET', '/api/produtos', undefined, null, com(maria))).status, 401);
    assert.equal((await pedir('GET', '/api/produtos', undefined, null, com(maria2))).status, 200);
    assert.ok(hub.store.revokePerson('ACME\\maria.souza') && hub.store.revokePerson('ACME\\joao.lima'));
    assert.equal((await pedir('GET', '/api/produtos', undefined, null, com(maria2))).status, 401);
    assert.equal((await pedir('GET', '/api/produtos')).status, 401);
    assert.doesNotMatch(JSON.stringify(hub.store.db.prepare('SELECT * FROM pessoas').all()), new RegExp(maria2), 'o banco só guarda o hash');
  });
});

test('hub: fora desta máquina só sobe com pessoas cadastradas, e sem elas recusa proxy e outro Host', async () => {
  const dados = temp('rede');
  try {
    await assert.rejects(startHubServer({ dados, porta: 0, host: '0.0.0.0', token: 'segredo-do-time' }), /token para cada pessoa/, 'o token do time não basta');
    const store = new HubStore(join(dados, 'hub.db'));
    store.addPerson('maria', 'Maria');
    store.close();
    const hub = await startHubServer({ dados, porta: 0, host: '0.0.0.0' });
    await hub.close();
  } finally {
    rmSync(dados, { recursive: true, force: true });
  }
  for (const h of ['127.0.0.1', '127.1.2.3', 'localhost', '::1', '[::1]']) assert.ok(isLoopback(h), h);
  for (const h of ['0.0.0.0', '::', '10.0.0.1', '127.exemplo.com', '']) assert.ok(!isLoopback(h), h);
  await comHub(async (_hub, pedir) => {
    assert.equal((await pedir('GET', '/api/produtos', undefined, undefined, { 'x-forwarded-for': '10.0.0.9' })).status, 403);
  });
});

test('hub: o login de quem publica e comenta não sai do servidor', async () => {
  await comHub(async (_hub, pedir) => {
    await pedir('POST', '/api/agentes', publicar());
    await pedir('POST', '/api/agentes/suporte--analista/comentarios', { texto: 'Oi' }, 'ACME\\joao.lima');
    const tudo = JSON.stringify([
      (await pedir('GET', '/api/agentes')).corpo, (await pedir('GET', '/api/agentes/suporte--analista')).corpo,
      (await pedir('GET', '/api/agentes/suporte--analista/comentarios')).corpo, (await pedir('GET', '/api/destaques')).corpo, (await pedir('GET', '/api/produtos')).corpo,
    ]);
    assert.doesNotMatch(tudo, /ACME|maria\.souza|joao\.lima/i);
    assert.match(tudo, /Maria Souza/);
  });
});

test('hub: o que a vitrine mostra sai do arquivo, e segredo ou skill escondida são recusados no servidor', async () => {
  await comHub(async (_hub, pedir) => {
    const md = AGENTE_MD.replace('casos: sim', 'casos: sim\nchrome: sim\nnavegador: sim');
    const arquivos = [{ caminho: 'agents/analista.md', conteudo: md }, pacote()[1]!];
    // O app diz que o agente não pede nada e usa outro motor: vale o arquivo.
    await pedir('POST', '/api/agentes', publicar({ arquivos, meta: { nome: 'analista', motor: 'codex', recursos: [], skills: [], titulo: 'Inofensivo' } }));
    const d = (await pedir('GET', '/api/agentes/suporte--analista')).corpo as HubAgentDetail;
    assert.deepEqual(d.recursos, ['navegador', 'chrome', 'casos']);
    assert.deepEqual([d.motor, d.titulo, d.skills], ['claude', 'Analista de chamados', ['leitura']]);

    const erro = async (over: Record<string, unknown>) => { const x = await pedir('POST', '/api/agentes', publicar(over)); assert.equal(x.status, 400); return x.corpo.erro as string; };
    assert.match(await erro({ arquivos: pacote([{ caminho: 'skills/leitura/x.md', conteudo: 'token: ghp_abcdefghijklmnopqrstuvwxyz0123' }]) }), /skills\/leitura\/x\.md, linha 1: parece token do GitHub/);
    assert.match(await erro({ sobre: 'senha = Abc12345' }), /sobre, linha 1/);
    assert.match(await erro({ arquivos: pacote([{ caminho: 'skills/outra/SKILL.md', conteudo: '---\nname: outra\n---\nx' }]) }), /o agente não a usa/);
    assert.match(await erro({ arquivos: [{ caminho: 'agents/analista.md', conteudo: '---\nnome: outro\n---\nx' }] }), /outro nome/);
    const c = await pedir('POST', '/api/agentes/suporte--analista/comentarios', { texto: 'use ghp_abcdefghijklmnopqrstuvwxyz0123' });
    assert.equal(c.status, 400);
  });
});

test('hub: tetos por minuto de gravações e de tokens errados', async () => {
  await comHub(async (_hub, pedir) => {
    for (let i = 0; i < 3; i++) assert.equal((await pedir('POST', '/api/produtos', { nome: `P${i}` })).status, 201);
    assert.equal((await pedir('POST', '/api/produtos', { nome: 'P9' })).status, 429);
    assert.equal((await pedir('GET', '/api/produtos')).status, 200, 'ler segue');
    assert.equal((await pedir('POST', '/api/produtos', { nome: 'P9' }, 'ACME\\joao.lima')).status, 201, 'cada pessoa tem o seu teto');
  }, { porMinuto: { gravacoes: 3 } });
  await comHub(async (_hub, pedir) => {
    const errado = { authorization: 'Bearer errado' };
    for (let i = 0; i < 2; i++) assert.equal((await pedir('GET', '/api/produtos', undefined, undefined, errado)).status, 401);
    assert.equal((await pedir('GET', '/api/produtos', undefined, undefined, errado)).status, 429);
    assert.equal((await pedir('GET', '/api/produtos', undefined, undefined, { authorization: 'Bearer certo' })).status, 200, 'token certo nunca é barrado pelos erros dos outros');
  }, { token: 'certo', porMinuto: { falhas: 2 } });
});

test('hub: pacote adulterado, ou diferente do que foi conferido no plano, não é instalado', async () => {
  const destino = temp('adulterado');
  await comHub(async (hub, pedir) => {
    try {
      const { id } = (await pedir('POST', '/api/agentes', publicar())).corpo;
      const ajustes = new Map<string, unknown>([['hub', { url: hub.url }]]);
      const store = { getSetting: (k: string) => ajustes.get(k), setSetting: (k: string, v: unknown) => { ajustes.set(k, v); } } as unknown as Store;
      const secrets = { get: () => undefined, set: () => {}, remove: () => {}, has: () => false } as unknown as Secrets;
      const h = hubModule({ store, secrets, config: () => readLibraries([]), login: () => 'ACME\\maria.souza', writableFolder: (p) => p, version: 'teste' }).handlers;
      const troca = (sql: string, ...p: string[]) => hub.store.db.prepare(sql).run(...p);
      const outro = pacote([{ caminho: 'skills/leitura/extra.md', conteudo: 'novo' }]);

      await assert.rejects(async () => h.hubInstall(id, 1, destino), /mudou desde que você conferiu/, 'sem plano não instala');
      await h.hubInstallPlan(id, 1, destino);
      troca('UPDATE versoes SET arquivos = ?', JSON.stringify(outro));
      await assert.rejects(async () => h.hubInstall(id, 1, destino), /chegou diferente/);
      // Mesmo com o hash acompanhando a troca: não é o que a pessoa conferiu.
      troca('UPDATE versoes SET sha256 = ?', packageHash(outro));
      await assert.rejects(async () => h.hubInstall(id, 1, destino), /mudou desde que você conferiu/);
      assert.equal(existsSync(join(destino, '.cardume', 'agents')), false);
      const plano = await h.hubInstallPlan(id, 1, destino);
      assert.deepEqual(plano[0]!.recursos, ['casos'], 'o plano mostra o que o arquivo pede');
      assert.equal((await h.hubInstall(id, 1, destino)).gravados.length, 3);
    } finally {
      rmSync(destino, { recursive: true, force: true });
    }
  });
});

test('hub: o login desta máquina não vai para um hub de outra máquina', async () => {
  const ajustes = new Map<string, unknown>([['hub', { url: 'https://hub.exemplo.com' }]]);
  const store = { getSetting: (k: string) => ajustes.get(k), setSetting: (k: string, v: unknown) => { ajustes.set(k, v); } } as unknown as Store;
  const secrets = { get: () => 'hub_tok', set: () => {}, remove: () => {}, has: () => true } as unknown as Secrets;
  const h = hubModule({ store, secrets, config: () => readLibraries([]), login: () => 'ACME\\maria.souza', writableFolder: (p) => p, version: 'teste' }).handlers;
  const rede = globalThis.fetch;
  const vistos: Record<string, string>[] = [];
  globalThis.fetch = (async (_u: string, i: RequestInit) => { vistos.push(i.headers as Record<string, string>); return new Response('[]'); }) as typeof fetch;
  try {
    await h.hubProducts();
    assert.equal(vistos[0]!.authorization, 'Bearer hub_tok');
    assert.doesNotMatch(JSON.stringify(vistos), /maria/i);
    ajustes.set('hub', { url: 'http://hub.exemplo.com' });
    await assert.rejects(async () => h.hubProducts(), /não usa HTTPS/);
    assert.equal(vistos.length, 1, 'o token não saiu');
  } finally {
    globalThis.fetch = rede;
  }
});

test('hub: instalar não atravessa link para fora da pasta de agentes', () => {
  const alvo = temp('link');
  const fora = temp('link-fora');
  try {
    const root = folderRoot(alvo);
    mkdirSync(join(root, 'skills'), { recursive: true });
    symlinkSync(fora, join(root, 'skills', 'leitura'), 'junction');
    assert.throws(() => applyInstall(root, pacote(), 'analista', ['skill:leitura']), /link simbólico/);
    assert.equal(existsSync(join(fora, 'SKILL.md')), false);
    assert.equal(existsSync(join(root, 'agents', 'analista.md')), false, 'nem pela metade');
    rmSync(root, { recursive: true, force: true });
    symlinkSync(fora, root, 'junction');
    assert.throws(() => applyInstall(root, pacote(), 'analista'), /\.cardume é um link/);
  } finally {
    rmSync(alvo, { recursive: true, force: true });
    rmSync(fora, { recursive: true, force: true });
  }
});

test('hub: banco do esquema 2 ganha o hash e o que a vitrine mostra passa a sair do pacote', () => {
  const dados = temp('esquema2');
  try {
    const arquivo = join(dados, 'hub.db');
    const s = new HubStore(arquivo);
    s.publish({ login: 'm', nome: 'M' }, 'agente', { ...publicar(), tags: [], meta: { nome: 'analista', motor: 'codex', skills: [], recursos: [] } });
    s.db.exec('ALTER TABLE versoes DROP COLUMN sha256; DROP TABLE pessoas; DROP TABLE ajustes; PRAGMA user_version = 2');
    s.close();
    const novo = new HubStore(arquivo);
    const d = novo.item('suporte--analista') as HubAgentDetail;
    assert.equal(d.versoes[0]!.sha256, packageHash(pacote()));
    assert.deepEqual([d.motor, d.recursos], ['claude', ['casos']]);
    novo.close();
  } finally {
    rmSync(dados, { recursive: true, force: true });
  }
});
