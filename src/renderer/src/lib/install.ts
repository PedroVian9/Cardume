// Instalações do Claude Code e do Codex em andamento. Fica fora dos componentes: fechar a janela não perde o progresso,
// e o primeiro uso e a tela de Contas mostram a mesma instalação.

import { useSyncExternalStore } from 'react';
import type { EngineName, InstallStage } from '../../../shared/api';
import { errMsg } from './utils';

export interface InstallState {
  etapa?: InstallStage;
  /** Quando começou (para mostrar o tempo). */
  inicio?: number;
  erro?: string;
  detalhe?: string;
}

interface Snapshot {
  por: Partial<Record<EngineName, InstallState>>;
  /** Sobe a cada instalação que dá certo: quem mostra a situação confere de novo. */
  concluidas: number;
}

let snap: Snapshot = { por: {}, concluidas: 0 };
const ouvintes = new Set<() => void>();
const muda = (s: Partial<Snapshot>) => { snap = { ...snap, ...s }; ouvintes.forEach((f) => f()); };
const poe = (m: EngineName, s?: InstallState) => muda({ por: { ...snap.por, [m]: s } });

let ouvindo = false;
function ouve(): void {
  if (ouvindo) return;
  ouvindo = true;
  window.cardume.onInstallProgress(({ motor, etapa }) => {
    const s = snap.por[motor];
    if (s?.inicio) poe(motor, { ...s, etapa });
  });
}

export async function startInstall(motor: EngineName): Promise<void> {
  if (snap.por[motor]?.inicio) return;
  ouve();
  poe(motor, { etapa: 'baixando', inicio: Date.now() });
  try {
    await window.cardume.installCli(motor);
    poe(motor);
    muda({ concluidas: snap.concluidas + 1 });
  } catch (err) {
    const [erro = '', ...resto] = errMsg(err).split('\n\n');
    poe(motor, /cancelada/i.test(erro) ? undefined : { erro, detalhe: resto.join('\n\n') || undefined });
  }
}

const assina = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };

export function useInstalls(): Snapshot {
  return useSyncExternalStore(assina, () => snap);
}
