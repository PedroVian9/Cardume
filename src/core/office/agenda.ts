// Os agendamentos do jeito que o escritório mostra: quem trabalha em cada um, quando roda e como foi a última vez.

import type { Config } from '../config.ts';
import { samePath } from '../library.ts';
import type { Schedule, ScheduleRun } from '../schedule.ts';
import { describeRule } from '../../shared/schedule-rule.ts';
import { agentKey, type OfficeAgenda } from '../../shared/office.ts';
import { resolveAgent } from './life.ts';

export function officeAgenda(lista: Schedule[], ultimas: Record<string, ScheduleRun>, cfg: Config, projectFolder: (id: string) => string | undefined): OfficeAgenda[] {
  return lista.map((s) => {
    const { alvo } = s;
    const projeto = projectFolder(s.projetoId);
    const fluxo = alvo.tipo === 'workflow' ? cfg.workflows.find((w) => w.nome === alvo.nome && (!alvo.pasta || samePath(w.origem, alvo.pasta))) : undefined;
    const nomes = alvo.tipo === 'agente' ? [alvo.nome] : fluxo?.passos.map((p) => p.agente) ?? [];
    const pastas = alvo.tipo === 'direto' ? [] : [alvo.pasta, fluxo?.origem, projeto];
    const agentes = nomes.flatMap((n) => { const a = resolveAgent(cfg, n, pastas); return a ? [agentKey(a.nome, a.origem)] : []; });
    const u = ultimas[s.id];
    return {
      id: s.id, nome: s.nome, agentes: [...new Set(agentes)], ...(alvo.tipo === 'workflow' ? { workflow: alvo.nome } : {}), projetoId: s.projetoId,
      regra: describeRule(s.regra), ativo: s.ativo, ...(s.ativo && s.proximaEm ? { proximaEm: s.proximaEm } : {}),
      ...(u ? { ultima: { estado: u.status, em: u.inicio, ...(u.chatId ? { chatId: u.chatId } : {}) } } : {}),
    };
  });
}
