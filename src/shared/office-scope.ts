// O que é de cada sala do escritório: equipes, agentes, tarefas e agendamentos. Os popups do quadro, do painel da equipe e das
// mesas usam o mesmo recorte. Também diz qual mesa reúne todo mundo. Regras puras.

import type { AgentKey, OfficeAgenda, OfficeTask, OfficeTeam } from './office.ts';
import { footprint, inside, isDesk, isTable, roomsOf, spacesOf, type OfficeItem, type OfficeLayout, type Space } from './office-layout.ts';

export interface RoomScope {
  sala: Space;
  /** Equipes com alguém sentado na sala ou com um painel nela. */
  equipes: OfficeTeam[];
  /** Quem senta na sala e quem é dessas equipes, mesmo com a mesa em outro lugar. */
  agentes: AgentKey[];
}

export const roomOfItem = (l: OfficeLayout, i: OfficeItem): Space | undefined => spacesOf(l).find((s) => inside(s, footprint(i)));

/** O recorte de uma sala. `undefined`: é o escritório inteiro (planta de uma sala só, corredor ou sala comum, sem mesas nem equipes). */
export function roomScope(l: OfficeLayout, salaId: string | undefined, equipes: readonly OfficeTeam[]): RoomScope | undefined {
  const salas = roomsOf(l);
  const sala = salas.find((s) => s.id === salaId);
  if (!sala || salas.length < 2) return undefined;
  const itens = l.itens.filter((i) => inside(sala, footprint(i)));
  const sentados = itens.flatMap((i) => (i.agente && isDesk(i.tipo) ? [i.agente] : []));
  const paineis = new Set(itens.flatMap((i) => (i.tipo === 'painel-equipe' && i.equipe ? [i.equipe] : [])));
  const daqui = equipes.filter((e) => paineis.has(e.id) || e.membros.some((m) => sentados.includes(m)));
  if (!sentados.length && !daqui.length) return undefined;
  return { sala, equipes: daqui, agentes: [...new Set([...sentados, ...daqui.flatMap((e) => e.membros)])] };
}

export const taskInScope = (t: OfficeTask, e: RoomScope): boolean =>
  (!!t.equipe && e.equipes.some((x) => x.id === t.equipe)) || (!!e.sala.projeto && t.projetoId === e.sala.projeto)
  || [t.responsavel, t.revisor, ...(t.etapas ?? []).map((x) => x.agente), ...(t.fluxo?.passos ?? []).map((x) => x.agente)].some((k) => !!k && e.agentes.includes(k));

export const agendaInScope = (a: OfficeAgenda, e: RoomScope): boolean => (!!e.sala.projeto && a.projetoId === e.sala.projeto) || a.agentes.some((k) => e.agentes.includes(k));

/** A mesa da daily geral: a que a pessoa escolheu; sem escolha, uma mesa de sala comum e, por fim, a primeira da planta. */
export function centralTable(l: OfficeLayout): OfficeItem | undefined {
  const mesas = l.itens.filter((i) => isTable(i.tipo)).sort((a, b) => Number(b.tipo === 'mesa-reuniao') - Number(a.tipo === 'mesa-reuniao'));
  return mesas.find((i) => i.central) ?? mesas.find((i) => { const s = roomOfItem(l, i); return !!s && !l.itens.some((x) => (x.agente || x.equipe) && inside(s, footprint(x))); }) ?? mesas[0];
}
/** O recorte de uma mesa: a central é de todos, as outras são da sala. */
export const tableScope = (l: OfficeLayout, i: OfficeItem, equipes: readonly OfficeTeam[]): RoomScope | undefined => (i.central ? undefined : roomScope(l, roomOfItem(l, i)?.id, equipes));

/** Põe (ou tira) a daily geral numa mesa. Só uma por planta. */
export const setCentral = (l: OfficeLayout, id: string | undefined): OfficeLayout => ({
  ...l, itens: l.itens.map((i) => { if (!i.central && i.id !== id) return i; const { central: _c, ...resto } = i; return i.id === id && isTable(i.tipo) ? { ...resto, central: true } : resto; }),
});
