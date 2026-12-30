// Servidor do hub de agentes e de skills: API JSON sobre node:http, dados em SQLite (HubStore).
// As rotas de agentes (/api/agentes) e de skills (/api/skills) são as mesmas, montadas duas vezes com o tipo.
// Processo à parte do app (roda com `npm run hub` ou `node scripts/hub.ts`), para poder ir a um servidor do time sem mudar nada.
//
// Identidade: cada pessoa tem um token, criado por quem cuida do servidor (`npm run hub -- pessoa criar`), e quem ela é sai dele.
// Num hub só desta máquina, sem ninguém cadastrado, vale o que o app declara nos cabeçalhos (para testar). Fora do loopback o
// servidor não sobe sem pessoas cadastradas, e a partir da primeira cadastrada os cabeçalhos não valem mais em lugar nenhum.

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { packageMeta } from '../core/hub.ts';
import { HubError, HubStore, type Usuario } from './store.ts';
import {
  HUB_HEADER_NOME, HUB_HEADER_USUARIO, HUB_LIMITES, HUB_NOME_RE, HUB_PROTOCOLO, HUB_ROTA, HUB_TIPOS, packageProblems, scanSecrets,
  type HubAgentMeta, type HubFile, type HubHealth, type HubItemQuery, type HubOrdem, type HubPublishInput, type HubSkillMeta, type HubTipo,
} from '../shared/hub.ts';

export interface HubServerOptions {
  /** Pasta dos dados (hub.db). */
  dados: string;
  porta?: number;
  /** Endereço de escuta; padrão só esta máquina. */
  host?: string;
  /** Token compartilhado, só para um hub local sem pessoas cadastradas. Com pessoas, o token de cada uma é que vale. */
  token?: string;
  /** Tetos por minuto: pedidos e gravações de cada pessoa, e tokens errados de cada endereço. */
  porMinuto?: Partial<typeof POR_MINUTO>;
  /** Linha de log por pedido (sem corpo nem cabeçalhos). */
  log?: (linha: string) => void;
  agora?: () => number;
}

export interface HubServer {
  server: Server;
  store: HubStore;
  url: string;
  close(): Promise<void>;
}

const POR_MINUTO = { pedidos: 600, gravacoes: 60, falhas: 20 };

const ORDENS: HubOrdem[] = ['em-alta', 'nota', 'instalacoes', 'recentes'];

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function header(req: IncomingMessage, nome: string): string {
  const v = req.headers[nome];
  const s = Array.isArray(v) ? v[0] ?? '' : v ?? '';
  try {
    return decodeURIComponent(s).trim();
  } catch {
    return '';
  }
}

/** Identidade declarada pelo app nos cabeçalhos: só num hub local sem pessoas cadastradas. */
function declared(req: IncomingMessage): Usuario | undefined {
  const login = header(req, HUB_HEADER_USUARIO).slice(0, 120);
  if (!login) return undefined;
  const nome = header(req, HUB_HEADER_NOME).slice(0, 80) || login.split(/[\\/]/).pop()!;
  return { login, nome };
}

const bearer = (req: IncomingMessage): string => /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization ?? '').trim())?.[1] ?? '';

function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Endereço de escuta que só esta máquina alcança? */
export function isLoopback(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '::1' || (isIP(h) === 4 && h.startsWith('127.'));
}

/** Janela de um minuto por chave. Devolve falso quando passou do teto. */
function limiter(agora: () => number) {
  const janelas = new Map<string, { desde: number; n: number }>();
  const atual = (chave: string) => {
    const j = janelas.get(chave);
    return j && agora() - j.desde < 60_000 ? j : undefined;
  };
  return {
    cheio: (chave: string, teto: number) => (atual(chave)?.n ?? 0) >= teto,
    conta: (chave: string) => {
      const j = atual(chave);
      if (j) j.n++;
      else {
        if (janelas.size > 5_000) for (const [k, v] of janelas) if (agora() - v.desde >= 60_000) janelas.delete(k);
        janelas.set(chave, { desde: agora(), n: 1 });
      }
    },
  };
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const c of req) {
    total += (c as Buffer).length;
    if (total > HUB_LIMITES.corpoBytes) throw new HubError(413, 'Pedido grande demais.');
    chunks.push(c as Buffer);
  }
  if (!total) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HubError(400, 'JSON inválido.');
  }
}

/** Nome da skill como está no SKILL.md (maiúsculas e pontos valem; a chave no hub sai dele). */
const SKILL_NOME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

/**
 * O que o hub mostra do item sai do pacote (`packageMeta`): do que o app declara valem só o nome, conferido com o arquivo,
 * e o grupo de uma skill. Assim um agente não esconde da vitrine o que pede (navegador, Chrome, skills).
 */
function metaOf(tipo: HubTipo, declarado: unknown, arquivos: HubFile[]): HubAgentMeta | HubSkillMeta {
  const m = (declarado && typeof declarado === 'object' ? declarado : {}) as Record<string, unknown>;
  const nome = text(m.nome, 80);
  if (tipo === 'skill' ? !SKILL_NOME_RE.test(nome) : !HUB_NOME_RE.test(nome)) throw new HubError(400, `Nome de ${tipo} inválido.`);
  const problemas = packageProblems(arquivos, nome, tipo);
  if (problemas.length) throw new HubError(400, `Pacote recusado: ${problemas.slice(0, 4).join('; ')}`);
  try {
    const meta = packageMeta(arquivos, nome, tipo);
    return tipo === 'skill' && text(m.grupo, 40) ? { ...meta, grupo: text(m.grupo, 40) } : meta;
  } catch (err) {
    throw new HubError(400, (err as Error).message);
  }
}

/** Segredo em qualquer texto publicado é recusado aqui também: o app já confere, mas o servidor não depende dele. */
function refuseSecrets(textos: HubFile[]): void {
  const achado = scanSecrets(textos).find((h) => h.tipo === 'segredo');
  if (achado) throw new HubError(400, `${achado.caminho}, linha ${achado.linha}: parece ${achado.rotulo}. Tire antes de publicar.`);
}

function cleanPublish(tipo: HubTipo, v: unknown): HubPublishInput {
  const b = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const arquivos = (Array.isArray(b.arquivos) ? b.arquivos : []) as HubFile[];
  const meta = metaOf(tipo, b.meta, arquivos);
  const resumo = text(b.resumo, HUB_LIMITES.resumo);
  if (!resumo) throw new HubError(400, `Escreva um resumo de uma linha do que ${tipo === 'skill' ? 'a skill' : 'o agente'} faz.`);
  const tags = Array.isArray(b.tags)
    ? [...new Set(b.tags.map((t) => text(t, HUB_LIMITES.tag).toLowerCase()).filter(Boolean))].slice(0, HUB_LIMITES.tags)
    : [];
  refuseSecrets([...arquivos, ...(['resumo', 'sobre', 'notas'] as const).map((k) => ({ caminho: k, conteudo: text(b[k], HUB_LIMITES.sobre) }))]);
  return {
    produto: text(b.produto, 60),
    meta,
    resumo,
    ...(text(b.sobre, HUB_LIMITES.sobre) ? { sobre: text(b.sobre, HUB_LIMITES.sobre) } : {}),
    tags,
    ...(text(b.notas, HUB_LIMITES.notas) ? { notas: text(b.notas, HUB_LIMITES.notas) } : {}),
    arquivos: arquivos.map((f) => ({ caminho: f.caminho, conteudo: f.conteudo })),
  };
}

const intOf = (v: unknown): number | undefined => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

type Handler = (req: IncomingMessage, params: string[], url: URL) => unknown;

export async function startHubServer(opts: HubServerOptions): Promise<HubServer> {
  const store = new HubStore(join(opts.dados, 'hub.db'), opts.agora);
  const escuta = opts.host ?? '127.0.0.1';
  if (!isLoopback(escuta) && !store.hasPeople()) {
    store.close();
    throw new Error(`Escutando em ${escuta}, o hub fica aberto para a rede: cadastre antes quem pode usar, com um token para cada pessoa (npm run hub -- pessoa criar <login> "<nome>").`);
  }
  const tetos = { ...POR_MINUTO, ...opts.porMinuto };
  const uso = limiter(opts.agora ?? Date.now);
  const quem = new WeakMap<IncomingMessage, Usuario>();
  const identify = (req: IncomingMessage) => quem.get(req);
  const requireUser = (req: IncomingMessage): Usuario => {
    const u = identify(req);
    if (!u) throw new HubError(401, 'Identifique-se: o Cardume manda o usuário desta máquina em cada pedido.');
    return u;
  };

  /** Confere o acesso e descobre quem pede. Ponto único: um SSO entra trocando só esta função. */
  const authenticate = (req: IncomingMessage): Usuario | undefined => {
    const ip = req.socket.remoteAddress ?? '?';
    const recusa = (msg: string): never => {
      // Só quem erra é barrado: atrás de um proxy todos chegam do mesmo endereço, e um token certo passa sempre.
      if (uso.cheio(`falha:${ip}`, tetos.falhas)) throw new HubError(429, 'Tentativas demais com token errado. Espere um minuto.');
      uso.conta(`falha:${ip}`);
      throw new HubError(401, msg);
    };
    if (store.hasPeople()) return store.personOf(bearer(req)) ?? recusa('Token do hub ausente ou errado. Peça o seu a quem cuida do servidor.');
    // Daqui para baixo a identidade é só declarada: nada que venha de fora desta máquina passa.
    if (req.headers['x-forwarded-for'] || req.headers.forwarded || req.headers['x-real-ip'] || !isLoopback(ip.replace(/^::ffff:/, ''))) {
      throw new HubError(403, 'Este hub só atende esta máquina. Para abrir ao time, cadastre as pessoas (npm run hub -- pessoa criar).');
    }
    if (!isLoopback((req.headers.host ?? '').replace(/:\d+$/, ''))) throw new HubError(403, 'Endereço não aceito.');
    if (opts.token && !sameToken(bearer(req), opts.token)) return recusa('Token do hub ausente ou errado.');
    return declared(req);
  };
  const rotas: [string, RegExp, Handler][] = [
    ['GET', /^\/api\/saude$/, (req): HubHealth => {
      const u = identify(req);
      return { ok: true, nome: 'Cardume Hub', protocolo: HUB_PROTOCOLO, ...store.counts(), token: store.hasPeople() || !!opts.token, porPessoa: store.hasPeople(), ...(u ? { voce: u.nome } : {}) };
    }],
    ['GET', /^\/api\/produtos$/, () => store.products()],
    ['POST', /^\/api\/produtos$/, async (req) => {
      const u = requireUser(req);
      const b = (await readBody(req)) as Record<string, unknown>;
      const nome = text(b.nome, HUB_LIMITES.produtoNome);
      if (!nome) throw new HubError(400, 'Dê um nome à pasta do produto.');
      return store.createProduct(u, nome, text(b.descricao, HUB_LIMITES.produtoDescricao));
    }],
    ['GET', /^\/api\/destaques$/, (_req, _p, url) => store.highlights(url.searchParams.get('tipo') === 'skill' ? 'skill' : 'agente')],
    ['DELETE', /^\/api\/comentarios\/([^/]+)$/, (req, [cid]) => { store.deleteComment(requireUser(req), cid!); return { ok: true }; }],
  ];
  // As mesmas rotas para agentes e skills; um id do outro tipo na rota responde 404.
  for (const tipo of HUB_TIPOS) {
    const base = `\\/api\\/${HUB_ROTA[tipo]}`;
    const re = (resto = '') => new RegExp(`^${base}${resto}$`);
    rotas.push(
      ['GET', re(), (req, _p, url) => {
        const s = url.searchParams;
        const ordem = s.get('ordem') as HubOrdem | null;
        const motor = s.get('motor');
        const q: HubItemQuery = {
          ...(s.get('produto') ? { produto: s.get('produto')! } : {}),
          ...(s.get('q') ? { q: s.get('q')!.slice(0, 120) } : {}),
          ...(ordem && ORDENS.includes(ordem) ? { ordem } : {}),
          ...(tipo === 'agente' && (motor === 'claude' || motor === 'codex') ? { motor } : {}),
          ...(s.get('autor') ? { autor: s.get('autor') === 'eu' ? store.publicId(requireUser(req).login) : s.get('autor')! } : {}),
          ...(intOf(s.get('limite')) ? { limite: intOf(s.get('limite'))! } : {}),
        };
        return store.items(tipo, q);
      }],
      ['POST', re(), async (req) => {
        const u = requireUser(req);
        return store.publish(u, tipo, cleanPublish(tipo, await readBody(req)));
      }],
      ['GET', re('\\/([^/]+)'), (req, [id]) => store.item(id!, identify(req), tipo)],
      ['DELETE', re('\\/([^/]+)'), (req, [id]) => { store.unpublish(requireUser(req), id!, tipo); return { ok: true }; }],
      ['GET', re('\\/([^/]+)\\/pacote'), (_req, [id], url) => store.files(id!, intOf(url.searchParams.get('versao')), tipo)],
      ['POST', re('\\/([^/]+)\\/instalacoes'), async (req, [id]) => {
        const u = requireUser(req);
        const b = (await readBody(req)) as Record<string, unknown>;
        const versao = intOf(b.versao);
        if (!versao) throw new HubError(400, 'Versão inválida.');
        store.install(u, id!, versao, tipo);
        return { ok: true };
      }],
      ['PUT', re('\\/([^/]+)\\/avaliacao'), async (req, [id]) => {
        const u = requireUser(req);
        const b = (await readBody(req)) as Record<string, unknown>;
        const nota = Number(b.nota);
        if (!Number.isInteger(nota) || nota < 0 || nota > 5) throw new HubError(400, 'A nota vai de 1 a 5 (0 tira a sua).');
        return store.rate(u, id!, nota, tipo);
      }],
      ['GET', re('\\/([^/]+)\\/comentarios'), (req, [id]) => store.comments(id!, identify(req), tipo)],
      ['POST', re('\\/([^/]+)\\/comentarios'), async (req, [id]) => {
        const u = requireUser(req);
        const b = (await readBody(req)) as Record<string, unknown>;
        const texto = text(b.texto, HUB_LIMITES.comentario);
        if (!texto) throw new HubError(400, 'Escreva o comentário.');
        refuseSecrets([{ caminho: 'comentário', conteudo: texto }]);
        return store.comment(u, id!, texto, text(b.respostaA, 64) || undefined, intOf(b.versao), tipo);
      }],
    );
  }

  const send = (res: ServerResponse, status: number, corpo: unknown) => {
    const data = JSON.stringify(corpo);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(data);
  };

  const server = createServer(async (req, res) => {
    const inicio = Date.now();
    let status = 500;
    try {
      // Página de um navegador não fala com o hub: o app chama do processo principal, sem Origin.
      if (req.headers.origin) throw new HubError(403, 'Pedido de navegador recusado.');
      const u = authenticate(req);
      if (u) quem.set(req, u);
      const chave = u?.login.toLowerCase() ?? req.socket.remoteAddress ?? '?';
      const grava = req.method !== 'GET';
      if (uso.cheio(`pedido:${chave}`, tetos.pedidos) || (grava && uso.cheio(`grava:${chave}`, tetos.gravacoes))) throw new HubError(429, 'Pedidos demais em pouco tempo. Espere um minuto.');
      uso.conta(`pedido:${chave}`);
      if (grava) uso.conta(`grava:${chave}`);
      const url = new URL(req.url ?? '/', 'http://hub.local');
      const caminho = url.pathname.replace(/\/+$/, '') || '/';
      let achou = false;
      for (const [metodo, re, fn] of rotas) {
        const m = re.exec(caminho);
        if (!m) continue;
        achou = true;
        if (metodo !== req.method) continue;
        const params = m.slice(1).map((x) => {
          try {
            return decodeURIComponent(x);
          } catch {
            throw new HubError(400, 'Endereço inválido.');
          }
        });
        const corpo = await fn(req, params, url);
        status = req.method === 'POST' && /\/api\/(agentes|skills|produtos)$/.test(caminho) ? 201 : 200;
        send(res, status, corpo);
        return;
      }
      throw new HubError(achou ? 405 : 404, achou ? 'Método não aceito.' : 'Endereço desconhecido.');
    } catch (err) {
      status = err instanceof HubError ? err.status : 500;
      send(res, status, { erro: err instanceof HubError ? err.message : 'Erro interno do hub.' });
      if (!(err instanceof HubError)) opts.log?.(`[hub] erro: ${(err as Error).stack ?? err}`);
    } finally {
      opts.log?.(`[hub] ${req.method} ${(req.url ?? '').split('?')[0]} ${status} ${Date.now() - inicio}ms`);
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.porta ?? 0, escuta, () => {
      const addr = server.address();
      const porta = typeof addr === 'object' && addr ? addr.port : opts.porta;
      const host = escuta === '0.0.0.0' || escuta === '::' ? '127.0.0.1' : escuta.includes(':') ? `[${escuta}]` : escuta;
      resolve({
        server,
        store,
        url: `http://${host}:${porta}`,
        close: () => new Promise<void>((ok) => {
          server.close(() => { store.close(); ok(); });
          server.closeAllConnections();
        }),
      });
    });
  });
}
