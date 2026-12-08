import type { ReactNode } from 'react';
import { DropdownMenu as M } from 'radix-ui';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export const MenuRoot = M.Root;
export const MenuTrigger = M.Trigger;

export function MenuContent({ children, align = 'start', className, side }: { children: ReactNode; align?: 'start' | 'end' | 'center'; className?: string; side?: 'top' | 'bottom' }) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        side={side}
        sideOffset={6}
        collisionPadding={8}
        className={cn('pop z-50 max-h-[min(460px,var(--radix-dropdown-menu-content-available-height))] min-w-[200px] overflow-y-auto rounded-card border border-border-strong bg-surface-raised p-1.5 shadow-2xl shadow-black/50 outline-none', className)}
      >
        {children}
      </M.Content>
    </M.Portal>
  );
}

export function MenuItem({ children, icon, onSelect, checked, hint, danger }: {
  children: ReactNode; icon?: ReactNode; onSelect: () => void; checked?: boolean; hint?: ReactNode; danger?: boolean;
}) {
  return (
    <M.Item
      onSelect={onSelect}
      className={cn(
        'flex h-8 cursor-pointer items-center gap-2 rounded-[10px] px-2 text-sm outline-none data-[highlighted]:bg-surface-hover [&_svg]:size-4',
        danger ? 'text-danger-text' : 'text-text',
      )}
    >
      {icon && <span className="flex size-5 shrink-0 items-center justify-center text-text-muted">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="shrink-0 text-xs text-text-muted">{hint}</span>}
      {checked && <Check className="shrink-0 text-text" />}
    </M.Item>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <M.Label className="px-2 pb-1 pt-2 text-xs font-medium text-text-muted">{children}</M.Label>;
}

export function MenuSeparator() {
  return <M.Separator className="mx-1 my-1.5 h-px bg-border-strong" />;
}
