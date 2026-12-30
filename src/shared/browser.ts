// Navegador embutido: tipos compartilhados com a interface e regras puras (sites liberados, barra de endereço).
// O navegador mora no processo principal (src/main/browser.ts); os agentes o usam por um servidor MCP local.

/** `navegador:` no frontmatter do agente. Sem `sites`, qualquer endereço http(s) da internet, com aprovação a cada ação. */
export interface AgentBrowser {
  /** Sites que o agente pode abrir (o domínio vale também para os subdomínios). Lista vazia: nenhum site. */
  sites?: string[];
  /** leitura: o agente só abre e lê páginas (sem clicar, digitar, requisições nem downloads), qualquer que seja o nível da máquina. */
  modo?: 'leitura';
  /** O que estava em `navegador:` e não foi entendido (site inválido, chave desconhecida). Só restringe; serve para avisar. */
  invalidos?: string[];
}

/**
 * Consulta POST liberada nesta máquina (ajuste local do Navegador, nunca no frontmatter):
 * `_msearch` do Grafana, WIQL do Azure DevOps... Endereço sem query string na regra (na consulta, só os
 * parâmetros de `QUERY_SAFE_PARAMS`); `*` vale um trecho do caminho.
 */
export interface BrowserQueryRule {
  /** https://grafana.empresa.com/api/ds/query */
  url: string;
  nome?: string;
}

/** Regras do navegador para os agentes, nos ajustes desta máquina. */
export interface BrowserAgentRules {
  /** Consultas POST (só leitura) que os agentes podem fazer com a sessão do usuário. */
  consultas: BrowserQueryRule[];
  /** Endereços internos (localhost, IP privado, intranet) que os agentes podem abrir nesta máquina. */
  internos: string[];
  /** Agentes podem baixar arquivos (com aprovação na conversa). */
  baixar: boolean;
  /** Mascara CPF, CNPJ, PIS, e-mails e tokens no texto que o navegador devolve aos agentes. */
  mascarar: boolean;
}

export const DEFAULT_BROWSER_RULES: BrowserAgentRules = { consultas: [], internos: [], baixar: true, mascarar: false };

/** Caminhos comuns de consulta só leitura, para a tela de ajustes oferecer (o endereço do servidor é de quem usa). */
export const QUERY_PRESETS: { nome: string; caminho: string; dica: string }[] = [
  { nome: 'Grafana: consulta', caminho: '/api/ds/query', dica: 'Consulta de painéis do Grafana 8 em diante.' },
  { nome: 'Grafana: _msearch', caminho: '/api/datasources/proxy/*/_msearch', dica: 'Proxy de fonte Elasticsearch do Grafana 7.' },
  { nome: 'Azure DevOps: WIQL', caminho: '/*/*/_apis/wit/wiql', dica: 'Consulta de itens de trabalho (organização/projeto).' },
];

const CURINGA = '__curinga__';

/** Normaliza uma regra digitada; undefined se não for um endereço http(s) sem query string. */
export function normalizeQueryRule(r: { url?: unknown; nome?: unknown }): BrowserQueryRule | undefined {
  const bruto = typeof r.url === 'string' ? r.url.trim() : '';
  if (!/^https?:\/\//i.test(bruto)) return undefined;
  let u: URL;
  try {
    u = new URL(bruto.replace(/\*/g, CURINGA));
  } catch {
    return undefined;
  }
  if (u.search || u.hash || u.username || u.password) return undefined;
  const caminho = u.pathname.split(CURINGA).join('*').replace(/\/+$/, '');
  if (!caminho || caminho.split('/').some((p) => p.includes('*') && p !== '*')) return undefined;
  const nome = typeof r.nome === 'string' && r.nome.trim() ? r.nome.trim().slice(0, 60) : undefined;
  return { url: `${u.origin}${caminho}`, ...(nome ? { nome } : {}) };
}

/**
 * Parâmetros de query string que só ajustam a leitura (versão da API, índices ausentes, contagem total) e podem
 * acompanhar uma consulta liberada. Qualquer outro parâmetro faz a consulta ser recusada.
 */
export const QUERY_SAFE_PARAMS = new Set([
  'api-version', 'ignore_unavailable', 'allow_no_indices', 'expand_wildcards', 'track_total_hits', 'typed_keys',
  'rest_total_hits_as_int', 'max_concurrent_shard_requests', 'ds_type', 'compress', 'timeout',
]);

/** A URL é uma das consultas liberadas? Mesma origem, mesmo caminho (com `*` valendo um trecho), só parâmetros de leitura. */
export function queryAllowed(url: string, regras: BrowserQueryRule[]): BrowserQueryRule | undefined {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return undefined;
  }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password) return undefined;
  if ([...u.searchParams.keys()].some((k) => !QUERY_SAFE_PARAMS.has(k.toLowerCase()))) return undefined;
  const dec = (p: string) => { try { return decodeURIComponent(p); } catch { return p; } };
  const partes = u.pathname.replace(/\/+$/, '').split('/').map(dec);
  return regras.find((r) => {
    const n = normalizeQueryRule(r);
    if (!n) return false;
    const alvo = new URL(n.url.replace(/\*/g, CURINGA));
    if (alvo.origin !== u.origin) return false;
    const esperado = alvo.pathname.split('/').map((p) => (p === CURINGA ? '*' : dec(p)));
    return esperado.length === partes.length && esperado.every((p, i) => (p === '*' ? !!partes[i] && partes[i] !== '..' && partes[i] !== '.' : partes[i] === p));
  });
}

export function cleanBrowserRules(v: unknown): BrowserAgentRules {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const lista = Array.isArray(o.consultas) ? o.consultas : [];
  const consultas: BrowserQueryRule[] = [];
  for (const r of lista) {
    const n = r && typeof r === 'object' ? normalizeQueryRule(r as Record<string, unknown>) : undefined;
    if (n && !consultas.some((c) => c.url === n.url)) consultas.push(n);
  }
  const internos = (Array.isArray(o.internos) ? o.internos : []).map((x) => (typeof x === 'string' ? normalizeSite(x) : undefined)).filter((x): x is string => !!x);
  return {
    consultas: consultas.slice(0, 40),
    internos: [...new Set(internos)].slice(0, 40),
    baixar: typeof o.baixar === 'boolean' ? o.baixar : DEFAULT_BROWSER_RULES.baixar,
    mascarar: typeof o.mascarar === 'boolean' ? o.mascarar : DEFAULT_BROWSER_RULES.mascarar,
  };
}

export interface BrowserTab {
  id: number;
  url: string;
  titulo: string;
  favicon?: string;
  carregando: boolean;
  podeVoltar: boolean;
  podeAvancar: boolean;
  /** Erro da última navegação (sem conexão, endereço inválido...) e o endereço que falhou. */
  erro?: string;
  falhou?: string;
  /** Conversa cujo agente abriu ou usou a aba por último. */
  chatId?: string;
  agente?: string;
}

/** Um agente com acesso ao navegador agora (enquanto o turno roda). */
export interface BrowserAgentUse {
  /** Identificador do acesso (não é o token). */
  id: string;
  chatId: string;
  agente: string;
  abaId?: number;
  /** Última ação, para a interface ("Lendo a página"). */
  acao?: string;
  detalhe?: string;
  em: number;
  /** Só leitura: sem clicar, digitar nem teclas. */
  leitura: boolean;
  sites?: string[];
}

export interface BrowserFavorite {
  url: string;
  titulo: string;
}

export interface BrowserState {
  abas: BrowserTab[];
  ativa?: number;
  agentes: BrowserAgentUse[];
  favoritos: BrowserFavorite[];
  /** A aba visível acompanha a aba onde o agente está mexendo. */
  seguir: boolean;
  /** Regras para os agentes nesta máquina (consultas POST, downloads, máscara). */
  regras?: BrowserAgentRules;
}

/** Atividade de um agente, para a interface abrir o painel na conversa certa. */
export interface BrowserActivity {
  chatId: string;
  agente: string;
  abaId?: number;
  acao: string;
  detalhe?: string;
}

/** Área da tela onde a página aparece (px do conteúdo da janela). */
export interface BrowserBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

const HOST_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Terminações comuns: sozinhas, liberariam meio mundo. Uma que falte aqui só casa com o host exato (ver `inSite`). */
const TLD_RE = /^([a-z]{2}|com|net|org|info|biz|gov|edu|mil|int|dev|app|cloud|online|site|tech|store|shop|xyz|page)$/;
/** `com.br`, `co.uk`, `gov.pt`... */
const SUFIXO_PAIS_RE = /^(com?|net|org|gov|gob|edu|ac|mil|ind|adv|eng|inf|jus|leg|blog|or|ne|go)\.[a-z]{2}$/;
/** Hospedagens em que cada subdomínio é de um dono diferente. */
const HOSPEDAGENS = new Set([
  'github.io', 'gitlab.io', 'vercel.app', 'netlify.app', 'pages.dev', 'workers.dev', 'web.app', 'firebaseapp.com', 'herokuapp.com', 'onrender.com',
  'azurewebsites.net', 'cloudfront.net', 'amazonaws.com', 'blogspot.com', 'wordpress.com', 'ngrok.io', 'ngrok.app', 'ngrok-free.app', 'trycloudflare.com',
]);

/**
 * `empresa.zendesk.com`, `https://empresa.zendesk.com/agent`, `*.zendesk.com` viram o domínio, em minúsculas.
 * undefined se não for um domínio ou se for amplo demais (`com`, `com.br`, `github.io`).
 */
export function normalizeSite(v: string): string | undefined {
  let s = v.trim().toLowerCase();
  if (!s) return undefined;
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/^\*\./, '').replace(/^\.+/, '');
  s = s.split(/[/?#]/)[0]!.replace(/:\d+$/, '').replace(/\.+$/, '');
  if (!HOST_RE.test(s) || TLD_RE.test(s) || SUFIXO_PAIS_RE.test(s) || HOSPEDAGENS.has(s)) return undefined;
  return s;
}

/**
 * `navegador: sim` (qualquer site) ou `navegador: { sites: [empresa.zendesk.com] }`.
 * `navegador: nao` (ou valor desconhecido) desliga. Falha fechada: site inválido não entra, lista em que nada
 * sobra vale "nenhum site", chave desconhecida (`site:`) também, e um `modo` que não existe vale leitura.
 */
export function parseAgentBrowser(v: unknown): AgentBrowser | undefined {
  if (v === true || (typeof v === 'string' && /^(sim|true|yes|on)$/i.test(v.trim()))) return {};
  if (typeof v === 'string' && /^leitura$/i.test(v.trim())) return { modo: 'leitura' };
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const invalidos = Array.isArray(o.invalidos) ? o.invalidos.map(String) : [];
  const estranhas = Object.keys(o).filter((k) => k !== 'sites' && k !== 'modo' && k !== 'invalidos');
  invalidos.push(...estranhas.map((k) => `${k}:`));
  const temLista = o.sites !== undefined || estranhas.length > 0;
  const lista = Array.isArray(o.sites) ? o.sites : o.sites != null ? String(o.sites).split(',') : [];
  const sites: string[] = [];
  for (const x of lista) {
    const site = typeof x === 'string' ? normalizeSite(x) : undefined;
    if (!site) invalidos.push(String(x).slice(0, 80));
    else if (!sites.includes(site)) sites.push(site);
  }
  const temModo = o.modo !== undefined && o.modo !== null;
  if (temModo && !(typeof o.modo === 'string' && /^leitura$/i.test(o.modo.trim()))) invalidos.push(`modo: ${String(o.modo).slice(0, 40)}`);
  return {
    ...(temLista ? { sites: sites.slice(0, 30) } : {}),
    ...(temModo ? { modo: 'leitura' as const } : {}),
    ...(invalidos.length ? { invalidos: [...new Set(invalidos)] } : {}),
  };
}

/** Linha do frontmatter (`navegador: sim`, `navegador: leitura` ou com a lista de sites; lista vazia fica `sites: []`). */
export function agentBrowserYaml(b: AgentBrowser): string {
  if (!b.sites) return b.modo === 'leitura' ? 'navegador: leitura' : 'navegador: sim';
  const sites = b.sites.map(normalizeSite).filter((x): x is string => !!x);
  return `navegador: { ${b.modo === 'leitura' ? 'modo: leitura, ' : ''}sites: [${sites.join(', ')}] }`;
}

const hostname = (u: URL) => u.hostname.toLowerCase().replace(/\.$/, '');
/** O host é o site ou um subdomínio dele. Nome de um trecho só (`jira`) vale só ele mesmo. */
const inSite = (host: string, s: string) => host === s || (s.includes('.') && host.endsWith(`.${s}`));

/** Endereço http(s) e, com lista, de um dos sites (ou subdomínio deles). Lista vazia: nenhum. */
export function siteAllowed(url: string, sites?: string[]): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  return !sites || sites.some((s) => inSite(hostname(u), s));
}

/** IP que não é da internet: loopback, rede privada, link-local, CGNAT, multicast e reservados (IPv4 e IPv6). */
export function isPrivateIp(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v);
  if (m) {
    const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0 && c === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (!v.includes(':')) return false;
  // Fora de 2000::/3 nada é da internet: ::1, ::ffff:127.0.0.1, 64:ff9b::, fc00::/7, fe80::/10, ff00::/8.
  if (!/^[23][0-9a-f]{3}:/.test(v)) return true;
  // 6to4 (2002:) e Teredo (2001:0:) levam um IPv4 dentro.
  return /^2002:/.test(v) || /^2001:(0{0,4}:|:)/.test(v);
}

/** Nome que só existe na máquina ou na rede interna (sem consultar o DNS). */
function isInternalName(host: string): boolean {
  return !host.includes('.') || /\.(localhost|local|internal|intranet|lan|corp|home|home\.arpa|test)$/.test(host);
}

/** Endereço da própria máquina ou da rede interna, pelo nome ou pelo IP escrito nele. O DNS é conferido no processo principal. */
export function isInternalUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const h = hostname(u);
  // O URL já normaliza 127.1, 0x7f000001 e 2130706433 para 127.0.0.1.
  return h.startsWith('[') || /^\d+\.\d+\.\d+\.\d+$/.test(h) ? isPrivateIp(h) : isInternalName(h);
}

/** O endereço interno foi liberado nesta máquina (Regras dos agentes, ou servidor de uma consulta liberada)? */
export function internalAllowed(url: string, regras: Pick<BrowserAgentRules, 'internos' | 'consultas'>): boolean {
  try {
    const u = new URL(url);
    return regras.internos.some((s) => inSite(hostname(u), s))
      || regras.consultas.some((c) => { const n = normalizeQueryRule(c); return !!n && new URL(n.url.replace(/\*/g, CURINGA)).origin === u.origin; });
  } catch {
    return false;
  }
}

const ACAO = 'logout|logoff|log-out|signout|sign-out|sair|delete|destroy|remove|excluir|apagar|remover|deletar|unsubscribe|revoke|revogar|cancel|cancelar|approve|aprovar|confirm|confirmar|transfer|transferir|disable|desativar|purge';
const ACAO_RE = new RegExp(`^(${ACAO})(\\.[a-z]{2,5})?$`, 'i');

/**
 * Endereço que parece agir só de ser aberto (sair, apagar, confirmar). É uma pista, não uma garantia: um site pode mudar dados
 * num GET com qualquer nome. Reduz o acidente comum; quem limita de verdade é a lista de sites.
 */
export function looksLikeAction(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.pathname.split('/').some((p) => ACAO_RE.test(p))) return true;
  return [...u.searchParams].some(([k, v]) => ACAO_RE.test(k) || (/^(action|acao|act|cmd|do|op|method|_method|task)$/i.test(k) && ACAO_RE.test(v)));
}

/** Página em branco de uma aba nova (a interface mostra os favoritos no lugar). */
export const isBlank = (url: string) => !url || url === 'about:blank';

/**
 * O que foi digitado na barra de endereço: endereço completo, domínio (vira https) ou busca.
 * Só http e https: `javascript:`, `file:` e afins viram busca.
 */
export function addressToUrl(texto: string): string | undefined {
  const t = texto.trim();
  if (!t) return undefined;
  if (/^https?:\/\//i.test(t)) {
    try {
      return new URL(t).toString();
    } catch {
      return undefined;
    }
  }
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/.*)?$/i.test(t);
  const dominio = !/\s/.test(t) && /^[^/?#]+\.[a-z]{2,}(:\d+)?([/?#].*)?$/i.test(t) && !/^[a-z][a-z0-9+.-]*:/i.test(t.replace(/:\d+.*$/, ''));
  const ip = /^\d{1,3}(\.\d{1,3}){3}(:\d+)?([/?#].*)?$/.test(t);
  if (local || ip) return `http://${t}`;
  if (dominio) {
    try {
      return new URL(`https://${t}`).toString();
    } catch {
      return undefined;
    }
  }
  return `https://www.google.com/search?q=${encodeURIComponent(t)}`;
}

/** Domínio para mostrar (sem www.). */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
