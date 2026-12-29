// Nome de quem usa este computador: pedido no primeiro acesso, mudado em Contas. Sem senha e sem cadastro.

/** Tamanho máximo do nome (cabe na saudação e nos cartões do hub). */
export const MAX_NAME = 40;

export interface Profile {
  /** Como a pessoa quer ser chamada; vazio = primeiro acesso, o app pergunta. */
  nome?: string;
}

/** Uma linha só, sem espaço sobrando e no tamanho máximo. */
export function cleanName(v: unknown): string {
  const nome = String(v ?? '').replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim();
  return [...nome].slice(0, MAX_NAME).join('').trim();
}
