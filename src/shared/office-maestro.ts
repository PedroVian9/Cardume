// Maestro: a conversa que cuida do escritório. Tipos e regras puras, usados pelo processo principal e pela interface.

import type { AgentKey } from './office.ts';

/** Dono das conversas do Maestro no banco (no lugar da pasta de um agente). */
export const MAESTRO_REPO = '@maestro';
export const MAESTRO_NOME = 'Maestro';

/** Onde a ação aconteceu: a planta vai até lá. */
export interface MaestroFoco {
  tela?: 'planta' | 'quadro' | 'daily' | 'equipes' | 'conversas' | 'jornal' | 'ajustes' | 'agenda' | 'workflows';
  agente?: AgentKey;
  /** Sala da planta. */
  sala?: string;
  /** Móvel da planta. */
  item?: string;
  tarefa?: string;
}

/** Uma coisa que o Maestro fez (ou mostrou). */
export interface MaestroAction {
  id: string;
  chatId: string;
  em: number;
  ferramenta: string;
  texto: string;
  foco?: MaestroFoco;
  /** Dá para voltar atrás (só enquanto o app está aberto). */
  desfaz?: boolean;
  desfeita?: boolean;
}

/** O que a pessoa tem na tela agora: "nesta sala", "este agente". */
export interface MaestroLook {
  tela?: string;
  sala?: string;
  agente?: AgentKey;
  /** O editor da planta está aberto: gravar por cima perderia as mudanças dela. */
  editando?: boolean;
}
export function cleanLookAt(v: unknown): MaestroLook {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const t = (k: string) => (typeof o[k] === 'string' && o[k] ? { [k]: String(o[k]).slice(0, 300) } : {});
  return { ...t('tela'), ...t('sala'), ...t('agente'), ...(o.editando === true ? { editando: true } : {}) };
}

/** Nome curto da ferramenta do Maestro (`mcp__cardume_ferramentas__criar_agente` vira `criar_agente`). */
export function maestroToolName(name: string): string | undefined {
  const n = /^mcp__cardume_ferramentas__(\w+)$/.exec(name)?.[1];
  return n && MAESTRO_VERB[n] ? n : undefined;
}
export const MAESTRO_VERB: Record<string, string> = {
  ver_escritorio: 'Olhando o escritório', ver_tarefa: 'Lendo a tarefa', mostrar: 'Mostrando na tela',
  criar_agente: 'Criando o agente', mudar_agente: 'Mudando o agente', criar_sala: 'Montando a sala', mudar_sala: 'Arrumando a sala', ligar_salas: 'Abrindo caminho', colocar_movel: 'Colocando o móvel',
  criar_tarefa: 'Criando a tarefa', mudar_tarefa: 'Mudando a tarefa', controlar_tarefa: 'Cuidando da tarefa', salvar_equipe: 'Montando a equipe', criar_workflow: 'Desenhando o workflow',
  criar_agendamento: 'Marcando na agenda', chamar_reuniao: 'Chamando a reunião', fazer_daily: 'Chamando a daily', ajustar: 'Mexendo nos ajustes', apagar: 'Apagando',
};

const simples = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Acha um item pelo que a pessoa (ou o modelo) escreveu: o id ou o nome igual; senão, o único que começa assim ou contém.
 * Nenhum ou mais de um: erro com as opções, para quem chamou corrigir.
 */
export function findNamed<T>(oque: string, lista: readonly T[], quer: unknown, nomes: (x: T) => (string | undefined)[], mostra: (x: T) => string): T {
  const q = String(quer ?? '').trim().replace(/^#/, '');
  if (!q) throw new Error(`Diga qual ${oque}.`);
  const exato = lista.filter((x) => nomes(x).some((n) => n === q));
  if (exato.length === 1) return exato[0]!;
  const s = simples(q);
  const de = (ok: (n: string) => boolean) => lista.filter((x) => nomes(x).some((n) => !!n && !!simples(n) && ok(simples(n))));
  for (const xs of s ? [de((n) => n === s), de((n) => n.startsWith(s)), de((n) => ` ${n} `.includes(` ${s} `)), de((n) => n.includes(s))] : []) {
    if (xs.length === 1) return xs[0]!;
    if (xs.length > 1) throw new Error(`Há mais de um resultado para "${q}" (${oque}): ${xs.slice(0, 8).map(mostra).join('; ')}. Use o id.`);
  }
  throw new Error(`Não achei "${q}" (${oque}). ${lista.length ? `Existe: ${lista.slice(0, 30).map(mostra).join('; ')}.` : 'Ainda não há nenhum.'}`);
}

/** Nome de arquivo a partir de um nome comum: "Ana Backend" vira "ana-backend". */
export const fileSlug = (nome: string): string => simples(nome).replace(/ /g, '-').slice(0, 60).replace(/-+$/, '');

const ACENTO: Record<string, string> = { escritorio: 'escritório', movel: 'móvel', reuniao: 'reunião' };
/** `colocar_movel` como se lê: "colocar móvel". */
export const maestroToolLabel = (nome: string): string => nome.split('_').map((p) => ACENTO[p] ?? p).join(' ');
