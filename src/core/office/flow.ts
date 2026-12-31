// Acha um workflow do mesmo jeito que o Runner acha: ele pela pasta da conversa, os agentes primeiro pela pasta dele.

import type { Agent, Config, Workflow } from '../config.ts';
import { scopedConfig } from '../library.ts';
import type { FlowStep } from '../../shared/office.ts';
import { flowSteps } from '../../shared/office-flow.ts';

export interface FoundFlow { wf: Workflow; agentes: Agent[]; passos: FlowStep[] }

/** `origem`: a pasta do alvo ou, sem ela, a do projeto da conversa. */
export function findFlow(cfg: Config, nome: string, origem?: string): FoundFlow | undefined {
  const wf = scopedConfig(cfg, origem).workflows.find((w) => w.nome === nome);
  if (!wf) return undefined;
  const agentes = scopedConfig(cfg, wf.origem ?? origem).agents;
  return { wf, agentes, passos: flowSteps(wf, agentes) };
}
