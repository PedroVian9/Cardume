// Os agendamentos do jeito que o escritório mostra: quem trabalha em cada um, quando roda e como foi a última vez.

import type { Config } from '../config.ts';
import type { Schedule, ScheduleRun } from '../schedule.ts';
import { describeRule } from '../../shared/schedule-rule.ts';
import { agentKey, type OfficeAgenda } from '../../shared/office.ts';
import { findFlow } from './flow.ts';
import { resolveAgent } from './life.ts';

export function officeAgenda(lista: Schedule[], ultimas: Record<string, ScheduleRun>, cfg: Config, projectFolder: (id: string) => string | undefined): OfficeAgenda[] {
  return lista.map((s) => {
    const { alvo } = s;
    const projeto = projectFolder(s.projetoId);
    const fluxo = alvo.tipo === 'workflow' ? findFlow(cfg, alvo.nome, alvo.pasta ?? projeto) : undefined;
    const direto = alvo.tipo === 'agente' ? resolveAgent(cfg, alvo.nome, [alvo.pasta, projeto]) : undefined;
    const agentes = fluxo ? fluxo.passos.map((p) => p.agente).filter((k) => fluxo.agentes.some((a) => agentKey(a.nome, a.origem) === k)) : direto ? [agentKey(direto.nome, direto.origem)] : [];
    const u = ultimas[s.id];
    return {
      id: s.id, nome: s.nome, agentes: [...new Set(agentes)], ...(alvo.tipo === 'workflow' ? { workflow: alvo.nome } : {}), projetoId: s.projetoId,
      regra: describeRule(s.regra), ativo: s.ativo, ...(s.ativo && s.proximaEm ? { proximaEm: s.proximaEm } : {}),
      ...(u ? { ultima: { estado: u.status, em: u.inicio, ...(u.chatId ? { chatId: u.chatId } : {}) } } : {}),
    };
  });
}
