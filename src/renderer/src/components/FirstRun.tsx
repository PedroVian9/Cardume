import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import type { EngineName } from '../../../shared/api';
import { useInstalls } from '@/lib/install';
import { loadModels } from '@/lib/models';
import { cn, errMsg } from '@/lib/utils';
import { Dialog } from './ui/dialog';
import { ENGINE_INFO, InstallEngine, LoginButtons, LoginPanel, type LoginState } from './EngineSetup';
import { EngineIcon, ENGINE_LABEL } from './EngineDot';

export const FIRST_RUN_KEY = 'cardume.primeiroUso';

const MOTORES: EngineName[] = ['claude', 'codex'];

interface EngineCheck {
  instalado: boolean;
  versao?: string;
  logado?: boolean;
  detalhe?: string;
  /** Conta padrão do motor (vazio: o login da máquina). */
  conta: string;
}

/** Primeiro uso: instala o Claude Code e o Codex e faz o login, sem terminal e sem sair daqui. */
export function FirstRun({ open, onOpenChange, onAccounts }: { open: boolean; onOpenChange: (o: boolean) => void; onAccounts: () => void }) {
  const [checks, setChecks] = useState<Partial<Record<EngineName, EngineCheck>>>({});
  const [logins, setLogins] = useState<Partial<Record<EngineName, LoginState>>>({});
  const [erros, setErros] = useState<Partial<Record<EngineName, string>>>({});
  const [erro, setErro] = useState<string>();
  const [busy, setBusy] = useState(false);
  const { por, concluidas } = useInstalls();
  const pedido = useRef(0);

  const check = useCallback(async () => {
    // Só a conferência mais nova vale: a de antes da instalação pode terminar depois.
    const vez = ++pedido.current;
    setBusy(true);
    setErro(undefined);
    try {
      const [versions, accounts] = await Promise.all([window.cardume.cliVersions(), window.cardume.accounts()]);
      await Promise.all(MOTORES.map(async (m) => {
        const v = versions[m];
        const conta = accounts.find((a) => a.motor === m && a.padrao)?.nome ?? '';
        const st = v.instalado ? await window.cardume.accountStatus(m, conta).catch(() => undefined) : undefined;
        if (vez !== pedido.current) return;
        setChecks((c) => ({ ...c, [m]: { instalado: v.instalado, versao: v.versao, logado: st?.loggedIn, detalhe: st?.email ?? st?.detail, conta } }));
      }));
    } catch (err) {
      if (vez === pedido.current) setErro(errMsg(err));
    } finally {
      if (vez === pedido.current) setBusy(false);
    }
  }, []);

  useEffect(() => { if (open) void check(); }, [open, check, concluidas]);

  useEffect(() => window.cardume.onLoginProgress((ev) => {
    setLogins((l) => (l[ev.motor] ? { ...l, [ev.motor]: { ...l[ev.motor]!, progress: ev } } : l));
  }), []);

  const login = async (m: EngineName, conta: string, dispositivo = false) => {
    setErros((e) => ({ ...e, [m]: undefined }));
    setLogins((l) => ({ ...l, [m]: { dispositivo } }));
    try {
      await window.cardume.loginAccount(m, conta, { dispositivo });
      void loadModels(true);
    } catch (err) {
      const msg = errMsg(err);
      if (!/cancelado/i.test(msg)) setErros((e) => ({ ...e, [m]: msg }));
    } finally {
      setLogins((l) => ({ ...l, [m]: undefined }));
      void check();
    }
  };

  const done = () => {
    localStorage.setItem(FIRST_RUN_KEY, '1');
    onOpenChange(false);
  };
  const pronto = (m: EngineName) => !!checks[m]?.instalado && !!checks[m]?.logado;
  const algumPronto = MOTORES.some(pronto);

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(o) : done())} title="Vamos preparar o Cardume"
      description="Quem responde aos seus pedidos é o Claude ou o Codex. Instale um deles e entre com a sua conta. Basta um para começar.">
      <div className="flex flex-col gap-3">
        {MOTORES.map((m) => {
          const c = checks[m];
          const lg = logins[m];
          return (
            <section key={m} aria-label={ENGINE_LABEL[m]} className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center gap-3">
                <EngineIcon motor={m} className="size-6 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 text-sm font-medium">
                    {ENGINE_LABEL[m]}
                    <span className="text-xs font-normal text-text-muted">{ENGINE_INFO[m].de}{c?.versao ? ` · v${c.versao}` : ''}</span>
                  </div>
                  {pronto(m)
                    ? <p className="truncate text-xs text-text-muted">{c?.detalhe}</p>
                    : (
                      <p className="text-xs text-text-muted">
                        {ENGINE_INFO[m].conta}{' '}
                        <a href={ENGINE_INFO[m].planos} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">Ver planos <ExternalLink className="size-3" /></a>
                      </p>
                    )}
                </div>
                {!c ? <Loader2 aria-label="Verificando" className="size-4 shrink-0 animate-spin text-text-muted" />
                  : pronto(m) && <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-success"><CheckCircle2 className="size-4" /> Pronto</span>}
              </div>
              {c && !pronto(m) && (
                <>
                  <Steps instalado={c.instalado} />
                  {!c.instalado || por[m]?.inicio ? <InstallEngine motor={m} />
                    : lg ? <LoginPanel motor={m} state={lg} onSubmit={(code) => void window.cardume.loginSubmit(m, c.conta, code)} onCancel={() => void window.cardume.loginCancel(m, c.conta)} />
                    : (
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <LoginButtons motor={m} onLogin={(d) => void login(m, c.conta, d)} />
                        <span className="text-xs text-text-muted">Abre o navegador para você entrar na sua conta.</span>
                      </div>
                    )}
                  {erros[m] && <p role="alert" className="selectable whitespace-pre-wrap text-xs text-danger-text">{erros[m]}</p>}
                </>
              )}
            </section>
          );
        })}
        {erro && <p role="alert" className="text-xs text-danger-text">{erro}</p>}
        <div className="flex items-center justify-between gap-2">
          <button onClick={() => void check()} disabled={busy}
            className="flex h-8 items-center gap-1.5 rounded-full px-3 text-sm text-text-muted hover:bg-surface-hover hover:text-text disabled:opacity-50">
            <RefreshCw className={cn('size-3.5', busy && 'animate-spin')} /> Verificar de novo
          </button>
          <div className="flex gap-1.5">
            <button onClick={onAccounts} className="h-8 rounded-full px-4 text-sm text-text hover:bg-surface-hover">Contas</button>
            <button onClick={done} className={cn('h-8 rounded-full px-4 text-sm', algumPronto ? 'bg-light font-semibold text-light-fg hover:bg-white' : 'text-text-muted hover:bg-surface-hover hover:text-text')}>
              {algumPronto ? 'Começar' : 'Deixar para depois'}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/** Onde a pessoa está: instalar, depois entrar. */
function Steps({ instalado }: { instalado: boolean }) {
  const atual = instalado ? 1 : 0;
  return (
    <ol className="flex items-center gap-2 text-xs">
      {['Instalar', 'Entrar na conta'].map((t, i) => (
        <li key={t} aria-current={i === atual ? 'step' : undefined} className={cn('flex items-center gap-1.5', i === atual ? 'font-medium text-text' : 'text-text-dim')}>
          {i > 0 && <span aria-hidden className="mr-0.5 h-px w-5 bg-border-strong" />}
          {i < atual ? <CheckCircle2 className="size-4 text-success" />
            : <span className={cn('flex size-4 items-center justify-center rounded-full border text-[10px]', i === atual ? 'border-accent text-accent' : 'border-border-strong')}>{i + 1}</span>}
          {t}
        </li>
      ))}
    </ol>
  );
}
