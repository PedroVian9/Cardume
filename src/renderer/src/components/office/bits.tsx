import { createContext, useContext, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import type { AgentKey } from '../../../../shared/office';
import type { Tab } from '../Sidebar';
import { useOffice, type OfficeAgent } from '@/lib/office';
import { cn } from '@/lib/utils';
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from '../ui/menu';
import { DressedFace } from './Bot';
import { faceState } from './Stage';

export type OfficeScreen = 'planta' | 'quadro' | 'equipes' | 'conversas' | 'jornal' | 'ajustes';
/** Para onde o escritório leva a pessoa. */
export interface OfficeNav {
  go: (tela: OfficeScreen, extra?: { agente?: AgentKey; sala?: string }) => void;
  openChat: (chatId: string) => void;
  editAgent: (nome: string, pasta?: string, arquivo?: string) => void;
  openTab: (t: Tab) => void;
}
export const OfficeNavCtx = createContext<OfficeNav>({ go: () => {}, openChat: () => {}, editAgent: () => {}, openTab: () => {} });
export const useOfficeNav = () => useContext(OfficeNavCtx);

export function Who({ a, size = 24, vivo }: { a?: OfficeAgent; size?: number; vivo?: boolean }) {
  return a
    ? <DressedFace nome={a.nome} rosto={a.agente?.rosto} cor={a.agente?.cor} humor={a.agente?.humor} look={a.look} size={size} state={vivo ? faceState(a) : 'idle'} />
    : <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-surface-hover text-text-dim" style={{ width: size, height: size }}>?</span>;
}

/** Botão com cara de campo que abre um menu. */
export function Pick<T extends string>({ value, options, onChange, placeholder = 'Escolher', className, disabled }: {
  value?: T; options: { id: T; nome: string; icone?: ReactNode; hint?: string }[]; onChange: (v: T) => void; placeholder?: string; className?: string; disabled?: boolean;
}) {
  const atual = options.find((o) => o.id === value);
  return (
    <MenuRoot>
      <MenuTrigger asChild disabled={disabled}>
        <button type="button" className={cn('flex h-[38px] w-full items-center gap-2 rounded-md border border-border-strong bg-black/10 px-[11px] text-left text-md outline-none transition-colors hover:border-text-muted/40 focus-visible:border-text-muted/60 disabled:opacity-50', className)}>
          {atual?.icone && <span className="flex shrink-0 [&>svg]:size-4">{atual.icone}</span>}
          <span className={cn('min-w-0 flex-1 truncate', !atual && 'text-text-dim')}>{atual?.nome ?? placeholder}</span>
          <ChevronDown className="size-4 shrink-0 text-text-muted" />
        </button>
      </MenuTrigger>
      <MenuContent className="min-w-[var(--radix-dropdown-menu-trigger-width)]">
        {options.map((o) => <MenuItem key={o.id} large={!!o.icone} icon={o.icone} checked={o.id === value} hint={o.hint} onSelect={() => onChange(o.id)}>{o.nome}</MenuItem>)}
        {!options.length && <p className="px-2 py-1.5 text-sm text-text-muted">Nada para escolher.</p>}
      </MenuContent>
    </MenuRoot>
  );
}

export function PickAgent({ value, onChange, vazio = 'Ninguém', so }: { value?: AgentKey; onChange: (k?: AgentKey) => void; vazio?: string; so?: AgentKey[] }) {
  const { todos } = useOffice();
  const lista = todos.filter((a) => !a.visitante && (!so || so.includes(a.chave)));
  return <Pick value={value ?? ''} onChange={(v) => onChange(v || undefined)} options={[{ id: '', nome: vazio }, ...lista.map((a) => ({ id: a.chave, nome: a.titulo, icone: <Who a={a} size={22} /> }))]} />;
}

/** Vários agentes: fichas que ligam e desligam. */
export function PickAgents({ value, onChange }: { value: AgentKey[]; onChange: (v: AgentKey[]) => void }) {
  const { todos } = useOffice();
  return (
    <div className="flex max-h-[190px] flex-wrap gap-1.5 overflow-y-auto rounded-md border border-border-strong bg-black/10 p-2">
      {todos.filter((a) => !a.visitante).map((a) => {
        const on = value.includes(a.chave);
        return (
          <button key={a.chave} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((k) => k !== a.chave) : [...value, a.chave])}
            className={cn('flex h-8 items-center gap-1.5 rounded-full border pl-1 pr-2.5 text-sm transition-colors', on ? 'border-accent bg-accent/20 text-text' : 'border-transparent bg-surface text-text-muted hover:text-text')}>
            <Who a={a} size={24} />{a.titulo}{on && <Check className="size-3.5 text-accent-text" />}
          </button>
        );
      })}
    </div>
  );
}

export function Chip({ children, cor, className, title }: { children: ReactNode; cor?: string; className?: string; title?: string }) {
  return <span title={title} className={cn('inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-white/[0.06] px-2 text-[11px] font-medium text-text-secondary [&_svg]:size-3', className)} style={cor ? { background: `${cor}26`, color: cor } : undefined}>{children}</span>;
}

export function Segment<T extends string | number>({ value, options, onChange, className }: { value: T; options: { id: T; nome: ReactNode; title?: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div role="tablist" className={cn('flex h-8 items-center rounded-full bg-black/25 p-0.5', className)}>
      {options.map((o) => (
        <button key={String(o.id)} role="tab" title={o.title} aria-selected={o.id === value} onClick={() => onChange(o.id)}
          className={cn('flex h-7 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors [&_svg]:size-3.5', o.id === value ? 'bg-surface-hover text-text' : 'text-text-muted hover:text-text')}>{o.nome}</button>
      ))}
    </div>
  );
}

/** Página do escritório que não é a planta: título, descrição e ações, com rolagem. */
export function Page({ title, text, actions, children, largo }: { title: string; text?: string; actions?: ReactNode; children: ReactNode; largo?: boolean }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className={cn('mx-auto flex min-h-full w-full flex-col gap-5 px-6 py-6', largo ? 'max-w-[1500px]' : 'max-w-[860px]')}>
        <header className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold">{title}</h1>
            {text && <p className="mt-0.5 text-sm text-text-muted">{text}</p>}
          </div>
          {actions}
        </header>
        {children}
      </div>
    </div>
  );
}
