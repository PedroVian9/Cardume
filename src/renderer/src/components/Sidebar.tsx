import { useState, type ReactNode } from 'react';
import {
  ArrowDownToLine, Bot, Folder, FolderOpen, Folders, GitBranch, KeyRound, Loader2, MoreHorizontal, Plus, RefreshCw,
  Search, SquarePen, Trash2, Upload, Workflow as WorkflowIcon, X,
} from 'lucide-react';
import type { Chat, Config, ConfigRepo, Project, RepoStatus } from '../../../shared/api';
import { cn, timeLabel } from '@/lib/utils';
import { Avatar, Tag } from './ui/avatar';
import { MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger } from './ui/menu';
import { ENGINE_LABEL } from './EngineDot';

export type Tab = 'projetos' | 'agentes' | 'workflows';

export interface Selection {
  tab: Tab;
  projectId?: string;
  chatId?: string;
  /** Arquivo do agente selecionado, ou 'novo'. */
  agentFile?: string;
  workflowFile?: string;
}

interface Props {
  sel: Selection;
  onSelect: (s: Selection) => void;
  repo: ConfigRepo;
  config: Config | null;
  configError?: string;
  projects: Project[];
  chats: Record<string, Chat[]>;
  running: Set<string>;
  status: RepoStatus | null;
  checking: boolean;
  loading: boolean;
  loadError?: string;
  onLoad: () => void;
  onCheck: () => void;
  onPush: () => void;
  onAccounts: () => void;
  onAddProject: () => void;
  onNewChat: (projetoId: string) => void;
  onDeleteChat: (c: Chat) => void;
  onRemoveProject: (p: Project) => void;
  onChangeRepo: () => void;
}

const isMac = navigator.userAgent.includes('Mac');

const PANEL_TITLE: Record<Tab, string> = { projetos: 'Projetos', agentes: 'Agentes', workflows: 'Workflows' };

/** Barra lateral em duas colunas, como no VS Code: trilho de ícones + lista da seção escolhida. */
export function Sidebar(p: Props) {
  return (
    <div className="flex h-full shrink-0">
      <Rail {...p} />
      <ListPanel {...p} />
    </div>
  );
}

function Rail(p: Props) {
  const { sel, onSelect } = p;
  const switchTab = (tab: Tab) => {
    if (tab === sel.tab) return;
    onSelect(tab === 'projetos' ? { tab, projectId: sel.projectId, chatId: sel.chatId } : { tab });
  };
  const items: { id: Tab; icon: ReactNode; count?: number }[] = [
    { id: 'projetos', icon: <Folders /> },
    { id: 'agentes', icon: <Bot />, count: p.config?.agents.length },
    { id: 'workflows', icon: <WorkflowIcon />, count: p.config?.workflows.length },
  ];
  return (
    <nav className={cn('flex w-[52px] flex-col items-center gap-1 bg-frame pb-2.5', isMac ? 'pt-[44px]' : 'pt-0')}>
      {!isMac && <div className="drag flex h-[var(--titlebar)] w-full shrink-0 items-center justify-center"><OrcaMark size={22} /></div>}
      {items.map((it) => (
        <RailButton key={it.id} title={PANEL_TITLE[it.id]} active={sel.tab === it.id} onClick={() => switchTab(it.id)}>
          {it.icon}
        </RailButton>
      ))}
      <div className="mt-auto flex flex-col items-center gap-1">
        <RailButton title="Contas do Claude Code e do Codex" onClick={p.onAccounts}><KeyRound /></RailButton>
      </div>
    </nav>
  );
}

function RailButton({ children, title, active, onClick }: { children: ReactNode; title: string; active?: boolean; onClick: () => void }) {
  return (
    <button
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cn(
        'relative flex size-9 items-center justify-center rounded-[10px] transition-colors [&_svg]:size-[19px]',
        active ? 'bg-surface text-text' : 'text-text-muted hover:bg-white/[0.04] hover:text-text',
      )}
    >
      {active && <span className="absolute -left-2 top-2 h-5 w-[3px] rounded-r-full bg-text" />}
      {children}
    </button>
  );
}

function ListPanel(p: Props) {
  const { sel, onSelect } = p;
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const q = query.trim().toLowerCase();
  const match = (...xs: (string | undefined)[]) => !q || xs.some((x) => x?.toLowerCase().includes(q));

  const onPlus = () => {
    if (sel.tab === 'projetos') p.onAddProject();
    else if (sel.tab === 'agentes') onSelect({ tab: 'agentes', agentFile: 'novo' });
    else onSelect({ tab: 'workflows', workflowFile: 'novo' });
  };

  return (
    <aside className="flex w-[272px] flex-col overflow-hidden rounded-tl-[12px] border-l border-t border-border-strong bg-sidebar">
      {/* Cabeçalho: título da seção (também arrasta a janela) */}
      <div className={cn('drag flex h-[var(--titlebar)] shrink-0 items-center gap-2 pr-2', isMac ? 'pl-[34px]' : 'pl-3.5')}>
        <span className="text-md font-semibold tracking-tight">{PANEL_TITLE[sel.tab]}</span>
      </div>

      {/* Busca + novo */}
      <div className="flex items-center gap-1.5 px-2 pb-2">
        <div className="flex h-8 flex-1 items-center gap-2 rounded-full bg-surface pl-3 pr-1.5 focus-within:ring-1 focus-within:ring-border-strong">
          <Search className="size-4 shrink-0 text-text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
            placeholder="Buscar"
            className="h-full min-w-0 flex-1 bg-transparent text-sm text-text outline-none placeholder:text-text-muted"
          />
          {query && (
            <button onClick={() => setQuery('')} className="flex size-5 items-center justify-center rounded-full text-text-muted hover:text-text"><X className="size-3.5" /></button>
          )}
        </div>
        <button
          onClick={onPlus}
          title={sel.tab === 'projetos' ? 'Adicionar projeto (pasta)' : sel.tab === 'agentes' ? 'Novo agente' : 'Novo workflow'}
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-light text-light-fg transition-colors hover:bg-white"
        >
          <Plus className="size-[18px]" strokeWidth={2.2} />
        </button>
      </div>

      {/* Lista */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {sel.tab === 'projetos' && (
          <>
            {!p.projects.length && (
              <Empty>
                Adicione a pasta de um projeto para conversar com os agentes.
                <button onClick={p.onAddProject} className="mt-2 block text-accent-text hover:underline">Adicionar projeto</button>
              </Empty>
            )}
            {p.projects.map((proj) => {
              const list = (p.chats[proj.id] ?? []).filter((c) => match(c.titulo, proj.nome));
              if (q && !list.length && !match(proj.nome)) return null;
              const closed = collapsed.has(proj.id) && !q;
              const toggle = () => setCollapsed((s) => { const n = new Set(s); if (n.has(proj.id)) n.delete(proj.id); else n.add(proj.id); return n; });
              return (
                <div key={proj.id} className="mb-0.5">
                  <div className="group flex h-8 items-center rounded-md pr-1 hover:bg-white/[0.04]">
                    <button onClick={toggle} title={proj.pasta} className="flex h-full min-w-0 flex-1 items-center gap-2 pl-2 text-left">
                      {closed ? <Folder className="size-4 shrink-0 text-text-muted" /> : <FolderOpen className="size-4 shrink-0 text-text-muted" />}
                      <span className="truncate text-sm font-medium text-text-secondary">{proj.nome}</span>
                    </button>
                    <MenuRoot>
                      <MenuTrigger asChild>
                        <button title="Opções da pasta" className="flex size-6 items-center justify-center rounded-md text-text-muted opacity-0 hover:bg-surface-hover hover:text-text group-hover:opacity-100 data-[state=open]:opacity-100">
                          <MoreHorizontal className="size-4" />
                        </button>
                      </MenuTrigger>
                      <MenuContent align="end">
                        <MenuItem icon={<FolderOpen />} onSelect={() => void window.orca.openPath(proj.pasta)}>Abrir pasta</MenuItem>
                        <MenuSeparator />
                        <MenuItem icon={<Trash2 />} danger onSelect={() => p.onRemoveProject(proj)}>Tirar do Orca</MenuItem>
                      </MenuContent>
                    </MenuRoot>
                    <button title="Nova conversa" onClick={() => p.onNewChat(proj.id)}
                      className="flex size-6 items-center justify-center rounded-md text-text-muted opacity-0 hover:bg-surface-hover hover:text-text group-hover:opacity-100">
                      <SquarePen className="size-[15px]" />
                    </button>
                  </div>
                  {!closed && list.map((c) => (
                    <ChatRow
                      key={c.id}
                      chat={c}
                      active={sel.chatId === c.id}
                      busy={p.running.has(c.id)}
                      onClick={() => onSelect({ tab: 'projetos', projectId: proj.id, chatId: c.id })}
                      onDelete={() => p.onDeleteChat(c)}
                    />
                  ))}
                  {!closed && !list.length && !q && (
                    <button onClick={() => p.onNewChat(proj.id)} className="flex h-8 w-full items-center gap-1.5 rounded-md pl-8 text-sm text-text-dim hover:bg-white/[0.04] hover:text-text">
                      Nova conversa
                    </button>
                  )}
                </div>
              );
            })}
          </>
        )}

        {sel.tab === 'agentes' && (
          <>
            <ConfigNotice error={p.configError} config={p.config} />
            {p.config && !p.config.agents.length && <Empty>Nenhum agente no repositório ainda.</Empty>}
            {p.config?.agents.filter((a) => match(a.nome, a.instrucoes)).map((a) => (
              <ListRow
                key={a.arquivo}
                active={sel.agentFile === a.arquivo}
                onClick={() => onSelect({ tab: 'agentes', agentFile: a.arquivo })}
                avatar={<Avatar name={a.nome} size={46} />}
                title={a.nome}
                tag={ENGINE_LABEL[a.motor]}
                preview={a.instrucoes.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '') || 'Sem instruções'}
              />
            ))}
          </>
        )}

        {sel.tab === 'workflows' && (
          <>
            <ConfigNotice error={p.configError} config={p.config} />
            {p.config && !p.config.workflows.length && <Empty>Nenhum workflow no repositório ainda.</Empty>}
            {p.config?.workflows.filter((w) => match(w.nome, ...w.passos.map((x) => x.agente))).map((w) => (
              <ListRow
                key={w.arquivo}
                active={sel.workflowFile === w.arquivo}
                onClick={() => onSelect({ tab: 'workflows', workflowFile: w.arquivo })}
                avatar={<StepsAvatar names={w.passos.map((x) => x.agente)} />}
                title={w.nome}
                tag={`${w.passos.length} ${w.passos.length === 1 ? 'passo' : 'passos'}`}
                preview={w.descricao || w.passos.map((x) => x.agente).join(' → ') || 'Sem passos'}
              />
            ))}
          </>
        )}
        {q && <p className="px-2 pt-3 text-xs text-text-dim">Filtrando por “{query}”</p>}
      </div>

      <RepoFooter {...p} />
    </aside>
  );
}

/** Conversa dentro da pasta: só o título, como no Claude Code. */
function ChatRow({ chat, active, busy, onClick, onDelete }: { chat: Chat; active: boolean; busy: boolean; onClick: () => void; onDelete: () => void }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => e.key === 'Enter' && onClick()}
      title={chat.titulo}
      className={cn('group flex h-8 items-center gap-2 rounded-md pl-8 pr-1 text-sm transition-colors', active ? 'bg-surface text-text' : 'text-text-muted hover:bg-white/[0.04] hover:text-text')}
    >
      <span className="min-w-0 flex-1 truncate">{chat.titulo}</span>
      {busy
        ? <Loader2 className="size-3.5 shrink-0 animate-spin text-accent-text" />
        : <span className="shrink-0 pr-1 text-xs text-text-dim group-hover:hidden">{timeLabel(chat.atualizadoEm)}</span>}
      <MenuRoot>
        <MenuTrigger asChild>
          <button onClick={(e) => e.stopPropagation()} title="Opções da conversa"
            className="hidden size-6 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-surface-hover hover:text-text group-hover:flex data-[state=open]:flex">
            <MoreHorizontal className="size-4" />
          </button>
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem icon={<Trash2 />} danger onSelect={onDelete}>Apagar conversa</MenuItem>
        </MenuContent>
      </MenuRoot>
    </div>
  );
}

function ListRow({ active, onClick, avatar, busy, title, tag, time, preview, menu }: {
  active?: boolean; onClick: () => void; avatar: ReactNode; busy?: boolean; title: string; tag?: string; time?: string; preview?: string; menu?: ReactNode;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => e.key === 'Enter' && onClick()}
      className={cn('group relative flex h-[62px] items-center gap-2.5 rounded-md p-2 transition-colors', active ? 'bg-surface' : 'hover:bg-white/[0.03]')}
    >
      <span className="relative">
        {avatar}
        {busy && (
          <span className="absolute -bottom-0.5 -right-0.5 flex size-[18px] items-center justify-center rounded-full bg-sidebar">
            <Loader2 className="size-3.5 animate-spin text-accent-text" />
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-[5px]">
          <strong className="truncate text-md font-medium">{title}</strong>
          {tag && <Tag className="max-w-[90px] truncate">{tag}</Tag>}
          {time && <span className="ml-auto shrink-0 pl-1 text-xs font-medium text-text-faint">{time}</span>}
        </span>
        <span className="truncate text-sm font-medium text-text-muted">{preview}</span>
      </span>
      {menu && (
        <MenuRoot>
          <MenuTrigger asChild>
            <button onClick={(e) => e.stopPropagation()}
              className="absolute right-2 top-2 flex size-6 items-center justify-center rounded-md text-text-muted opacity-0 hover:bg-surface-hover hover:text-text group-hover:opacity-100 data-[state=open]:opacity-100">
              <MoreHorizontal className="size-4" />
            </button>
          </MenuTrigger>
          <MenuContent align="end">{menu}</MenuContent>
        </MenuRoot>
      )}
    </div>
  );
}

function StepsAvatar({ names }: { names: string[] }) {
  const n = names.slice(0, 4);
  if (n.length < 2) return <Avatar name={names[0] ?? 'workflow'} size={46} />;
  return (
    <span className="grid size-[46px] shrink-0 grid-cols-2 gap-[3px]">
      {n.map((x, i) => <Avatar key={i} name={x} size={21} className="text-[0px]" />)}
    </span>
  );
}

function RepoFooter(p: Props) {
  const s = p.status;
  const behind = s?.behind ?? 0;
  const dirty = s?.dirty.length ?? 0;
  const ahead = s?.ahead ?? 0;
  const nome = (p.repo.url ?? p.repo.pasta).replace(/\.git$/, '').split(/[\\/:]/).filter(Boolean).slice(-1)[0];

  return (
    <div className="flex flex-col gap-2 border-t border-border p-2">
      {(dirty > 0 || ahead > 0) && (
        <button onClick={p.onPush}
          className="flex h-8 items-center gap-2 rounded-md bg-warning/10 px-2.5 text-left text-xs font-medium text-warning hover:bg-warning/15">
          <Upload className="size-3.5 shrink-0" />
          <span className="truncate">{dirty > 0 ? `${dirty} ${dirty === 1 ? 'alteração local' : 'alterações locais'}` : `${ahead} commit(s) não enviados`}</span>
          <span className="ml-auto">Enviar</span>
        </button>
      )}
      {s?.fetchError && <p className="line-clamp-2 px-1 text-xs text-danger-text" title={s.fetchError}>Sem acesso ao remoto: {s.fetchError}</p>}
      {p.loadError && <p className="selectable line-clamp-3 px-1 text-xs text-danger-text" title={p.loadError}>{p.loadError}</p>}

      <div className="flex items-center gap-1.5">
        <button
          onClick={p.onLoad}
          disabled={p.loading}
          className={cn(
            'relative flex h-9 flex-1 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-60',
            behind > 0 ? 'bg-light text-light-fg hover:bg-white' : 'bg-surface text-text hover:bg-surface-hover',
          )}
        >
          {p.loading ? <Loader2 className="size-4 animate-spin" /> : <ArrowDownToLine className="size-4" />}
          Carregar
          {behind > 0 && <span className="rounded-full bg-accent px-1.5 text-xs font-semibold leading-[18px] text-white">{behind}</span>}
        </button>
        <MenuRoot>
          <MenuTrigger asChild>
            <button title={`${nome}${s?.branch ? ` · ${s.branch}` : ''}`} className="flex h-9 items-center gap-1 rounded-lg bg-surface px-2.5 text-text-muted hover:bg-surface-hover hover:text-text data-[state=open]:text-text">
              {p.checking ? <Loader2 className="size-4 animate-spin" /> : <GitBranch className="size-4" />}
            </button>
          </MenuTrigger>
          <MenuContent align="end" side="top" className="w-[260px]">
            <div className="px-2 pb-2 pt-1">
              <div className="truncate text-sm font-medium">{nome}</div>
              <div className="selectable truncate text-xs text-text-muted" title={p.repo.pasta}>{s?.branch ? `${s.branch} · ` : ''}{p.repo.url ?? p.repo.pasta}</div>
              <div className="mt-1 text-xs text-text-muted">
                {behind > 0 ? `${behind} commit(s) novos no remoto` : 'Em dia com o remoto'}
              </div>
            </div>
            <MenuSeparator />
            <MenuItem icon={<RefreshCw />} onSelect={p.onCheck}>Procurar atualização</MenuItem>
            <MenuItem icon={<FolderOpen />} onSelect={() => void window.orca.openPath(p.repo.pasta)}>Abrir pasta do repositório</MenuItem>
            <MenuItem icon={<KeyRound />} onSelect={p.onAccounts}>Contas</MenuItem>
            <MenuSeparator />
            <MenuItem icon={<GitBranch />} onSelect={p.onChangeRepo}>Trocar repositório</MenuItem>
          </MenuContent>
        </MenuRoot>
      </div>
    </div>
  );
}

function ConfigNotice({ error, config }: { error?: string; config: Config | null }) {
  if (error) return <Empty tone="danger">{error}</Empty>;
  if (!config?.problemas.length) return null;
  return (
    <div className="mx-1 mb-2 rounded-md bg-warning/10 p-2.5 text-xs text-warning">
      <div className="mb-1 font-medium">{config.problemas.length} problema(s) no repositório</div>
      <ul className="space-y-0.5 opacity-85">
        {config.problemas.slice(0, 6).map((x, i) => <li key={i} className="truncate" title={`${x.arquivo}: ${x.mensagem}`}>{x.arquivo}: {x.mensagem}</li>)}
      </ul>
    </div>
  );
}

function Empty({ children, tone }: { children: ReactNode; tone?: 'danger' }) {
  return <div className={cn('px-2 py-3 text-sm leading-[19px]', tone === 'danger' ? 'text-danger-text' : 'text-text-muted')}>{children}</div>;
}

export function OrcaMark({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <rect width="24" height="24" rx="7" fill="#f0f0f0" />
      <path d="M4.6 14.6c2.3-4.8 7.8-6.8 12.9-4.5.9.4 1.5 1.3 1.5 2.2 0 2.7-3.2 4.9-7.2 4.9-3.1 0-5.8-1-7.2-2.6Z" fill="#141414" />
      <ellipse cx="14.8" cy="12.3" rx="1.6" ry=".9" fill="#f0f0f0" />
      <path d="M10 9.5 11.3 5.4 13 9.3" fill="#141414" />
    </svg>
  );
}
