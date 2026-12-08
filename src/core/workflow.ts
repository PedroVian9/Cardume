// Workflow sequencial com condições: cada passo pode ter uma tarefa própria (com {{variáveis}}),
// pedir respostas estruturadas ao agente (campos com tipo) e rodar só se uma condição sobre as
// respostas anteriores for verdadeira. Sem ramificações nem laços: a fila é sempre a mesma.

export type FieldType = 'texto' | 'sim/nao' | 'numero';
export type AnswerValue = string | number | boolean;
export type Vars = Record<string, AnswerValue | undefined>;

export interface AnswerField {
  nome: string;
  tipo: FieldType;
}

export const FIELD_TYPES: FieldType[] = ['texto', 'sim/nao', 'numero'];
export const FIELD_RE = /^[a-z_][a-z0-9_]{0,39}$/;
/** Variáveis que todo passo tem. */
export const BUILTIN_VARS = ['pedido', 'anterior'];

/** Aceita "sim/não", "yes/no", "boolean", "number", "text"... e devolve o tipo do Cardume. */
export function normalizeType(raw: unknown): FieldType {
  const t = String(raw ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/^(sim\/nao|yes\/no|bool(ean)?|s\/n)$/.test(t)) return 'sim/nao';
  if (/^(numero|number|int|float)$/.test(t)) return 'numero';
  return 'texto';
}

/** `respostas:` do YAML: mapa { campo: tipo } ou lista ["campo: tipo"]. */
export function parseFields(raw: unknown): AnswerField[] {
  const out: AnswerField[] = [];
  const add = (nome: string, tipo: unknown) => {
    const n = nome.trim();
    if (!FIELD_RE.test(n)) throw new Error(`campo de resposta inválido: "${n}" (use letras minúsculas, números e _)`);
    if (!out.some((f) => f.nome === n)) out.push({ nome: n, tipo: normalizeType(tipo) });
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') {
        const [n = '', t] = item.split(':');
        add(n, t);
      } else if (item && typeof item === 'object') {
        for (const [n, t] of Object.entries(item)) add(n, t);
      }
    }
  } else if (raw && typeof raw === 'object') {
    for (const [n, t] of Object.entries(raw)) add(n, t);
  }
  return out;
}

export function fieldsToYaml(fields: AnswerField[]): Record<string, FieldType> {
  return Object.fromEntries(fields.map((f) => [f.nome, f.tipo]));
}

/** Troca {{variavel}} pelo valor; variável sem valor vira vazio. */
export function renderTemplate(template: string, vars: Vars): string {
  return template.replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/gi, (_, k: string) => formatValue(vars[k.toLowerCase()]));
}

export function formatValue(v: AnswerValue | undefined): string {
  if (v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  return String(v);
}

/** Variáveis {{x}} usadas num texto. */
export function templateVars(template: string): string[] {
  return [...new Set([...template.matchAll(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/gi)].map((m) => m[1]!.toLowerCase()))];
}

/** Instrução que vai no fim do prompt quando o passo pede respostas. */
export function answersInstruction(fields: AnswerField[]): string {
  const exemplo = Object.fromEntries(fields.map((f) => [f.nome, f.tipo === 'sim/nao' ? true : f.tipo === 'numero' ? 0 : '...']));
  return [
    '## Respostas para o workflow',
    'Ao terminar, escreva como última coisa da resposta um bloco ```json com exatamente estes campos:',
    ...fields.map((f) => `- ${f.nome}: ${f.tipo === 'sim/nao' ? 'true ou false' : f.tipo === 'numero' ? 'número' : 'texto curto'}`),
    '',
    '```json',
    JSON.stringify(exemplo),
    '```',
  ].join('\n');
}

const JSON_BLOCK_RE = /```(?:json)?\s*(\{[\s\S]*?\})\s*```/gi;

/**
 * Tira do texto o último bloco JSON e lê os campos pedidos, convertendo para o tipo de cada um.
 * Campo que faltar fica de fora (a condição que depende dele dá falso).
 */
export function extractAnswers(texto: string, fields: AnswerField[]): { texto: string; respostas: Vars } {
  if (!fields.length) return { texto, respostas: {} };
  const blocks = [...texto.matchAll(JSON_BLOCK_RE)];
  let obj: Record<string, unknown> | undefined;
  let cut: { start: number; end: number } | undefined;
  for (const m of blocks.reverse()) {
    try {
      const parsed = JSON.parse(m[1]!);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed;
        cut = { start: m.index!, end: m.index! + m[0].length };
        break;
      }
    } catch { /* bloco que não é JSON */ }
  }
  if (!obj) return { texto, respostas: {} };
  const respostas: Vars = {};
  const lower = Object.fromEntries(Object.entries(obj).map(([k, v]) => [k.toLowerCase(), v]));
  for (const f of fields) {
    const v = coerce(lower[f.nome], f.tipo);
    if (v !== undefined) respostas[f.nome] = v;
  }
  const limpo = (texto.slice(0, cut!.start) + texto.slice(cut!.end)).trim();
  return { texto: limpo, respostas };
}

function coerce(v: unknown, tipo: FieldType): AnswerValue | undefined {
  if (v === undefined || v === null) return undefined;
  if (tipo === 'sim/nao') {
    if (typeof v === 'boolean') return v;
    const s = String(v).trim().toLowerCase();
    if (['true', 'sim', 'yes', 's', 'y', '1'].includes(s)) return true;
    if (['false', 'nao', 'não', 'no', 'n', '0'].includes(s)) return false;
    return undefined;
  }
  if (tipo === 'numero') {
    const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : undefined;
  }
  return typeof v === 'string' ? v : JSON.stringify(v);
}

// Condições ----------------------------------------------------------------------------------
//
//   plano_pronto                      campo verdadeiro (sim, número ≠ 0, texto não vazio)
//   não plano_pronto | not x | !x     negação
//   status = aprovado                 igualdade (também ==); diferente com !=
//   nota >= 7                         comparação numérica: > >= < <=
//   a = sim e b = não ou c            "e"/"and" liga mais forte que "ou"/"or"

export interface ConditionResult {
  ok: boolean;
  /** Campos citados que nenhum passo anterior respondeu. */
  faltando: string[];
}

const OR_RE = /\s+(?:ou|or|\|\|)\s+/i;
const AND_RE = /\s+(?:e|and|&&)\s+/i;
const CMP_RE = /^([a-z_][a-z0-9_]*)\s*(==|!=|>=|<=|=|>|<)\s*(.+)$/i;
// Negação: palavra seguida de espaço ("não x") ou "!" grudado ("!x", mas não "!=").
const NEG_PREFIX = /^(?:(?:não|nao|not)\s+|!(?!=))/i;
const NOT_RE = NEG_PREFIX;

export function evalCondition(expr: string, vars: Vars): ConditionResult {
  const faltando = new Set<string>();
  const get = (k: string) => {
    const key = k.toLowerCase();
    if (!(key in vars) || vars[key] === undefined) faltando.add(key);
    return vars[key];
  };
  const term = (raw: string): boolean => {
    let t = raw.trim().replace(/^\((.*)\)$/, '$1').trim();
    let neg = false;
    while (NEG_PREFIX.test(t)) {
      t = t.replace(NEG_PREFIX, '').trim();
      neg = !neg;
    }
    const m = t.match(CMP_RE);
    let r: boolean;
    if (m) {
      const left = get(m[1]!);
      r = compare(left, m[2]!, parseLiteral(m[3]!.trim()));
    } else {
      r = truthy(get(t));
    }
    return neg ? !r : r;
  };
  const text = expr.trim();
  if (!text) return { ok: true, faltando: [] };
  const ok = text.split(OR_RE).some((clause) => clause.split(AND_RE).every(term));
  // Avalia tudo para listar os campos faltando, mesmo com curto-circuito acima.
  text.split(OR_RE).forEach((c) => c.split(AND_RE).forEach((t) => {
    const m = t.trim().replace(NOT_RE, '').match(CMP_RE);
    get(m ? m[1]! : t.trim().replace(NOT_RE, ''));
  }));
  return { ok, faltando: [...faltando] };
}

/** Confere a sintaxe e devolve os campos citados (para o editor). */
export function conditionFields(expr: string): string[] {
  const out = new Set<string>();
  for (const c of expr.trim() ? expr.split(OR_RE) : []) {
    for (const t of c.split(AND_RE)) {
      const s = t.trim().replace(/^\((.*)\)$/, '$1').replace(NOT_RE, '').trim();
      const m = s.match(CMP_RE);
      const name = m ? m[1]! : s;
      if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw new Error(`não entendi "${t.trim()}"`);
      out.add(name.toLowerCase());
    }
  }
  return [...out];
}

function parseLiteral(s: string): AnswerValue {
  const unq = s.match(/^["'](.*)["']$/);
  if (unq) return unq[1]!;
  const l = s.toLowerCase();
  if (['true', 'sim', 'yes'].includes(l)) return true;
  if (['false', 'não', 'nao', 'no'].includes(l)) return false;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && s !== '' ? n : s;
}

function truthy(v: AnswerValue | undefined): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  return !!v && !['false', 'não', 'nao', 'no', '0'].includes(v.trim().toLowerCase());
}

function compare(left: AnswerValue | undefined, op: string, right: AnswerValue): boolean {
  if (left === undefined) return op === '!=';
  if (['>', '>=', '<', '<='].includes(op)) {
    const a = Number(left);
    const b = Number(right);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    return op === '>' ? a > b : op === '>=' ? a >= b : op === '<' ? a < b : a <= b;
  }
  let eq: boolean;
  if (typeof right === 'boolean') eq = truthy(left) === right;
  else if (typeof right === 'number') eq = Number(left) === right;
  else eq = formatValue(left).trim().toLowerCase() === right.trim().toLowerCase();
  return op === '!=' ? !eq : eq;
}
