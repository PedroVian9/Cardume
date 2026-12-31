// Workflow no escritório: os passos lidos do arquivo e o trilho que liga, no chão da planta, a mesa de cada passo à do seguinte.
// Regras puras, usadas pelo quadro (processo principal) e pela interface.

import { describeCondition, type Condition } from '../core/workflow.ts';
import { agentKey, stepDone, type AgentKey, type FlowStep, type FlowStepState } from './office.ts';
import { findPath, footprint, isDesk, nearestFree, seatsOf, spaceAt, spacesOf, type OfficeLayout } from './office-layout.ts';
import { walkGrid } from './office-spaces.ts';

interface Passo { agente: string; instrucao?: string; se?: Condition }

/** Os passos com o agente de cada um: o da pasta do workflow primeiro, como o Runner escolhe. */
export function flowSteps(wf: { passos: readonly Passo[]; origem?: string }, agentes: readonly { nome: string; origem?: string }[]): FlowStep[] {
  return wf.passos.map((p) => {
    const xs = agentes.filter((x) => x.nome === p.agente);
    const daPasta = agentKey(p.agente, wf.origem);
    const a = xs.find((x) => agentKey(x.nome, x.origem) === daPasta) ?? xs[0];
    const oque = p.instrucao?.trim().split('\n')[0]!.slice(0, 200);
    const se = p.se && (p.se.expressao || p.se.regras.length) ? describeCondition(p.se).slice(0, 200) : undefined;
    return { agente: agentKey(p.agente, a?.origem ?? wf.origem), estado: 'falta', ...(oque ? { oque } : {}), ...(se ? { se } : {}) };
  });
}

type P = { x: number; y: number };
/** Parada na frente da mesa de um agente. Quem tem mais de um passo tem uma parada só, com todos os números. */
export interface FlowStop extends P { agente: AgentKey; passos: number[]; /** O passo que a parada mostra grande: o que está em andamento, senão o próximo dela, senão o último feito. */ vez: number; /** A situação dele. */ estado: FlowStepState; /** Onde o agente senta. */ cadeira: P }
export interface FlowLeg { /** Passos que ela liga, a partir de 0. */ de: number; para: number; pontos: P[]; /** O trabalho já passou por aqui. */ feito: boolean }
export interface FlowRoute { paradas: FlowStop[]; trechos: FlowLeg[] }

/** Espaço entre trilhos de workflows diferentes que passam pelo mesmo corredor. */
const FAIXA = 0.17;
const URGE: Record<FlowStepState, number> = { erro: 6, espera: 5, fazendo: 4, fila: 3, falta: 2, feito: 1, pulado: 0 };

/**
 * O trilho de um workflow pela planta, desviando dos móveis e passando pelas portas. Passo pulado fica fora do caminho, agente sem
 * mesa não tem parada, e entre salas sem ligação não há trecho. `faixa`: a posição entre os trilhos à vista.
 */
export function flowRoute(layout: OfficeLayout, passos: readonly FlowStep[], faixa = 0): FlowRoute {
  const { largura: w, altura: h } = layout;
  const { blocked, passa } = walkGrid(layout);
  const mesas = new Map(layout.itens.filter((i) => isDesk(i.tipo) && i.agente).map((i) => [i.agente!, i]));
  const usados = new Set<number>();
  const paradas = new Map<AgentKey, FlowStop>();
  passos.forEach((p, i) => {
    const ja = paradas.get(p.agente);
    if (ja) { ja.passos.push(i); if (URGE[p.estado] > URGE[ja.estado] || (p.estado === ja.estado && stepDone(p))) { ja.estado = p.estado; ja.vez = i; } return; }
    const mesa = mesas.get(p.agente), cadeira = mesa && seatsOf(mesa)[0];
    if (!mesa || !cadeira) return;
    // Um passo atrás da cadeira e um para o lado, na mesma sala: na diagonal, a vista mais usada, o agente não a cobre.
    const r = footprint(mesa), dx = cadeira.x - (r.x + r.w / 2), dy = cadeira.y - (r.y + r.h / 2), d = Math.hypot(dx, dy) || 1;
    const sala = spacesOf(layout).length > 1 ? spaceAt(layout, Math.floor(cadeira.x), Math.floor(cadeira.y)) : undefined;
    const fora = sala ? blocked.map((b, k) => { const x = k % w, y = Math.floor(k / w); return b || x < sala.x || y < sala.y || x >= sala.x + sala.w || y >= sala.y + sala.h; }) : blocked;
    const q = nearestFree(fora, w, h, { x: cadeira.x + (dx - dy) / d, y: cadeira.y + (dy - dx) / d }, usados);
    usados.add(Math.floor(q.y) * w + Math.floor(q.x));
    paradas.set(p.agente, { ...q, agente: p.agente, passos: [i], vez: i, estado: p.estado, cadeira: { x: cadeira.x, y: cadeira.y } });
  });
  const trechos: FlowLeg[] = [];
  const vale = passos.map((p, i) => ({ p, i })).filter(({ p }) => p.estado !== 'pulado' && paradas.has(p.agente));
  vale.slice(1).forEach(({ p, i }, k) => {
    const antes = vale[k]!, a = paradas.get(antes.p.agente)!, b = paradas.get(p.agente)!;
    if (a === b) return;
    const pontos = findPath(blocked, w, h, a, b, passa);
    if (pontos) trechos.push({ de: antes.i, para: i, pontos: [{ x: a.x, y: a.y }, ...pontos.map((q) => ({ x: q.x, y: q.y }))], feito: stepDone(p) || p.estado !== 'falta' });
  });
  // Cada workflow anda na sua faixa.
  const desvio = Math.ceil(faixa / 2) * (faixa % 2 ? 1 : -1) * FAIXA;
  if (desvio) for (const q of [...paradas.values(), ...trechos.flatMap((t) => t.pontos)]) { q.x += desvio; q.y += desvio; }
  return { paradas: [...paradas.values()], trechos };
}
