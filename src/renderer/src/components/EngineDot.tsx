import type { EngineName } from '../../../shared/api';
import { cn } from '@/lib/utils';

export const ENGINE_LABEL: Record<EngineName, string> = { claude: 'Claude Code', codex: 'Codex' };

/** Marca do motor: asterisco laranja para Claude Code, nó verde para Codex. */
export function EngineIcon({ motor, className }: { motor: EngineName; className?: string }) {
  if (motor === 'claude') {
    return (
      <svg viewBox="0 0 16 16" className={cn('size-3.5 shrink-0', className)} aria-label="Claude Code">
        {[0, 30, 60, 90, 120, 150].map((r) => <rect key={r} x="7.1" y="1.2" width="1.8" height="13.6" rx=".9" fill="#e0764a" transform={`rotate(${r} 8 8)`} />)}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" className={cn('size-3.5 shrink-0', className)} aria-label="Codex">
      <circle cx="8" cy="8" r="6.2" fill="none" stroke="#dcdcdc" strokeWidth="1.6" />
      <path d="M5.4 6.3 7.3 8l-1.9 1.7M8.6 10h2" stroke="#dcdcdc" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
