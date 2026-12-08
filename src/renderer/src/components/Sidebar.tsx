import { useState, type ReactNode } from 'react';
import {
  ArrowDownToLine, Bot, Folder, FolderOpen, Folders, GitBranch, KeyRound, Loader2, MoreHorizontal, Plus, RefreshCw,
  Search, SquarePen, Trash2, Upload, Workflow as WorkflowIcon, X,
} from 'lucide-react';
import type { Chat, Config, ConfigRepo, Project, RepoStatus } from '../../../shared/api';
import { cn, timeLabel } from '@/lib/utils';
import { Avatar, Tag } from './ui/avatar';
import type { FaceState } from './ui/face';
import { MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger } from './ui/menu';
import { ENGINE_LABEL } from './EngineDot';
import { UsageRings } from './UsageRings';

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
  unread: Set<string>;
  failed: Set<string>;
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

/**
 * Moldura do app, no desenho do OpenBot: trilho de ícones sobre o fundo escuro e, ao lado, um
 * cartão arredondado que junta a lista da seção e o conteúdo (que entra como children).
 */
export function Sidebar({ children, ...p }: Props & { children: ReactNode }) {
  return (
    <>
      <Rail {...p} />
      <div className="relative flex min-w-0 flex-1">
        <div aria-hidden className="pointer-events-none absolute bottom-1 left-0 right-1 top-[37px] rounded-[14px] border border-border bg-canvas" />
        <ListPanel {...p} />
        {children}
      </div>
    </>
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
    <nav className={cn('flex w-[52px] shrink-0 flex-col items-center gap-1.5 pb-2', isMac ? 'pt-[42px]' : 'pt-0')}>
      {!isMac && <div className="drag -mb-1.5 flex h-[42px] w-full shrink-0 items-center justify-center pb-1"><OrcaMark size={22} className="text-text" /></div>}
      {items.map((it) => (
        <RailButton key={it.id} title={PANEL_TITLE[it.id]} active={sel.tab === it.id} onClick={() => switchTab(it.id)}>
          {it.icon}
        </RailButton>
      ))}
      <div className="mt-auto flex flex-col items-center gap-1.5">
        <UsageRings onOpen={p.onAccounts} />
        <div className="my-1 h-px w-5 bg-border-strong" />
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
        'relative flex size-9 items-center justify-center rounded-xl transition-colors [&_svg]:size-[18px]',
        active ? 'bg-surface-hover text-text' : 'text-text-muted hover:bg-white/[0.04] hover:text-text',
      )}
    >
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
    <aside className="relative z-[1] flex w-[280px] shrink-0 flex-col pb-[5px]">
      {/* Divisória entre a lista e o conteúdo, só dentro do cartão */}
      <span aria-hidden className="absolute bottom-[5px] right-0 top-[38px] w-px bg-border" />
      {/* Faixa de cima, fora do cartão: título da seção (também arrasta a janela) */}
      <div className={cn('drag flex h-[var(--titlebar)] shrink-0 items-center gap-2 pr-3 pt-0.5', isMac ? 'pl-[34px]' : 'pl-3')}>
        <span className="text-[13px] font-semibold leading-[18px] text-text-secondary">{PANEL_TITLE[sel.tab]}</span>
      </div>

      {/* Busca + novo */}
      <div className="flex h-[53px] shrink-0 items-center gap-1.5 px-2">
        <div className="flex h-8 flex-1 items-center gap-2 rounded-full bg-surface pl-3 pr-1.5 focus-within:ring-1 focus-within:ring-border-strong">
          <Search className="size-4 shrink-0 text-text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
            placeholder="Buscar"
            className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-text outline-none placeholder:text-text-muted"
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
      <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-3 pt-2">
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
                <section key={proj.id} className="mb-1">
                  <div className="group flex h-8 items-center gap-0.5 rounded-md pr-[7px]">
                    <button onClick={toggle} title={proj.pasta} className="flex h-full min-w-0 flex-1 items-center gap-2 pl-[7px] text-left">
                      <span className="truncate text-xs font-semibold text-text">{proj.nome}</span>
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
                    <button onClick={toggle} title={closed ? 'Abrir pasta' : 'Fechar pasta'} className="ml-0.5 flex size-4 items-center justify-center text-text-muted hover:text-text">
                      {closed ? <Folder className="size-4" /> : <FolderOpen className="size-4" />}
                    </button>
                  </div>
                  {!closed && list.map((c) => (
                    <ListRow
                      key={c.id}
                      active={sel.chatId === c.id}
                      // Agente e workflow mostram o estado no rosto; o modo direto, no selo.
                      busy={c.alvo.tipo === 'direto' && p.running.has(c.id)}
                      onClick={() => onSelect({ tab: 'projetos', projectId: proj.id, chatId: c.id })}
                      avatar={<TargetAvatar alvo={c.alvo} config={p.config}
                        state={p.running.has(c.id) ? 'working' : p.failed.has(c.id) ? 'failed' : p.unread.has(c.id) ? 'notify' : 'idle'} />}
                      title={c.titulo}
                      tag={c.alvo.tipo === 'direto' ? ENGINE_LABEL[c.alvo.motor] : c.alvo.nome}
                      time={timeLabel(c.atualizadoEm)}
                      preview={c.previa?.replace(/\s+/g, ' ').trim() || 'Sem mensagens'}
                      menu={<MenuItem icon={<Trash2 />} danger onSelect={() => p.onDeleteChat(c)}>Apagar conversa</MenuItem>}
                    />
                  ))}
                  {!closed && !list.length && !q && (
                    <button onClick={() => p.onNewChat(proj.id)} className="flex h-9 w-full items-center gap-2 rounded-md px-2 text-[13px] font-medium text-text-dim hover:bg-white/[0.03] hover:text-text">
                      <SquarePen className="size-4" /> Nova conversa
                    </button>
                  )}
                </section>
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

/** Rosto de quem responde na conversa: o agente, os agentes do workflow ou o motor. */
function TargetAvatar({ alvo, config, state }: { alvo: Chat['alvo']; config: Config | null; state: FaceState }) {
  if (alvo.tipo === 'agente') return <Avatar name={alvo.nome} size={46} state={state} />;
  if (alvo.tipo === 'direto') return <Avatar name={alvo.motor} size={46} kind="engine" />;
  const wf = config?.workflows.find((w) => w.nome === alvo.nome);
  return <StepsAvatar names={wf?.passos.map((x) => x.agente) ?? [alvo.nome]} state={state} />;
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
      className={cn('group relative flex h-[62px] items-center gap-2 rounded-md p-2 transition-colors', active ? 'bg-surface' : 'hover:bg-white/[0.03]')}
    >
      <span className="relative shrink-0">
        {avatar}
        {busy && (
          <span className="absolute -bottom-0.5 -right-0.5 flex size-[18px] items-center justify-center rounded-full bg-canvas">
            <Loader2 className="size-3.5 animate-spin text-accent-text" />
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex h-5 min-w-0 items-center gap-2">
          <span className="flex min-w-0 items-center gap-[5px]">
            <strong className="truncate text-md font-medium leading-5">{title}</strong>
            {tag && <Tag className="max-w-[96px] truncate">{tag}</Tag>}
          </span>
          {time && <span className={cn('ml-auto shrink-0 text-xs font-medium text-text-faint', menu && 'group-hover:invisible')}>{time}</span>}
        </span>
        <span className="truncate text-sm font-medium text-text-muted">{preview}</span>
      </span>
      {menu && (
        <MenuRoot>
          <MenuTrigger asChild>
            <button onClick={(e) => e.stopPropagation()} title="Opções"
              className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-md text-text-muted opacity-0 hover:bg-surface-hover hover:text-text group-hover:opacity-100 data-[state=open]:opacity-100">
              <MoreHorizontal className="size-4" />
            </button>
          </MenuTrigger>
          <MenuContent align="end">{menu}</MenuContent>
        </MenuRoot>
      )}
    </div>
  );
}

function StepsAvatar({ names, state = 'idle' }: { names: string[]; state?: FaceState }) {
  const n = names.slice(0, 4);
  if (n.length < 2) return <Avatar name={names[0] ?? 'workflow'} size={46} state={state} />;
  // Como o grupo do OpenBot: até quatro rostos de 25 px, encavalados num quadrado de 46.
  const pos = [[2, 2], [19, 2], [2, 19], [19, 19]];
  return (
    <span className="relative block size-[46px] shrink-0">
      {n.map((x, i) => (
        <span key={i} className="absolute" style={{ left: pos[i]![0], top: pos[i]![1], zIndex: n.length - i }}>
          {/* O estado vai no primeiro rosto. */}
          <Avatar name={x} size={25} state={i === 0 ? state : 'idle'} />
        </span>
      ))}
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

/** Marca do Orca: a barbatana (vetorizada da logo). Herda a cor do texto. */
export function OrcaMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 3 24 18" width={size} height={size * 0.75} className={className} fill="currentColor" aria-hidden>
      <path d="M8.43 6.08C8.66 6.06 9.01 6.01 9.52 6.05C10.04 6.09 10.95 6.20 11.52 6.32C12.09 6.43 12.50 6.58 12.93 6.73C13.36 6.88 13.61 6.95 14.09 7.22C14.57 7.50 15.23 7.89 15.83 8.36C16.43 8.84 17.05 9.69 17.69 10.09C18.34 10.49 19.09 10.50 19.69 10.75C20.29 11.01 20.85 11.32 21.30 11.62C21.75 11.92 22.04 12.18 22.39 12.55C22.73 12.92 23.14 13.47 23.39 13.83C23.63 14.20 23.78 14.55 23.85 14.73C23.91 14.92 24.34 15.11 23.77 14.94C23.19 14.76 21.38 14.00 20.40 13.68C19.42 13.36 18.79 13.19 17.89 13.01C16.99 12.83 15.87 12.68 14.99 12.61C14.11 12.54 13.50 12.53 12.61 12.60C11.72 12.67 10.68 12.78 9.65 13.01C8.62 13.25 7.45 13.62 6.43 14.03C5.42 14.43 4.59 14.82 3.54 15.44C2.49 16.05 0.47 17.69 0.15 17.73C-0.18 17.77 0.96 16.40 1.59 15.70C2.22 15.00 3.11 14.17 3.92 13.52C4.74 12.88 5.60 12.33 6.50 11.84C7.40 11.36 8.79 10.87 9.33 10.60C9.87 10.34 9.63 10.44 9.76 10.23C9.90 10.02 10.10 9.62 10.15 9.33C10.20 9.04 10.19 8.82 10.07 8.49C9.95 8.17 9.75 7.77 9.44 7.40C9.12 7.03 8.37 6.47 8.16 6.26C7.95 6.05 8.12 6.16 8.16 6.13C8.20 6.10 8.20 6.09 8.43 6.08Z" />
    </svg>
  );
}
