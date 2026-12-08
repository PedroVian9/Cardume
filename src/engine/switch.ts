// Troca automática de conta perto do limite.
//
// Se a conta padrão de um motor passou de ~90% na janela curta (5 horas), o turno roda noutra conta
// logada do mesmo motor que ainda tenha folga. Usa só os limites que o próprio CLI informa (usage.ts).

import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AccountsFile } from './accounts.ts';
import type { EngineName } from './types.ts';
import type { UsageInfo } from './usage.ts';

export const LIMITE_TROCA = 90;

export interface AccountChoice {
  /** Pasta da conta ('' ou undefined = login padrão da máquina). */
  dir?: string;
  /** Nome da conta escolhida. */
  nome?: string;
  /** Aviso para o chat quando a conta mudou por causa do limite. */
  aviso?: string;
}

/** Uso da janela curta (5 horas, ou a mais curta que o CLI informar). undefined = não deu para ler. */
export function shortWindowPct(u: UsageInfo | undefined): number | undefined {
  if (!u || u.erro || !u.janelas.length) return undefined;
  const w = u.janelas.find((j) => j.minutos === 300) ?? u.janelas[0]!;
  // Leitura guardada de uma janela que já renovou não diz mais nada.
  if (w.renovaEm !== undefined && w.renovaEm <= Date.now()) return undefined;
  return w.usadoPct;
}

function expand(dir: string): string {
  return dir.startsWith('~') ? join(homedir(), dir.slice(1)) : dir;
}

/**
 * Escolhe a conta do turno.
 * - Com uma conta só (ou nenhuma), vale a padrão.
 * - Padrão abaixo do limite (ou sem leitura): padrão.
 * - Padrão no limite: a conta da sessão atual, se tiver folga (não troca de novo à toa);
 *   senão a primeira outra conta com folga. Todas no limite: fica na padrão.
 */
export async function chooseAccount(
  data: AccountsFile,
  motor: EngineName,
  usage: (dir: string | undefined) => Promise<UsageInfo | undefined>,
  opts: { preferir?: string; limite?: number } = {},
): Promise<AccountChoice> {
  const entry = data[motor];
  const nomes = Object.keys(entry?.accounts ?? {});
  const padrao = entry?.default && entry.accounts[entry.default] !== undefined ? entry.default : undefined;
  if (!padrao) {
    if (entry?.default) throw new Error(`Conta "${entry.default}" não configurada para ${motor}.`);
    return {};
  }
  const dirOf = (n: string) => expand(entry!.accounts[n]!);
  const base: AccountChoice = { dir: dirOf(padrao), nome: padrao };
  if (nomes.length < 2) return base;

  const limite = opts.limite ?? LIMITE_TROCA;
  const pctPadrao = shortWindowPct(await usage(base.dir));
  if (pctPadrao === undefined || pctPadrao < limite) return base;

  const outras = nomes.filter((n) => n !== padrao);
  // A conta em que a conversa já está vem primeiro: evita trocar de sessão de novo.
  outras.sort((a, b) => Number(dirOf(b) === opts.preferir) - Number(dirOf(a) === opts.preferir));
  // As leituras de uso abrem o CLI e demoram: as outras contas são lidas ao mesmo tempo.
  const leituras = await Promise.all(outras.map((n) => usage(dirOf(n))));
  for (const [i, n] of outras.entries()) {
    const pct = shortWindowPct(leituras[i]);
    if (pct === undefined || pct >= limite) continue;
    const jaEstava = dirOf(n) === opts.preferir;
    return {
      dir: dirOf(n),
      nome: n,
      aviso: jaEstava ? undefined
        : `A conta "${padrao}" do ${motor} está em ${Math.round(pctPadrao)}% da janela de 5 horas: este turno roda na conta "${n}" (${Math.round(pct)}%).`,
    };
  }
  return base;
}
