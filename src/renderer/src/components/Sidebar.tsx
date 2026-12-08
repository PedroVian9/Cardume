import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowDownToLine, CircleArrowUp, Bot, CircleHelp, FolderOpen, Folders, GitBranch, KeyRound, Loader2, MoreHorizontal, Plus, RefreshCw,
  Search, Settings2, Sparkles, Trash2, Upload, Workflow as WorkflowIcon, X,
} from 'lucide-react';
import type { Agent, AppUpdateInfo, Chat, Config, ConfigRepo, MessageHit, Project, RepoStatus } from '../../../shared/api';
import { cn } from '@/lib/utils';
import { Avatar, Tag } from './ui/avatar';
import { agentTitle, type FaceState } from './ui/face';
import { MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger } from './ui/menu';
import { ENGINE_LABEL } from './EngineDot';
import { UsageRings } from './UsageRings';
import { GroupMenu, SessionList, useGroupBy } from './Sessions';

export type Tab = 'projetos' | 'agentes' | 'skills' | 'workflows';

export interface Selection {
  tab: Tab;
  projectId?: string;
  chatId?: string;
  /** Tela de nova sessão (com a pasta já escolhida, se veio de uma). */
  novo?: boolean;
  /** Arquivo do agente selecionado, ou 'novo'. */
  agentFile?: string;
  agentName?: string;
  workflowFile?: string;
  /** SKILL.md da skill selecionada, ou 'novo'. */
  skillFile?: string;
}

export function chatSelection({ chatId, projetoId, alvo }: Pick<MessageHit, 'chatId' | 'projetoId' | 'alvo'>): Selection {
  return !projetoId && alvo.tipo === 'agente'
    ? { tab: 'agentes', agentName: alvo.nome, chatId }
    : { tab: 'projetos', projectId: projetoId, chatId };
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
  helpOpen: boolean;
  onHelp: () => void;
  onAccounts: () => void;
  onAddProject: () => void;
  onNewSession: (projetoId?: string) => void;
  onUpdateChat: (c: Chat, patch: { titulo?: string; fixado?: boolean }) => void;
  onDeleteChat: (c: Chat) => void;
  onRemoveProject: (p: Project) => void;
  onDeleteAgent: (a: Agent) => void;
  onChangeRepo: () => void;
}

const isMac = navigator.userAgent.includes('Mac');

const PANEL_TITLE: Record<Tab, string> = { projetos: 'Projetos', agentes: 'Agentes', skills: 'Skills', workflows: 'Workflows' };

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
        <div className={p.helpOpen ? 'hidden' : 'contents'}><ListPanel {...p} /></div>
        {children}
      </div>
    </>
  );
}

function Rail(p: Props) {
  const { sel, onSelect } = p;
  const switchTab = (tab: Tab) => {
    if (tab === sel.tab) {
      if (p.helpOpen) p.onHelp();
      return;
    }
    onSelect({ tab });
  };
  const items: { id: Tab; icon: ReactNode; count?: number }[] = [
    { id: 'projetos', icon: <Folders /> },
    { id: 'agentes', icon: <Bot />, count: p.config?.agents.length },
    { id: 'skills', icon: <Sparkles />, count: p.config?.skills.length },
    { id: 'workflows', icon: <WorkflowIcon />, count: p.config?.workflows.length },
  ];
  return (
    <nav className={cn('flex w-[52px] shrink-0 flex-col items-center gap-1.5 pb-2', isMac ? 'pt-[42px]' : 'pt-0')}>
      {!isMac && <div className="drag -mb-1.5 flex h-[42px] w-full shrink-0 items-center justify-center pb-1"><CardumeMark size={30} /></div>}
      {items.map((it) => (
        <RailButton key={it.id} title={PANEL_TITLE[it.id]} active={!p.helpOpen && sel.tab === it.id} onClick={() => switchTab(it.id)}>
          {it.icon}
        </RailButton>
      ))}
      <div className="mt-auto flex flex-col items-center gap-1.5">
        <UsageRings onOpen={p.onAccounts} />
        <div className="my-1 h-px w-5 bg-border-strong" />
        <RailButton title="Ajuda" active={p.helpOpen} onClick={p.onHelp}><CircleHelp /></RailButton>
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
  const [groupBy, setGroupBy] = useGroupBy();
  const q = query.trim().toLowerCase();
  const match = (...xs: (string | undefined)[]) => !q || xs.some((x) => x?.toLowerCase().includes(q));
  const sessionProps = {
    projects: p.projects, chats: p.chats, config: p.config, query, groupBy,
    activeChatId: sel.novo ? undefined : sel.chatId,
    running: p.running, unread: p.unread, failed: p.failed,
    onNewSession: p.onNewSession, onUpdate: p.onUpdateChat, onDelete: p.onDeleteChat, onRemoveProject: p.onRemoveProject,
  };

  const onPlus = () => {
    if (sel.tab === 'projetos') p.onNewSession(sel.projectId);
    else if (sel.tab === 'agentes') onSelect({ tab: 'agentes', agentFile: 'novo' });
    else if (sel.tab === 'skills') onSelect({ tab: 'skills', skillFile: 'novo' });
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
      <div className="flex h-[53px] shrink-0 items-center gap-1 px-2">
        <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-full bg-surface pl-3 pr-1.5 focus-within:ring-1 focus-within:ring-border-strong">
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
        {sel.tab === 'projetos' && <GroupMenu value={groupBy} onChange={setGroupBy} />}
        <button
          onClick={onPlus}
          title={sel.tab === 'projetos' ? 'Nova sessão (Ctrl+N)' : sel.tab === 'agentes' ? 'Novo agente' : sel.tab === 'skills' ? 'Nova skill' : 'Novo workflow'}
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-light text-light-fg transition-colors hover:bg-white"
        >
          <Plus className="size-[18px]" strokeWidth={2.2} />
        </button>
      </div>

      {/* Lista */}
      <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-3 pt-2">
        {sel.tab === 'projetos' && (
          <SessionList {...sessionProps} onOpen={(c) => onSelect(chatSelection({ ...c, chatId: c.id }))} />
        )}

        {sel.tab === 'agentes' && (
          <>
            <ConfigNotice error={p.configError} config={p.config} />
            {p.config && !p.config.agents.length && <Empty>Nenhum agente no repositório ainda.</Empty>}
            {p.config?.agents.filter((a) => match(a.nome, a.titulo, a.instrucoes)).map((a) => (
              <ListRow
                key={a.arquivo}
                active={sel.agentName === a.nome || sel.agentFile === a.arquivo}
                onClick={() => onSelect({ tab: 'agentes', agentName: a.nome })}
                avatar={<Avatar name={a.nome} size={46} />}
                title={a.titulo ?? a.nome}
                tag={ENGINE_LABEL[a.motor]}
                menu={<>
                  <MenuItem icon={<Settings2 />} onSelect={() => onSelect({ tab: 'agentes', agentName: a.nome, agentFile: a.arquivo })}>Configurar</MenuItem>
                  <MenuSeparator />
                  <MenuItem icon={<Trash2 />} danger onSelect={() => p.onDeleteAgent(a)}>Apagar agente</MenuItem>
                </>}
                preview={a.instrucoes.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '') || 'Sem instruções'}
              />
            ))}
          </>
        )}

        {sel.tab === 'skills' && (
          <>
            <ConfigNotice error={p.configError} config={p.config} />
            {p.config && !p.config.skills.length && <Empty>Nenhuma skill no repositório ainda.</Empty>}
            {p.config?.skills.filter((k) => match(k.nome, k.descricao, k.grupo)).map((k) => (
              <ListRow
                key={k.arquivo}
                active={sel.skillFile === k.arquivo}
                onClick={() => onSelect({ tab: 'skills', skillFile: k.arquivo })}
                avatar={<SkillAvatar />}
                title={k.nome}
                tag={k.grupo ?? k.plugin}
                preview={k.descricao || k.conteudo.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '') || 'Sem conteúdo'}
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
                preview={w.descricao || w.passos.map((x) => agentTitle(x.agente)).join(' → ') || 'Sem passos'}
              />
            ))}
          </>
        )}
        {q && sel.tab !== 'projetos' && <p className="px-2 pt-3 text-xs text-text-dim">Filtrando por “{query}”</p>}
      </div>

      <RepoFooter {...p} />
    </aside>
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

function SkillAvatar() {
  return (
    <span className="flex size-[46px] shrink-0 items-center justify-center rounded-full bg-surface text-text-muted [&_svg]:size-5">
      <Sparkles />
    </span>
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
      <AppUpdateNotice running={p.running.size} />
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
            <MenuItem icon={<FolderOpen />} onSelect={() => void window.cardume.openPath(p.repo.pasta)}>Abrir pasta do repositório</MenuItem>
            <MenuItem icon={<KeyRound />} onSelect={p.onAccounts}>Contas</MenuItem>
            <MenuSeparator />
            <MenuItem icon={<GitBranch />} onSelect={p.onChangeRepo}>Trocar repositório</MenuItem>
          </MenuContent>
        </MenuRoot>
      </div>
    </div>
  );
}

/** Versão nova do Cardume já baixada: reinicia para instalar (também instala ao fechar). */
function AppUpdateNotice({ running }: { running: number }) {
  const [info, setInfo] = useState<AppUpdateInfo>({ estado: 'nada' });
  useEffect(() => {
    void window.cardume.appUpdate().then(setInfo).catch(() => {});
    return window.cardume.onAppUpdate(setInfo);
  }, []);
  if (info.estado !== 'pronta') return null;
  const reiniciar = () => {
    if (running > 0 && !confirm(`${running} conversa(s) em andamento vão parar. Reiniciar para atualizar mesmo assim?`)) return;
    void window.cardume.installUpdate();
  };
  return (
    <button onClick={reiniciar} title="A versão nova também é instalada quando você fecha o Cardume."
      className="flex h-8 items-center gap-2 rounded-md bg-accent/15 px-2.5 text-left text-xs font-medium text-accent-text hover:bg-accent/25">
      <CircleArrowUp className="size-3.5 shrink-0" />
      <span className="truncate">Cardume {info.versao} pronto</span>
      <span className="ml-auto">Reiniciar</span>
    </button>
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

/** Roxo da marca. */
export const CARDUME_ROXO = '#8855fd';

/** Marca do Cardume: três peixes (vetorizados da logo). `size` é a largura; a cor padrão é o roxo da marca. */
export function CardumeMark({ size = 20, className, color = CARDUME_ROXO }: { size?: number; className?: string; color?: string }) {
  return (
    <svg viewBox="0 -2 100 48.7" width={size} height={size * 0.487} className={className} fill={color} aria-hidden>
      <path d="M40.8 3.4C52 -1.6 67.8 -1.4 80.2 6.1C86 8.9 95.1 15.6 99.4 21.2C90.1 17.6 77.2 18.4 70.4 18.3C64.5 18.2 62.8 13.8 58.3 9.9C52.1 4.8 46.3 4 40.8 3.4Z" />
      <path d="M0 27.3C9.4 18.2 22 13.1 34 13.3C44.8 14.6 52.4 19.5 57.9 23.1C47.2 25.1 45.8 28.2 39.9 30.3C31.8 32.2 29.4 29.6 26.8 27.5C17.4 22.6 9 23.7 0 27.3Z" />
      <path d="M39.6 39.3C47.7 45.5 59.9 46.2 70.5 42.4C76.2 39.5 86 31.7 100 30.4C93.5 27.3 85.1 24.4 73.9 25.5C66.2 26.6 60.5 29.3 55.9 32.9C52.7 36.6 46.7 38.9 39.6 39.3Z" />
    </svg>
  );
}
