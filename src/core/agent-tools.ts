// Servidor MCP local com as ferramentas do Cardume que não são do navegador: a base de casos (agentes com
// `casos:`). Mesmo modelo do navegador: um token por turno, revogado quando o turno acaba; as ferramentas que
// cada turno vê dependem do agente e do nível da máquina.

import { randomBytes } from 'node:crypto';
import { startMcpServer, type McpCallResult, type McpHost, type McpServerHandle } from './browser/mcp.ts';
import { callCaseTool, caseInstructions, caseTools, CASE_TOOL_NAMES, type CasesScope } from './cases.ts';
import type { McpServerSpec, PermissionLevel } from '../engine/types.ts';
import type { Maestro, MaestroScope } from './office/maestro.ts';

export const TOOLS_SERVER = 'cardume_ferramentas';

export interface ToolsRequest {
  chatId: string;
  agente: string;
  permissao: PermissionLevel;
  /** Raiz da pasta de agentes com a base de casos (agente com `casos:`). */
  casos?: string;
  /** Conversa do Maestro: as ferramentas do escritório. `aprovar` pergunta na conversa. */
  escritorio?: { aprovar: (texto: string, signal?: AbortSignal) => Promise<boolean> };
}

/** Acesso de um turno (mesmo formato do acesso ao navegador). */
export interface ToolsAccess {
  server: McpServerSpec;
  instructions?: string;
  release: () => void;
}

interface Grant {
  chatId: string;
  agente: string;
  casos?: CasesScope;
  escritorio?: MaestroScope;
}

export function agentToolsModule(deps: { version: string; maestro?: () => Maestro | undefined }) {
  const grants = new Map<string, Grant>();
  let server: Promise<McpServerHandle> | undefined;

  const host: McpHost<Grant> = {
    name: 'cardume-ferramentas',
    version: deps.version,
    auth: (token) => grants.get(token),
    instructions: (g) => instructionsFor(g),
    tools: (g) => [...(g.casos ? caseTools(g.casos) : []), ...(g.escritorio ? deps.maestro?.()?.tools(g.escritorio) ?? [] : [])],
    call: async (g, nome, args, signal): Promise<McpCallResult> => {
      try {
        if (CASE_TOOL_NAMES.includes(nome) && g.casos) return callCaseTool(g.casos, nome, args);
        const maestro = g.escritorio && deps.maestro?.();
        if (maestro) return await maestro.call({ ...g.escritorio!, signal }, nome, args);
        throw new Error(`Ferramenta não liberada: ${nome}`);
      } catch (err) {
        return { content: [{ type: 'text', text: (err as Error).message || 'Erro na ferramenta.' }], isError: true };
      }
    },
  };

  function instructionsFor(g: Grant): string {
    return g.casos ? caseInstructions(g.casos) : '';
  }

  const ensureServer = () => {
    server ??= startMcpServer(host).catch((err) => {
      server = undefined;
      throw err;
    });
    return server;
  };

  /** Acesso do turno; undefined quando o agente não tem nenhuma dessas ferramentas. */
  async function access(req: ToolsRequest): Promise<ToolsAccess | undefined> {
    if (!req.casos && !(req.escritorio && deps.maestro?.())) return undefined;
    const srv = await ensureServer();
    const token = randomBytes(24).toString('hex');
    const grant: Grant = {
      chatId: req.chatId,
      agente: req.agente,
      ...(req.casos ? { casos: { raiz: req.casos, leitura: req.permissao === 'leitura', autor: req.agente } } : {}),
      ...(req.escritorio ? { escritorio: { chatId: req.chatId, permissao: req.permissao, aprovar: req.escritorio.aprovar } } : {}),
    };
    grants.set(token, grant);
    const nomes = host.tools(grant).map((t) => t.name).join(', ');
    return {
      server: { name: TOOLS_SERVER, url: srv.url, token },
      instructions: `## Ferramentas do Cardume\n${instructionsFor(grant)}\nAs ferramentas ficam no servidor MCP ${TOOLS_SERVER} (${nomes}).`,
      release: () => { grants.delete(token); },
    };
  }

  return {
    access,
    /** Quantos turnos têm acesso agora (para testes e diagnóstico). */
    active: () => grants.size,
    stop: () => {
      grants.clear();
      void server?.then((s) => s.close()).catch(() => {});
    },
  };
}
