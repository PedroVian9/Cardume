import type { ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Alert({ children, tom = 'erro' }: { children: ReactNode; tom?: 'erro' | 'aviso' | 'info' }) {
  return (
    <div className={cn('flex items-start gap-2 rounded-lg px-3 py-2 text-sm', tom === 'erro' ? 'bg-danger/12 text-danger-text' : tom === 'aviso' ? 'bg-warning/12 text-warning' : 'bg-surface text-text-muted')}>
      <CircleAlert className="mt-px size-4 shrink-0" />
      <span className="selectable">{children}</span>
    </div>
  );
}
