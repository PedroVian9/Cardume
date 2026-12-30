import { useEffect, useState } from 'react';
import { Copy, Download, ExternalLink, KeyRound, Loader2, LogIn, RefreshCw, X } from 'lucide-react';
import type { EngineName, InstallPlan, LoginProgressEvent } from '../../../shared/api';
import { startInstall, useInstalls } from '@/lib/install';
import { Input } from './ui/input';
import { ENGINE_LABEL } from './EngineDot';

export interface LoginState {
  progress?: LoginProgressEvent;
  dispositivo: boolean;
}

/** Quem faz cada programa, o que ele pede e onde ler mais (páginas oficiais). */
export const ENGINE_INFO: Record<EngineName, { de: string; site: string; conta: string; planos: string; ajuda: string }> = {
  claude: {
    de: 'da Anthropic', site: 'claude.ai', conta: 'Precisa de um plano pago do Claude. O plano grátis não inclui o Claude Code.',
    planos: 'https://claude.com/pricing', ajuda: 'https://code.claude.com/docs/en/setup',
  },
  codex: {
    de: 'da OpenAI', site: 'chatgpt.com', conta: 'Entra com a sua conta do ChatGPT.',
    planos: 'https://chatgpt.com/pricing', ajuda: 'https://github.com/openai/codex#quickstart',
  },
};

/** Botão que instala o programa oficial, o andamento e, se falhar, o motivo com outra saída. */
export function InstallEngine({ motor }: { motor: EngineName }) {
  const s = useInstalls().por[motor];
  const [plano, setPlano] = useState<InstallPlan>();
  useEffect(() => { window.cardume.installPlan(motor).then(setPlano).catch(() => setPlano(undefined)); }, [motor]);
  const info = ENGINE_INFO[motor];
  const nome = ENGINE_LABEL[motor];
  if (s?.inicio) return <Progress motor={motor} inicio={s.inicio} texto={s.etapa === 'instalando' ? `Instalando o ${nome}…` : `Baixando o ${nome}…`} />;
  return (
    <div className="flex flex-col gap-2 text-sm">
      {s?.erro && (
        <div role="alert" className="rounded-lg bg-danger/12 px-3 py-2 text-danger-text">
          <p>{s.erro}</p>
          {s.detalhe && (
            <details className="mt-1 text-xs">
              <summary className="cursor-pointer">Detalhes para o suporte</summary>
              <pre className="selectable mt-1 max-h-32 overflow-auto whitespace-pre-wrap font-mono text-[11px]">{s.detalhe}</pre>
            </details>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => void startInstall(motor)} className="flex h-8 items-center gap-1.5 rounded-full bg-light px-4 text-sm font-semibold text-light-fg hover:bg-white">
          {s?.erro ? <><RefreshCw className="size-4" /> Tentar de novo</> : <><Download className="size-4" /> Instalar o {nome}</>}
        </button>
        {s?.erro && (
          <a href={info.ajuda} target="_blank" rel="noreferrer" className="flex h-8 items-center gap-1.5 rounded-full px-3 text-text-muted hover:bg-surface-hover hover:text-text">
            <ExternalLink className="size-3.5" /> Ver no site oficial
          </a>
        )}
      </div>
      {!s?.erro && <p className="text-xs text-text-muted">Baixa o programa oficial {info.de} ({info.site}). Não pede senha de administrador.</p>}
      {plano && (
        <div className="text-xs text-text-muted">
          <p>Roda o instalador que está em <span className="selectable break-all font-mono text-[11px] text-text-secondary">{plano.url}</span></p>
          <details className="mt-1">
            <summary className="cursor-pointer">Ver o comando completo</summary>
            <pre className="selectable mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-surface px-3 py-2 font-mono text-[11px]">{plano.comando}</pre>
          </details>
        </div>
      )}
    </div>
  );
}

function Progress({ motor, inicio, texto }: { motor: EngineName; inicio: number; texto: string }) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, []);
  const seg = Math.max(0, Math.floor((agora - inicio) / 1000));
  return (
    <div className="flex flex-col gap-2 text-sm" role="status">
      <div className="flex items-center gap-2">
        <Loader2 className="size-4 shrink-0 animate-spin text-accent" />
        <span className="flex-1">{texto}</span>
        <span aria-hidden className="text-xs tabular-nums text-text-dim">{Math.floor(seg / 60)}:{String(seg % 60).padStart(2, '0')}</span>
        <button onClick={() => void window.cardume.cancelInstall(motor)} className="rounded-md px-2 py-1 text-xs text-text-muted hover:bg-surface-hover hover:text-text">Cancelar</button>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-surface-hover"><div className="install-bar h-full w-1/3 rounded-full bg-accent" /></div>
      <p className="text-xs text-text-muted">Pode levar alguns minutos, conforme a sua internet. Você não precisa fazer nada.</p>
    </div>
  );
}

export function LoginButtons({ motor, onLogin }: { motor: EngineName; onLogin: (dispositivo?: boolean) => void }) {
  return (
    <span className="flex items-center gap-1">
      <button onClick={() => onLogin(false)} className="flex items-center gap-1.5 rounded-full bg-light px-2.5 py-1 font-semibold text-light-fg hover:bg-white">
        <LogIn className="size-3.5" /> Entrar
      </button>
      {motor === 'codex' && (
        <button onClick={() => onLogin(true)} title="Entrar com código do dispositivo" className="flex items-center gap-1 rounded-full px-2 py-1 text-text-muted hover:bg-surface-hover hover:text-text">
          <KeyRound className="size-3.5" /> Código
        </button>
      )}
    </span>
  );
}

/** Progresso do login: o que o CLI mandou abrir, o código do dispositivo e, se pedido, o campo de código. */
export function LoginPanel({ motor, state, onSubmit, onCancel }: { motor: EngineName; state: LoginState; onSubmit: (code: string) => void; onCancel: () => void }) {
  const [code, setCode] = useState('');
  const p = state.progress;
  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-canvas p-3 text-sm">
      <div className="flex items-start gap-2">
        <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-accent" />
        <div className="flex-1">
          {state.dispositivo
            ? <>Abra o endereço abaixo e digite o código para conectar o {ENGINE_LABEL[motor]}.</>
            : <>O navegador foi aberto para você entrar no {ENGINE_LABEL[motor]}. Termine o login lá e volte aqui.</>}
        </div>
        <button onClick={onCancel} title="Cancelar login" className="flex size-6 items-center justify-center rounded-md text-text-muted hover:bg-surface-hover hover:text-text"><X className="size-3.5" /></button>
      </div>
      {p?.code && (
        <div className="flex items-center gap-2">
          <span className="selectable rounded-md bg-surface px-3 py-1.5 font-mono text-lg font-semibold tracking-[0.2em]">{p.code}</span>
          <button onClick={() => void navigator.clipboard.writeText(p.code!)} className="flex h-7 items-center gap-1 rounded-md px-2 text-xs text-text-muted hover:bg-surface-hover hover:text-text">
            <Copy className="size-3.5" /> Copiar
          </button>
        </div>
      )}
      {p?.url && (
        <a href={p.url} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1.5 text-xs text-accent hover:underline">
          <ExternalLink className="size-3.5 shrink-0" />
          <span className="truncate">{p.url}</span>
        </a>
      )}
      {p?.needsCode && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) { onSubmit(code); setCode(''); } }}>
          <Input autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="Cole aqui o código que apareceu no navegador" className="h-8 flex-1 font-mono text-xs" />
          <button type="submit" disabled={!code.trim()} className="h-8 rounded-full bg-light px-3 text-xs font-semibold text-light-fg hover:bg-white disabled:opacity-35">Enviar</button>
        </form>
      )}
      {!p?.url && !p?.code && <p className="text-xs text-text-dim">Esperando o {motor}…</p>}
    </div>
  );
}
