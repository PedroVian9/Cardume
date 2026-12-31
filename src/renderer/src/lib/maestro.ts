import { useSyncExternalStore } from 'react';
import type { MaestroAction, MaestroLook } from '../../../shared/office-maestro';

// O que o Maestro faz, para quem mostra: o painel da conversa, a planta e o quadro. Fora do React: cada um lê só o seu pedaço.

const LADO = 'cardume:escritorio:lateral', SEGUE = 'cardume:maestro:seguir';
/** Quanto cada ação fica em cena. Com fila, elas passam mais rápido. */
const CENA_MS = 1900, CORRE_MS = 950;

export interface MaestroState {
  /** Conversa aberta no painel. Sem valor: a tela inicial dele. */
  chatId?: string;
  /** O que a coluna da esquerda do escritório mostra. */
  lado: 'maestro' | 'agentes';
  /** A tela acompanha cada ação. */
  seguir: boolean;
  /** A ação que a planta mostra agora. */
  cena?: MaestroAction;
}
let v: MaestroState = { lado: localStorage.getItem(LADO) === 'agentes' ? 'agentes' : 'maestro', seguir: localStorage.getItem(SEGUE) !== '0' };
const ouve = new Set<() => void>();
const poe = (n: Partial<MaestroState>) => { v = { ...v, ...n }; ouve.forEach((f) => f()); };
const assina = (f: () => void) => { ouve.add(f); return () => { ouve.delete(f); }; };

let fila: MaestroAction[] = [];
let relogio: ReturnType<typeof setTimeout> | undefined;
const proxima = () => {
  relogio = undefined;
  const cena = fila.shift();
  if (cena || v.cena) poe({ cena });
  if (cena) relogio = setTimeout(proxima, fila.length > 1 ? CORRE_MS : CENA_MS);
};

export const maestro = {
  get: () => v,
  abre: (chatId?: string) => { if (chatId !== v.chatId) poe({ chatId }); },
  lado: (lado: MaestroState['lado']) => { localStorage.setItem(LADO, lado); poe({ lado }); },
  seguir: (seguir: boolean) => {
    localStorage.setItem(SEGUE, seguir ? '1' : '0');
    if (!seguir) fila = [];
    poe({ seguir });
  },
  /** Põe em cena. "Mostrar" foi pedido pela pessoa: aparece mesmo sem acompanhar. */
  mostra: (a: MaestroAction, ja = false) => {
    if (!a.foco || (!ja && !v.seguir && a.ferramenta !== 'mostrar')) return;
    if (ja) { fila = []; clearTimeout(relogio); relogio = undefined; }
    // Pedida de novo pela pessoa: outra cena, mesmo que a mesma ainda esteja na tela.
    fila.push(ja ? { ...a, id: `${a.id}:${Date.now()}`, ferramenta: 'mostrar' } : a);
    if (!relogio) proxima();
  },
  /** O escritório fechou: nada fica esperando para aparecer depois. */
  limpa: () => { fila = []; clearTimeout(relogio); relogio = undefined; if (v.cena) poe({ cena: undefined }); },
};
export function useMaestro<T>(le: (s: MaestroState) => T): T { return useSyncExternalStore(assina, () => le(v)); }

/** A pessoa está escrevendo ou com um formulário aberto fora do painel do Maestro: trocar a tela perderia o que ela fazia. */
export function ocupada(): boolean {
  const el = document.activeElement;
  return !!document.querySelector('[data-camada], [role=dialog][data-state=open]') || (!!el?.matches('input,textarea,select,[contenteditable=true]') && !el.closest('aside'));
}

let olhado = '';
/** Conta ao Maestro o que está à vista ("nesta sala"), só quando muda. */
export function tellLook(l: MaestroLook): void {
  const s = JSON.stringify(l);
  if (s === olhado) return;
  olhado = s;
  void window.cardume.maestroLook(l).catch(() => {});
}
// A janela recarregou: o que estava à vista (e um editor aberto) não vale mais.
tellLook({});
