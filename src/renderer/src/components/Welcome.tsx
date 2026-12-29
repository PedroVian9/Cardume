import { useState } from 'react';
import { AlertCircle, ArrowRight, Loader2 } from 'lucide-react';
import { cleanName, MAX_NAME, type Profile } from '../../../shared/profile';
import { errMsg } from '@/lib/utils';
import { Field, Input } from './ui/input';
import { CardumeMark, CardumeWordmark } from './Sidebar';

/** Primeiro acesso: só pergunta como a pessoa quer ser chamada. Sem senha e sem cadastro; muda depois em Contas. */
export function Welcome({ onDone }: { onDone: (p: Profile) => void }) {
  const [nome, setNome] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const pronto = !!cleanName(nome);

  const comecar = async () => {
    if (busy || !pronto) return;
    setBusy(true);
    setError(undefined);
    try {
      onDone(await window.cardume.saveProfile(nome));
    } catch (err) {
      setError(`Não foi possível guardar o nome: ${errMsg(err)}`);
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-canvas">
      <div className="drag h-[var(--titlebar)] shrink-0" />
      <div className="flex flex-1 items-center justify-center p-8 pb-20">
        <form className="fade-up flex w-full max-w-[400px] flex-col items-center" onSubmit={(e) => { e.preventDefault(); void comecar(); }}>
          <div className="flex select-none items-center gap-3" aria-label="Cardume">
            <CardumeMark size={76} />
            <CardumeWordmark className="text-[34px]" />
          </div>
          <h1 className="mt-6 text-center text-[24px] font-semibold leading-8 tracking-tight">Como podemos chamar você?</h1>
          <div className="mt-6 flex w-full flex-col gap-4">
            <Field label="Seu nome ou apelido">
              <Input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={MAX_NAME} autoComplete="off" autoFocus />
            </Field>
            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-lg bg-danger/12 px-3 py-2 text-sm text-danger-text">
                <AlertCircle className="mt-px size-4 shrink-0" /><span className="selectable">{error}</span>
              </div>
            )}
            <button type="submit" disabled={busy || !pronto}
              className="mt-1 flex h-10 items-center justify-center gap-2 rounded-full bg-light text-sm font-semibold text-light-fg hover:bg-white disabled:opacity-50">
              Começar {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
            </button>
          </div>
          <p className="mt-8 text-center text-xs text-text-dim">Fica neste computador. Dá para mudar depois, em Contas.</p>
        </form>
      </div>
    </div>
  );
}
