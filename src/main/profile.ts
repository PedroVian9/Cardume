// IPC do perfil desta máquina: o nome pedido no primeiro acesso. Regras em src/shared/profile.ts.

import { userInfo } from 'node:os';
import type { Store } from '../core/db.ts';
import { machineUser, sameUser, splitLogin } from '../core/machine-login.ts';
import { isWin } from '../engine/platform.ts';
import { cleanName, type Profile } from '../shared/profile.ts';

const PERFIL = 'perfil';
/** Login guardado pelas versões que pediam usuário e senha (de teste, nunca publicadas). */
const LEMBRADO = 'sessao:lembrado';

export function profileHandlers({ store }: { store: Store }) {
  return {
    profile: (): Profile => {
      const nome = cleanName(store.getSetting<Profile>(PERFIL)?.nome);
      return nome ? { nome } : {};
    },
    saveProfile: (nome: string): Profile => {
      const limpo = cleanName(nome);
      if (!limpo) throw new Error('Escreva o seu nome.');
      store.setSetting(PERFIL, { nome: limpo } satisfies Profile);
      return { nome: limpo };
    },
  };
}

/**
 * Quem é esta pessoa para o hub do time: o usuário do sistema, nunca o nome digitado (que pode mudar ou se repetir).
 * É o mesmo valor que as versões com login mandavam, então quem já publicou continua autor.
 */
export function hubIdentity(store: Store, env: NodeJS.ProcessEnv = process.env, windows = isWin): string | undefined {
  try {
    const sistema = machineUser(env, windows, userInfo().username);
    const antigo = store.getSetting<{ login?: string; sistema?: string }>(LEMBRADO);
    if (antigo?.login && sameUser(antigo.sistema ?? '', sistema, env.COMPUTERNAME)) return antigo.login;
    const { nome, login } = splitLogin(sistema);
    return windows ? login : nome;
  } catch {
    return undefined;
  }
}
