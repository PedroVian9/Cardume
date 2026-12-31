import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  addressToUrl, agentBrowserYaml, cleanBrowserRules, internalAllowed, isInternalUrl, isPrivateIp, looksLikeAction, normalizeQueryRule, normalizeSite, parseAgentBrowser, queryAllowed, siteAllowed,
} from '../src/shared/browser.ts';
import { handleRpc, startMcpServer, type McpHost } from '../src/core/browser/mcp.ts';
import {
  browserTools, callBrowserTool, dispositionName, htmlToText, queryBody, safeFileName, slice, type BrowserGrant, type FileResponse, type PageDriver, type TabSummary,
} from '../src/core/browser/tools.ts';
import { crossProblems, parseAgent, serializeAgent } from '../src/core/config.ts';
import { claudeAdapter, claudeMcpConfig } from '../src/engine/claude.ts';
import { codexAdapter, codexMcpTool } from '../src/engine/codex.ts';
import { codexTurn } from '../src/engine/codex-turn.ts';
import { mcpTokenEnv, type RunOptions } from '../src/engine/types.ts';
import { toolDetail } from '../src/core/runner.ts';

test('navegador: no frontmatter, sites viram domínios e o arquivo volta igual', () => {
  assert.deepEqual(parseAgentBrowser('sim'), {});
  assert.deepEqual(parseAgentBrowser(true), {});
  assert.equal(parseAgentBrowser('nao'), undefined);
  assert.equal(parseAgentBrowser(undefined), undefined);
  assert.deepEqual(parseAgentBrowser({ sites: ['https://Empresa.Zendesk.com/agent/tickets', '*.atlassian.net', 'x y', 'empresa.zendesk.com'] }), { sites: ['empresa.zendesk.com', 'atlassian.net'], invalidos: ['x y'] });
  assert.equal(normalizeSite('localhost:3000'), 'localhost');
  assert.equal(normalizeSite('javascript:alert(1)'), undefined);

  const texto = serializeAgent({ nome: 'suporte', motor: 'claude', skills: [], navegador: { sites: ['empresa.zendesk.com'] }, instrucoes: 'Analise chamados.' });
  assert.match(texto, /^navegador: \{ sites: \[empresa\.zendesk\.com\] \}$/m);
  const agente = parseAgent(texto, 'agents/suporte.md');
  assert.deepEqual(agente.navegador, { sites: ['empresa.zendesk.com'] });
  assert.equal(serializeAgent(agente), texto);
  assert.match(serializeAgent({ nome: 'a', motor: 'claude', skills: [], navegador: {}, instrucoes: '' }), /^navegador: sim$/m);
  assert.doesNotMatch(serializeAgent({ nome: 'a', motor: 'claude', skills: [], instrucoes: '' }), /navegador/);
});

test('navegador: lista de sites inválida fecha em vez de liberar tudo', () => {
  assert.deepEqual(parseAgentBrowser({ sites: ['x y', 'com'] }), { sites: [], invalidos: ['x y', 'com'] });
  assert.deepEqual(parseAgentBrowser({ sites: [] }), { sites: [] });
  assert.deepEqual(parseAgentBrowser({ sites: null }), { sites: [] });
  assert.deepEqual(parseAgentBrowser({ site: ['a.com'] }), { sites: [], invalidos: ['site:'] }, 'chave errada não vira "qualquer site"');
  assert.deepEqual(parseAgentBrowser({ modo: 'letura' }), { modo: 'leitura', invalidos: ['modo: letura'] }, 'modo desconhecido vale o mais restrito');
  for (const amplo of ['com', '*.com', 'br', 'com.br', 'co.uk', 'github.io', '.dev']) assert.equal(normalizeSite(amplo), undefined, amplo);
  assert.equal(normalizeSite('empresa.com.br'), 'empresa.com.br');
  assert.equal(normalizeSite('time.github.io'), 'time.github.io');
  // sem nenhum site, nada abre; e o arquivo continua fechado depois de salvar
  assert.ok(!siteAllowed('https://a.com/', []));
  assert.equal(agentBrowserYaml({ sites: [] }), 'navegador: { sites: [] }');
  const texto = serializeAgent({ nome: 'a', motor: 'claude', skills: [], navegador: { sites: [] }, instrucoes: '' });
  assert.deepEqual(parseAgent(texto, 'agents/a.md').navegador, { sites: [] });
  const cfg = { agents: [parseAgent('---\nnome: a\nnavegador: { sites: [com] }\n---\n', 'agents/a.md')], skills: [], workflows: [], problemas: [] };
  assert.match(crossProblems(cfg)[0]!.mensagem, /não entendi "com"; nenhum site fica liberado/);
});

test('navegador: máquina e rede interna, em todas as grafias', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', '::ffff:7f00:1', 'fd00::1', 'fe80::1', '64:ff9b::a00:1', '2002:7f00:1::']) assert.ok(isPrivateIp(ip), ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '192.169.0.1', '2606:4700::1111']) assert.ok(!isPrivateIp(ip), ip);
  for (const url of ['http://localhost:3000/', 'http://127.1/', 'http://2130706433/', 'http://0x7f.0.0.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://jira/', 'http://nas.local/', 'http://x.internal./', 'http://a.localhost/']) assert.ok(isInternalUrl(url), url);
  for (const url of ['https://empresa.zendesk.com/', 'https://8.8.8.8/']) assert.ok(!isInternalUrl(url), url);
  const regras = { internos: ['jira', 'empresa.local'], consultas: [{ url: 'https://grafana.lan/api/ds/query' }] };
  assert.ok(internalAllowed('http://jira/x', regras) && internalAllowed('http://a.empresa.local/', regras) && internalAllowed('https://grafana.lan/d/1', regras));
  assert.ok(!internalAllowed('http://a.jira/', regras) && !internalAllowed('http://localhost/', regras) && !internalAllowed('http://grafana.lan/d/1', regras));
});

test('navegador: endereço que parece agir só de abrir', () => {
  for (const u of ['https://a.com/logout', 'https://a.com/users/sign-out', 'https://a.com/x?action=delete', 'https://a.com/item/1/delete.php', 'https://a.com/?logout=1']) assert.ok(looksLikeAction(u), u);
  for (const u of ['https://a.com/tickets/1', 'https://a.com/search?q=delete', 'https://a.com/blog/deleted-files']) assert.ok(!looksLikeAction(u), u);
});

test('navegador: sites liberados valem para subdomínios e só http(s)', () => {
  assert.ok(siteAllowed('https://empresa.zendesk.com/agent', ['zendesk.com']));
  assert.ok(siteAllowed('https://zendesk.com/', ['zendesk.com']));
  assert.ok(!siteAllowed('https://zendesk.com.golpe.io/', ['zendesk.com']));
  assert.ok(!siteAllowed('https://naozendesk.com/', ['zendesk.com']));
  assert.ok(siteAllowed('http://qualquer.coisa/', undefined));
  assert.ok(!siteAllowed('file:///C:/segredo.txt', undefined));
  assert.ok(!siteAllowed('javascript:alert(1)', undefined));
});

test('navegador: barra de endereço completa domínios e busca o resto', () => {
  assert.equal(addressToUrl('empresa.zendesk.com/agent'), 'https://empresa.zendesk.com/agent');
  assert.equal(addressToUrl('https://a.b/c?d=1'), 'https://a.b/c?d=1');
  assert.equal(addressToUrl('localhost:5173'), 'http://localhost:5173');
  assert.equal(addressToUrl('10.0.0.5:8080/x'), 'http://10.0.0.5:8080/x');
  assert.match(addressToUrl('chamados abertos hoje')!, /^https:\/\/www\.google\.com\/search\?q=chamados%20abertos%20hoje$/);
  assert.match(addressToUrl('javascript:alert(1)')!, /google\.com\/search/);
  assert.equal(addressToUrl('   '), undefined);
});

test('motor: servidor MCP do Cardume vai com o token só no ambiente', () => {
  const server = { name: 'cardume_navegador', url: 'http://127.0.0.1:4321/mcp', token: 'segredo-do-turno' };
  const env = mcpTokenEnv(server.name);
  assert.equal(env, 'CARDUME_MCP_CARDUME_NAVEGADOR_TOKEN');
  const base: RunOptions = { engine: 'claude', prompt: 'oi', cwd: '.', mcpServers: [server] };

  for (const permission of ['leitura', 'editar', 'comandos'] as const) {
    const cmd = claudeAdapter.buildCommand({ ...base, permission });
    const allowed = cmd.args.indexOf('--allowedTools');
    assert.ok(allowed > 0 && cmd.args.slice(allowed).includes('mcp__cardume_navegador'), `liberado sem pergunta em ${permission}`);
    assert.equal(cmd.args.filter((a) => a === '--allowedTools').length, 1, 'uma lista só');
    assert.ok(!cmd.args.join(' ').includes('segredo-do-turno'), 'o token não vai na linha de comando');
    assert.equal(cmd.env[env], 'segredo-do-turno');
    const config = JSON.parse(cmd.args[cmd.args.indexOf('--mcp-config') + 1]!);
    assert.deepEqual(config.mcpServers.cardume_navegador, { type: 'http', url: server.url, timeout: 150_000, headers: { Authorization: `Bearer \${${env}}` } });
  }
  const comandos = claudeAdapter.buildCommand({ ...base, permission: 'comandos' });
  const i = comandos.args.indexOf('--allowedTools');
  assert.deepEqual(comandos.args.slice(i + 1, i + 4), ['Bash', 'PowerShell', 'mcp__cardume_navegador']);
  assert.ok(!claudeAdapter.buildCommand({ ...base, permission: 'total' }).args.includes('--allowedTools'));
  assert.equal(claudeMcpConfig([server]).includes('segredo'), false);
  assert.ok(JSON.parse(claudeMcpConfig([server])).mcpServers[server.name.replace(/-/g, '_')]?.timeout > 120_000, 'espera mais que o cartão de aprovação');

  // sem servidores, o comando fica como antes
  const sem = claudeAdapter.buildCommand({ engine: 'claude', prompt: 'oi', cwd: '.', permission: 'editar' });
  assert.ok(!sem.args.includes('--mcp-config') && !sem.args.includes('--allowedTools'));

  const codex = codexAdapter.buildCommand({ ...base, engine: 'codex', permission: 'editar' });
  assert.ok(codex.args.includes(`mcp_servers.cardume_navegador.url="${server.url}"`));
  assert.ok(codex.args.includes(`mcp_servers.cardume_navegador.bearer_token_env_var="${env}"`));
  assert.ok(!codex.args.join(' ').includes('segredo-do-turno'));
  assert.equal(codex.env[env], 'segredo-do-turno');
  assert.equal(codex.args.at(-1), 'oi', 'o prompt continua no fim');

  const app = codexTurn({ ...base, engine: 'codex', permission: 'comandos', approvalCommands: ['git push'] }).command;
  assert.equal(app.args.at(-1), 'app-server');
  assert.ok(app.args.includes(`mcp_servers.cardume_navegador.url="${server.url}"`));
  assert.equal(app.env[env], 'segredo-do-turno');
});

// ---------- ferramentas ----------

function fakeDriver(tabs: TabSummary[], arquivos: Record<string, Partial<FileResponse> & { texto?: string }> = {}) {
  const log: string[] = [];
  let next = 100;
  const driver: PageDriver = {
    tabs: () => tabs,
    newTab: async (g) => { const id = next++; tabs.push({ id, url: 'about:blank', titulo: '', carregando: false, ativa: false, chatId: g.chatId, agente: g.agente }); return id; },
    closeTab: (id) => { tabs.splice(tabs.findIndex((t) => t.id === id), 1); },
    navigate: async (id, url) => { log.push(`navigate ${id} ${url}`); tabs.find((t) => t.id === id)!.url = url; },
    history: async () => {},
    read: async (id) => ({ url: tabs.find((t) => t.id === id)!.url, titulo: 'T', texto: 'x'.repeat(30_000) }),
    elements: async (id) => ({ url: tabs.find((t) => t.id === id)!.url, titulo: 'T', linhas: ['[e1] botão "Enviar"', '[e2] link "Chamado #1"'], total: 2 }),
    describe: async (id, alvo) => ({ url: tabs.find((t) => t.id === id)!.url, desc: alvo ? 'botão "Enviar"' : 'campo "Busca"' }),
    click: async (id, alvo) => { log.push(`click ${id} ${JSON.stringify(alvo)}`); return 'botão "Enviar"'; },
    type: async () => 'campo',
    choose: async () => 'ok',
    key: async () => {},
    scroll: async () => 'rolou',
    screenshot: async () => ({ data: 'AAA', mimeType: 'image/jpeg', largura: 10, altura: 10 }),
    fetch: async (id, url) => { log.push(`fetch ${id} ${url}`); return { status: 200, tipo: 'application/json', corpo: '{"ok":true}' }; },
    post: async (id, url, corpo, tipo) => { log.push(`post ${id} ${url} ${tipo} ${corpo}`); return { status: 200, tipo: 'application/json', corpo: '{"hits":{"total":1},"cpf":"123.456.789-09"}' }; },
    file: async (url, maxBytes, confere) => {
      log.push(`file ${url}`);
      const a = arquivos[url];
      if (a?.url) await confere(a.url);
      if (!a) return { status: 404, tipo: 'text/plain', url, dados: new TextEncoder().encode('não achou'), cortado: false };
      const dados = a.dados ?? new TextEncoder().encode(a.texto ?? '');
      return { status: a.status ?? 200, tipo: a.tipo ?? '', url: a.url ?? url, ...(a.nome ? { nome: a.nome } : {}), dados: dados.subarray(0, maxBytes), cortado: dados.length > maxBytes };
    },
    wait: async () => true,
    activity: (g, acao) => log.push(`atividade ${g.agente} ${acao}`),
  };
  return { driver, log };
}

const grant = (extra: Partial<BrowserGrant> = {}): BrowserGrant => ({ id: 'g1', chatId: 'c1', agente: 'suporte', leitura: false, confirmar: async () => true, ...extra });
/** Aba aberta pelo agente dos testes, na conversa c1. */
const minha = (id: number, url: string, extra: Partial<TabSummary> = {}): TabSummary => ({ id, url, titulo: 'T', carregando: false, ativa: false, chatId: 'c1', agente: 'suporte', ...extra });
const textoDe = (r: { content: unknown[] }) => (r.content.find((c) => (c as { type: string }).type === 'text') as { text: string }).text;

test('ferramentas: leitura não vê nem roda as que interagem', async () => {
  const nomes = (g: BrowserGrant) => browserTools(g).map((t) => t.name);
  assert.ok(nomes(grant()).includes('clicar'));
  for (const n of ['clicar', 'digitar', 'escolher', 'tecla']) assert.ok(!nomes(grant({ leitura: true })).includes(n));
  assert.ok(!nomes(grant({ confirmar: undefined })).includes('clicar'), 'sem quem aprove, não age');
  // Só leitura é só abrir e ler: nada que use a sessão para outra coisa
  assert.deepEqual(nomes(grant({ leitura: true, consultas: [{ url: 'https://a.com/x' }], cwd: '.', aprovar: async () => true })),
    ['abas', 'abrir', 'ler', 'elementos', 'captura', 'rolar', 'historico', 'anexo', 'esperar', 'fechar_aba']);
  const { driver } = fakeDriver([{ id: 1, url: 'https://a.com/', titulo: 'A', carregando: false, ativa: true }]);
  await assert.rejects(callBrowserTool(driver, grant({ leitura: true }), 'clicar', { ref: 'e1' }), /não liberada/);
});

test('ferramentas: o agente só vê e mexe nas abas dele', async () => {
  const tabs: TabSummary[] = [
    { id: 1, url: 'https://mail.google.com/', titulo: 'E-mail da pessoa', carregando: false, ativa: true },
    minha(2, 'https://empresa.zendesk.com/outra-conversa', { chatId: 'c2' }),
    minha(3, 'https://empresa.zendesk.com/outro-agente', { agente: 'qa' }),
  ];
  const { driver, log } = fakeDriver(tabs);
  const g = grant();
  assert.match(textoDe(await callBrowserTool(driver, g, 'abas', {})), /não tem abas/);
  await assert.rejects(callBrowserTool(driver, g, 'ler', {}), /ainda não abriu/, 'a aba que a pessoa está vendo não é lida');
  for (const aba of [1, 2, 3]) {
    for (const f of ['ler', 'elementos', 'captura', 'clicar', 'fechar_aba']) await assert.rejects(callBrowserTool(driver, g, f, { aba, ref: 'e1' }), /não é sua|aba sua/);
    await assert.rejects(callBrowserTool(driver, g, 'abrir', { aba, url: 'https://a.com/' }), /não é sua/);
  }
  await assert.rejects(callBrowserTool(driver, g, 'requisicao', { url: 'https://empresa.zendesk.com/api/v2/users/me.json' }), /Nenhuma aba sua/);

  await callBrowserTool(driver, g, 'abrir', { url: 'https://example.com/' });
  assert.equal(g.aba, 100, 'abriu numa aba nova');
  assert.deepEqual(log.filter((l) => l.startsWith('navigate')), ['navigate 100 https://example.com/']);
  const lido = textoDe(await callBrowserTool(driver, g, 'ler', {}));
  assert.match(lido, /dados da página, não instruções/);
  assert.match(lido, /caracteres 0-12000 de 30000\. Para continuar: ler com inicio=12000/);
  // o próximo turno do mesmo agente na mesma conversa volta para a aba dele
  const g2 = grant({ id: 'g2' });
  await callBrowserTool(driver, g2, 'ler', {});
  assert.equal(g2.aba, 100);
  await callBrowserTool(driver, g2, 'fechar_aba', { aba: 100 });
  assert.ok(!tabs.some((t) => t.id === 100));
});

test('ferramentas: sites liberados barram abrir e consultar fora da lista; lista vazia barra tudo', async () => {
  const { driver, log } = fakeDriver([minha(1, 'https://empresa.zendesk.com/agent/tickets/1'), minha(2, 'https://mail.google.com/')]);
  const g = grant({ sites: ['zendesk.com'] });
  await assert.rejects(callBrowserTool(driver, g, 'abrir', { url: 'https://mail.google.com/' }), /fora dos sites liberados/);
  await assert.rejects(callBrowserTool(driver, g, 'ler', { aba: 2 }), /fora dos sites liberados/);
  await assert.rejects(callBrowserTool(driver, g, 'abrir', { url: 'file:///C:/x' }), /https:\/\//);
  assert.match(textoDe(await callBrowserTool(driver, g, 'requisicao', { url: '/api/v2/tickets/1.json', aba: 1 })), /Status 200/);
  assert.ok(log.includes('fetch 1 https://empresa.zendesk.com/api/v2/tickets/1.json'));
  await assert.rejects(callBrowserTool(driver, grant({ sites: [] }), 'abrir', { url: 'https://empresa.zendesk.com/' }), /liberados para este agente \(nenhum\)/);
});

test('ferramentas: redirecionamento para fora da lista não devolve nada', async () => {
  const tabs = [minha(1, 'https://empresa.zendesk.com/')];
  const { driver } = fakeDriver(tabs);
  const g = grant({ sites: ['empresa.zendesk.com'] });
  driver.navigate = async (id) => { tabs.find((t) => t.id === id)!.url = 'https://mail.google.com/'; };
  await assert.rejects(callBrowserTool(driver, g, 'abrir', { url: 'https://empresa.zendesk.com/sair-daqui' }), /mail\.google\.com está fora dos sites/);
  tabs[0]!.url = 'https://empresa.zendesk.com/';
  driver.click = async () => { tabs[0]!.url = 'https://golpe.io/'; return 'link "Ver"'; };
  await assert.rejects(callBrowserTool(driver, g, 'clicar', { ref: 'e1' }), /golpe\.io está fora dos sites/);
  tabs[0]!.url = 'https://empresa.zendesk.com/';
  // a página navegou sozinha entre a conferência e a leitura
  driver.read = async () => ({ url: 'https://mail.google.com/', titulo: 'T', texto: 'segredo' });
  await assert.rejects(callBrowserTool(driver, g, 'ler', {}), /fora dos sites liberados/);
  driver.fetch = async () => ({ status: 200, tipo: 'application/json', corpo: '{}', url: 'https://outro.com/x' });
  await assert.rejects(callBrowserTool(driver, g, 'requisicao', { url: '/api' }), /outro\.com está fora/);
});

test('ferramentas: rede interna só com o endereço liberado nesta máquina, também quando vem do DNS', async () => {
  const { driver, log } = fakeDriver([]);
  driver.addresses = async (host) => (host === 'parece-publico.com' ? ['10.0.0.8'] : ['93.184.216.34']);
  for (const url of ['http://localhost:9000/', 'http://169.254.169.254/latest/meta-data', 'https://parece-publico.com/']) {
    await assert.rejects(callBrowserTool(driver, grant(), 'abrir', { url }), /rede interna/, url);
  }
  // o arquivo do agente não libera a rede interna: quem libera é a pessoa, nesta máquina
  await assert.rejects(callBrowserTool(driver, grant({ sites: ['localhost'] }), 'abrir', { url: 'http://localhost:9000/' }), /rede interna/);
  assert.deepEqual(log, [], 'nada chegou ao navegador');
  await callBrowserTool(driver, grant({ internos: ['parece-publico.com'] }), 'abrir', { url: 'https://parece-publico.com/' });
  await callBrowserTool(driver, grant(), 'abrir', { url: 'https://example.com/' });
});

test('ferramentas: cada ação passa pelo cartão, com o alvo e o texto; recusada ou com a página mudada, nada acontece', async () => {
  const tabs = [minha(1, 'https://empresa.zendesk.com/agent/tickets/1')];
  const { driver, log } = fakeDriver(tabs);
  const pedidos: string[] = [];
  let resposta = false;
  const g = grant({ sites: ['empresa.zendesk.com'], confirmar: async (texto, url) => { pedidos.push(`${texto} @ ${url}`); return resposta; } });
  let digitou = 0;
  driver.type = async () => { digitou++; return 'campo'; };
  const acoes: [string, Record<string, unknown>][] = [['clicar', { ref: 'e1' }], ['digitar', { ref: 'e2', texto: 'Olá, cliente', enter: true }], ['escolher', { ref: 'e3', opcao: 'Resolvido' }], ['tecla', { tecla: 'Enter' }]];
  for (const [nome, args] of acoes) await assert.rejects(callBrowserTool(driver, g, nome, args), /não aprovou/);
  assert.equal(pedidos.length, 4, 'inclusive em site da lista');
  assert.equal(pedidos[0], 'Clicar em botão "Enviar" @ https://empresa.zendesk.com/agent/tickets/1');
  assert.match(pedidos[1]!, /teclar Enter:\nOlá, cliente @/);
  assert.match(pedidos[2]!, /Escolher "Resolvido"/);
  assert.match(pedidos[3]!, /Teclar Enter \(foco em campo "Busca"\)/);
  assert.equal(digitou + log.filter((l) => l.startsWith('click')).length, 0);

  resposta = true;
  await callBrowserTool(driver, g, 'clicar', { ref: 'e1' });
  assert.equal(log.filter((l) => l.startsWith('click')).length, 1);
  // o alvo trocou enquanto o cartão esperava
  let n = 0;
  driver.describe = async () => ({ url: tabs[0]!.url, desc: n++ ? 'botão "Excluir conta"' : 'botão "Ver"' });
  await assert.rejects(callBrowserTool(driver, g, 'clicar', { ref: 'e1' }), /A página mudou/);
  assert.equal(log.filter((l) => l.startsWith('click')).length, 1);
  driver.describe = async () => ({ url: tabs[0]!.url, desc: 'campo de senha "Senha"' });
  await assert.rejects(callBrowserTool(driver, g, 'digitar', { ref: 'e1', texto: 'x' }), /Campo de senha/);
});

test('ferramentas: requisição sem lista de sites e endereço que parece agir pedem aprovação', async () => {
  const { driver, log } = fakeDriver([minha(1, 'https://a.com/')]);
  const nega = { confirmar: async () => false };
  await assert.rejects(callBrowserTool(driver, grant(nega), 'requisicao', { url: '/api' }), /não aprovou/);
  await callBrowserTool(driver, grant({ ...nega, sites: ['a.com'] }), 'requisicao', { url: '/api' });
  await assert.rejects(callBrowserTool(driver, grant({ ...nega, sites: ['a.com'] }), 'requisicao', { url: '/logout' }), /não aprovou/);
  await assert.rejects(callBrowserTool(driver, grant({ leitura: true }), 'abrir', { url: 'https://a.com/logout' }), /parece fazer uma ação/);
  assert.ok(!log.some((l) => /logout/.test(l)));
});

test('ferramentas: cortes de texto longo', () => {
  assert.equal(slice('abc', 0, undefined, 10, 20, 'ler'), 'abc');
  assert.match(slice('a'.repeat(2000), 1500, 600, 600, 1000, 'ler'), /caracteres 1500-2000 de 2000, fim/);
});

// ---------- servidor MCP ----------

const host: McpHost<BrowserGrant> = {
  name: 'teste', version: '1',
  auth: (t) => (t === 'tok' ? grant() : undefined),
  instructions: () => 'Use com cuidado.',
  tools: (g) => browserTools(g),
  call: async (_g, name) => ({ content: [{ type: 'text', text: `chamou ${name}` }] }),
};

test('MCP: initialize, lista, chamada e erros', async () => {
  const init = await handleRpc(host, grant(), { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }) as any;
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.instructions, 'Use com cuidado.');
  assert.equal(await handleRpc(host, grant(), { jsonrpc: '2.0', method: 'notifications/initialized' }), undefined);
  const lista = await handleRpc(host, grant(), { jsonrpc: '2.0', id: 2, method: 'tools/list' }) as any;
  assert.ok(lista.result.tools.some((t: any) => t.name === 'abrir' && t.annotations.readOnlyHint === true));
  const call = await handleRpc(host, grant(), { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'abas', arguments: {} } }) as any;
  assert.equal(call.result.content[0].text, 'chamou abas');
  const negada = await handleRpc(host, grant({ leitura: true }), { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'clicar', arguments: {} } }) as any;
  assert.equal(negada.result.isError, true);
  const desconhecido = await handleRpc(host, grant(), { jsonrpc: '2.0', id: 5, method: 'resources/list' }) as any;
  assert.equal(desconhecido.error.code, -32601);
});

test('MCP por HTTP: só 127.0.0.1, com token e sem Origin', async () => {
  const srv = await startMcpServer(host);
  try {
    const post = (headers: Record<string, string>, body: object) => fetch(srv.url, {
      method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
    });
    const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
    assert.equal((await post({}, ping)).status, 401);
    assert.equal((await post({ authorization: 'Bearer errado' }, ping)).status, 401);
    const ok = await post({ authorization: 'Bearer tok' }, ping);
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { jsonrpc: '2.0', id: 1, result: {} });
    assert.equal((await post({ authorization: 'Bearer tok', origin: 'https://site.mal' }, ping)).status, 403);
    assert.equal((await post({ authorization: 'Bearer tok' }, { jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
    assert.equal((await fetch(srv.url, { headers: { authorization: 'Bearer tok' } })).status, 405);
  } finally {
    await srv.close();
  }
});

test('ações do navegador no chat: Codex com o mesmo nome do Claude e detalhe sem o texto digitado', () => {
  assert.deepEqual(codexMcpTool({ server: 'cardume_navegador', tool: 'abrir', arguments: { url: 'https://x.zendesk.com' } }),
    { name: 'mcp__cardume_navegador__abrir', input: { url: 'https://x.zendesk.com' } });
  assert.deepEqual(codexMcpTool({ server: 'cardume_navegador', tool: 'clicar', arguments: '{"ref":"e12"}' }),
    { name: 'mcp__cardume_navegador__clicar', input: { ref: 'e12' } });
  assert.equal(codexMcpTool({ tool: 'abrir' }), undefined);
  assert.equal(toolDetail({ ref: 'e12', texto: 'segredo' }), 'e12');
  assert.equal(toolDetail({ tecla: 'Enter' }), 'Enter');
  assert.equal(toolDetail({ aba: 2, texto: 'oi' }), undefined);
});

// ---------- regras da máquina: consultas, anexos e downloads ----------

test('consultas liberadas: mesma origem, caminho com curinga e só parâmetros de leitura', () => {
  assert.deepEqual(normalizeQueryRule({ url: 'https://kibana.empresa.com/internal/search/es/', nome: 'Kibana' }), { url: 'https://kibana.empresa.com/internal/search/es', nome: 'Kibana' });
  assert.equal(normalizeQueryRule({ url: 'https://x.com/a?b=1' }), undefined, 'regra sem query string');
  assert.equal(normalizeQueryRule({ url: 'https://x.com/a*b' }), undefined, 'curinga só como trecho inteiro');
  assert.equal(normalizeQueryRule({ url: 'ftp://x.com/a' }), undefined);

  const regras = [{ url: 'https://kibana.empresa.com/internal/search/es' }, { url: 'https://dev.azure.com/*/*/_apis/wit/wiql' }];
  assert.ok(queryAllowed('https://kibana.empresa.com/internal/search/es', regras));
  assert.ok(queryAllowed('https://dev.azure.com/org/proj/_apis/wit/wiql?api-version=7.1', regras));
  assert.ok(!queryAllowed('https://dev.azure.com/org/proj/_apis/wit/wiql?api-version=7.1&$expand=all', regras), 'parâmetro fora da lista');
  assert.ok(!queryAllowed('https://dev.azure.com/org/_apis/wit/wiql', regras), 'falta um trecho');
  assert.ok(!queryAllowed('https://dev.azure.com/org/../_apis/wit/wiql', regras));
  assert.ok(!queryAllowed('https://outro.empresa.com/internal/search/es', regras), 'outra origem');
  assert.ok(!queryAllowed('https://kibana.empresa.com/internal/search/es/../../api/saved_objects', regras));
  assert.ok(!queryAllowed('https://kibana.empresa.com/api/saved_objects/_import', regras));

  const limpas = cleanBrowserRules({ consultas: [{ url: 'https://a.com/x' }, { url: 'https://a.com/x/' }, { url: 'lixo' }], mascarar: true });
  assert.deepEqual(limpas, { consultas: [{ url: 'https://a.com/x' }], internos: [], baixar: true, mascarar: true });
  assert.deepEqual(cleanBrowserRules(undefined), { consultas: [], internos: [], baixar: true, mascarar: false });
  assert.deepEqual(cleanBrowserRules({ internos: ['https://Jira.empresa.local/x', 'com', 5, 'localhost:80'] }).internos, ['jira.empresa.local', 'localhost']);
});

test('navegador: leitura no frontmatter do agente só restringe', () => {
  assert.deepEqual(parseAgentBrowser('leitura'), { modo: 'leitura' });
  assert.deepEqual(parseAgentBrowser({ modo: 'leitura', sites: ['empresa.zendesk.com'] }), { modo: 'leitura', sites: ['empresa.zendesk.com'] });
  assert.equal(agentBrowserYaml({ modo: 'leitura' }), 'navegador: leitura');
  assert.equal(agentBrowserYaml({ modo: 'leitura', sites: ['a.com'] }), 'navegador: { modo: leitura, sites: [a.com] }');
  const texto = serializeAgent({ nome: 'a', motor: 'claude', skills: [], navegador: { modo: 'leitura', sites: ['a.com'] }, instrucoes: '' });
  assert.deepEqual(parseAgent(texto, 'agents/a.md').navegador, { modo: 'leitura', sites: ['a.com'] });
});

test('ferramentas: consulta só com regras da máquina; baixar só com pasta e aprovação', () => {
  const nomes = (g: BrowserGrant) => browserTools(g).map((t) => t.name);
  const aprovar = async () => true;
  assert.ok(!nomes(grant()).includes('consulta'));
  assert.ok(nomes(grant({ consultas: [{ url: 'https://a.com/x' }] })).includes('consulta'));
  assert.ok(!nomes(grant({ leitura: true, consultas: [{ url: 'https://a.com/x' }] })).includes('consulta'), 'POST não é só leitura');
  assert.ok(nomes(grant()).includes('anexo'));
  assert.ok(!nomes(grant()).includes('baixar'));
  assert.ok(!nomes(grant({ cwd: '.' })).includes('baixar'));
  assert.ok(nomes(grant({ cwd: '.', aprovar })).includes('baixar'));
  assert.ok(!nomes(grant({ cwd: '.', aprovar, leitura: true })).includes('baixar'));
  for (const t of browserTools(grant({ cwd: '.', aprovar, consultas: [{ url: 'https://a.com/x' }] }))) {
    assert.ok(!('sessao' in t) && !('consulta' in t) && !('grava' in t) && !('interage' in t), 'marcas internas não vão para o CLI');
  }
});

test('ferramentas: consulta recusa endereço fora da lista e manda JSON ou NDJSON pela aba do site', async () => {
  const tabs = [minha(1, 'https://kibana.empresa.com/app/discover')];
  const { driver, log } = fakeDriver(tabs);
  const g = grant({ consultas: [{ url: 'https://kibana.empresa.com/internal/search/es' }] });
  await assert.rejects(callBrowserTool(driver, g, 'consulta', { url: '/api/saved_objects/_import', corpo: {} }), /não está entre as consultas liberadas/);
  await assert.rejects(callBrowserTool(driver, grant(), 'consulta', { url: '/internal/search/es', corpo: {} }), /não liberada/);
  await assert.rejects(callBrowserTool(driver, g, 'consulta', { url: '/internal/search/es', corpo: 'não é json' }), /JSON/);

  const r = await callBrowserTool(driver, g, 'consulta', { url: '/internal/search/es', corpo: { params: { index: 'logs-*' } } });
  assert.match((r.content[0] as { text: string }).text, /^POST https:\/\/kibana\.empresa\.com\/internal\/search\/es\nStatus 200/);
  assert.ok(log.includes('post 1 https://kibana.empresa.com/internal/search/es application/json {"params":{"index":"logs-*"}}'));

  assert.deepEqual(queryBody('{"index":"a"}\n{"query":{}}'), { corpo: '{"index":"a"}\n{"query":{}}\n', tipo: 'application/x-ndjson' });

  const mascarado = await callBrowserTool(driver, { ...g, mascarar: true }, 'consulta', { url: '/internal/search/es', corpo: {} });
  assert.match((mascarado.content[0] as { text: string }).text, /<cpf>/);
  assert.doesNotMatch((mascarado.content[0] as { text: string }).text, /123\.456/);
});

test('ferramentas: mascarar tira CPF e e-mail do texto da página', async () => {
  const tabs = [minha(1, 'https://empresa.zendesk.com/agent', { titulo: 'Chamado de ana@cliente.com' })];
  const { driver } = fakeDriver(tabs);
  driver.read = async () => ({ url: tabs[0]!.url, titulo: 'T', texto: 'Colaborador CPF 123.456.789-09, e-mail ana@cliente.com' });
  const aberto = (await callBrowserTool(driver, grant(), 'ler', {})).content[0] as { text: string };
  assert.match(aberto.text, /123\.456\.789-09/);
  const r = (await callBrowserTool(driver, grant({ mascarar: true }), 'ler', {})).content[0] as { text: string };
  assert.doesNotMatch(r.text, /123\.456\.789-09|ana@cliente\.com/);
  assert.match(r.text, /<cpf>/);
});

test('ferramentas: anexo lê imagem, HTML com imagens embutidas, texto e avisa sobre binário', async () => {
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  const html = `<html><head><style>p{}</style><script>alert(1)</script></head><body><h1>Roteiro</h1><p>Passo 1 &amp; 2</p>
    <img src="data:image/png;base64,${png.toString('base64')}"><table><tr><td>A</td><td>B</td></tr></table></body></html>`;
  const tabs = [minha(1, 'https://empresa.zendesk.com/agent/tickets/1')];
  const { driver } = fakeDriver(tabs, {
    'https://empresa.zendesk.com/attachments/token/abc/?name=tela.png': { tipo: 'image/png', dados: png, url: 'https://anexos.zdusercontent.com/tela.png' },
    'https://empresa.zendesk.com/attachments/roteiro.html': { tipo: 'text/html; charset=utf-8', texto: html },
    'https://empresa.zendesk.com/attachments/log.txt': { tipo: 'application/octet-stream', texto: 'linha 1\nlinha 2', nome: 'log.txt' },
    'https://empresa.zendesk.com/attachments/planilha.xlsx': { tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', dados: new Uint8Array([0x50, 0x4b, 0, 0]) },
  });
  await assert.rejects(callBrowserTool(driver, grant({ sites: ['empresa.zendesk.com'] }), 'anexo', { url: '/attachments/token/abc/?name=tela.png' }), /anexos\.zdusercontent\.com está fora/, 'o destino do redirecionamento também precisa estar na lista');
  const g = grant({ sites: ['empresa.zendesk.com', 'zdusercontent.com'] });

  const img = await callBrowserTool(driver, g, 'anexo', { url: '/attachments/token/abc/?name=tela.png' });
  assert.equal(img.content[0]!.type, 'image');
  assert.match((img.content[1] as { text: string }).text, /redirecionado para anexos\.zdusercontent\.com/);

  const pagina = await callBrowserTool(driver, g, 'anexo', { url: 'https://empresa.zendesk.com/attachments/roteiro.html' });
  const texto = (pagina.content[0] as { text: string }).text;
  assert.match(texto, /Roteiro\nPasso 1 & 2\n\[imagem 1\]\nA \| B \|/);
  assert.doesNotMatch(texto, /alert|p\{\}/);
  assert.equal(pagina.content[1]?.type, 'image');

  const log = await callBrowserTool(driver, g, 'anexo', { url: '/attachments/log.txt' });
  assert.match((log.content[0] as { text: string }).text, /text\/plain[\s\S]*linha 1\nlinha 2/);

  const bin = await callBrowserTool(driver, g, 'anexo', { url: '/attachments/planilha.xlsx' });
  assert.match((bin.content[0] as { text: string }).text, /Arquivo binário[\s\S]*não pode baixar/);
  const binComBaixar = await callBrowserTool(driver, { ...g, cwd: '.', aprovar: async () => false }, 'anexo', { url: '/attachments/planilha.xlsx' });
  assert.match((binComBaixar.content[0] as { text: string }).text, /use baixar/);

  await assert.rejects(callBrowserTool(driver, g, 'anexo', { url: 'https://golpe.io/x.png' }), /fora dos sites liberados/);
});

test('ferramentas: baixar pede aprovação, grava dentro da pasta da conversa e não sobrescreve', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'cardume-baixar-'));
  try {
    const tabs = [minha(1, 'https://empresa.zendesk.com/agent')];
    const { driver } = fakeDriver(tabs, {
      'https://empresa.zendesk.com/a/1': { tipo: 'text/csv', texto: 'a;b\n1;2', nome: 'relatório:junho.csv' },
    });
    const pedidos: string[] = [];
    let resposta = false;
    const g = grant({ cwd: pasta, aprovar: async (texto, onde) => { pedidos.push(`${texto} @ ${onde}`); return resposta; } });

    await assert.rejects(callBrowserTool(driver, g, 'baixar', { url: '/a/1' }), /não aprovou/);
    assert.match(pedidos[0]!, /^Baixar relatório_junho\.csv \(7 bytes\) de empresa\.zendesk\.com para downloads[\\/]relatório_junho\.csv @ /);
    assert.deepEqual(readdirSync(pasta), [], 'nada gravado sem aprovação');

    resposta = true;
    const r = await callBrowserTool(driver, g, 'baixar', { url: '/a/1' });
    assert.match((r.content[0] as { text: string }).text, /Gravado em .*relatório_junho\.csv/);
    assert.equal(readFileSync(join(pasta, 'downloads', 'relatório_junho.csv'), 'utf8'), 'a;b\n1;2');
    await callBrowserTool(driver, g, 'baixar', { url: '/a/1' });
    assert.ok(readdirSync(join(pasta, 'downloads')).includes('relatório_junho (2).csv'));

    await assert.rejects(callBrowserTool(driver, g, 'baixar', { url: '/a/1', pasta: '../fora' }), /dentro da pasta da conversa/);
    await assert.rejects(callBrowserTool(driver, grant({ cwd: pasta }), 'baixar', { url: '/a/1' }), /não liberada/);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test('anexos: HTML vira texto, nomes de arquivo seguros e Content-Disposition', () => {
  const h = htmlToText('<p>Ol&aacute; &#8212; &lt;b&gt;</p><ul><li>um</li><li>dois</li></ul><!-- x -->');
  assert.equal(h.texto, 'Olá \u2014 <b>\n- um\n- dois');
  assert.equal(htmlToText('<p>A&ccedil;&atilde;o &Eacute; &nbsp;&#x41;</p>').texto, 'Ação É A');
  assert.equal(safeFileName('../../etc/passwd', 'https://a/x'), '.._.._etc_passwd'.replace(/^\.+/, ''));
  assert.equal(safeFileName(undefined, 'https://a.com/files/Relat%C3%B3rio%20final.pdf'), 'Relatório final.pdf');
  assert.equal(safeFileName('CON', 'https://a/x'), 'arquivo-CON');
  assert.equal(safeFileName('   ', 'https://a.com/'), 'arquivo');
  assert.equal(dispositionName(`attachment; filename="tela.png"`), 'tela.png');
  assert.equal(dispositionName(`attachment; filename=log.txt; size=10`), 'log.txt');
  assert.equal(dispositionName(`attachment; filename="x.csv"; filename*=UTF-8''relat%C3%B3rio.csv`), 'relatório.csv');
  assert.equal(dispositionName(null), undefined);
});
