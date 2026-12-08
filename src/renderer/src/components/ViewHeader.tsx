import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Faixa de 38 px no topo do painel: serve de barra de título (arrastar) e de cabeçalho da tela. */
export function ViewHeader({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <header className={cn('drag flex h-[var(--titlebar)] shrink-0 items-center gap-1 pl-2 pr-[calc(var(--titlebar-controls)+8px)]', className)}>
      {children}
    </header>
  );
}

/** Aba do cabeçalho, como a aba de conversa do OpenBot: ícone, nome e um rótulo apagado. */
export function HeaderTab({ icon, title, sub, trailing, className }: { icon?: ReactNode; title: string; sub?: string; trailing?: ReactNode; className?: string }) {
  return (
    <span className={cn('flex h-7 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-sm', className)}>
      {icon}
      <span className="truncate font-semibold">{title}</span>
      {sub && <span className="truncate text-text-faint">· {sub}</span>}
      {trailing}
    </span>
  );
}
