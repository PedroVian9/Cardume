// Ritmo das leituras de uso. Cada leitura abre o CLI, que consulta o servidor; pedir demais leva a HTTP 429.
//
// - Leitura boa vale 4 minutos (ou até uma janela renovar). O botão de atualizar relê depois de 10 s.
// - Falhou: espera 5 min, dobrando até 1 hora, inclusive para o botão.
// - Enquanto falha, continua valendo a última leitura boa.

import type { UsageInfo } from './usage.ts';

const INTERVALO_MS = 4 * 60_000;
const BOTAO_MS = 10_000;
const ESPERA_MS = 5 * 60_000;
const ESPERA_MAX_MS = 60 * 60_000;

interface Estado {
  boa?: UsageInfo;
  falha?: UsageInfo;
  falhas: number;
  proximaEm: number;
  emCurso?: Promise<UsageInfo>;
}

export function createUsageGate(now: () => number = Date.now) {
  const estados = new Map<string, Estado>();

  const renovou = (u: UsageInfo) => u.janelas.some((w) => w.renovaEm !== undefined && w.renovaEm > u.lidoEm && w.renovaEm <= now());

  return {
    get(key: string, read: () => Promise<UsageInfo>, atualizar = false): Promise<UsageInfo> {
      let e = estados.get(key);
      if (!e) estados.set(key, (e = { falhas: 0, proximaEm: 0 }));
      if (e.emCurso) return e.emCurso;
      const guardada = e.falhas ? (e.boa ?? e.falha) : e.boa;
      if (guardada && now() < e.proximaEm) {
        const reler = !e.falhas && ((atualizar && now() - guardada.lidoEm >= BOTAO_MS) || renovou(guardada));
        if (!reler) return Promise.resolve(guardada);
      }
      const estado = e;
      estado.emCurso = read().then((u) => {
        if (u.falhou) {
          estado.falhas += 1;
          estado.falha = u;
          estado.proximaEm = now() + Math.min(ESPERA_MS * 2 ** (estado.falhas - 1), ESPERA_MAX_MS);
          return estado.boa ?? u;
        }
        estado.falhas = 0;
        estado.boa = u;
        estado.proximaEm = now() + INTERVALO_MS;
        return u;
      }).finally(() => { estado.emCurso = undefined; });
      return estado.emCurso;
    },
    /** Login, logout ou CLI atualizado: o que estava guardado não vale mais. */
    clear(): void {
      estados.clear();
    },
  };
}
