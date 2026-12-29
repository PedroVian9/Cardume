import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, History, Newspaper, Printer, Star } from 'lucide-react';
import type { OfficePaper } from '../../../../shared/office';
import { useOffice } from '@/lib/office';
import { play } from '@/lib/office-sound';
import { errMsg } from '@/lib/utils';
import { Button } from '../ui/button';
import { Who } from './bits';
import { today } from './replay';

const extenso = (d: string) => { const [a, m, x] = d.split('-').map(Number) as [number, number, number]; return new Date(a, m - 1, x).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };

/** O jornal do dia, impresso no fim da tarde com o que aconteceu no escritório. */
export function Paper({ onReplay }: { onReplay: (dia: string) => void }) {
  const { st, porChave, nome } = useOffice();
  const [dias, setDias] = useState<{ dia: string; jornal: boolean }[]>([]);
  const [dia, setDia] = useState(today());
  const [jornal, setJornal] = useState<OfficePaper | null>();
  const [erro, setErro] = useState<string>();
  useEffect(() => { void window.cardume.officeDays().then(setDias).catch(() => {}); }, [st?.jornalDeHoje]);
  useEffect(() => { let vivo = true; setJornal(undefined); setErro(undefined); window.cardume.officePaper(dia).then((p) => { if (vivo) setJornal(p); }).catch((e) => { if (vivo) setErro(errMsg(e)); }); return () => { vivo = false; }; }, [dia, st?.jornalDeHoje]);
  const lista = [...new Set([today(), ...dias.map((d) => d.dia)])].sort();
  const i = lista.indexOf(dia);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
      <div className="mx-auto flex max-w-[860px] items-center gap-2 pb-4">
        <Button size="icon" variant="ghost" aria-label="Dia anterior" disabled={i <= 0} onClick={() => setDia(lista[i - 1]!)}><ChevronLeft /></Button>
        <span className="min-w-[230px] text-center text-sm font-medium first-letter:uppercase">{extenso(dia)}</span>
        <Button size="icon" variant="ghost" aria-label="Dia seguinte" disabled={i >= lista.length - 1} onClick={() => setDia(lista[i + 1]!)}><ChevronRight /></Button>
        <span className="flex-1" />
        <Button onClick={() => onReplay(dia)}><History />Rever o dia</Button>
        {dia === today() && <Button variant="primary" onClick={() => { play('papel'); void window.cardume.officePrintPaper().then(setJornal).catch((e) => setErro(errMsg(e))); }}><Printer />Imprimir agora</Button>}
      </div>
      {erro && <p role="alert" className="text-center text-sm text-danger-text">{erro}</p>}
      {jornal && (
        <article className="of-papel fade-up selectable mx-auto max-w-[860px] px-12 pb-12 pt-9">
          <header className="border-b-4 border-double border-[#2a2620] pb-3 text-center"><h1 className="text-[44px] font-black leading-none tracking-tight">Diário do Escritório</h1><p className="mt-3 flex justify-between text-xs"><span className="first-letter:uppercase">{extenso(jornal.dia)}</span><span>{jornal.previa ? 'Prévia do dia' : `Impresso às ${new Date(jornal.impressoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}</span></p></header>
          <h2 className="mt-6 text-[32px] font-bold leading-[1.1]">{jornal.manchete}</h2><p className="mt-2 text-[17px] italic leading-6 text-[#5a5348]">{jornal.linhaFina}</p>
          <div className="mt-5 flex border-y border-[#2a262055]">{jornal.numeros.map((n) => <div key={n.rotulo} className="flex-1 border-r border-[#2a262033] py-3 text-center last:border-0"><strong className="block text-2xl font-bold tabular-nums">{n.valor}</strong><span className="text-xs text-[#5a5348]">{n.rotulo}</span></div>)}</div>
          <div className="mt-6 flex gap-8">
            <div className="flex-1 columns-2 gap-7 [column-rule:1px_solid_#2a262033] max-[1000px]:columns-1">{jornal.colunas.map((c) => <section key={c.agente} className="mb-5 break-inside-avoid"><h3 className="flex items-center gap-2 text-[17px] font-bold"><Who a={porChave.get(c.agente)} size={34} />{nome(c.agente)}</h3><p className="mt-1 text-[15px] leading-[22px]">{c.texto}</p></section>)}{!jornal.colunas.length && <p className="text-[15px]">Dia calmo: ninguém trabalhou.</p>}</div>
            {jornal.destaque && <aside className="flex w-[180px] shrink-0 flex-col items-center self-start border border-[#2a262055] p-4 text-center"><span className="flex items-center gap-1 text-xs font-bold"><Star className="size-3.5" fill="currentColor" />Destaque do dia</span><span className="my-3 flex"><Who a={porChave.get(jornal.destaque.agente)} size={92} /></span><strong className="text-lg font-bold">{nome(jornal.destaque.agente)}</strong><span className="text-sm">{jornal.destaque.pontos} pontos</span></aside>}
          </div>
        </article>
      )}
      {jornal === null && <div className="mx-auto mt-16 flex max-w-[380px] flex-col items-center gap-3 text-center text-sm text-text-muted"><Newspaper className="size-8" />{dia === today() ? `O jornal sai ${st?.ajustes.jornal.ativo ? `às ${st.ajustes.jornal.hora}` : 'quando você imprimir'}.` : 'Neste dia o jornal não saiu.'}</div>}
    </div>
  );
}
