// Textos do escritório tirados do diário (daily, jornal) e o torneio da pausa. Funções puras: nenhum modelo é chamado.

import { keyName, type AgentKey, type OfficeActivity, type OfficeEvent, type OfficePaper, type Tournament, type TournamentMatch } from '../../shared/office.ts';

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const lista = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}` : xs[0] ?? '');

export function duration(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return `${Math.max(1, Math.round(ms / 1000))} s`;
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}

interface Resumo {
  ok: number; erro: number; tarefas: string[]; projetos: string[]; pediu: number; entregou: number; agendas: number; reunioes: number;
  maior: number; recuperou: boolean; ultimoErro: boolean; atividade?: OfficeActivity; pontos: number;
}

function resumoDe(eventos: OfficeEvent[], agente: AgentKey): Resumo {
  const r: Resumo = { ok: 0, erro: 0, tarefas: [], projetos: [], pediu: 0, entregou: 0, agendas: 0, reunioes: 0, maior: 0, recuperou: false, ultimoErro: false, pontos: 0 };
  const usos = new Map<OfficeActivity, number>();
  for (const e of eventos) {
    if (e.agente !== agente) continue;
    if (e.tipo === 'ok') { r.ok++; r.ultimoErro = false; r.maior = Math.max(r.maior, e.n ?? 0); if (e.atividade) usos.set(e.atividade, (usos.get(e.atividade) ?? 0) + 1); }
    else if (e.tipo === 'erro') { r.erro++; r.ultimoErro = true; }
    else if (e.tipo === 'tarefa') r.tarefas.push(e.titulo ?? 'uma tarefa');
    else if (e.tipo === 'projeto') r.projetos.push(e.titulo ?? 'um projeto');
    else if (e.tipo === 'pedido') r.pediu++;
    else if (e.tipo === 'entrega') { if (e.n !== 0) r.entregou++; } // parte de uma tarefa conjunta: já conta como tarefa
    else if (e.tipo === 'agenda') r.agendas++;
    else if (e.tipo === 'reuniao') r.reunioes++;
    else if (e.tipo === 'recuperou') r.recuperou = true;
  }
  r.atividade = [...usos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  r.pontos = r.tarefas.length * 5 + r.projetos.length * 20 + r.pediu * 2 + r.entregou + r.ok;
  return r;
}

/** Uma linha sobre o que o agente fez no período. Junta os dois fatos mais fortes quando a frase fica curta. */
export function dailyLine(eventos: OfficeEvent[], agente: AgentKey, vazio = 'Tudo quieto desde a última daily'): string {
  const r = resumoDe(eventos, agente);
  const fatos: string[] = [];
  if (r.projetos.length) fatos.push(`fechei o projeto ${lista(r.projetos.slice(0, 2))}`);
  if (r.tarefas.length) fatos.push(`terminei ${plural(r.tarefas.length, 'tarefa', 'tarefas')}: ${lista(r.tarefas.slice(0, 2))}`);
  if (r.pediu) fatos.push(`pedi ajuda em ${plural(r.pediu, 'trabalho', 'trabalhos')}`);
  if (r.entregou) fatos.push(`entreguei ${plural(r.entregou, 'pedido', 'pedidos')} de colegas`);
  if (r.agendas) fatos.push(`rodei ${plural(r.agendas, 'agendamento', 'agendamentos')}`);
  if (r.erro) fatos.push(`tive ${plural(r.erro, 'erro', 'erros')}${r.ultimoErro ? ', ainda vendo isso' : ', já resolvido'}`);
  if (r.ok && fatos.length < 2) fatos.push(`respondi ${plural(r.ok, 'pedido', 'pedidos')}${r.atividade ? `, mais ${ATIVIDADE_FRASE[r.atividade]}` : ''}`);
  if (!fatos.length) return vazio;
  const junto = `${fatos[0]}; ${fatos[1]}`;
  const frase = fatos[1] && junto.length <= 110 ? junto : fatos[0]!;
  return frase[0]!.toUpperCase() + frase.slice(1);
}

const ATIVIDADE_FRASE: Record<OfficeActivity, string> = {
  pensando: 'pensando', comando: 'no terminal', arquivo: 'editando arquivos', lendo: 'lendo código', busca: 'procurando no código', web: 'na web',
  plano: 'planejando', delegando: 'com ajudantes', ferramenta: 'com ferramentas', escrevendo: 'escrevendo',
};

/** O jornal do dia. `nome` devolve o nome de exibição do agente. */
export function buildPaper(dia: string, eventos: OfficeEvent[], agora: number, nome: (k: AgentKey) => string = keyName): OfficePaper {
  const agentes = [...new Set(eventos.filter((e) => e.agente && !e.agente.endsWith('|@visitante')).map((e) => e.agente!))];
  const resumos = agentes.map((a) => ({ a, r: resumoDe(eventos, a) })).sort((x, y) => y.r.pontos - x.r.pontos);
  const de = (t: OfficeEvent['tipo']) => eventos.filter((e) => e.tipo === t);
  const projetos = [...new Set(de('projeto').map((e) => e.titulo).filter((x): x is string => !!x))];
  const tarefas = de('tarefa');
  const ok = de('ok');
  const erros = de('erro');
  const campeao = de('torneio').at(-1);
  const melhor = resumos.find((x) => x.r.pontos > 0);

  let manchete = 'Um dia tranquilo no escritório';
  if (projetos.length) manchete = `Projeto ${projetos[0]} concluído`;
  else if (tarefas.length > 1) manchete = `${tarefas.length} tarefas entregues em um dia`;
  else if (tarefas.length === 1) manchete = `Entregue: ${tarefas[0]!.titulo ?? 'uma tarefa'}`;
  else if (campeao?.agente) manchete = `${nome(campeao.agente)} leva o torneio da pausa`;
  else if (ok.length) manchete = `${plural(ok.length, 'pedido respondido', 'pedidos respondidos')} hoje`;

  const horas = new Map<number, number>();
  for (const e of [...ok, ...erros]) { const h = new Date(e.em).getHours(); horas.set(h, (horas.get(h) ?? 0) + 1); }
  const pico = [...horas.entries()].sort((a, b) => b[1] - a[1])[0];
  const maior = ok.reduce<OfficeEvent | undefined>((m, e) => ((e.n ?? 0) > (m?.n ?? 0) ? e : m), undefined);
  const esperas = de('resposta').map((e) => e.n ?? 0).sort((a, b) => a - b);
  const numeros: OfficePaper['numeros'] = [
    { rotulo: 'Pedidos respondidos', valor: String(ok.length) },
    { rotulo: 'Erros', valor: String(erros.length) },
    { rotulo: 'Tarefas concluídas', valor: String(tarefas.length) },
    ...(de('workflow').length ? [{ rotulo: 'Workflows concluídos', valor: String(de('workflow').length) }] : []),
    ...(pico ? [{ rotulo: 'Hora mais cheia', valor: `${String(pico[0]).padStart(2, '0')}h` }] : []),
    ...(maior?.n ? [{ rotulo: 'Trabalho mais longo', valor: `${duration(maior.n)}${maior.agente ? ` · ${nome(maior.agente)}` : ''}` }] : []),
    ...(esperas.length ? [{ rotulo: 'Sua resposta, em média', valor: duration(esperas[Math.floor(esperas.length / 2)]!) }] : []),
    ...(de('pedido').length ? [{ rotulo: 'Pedidos entre agentes', valor: String(de('pedido').length) }] : []),
    ...(de('agenda').length ? [{ rotulo: 'Agendamentos', valor: String(de('agenda').length) }] : []),
    ...(de('reuniao').length ? [{ rotulo: 'Falas em reuniões', valor: String(de('reuniao').length) }] : []),
    ...(campeao?.agente ? [{ rotulo: 'Campeão da pausa', valor: nome(campeao.agente) }] : []),
  ];
  const ativos = resumos.filter((x) => x.r.ok || x.r.erro || x.r.pontos);
  return {
    dia, manchete, impressoEm: agora, numeros,
    linhaFina: ativos.length ? `${plural(ativos.length, 'agente trabalhou', 'agentes trabalharam')}${melhor ? `, com ${nome(melhor.a)} na frente` : ''}.` : 'Ninguém foi chamado hoje.',
    colunas: ativos.slice(0, 12).map(({ a }) => ({ agente: a, texto: dailyLine(eventos, a, 'Passou o dia por aqui') })),
    ...(melhor ? { destaque: { agente: melhor.a, pontos: melhor.r.pontos } } : {}),
  };
}

// ---------------------------------------------------------------------------------- torneio

const PARTIDA_MS = 40_000;
const FOLGA_MS = 8_000;

/** Chave de 2 a 4 jogadores. Os resultados saem de `acaso` (0 a 1) na hora do sorteio, 50% para cada lado. */
export function newTournament(id: string, jogo: Tournament['jogo'], jogadores: AgentKey[], agora: number, acaso: () => number = Math.random): Tournament {
  const js = jogadores.slice(0, 4);
  if (js.length < 2) throw new Error('O torneio precisa de dois jogadores.');
  const alvo = jogo === 'dardos' ? 2 : 3;
  const partida = (i: number, a?: AgentKey, b?: AgentKey): TournamentMatch => {
    const inicio = agora + 10_000 + i * (PARTIDA_MS + FOLGA_MS);
    const ganhaA = acaso() < 0.5;
    const perdedor = Math.floor(acaso() * alvo);
    return { a, b, pontosA: ganhaA ? alvo : perdedor, pontosB: ganhaA ? perdedor : alvo, inicio, fim: inicio + PARTIDA_MS };
  };
  const partidas = js.length === 2 ? [partida(0, js[0], js[1])]
    : js.length === 3 ? [partida(0, js[0], js[1]), partida(1, undefined, js[2])]
      : [partida(0, js[0], js[1]), partida(1, js[2], js[3]), partida(2)];
  return { id, jogo, jogadores: js, partidas, inicio: agora, fim: partidas.at(-1)!.fim };
}

/** Anda o torneio até `agora`: fecha as partidas que acabaram e chama os próximos. Trabalho ganha: quem está ocupado perde por W.O. */
export function advanceTournament(t: Tournament, agora: number, ocupado: (k: AgentKey) => boolean): Tournament {
  if (t.campeao) return t;
  const partidas = t.partidas.map((p) => ({ ...p }));
  let mudou = false;
  partidas.forEach((p, i) => {
    if (p.vencedor || !p.a || !p.b || agora < p.inicio) return;
    const a = ocupado(p.a);
    const b = ocupado(p.b);
    if (a !== b) { p.vencedor = a ? p.b : p.a; p.wo = true; mudou = true; }
    else if (agora >= p.fim) { p.vencedor = p.pontosA > p.pontosB ? p.a : p.b; mudou = true; }
    if (!p.vencedor) return;
    const final = partidas.at(-1)!;
    if (i === partidas.length - 1) return;
    if (i === 0) final.a = p.vencedor;
    else final.b = p.vencedor;
  });
  if (!mudou) return t;
  const campeao = partidas.at(-1)!.vencedor;
  return { ...t, partidas, ...(campeao ? { campeao } : {}) };
}
