// Leitura e escrita de agentes, skills e workflows do repositório de configuração da equipe.
//
//   <repo>/agents/<nome>.md          frontmatter (nome, motor, modelo, skills) + instruções
//   <repo>/skills/<nome>/SKILL.md    frontmatter opcional (name/description) + conteúdo
//   <repo>/workflows/<nome>.yaml     nome, descricao? + passos [{ agente, se?, modelo?, esforco?, tarefa?, respostas? }]

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { conditionFields, fieldsToYaml, parseFields, type AnswerField } from './workflow.ts';
import type { EngineName } from '../engine/types.ts';

export interface Agent {
  nome: string;
  motor: EngineName;
  modelo?: string;
  /** Esforço (low, medium, high, xhigh, max...). Sem valor, o padrão do CLI. */
  esforco?: string;
  /** Rosto do avatar: forma, cor e humor (expressão). Sem valor, sai do nome. */
  rosto?: string;
  cor?: string;
  humor?: string;
  skills: string[];
  instrucoes: string;
  /** Caminho relativo ao repositório. */
  arquivo: string;
}

export interface Skill {
  nome: string;
  descricao?: string;
  conteudo: string;
  /** Pasta da skill (absoluta): arquivos citados no SKILL.md ficam aqui. */
  pasta: string;
  arquivo: string;
}

export interface WorkflowStep {
  agente: string;
  modelo?: string;
  esforco?: string;
  /** Tarefa do passo, com {{pedido}}, {{anterior}} e os campos de respostas anteriores. Vazio: pedido + saída anterior. */
  tarefa?: string;
  /** Campos que o agente devolve no fim (bloco JSON), para os passos seguintes usarem. */
  respostas?: AnswerField[];
  /** Condição sobre as respostas anteriores: falsa, o passo é pulado. */
  se?: string;
}

export interface Workflow {
  nome: string;
  descricao?: string;
  passos: WorkflowStep[];
  arquivo: string;
}

export interface ConfigProblem {
  arquivo: string;
  mensagem: string;
}

export interface Config {
  agents: Agent[];
  skills: Skill[];
  workflows: Workflow[];
  problemas: ConfigProblem[];
}

export const NOME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const ENGINES: EngineName[] = ['claude', 'codex'];

/** Separa o frontmatter YAML (entre `---`) do corpo em markdown. */
export function splitFrontmatter(text: string): { data: Record<string, unknown>; body: string } {
  const src = text.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const m = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(src);
  if (!m) return { data: {}, body: src };
  const data = parseYaml(m[1]!) as unknown;
  return {
    data: data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {},
    body: src.slice(m[0].length),
  };
}

function str(v: unknown): string | undefined {
  if (typeof v === 'string' && v.trim()) return v.trim();
  if (typeof v === 'number') return String(v);
  return undefined;
}

function list(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(str).filter((s): s is string => !!s);
  const s = str(v);
  return s ? s.split(',').map((x) => x.trim()).filter(Boolean) : [];
}

export function parseAgent(text: string, arquivo: string): Agent {
  const { data, body } = splitFrontmatter(text);
  const fallback = arquivo.replace(/^.*[\\/]/, '').replace(/\.md$/i, '');
  const motor = (str(data.motor) ?? 'claude').toLowerCase();
  if (!ENGINES.includes(motor as EngineName)) throw new Error(`motor "${motor}" inválido (use claude ou codex)`);
  return {
    nome: str(data.nome) ?? fallback,
    motor: motor as EngineName,
    modelo: str(data.modelo),
    ...(str(data.esforco) ? { esforco: str(data.esforco) } : {}),
    ...(str(data.rosto) ? { rosto: str(data.rosto) } : {}),
    ...(str(data.cor) ? { cor: str(data.cor) } : {}),
    ...(str(data.humor) ? { humor: str(data.humor) } : {}),
    skills: list(data.skills),
    instrucoes: body.trim(),
    arquivo,
  };
}

export function serializeAgent(a: AgentInput): string {
  const lines = ['---', `nome: ${a.nome}`, `motor: ${a.motor}`];
  if (a.modelo?.trim()) lines.push(`modelo: ${yamlScalar(a.modelo.trim())}`);
  if (a.esforco?.trim()) lines.push(`esforco: ${yamlScalar(a.esforco.trim())}`);
  if (a.rosto?.trim()) lines.push(`rosto: ${yamlScalar(a.rosto.trim())}`);
  if (a.cor?.trim()) lines.push(`cor: ${yamlScalar(a.cor.trim())}`);
  if (a.humor?.trim()) lines.push(`humor: ${yamlScalar(a.humor.trim())}`);
  lines.push(`skills: [${a.skills.map(yamlScalar).join(', ')}]`);
  lines.push('---', '');
  return lines.join('\n') + a.instrucoes.trim() + '\n';
}

function yamlScalar(s: string): string {
  return /^[\w./-]+$/.test(s) ? s : JSON.stringify(s);
}

export function parseSkill(text: string, nome: string, pasta: string, arquivo: string): Skill {
  const { data, body } = splitFrontmatter(text);
  return {
    nome: str(data.name) ?? str(data.nome) ?? nome,
    descricao: str(data.description) ?? str(data.descricao),
    conteudo: body.trim(),
    pasta,
    arquivo,
  };
}

export function parseWorkflow(text: string, arquivo: string): Workflow {
  const data = parseYaml(text.replace(/^﻿/, '')) as Record<string, unknown> | null;
  if (!data || typeof data !== 'object') throw new Error('arquivo vazio ou inválido');
  const fallback = arquivo.replace(/^.*[\\/]/, '').replace(/\.ya?ml$/i, '');
  const passosRaw = Array.isArray(data.passos) ? data.passos : [];
  const passos: WorkflowStep[] = passosRaw.map((p, i) => {
    if (typeof p === 'string') return { agente: p };
    const agente = str((p as Record<string, unknown>)?.agente);
    if (!agente) throw new Error(`passo ${i + 1} sem "agente"`);
    const r = p as Record<string, unknown>;
    const se = str(r.se);
    if (se) {
      try { conditionFields(se); } catch (err) { throw new Error(`passo ${i + 1}: condição inválida, ${(err as Error).message}`); }
    }
    return cleanStep({
      agente, modelo: str(r.modelo), esforco: str(r.esforco),
      tarefa: typeof r.tarefa === 'string' ? r.tarefa : undefined,
      respostas: r.respostas === undefined ? undefined : parseFields(r.respostas),
      se,
    });
  });
  return { nome: str(data.nome) ?? fallback, descricao: str(data.descricao), passos, arquivo };
}

export function serializeWorkflow(w: Pick<Workflow, 'nome' | 'passos'> & { descricao?: string }): string {
  const out: Record<string, unknown> = { nome: w.nome };
  if (w.descricao?.trim()) out.descricao = w.descricao.trim();
  out.passos = w.passos.map((p) => {
    const c = cleanStep(p);
    // Passo simples continua uma linha só no YAML; os campos ficam numa ordem fixa e legível.
    const o: Record<string, unknown> = { agente: c.agente };
    if (c.se) o.se = c.se;
    if (c.modelo) o.modelo = c.modelo;
    if (c.esforco) o.esforco = c.esforco;
    // Termina em quebra de linha para o YAML usar o bloco "|" (texto legível no Git).
    if (c.tarefa) o.tarefa = `${c.tarefa}\n`;
    if (c.respostas?.length) o.respostas = fieldsToYaml(c.respostas);
    return o;
  });
  return stringifyYaml(out, { lineWidth: 0 });
}

/** Passo sem campos vazios: só o que foi escolhido vai para o YAML. */
export function cleanStep(p: WorkflowStep): WorkflowStep {
  const out: WorkflowStep = { agente: p.agente };
  if (p.modelo?.trim()) out.modelo = p.modelo.trim();
  if (p.esforco?.trim()) out.esforco = p.esforco.trim();
  if (p.tarefa?.trim()) out.tarefa = p.tarefa.trim();
  if (p.respostas?.length) out.respostas = p.respostas.map((f) => ({ nome: f.nome, tipo: f.tipo }));
  if (p.se?.trim()) out.se = p.se.trim();
  return out;
}

function files(dir: string, re: RegExp): string[] {
  try {
    return readdirSync(dir).filter((f) => re.test(f)).sort();
  } catch {
    return [];
  }
}

/** Lê tudo do repositório. Arquivo com problema não derruba os outros: vai para `problemas`. */
export function readConfig(root: string): Config {
  const cfg: Config = { agents: [], skills: [], workflows: [], problemas: [] };
  const attempt = (arquivo: string, fn: () => void) => {
    try {
      fn();
    } catch (err) {
      cfg.problemas.push({ arquivo, mensagem: (err as Error).message });
    }
  };

  for (const f of files(join(root, 'agents'), /\.md$/i)) {
    const arquivo = `agents/${f}`;
    attempt(arquivo, () => cfg.agents.push(parseAgent(readFileSync(join(root, arquivo), 'utf8'), arquivo)));
  }
  const skillsDir = join(root, 'skills');
  for (const d of files(skillsDir, /^[^.]/)) {
    const pasta = join(skillsDir, d);
    const file = join(pasta, 'SKILL.md');
    try {
      if (!statSync(pasta).isDirectory() || !existsSync(file)) continue;
    } catch {
      continue;
    }
    const arquivo = `skills/${d}/SKILL.md`;
    attempt(arquivo, () => cfg.skills.push(parseSkill(readFileSync(file, 'utf8'), d, pasta, arquivo)));
  }
  for (const f of files(join(root, 'workflows'), /\.ya?ml$/i)) {
    const arquivo = `workflows/${f}`;
    attempt(arquivo, () => cfg.workflows.push(parseWorkflow(readFileSync(join(root, arquivo), 'utf8'), arquivo)));
  }

  const dup = (kind: string, names: string[]) => {
    const seen = new Set<string>();
    for (const n of names) {
      if (seen.has(n)) cfg.problemas.push({ arquivo: kind, mensagem: `nome repetido: "${n}"` });
      seen.add(n);
    }
  };
  dup('agents', cfg.agents.map((a) => a.nome));
  dup('workflows', cfg.workflows.map((w) => w.nome));

  for (const a of cfg.agents) {
    for (const s of a.skills) {
      if (!cfg.skills.some((k) => k.nome === s)) cfg.problemas.push({ arquivo: a.arquivo, mensagem: `skill "${s}" não existe` });
    }
  }
  for (const w of cfg.workflows) {
    for (const p of w.passos) {
      if (!cfg.agents.some((a) => a.nome === p.agente)) cfg.problemas.push({ arquivo: w.arquivo, mensagem: `agente "${p.agente}" não existe` });
    }
  }
  return cfg;
}

export interface AgentInput {
  nome: string;
  motor: EngineName;
  modelo?: string;
  esforco?: string;
  rosto?: string;
  cor?: string;
  humor?: string;
  skills: string[];
  instrucoes: string;
}

function checkName(nome: string): void {
  if (!NOME_RE.test(nome)) throw new Error('Nome inválido: use letras minúsculas, números, hífen ou _.');
}

/** Grava o agente em agents/<nome>.md. `antigo` é o arquivo anterior, para renomear. */
export function saveAgent(root: string, a: AgentInput, antigo?: string): string {
  checkName(a.nome);
  if (!ENGINES.includes(a.motor)) throw new Error('Motor inválido.');
  const arquivo = `agents/${a.nome}.md`;
  if (arquivo !== antigo && existsSync(join(root, arquivo))) throw new Error(`Já existe um agente "${a.nome}".`);
  mkdirSync(join(root, 'agents'), { recursive: true });
  writeFileSync(join(root, arquivo), serializeAgent(a), 'utf8');
  if (antigo && antigo !== arquivo) rmSync(join(root, antigo), { force: true });
  return arquivo;
}

export function saveWorkflow(root: string, w: { nome: string; descricao?: string; passos: WorkflowStep[] }, antigo?: string): string {
  checkName(w.nome);
  if (!w.passos.length) throw new Error('O workflow precisa de pelo menos um passo.');
  for (const [i, p] of w.passos.entries()) {
    if (!p.agente) throw new Error('Todo passo precisa de um agente.');
    if (p.se?.trim()) {
      try { conditionFields(p.se); } catch (err) { throw new Error(`Passo ${i + 1}: condição inválida, ${(err as Error).message}.`); }
    }
  }
  const arquivo = `workflows/${w.nome}.yaml`;
  if (arquivo !== antigo && existsSync(join(root, arquivo))) throw new Error(`Já existe um workflow "${w.nome}".`);
  mkdirSync(join(root, 'workflows'), { recursive: true });
  writeFileSync(join(root, arquivo), serializeWorkflow(w), 'utf8');
  if (antigo && antigo !== arquivo) rmSync(join(root, antigo), { force: true });
  return arquivo;
}

export function deleteFile(root: string, arquivo: string): void {
  if (!/^(agents|workflows)\/[^\\/]+\.(md|ya?ml)$/i.test(arquivo)) throw new Error('Arquivo fora do repositório de configuração.');
  rmSync(join(root, arquivo), { force: true });
}

export interface ConfigChanges {
  agents: { adicionados: string[]; removidos: string[]; alterados: string[] };
  skills: { adicionados: string[]; removidos: string[]; alterados: string[] };
  workflows: { adicionados: string[]; removidos: string[]; alterados: string[] };
}

function diffBy<T extends { nome: string }>(a: T[], b: T[], key: (x: T) => string) {
  const before = new Map(a.map((x) => [x.nome, key(x)]));
  const after = new Map(b.map((x) => [x.nome, key(x)]));
  return {
    adicionados: [...after.keys()].filter((n) => !before.has(n)),
    removidos: [...before.keys()].filter((n) => !after.has(n)),
    alterados: [...after.keys()].filter((n) => before.has(n) && before.get(n) !== after.get(n)),
  };
}

/** O que mudou entre duas leituras do repositório. */
export function diffConfig(a: Config, b: Config): ConfigChanges {
  return {
    agents: diffBy(a.agents, b.agents, (x) => JSON.stringify([x.motor, x.modelo, x.esforco, x.rosto, x.cor, x.humor, x.skills, x.instrucoes])),
    skills: diffBy(a.skills, b.skills, (x) => JSON.stringify([x.descricao, x.conteudo])),
    workflows: diffBy(a.workflows, b.workflows, (x) => JSON.stringify([x.descricao, x.passos])),
  };
}

export function countChanges(c: ConfigChanges): number {
  return [c.agents, c.skills, c.workflows].reduce((n, g) => n + g.adicionados.length + g.removidos.length + g.alterados.length, 0);
}
