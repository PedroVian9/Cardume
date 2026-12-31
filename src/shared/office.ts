// Escritório virtual: tipos do contrato entre a interface e o processo principal, ajustes e regras puras.
// Nada do Node aqui. A planta (mobília, salas, caminhos) fica em office-layout.ts.

import type { Chat } from '../core/db.ts';
import type { EngineName } from '../engine/types.ts';
import type { OfficeLayout } from './office-layout.ts';
import type { MaestroAction, MaestroLook } from './office-maestro.ts';

// ---------------------------------------------------------------------------------- agentes

/** Identifica um agente: o mesmo nome pode existir em duas pastas. */
export type AgentKey = string;

const normPasta = (p?: string) => (p ?? '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
export const agentKey = (nome: string, pasta?: string): AgentKey => `${nome}|${normPasta(pasta)}`;
export const keyName = (k: AgentKey): string => k.slice(0, k.lastIndexOf('|') < 0 ? undefined : k.lastIndexOf('|'));
/** Quem conversa direto com o Claude Code, o Codex ou o Planejar aparece como visitante. */
export const guestKey = (nome: string): AgentKey => `${nome}|@visitante`;
export const isGuest = (k: AgentKey): boolean => k.endsWith('|@visitante');

export type OfficeActivity = 'pensando' | 'comando' | 'arquivo' | 'lendo' | 'busca' | 'web' | 'plano' | 'delegando' | 'ferramenta' | 'escrevendo';

export const ACTIVITY_LABEL: Record<OfficeActivity, string> = {
  pensando: 'Pensando', comando: 'Rodando um comando', arquivo: 'Editando arquivos', lendo: 'Lendo arquivos', busca: 'Procurando no código',
  web: 'Na web', plano: 'Organizando as tarefas', delegando: 'Falando com ajudantes', ferramenta: 'Usando uma ferramenta', escrevendo: 'Escrevendo a resposta',
};

/** O que a ferramenta do CLI quer dizer no escritório (nomes do Claude Code, do Codex e do Cardume). */
export function activityOf(tool: string): OfficeActivity {
  const t = tool.toLowerCase();
  if (/navegador|chrome|webfetch|websearch|web_search|browser/.test(t)) return 'web';
  if (/^(bash|powershell|bashoutput|killshell|shell|command|exec|local_shell)/.test(t) || t.includes('command')) return 'comando';
  if (/^(write|edit|multiedit|notebookedit|apply_patch|file_change|patch)/.test(t) || t.includes('filechange')) return 'arquivo';
  if (/^(grep|glob|ls|search|find|toolsearch)/.test(t)) return 'busca';
  if (/^(read|notebookread|view)/.test(t)) return 'lendo';
  if (/^(todowrite|task(create|update|list)|update_plan|exitplanmode)/.test(t)) return 'plano';
  if (/^(task|agent|sendmessage|spawn)/.test(t)) return 'delegando';
  return 'ferramenta';
}

export type OfficeMood = 'focado' | 'travado' | 'aliviado' | 'dormindo' | 'esperando';
export const MOOD_LABEL: Record<OfficeMood, string> = {
  focado: 'Focado há um bom tempo', travado: 'Travado: três erros seguidos', aliviado: 'Terminou uma tarefa longa', dormindo: 'Cochilando', esperando: 'Esperando você',
};

export type OfficeStatus = 'livre' | 'trabalhando' | 'esperando' | 'falhou';

export interface OfficeWait {
  tipo: 'aprovacao' | 'pergunta';
  chatId: string;
  /** Quantas conversas do agente esperam resposta. */
  n: number;
  desde: number;
}

export interface OfficeHelper {
  id: string;
  nome: string;
  tarefa?: string;
}

/** Estado vivo de um agente. Sem texto de mensagem, comando ou pergunta: isso só aparece na conversa e no PC do agente. */
export interface OfficeAgentLive {
  chave: AgentKey;
  estado: OfficeStatus;
  atividade?: OfficeActivity;
  chatId?: string;
  projetoId?: string;
  desde?: number;
  /** Conversas rodando agora. */
  rodando: number;
  /** Tarefas esperando a vez dele. */
  fila?: number;
  espera?: OfficeWait;
  ajudantes: OfficeHelper[];
  humor?: OfficeMood;
  /** Lista de tarefas do turno. */
  feitas?: number;
  total?: number;
  /** Nome do agendamento que abriu a conversa. */
  agenda?: string;
  /** Workflow em andamento (nome e passo). */
  workflow?: { nome: string; passo?: number; total?: number };
  ultimaAtividade: number;
}

// ---------------------------------------------------------------------------------- acontecimentos

export type OfficeEventKind =
  | 'inicio' | 'ok' | 'erro' | 'parou' | 'espera' | 'resposta' | 'ajudante' | 'agenda' | 'pedido' | 'entrega' | 'revisao'
  | 'tarefa' | 'projeto' | 'workflow' | 'recuperou' | 'reuniao' | 'daily' | 'torneio' | 'jornal' | 'torcida';

/** Linha do diário: tipo, quem, contagens e títulos do quadro. Nunca o texto de uma mensagem. */
export interface OfficeEvent {
  id: number;
  em: number;
  dia: string;
  tipo: OfficeEventKind;
  agente?: AgentKey;
  para?: AgentKey;
  /** Título de tarefa, reunião, agendamento, workflow ou projeto. */
  titulo?: string;
  /** Duração em ms (ok, erro), pontos (tarefa, projeto) ou contagem. Numa entrega, 0: era a parte de uma tarefa conjunta, não um pedido. */
  n?: number;
  /** Atividade que mais apareceu no turno. */
  atividade?: OfficeActivity;
}

// ---------------------------------------------------------------------------------- equipes

export interface OfficeTeam {
  id: string;
  nome: string;
  cor: string;
  proposito?: string;
  membros: AgentKey[];
  lider?: AgentKey;
  /** Quem pode pedir trabalho a esta equipe. */
  aceita: 'todos' | 'equipe';
  /** Pedidos entre agentes: sair sozinho ou esperar o seu OK. */
  autonomia: 'perguntar' | 'auto';
  /** Quem confere uma tarefa pronta. */
  revisao: 'ninguem' | 'colega' | 'voce';
  /** Turnos que o quadro e as conversas em grupo podem abrir por hora nesta equipe. */
  turnosHora: number;
  criadoEm: number;
}
export type OfficeTeamInput = Omit<OfficeTeam, 'id' | 'criadoEm'>;

export const TEAM_COLORS = ['#7c4dff', '#2f7fe6', '#17b3a3', '#22c377', '#efb428', '#e45206', '#e94741', '#df2986'];

// ---------------------------------------------------------------------------------- workflows

/** `fila`: é a vez dele, mas o agente está em outro trabalho. */
export type FlowStepState = 'falta' | 'fila' | 'fazendo' | 'espera' | 'feito' | 'pulado' | 'erro';
export const FLOW_STEP_LABEL: Record<FlowStepState, string> = { falta: 'A seguir', fila: 'Na fila', fazendo: 'Fazendo', espera: 'Espera você', feito: 'Pronto', pulado: 'Pulado', erro: 'Deu erro' };
/** Um passo de workflow e em que pé está. `oque` e `se` vêm do arquivo do workflow. */
export interface FlowStep {
  agente: AgentKey;
  estado: FlowStepState;
  /** Primeira linha da instrução do passo. */
  oque?: string;
  /** Condição para o passo rodar, escrita por extenso. */
  se?: string;
  /** O começo da resposta do passo. Só nas tarefas do quadro, nunca no estado vivo. */
  resumo?: string;
}
/** Uma execução de workflow: de uma tarefa do quadro, de uma conversa ou de um agendamento. */
export interface OfficeFlow {
  chatId: string;
  nome: string;
  projetoId?: string;
  passos: FlowStep[];
  /** Posição do passo da vez. */
  atual: number;
  estado: 'rodando' | 'esperando' | 'pronto' | 'erro' | 'parou';
  inicio: number;
  fim?: number;
  /** Tarefa do quadro ou agendamento que abriu esta execução. */
  tarefa?: { id: string; titulo: string };
  agenda?: string;
}
/** Passo resolvido: não precisa rodar de novo ao continuar. */
export const stepDone = (p: FlowStep): boolean => p.estado === 'feito' || p.estado === 'pulado';
/** Quem vem depois do passo da vez: já senta na mesa para receber o trabalho. */
export const nextUp = (f: OfficeFlow): AgentKey | undefined => (f.estado === 'rodando' || f.estado === 'esperando' ? f.passos.slice(f.atual + 1).find((p) => p.estado === 'falta')?.agente : undefined);
/** A cor de um workflow, sempre a mesma para o mesmo nome. */
export const flowColor = (nome: string): string => {
  let h = 7;
  for (const c of nome) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x45d9f3b) >>> 0;
  // O ^ devolve número com sinal: sem o >>> 0, o resto sai negativo e a cor não existe.
  return FLOW_COLORS[((h ^ (h >>> 13)) >>> 0) % FLOW_COLORS.length]!;
};
const FLOW_COLORS = ['#3ddcff', '#ffb13d', '#ff7ac6', '#7dff9a', '#c9a2ff', '#ffe45c', '#ff8f6b', '#5eead4', '#8fb4ff'];

// ---------------------------------------------------------------------------------- quadro

export type TaskColumn = 'fazer' | 'fazendo' | 'revisao' | 'feito';
export const TASK_COLUMNS: { id: TaskColumn; nome: string }[] = [
  { id: 'fazer', nome: 'A fazer' }, { id: 'fazendo', nome: 'Fazendo' }, { id: 'revisao', nome: 'Em revisão' }, { id: 'feito', nome: 'Feito' },
];
export type TaskPriority = 'baixa' | 'media' | 'alta';
export const PRIORITY_LABEL: Record<TaskPriority, string> = { baixa: 'Baixa', media: 'Média', alta: 'Alta' };

export type TaskLogKind = 'criada' | 'iniciada' | 'pedido' | 'entregue' | 'devolvida' | 'aprovada' | 'travada' | 'passada' | 'concluida' | 'reaberta' | 'recusada';
export interface TaskLog {
  em: number;
  tipo: TaskLogKind;
  agente?: AgentKey;
  texto?: string;
}

/** Parte de uma tarefa feita por vários agentes. */
export interface TaskStep {
  id: string;
  agente: AgentKey;
  /** O que este agente faz. Vazio: o que cabe ao papel dele. */
  oque?: string;
  /** Tarefa filha que executa a parte. */
  tarefaId?: string;
}
export type TaskStepInput = Pick<TaskStep, 'agente' | 'oque'> & { id?: string };
export const MAX_ETAPAS = 8;

export interface OfficeTask {
  id: string;
  projetoId: string;
  titulo: string;
  detalhe?: string;
  /** Pronto quando: o que precisa ser verdade no fim. */
  criterios?: string[];
  /** Tarefa de dois ou mais agentes: a parte de cada um. O responsável recebe os resultados e fecha. */
  etapas?: TaskStep[];
  /** Uma parte de cada vez, passando o resultado adiante (padrão), ou todas ao mesmo tempo. */
  ritmo?: 'ordem' | 'juntos';
  /** Tarefa feita por um workflow, numa conversa só. Sem responsável: quem trabalha é o agente de cada passo. */
  fluxo?: { nome: string; pasta?: string; passos: FlowStep[] };
  /** Esta tarefa é uma parte de `pai` (id da parte): aparece dentro dela, não numa coluna. */
  etapa?: string;
  coluna: TaskColumn;
  ordem: number;
  prioridade: TaskPriority;
  responsavel?: AgentKey;
  equipe?: string;
  revisor?: AgentKey;
  /** Por que está parada (erro, limite, o agente disse que travou). */
  bloqueio?: string;
  /** Tarefa de quem pediu esta (pedido entre agentes). */
  pai?: string;
  pedidoPor?: AgentKey;
  /** Pedido entre agentes esperando o seu OK para começar. */
  aguardaOk?: boolean;
  /** Na fila para começar ou continuar: o projeto ou o agente está ocupado, ou o limite de tarefas ao mesmo tempo. */
  naFila?: boolean;
  /** O que dizer na conversa quando sair da fila (o que faltou na revisão, a resposta de um colega). */
  recado?: string;
  /** Tarefas pedidas a colegas que ainda não terminaram. */
  espera?: string[];
  chatId?: string;
  chatRevisao?: string;
  /** Quem está revisando agora. */
  revisando?: AgentKey;
  resumo?: string;
  /** Voltas de revisão. */
  voltas: number;
  pontuada?: boolean;
  historico: TaskLog[];
  criadoEm: number;
  atualizadoEm: number;
}
export type OfficeTaskInput = Pick<OfficeTask, 'projetoId' | 'titulo'> & Partial<Pick<OfficeTask, 'detalhe' | 'criterios' | 'ritmo' | 'prioridade' | 'responsavel' | 'equipe' | 'revisor'>> & { etapas?: TaskStepInput[]; fluxo?: FlowRef };
export type OfficeTaskPatch = Partial<Pick<OfficeTask, 'titulo' | 'detalhe' | 'criterios' | 'ritmo' | 'prioridade' | 'responsavel' | 'equipe' | 'revisor' | 'coluna' | 'ordem'>> & { etapas?: TaskStepInput[]; /** null: a tarefa deixa de ser de um workflow. */ fluxo?: FlowRef | null };
/** Por que uma tarefa está na fila. `tarefa`: a que está na frente. `lugar`: 1 é quem está sendo atendido, 2 é o primeiro a esperar. */
export interface TaskWait { motivo: 'projeto' | 'agente' | 'vagas' | 'turnos'; tarefa?: string; agente?: AgentKey; lugar?: number }
/** Trabalhos que mexem na mesma pasta ao mesmo tempo. As conversas e a agenda não entram na fila: o escritório só avisa. */
export interface SharedFolder { projetoId: string; n: number }
/** Qual workflow: o nome e a pasta de agentes dele. */
export interface FlowRef { nome: string; pasta?: string }

/** As partes de uma tarefa com a tarefa filha de cada uma. */
export function stepsOf(t: OfficeTask, todas: readonly OfficeTask[]): { etapa: TaskStep; tarefa?: OfficeTask; feita: boolean }[] {
  return (t.etapas ?? []).map((etapa) => {
    const tarefa = etapa.tarefaId ? todas.find((x) => x.id === etapa.tarefaId) : undefined;
    return { etapa, ...(tarefa ? { tarefa } : {}), feita: tarefa?.coluna === 'feito' };
  });
}
/** Quem trabalhou nela: o responsável ou, num workflow, os agentes dos passos que rodaram. */
export const taskWorkers = (t: Pick<OfficeTask, 'responsavel' | 'fluxo'>): AgentKey[] =>
  (t.fluxo ? [...new Set(t.fluxo.passos.filter((p) => p.estado === 'feito').map((p) => p.agente))] : t.responsavel ? [t.responsavel] : []);
/** Quem entregou: o responsável ou o agente do último passo que rodou. */
export const taskAuthor = (t: Pick<OfficeTask, 'responsavel' | 'fluxo'>): AgentKey | undefined => (t.fluxo ? t.fluxo.passos.findLast((p) => p.estado === 'feito')?.agente : t.responsavel);
/** Esta tarefa é (ou vai ser) trabalho deste agente. Num workflow, enquanto o passo dele não passou. */
export const isWorkOf = (t: Pick<OfficeTask, 'responsavel' | 'fluxo'>, k: AgentKey): boolean => (t.fluxo ? t.fluxo.passos.some((p) => p.agente === k && !stepDone(p)) : t.responsavel === k);

/** Turnos que a tarefa gasta se tudo correr bem: um por passo do workflow, ou um por parte e um para fechar. */
export const taskTurns = (t: { etapas?: unknown[]; fluxo?: { passos: unknown[] } }): number => (t.fluxo ? t.fluxo.passos.length : (t.etapas?.length ?? 0) > 1 ? t.etapas!.length + 1 : 1);

export const TASK_XP: Record<TaskPriority, number> = { baixa: 10, media: 15, alta: 25 };
export const PROJECT_XP = 50;

export interface ScoreRow {
  agente: AgentKey;
  xp: number;
  tarefas: number;
  projetos: number;
  trofeus: number;
}

/** Nível pelo XP: cada nível pede 50 pontos a mais que o anterior. */
export function levelOf(xp: number): { nivel: number; atual: number; meta: number } {
  let nivel = 1;
  let resto = Math.max(0, Math.floor(xp));
  while (resto >= nivel * 50) { resto -= nivel * 50; nivel++; }
  return { nivel, atual: resto, meta: nivel * 50 };
}

// ---------------------------------------------------------------------------------- reuniões e conversas em grupo

export type RoomKind = 'reuniao' | 'grupo' | 'daily';
export interface RoomAction {
  titulo: string;
  detalhe?: string;
  responsavel?: AgentKey;
  /** Já virou tarefa do quadro. */
  tarefaId?: string;
}
export interface OfficeRoom {
  id: string;
  tipo: RoomKind;
  titulo: string;
  projetoId?: string;
  equipe?: string;
  participantes: AgentKey[];
  pauta?: string;
  rodadas: number;
  estado: 'aberta' | 'rodando' | 'encerrada';
  /** Quem está falando agora. */
  falando?: AgentKey;
  /** Conversa de cada participante (as aprovações e perguntas aparecem nela). */
  chats: Record<AgentKey, string>;
  resumo?: string;
  decisoes?: string[];
  acoes?: RoomAction[];
  criadoEm: number;
  atualizadoEm: number;
}
export interface OfficeRoomInput {
  tipo: 'reuniao' | 'grupo';
  titulo: string;
  projetoId: string;
  participantes: AgentKey[];
  equipe?: string;
  pauta?: string;
  rodadas?: number;
}
/** autor: a chave do agente, 'voce' ou 'sistema'. */
export interface OfficeLine {
  id: number;
  salaId: string;
  autor: string;
  texto: string;
  em: number;
  tipo?: 'erro' | 'silencio';
}

// ---------------------------------------------------------------------------------- daily, jornal e torneio

export interface DailyLive {
  id: string;
  inicio: number;
  fim: number;
  /** Mesa da planta em volta da qual acontece. */
  mesa?: string;
  titulo?: string;
  falas: { agente: AgentKey; texto: string; remoto?: boolean }[];
}
/** Quem participa da daily (sem valor, todo mundo), o título e a mesa. */
export interface DailyInput { agentes?: AgentKey[]; titulo?: string; mesa?: string }

/** Um agendamento, como o escritório mostra. */
export interface OfficeAgenda {
  id: string;
  nome: string;
  /** Quem trabalha nele: o agente, ou os dos passos do workflow. */
  agentes: AgentKey[];
  workflow?: string;
  projetoId: string;
  regra: string;
  ativo: boolean;
  proximaEm?: number;
  /** Última execução. */
  ultima?: { estado: string; em: number; chatId?: string };
}

export interface TournamentMatch {
  a?: AgentKey;
  b?: AgentKey;
  pontosA: number;
  pontosB: number;
  vencedor?: AgentKey;
  wo?: boolean;
  inicio: number;
  fim: number;
}
export interface Tournament {
  id: string;
  jogo: 'pingue-pongue' | 'dardos';
  jogadores: AgentKey[];
  partidas: TournamentMatch[];
  campeao?: AgentKey;
  inicio: number;
  fim: number;
}

export interface OfficePaper {
  dia: string;
  previa?: boolean;
  manchete: string;
  linhaFina: string;
  colunas: { agente: AgentKey; texto: string }[];
  destaque?: { agente: AgentKey; pontos: number };
  numeros: { rotulo: string; valor: string }[];
  impressoEm: number;
}

// ---------------------------------------------------------------------------------- aparência e ajustes

export type Accessory = 'nenhum' | 'bone' | 'gorro' | 'cartola' | 'coroa' | 'laco' | 'capacete' | 'chefe' | 'festa' | 'palha' | 'formatura' | 'bruxo';
export type Glasses = 'nenhum' | 'redondo' | 'quadrado' | 'escuro' | 'visor';
export type Neck = 'nenhum' | 'gravata' | 'borboleta' | 'cachecol' | 'cracha';
export type VictoryMove = 'auto' | 'pulo' | 'giro' | 'danca' | 'reverencia' | 'onda' | 'tremor' | 'mortal' | 'palmas';

/** O que é do escritório em cada agente (rosto, cor e humor moram no arquivo do agente). */
export interface OfficeLook {
  chapeu?: Accessory;
  corChapeu?: string;
  oculos?: Glasses;
  pescoco?: Neck;
  corPescoco?: string;
  comemoracao?: VictoryMove;
  /** Voz do sistema (speechSynthesis) para ler as respostas. */
  voz?: string;
  tom?: number;
  velocidade?: number;
  /** Fora do escritório: não aparece na planta. */
  oculto?: boolean;
}

export type PetKind = 'nenhum' | 'gato' | 'cachorro' | 'coelho' | 'pato' | 'tartaruga' | 'raposa' | 'lagosta' | 'pug';
export const PET_LABEL: Record<PetKind, string> = {
  nenhum: 'Sem bicho', gato: 'Gato', cachorro: 'Corgi', coelho: 'Coelho', pato: 'Pato', tartaruga: 'Tartaruga', raposa: 'Raposa', lagosta: 'Lagosta', pug: 'Pug',
};

export type OccasionIcon = 'estrela' | 'bolo' | 'coracao' | 'balao' | 'bandeira';
export interface Occasion { nome: string; dia: string; icone: OccasionIcon }
export type HolidayId = 'anoNovo' | 'namorados' | 'junina' | 'halloween' | 'natal';
export const HOLIDAYS: { id: HolidayId; nome: string; de: string; ate: string }[] = [
  { id: 'anoNovo', nome: 'Ano novo', de: '12-30', ate: '01-01' },
  { id: 'namorados', nome: 'Dia dos namorados', de: '06-12', ate: '06-12' },
  { id: 'junina', nome: 'Festa junina', de: '06-13', ate: '06-30' },
  { id: 'halloween', nome: 'Halloween', de: '10-31', ate: '10-31' },
  { id: 'natal', nome: 'Natal', de: '12-10', ate: '12-26' },
];

export type Weather = 'limpo' | 'nublado' | 'chuva' | 'neve';
export type Season = 'primavera' | 'verao' | 'outono' | 'inverno';

export interface OfficeSettings {
  /** Chave geral da vida do escritório. */
  vida: boolean;
  /** Só placas e ícones: ninguém anda, sem confete nem torneio. */
  calmo: boolean;
  placas: boolean;
  ajudantes: boolean;
  maxAjudantes: number;
  entregas: boolean;
  despertador: boolean;
  humores: boolean;
  comemoracoes: boolean;
  linhas: boolean;
  /** O caminho de cada workflow no chão, com o carrinho que leva o trabalho. */
  trilhos: boolean;
  reacoes: boolean;
  visitantes: boolean;
  nomes: boolean;
  /** O que aparece em cima de cada agente. `texto` mostra o fim da resposta em andamento. */
  baloes: 'nenhum' | 'atividade' | 'texto';
  daily: { ativo: boolean; hora: string; dias: number[] };
  jornal: { ativo: boolean; hora: string };
  torneios: 0 | 1 | 2;
  estacoes: boolean;
  hemisferio: 'sul' | 'norte';
  sexta: boolean;
  feriados: Record<HolidayId, boolean>;
  datas: Occasion[];
  tempo: Weather;
  luz: 'auto' | 'dia' | 'noite';
  pet: { tipo: PetKind; nome: string; favorito?: AgentKey };
  som: { ligado: boolean; geral: number; efeitos: number; ambiente: number; musica: number; voz: number; lerRespostas: boolean };
  /** Dias de diário guardados. */
  guardarDias: number;
  /** Minutos parado até cochilar. */
  cochilo: number;
  /** Tarefas do quadro rodando ao mesmo tempo. */
  simultaneas: number;
  /** Tarefas do quadro no mesmo projeto andam uma de cada vez: elas mexem na mesma pasta. */
  umPorProjeto: boolean;
  /** Nas tarefas do quadro, cada agente faz um trabalho de cada vez. */
  umPorAgente: boolean;
  /** Turnos por hora que o quadro e as conversas em grupo podem abrir sozinhos. */
  turnosHora: number;
  /** Segura todo trabalho novo do quadro e das conversas em grupo. */
  pausado: boolean;
}

export const DEFAULT_SETTINGS: OfficeSettings = {
  vida: true, calmo: false, placas: true, ajudantes: true, maxAjudantes: 24, entregas: true, despertador: true, humores: true, comemoracoes: true,
  linhas: true, trilhos: true, reacoes: true, visitantes: true, nomes: true, baloes: 'atividade',
  daily: { ativo: true, hora: '09:30', dias: [1, 2, 3, 4, 5] },
  jornal: { ativo: true, hora: '18:00' },
  torneios: 1, estacoes: true, hemisferio: 'sul', sexta: true,
  feriados: { anoNovo: true, namorados: true, junina: true, halloween: true, natal: true },
  datas: [], tempo: 'limpo', luz: 'auto',
  pet: { tipo: 'gato', nome: 'Pixel' },
  som: { ligado: false, geral: 70, efeitos: 60, ambiente: 30, musica: 25, voz: 80, lerRespostas: false },
  guardarDias: 14, cochilo: 45, simultaneas: 2, umPorProjeto: true, umPorAgente: true, turnosHora: 30, pausado: false,
};

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DIA_MES = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const num = (v: unknown, d: number, min: number, max: number) => {
  const n = Math.round(Number(v));
  return v === null || v === '' || !Number.isFinite(n) ? d : Math.min(max, Math.max(min, n));
};
const one = <T extends string | number>(v: unknown, ops: readonly T[], d: T): T => (ops.includes(v as T) ? (v as T) : d);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Ajustes conferidos num lugar só: chave desconhecida cai fora e valor inválido volta ao anterior. */
export function cleanSettings(value: unknown, base: OfficeSettings = DEFAULT_SETTINGS): OfficeSettings {
  const v = obj(value);
  const flag = (k: keyof OfficeSettings) => bool(v[k], base[k] as boolean);
  const daily = obj(v.daily);
  const jornal = obj(v.jornal);
  const pet = obj(v.pet);
  const som = obj(v.som);
  const feriados = obj(v.feriados);
  const hora = (x: unknown, d: string) => (typeof x === 'string' && HORA.test(x) ? x : d);
  const favorito = 'favorito' in pet ? pet.favorito : base.pet.favorito;
  return {
    vida: flag('vida'), calmo: flag('calmo'), placas: flag('placas'), ajudantes: flag('ajudantes'),
    maxAjudantes: num(v.maxAjudantes, base.maxAjudantes, 1, 48),
    entregas: flag('entregas'), despertador: flag('despertador'), humores: flag('humores'), comemoracoes: flag('comemoracoes'),
    linhas: flag('linhas'), trilhos: flag('trilhos'), reacoes: flag('reacoes'), visitantes: flag('visitantes'), nomes: flag('nomes'),
    baloes: one(v.baloes, ['nenhum', 'atividade', 'texto'] as const, base.baloes),
    daily: {
      ativo: bool(daily.ativo, base.daily.ativo), hora: hora(daily.hora, base.daily.hora),
      dias: Array.isArray(daily.dias) ? [...new Set(daily.dias.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : base.daily.dias,
    },
    jornal: { ativo: bool(jornal.ativo, base.jornal.ativo), hora: hora(jornal.hora, base.jornal.hora) },
    torneios: one(v.torneios, [0, 1, 2] as const, base.torneios),
    estacoes: flag('estacoes'), hemisferio: one(v.hemisferio, ['sul', 'norte'] as const, base.hemisferio), sexta: flag('sexta'),
    feriados: Object.fromEntries(HOLIDAYS.map((h) => [h.id, bool(feriados[h.id], base.feriados[h.id])])) as Record<HolidayId, boolean>,
    datas: Array.isArray(v.datas)
      ? v.datas.map(obj).filter((d) => typeof d.nome === 'string' && d.nome.trim() && typeof d.dia === 'string' && DIA_MES.test(d.dia)).slice(0, 12)
        .map((d) => ({ nome: String(d.nome).trim().slice(0, 24), dia: String(d.dia), icone: one(d.icone, ['estrela', 'bolo', 'coracao', 'balao', 'bandeira'] as const, 'estrela') }))
      : base.datas,
    tempo: one(v.tempo, ['limpo', 'nublado', 'chuva', 'neve'] as const, base.tempo),
    luz: one(v.luz, ['auto', 'dia', 'noite'] as const, base.luz),
    pet: {
      tipo: one(pet.tipo, Object.keys(PET_LABEL) as PetKind[], base.pet.tipo),
      nome: typeof pet.nome === 'string' ? pet.nome.trim().slice(0, 20) : base.pet.nome,
      ...(typeof favorito === 'string' && favorito ? { favorito } : {}),
    },
    som: {
      ligado: bool(som.ligado, base.som.ligado), geral: num(som.geral, base.som.geral, 0, 100), efeitos: num(som.efeitos, base.som.efeitos, 0, 100),
      ambiente: num(som.ambiente, base.som.ambiente, 0, 100), musica: num(som.musica, base.som.musica, 0, 100), voz: num(som.voz, base.som.voz, 0, 100),
      lerRespostas: bool(som.lerRespostas, base.som.lerRespostas),
    },
    guardarDias: num(v.guardarDias, base.guardarDias, 1, 60),
    cochilo: num(v.cochilo, base.cochilo, 5, 240),
    simultaneas: num(v.simultaneas, base.simultaneas, 1, 8),
    umPorProjeto: flag('umPorProjeto'), umPorAgente: flag('umPorAgente'),
    turnosHora: num(v.turnosHora, base.turnosHora, 1, 200),
    pausado: flag('pausado'),
  };
}

/** Funde só o que veio (as chaves de dentro também), conferindo tudo. */
export const patchSettings = (atual: OfficeSettings, patch: unknown): OfficeSettings => cleanSettings(patch, atual);

const CORES_HEX = /^#[0-9a-f]{6}$/i;
export function cleanLook(value: unknown): OfficeLook {
  const v = obj(value);
  const chapeu = one(v.chapeu, ['nenhum', 'bone', 'gorro', 'cartola', 'coroa', 'laco', 'capacete', 'chefe', 'festa', 'palha', 'formatura', 'bruxo'] as const, 'nenhum');
  const oculos = one(v.oculos, ['nenhum', 'redondo', 'quadrado', 'escuro', 'visor'] as const, 'nenhum');
  const pescoco = one(v.pescoco, ['nenhum', 'gravata', 'borboleta', 'cachecol', 'cracha'] as const, 'nenhum');
  const comemoracao = one(v.comemoracao, ['auto', 'pulo', 'giro', 'danca', 'reverencia', 'onda', 'tremor', 'mortal', 'palmas'] as const, 'auto');
  const cor = (x: unknown) => (typeof x === 'string' && CORES_HEX.test(x) ? x.toLowerCase() : undefined);
  const faixa = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(2, Math.max(0.5, Math.round(x * 10) / 10)) : undefined);
  const out: OfficeLook = {
    ...(chapeu !== 'nenhum' ? { chapeu } : {}), ...(oculos !== 'nenhum' ? { oculos } : {}), ...(pescoco !== 'nenhum' ? { pescoco } : {}),
    ...(comemoracao !== 'auto' ? { comemoracao } : {}), ...(v.oculto === true ? { oculto: true } : {}),
    ...(typeof v.voz === 'string' && v.voz ? { voz: v.voz.slice(0, 120) } : {}),
  };
  const corChapeu = cor(v.corChapeu);
  const corPescoco = cor(v.corPescoco);
  const tom = faixa(v.tom);
  const velocidade = faixa(v.velocidade);
  if (corChapeu) out.corChapeu = corChapeu;
  if (corPescoco) out.corPescoco = corPescoco;
  if (tom !== undefined && tom !== 1) out.tom = tom;
  if (velocidade !== undefined && velocidade !== 1) out.velocidade = velocidade;
  return out;
}

// ---------------------------------------------------------------------------------- calendário

export const dayKey = (t: number): string => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const minuteOfDay = (t: number): number => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
export const parseHour = (h: string): number => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

export function seasonOf(t: number, hemisferio: 'sul' | 'norte'): Season {
  const d = new Date(t);
  const md = (d.getMonth() + 1) * 100 + d.getDate();
  const norte: Season = md >= 320 && md < 621 ? 'primavera' : md >= 621 && md < 922 ? 'verao' : md >= 922 && md < 1221 ? 'outono' : 'inverno';
  if (hemisferio === 'norte') return norte;
  return ({ primavera: 'outono', verao: 'inverno', outono: 'primavera', inverno: 'verao' } as const)[norte];
}

const inRange = (md: string, de: string, ate: string) => (de <= ate ? md >= de && md <= ate : md >= de || md <= ate);

export interface OfficeDay {
  estacao?: Season;
  feriado?: HolidayId;
  ocasiao?: Occasion;
  /** Caixa de rosquinhas na cozinha: sexta, das 8 às 17. */
  rosquinhas: boolean;
}
/** O que decora o escritório neste momento. A sua data vem antes do feriado. */
export function dayDecor(t: number, s: OfficeSettings): OfficeDay {
  const md = dayKey(t).slice(5);
  const d = new Date(t);
  const feriado = HOLIDAYS.find((h) => s.feriados[h.id] && inRange(md, h.de, h.ate))?.id;
  const ocasiao = s.datas.find((x) => x.dia === md);
  return {
    ...(s.estacoes ? { estacao: seasonOf(t, s.hemisferio) } : {}),
    ...(feriado ? { feriado } : {}),
    ...(ocasiao ? { ocasiao } : {}),
    rosquinhas: s.sexta && d.getDay() === 5 && d.getHours() >= 8 && d.getHours() < 17,
  };
}

/** Luz do dia de 0 (noite) a 1 (dia), com amanhecer e entardecer de uma hora e meia. */
export function daylight(t: number, luz: OfficeSettings['luz'] = 'auto'): number {
  if (luz === 'dia') return 1;
  if (luz === 'noite') return 0;
  const m = minuteOfDay(t);
  const sobe = (m - 330) / 90; // 5h30 a 7h
  const desce = (1110 - m) / 90; // 17h a 18h30
  return Math.max(0, Math.min(1, sobe, desce));
}

// ---------------------------------------------------------------------------------- protocolo dos agentes

/** Pedido a um colega, no fim da resposta de uma tarefa. */
export interface TaskRequest { para: string; titulo: string; detalhe?: string }
export interface WorkBlock {
  situacao?: 'feita' | 'travada';
  resumo?: string;
  motivo?: string;
  pedidos?: TaskRequest[];
  veredito?: 'aprovado' | 'devolvido';
  decisoes?: string[];
  acoes?: { titulo: string; detalhe?: string; responsavel?: string }[];
}

export const MAX_PEDIDOS = 3;

/** Lê o bloco ```escritorio do fim da resposta. Bloco inválido fica como texto. */
export function extractWork(texto: string): { texto: string; bloco?: WorkBlock } {
  const m = [...texto.matchAll(/(?:^|\r?\n)[ \t]*```escritorio[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```/g)].at(-1);
  if (!m) return { texto };
  let raw: Record<string, unknown>;
  try { raw = obj(JSON.parse(m[1]!)); } catch { return { texto }; }
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  const bloco: WorkBlock = {};
  if (raw.situacao === 'feita' || raw.situacao === 'travada') bloco.situacao = raw.situacao;
  if (raw.veredito === 'aprovado' || raw.veredito === 'devolvido') bloco.veredito = raw.veredito;
  const resumo = str(raw.resumo, 2000);
  const motivo = str(raw.motivo, 2000);
  if (resumo) bloco.resumo = resumo;
  if (motivo) bloco.motivo = motivo;
  const pedidos = list(raw.pedidos).map(obj).flatMap((p) => {
    const para = str(p.para, 80);
    const titulo = str(p.titulo, 120);
    return para && titulo ? [{ para, titulo, ...(str(p.detalhe, 4000) ? { detalhe: str(p.detalhe, 4000) } : {}) }] : [];
  }).slice(0, MAX_PEDIDOS);
  if (pedidos.length) bloco.pedidos = pedidos;
  const decisoes = list(raw.decisoes).flatMap((d) => str(d, 300) ?? []).slice(0, 12);
  if (decisoes.length) bloco.decisoes = decisoes;
  const acoes = list(raw.acoes).map(obj).flatMap((a) => {
    const titulo = str(a.titulo, 120);
    if (!titulo) return [];
    const detalhe = str(a.detalhe, 2000);
    const responsavel = str(a.responsavel, 80);
    return [{ titulo, ...(detalhe ? { detalhe } : {}), ...(responsavel ? { responsavel } : {}) }];
  }).slice(0, 12);
  if (acoes.length) bloco.acoes = acoes;
  if (!Object.keys(bloco).length) return { texto };
  return { texto: `${texto.slice(0, m.index)}${texto.slice(m.index + m[0].length)}`.trim(), bloco };
}

/** Quem foi chamado com @nome no texto. Vazio: todo mundo responde. */
export function mentioned(texto: string, pessoas: { chave: AgentKey; nome: string; titulo?: string }[]): AgentKey[] {
  const t = texto.toLowerCase();
  return pessoas.filter((p) => [p.nome, p.titulo].some((n) => {
    if (!n) return false;
    const alvo = `@${n.toLowerCase()}`;
    for (let i = t.indexOf(alvo); i >= 0; i = t.indexOf(alvo, i + 1)) {
      const fim = t[i + alvo.length];
      if (fim === undefined || !/[\p{L}\p{N}_-]/u.test(fim)) return true;
    }
    return false;
  })).map((p) => p.chave);
}

// ---------------------------------------------------------------------------------- contrato com a interface

export interface OfficeSnapshot {
  /** Só quem tem algo acontecendo ou uma última atividade; os outros estão livres. */
  agentes: Record<AgentKey, OfficeAgentLive>;
  equipes: OfficeTeam[];
  tarefas: OfficeTask[];
  salas: OfficeRoom[];
  placar: ScoreRow[];
  ajustes: OfficeSettings;
  looks: Record<AgentKey, OfficeLook>;
  layout: OfficeLayout | null;
  /** Projetos com o modo automático do quadro ligado. */
  automatico: string[];
  daily?: DailyLive;
  torneio?: Tournament;
  agenda: OfficeAgenda[];
  /** Workflows rodando, esperando você ou que acabaram agora há pouco. */
  fluxos: OfficeFlow[];
  /** O que cada tarefa na fila está esperando, pelo id. */
  filas: Record<string, TaskWait>;
  juntos: SharedFolder[];
  /** Agentes criados agora pelo Maestro, que a tela pode ainda não ter lido das pastas. */
  novos: AgentKey[];
  jornalDeHoje: boolean;
  /** Bolo na cozinha até meia-noite: projeto concluído hoje. */
  bolo: boolean;
  /** Turnos abertos pelo quadro e pelas conversas em grupo na última hora. */
  turnosUltimaHora: number;
}

export interface OfficeMetrics { cpu: number; memoria: number; memoriaTotal: number; nucleos: number; modelo: string; tempoLigado: number }
export interface OfficeFileEntry { nome: string; caminho: string; pasta: boolean; tamanho?: number }
export type OfficeFile = { tipo: 'texto'; texto: string; cortado: boolean } | { tipo: 'imagem'; dataUrl: string } | { tipo: 'binario'; tamanho: number };
export interface SavedLayout { nome: string; layout: OfficeLayout; em: number }

export interface OfficeApi {
  office(): Promise<OfficeSnapshot>;
  officeSaveSettings(patch: Partial<OfficeSettings>): Promise<OfficeSettings>;
  officeSaveLayout(layout: OfficeLayout): Promise<void>;
  /** Mesas que a tela pôs ou tirou sozinha, em cima da planta `base`. Ignorado se ela já mudou. */
  officeFitLayout(layout: OfficeLayout, base: OfficeLayout | null | undefined): Promise<void>;
  officeLayouts(): Promise<SavedLayout[]>;
  officeStoreLayout(nome: string, layout: OfficeLayout): Promise<SavedLayout[]>;
  officeDropLayout(nome: string): Promise<SavedLayout[]>;
  officeSaveLook(agente: AgentKey, look: OfficeLook): Promise<OfficeLook>;
  officeSaveTeam(t: OfficeTeamInput, id?: string): Promise<OfficeTeam>;
  officeDeleteTeam(id: string): Promise<void>;
  /** `comecar`: cria e começa de uma vez; se não der para começar, nada é criado. */
  officeAddTask(t: OfficeTaskInput, comecar?: boolean): Promise<OfficeTask>;
  officeUpdateTask(id: string, patch: OfficeTaskPatch): Promise<OfficeTask>;
  officeDeleteTask(id: string): Promise<void>;
  officeStartTask(id: string): Promise<OfficeTask>;
  officeStopTask(id: string): Promise<OfficeTask>;
  /** Resposta da pessoa: pedido entre agentes (começar ou recusar) ou tarefa pronta em revisão (aprovar ou devolver). */
  officeAnswerTask(id: string, ok: boolean, nota?: string): Promise<OfficeTask>;
  officeAutoBoard(projetoId: string, ligado: boolean): Promise<string[]>;
  officeCreateRoom(r: OfficeRoomInput): Promise<OfficeRoom>;
  officeLines(salaId: string): Promise<OfficeLine[]>;
  officeSpeak(salaId: string, texto: string): Promise<void>;
  officeStopRoom(salaId: string): Promise<void>;
  /** Encerra: numa reunião, quem facilita escreve o resumo, as decisões e as ações. */
  officeEndRoom(salaId: string, comResumo: boolean): Promise<void>;
  officeDeleteRoom(salaId: string): Promise<void>;
  /** Cria tarefas no quadro com as ações da reunião (índices). */
  officeActionsToTasks(salaId: string, indices: number[]): Promise<OfficeRoom>;
  officeDailyNow(d?: DailyInput): Promise<void>;
  /** O que cada agente diria agora: o que fez desde a última daily e, no mínimo, hoje. Não gasta turno. */
  officeDailyPreview(): Promise<Record<AgentKey, string>>;
  /** Começa um torneio agora com quem está livre. */
  officeTournament(): Promise<void>;
  officeDays(): Promise<{ dia: string; jornal: boolean }[]>;
  officePaper(dia: string): Promise<OfficePaper | null>;
  officePrintPaper(): Promise<OfficePaper>;
  officeJournal(dia: string): Promise<OfficeEvent[]>;
  officeCheer(agente: AgentKey): Promise<void>;
  officeMetrics(): Promise<OfficeMetrics>;
  /** Arquivos da pasta onde o agente trabalha (só leitura). */
  officeFiles(chatId: string, caminho: string): Promise<OfficeFileEntry[]>;
  officeFile(chatId: string, caminho: string): Promise<OfficeFile>;
  /** Conversas do Maestro, a mais nova primeiro. */
  maestroChats(): Promise<Chat[]>;
  createMaestroChat(motor: EngineName, modelo?: string, esforco?: string): Promise<Chat>;
  /** O que o Maestro fez numa conversa, desde que o app abriu. */
  maestroActions(chatId: string): Promise<MaestroAction[]>;
  maestroUndo(id: string): Promise<MaestroAction>;
  /** O que está à vista no escritório, para o Maestro entender "nesta sala". */
  maestroLook(v: MaestroLook): Promise<void>;
  onMaestroAction(fn: (a: MaestroAction) => void): () => void;
  /** Agentes, skills ou workflows mudaram no disco pelo próprio app. */
  onConfigChanged(fn: () => void): () => void;
  onOfficeState(fn: (d: OfficeDelta) => void): () => void;
  onOfficeEvent(fn: (e: OfficeEvent) => void): () => void;
  /** Uma conversa foi criada pelo escritório (tarefa, reunião). */
  onChatsChanged(fn: () => void): () => void;
  onOfficeLine(fn: (l: OfficeLine) => void): () => void;
}

/** O que mudou no escritório desde o último aviso. As tarefas vão uma a uma: o quadro inteiro pode ter muitas. */
export type OfficeDelta = Partial<Omit<OfficeSnapshot, 'tarefas'>> & { tarefasMudou?: OfficeTask[]; tarefasSaiu?: string[] };
export function applyDelta(s: OfficeSnapshot, d: OfficeDelta): OfficeSnapshot {
  const { tarefasMudou, tarefasSaiu, ...resto } = d;
  if (!tarefasMudou && !tarefasSaiu) return { ...s, ...resto };
  const m = new Map(s.tarefas.map((t) => [t.id, t]));
  for (const id of tarefasSaiu ?? []) m.delete(id);
  for (const t of tarefasMudou ?? []) m.set(t.id, t);
  return { ...s, ...resto, tarefas: [...m.values()] };
}
