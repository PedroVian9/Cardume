// Do repositório único de agentes (até a 0.14.2) para a lista de pastas.

import type { Store } from './db.ts';
import { normalizeFolder, type AgentFolder } from './library.ts';

/** Ajuste das versões até a 0.14.2: o repositório único. Continua gravado, sem uso, depois da migração. */
export const REPO_KEY = 'configRepo';
export const FOLDERS_KEY = 'pastasAgentes';

/**
 * Uma vez só: o repositório único de antes (`configRepo`) vira a primeira pasta de agentes, e as conversas de agente que eram
 * dele passam a apontar para a pasta. Não tem volta: a 0.14.2 procura as conversas pela URL do repositório e não as acha mais.
 */
export function migrateConfigRepo(store: Store): void {
  if (store.getSetting<AgentFolder[]>(FOLDERS_KEY) !== undefined) return;
  const antigo = store.getSetting<{ url?: string; pasta: string }>(REPO_KEY);
  const lista: AgentFolder[] = [];
  if (antigo?.pasta) {
    const pasta = normalizeFolder(antigo.pasta);
    lista.push({ pasta, ...(antigo.url ? { url: antigo.url } : {}) });
    // A conversa guardava a URL ou, sem ela, a pasta como foi escolhida (uma URL pode ter entrado depois).
    if (antigo.url) store.moveAgentChats(antigo.url, pasta);
    store.moveAgentChats(antigo.pasta, pasta);
  }
  store.setSetting(FOLDERS_KEY, lista);
}
