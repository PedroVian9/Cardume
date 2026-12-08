import { useEffect, useState } from 'react';
import { AlertCircle, FolderOpen, Loader2 } from 'lucide-react';
import type { ConfigRepo } from '../../../shared/api';
import { errMsg } from '@/lib/utils';
import { Field, Input } from './ui/input';
import { CardumeMark } from './Sidebar';

/** Primeira vez: pede a URL do repositório da equipe e clona numa pasta local. */
export function RepoSetup({ onDone }: { onDone: (r: ConfigRepo) => void }) {
  const [url, setUrl] = useState('');
  const [pasta, setPasta] = useState('');
  const [pastaManual, setPastaManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (pastaManual || !url.trim()) return;
    void window.cardume.defaultRepoDir(url).then(setPasta);
  }, [url, pastaManual]);

  const clone = async () => {
    if (!url.trim() || !pasta.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      onDone(await window.cardume.cloneRepo(url.trim(), pasta.trim()));
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const useExisting = async () => {
    const dir = await window.cardume.pickFolder('Pasta do repositório de configuração (já clonado)');
    if (!dir) return;
    setError(undefined);
    try {
      onDone(await window.cardume.useRepo(dir));
    } catch (err) {
      setError(errMsg(err));
    }
  };

  return (
    <div className="flex h-full flex-col bg-canvas">
      <div className="drag h-[var(--titlebar)] shrink-0" />
      <div className="flex flex-1 items-center justify-center p-8 pb-20">
        <div className="fade-up flex w-full max-w-[420px] flex-col items-center">
          <div className="flex select-none items-center gap-3" aria-label="Cardume">
            <CardumeMark size={76} />
            <span className="text-[34px] font-semibold leading-none tracking-tight text-text">cardume</span>
          </div>
          <h1 className="mt-5 text-center text-[24px] font-semibold leading-8 tracking-tight">Conecte o repositório da equipe</h1>
          <p className="mt-2 text-center text-sm text-text-muted">
            Agentes, skills e workflows ficam num repositório Git do time. O Cardume clona aqui, e o botão Carregar traz as novidades.
          </p>

          <div className="mt-8 flex w-full flex-col gap-4">
            <Field label="URL do repositório">
              <Input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="git@github.com:minha-equipe/cardume-config.git"
                onKeyDown={(e) => e.key === 'Enter' && void clone()} />
            </Field>
            <Field label="Clonar em">
              <div className="flex gap-2">
                <Input value={pasta} onChange={(e) => { setPasta(e.target.value); setPastaManual(true); }} placeholder="~/.cardume/repos/cardume-config" className="font-mono text-xs" />
                <button title="Escolher pasta" onClick={async () => {
                  const d = await window.cardume.pickFolder('Onde clonar');
                  if (d) { setPasta(d); setPastaManual(true); }
                }} className="flex size-[38px] shrink-0 items-center justify-center rounded-md bg-surface text-text-muted hover:bg-surface-hover hover:text-text">
                  <FolderOpen className="size-4" />
                </button>
              </div>
            </Field>
            {error && (
              <div className="flex items-start gap-2 rounded-lg bg-danger/12 px-3 py-2 text-sm text-danger-text">
                <AlertCircle className="mt-px size-4 shrink-0" /><span className="selectable break-all">{error}</span>
              </div>
            )}
            <button onClick={clone} disabled={busy || !url.trim() || !pasta.trim()}
              className="mt-1 flex h-10 items-center justify-center gap-2 rounded-full bg-light text-sm font-semibold text-light-fg hover:bg-white disabled:opacity-35">
              {busy && <Loader2 className="size-4 animate-spin" />} {busy ? 'Clonando…' : 'Clonar e começar'}
            </button>
            <button onClick={useExisting} className="text-sm text-text-muted hover:text-text">Já tenho clonado — usar uma pasta existente</button>
          </div>
          <p className="mt-10 text-center text-xs text-text-dim">Usa o Git e as credenciais desta máquina. Nada de contas ou tokens vai para o repositório.</p>
        </div>
      </div>
    </div>
  );
}
