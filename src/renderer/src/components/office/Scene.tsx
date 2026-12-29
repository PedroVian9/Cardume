import { memo, useMemo, type ReactNode } from 'react';
import { FURNITURE, type OfficeItem } from '../../../../shared/office-layout';
import type { OfficeDay, Weather } from '../../../../shared/office';
import { light, stageBounds, type View } from '@/lib/office-iso';
import { enfeites, janelas, type Wall } from './cena';
import { sprite } from './furniture';

// O que se mexe no cenário parado (chuva e neve nas janelas, luzes de Natal), a camada de SVG do tamanho do mundo e a prévia
// de um móvel. O cenário em si é pintado num canvas (`cena.ts`).

/** Chuva, neve e luzes piscando. Cada fase é uma camada inteira animada de uma vez, em vez de centenas de animações. */
export const Vivos = memo(function Vivos({ paredes, view, dia, tempo }: { paredes: Wall[]; view: View; dia: OfficeDay; tempo: Weather }) {
  const cai = tempo === 'chuva' || tempo === 'neve';
  const natal = dia.feriado === 'natal' && !dia.ocasiao;
  const b = stageBounds(view);
  const fases = useMemo(() => {
    const out: string[][] = [[], [], []];
    const cheias = paredes.flatMap((w) => w.trechos.filter((t) => t.tipo === 'parede').map((t) => ({ w, t })));
    const r = tempo === 'chuva' ? 0 : 1.4;
    if (cai) for (const { w, t } of cheias) janelas(t.ate - t.de).forEach((u, i) => [0.2, 0.55, 0.9, 1.3, 1.6].forEach((x, k) => {
      const [px, py] = w.at(t.de + u + x, 2.05);
      out[(k * 2 + i) % 3]!.push(r ? `M${(px - r).toFixed(1)} ${py.toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z` : `M${px.toFixed(1)} ${py.toFixed(1)}l-1.5 7`);
    }));
    return out;
  }, [paredes, tempo, cai]);
  const luzes = useMemo(() => {
    const out = [new Map<string, string>(), new Map<string, string>()];
    if (natal) for (const w of paredes) for (const t of w.trechos) if (t.tipo === 'parede') enfeites(t.ate - t.de, dia)?.pecas.forEach(({ u, z, cor }, i) => {
      const [x, y] = w.at(t.de + u, z);
      const m = out[i % 2]!;
      m.set(cor, `${m.get(cor) ?? ''}M${(x - 4).toFixed(1)} ${(y + 4).toFixed(1)}a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z`);
    });
    return out;
  }, [paredes, dia, natal]);
  if (!cai && !natal) return null;
  const caixa = { style: { left: b.x, top: b.y, width: b.w, height: b.h, zIndex: 1, animationDelay: '0s' }, viewBox: `${b.x} ${b.y} ${b.w} ${b.h}`, 'aria-hidden': true } as const;
  return (
    <>
      {cai && fases.map((f, k) => (
        <svg key={k} {...caixa} className={`pointer-events-none absolute ${tempo === 'chuva' ? 'of-gota' : 'of-floco'}`} style={{ ...caixa.style, animationDelay: `${-k * (tempo === 'chuva' ? 0.3 : 1.13)}s` }}>
          <path d={f.join('')} fill={tempo === 'chuva' ? 'none' : '#fff'} stroke={tempo === 'chuva' ? '#cfe6ff' : 'none'} opacity=".8" />
        </svg>
      ))}
      {natal && luzes.map((m, k) => (
        <svg key={`l${k}`} {...caixa} className="of-pisca pointer-events-none absolute" style={{ ...caixa.style, animationDelay: `${-k * 0.95}s` }}>
          {[...m].map(([cor, d]) => <path key={cor} d={d} fill={cor} opacity=".65" />)}
        </svg>
      ))}
    </>
  );
});

/** Camada de SVG do tamanho do mundo, rente ao chão. */
export function Overlay({ view, children, z = 900 }: { view: View; children: ReactNode; z?: number }) {
  const b = stageBounds(view);
  return <svg className="pointer-events-none absolute" style={{ left: b.x, top: b.y, width: b.w, height: b.h, zIndex: z, overflow: 'visible' }} viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`}>{children}</svg>;
}

/** Um móvel sozinho, para o catálogo. */
export function FurniturePreview({ item, size = 72 }: { item: Pick<OfficeItem, 'tipo' | 'cor' | 'modelo'>; size?: number }) {
  const spec = FURNITURE[item.tipo];
  const slices = useMemo(() => {
    if (item.tipo === 'tapete') return [];
    return [...sprite(item.tipo, item.tipo === 'mesa' || item.tipo === 'mesa-chefe' ? 2 : 0, false, { cor: item.cor ?? spec.cores[0]!, modelo: item.modelo, tela: '#7c4dff' })].sort((a, b) => a.depth - b.depth);
  }, [item.tipo, item.cor, item.modelo, spec]);
  if (item.tipo === 'tapete') {
    const c = item.cor ?? spec.cores[0]!;
    return <svg width={size} height={size} viewBox="-70 -20 140 120">{item.modelo === 'redondo' ? <><ellipse cx="0" cy="40" rx="60" ry="30" fill={light(c, 0.12)} /><ellipse cx="0" cy="40" rx="50" ry="25" fill={c} /></> : <><path d="M0 0L64 32L0 64L-64 32Z" transform="translate(0 8)" fill={light(c, 0.12)} /><path d="M0 0L54 27L0 54L-54 27Z" transform="translate(0 13)" fill={c} /></>}</svg>;
  }
  const x0 = Math.min(...slices.map((s) => s.x)), y0 = Math.min(...slices.map((s) => s.y));
  const x1 = Math.max(...slices.map((s) => s.x + s.w)), y1 = Math.max(...slices.map((s) => s.y + s.h));
  // Pequenos não ficam gigantes: a janela tem um tamanho mínimo.
  const w = Math.max(x1 - x0, 76), h = Math.max(y1 - y0, 76);
  return (
    <svg width={size} height={size} viewBox={`${(x0 + x1 - w) / 2} ${(y0 + y1 - h) / 2} ${w} ${h}`} aria-hidden>
      {slices.flatMap((s, i) => s.shapes.map((p, k) => <path key={`${i}.${k}`} d={p.d} fill={p.f} stroke={p.f} strokeWidth=".5" opacity={p.o} />))}
    </svg>
  );
}
