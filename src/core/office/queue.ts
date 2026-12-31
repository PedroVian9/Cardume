// A fila de cada agente: nas tarefas do quadro, um agente faz um trabalho por vez. Quem chega depois espera a vez dele.

import type { AgentKey } from '../../shared/office.ts';

interface Espera { chatId: string; entra: () => void }

export class AgentQueue {
  private usando = new Map<AgentKey, string[]>();
  private esperas = new Map<AgentKey, Espera[]>();
  private readonly ligada: () => boolean;
  private readonly mudou: () => void;
  constructor(ligada: () => boolean, mudou: () => void) { this.ligada = ligada; this.mudou = mudou; }

  /**
   * Pega o agente para um turno. Livre: devolve na hora como soltar. Ocupado: chama `espera` e só resolve quando a vez chega
   * (ou sem nada, se o turno for cancelado antes).
   */
  enter(k: AgentKey, chatId: string, signal: AbortSignal, espera: () => void): (() => void) | Promise<(() => void) | undefined> {
    if (!this.ligada() || (!this.usando.get(k)?.length && !this.esperas.get(k)?.length)) return this.take(k, chatId);
    if (signal.aborted) return Promise.resolve(undefined);
    return new Promise((ok) => {
      const e: Espera = { chatId, entra: () => { signal.removeEventListener('abort', sai); ok(this.take(k, chatId)); } };
      const sai = () => { this.esperas.set(k, (this.esperas.get(k) ?? []).filter((x) => x !== e)); ok(undefined); this.mudou(); };
      this.esperas.set(k, [...(this.esperas.get(k) ?? []), e]);
      signal.addEventListener('abort', sai, { once: true });
      espera();
      this.mudou();
    });
  }
  private take(k: AgentKey, chatId: string): () => void {
    this.usando.set(k, [...(this.usando.get(k) ?? []), chatId]);
    this.mudou();
    let solto = false;
    return () => {
      if (solto) return;
      solto = true;
      const xs = this.usando.get(k) ?? [], i = xs.indexOf(chatId);
      this.usando.set(k, xs.filter((_, j) => j !== i));
      this.next(k);
      this.mudou();
    };
  }
  private next(k: AgentKey): void {
    const fila = this.esperas.get(k) ?? [];
    while (fila.length && (!this.ligada() || !this.usando.get(k)?.length)) fila.shift()!.entra();
  }
  /** O ajuste mudou: desligada, ninguém mais espera. */
  refresh(): void { for (const k of this.esperas.keys()) this.next(k); }

  /** A conversa que está com o agente, ou a primeira da fila dele. */
  holder(k: AgentKey): string | undefined { return this.ligada() ? this.usando.get(k)?.[0] ?? this.esperas.get(k)?.[0]?.chatId : undefined; }
  /** Onde uma conversa está na fila de um agente. 1 é quem está sendo atendido, então o primeiro a esperar é o 2. */
  place(chatId: string): { agente: AgentKey; lugar: number } | undefined {
    for (const [agente, xs] of this.esperas) { const i = xs.findIndex((e) => e.chatId === chatId); if (i >= 0) return { agente, lugar: i + 2 }; }
    return undefined;
  }
  waiting(k: AgentKey): number { return this.esperas.get(k)?.length ?? 0; }
}
