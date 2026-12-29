import { useEffect, useState } from 'react';
import { FolderGit2, FolderOpen } from 'lucide-react';
import type { AgentFolderInfo } from '../../../shared/api';
import { errMsg } from '@/lib/utils';
import { Dialog } from './ui/dialog';

/** Adicionar uma pasta de agentes: uma pasta do computador, ou clonar/criar o repositório da equipe. */
export function AddFolderDialog({ open, onOpenChange, onAdded, onRepo }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onAdded: (f: AgentFolderInfo) => void;
  /** Abre a tela de clonar ou criar um repositório. */
  onRepo: () => void;
}) {
  const [error, setError] = useState<string>();
  useEffect(() => { if (open) setError(undefined); }, [open]);

  const escolher = async () => {
    const pasta = await window.cardume.pickFolder('Pasta com agentes (ou onde criar)');
    if (!pasta) return;
    try {
      onAdded(await window.cardume.addAgentFolder(pasta));
      onOpenChange(false);
    } catch (err) {
      setError(errMsg(err));
    }
  };

  const opcao = 'flex w-full items-start gap-3 rounded-lg border border-border-strong px-3 py-2.5 text-left hover:bg-surface-hover';
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Adicionar pasta"
      description="Os agentes, skills e workflows de uma pasta ficam em .cardume/ dentro dela. Um repositório antigo com agents/ na raiz também é lido.">
      <div className="flex flex-col gap-2">
        <button onClick={() => void escolher()} className={opcao}>
          <FolderOpen className="mt-0.5 size-4 shrink-0 text-text-muted" />
          <span><span className="block text-sm font-medium text-text">Usar uma pasta deste computador</span>
            <span className="block text-xs text-text-muted">Um projeto ou um repositório já clonado.</span></span>
        </button>
        <button onClick={() => { onOpenChange(false); onRepo(); }} className={opcao}>
          <FolderGit2 className="mt-0.5 size-4 shrink-0 text-text-muted" />
          <span><span className="block text-sm font-medium text-text">Clonar ou criar o repositório da equipe</span>
            <span className="block text-xs text-text-muted">Para compartilhar agentes entre projetos: um git pull e todos ficam com a mesma versão.</span></span>
        </button>
        {error && <p className="selectable rounded-lg bg-danger/12 px-3 py-2 text-xs text-danger-text">{error}</p>}
      </div>
    </Dialog>
  );
}
