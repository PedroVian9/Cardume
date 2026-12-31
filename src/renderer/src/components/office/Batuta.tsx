import { useLayoutEffect, useRef } from 'react';
import type { MaestroAction } from '../../../../shared/office-maestro';
import { footprint, spacesOf, type OfficeLayout } from '../../../../shared/office-layout';
import { outline, project, type View } from '@/lib/office-iso';
import { cn } from '@/lib/utils';
import { MaestroMark } from '../ui/maestro-mark';
import { Overlay } from './Scene';

/** Onde a ação aconteceu na planta: o móvel, a mesa do agente ou a sala. */
function lugar(l: OfficeLayout, a: MaestroAction) {
  const f = a.foco;
  const i = f?.item ? l.itens.find((x) => x.id === f.item) : f?.agente ? l.itens.find((x) => x.agente === f.agente) : undefined;
  return i ? footprint(i) : f?.sala ? spacesOf(l).find((s) => s.id === f.sala) : undefined;
}

/** O contorno aceso no chão, debaixo de quem anda. */
export function BatutaChao({ view, layout, acao }: { view: View; layout: OfficeLayout; acao?: MaestroAction }) {
  const r = acao && lugar(layout, acao);
  return r ? <Overlay view={view} z={60_500}><polygon key={acao.id} points={outline(view, r)} className="mz-luz" fill="#a585ff" stroke="#c9b6ff" strokeWidth="3" strokeLinejoin="round" /></Overlay> : null;
}

/** A batuta voa de um lugar ao outro e diz o que acabou de fazer. */
export function Batuta({ view, layout, acao, calmo }: { view: View; layout: OfficeLayout; acao?: MaestroAction; calmo: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const onde = useRef<{ x: number; y: number; view: View; id?: string }>(undefined);
  const r = acao && lugar(layout, acao);
  const ultima = useRef<MaestroAction>(undefined);
  if (r) ultima.current = acao;
  useLayoutEffect(() => {
    const d = el.current;
    if (!d || !r) return;
    const [x, y] = project(view, r.x + r.w / 2, r.y + r.h / 2, 1.1);
    const antes = onde.current;
    // Voa só entre ações. A câmera girando leva junto, sem atraso.
    const voa = !calmo && !!antes && antes.id !== acao?.id && antes.view === view;
    if (voa) d.getAnimations().forEach((a) => a.cancel());
    d.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    if (voa && antes) {
      const mx = (antes.x + x) / 2, my = Math.min(antes.y, y) - 60 - Math.hypot(x - antes.x, y - antes.y) * 0.15;
      d.animate([{ transform: `translate3d(${antes.x}px,${antes.y}px,0)` }, { transform: `translate3d(${mx}px,${my}px,0)` }, { transform: `translate3d(${x}px,${y}px,0)` }], { duration: 620, easing: 'cubic-bezier(.4,0,.2,1)' });
    }
    onde.current = { x, y, view, id: acao?.id };
  });
  return (
    <div ref={el} aria-hidden={!r} role="status" className={cn('pointer-events-none absolute left-0 top-0 transition-opacity duration-300', r ? 'opacity-100' : 'opacity-0')} style={{ zIndex: 90_000 }}>
      <div className="absolute bottom-0 left-0 flex w-max max-w-[300px] flex-col items-center gap-1" style={{ transform: 'translateX(-50%) scale(var(--placa))', transformOrigin: '50% 100%' }}>
        {ultima.current?.texto && <span key={ultima.current.id} className="of-vidro pop max-w-full truncate rounded-lg px-2.5 py-1 text-xs font-semibold">{ultima.current.texto}</span>}
        <span className="drop-shadow-[0_6px_10px_rgb(0_0_0/0.5)]"><MaestroMark size={32} rege={!!r && !calmo} /></span>
      </div>
    </div>
  );
}
