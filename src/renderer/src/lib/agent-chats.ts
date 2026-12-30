import type { Chat, Project } from '../../../shared/api';

// Um agente tem um histórico só. As conversas abertas na aba Agentes (na pasta dele), num projeto ou no escritório virtual são as
// mesmas, e aparecem nos três lugares.

const norm = (p?: string) => p?.replace(/[\\/]+/g, '/').replace(/\/$/, '').toLowerCase();

/** Conversa direta com este agente, pelo nome e pela pasta (o mesmo nome pode existir em duas pastas). */
export function isAgentChat(c: Chat, nome: string, pasta?: string, projetos: Pick<Project, 'id' | 'pasta'>[] = []): boolean {
  if (c.alvo.tipo !== 'agente' || c.alvo.nome !== nome) return false;
  if (!pasta) return true;
  // Sem pasta no alvo, o agente é o da pasta do projeto da conversa.
  const onde = c.repoAgente ?? c.alvo.pasta ?? projetos.find((p) => p.id === c.projetoId)?.pasta;
  return norm(onde) === norm(pasta);
}

/** As conversas do agente, a mais recente primeiro. */
export const agentHistory = (todos: Chat[], nome: string, pasta?: string, projetos: Pick<Project, 'id' | 'pasta'>[] = []): Chat[] =>
  todos.filter((c) => isAgentChat(c, nome, pasta, projetos)).sort((a, b) => b.atualizadoEm - a.atualizadoEm);

/** Qual conversa abrir ao chegar no agente: a que espera você, a que está rodando, a que respondeu sem você ver, a última. */
export function pickChat(lista: Chat[], x: { espera?: string; rodando: ReadonlySet<string>; naoLidas: ReadonlySet<string> }): Chat | undefined {
  return lista.find((c) => c.id === x.espera) ?? lista.find((c) => x.rodando.has(c.id)) ?? lista.find((c) => x.naoLidas.has(c.id)) ?? lista[0];
}
