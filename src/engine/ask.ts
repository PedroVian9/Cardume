// Ferramenta `perguntar` do Claude: o `claude -p` não tem a AskUserQuestion, então o Cardume registra
// uma ferramenta própria (servidor MCP local, só leitura de stdin/stdout). O modelo a chama como chamaria
// a AskUserQuestion; o Cardume intercepta a chamada no streaming e mostra o cartão de pergunta.

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const ASK_SERVER = 'cardume';
export const ASK_TOOL = `mcp__${ASK_SERVER}__perguntar`;
export const PLAN_TOOL = `mcp__${ASK_SERVER}__plano`;

const TOOL_SCHEMA = {
  name: 'perguntar',
  description: 'Faz uma pergunta ao usuário e mostra opções clicáveis, como a AskUserQuestion do Claude. Use quando precisar de uma decisão antes de continuar. Depois de chamar, encerre o turno e espere a resposta.',
  // Só leitura para o CLI: assim vale também no modo de planejamento (nível Só leitura).
  annotations: { readOnlyHint: true },
  inputSchema: {
    type: 'object',
    properties: {
      pergunta: { type: 'string', description: 'A pergunta, curta e direta.' },
      opcoes: {
        type: 'array',
        description: 'De 2 a 4 respostas prováveis. O usuário ainda pode digitar outra.',
        items: {
          type: 'object',
          properties: { rotulo: { type: 'string' }, descricao: { type: 'string' } },
          required: ['rotulo'],
        },
      },
      multipla: { type: 'boolean', description: 'true quando o usuário pode marcar mais de uma opção.' },
    },
    required: ['pergunta'],
  },
};

const PLAN_SCHEMA = {
  name: 'plano',
  description: 'Mostra ao usuário a lista de tarefas do trabalho (checklist), como o TodoWrite. Use em trabalho com 3 ou mais passos: crie a lista antes de começar e chame de novo, sempre com a lista inteira, ao concluir cada passo. Não use para perguntas simples.',
  annotations: { readOnlyHint: true },
  inputSchema: {
    type: 'object',
    properties: {
      passos: {
        type: 'array',
        description: 'A lista completa, na ordem. No máximo um passo em andamento.',
        items: {
          type: 'object',
          properties: {
            texto: { type: 'string', description: 'O passo, no infinitivo (ex.: Localizar a skill).' },
            ativo: { type: 'string', description: 'Opcional: o mesmo passo no gerúndio (ex.: Localizando a skill).' },
            estado: { type: 'string', enum: ['pendente', 'andamento', 'feita'] },
          },
          required: ['texto', 'estado'],
        },
      },
    },
    required: ['passos'],
  },
};

// Servidor MCP mínimo (JSON-RPC por linha). Responde na hora: quem mostra a pergunta é o Cardume.
const SERVER_SOURCE = `'use strict';
const tools = ${JSON.stringify([TOOL_SCHEMA, PLAN_SCHEMA])};
let buf = '';
const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\\n');
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    if (msg.id === undefined) continue;
    if (msg.method === 'initialize') {
      reply(msg.id, { protocolVersion: (msg.params && msg.params.protocolVersion) || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: '${ASK_SERVER}', version: '1.0.0' } });
    } else if (msg.method === 'tools/list') {
      reply(msg.id, { tools });
    } else if (msg.method === 'tools/call') {
      const plan = msg.params && msg.params.name === 'plano';
      reply(msg.id, { content: [{ type: 'text', text: plan ? 'Lista atualizada. Siga com o trabalho.' : 'Pergunta enviada ao usuário. Encerre o turno agora e espere a resposta.' }] });
    } else if (msg.method === 'ping') {
      reply(msg.id, {});
    } else {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Método desconhecido' } }) + '\\n');
    }
  }
});
`;

/** Grava o servidor num arquivo temporário (nome pelo conteúdo) e devolve o caminho. */
export function askServerFile(): string {
  const dir = join(tmpdir(), 'cardume-prompts');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `ask-${createHash('sha1').update(SERVER_SOURCE).digest('hex').slice(0, 12)}.cjs`);
  writeFileSync(file, SERVER_SOURCE, 'utf8');
  return file;
}

/** O servidor da pergunta no formato do `--mcp-config`. No Electron, o próprio executável roda como Node. */
export function askMcpServer(): { command: string; args: string[]; env: Record<string, string> } {
  return { command: process.execPath, args: [askServerFile()], env: { ELECTRON_RUN_AS_NODE: '1' } };
}

/** Converte a chamada da ferramenta no bloco `pergunta` que o runner já sabe ler. */
export function askBlock(input: unknown): string | undefined {
  const v = input as { pergunta?: unknown; opcoes?: unknown; multipla?: unknown } | null;
  if (typeof v?.pergunta !== 'string' || !v.pergunta.trim()) return;
  const opcoes = Array.isArray(v.opcoes) ? v.opcoes : undefined;
  return '```pergunta\n' + JSON.stringify({ pergunta: v.pergunta, opcoes, multipla: v.multipla === true }) + '\n```';
}

/** Converte a chamada da ferramenta `plano` nos passos da lista de tarefas. */
export function planSteps(input: unknown): { texto: string; estado: 'pendente' | 'andamento' | 'feita'; ativo?: string }[] | undefined {
  const passos = (input as { passos?: unknown } | null)?.passos;
  if (!Array.isArray(passos)) return;
  const lista: { texto: string; estado: 'pendente' | 'andamento' | 'feita'; ativo?: string }[] = [];
  for (const p of passos) {
    if (typeof p?.texto !== 'string' || !p.texto.trim()) continue;
    const estado = p.estado === 'feita' || p.estado === 'andamento' ? p.estado : 'pendente';
    lista.push({ texto: p.texto.trim(), estado, ...(typeof p.ativo === 'string' && p.ativo.trim() && { ativo: p.ativo.trim() }) });
  }
  return lista.length ? lista : undefined;
}
