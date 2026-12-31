import { cn } from '@/lib/utils';

/** Marca do Maestro: a batuta e o gesto que ela faz. */
export function MaestroMark({ size = 24, rege, className }: { size?: number; /** Regendo agora. */ rege?: boolean; className?: string }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 48 48" className={cn('shrink-0', className)}>
      <rect width="48" height="48" rx="14" fill="#7c4dff" />
      <g fill="none" stroke="#fff" strokeLinecap="round">
        <path d="M27 11.5a13 13 0 0 1 9.6 9.4" strokeWidth="2.6" opacity=".55" className={rege ? 'of-pisca' : undefined} />
        <path d="M28.6 5.8a19 19 0 0 1 13.6 13.4" strokeWidth="2.6" opacity=".28" className={rege ? 'of-pisca' : undefined} />
        <g className={rege ? 'mz-rege' : undefined}><path d="M17.5 31.5L32 16.5" strokeWidth="3.2" /><circle cx="14.6" cy="34.4" r="4.6" fill="#fff" stroke="none" /></g>
      </g>
    </svg>
  );
}
