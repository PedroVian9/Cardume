// Limites de uso da assinatura (janela de 5 horas, semanal...), lidos pelos CLIs oficiais:
//
// Claude Code: pedido de controle "get_usage" no modo stream-json (o mesmo que o /usage e o SDK
// oficial usam). CLIs antigos não conhecem o pedido; aí o Cardume avisa para atualizar.
// Codex: "account/rateLimits/read" no `codex app-server` oficial.
// Nenhum token é lido: só a resposta do próprio CLI, com a pasta da conta.

import { spawn } from 'node:child_process';
import { codexRpc } from './codex-app-server.ts';
import { killTree, spawnable } from './platform.ts';
import type { EngineName } from './types.ts';

export interface UsageWindow {
  /** Rótulo curto: "5 horas", "Semanal", "Mensal"... */
  nome: string;
  /** Duração da janela, em minutos. */
  minutos: number;
  /** Quanto já foi usado, 0 a 100. */
  usadoPct: number;
  /** Quando a janela renova (epoch em ms). */
  renovaEm?: number;
}

export interface UsageInfo {
  motor: EngineName;
  /** Da mais curta para a mais longa. */
  janelas: UsageWindow[];
  plano?: string;
  /** Por que não deu para ler (CLI antigo, sem login, chave de API...). */
  erro?: string;
  /** A leitura falhou (vale tentar depois). Diferente de a conta não ter limites. */
  falhou?: boolean;
  lidoEm: number;
  /** Nome da conta lida (preenchido pelo app quando o motor tem contas cadastradas). */
  conta?: string;
  /** E-mail da conta lida (vem do status do CLI, sem ler tokens). */
  email?: string;
  /** Pasta de login da conta lida (para saber se é a que está rodando um turno). */
  pasta?: string;
}

const WEEK = 10_080;

export function windowName(minutos: number): string {
  if (minutos === 300) return '5 horas';
  if (minutos === WEEK) return 'Semanal';
  if (minutos === 1_440) return 'Diário';
  if (minutos >= 40_000 && minutos <= 45_000) return 'Mensal';
  if (minutos % 1_440 === 0) return `${minutos / 1_440} dias`;
  if (minutos % 60 === 0) return `${minutos / 60} horas`;
  return `${minutos} min`;
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));

/** Resposta do get_usage do Claude Code → janelas. A semanal do Sonnet/Opus vale se for a que mais aperta. */
export function parseClaudeUsage(raw: unknown): Omit<UsageInfo, 'motor' | 'lidoEm'> {
  const r = raw as { rate_limits_available?: unknown; rate_limits?: Record<string, unknown> | null; subscription_type?: unknown } | null;
  const plano = typeof r?.subscription_type === 'string' ? cap(r.subscription_type) : undefined;
  // O CLI diz que a conta tem limites mas não trouxe os números: a consulta dele falhou (ex.: HTTP 429).
  if (!r || (r.rate_limits_available === true && !r.rate_limits)) {
    return { janelas: [], plano, falhou: true, erro: 'Não deu para ler o uso agora. Tente em alguns minutos.' };
  }
  if (r.rate_limits_available !== true || !r.rate_limits) {
    return { janelas: [], plano, erro: 'Esta conta não tem limites de assinatura (chave de API ou plano sem limites).' };
  }
  const win = (key: string, minutos: number): UsageWindow | undefined => {
    const w = r.rate_limits![key] as { utilization?: unknown; resets_at?: unknown } | null | undefined;
    if (!w || typeof w.utilization !== 'number' || !Number.isFinite(w.utilization)) return undefined;
    const reset = typeof w.resets_at === 'string' ? Date.parse(w.resets_at) : Number.NaN;
    return { nome: windowName(minutos), minutos, usadoPct: clamp(w.utilization), renovaEm: Number.isFinite(reset) ? reset : undefined };
  };
  const curta = win('five_hour', 300);
  const semanais = ['seven_day', 'seven_day_opus', 'seven_day_sonnet'].map((k) => win(k, WEEK)).filter((w): w is UsageWindow => !!w);
  const semanal = semanais.sort((a, b) => b.usadoPct - a.usadoPct)[0];
  return { janelas: [curta, semanal].filter((w): w is UsageWindow => !!w), plano };
}

interface CodexWindowRaw { usedPercent?: unknown; windowDurationMins?: unknown; resetsAt?: unknown }

/** Resposta do account/rateLimits/read do Codex → janelas. */
export function parseCodexUsage(raw: unknown): Omit<UsageInfo, 'motor' | 'lidoEm'> {
  const rl = (raw as { rateLimits?: { primary?: CodexWindowRaw | null; secondary?: CodexWindowRaw | null; planType?: unknown } | null } | null)?.rateLimits;
  if (!rl) return { janelas: [], erro: 'O Codex não informou limites para esta conta.' };
  const janelas: UsageWindow[] = [];
  for (const w of [rl.primary, rl.secondary]) {
    if (!w || typeof w.usedPercent !== 'number') continue;
    const minutos = typeof w.windowDurationMins === 'number' ? w.windowDurationMins : 0;
    const reset = typeof w.resetsAt === 'number' && w.resetsAt > 0 ? (w.resetsAt > 1e11 ? w.resetsAt : w.resetsAt * 1000) : undefined;
    janelas.push({ nome: minutos ? windowName(minutos) : 'Limite', minutos, usadoPct: clamp(w.usedPercent), renovaEm: reset });
  }
  janelas.sort((a, b) => a.minutos - b.minutos);
  return { janelas, plano: typeof rl.planType === 'string' ? cap(rl.planType) : undefined };
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Pede o get_usage ao `claude` oficial. */
export function claudeUsage(opts: { accountDir?: string; bin?: string; timeoutMs?: number } = {}): Promise<UsageInfo> {
  const lidoEm = Date.now();
  return new Promise((resolve) => {
    let target;
    try {
      target = spawnable(opts.bin ?? 'claude', ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose']);
    } catch (err) {
      resolve({ motor: 'claude', janelas: [], erro: (err as Error).message, falhou: true, lidoEm });
      return;
    }
    const env: NodeJS.ProcessEnv = { ...process.env, ...target.env };
    if (opts.accountDir) env.CLAUDE_CONFIG_DIR = opts.accountDir;
    const child = spawn(target.file, target.args, { env, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let buf = '';
    let done = false;
    const finish = (info: Omit<UsageInfo, 'motor' | 'lidoEm'>) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { child.stdin.end(); } catch { /* já fechou */ }
      if (child.pid) killTree(child.pid);
      resolve({ motor: 'claude', lidoEm, ...info });
    };
    const timer = setTimeout(() => finish({ janelas: [], falhou: true, erro: 'O Claude Code demorou demais para responder.' }), opts.timeoutMs ?? 25_000);
    child.on('error', (err) => finish({ janelas: [], falhou: true, erro: (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'Claude Code não instalado.' : err.message }));
    child.on('close', () => finish({ janelas: [], falhou: true, erro: 'O Claude Code fechou sem responder.' }));
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith('{')) continue;
        let j: any;
        try { j = JSON.parse(line); } catch { continue; }
        if (j.type !== 'control_response' || j.response?.request_id !== 'cardume-usage') continue;
        if (j.response.subtype === 'error') {
          const msg = String(j.response.error ?? '');
          finish({ janelas: [], falhou: true, erro: /unsupported|unknown/i.test(msg) ? 'Atualize o Claude Code para ver os limites.' : msg || 'Falha ao ler os limites.' });
        } else {
          finish(parseClaudeUsage(j.response.response));
        }
      }
    });
    // Como o SDK oficial: initialize primeiro, depois o pedido de uso.
    child.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'cardume-init', request: { subtype: 'initialize' } }) + '\n');
    child.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'cardume-usage', request: { subtype: 'get_usage', skip_behaviors: true } }) + '\n');
  });
}

export async function codexUsage(accountDir?: string, bin?: string): Promise<UsageInfo> {
  const lidoEm = Date.now();
  try {
    const res = await codexRpc([{ method: 'account/rateLimits/read' }], { accountDir, bin, timeoutMs: 20_000 });
    const r = Object.values(res)[0];
    if (r?.error) return { motor: 'codex', janelas: [], erro: r.error.message ?? 'Falha ao ler os limites.', falhou: true, lidoEm };
    return { motor: 'codex', lidoEm, ...parseCodexUsage(r?.result) };
  } catch (err) {
    return { motor: 'codex', janelas: [], erro: (err as Error).message, falhou: true, lidoEm };
  }
}

export function readUsage(engine: EngineName, accountDir?: string): Promise<UsageInfo> {
  return engine === 'claude' ? claudeUsage({ accountDir }) : codexUsage(accountDir);
}
