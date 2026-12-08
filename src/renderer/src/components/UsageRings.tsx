import { useEffect, useState } from 'react';
import { Tooltip as T } from 'radix-ui';
import { Gauge, RefreshCw } from 'lucide-react';
import type { EngineName, UsageInfo, UsageWindow } from '../../../shared/api';
import { cn } from '@/lib/utils';
import { EngineIcon, ENGINE_LABEL } from './EngineDot';

// Limites de uso no trilho da esquerda, como o OpenBot: um anel por motor. O anel de fora é a
// janela curta (5 horas), o de dentro a longa (semanal); o arco mostra quanto ainda resta.
// Passar o mouse abre o quadro "Uso" com barras, porcentagem e quando cada janela renova.

const ENGINES: EngineName[] = ['claude', 'codex'];
const REFRESH_MS = 5 * 60_000;

let cache: Partial<Record<EngineName, UsageInfo[]>> = {};
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;

// Turnos em andamento: de qual conta cada chat está gastando agora.
const active = new Map<string, { motor: EngineName; dir: string }>();
const norm = (s: string) => s.replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase();
const isActive = (info: UsageInfo) =>
  [...active.values()].some((a) => a.motor === info.motor && (info.pasta ? norm(a.dir) === norm(info.pasta) : a.dir === ''));

/** Lê os limites (o processo principal controla o ritmo e guarda a última leitura boa). */
export function loadUsage(atualizar = false): Promise<void> {
  if (loading && !atualizar) return loading;
  loading = window.cardume.usage(atualizar).then((u) => {
    cache = u;
    listeners.forEach((l) => l());
  }).catch(() => {}).finally(() => { loading = null; });
  return loading;
}

function useUsage() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    void loadUsage();
    // Com a janela escondida não consulta; ao voltar, atualiza.
    const refresh = () => { if (!document.hidden) void loadUsage(); };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    // Depois de cada resposta o uso muda: relê (o processo principal segura o ritmo).
    const off = window.cardume.onRunEvent((ev) => {
      if (ev.tipo === 'conta') { active.set(ev.chatId, { motor: ev.motor, dir: ev.dir }); l(); }
      else if (ev.tipo === 'fim') { active.delete(ev.chatId); l(); refresh(); }
    });
    return () => { listeners.delete(l); clearInterval(timer); document.removeEventListener('visibilitychange', refresh); off(); };
  }, []);
  return cache;
}

const remaining = (w?: UsageWindow) => (w ? Math.max(0, Math.min(100, 100 - w.usadoPct)) : undefined);
const toneOf = (left: number) => (left <= 10 ? 'var(--danger)' : left <= 25 ? 'var(--warning)' : 'var(--success)');

export function UsageRings({ onOpen }: { onOpen: () => void }) {
  const usage = useUsage();
  return (
    <T.Provider delayDuration={120} skipDelayDuration={300}>
      {ENGINES.flatMap((m) => (Array.isArray(usage[m]) ? usage[m]! : []).map((info, i) => (
        <UsageRing key={`${m}:${info.conta ?? i}`} info={info} ativo={isActive(info)} multi={(usage[m]?.length ?? 0) > 1} onOpen={onOpen} />
      )))}
    </T.Provider>
  );
}

function UsageRing({ info, multi, ativo, onOpen }: { info: UsageInfo; multi: boolean; ativo: boolean; onOpen: () => void }) {
  const [outer, inner] = [info.janelas[0], info.janelas[1]];
  const quem = `${ENGINE_LABEL[info.motor]}${info.email ?? (multi ? info.conta : undefined) ? ` (${info.email ?? info.conta})` : ''}`;
  const label = `${ativo ? 'Em uso agora. ' : ''}${info.janelas.length
    ? `Uso de ${quem}: ${info.janelas.map((w) => `${w.nome} ${Math.round(remaining(w)!)}% restante`).join(', ')}. Abrir contas`
    : `Uso de ${quem}: ${info.erro ?? 'sem dados'}`}`;
  return (
    <T.Root>
      <T.Trigger asChild>
        <button aria-label={label} onClick={onOpen}
          className="relative flex size-9 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-white/[0.04]">
          {ativo && (
            <svg viewBox="0 0 34 34" className="pointer-events-none absolute inset-0 size-9 animate-spin [animation-duration:1.6s] motion-reduce:animate-none" aria-hidden>
              <circle cx="17" cy="17" r="16.4" fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="22 82" />
            </svg>
          )}
          <svg viewBox="0 0 34 34" className="size-[34px]" aria-hidden>
            {/* Os arcos começam no topo e correm no sentido do relógio. */}
            <g transform="rotate(-90 17 17)">
              <Ring r={15.875} left={remaining(outer)} />
              {inner && <Ring r={11.375} left={remaining(inner)} />}
            </g>
            <foreignObject x="11" y="11" width="12" height="12">
              <EngineIcon motor={info.motor} className={cn('size-3', !info.janelas.length && 'opacity-50 grayscale')} />
            </foreignObject>
          </svg>
        </button>
      </T.Trigger>
      <T.Portal>
        <T.Content side="right" align="end" sideOffset={8} collisionPadding={8}
          className="pop z-50 w-[340px] rounded-md bg-[rgb(20_20_20/0.65)] p-2 shadow-[0_0_0_1px_rgb(255_255_255/0.11),0_8px_24px_rgb(0_0_0/0.35)] backdrop-blur-xl">
          <UsageCard info={info} multi={multi} ativo={ativo} />
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

function Ring({ r, left }: { r: number; left?: number }) {
  return (
    <g fill="none" strokeWidth={2.25}>
      <circle cx="17" cy="17" r={r} stroke="var(--text-muted)" strokeOpacity={0.15} />
      {left !== undefined && left > 0 && (
        <circle cx="17" cy="17" r={r} pathLength={100} strokeDasharray={`${left} 100`} strokeLinecap="round" stroke={toneOf(left)} />
      )}
    </g>
  );
}

function UsageCard({ info, multi, ativo }: { info: UsageInfo; multi: boolean; ativo: boolean }) {
  return (
    <>
      <header className="mb-2 flex h-[18px] items-center gap-2 pl-1">
        <Gauge className="size-4" />
        <h2 className="text-[13px] font-semibold leading-[18px]">Uso</h2>
        <button onClick={() => void loadUsage(true)} title="Ler de novo" className="ml-auto flex size-5 items-center justify-center rounded-md text-text-muted hover:text-text">
          <RefreshCw className="size-3" />
        </button>
      </header>
      <div className="flex gap-2 rounded-md p-1">
        <EngineIcon motor={info.motor} className="size-4 shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex h-4 items-center gap-1.5 text-xs">
            <strong className="font-semibold">{ENGINE_LABEL[info.motor]}</strong>
            {(info.email ?? (multi ? info.conta : undefined)) && <span className="truncate text-text-muted">{info.email ?? info.conta}</span>}
            {info.plano && <span className="text-text-muted">{info.plano}</span>}
            {ativo && (
              <span className="ml-auto flex items-center gap-1 text-accent">
                <span className="size-1.5 animate-pulse rounded-full bg-accent" />em uso agora
              </span>
            )}
          </span>
          {info.janelas.length ? info.janelas.map((w) => <WindowRow key={w.nome} w={w} />) : (
            <span className="text-xs leading-4 text-text-muted">{info.erro ?? 'Sem dados de uso.'}</span>
          )}
        </div>
      </div>
    </>
  );
}

function WindowRow({ w }: { w: UsageWindow }) {
  const left = remaining(w)!;
  return (
    <span className="flex h-4 items-center gap-2 text-xs leading-4">
      <span className="w-[49px] shrink-0 text-text-muted">{w.nome}</span>
      <span className="h-1 w-[81px] shrink-0 overflow-hidden rounded-full bg-white/[0.035]">
        <span className="block h-full rounded-full" style={{ width: `${left}%`, background: left <= 25 ? toneOf(left) : '#dcdcdc' }} />
      </span>
      <strong className="shrink-0 font-semibold">{Math.round(left)}% restante</strong>
      {w.renovaEm && <span className="ml-auto shrink-0 text-text-muted" title={`Renova em ${new Date(w.renovaEm).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}>{untilLabel(w.renovaEm)}</span>}
    </span>
  );
}

/** "2 h 56 min", "3 d 23 h", "12 min". */
export function untilLabel(ts: number, now = Date.now()): string {
  const min = Math.max(0, Math.round((ts - now) / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${min % 60} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}
