import { useEffect, useMemo, useState } from 'react';
import { dayKey, type AgentKey, type OfficeAgentLive, type OfficeEvent, type OfficeSnapshot } from '../../../../shared/office';
import { mergeAgents, useOffice, type OfficeAgent } from '@/lib/office';

/** Como cada agente estava num instante do dia, só pelo diário. */
export function stateAt(eventos: OfficeEvent[], t: number): Record<AgentKey, OfficeAgentLive> {
  const out: Record<AgentKey, OfficeAgentLive> = {};
  for (const e of eventos) {
    if (e.em > t) break;
    if (!e.agente) continue;
    const a = (out[e.agente] ??= { chave: e.agente, estado: 'livre', rodando: 0, ajudantes: [], ultimaAtividade: e.em });
    a.ultimaAtividade = e.em;
    if (e.tipo === 'inicio') { a.estado = 'trabalhando'; a.atividade = e.atividade ?? 'pensando'; a.desde = e.em; a.espera = undefined; } else if (e.tipo === 'espera') { a.estado = 'esperando'; a.espera = { tipo: 'pergunta', chatId: '', n: 1, desde: e.em }; } else if (e.tipo === 'resposta') { a.estado = 'trabalhando'; a.espera = undefined; } else if (e.tipo === 'ok' || e.tipo === 'parou') { a.estado = 'livre'; a.espera = undefined; a.atividade = undefined; } else if (e.tipo === 'erro') { a.estado = 'falhou'; a.espera = undefined; a.atividade = undefined; }
  }
  return out;
}

export interface Replay {
  dia: string; eventos: OfficeEvent[]; t: number; de: number; ate: number; tocando: boolean; vel: number; agentes: OfficeAgent[];
  set: (p: Partial<Pick<Replay, 't' | 'tocando' | 'vel'>>) => void;
}

/** Replay de um dia: `dia` indefinido desliga. */
export function useReplay(dia?: string): Replay | undefined {
  const { config, st } = useOffice();
  const [eventos, setEventos] = useState<OfficeEvent[] | null>(null);
  const [s, setS] = useState({ t: 0, tocando: true, vel: 300 });
  const de = eventos?.[0]?.em ?? 0;
  const ate = (eventos?.at(-1)?.em ?? 0) + 60_000;
  useEffect(() => {
    setEventos(null);
    if (!dia) return;
    let vivo = true;
    void window.cardume.officeJournal(dia).then((l) => { if (vivo) { const o = [...l].sort((a, b) => a.em - b.em); setEventos(o); setS((x) => ({ ...x, t: o[0]?.em ?? 0, tocando: o.length > 0 })); } }).catch(() => { if (vivo) setEventos([]); });
    return () => { vivo = false; };
  }, [dia]);
  useEffect(() => {
    if (!dia || !s.tocando) return;
    const t = setInterval(() => setS((x) => (x.t >= ate ? { ...x, tocando: false } : { ...x, t: Math.min(ate, x.t + 200 * x.vel) })), 200);
    return () => clearInterval(t);
  }, [dia, s.tocando, ate]);
  // O estado só muda quando passa por um acontecimento.
  const passou = eventos ? eventos.filter((e) => e.em <= s.t).length : 0;
  const agentes = useMemo(() => {
    if (!eventos || !st) return [];
    const parcial: Pick<OfficeSnapshot, 'agentes' | 'looks' | 'equipes' | 'placar'> = { ...st, agentes: stateAt(eventos, eventos[passou - 1]?.em ?? 0) };
    return mergeAgents(config, parcial).filter((a) => !a.look.oculto);
  }, [eventos, passou, config]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!dia || !eventos) return undefined;
  return { dia, eventos, de, ate, agentes, ...s, set: (p) => setS((x) => ({ ...x, ...p })) };
}
export const today = () => dayKey(Date.now());
