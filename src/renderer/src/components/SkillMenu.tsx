import { useEffect, useState, type ChangeEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import type { Config } from '../../../shared/api';
import { cn } from '@/lib/utils';
import { Avatar } from './ui/avatar';
import { agentTitle } from './ui/face';
import { ENGINE_LABEL } from './EngineDot';

type Trigger = '/' | '@';
interface Item { nome: string; chave: string; descricao?: string; tag?: string; agente?: boolean }

const TITULO: Record<Trigger, string> = {
  '/': 'Skills (valem só para este pedido)',
  '@': 'Agentes (respondem só esta mensagem)',
};

/** Prefixo do plugin que leva os comandos de ~/.claude/commands ao turno (ponte de skills): `/comando` vale sem ele. */
const PLUGIN_DA_MAQUINA = 'claude-da-maquina:';

/**
 * Menu do campo de mensagem: abre ao digitar `/` ou `@` no começo de uma palavra.
 * `/nome` chama uma skill e `@nome` chama um agente, e os dois valem só para aquele pedido.
 * `agentes: false` desliga o `@` (conversa de um agente só). `nativas`: as skills que o Claude Code
 * carregou no último turno (as do Claude da máquina e dos plugins), listadas depois das do Cardume.
 */
export function useComposerMenu(
  config: Config | null,
  draft: string,
  setDraft: (s: string) => void,
  input: RefObject<HTMLTextAreaElement | null>,
  opts: { agentSkills?: string[]; agentes?: boolean; agenteAtual?: string; nativas?: string[] } = {},
): { onChange: (e: ChangeEvent<HTMLTextAreaElement>) => void; onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => boolean; menu: ReactNode } {
  const [open, setOpen] = useState<{ trigger: Trigger; q: string; start: number } | null>(null);
  const [sel, setSel] = useState(0);
  const q = open?.q.toLowerCase() ?? '';
  const source = !open ? [] : open.trigger === '/' ? skillItems(config, opts.agentSkills, opts.nativas) : agentItems(config, opts.agenteAtual);
  const items = source.filter((k) => k.nome.toLowerCase().includes(q))
    .sort((a, b) => Number(b.nome.toLowerCase().startsWith(q)) - Number(a.nome.toLowerCase().startsWith(q)))
    .slice(0, 10);

  const pick = (nome: string) => {
    const el = input.current;
    if (!open || !el) return;
    const caret = el.selectionStart;
    const pos = open.start + nome.length + 2;
    setDraft(`${draft.slice(0, open.start)}${open.trigger}${nome} ${draft.slice(caret)}`);
    setOpen(null);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(pos, pos); });
  };

  const onChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const caret = e.target.selectionStart;
    // Skill aceita `.` e `:` no nome; agente, só o que o nome de agente permite (o mesmo que o runner lê).
    const m = /(?:^|\s)(?:(\/)([\w.:-]*)|(@)([\w-]*))$/.exec(e.target.value.slice(0, caret));
    const trigger = (m?.[1] ?? m?.[3]) as Trigger | undefined;
    const busca = m?.[2] ?? m?.[4] ?? '';
    setOpen(trigger && (trigger === '/' || opts.agentes !== false) ? { trigger, q: busca, start: caret - busca.length - 1 } : null);
    setSel(0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!open || !items.length) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((i) => (i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length);
      return true;
    }
    if ((e.key === 'Enter' || e.key === 'Tab') && !e.nativeEvent.isComposing) {
      e.preventDefault();
      pick(items[Math.min(sel, items.length - 1)]!.nome);
      return true;
    }
    if (e.key === 'Escape') {
      setOpen(null);
      return true;
    }
    return false;
  };

  const menu = open && items.length > 0 ? (
    <ul role="listbox" aria-label={open.trigger === '@' ? 'Agentes' : 'Skills'} className="absolute inset-x-0 bottom-full z-20 mb-2 max-h-[280px] overflow-auto rounded-card border border-border-strong bg-surface-raised p-1 shadow-2xl shadow-black/60">
      <li className="px-2 py-1 text-xs text-text-dim">{TITULO[open.trigger]}</li>
      {items.map((k, i) => (
        <li key={k.chave} role="option" aria-selected={i === sel}
          onMouseDown={(e) => { e.preventDefault(); pick(k.nome); }} onMouseEnter={() => setSel(i)}
          className={cn('flex cursor-pointer items-center gap-2 rounded-[10px] px-2 py-1.5 text-sm', i === sel && 'bg-surface-hover')}>
          {k.agente && <Avatar name={k.nome} size={18} />}
          <span className="shrink-0 font-medium">{open.trigger}{k.nome}</span>
          {k.agente && agentTitle(k.nome) !== k.nome && <span className="shrink-0 text-xs text-text-secondary">{agentTitle(k.nome)}</span>}
          {k.descricao && <span className="min-w-0 flex-1 truncate text-xs text-text-muted">{k.descricao}</span>}
          {k.tag && <span className="ml-auto shrink-0 text-xs text-text-dim">{k.tag}</span>}
        </li>
      ))}
    </ul>
  ) : null;

  return { onChange, onKeyDown, menu };
}

/** Skills do Cardume e, depois, as do Claude da máquina que não têm o mesmo nome. */
function skillItems(config: Config | null, agentSkills?: string[], nativas?: string[]): Item[] {
  const doCardume: Item[] = (config?.skills ?? []).map((k) => ({ nome: k.nome, descricao: k.descricao, chave: k.arquivo, tag: agentSkills?.includes(k.nome) ? 'do agente' : undefined }));
  const conhecidas = new Set(doCardume.map((k) => k.nome.toLowerCase()));
  const doClaude: Item[] = [...new Set((nativas ?? []).map((n) => (n.startsWith(PLUGIN_DA_MAQUINA) ? n.slice(PLUGIN_DA_MAQUINA.length) : n)))]
    .filter((n) => !conhecidas.has(n.toLowerCase()))
    .map((n) => ({ nome: n, chave: `claude:${n}`, tag: 'do Claude' }));
  return [...doCardume, ...doClaude];
}

/** Agentes que o `@` chama, um por nome (o runner escolhe o da pasta da conversa). */
function agentItems(config: Config | null, atual?: string): Item[] {
  const nomes = new Set<string>();
  return (config?.agents ?? []).filter((a) => a.nome !== atual && !nomes.has(a.nome) && !!nomes.add(a.nome))
    .map((a) => ({ nome: a.nome, chave: `agente:${a.nome}`, descricao: firstLine(a.instrucoes), tag: ENGINE_LABEL[a.motor], agente: true }));
}

function firstLine(texto: string): string | undefined {
  return texto.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '').trim() || undefined;
}

/** Skills que o Claude Code carregou no último turno (atualiza a cada turno do Claude). */
export function useNativeSkills(): string[] {
  const [nomes, setNomes] = useState<string[]>([]);
  useEffect(() => {
    let ativo = true;
    void window.cardume.nativeSkills().then((n) => { if (ativo && n.length) setNomes(n); }).catch(() => {});
    const off = window.cardume.onRunEvent((ev) => { if (ev.tipo === 'skills') setNomes(ev.nomes); });
    return () => { ativo = false; off(); };
  }, []);
  return nomes;
}
