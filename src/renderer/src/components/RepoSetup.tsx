import { useEffect, useState } from 'react';
import { AlertCircle, FolderOpen, Loader2 } from 'lucide-react';
import type { ConfigRepo } from '../../../shared/api';
import { errMsg } from '@/lib/utils';
import { Field, Input } from './ui/input';
import { CardumeMark } from './Sidebar';

/**
 * Primeira vez: pede a URL do repositório da equipe e clona numa pasta local.
 * Quem ainda não tem um pode criar do zero: o Cardume monta agents/, skills/ e workflows/ com um README.
 */
export function RepoSetup({ onDone }: { onDone: (r: ConfigRepo) => void }) {
  const [url, setUrl] = useState('');
  const [pasta, setPasta] = useState('');
  const [pastaManual, setPastaManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [novo, setNovo] = useState(false);

  useEffect(() => {
    if (pastaManual) return;
    if (!url.trim()) {
      if (novo) void window.cardume.defaultRepoDir('cardume-config').then(setPasta);
      else setPasta('');
      return;
    }
    void window.cardume.defaultRepoDir(url).then(setPasta);
  }, [url, pastaManual, novo]);

  const podeIr = !!pasta.trim() && (novo || !!url.trim());

  const clone = async () => {
    if (!podeIr) return;
    setBusy(true);
    setError(undefined);
    try {
      onDone(novo
        ? await window.cardume.createRepo(pasta.trim(), url.trim() || undefined)
        : await window.cardume.cloneRepo(url.trim(), pasta.trim()));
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
          <h1 className="mt-5 text-center text-[24px] font-semibold leading-8 tracking-tight">
            {novo ? 'Crie o repositório da equipe' : 'Conecte o repositório da equipe'}
          </h1>
          <p className="mt-2 text-center text-sm text-text-muted">
            {novo
              ? 'O Cardume cria as pastas agents/, skills/ e workflows/ com um README. Crie antes um repositório vazio no GitHub para poder enviar e compartilhar.'
              : 'Agentes, skills e workflows ficam num repositório Git do time. O Cardume clona aqui, e o botão Carregar traz as novidades.'}
          </p>

          <div className="mt-8 flex w-full flex-col gap-4">
            <Field label={novo ? 'URL do repositório vazio (opcional)' : 'URL do repositório'}
              hint={novo ? 'Sem URL, fica só nesta máquina até você ligar um remoto.' : undefined}>
              <Input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="git@github.com:minha-equipe/cardume-config.git"
                onKeyDown={(e) => e.key === 'Enter' && void clone()} />
            </Field>
            <Field label={novo ? 'Criar em' : 'Clonar em'}>
              <div className="flex gap-2">
                <Input value={pasta} onChange={(e) => { setPasta(e.target.value); setPastaManual(true); }} placeholder="~/.cardume/repos/cardume-config" className="font-mono text-xs" />
                <button title="Escolher pasta" onClick={async () => {
                  const d = await window.cardume.pickFolder(novo ? 'Onde criar' : 'Onde clonar');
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
            <button onClick={clone} disabled={busy || !podeIr}
              className="mt-1 flex h-10 items-center justify-center gap-2 rounded-full bg-light text-sm font-semibold text-light-fg hover:bg-white disabled:opacity-35">
              {busy && <Loader2 className="size-4 animate-spin" />}{' '}
              {novo ? (busy ? 'Criando…' : 'Criar e começar') : (busy ? 'Clonando…' : 'Clonar e começar')}
            </button>
            {!novo && <button onClick={useExisting} className="text-sm text-text-muted hover:text-text">Já tenho clonado — usar uma pasta existente</button>}
            <button onClick={() => { setNovo(!novo); setError(undefined); }} className="text-sm text-text-muted hover:text-text">
              {novo ? 'Voltar — o time já tem um repositório' : 'A equipe ainda não tem repositório — criar do zero'}
            </button>
          </div>
          <p className="mt-10 text-center text-xs text-text-dim">Usa o Git e as credenciais desta máquina. Nada de contas ou tokens vai para o repositório.</p>
        </div>
      </div>
    </div>
  );
}
