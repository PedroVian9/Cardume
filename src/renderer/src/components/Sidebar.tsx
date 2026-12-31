import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { ArrowDownToLine, Bot, Building2, CalendarClock, CircleArrowUp, CircleHelp, ExternalLink, FolderOpen, FolderPlus, Folders, GitBranch, Globe, KeyRound, Loader2, MessageSquarePlus, MoreHorizontal, Plus, RefreshCw, Search, Settings2, Sparkles, Star, Store, Trash2, Upload, Users, Workflow as WorkflowIcon, X } from 'lucide-react';
import type { Agent, AgentFolderInfo, AppUpdateInfo, BrowserTab, Chat, Config, MessageHit, Project, Schedule, ScheduleRun } from '../../../shared/api';
import { describeRule } from '../../../shared/schedule-rule';
import { cn } from '@/lib/utils';
import { Avatar, Tag } from './ui/avatar';
import { agentTitle, type FaceState } from './ui/face';
import { MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger } from './ui/menu';
import { ENGINE_LABEL } from './EngineDot';
import { UsageRings } from './UsageRings';
import { GroupMenu, SessionList, useGroupBy } from './Sessions';
import { FolderGroups, type FolderActions } from './FolderGroups';
import { samePath } from '@/lib/folders';
import { RunIcon, when } from './ScheduleForm';
import { useBrowser } from '@/lib/browser';
import { hostOf, isBlank } from '../../../shared/browser';
import { tabTitle } from '@/lib/browser';
import { HubList } from './hub/HubList';
import { OfficeList } from './office/OfficeList';
import { useOffice } from '@/lib/office';
import type { OfficeScreen } from './office/bits';
import { maestro, useMaestro } from '@/lib/maestro';
import { MaestroMark } from './ui/maestro-mark';

const MaestroPanel = lazy(() => import('./office/Maestro').then((m) => ({ default: m.MaestroPanel })));

export type Tab = 'projetos' | 'agentes' | 'skills' | 'workflows' | 'agenda' | 'escritorio' | 'navegador';

export interface Selection {
  tab: Tab;
  projectId?: string;
  chatId?: string;
  /** Tela de nova sessão (com a pasta já escolhida, se veio de uma). */
  novo?: boolean;
  /** Arquivo do agente selecionado, ou 'novo'. */
  agentFile?: string;
  agentName?: string;
  /** Pasta do agente selecionado (o mesmo nome pode existir em duas pastas). */
  agentPasta?: string;
  /** Pasta sugerida para um agente, skill ou workflow novo (o + de um grupo). */
  pasta?: string;
  workflowFile?: string;
  /** SKILL.md da skill selecionada, ou 'novo'. */
  skillFile?: string;
  /** Agendamento selecionado, ou 'novo'. */
  scheduleId?: string;
  /** Subaba Hub das abas Agentes e Skills: 'inicio', 'meus', 'p:<produto>' ou 'a:<id>'. Sem valor: as pastas. */
  hubKey?: string;
  /** Aba Escritório virtual: a tela (sem valor, a planta), o agente com a ficha aberta e a conversa em grupo. */
  officeTela?: OfficeScreen;
  officeAgente?: string;
  officeSala?: string;
  /** Sala da planta que o quadro, as equipes e a daily mostram. */
  officeEspaco?: string;
}

export function chatSelection({ chatId, projetoId, alvo }: Pick<MessageHit, 'chatId' | 'projetoId' | 'alvo'>): Selection {
  // O App abre a conversa no painel do Maestro.
  if (alvo.tipo === 'maestro') return { tab: 'escritorio', chatId };
  return !projetoId && alvo.tipo === 'agente'
    ? { tab: 'agentes', agentName: alvo.nome, agentPasta: alvo.pasta, chatId }
    : { tab: 'projetos', projectId: projetoId, chatId };
}

interface Props {
  /** Lista recolhida: fica só o trilho de ícones. */
  recolhida?: boolean;
  sel: Selection;
  onSelect: (s: Selection) => void;
  folders: AgentFolderInfo[];
  folderActions: FolderActions;
  /** Adicionar uma pasta à lista (escolher no disco ou clonar). */
  onAddFolder: () => void;
  /** Criar numa pasta o time pronto de análise de chamados (skills, agentes e workflows). */
  onSupportTeam?: () => void;
  config: Config | null;
  configError?: string;
  projects: Project[];
  chats: Record<string, Chat[]>;
  schedules: Schedule[];
  lastRuns: Record<string, ScheduleRun>;
  running: Set<string>;
  unread: Set<string>;
  failed: Set<string>;
  /** Rodapé da conversa: Carregar e Enviar da pasta do projeto aberto. */
  checking: boolean;
  loadError?: string;
  helpOpen: boolean;
  onHelp: () => void;
  onAccounts: () => void;
  onAddProject: () => void;
  onNewSession: (projetoId?: string) => void;
  onUpdateChat: (c: Chat, patch: { titulo?: string; fixado?: boolean }) => void;
  onDeleteChat: (c: Chat) => void;
  onRemoveProject: (p: Project) => void;
  onDeleteAgent: (a: Agent) => void;
  /** Abrir a conversa de um agente que está usando o navegador. */
  onOpenChat: (chatId: string) => void;
  /** Hub do time: publicar (agente ou skill, já escolhido se vier), servidor e nova pasta de produto. */
  onHubPublish: (tipo: 'agente' | 'skill', arquivo?: string) => void;
  onHubNewProduct: () => void;
  onHubServer: () => void;
}

const isMac = navigator.userAgent.includes('Mac');

const PANEL_TITLE: Record<Tab, string> = { projetos: 'Projetos', agentes: 'Agentes', skills: 'Skills', workflows: 'Workflows', agenda: 'Agenda', escritorio: 'Escritório virtual', navegador: 'Navegador' };

/**
 * Moldura do app: trilho de ícones sobre o fundo escuro e, ao lado, um
 * cartão arredondado que junta a lista da seção e o conteúdo (que entra como children).
 */
export function Sidebar({ children, ...p }: Props & { children: ReactNode }) {
  return (
    <>
      <Rail {...p} />
      <div className="relative flex min-w-0 flex-1">
        <div aria-hidden className="pointer-events-none absolute bottom-1 left-0 right-1 top-[37px] rounded-[14px] border border-border bg-canvas" />
        <div className={p.helpOpen || p.recolhida ? 'hidden' : 'contents'}><ListPanel {...p} /></div>
        {children}
      </div>
    </>
  );
}

function Rail(p: Props) {
  const { sel, onSelect } = p;
  const navegador = useBrowser();
  const { agentes } = useOffice();
  const switchTab = (tab: Tab) => {
    if (tab === sel.tab) {
      if (p.helpOpen) p.onHelp();
      return;
    }
    onSelect({ tab });
  };
  // O foco do app vem primeiro (agentes, workflows, agenda); as conversas por projeto vêm depois.
  const items: { id: Tab; icon: ReactNode; count?: number; dot?: boolean }[] = [
    { id: 'projetos', icon: <Folders /> },
    { id: 'agentes', icon: <Bot />, count: p.config?.agents.length },
    { id: 'skills', icon: <Sparkles />, count: p.config?.skills.length },
    { id: 'workflows', icon: <WorkflowIcon />, count: p.config?.workflows.length },
    { id: 'agenda', icon: <CalendarClock />, count: p.schedules.length },
    { id: 'escritorio', icon: <Building2 />, dot: agentes.some((a) => a.live.espera) },
    { id: 'navegador', icon: <Globe />, count: navegador?.abas.length, dot: !!navegador?.agentes.length },
  ];
  return (
    <nav className={cn('flex w-[52px] shrink-0 flex-col items-center gap-1.5 pb-2', isMac ? 'pt-[42px]' : 'pt-0')}>
      {!isMac && <div className="drag -mb-1.5 flex h-[42px] w-full shrink-0 items-center justify-center pb-1"><CardumeMark size={30} /></div>}
      {items.map((it) => (
        <RailButton key={it.id} title={it.dot ? `${PANEL_TITLE[it.id]} · ${it.id === 'escritorio' ? 'um agente espera por você' : 'um agente está usando'}` : PANEL_TITLE[it.id]} active={!p.helpOpen && sel.tab === it.id} onClick={() => switchTab(it.id)}>
          {it.icon}
          {it.dot && <span aria-hidden className="pulse absolute right-1.5 top-1.5 size-2 rounded-full bg-accent-text ring-2 ring-frame" />}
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
  // Voltar à subaba Hub reabre onde a pessoa estava (um lugar para Agentes, outro para Skills).
  const [ultimoHub, setUltimoHub] = useState<Partial<Record<'agentes' | 'skills', string>>>({});
  useEffect(() => {
    if ((sel.tab === 'agentes' || sel.tab === 'skills') && sel.hubKey) setUltimoHub((m) => ({ ...m, [sel.tab]: sel.hubKey }));
  }, [sel.tab, sel.hubKey]);
  // Envio e "Carregar" só na conversa, quando a pasta do projeto tem agentes (.cardume/) e é um repositório Git.
  const projeto = sel.tab === 'projetos' ? p.projects.find((x) => x.id === sel.projectId) : undefined;
  const pastaDoProjeto = projeto ? p.folders.find((f) => samePath(f.pasta, projeto.pasta)) : undefined;
  const projetoAberto = pastaDoProjeto && p.folderActions.statuses[pastaDoProjeto.pasta] ? pastaDoProjeto : undefined;
  const grupo = { folders: p.folders, query: q, ...p.folderActions };
  const match = (...xs: (string | undefined)[]) => !q || xs.some((x) => x?.toLowerCase().includes(q));
  const sessionProps = {
    projects: p.projects, chats: p.chats, config: p.config, query, groupBy,
    activeChatId: sel.novo ? undefined : sel.chatId,
    running: p.running, unread: p.unread, failed: p.failed,
    onNewSession: p.onNewSession, onUpdate: p.onUpdateChat, onDelete: p.onDeleteChat, onRemoveProject: p.onRemoveProject,
  };

  const noHub = (sel.tab === 'agentes' || sel.tab === 'skills') && !!sel.hubKey;
  const hubTipo = sel.tab === 'skills' ? 'skill' : 'agente';
  const onPlus = () => {
    if (sel.tab === 'projetos') p.onNewSession(sel.projectId);
    else if (noHub) p.onHubPublish(hubTipo);
    else if (sel.tab === 'agentes') onSelect({ tab: 'agentes', agentFile: 'novo' });
    else if (sel.tab === 'skills') onSelect({ tab: 'skills', skillFile: 'novo' });
    else if (sel.tab === 'agenda') onSelect({ tab: 'agenda', scheduleId: 'novo' });
    else if (sel.tab === 'navegador') void window.cardume.browserNewTab();
    else if (sel.tab === 'escritorio') onSelect({ tab: 'agentes', agentFile: 'novo' });
    else onSelect({ tab: 'workflows', workflowFile: 'novo' });
  };

  const regendo = useMaestro((s) => s.lado) === 'maestro' && sel.tab === 'escritorio';
  return (
    <aside className={cn('relative z-[1] flex shrink-0 flex-col pb-[5px]', regendo ? 'w-[clamp(300px,27vw,380px)]' : 'w-[280px]')}>
      {/* Divisória entre a lista e o conteúdo, só dentro do cartão */}
      <span aria-hidden className="absolute bottom-[5px] right-0 top-[38px] w-px bg-border" />
      {/* Faixa de cima, fora do cartão: título da seção (também arrasta a janela) */}
      <div className={cn('drag flex h-[var(--titlebar)] shrink-0 items-center gap-2 pr-3 pt-0.5', isMac ? 'pl-[34px]' : 'pl-3')}>
        <span className="text-[13px] font-semibold leading-[18px] text-text-secondary">{PANEL_TITLE[sel.tab]}</span>
      </div>

      {regendo ? <Suspense fallback={<div className="flex-1" />}><MaestroPanel onAgentes={() => maestro.lado('agentes')} /></Suspense> : <>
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
        {sel.tab === 'escritorio' && <button title="Conversar com o Maestro" onClick={() => maestro.lado('maestro')} className="flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-surface-hover"><MaestroMark size={20} /></button>}
        {sel.tab === 'projetos' && <GroupMenu value={groupBy} onChange={setGroupBy} />}
        {sel.tab === 'projetos' ? (
          <MenuRoot>
            <MenuTrigger asChild>
              <button title="Nova sessão ou projeto" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-light text-light-fg transition-colors hover:bg-white data-[state=open]:bg-white">
                <Plus className="size-[18px]" strokeWidth={2.2} />
              </button>
            </MenuTrigger>
            {/* O foco vai para o campo do pedido, não de volta para o botão. */}
            <MenuContent align="end" className="w-[240px]" onCloseAutoFocus={(e) => e.preventDefault()}>
              <MenuItem icon={<MessageSquarePlus />} hint="Ctrl+N" onSelect={onPlus}>Nova sessão</MenuItem>
              <MenuItem icon={<FolderPlus />} onSelect={p.onAddProject}>Adicionar projeto...</MenuItem>
            </MenuContent>
          </MenuRoot>
        ) : (
          <button
            onClick={onPlus}
            title={noHub ? 'Publicar no hub' : sel.tab === 'agentes' || sel.tab === 'escritorio' ? 'Novo agente' : sel.tab === 'skills' ? 'Nova skill' : sel.tab === 'agenda' ? 'Novo agendamento' : sel.tab === 'navegador' ? 'Nova aba (Ctrl+T)' : 'Novo workflow'}
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-light text-light-fg transition-colors hover:bg-white"
          >
            {noHub ? <Upload className="size-[16px]" strokeWidth={2.2} /> : <Plus className="size-[18px]" strokeWidth={2.2} />}
          </button>
        )}
      </div>
      {(sel.tab === 'agentes' || sel.tab === 'skills') && (
        <HubSubtabs hub={noHub} onSelect={(hub) => {
          const tab = sel.tab as 'agentes' | 'skills';
          onSelect(hub ? { tab, hubKey: ultimoHub[tab] || 'inicio' } : { tab });
        }} />
      )}

      {/* Lista */}
      <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-3 pt-2">
        {sel.tab === 'projetos' && (
          <SessionList {...sessionProps} onOpen={(c) => onSelect(chatSelection({ ...c, chatId: c.id }))} />
        )}

        {noHub && <HubList tipo={hubTipo} sel={sel} onSelect={onSelect} match={match} onNewProduct={p.onHubNewProduct} onServer={p.onHubServer} />}

        {((sel.tab === 'agentes' || sel.tab === 'skills') && !noHub || sel.tab === 'workflows') && !p.folders.length && (
          <NoFolders onAdd={p.onAddFolder} onNew={() => onPlus()} what={sel.tab} />
        )}

        {sel.tab === 'agentes' && !noHub && (
          <>
            <ConfigNotice error={p.configError} config={p.config} />
            <FolderGroups {...grupo} empty="Nenhum agente" items={p.config?.agents.filter((a) => match(a.nome, a.titulo, a.instrucoes)) ?? []} row={(a) => (
              <ListRow
                key={a.arquivo}
                active={sel.agentFile === a.arquivo || (!sel.agentFile && sel.agentName === a.nome && (!sel.agentPasta || samePath(sel.agentPasta, a.origem)))}
                onClick={() => onSelect({ tab: 'agentes', agentName: a.nome, agentPasta: a.origem })}
                avatar={<Avatar name={a.nome} size={46} />}
                title={a.titulo ?? a.nome}
                tag={ENGINE_LABEL[a.motor]}
                menu={<>
                  <MenuItem icon={<Settings2 />} onSelect={() => onSelect({ tab: 'agentes', agentName: a.nome, agentPasta: a.origem, agentFile: a.arquivo })}>Configurar</MenuItem>
                  <MenuItem icon={<Upload />} onSelect={() => p.onHubPublish('agente', a.arquivo)}>Publicar no hub</MenuItem>
                  <MenuSeparator />
                  <MenuItem icon={<Trash2 />} danger onSelect={() => p.onDeleteAgent(a)}>Apagar agente</MenuItem>
                </>}
                preview={a.instrucoes.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '') || 'Sem instruções'}
              />
            )} />
          </>
        )}

        {sel.tab === 'skills' && !noHub && (
          <>
            <ConfigNotice error={p.configError} config={p.config} />
            <FolderGroups {...grupo} empty="Nenhuma skill" items={p.config?.skills.filter((k) => match(k.nome, k.descricao, k.grupo)) ?? []} row={(k) => (
              <ListRow
                key={k.arquivo}
                active={sel.skillFile === k.arquivo}
                onClick={() => onSelect({ tab: 'skills', skillFile: k.arquivo })}
                avatar={<SkillAvatar />}
                title={k.nome}
                tag={k.grupo ?? k.plugin}
                menu={<MenuItem icon={<Upload />} onSelect={() => p.onHubPublish('skill', k.arquivo)}>Publicar no hub</MenuItem>}
                preview={k.descricao || k.conteudo.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '') || 'Sem conteúdo'}
              />
            )} />
          </>
        )}

        {sel.tab === 'workflows' && (
          <>
            <ConfigNotice error={p.configError} config={p.config} />
            <FolderGroups {...grupo} empty="Nenhum workflow" items={p.config?.workflows.filter((w) => match(w.nome, ...w.passos.map((x) => x.agente))) ?? []} row={(w) => (
              <ListRow
                key={w.arquivo}
                active={sel.workflowFile === w.arquivo}
                onClick={() => onSelect({ tab: 'workflows', workflowFile: w.arquivo })}
                avatar={<StepsAvatar names={w.passos.map((x) => x.agente)} />}
                title={w.nome}
                tag={`${w.passos.length} ${w.passos.length === 1 ? 'passo' : 'passos'}`}
                preview={w.descricao || w.passos.map((x) => agentTitle(x.agente)).join(' → ') || 'Sem passos'}
              />
            )} />
          </>
        )}
        {((sel.tab === 'agentes' || sel.tab === 'skills') && !noHub || sel.tab === 'workflows') && p.folders.length > 0 && !q && (
          <>
            <button onClick={p.onAddFolder} className="mt-1 flex h-7 w-full items-center gap-1.5 rounded-md pl-2 text-xs text-text-dim hover:text-text">
              <FolderPlus className="size-3.5" /> Adicionar pasta
            </button>
            {p.onSupportTeam && sel.tab !== 'skills' && (
              <button onClick={p.onSupportTeam} title="Skills, agentes e workflows prontos para analisar chamados (Zendesk, código e SQL)"
                className="flex h-7 w-full items-center gap-1.5 rounded-md pl-2 text-xs text-text-dim hover:text-text">
                <Users className="size-3.5" /> Montar o time de suporte
              </button>
            )}
          </>
        )}
        {sel.tab === 'agenda' && (
          <>
            {!p.schedules.length && <Empty>Nenhum agendamento. Use o + para fazer um agente rodar sozinho em horários escolhidos.</Empty>}
            {p.schedules.filter((s) => match(s.nome, s.mensagem, 'nome' in s.alvo ? s.alvo.nome : undefined)).map((s) => {
              const ultima = p.lastRuns[s.id];
              return (
                <ListRow
                  key={s.id}
                  active={sel.scheduleId === s.id}
                  onClick={() => onSelect({ tab: 'agenda', scheduleId: s.id })}
                  avatar={<ScheduleAvatar s={s} last={ultima} />}
                  busy={ultima?.status === 'rodando'}
                  title={s.nome}
                  tag={s.ativo ? undefined : 'desligado'}
                  time={s.ativo ? when(s.proximaEm) : undefined}
                  preview={describeRule(s.regra)}
                />
              );
            })}
          </>
        )}
        {sel.tab === 'escritorio' && <OfficeList match={match} ativo={sel.officeAgente} onSelect={(k) => onSelect({ tab: 'escritorio', officeAgente: k })} />}
        {sel.tab === 'navegador' && <BrowserList onOpenChat={p.onOpenChat} match={match} />}
        {q && sel.tab !== 'projetos' && <p className="px-2 pt-3 text-xs text-text-dim">Filtrando por “{query}”</p>}
      </div>
      </>}

      {projetoAberto ? <RepoFooter {...p} pasta={projetoAberto.pasta} nome={projetoAberto.nome} /> : <AppUpdateNotice running={p.running.size} framed />}
    </aside>
  );
}

/** Subabas das abas Agentes e Skills: as pastas desta máquina ou o hub do time. */
function HubSubtabs({ hub, onSelect }: { hub: boolean; onSelect: (hub: boolean) => void }) {
  const opcoes: [boolean, string, ReactNode][] = [[false, 'Minhas pastas', <Folders key="p" />], [true, 'Hub do time', <Store key="h" />]];
  return (
    <div className="mx-2 mb-1 flex h-8 shrink-0 items-center rounded-full bg-surface p-0.5" role="tablist">
      {opcoes.map(([v, rotulo, icon]) => (
        <button key={rotulo} role="tab" aria-selected={hub === v} onClick={() => hub !== v && onSelect(v)}
          className={cn('flex h-7 flex-1 items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-colors [&_svg]:size-3.5',
            hub === v ? 'bg-surface-hover text-text shadow-sm' : 'text-text-muted hover:text-text')}>
          {icon}{rotulo}
        </button>
      ))}
    </div>
  );
}

export function ListRow({ active, onClick, avatar, busy, title, tag, tagClassName, time, preview, menu }: {
  active?: boolean; onClick: () => void; avatar: ReactNode; busy?: boolean; title: string; tag?: string; tagClassName?: string; time?: string; preview?: string; menu?: ReactNode;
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
            {tag && <Tag className={cn('max-w-[96px] truncate', tagClassName)}>{tag}</Tag>}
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

export function ListHeading({ children }: { children: ReactNode }) {
  return <p className="px-2 pb-1 pt-3 text-xs font-medium text-text-dim">{children}</p>;
}

/** Navegador: agentes usando agora, abas abertas e favoritos. */
function BrowserList({ onOpenChat, match }: { onOpenChat: (chatId: string) => void; match: (...xs: (string | undefined)[]) => boolean }) {
  const estado = useBrowser();
  if (!estado) return <div className="flex justify-center py-8"><Loader2 className="size-4 animate-spin text-text-muted" /></div>;
  const abas = estado.abas.filter((t) => match(t.titulo, t.url));
  const favoritos = estado.favoritos.filter((f) => match(f.titulo, f.url));
  const ativa = estado.abas.find((t) => t.id === estado.ativa);
  // Favorito: na aba em branco, senão numa aba nova (não troca a página que está aberta).
  const abrir = (url: string) => void (ativa && isBlank(ativa.url) ? window.cardume.browserNavigate(ativa.id, url) : window.cardume.browserNewTab(url));
  const usandoAba = new Map(estado.agentes.filter((a) => a.abaId !== undefined).map((a) => [a.abaId!, a.agente]));
  return (
    <>
      {estado.agentes.length > 0 && <ListHeading>Usando agora</ListHeading>}
      {estado.agentes.map((a) => (
        <ListRow
          key={a.id}
          onClick={() => { if (a.abaId !== undefined) void window.cardume.browserSelectTab(a.abaId); onOpenChat(a.chatId); }}
          avatar={<Avatar name={a.agente} size={46} live />}
          title={agentTitle(a.agente)}
          tag={a.leitura ? 'só leitura' : undefined}
          preview={a.acao ? [a.acao, a.detalhe].filter(Boolean).join(' · ') : 'pode usar o navegador neste turno'}
          menu={<MenuItem icon={<X />} danger onSelect={() => void window.cardume.browserRevoke(a.id)}>Parar o agente no navegador</MenuItem>}
        />
      ))}
      <ListHeading>Abas · {abas.length}</ListHeading>
      {!estado.abas.length && <Empty>Nenhuma aba aberta. Use o + para abrir um site e entrar com a sua conta.</Empty>}
      {abas.map((t) => (
        <ListRow
          key={t.id}
          active={t.id === estado.ativa}
          onClick={() => void window.cardume.browserSelectTab(t.id)}
          avatar={<TabAvatar tab={t} />}
          busy={t.carregando}
          title={tabTitle(t)}
          tag={usandoAba.has(t.id) ? agentTitle(usandoAba.get(t.id)!) : t.agente ? agentTitle(t.agente) : undefined}
          tagClassName={usandoAba.has(t.id) ? 'bg-accent/20 text-accent-text' : undefined}
          preview={t.erro ? 'não abriu' : isBlank(t.url) ? 'Nova aba' : hostOf(t.url)}
          menu={<>
            {!isBlank(t.url) && !estado.favoritos.some((f) => f.url === t.url) && (
              <MenuItem icon={<Star />} onSelect={() => void window.cardume.browserAddFavorite(t.url, t.titulo || hostOf(t.url))}>Adicionar aos favoritos</MenuItem>
            )}
            {!isBlank(t.url) && <MenuItem icon={<ExternalLink />} onSelect={() => void window.cardume.browserOpenExternal(t.id)}>Abrir no navegador do sistema</MenuItem>}
            <MenuSeparator />
            <MenuItem icon={<X />} onSelect={() => void window.cardume.browserCloseTab(t.id)}>Fechar aba</MenuItem>
          </>}
        />
      ))}
      {favoritos.length > 0 && <ListHeading>Favoritos</ListHeading>}
      {favoritos.map((f) => (
        <ListRow
          key={f.url}
          onClick={() => abrir(f.url)}
          avatar={<span className="flex size-[46px] shrink-0 items-center justify-center rounded-full bg-surface text-base font-semibold uppercase text-text-secondary">{hostOf(f.url).slice(0, 1)}</span>}
          title={f.titulo}
          preview={hostOf(f.url)}
          menu={<MenuItem icon={<Trash2 />} danger onSelect={() => void window.cardume.browserRemoveFavorite(f.url)}>Tirar dos favoritos</MenuItem>}
        />
      ))}
    </>
  );
}

function TabAvatar({ tab }: { tab: BrowserTab }) {
  const [falhou, setFalhou] = useState(false);
  useEffect(() => setFalhou(false), [tab.favicon]);
  return (
    <span className="flex size-[46px] shrink-0 items-center justify-center rounded-full bg-surface text-text-muted">
      {tab.favicon && !falhou ? <img src={tab.favicon} alt="" onError={() => setFalhou(true)} className="size-5 rounded object-contain" /> : <Globe className="size-5" />}
    </span>
  );
}

function ScheduleAvatar({ s, last }: { s: Schedule; last?: ScheduleRun }) {
  return (
    <span className={cn('relative flex size-[46px] shrink-0', !s.ativo && 'opacity-45')}>
      {'nome' in s.alvo ? <Avatar name={s.alvo.nome} size={46} /> : (
        <span className="flex size-[46px] items-center justify-center rounded-full bg-surface text-text-muted [&_svg]:size-5"><CalendarClock /></span>
      )}
      {last && last.status !== 'rodando' && (
        <span title={`Última: ${last.status}`} className="absolute -bottom-0.5 -right-0.5 flex size-[18px] items-center justify-center rounded-full bg-canvas [&_svg]:size-3.5">
          <RunIcon status={last.status} />
        </span>
      )}
    </span>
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
  // Grupo: até quatro rostos de 25 px, encavalados num quadrado de 46.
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

/** Sem nenhuma pasta ainda: criar o primeiro item (numa pasta de projeto) ou trazer o repositório da equipe. */
function NoFolders({ what, onNew, onAdd }: { what: Tab; onNew: () => void; onAdd: () => void }) {
  const nome = what === 'skills' ? 'a primeira skill' : what === 'workflows' ? 'o primeiro workflow' : 'o primeiro agente';
  return (
    <div className="flex flex-col gap-2 px-2 pt-1 text-xs text-text-muted">
      <p>Cada agente, skill e workflow mora numa pasta: a de um projeto ou a de um repositório da equipe. Ao criar, você escolhe qual.</p>
      <div className="flex flex-wrap gap-1.5">
        <button onClick={onNew} className="flex h-7 items-center gap-1 rounded-full bg-surface px-2.5 text-text hover:bg-surface-hover"><Plus className="size-3.5" /> Criar {nome}</button>
        <button onClick={onAdd} className="flex h-7 items-center gap-1 rounded-full px-2.5 text-text-muted hover:bg-surface-hover hover:text-text"><FolderPlus className="size-3.5" /> Adicionar pasta</button>
      </div>
    </div>
  );
}

/** Rodapé da conversa num projeto com Git: Carregar e Enviar os agentes, skills e workflows da pasta. */
function RepoFooter(p: Props & { pasta: string; nome: string }) {
  const a = p.folderActions;
  const s = a.statuses[p.pasta];
  const behind = s?.behind ?? 0;
  const dirty = s?.dirty.length ?? 0;
  const ahead = s?.ahead ?? 0;
  const nome = p.nome;
  const loading = a.loading === p.pasta;

  return (
    <div className="flex flex-col gap-2 border-t border-border p-2">
      <AppUpdateNotice running={p.running.size} />
      {(dirty > 0 || ahead > 0) && (
        <button onClick={() => a.onPush(p.pasta)}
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
          onClick={() => a.onLoad(p.pasta)}
          disabled={loading}
          className={cn(
            'relative flex h-9 flex-1 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-60',
            behind > 0 ? 'bg-light text-light-fg hover:bg-white' : 'bg-surface text-text hover:bg-surface-hover',
          )}
        >
          {loading ? <Loader2 className="size-4 animate-spin" /> : <ArrowDownToLine className="size-4" />}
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
              <div className="selectable truncate text-xs text-text-muted" title={p.pasta}>{s?.branch ? `${s.branch} · ` : ''}{p.pasta}</div>
              <div className="mt-1 text-xs text-text-muted">
                {behind > 0 ? `${behind} commit(s) novos no remoto` : 'Em dia com o remoto'}
              </div>
              <div className="mt-1 text-xs text-text-dim">Enviar leva só os agentes, skills e workflows (.cardume/) desta pasta.</div>
            </div>
            <MenuSeparator />
            <MenuItem icon={<RefreshCw />} onSelect={() => a.onCheck(p.pasta)}>Procurar atualização</MenuItem>
            <MenuItem icon={<FolderOpen />} onSelect={() => void window.cardume.openPath(p.pasta)}>Abrir pasta</MenuItem>
            <MenuItem icon={<KeyRound />} onSelect={p.onAccounts}>Contas</MenuItem>
          </MenuContent>
        </MenuRoot>
      </div>
    </div>
  );
}


/** Aviso de versão nova. `framed`: sozinho no rodapé, com a borda de cima. */
function AppUpdateNotice({ running, framed }: { running: number; framed?: boolean }) {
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
  const button = (
    <button onClick={reiniciar} title="A versão nova também é instalada quando você fecha o Cardume."
      className="flex h-8 items-center gap-2 rounded-md bg-accent/15 px-2.5 text-left text-xs font-medium text-accent-text hover:bg-accent/25">
      <CircleArrowUp className="size-3.5 shrink-0" />
      <span className="truncate">Cardume {info.versao} pronto</span>
      <span className="ml-auto">Reiniciar</span>
    </button>
  );
  return framed ? <div className="border-t border-border p-2">{button}</div> : button;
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

export function Empty({ children, tone }: { children: ReactNode; tone?: 'danger' }) {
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

/** Nome da marca, em minúsculas como na logo. */
export function CardumeWordmark({ className }: { className?: string }) {
  return <span className={cn('font-semibold leading-none tracking-tight text-text', className)}>cardume</span>;
}
