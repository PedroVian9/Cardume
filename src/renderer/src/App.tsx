import { useCallback, useEffect, useRef, useState } from 'react';
import type { Chat, Config, ConfigRepo, LoadResult, Project, RepoStatus } from '../../shared/api';
import { Sidebar, chatSelection, type Selection } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { AgentForm } from './components/AgentForm';
import { AgentChatActions } from './components/AgentChatActions';
import { WorkflowEditor } from './components/WorkflowEditor';
import { RepoSetup } from './components/RepoSetup';
import { NewSession } from './components/NewSession';
import { AccountsDialog } from './components/AccountsDialog';
import { HelpPage } from './components/HelpPage';
import { CommandPalette } from './components/CommandPalette';
import { FirstRun, FIRST_RUN_KEY } from './components/FirstRun';
import { LoadResultDialog, PushDialog } from './components/RepoDialogs';
import { EmptyState, PillButton } from './components/EmptyState';
import { errMsg } from './lib/utils';
import { loadModels } from './lib/models';
import { setAgentLooks } from './components/ui/face';
import { Bot, Plus, Sparkles, Workflow as WorkflowIcon } from 'lucide-react';
import { SkillForm } from './components/SkillForm';

const CHECK_EVERY_MS = 5 * 60_000;

export function App() {
  const [repo, setRepo] = useState<ConfigRepo | null | undefined>(undefined);
  const [config, setConfig] = useState<Config | null>(null);
  const [configError, setConfigError] = useState<string>();
  const [status, setStatus] = useState<RepoStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadResult, setLoadResult] = useState<LoadResult | null>(null);
  const [loadError, setLoadError] = useState<string>();
  const [pushOpen, setPushOpen] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);

  const [projects, setProjects] = useState<Project[]>([]);
  const [chats, setChats] = useState<Record<string, Chat[]>>({});
  const [agentChats, setAgentChats] = useState<Chat[]>([]);
  const [running, setRunning] = useState<Set<string>>(new Set());
  // Rosto na lista: terminou sem você ver (avisando) ou a última resposta foi erro (falhou).
  const [unread, setUnread] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<Selection>({ tab: 'projetos', novo: true });
  const visibleChatId = sel.agentFile ? undefined : sel.chatId;
  const selChatRef = useRef(visibleChatId);
  selChatRef.current = visibleChatId;
  useEffect(() => {
    if (visibleChatId) setUnread((s) => without(s, visibleChatId));
  }, [visibleChatId]);

  // Ctrl+N (Cmd+N no Mac): nova sessão na pasta da sessão aberta.
  const selRef = useRef(sel);
  selRef.current = sel;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setHelpOpen(false);
        const current = selRef.current;
        setSel(current.tab === 'agentes' && current.agentName && !current.agentFile
          ? { tab: 'agentes', agentName: current.agentName, novo: true }
          : { tab: 'projetos', projectId: current.tab === 'projetos' ? current.projectId : undefined, novo: true });
      }
      // Ctrl+K (Cmd+K): paleta de comandos.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Clique numa notificação do sistema: abre a conversa que terminou.
  useEffect(() => window.cardume.onOpenChat((ev) => {
    setHelpOpen(false);
    setSel(chatSelection(ev));
  }), []);

  const [paletteOpen, setPaletteOpen] = useState(false);
  // Primeiro uso: confere se claude e codex estão instalados e logados.
  const [firstRunOpen, setFirstRunOpen] = useState(() => !localStorage.getItem(FIRST_RUN_KEY));
  const [helpOpen, setHelpOpen] = useState(false);

  const reloadConfig = useCallback(async () => {
    try {
      const c = await window.cardume.config();
      setAgentLooks(c.agents);
      setConfig(c);
      setConfigError(undefined);
    } catch (err) {
      setConfigError(errMsg(err));
    }
  }, []);

  const checkStatus = useCallback(async (fetch: boolean) => {
    setChecking(true);
    try {
      setStatus(await window.cardume.repoStatus(fetch));
    } catch {
      /* sem repositório ou sem git: o rodapé mostra o que der */
    } finally {
      setChecking(false);
    }
  }, []);

  const reloadChats = useCallback(async (projetoId?: string) => {
    if (!projetoId) {
      setAgentChats(await window.cardume.agentChats());
      return;
    }
    const list = await window.cardume.chats(projetoId);
    setChats((c) => ({ ...c, [projetoId]: list }));
  }, []);
  // Projetos e as conversas de todos (a barra lateral mostra tudo agrupado).
  const reloadProjects = useCallback(async () => {
    const list = await window.cardume.projects();
    setProjects(list);
    await Promise.all(list.map((p) => reloadChats(p.id)));
  }, [reloadChats]);

  // Início
  useEffect(() => {
    void (async () => {
      // Lista guardada primeiro (rápido); depois pergunta de novo aos CLIs.
      void loadModels().then(() => loadModels(true));
      const r = await window.cardume.repo();
      setRepo(r);
      await reloadProjects();
      setRunning(new Set(await window.cardume.running()));
    })();
  }, [reloadProjects]);

  // Com repositório: lê a configuração e confere se há atualização de tempos em tempos.
  useEffect(() => {
    if (!repo) return;
    void reloadConfig();
    void reloadChats();
    void checkStatus(true);
    const t = setInterval(() => void checkStatus(true), CHECK_EVERY_MS);
    const onFocus = () => void checkStatus(false);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
    };
  }, [repo, reloadConfig, reloadChats, checkStatus]);

  // Eventos de execução: o que está rodando e a lista de chats (título e ordem mudam).
  const chatsRef = useRef(chats);
  chatsRef.current = chats;
  const agentChatsRef = useRef(agentChats);
  agentChatsRef.current = agentChats;
  useEffect(() => window.cardume.onRunEvent((ev) => {
    if (ev.tipo === 'inicio') {
      setRunning((s) => new Set(s).add(ev.chatId));
      setFailed((s) => without(s, ev.chatId));
      setUnread((s) => without(s, ev.chatId));
    }
    if (ev.tipo === 'mensagem' && ev.mensagem.papel === 'error') setFailed((s) => new Set(s).add(ev.chatId));
    if (ev.tipo === 'fim' && ev.chatId !== selChatRef.current) setUnread((s) => new Set(s).add(ev.chatId));
    if (ev.tipo === 'fim') {
      setRunning((s) => {
        const n = new Set(s);
        n.delete(ev.chatId);
        return n;
      });
    }
    if (ev.tipo === 'mensagem') {
      const projetoId = Object.entries(chatsRef.current).find(([, l]) => l.some((c) => c.id === ev.chatId))?.[0];
      if (projetoId || agentChatsRef.current.some((c) => c.id === ev.chatId)) void reloadChats(projetoId);
    }
  }), [reloadChats]);

  const onLoad = async () => {
    setLoading(true);
    setLoadError(undefined);
    try {
      const r = await window.cardume.loadUpdates();
      setLoadResult(r);
      await reloadConfig();
    } catch (err) {
      setLoadError(errMsg(err));
      setLoadResult(null);
    } finally {
      setLoading(false);
      void checkStatus(false);
    }
  };

  const afterConfigChange = async () => {
    await reloadConfig();
    void checkStatus(false);
  };

  const addProject = async () => {
    const pasta = await window.cardume.pickFolder('Pasta do projeto');
    if (!pasta) return;
    try {
      const p = await window.cardume.addProject(pasta);
      await reloadProjects();
      await reloadChats(p.id);
      setSel({ tab: 'projetos', projectId: p.id });
    } catch (err) {
      alert(errMsg(err));
    }
  };

  if (repo === undefined) return <div className="h-full bg-canvas" />;
  if (repo === null) return <RepoSetup onDone={(r) => setRepo(r)} />;

  const project = projects.find((p) => p.id === sel.projectId);
  const chat = (sel.projectId ? chats[sel.projectId] : agentChats)?.find((c) => c.id === sel.chatId);

  const select = (next: Selection) => {
    setHelpOpen(false);
    if (next.tab === 'agentes' && next.agentName && !next.chatId && !next.agentFile && !next.novo) {
      if (sel.agentName === next.agentName) {
        if (sel.agentFile) setSel({ ...sel, agentFile: undefined });
        return;
      }
      const latest = agentChats.find((c) => c.alvo.tipo === 'agente' && c.alvo.nome === next.agentName);
      setSel(latest ? { ...next, chatId: latest.id } : { ...next, novo: true });
      return;
    }
    setSel(next);
  };

  const updateChat = async (c: Chat, patch: { titulo?: string; fixado?: boolean }) => {
    try {
      await window.cardume.updateChat(c.id, patch);
      await reloadChats(c.projetoId);
    } catch (err) { alert(errMsg(err)); }
  };

  const deleteChat = async (c: Chat) => {
    if (!confirm(`Apagar a conversa "${c.titulo}"? As mensagens somem deste computador.`)) return;
    try {
      await window.cardume.deleteChat(c.id);
      await reloadChats(c.projetoId);
      setSel((current) => current.chatId === c.id ? { ...current, chatId: undefined, novo: true } : current);
    } catch (err) { alert(errMsg(err)); }
  };

  let content;
  if (sel.tab === 'projetos') {
    if (project && chat && !sel.novo) {
      content = (
        <ChatView
          key={chat.id}
          project={project}
          chat={chat}
          config={config}
          running={running.has(chat.id)}
          onChatChange={() => void reloadChats(project.id)}
          onConfigChange={afterConfigChange}
          onNewChat={() => setSel({ tab: 'projetos', projectId: project.id, novo: true })}
        />
      );
    } else {
      content = (
        <NewSession
          projects={projects}
          chats={chats}
          config={config}
          projectId={sel.projectId}
          onProjectAdded={reloadProjects}
          onCreated={async (c) => {
            await reloadProjects();
            setSel({ tab: 'projetos', projectId: c.projetoId, chatId: c.id });
          }}
        />
      );
    }
  } else if (sel.tab === 'agentes') {
    const agent = config?.agents.find((a) => sel.agentFile ? a.arquivo === sel.agentFile : a.nome === sel.agentName);
    const actions = sel.agentName && <AgentChatActions key={sel.agentName} agentName={agent?.titulo ?? sel.agentName}
      agentChats={agentChats.filter((c) => c.alvo.tipo === 'agente' && c.alvo.nome === sel.agentName)}
      config={config} activeChatId={sel.chatId} running={running} unread={unread} failed={failed}
      onOpen={(c) => setSel(chatSelection({ ...c, chatId: c.id }))} onUpdate={updateChat} onDelete={deleteChat}
      onNewChat={agent ? () => setSel({ tab: 'agentes', agentName: agent.nome, novo: true }) : undefined}
      onConfigure={agent ? () => setSel({ ...sel, agentFile: agent.arquivo }) : undefined} />;
    if (sel.agentFile) {
      content = <AgentForm key={sel.agentFile} agent={agent} config={config}
        onBack={sel.agentName ? () => setSel({ ...sel, agentFile: undefined }) : undefined}
        onSaved={async (arquivo, nome) => {
          await Promise.all([afterConfigChange(), reloadChats()]);
          setSel((current) => current === sel ? { ...sel, agentFile: arquivo, agentName: nome } : current);
        }}
        onDeleted={async () => {
          await afterConfigChange();
          setSel({ tab: 'agentes' });
        }} />;
    } else if (chat && !sel.novo) {
      content = <ChatView key={chat.id} chat={chat} config={config} running={running.has(chat.id)}
        onChatChange={() => void reloadChats()} onConfigChange={afterConfigChange}
        headerActions={actions} />;
    } else if (agent) {
      content = <NewSession key={agent.nome} fixedAgent={agent} projects={projects} chats={chats} config={config}
        onProjectAdded={reloadProjects} headerActions={actions}
        onCreated={async (c) => {
          await reloadChats();
          setSel((current) => current === sel ? chatSelection({ ...c, chatId: c.id }) : current);
        }} />;
    } else content = (
      <EmptyState icon={<Bot />} title="Agentes" text="Cada agente tem instruções, skills, um motor (Claude Code ou Codex) e um modelo. Fica em agents/<nome>.md no repositório da equipe.">
        <PillButton onClick={() => setSel({ tab: 'agentes', agentFile: 'novo' })}><Plus /> Novo agente</PillButton>
      </EmptyState>
    );
  } else if (sel.tab === 'skills') {
    const skill = config?.skills.find((k) => k.arquivo === sel.skillFile);
    content = sel.skillFile ? (
      <SkillForm
        key={sel.skillFile}
        skill={skill}
        config={config}
        onSaved={async (arquivo) => {
          await afterConfigChange();
          setSel({ tab: 'skills', skillFile: arquivo });
        }}
        onDeleted={async () => {
          await afterConfigChange();
          setSel({ tab: 'skills' });
        }}
      />
    ) : (
      <EmptyState icon={<Sparkles />} title="Skills" text="Conhecimento e procedimentos que os agentes usam. Ficam em skills/<nome>/SKILL.md ou plugins/<plugin>/skills/ no repositório da equipe.">
        <PillButton onClick={() => setSel({ tab: 'skills', skillFile: 'novo' })}><Plus /> Nova skill</PillButton>
      </EmptyState>
    );
  } else {
    const wf = config?.workflows.find((w) => w.arquivo === sel.workflowFile);
    content = sel.workflowFile ? (
      <WorkflowEditor
        key={sel.workflowFile}
        workflow={wf}
        config={config}
        onSaved={async (arquivo) => {
          await afterConfigChange();
          setSel({ tab: 'workflows', workflowFile: arquivo });
        }}
        onDeleted={async () => {
          await afterConfigChange();
          setSel({ tab: 'workflows' });
        }}
      />
    ) : (
      <EmptyState icon={<WorkflowIcon />} title="Workflows" text="Uma sequência de agentes. Cada passo recebe o pedido original e a saída do passo anterior.">
        <PillButton onClick={() => setSel({ tab: 'workflows', workflowFile: 'novo' })}><Plus /> Novo workflow</PillButton>
      </EmptyState>
    );
  }

  return (
    <div className="flex h-full bg-frame">
      <Sidebar
        sel={sel}
        onSelect={select}
        repo={repo}
        config={config}
        configError={configError}
        projects={projects}
        chats={chats}
        running={running}
        unread={unread}
        failed={failed}
        status={status}
        checking={checking}
        loading={loading}
        loadError={loadError}
        onLoad={onLoad}
        onCheck={() => void checkStatus(true)}
        onPush={() => setPushOpen(true)}
        helpOpen={helpOpen}
        onHelp={() => setHelpOpen((open) => !open)}
        onAccounts={() => setAccountsOpen(true)}
        onAddProject={addProject}
        onNewSession={(projetoId) => setSel({ tab: 'projetos', projectId: projetoId, novo: true })}
        onUpdateChat={updateChat}
        onDeleteChat={deleteChat}
        onDeleteAgent={async (a) => {
          const usedBy = config?.workflows.filter((w) => w.passos.some((x) => x.agente === a.nome)).map((w) => w.nome) ?? [];
          const aviso = usedBy.length ? `

Os workflows ${usedBy.join(', ')} usam este agente.` : '';
          if (!confirm(`Apagar o agente "${a.titulo ?? a.nome}" (${a.arquivo})?${aviso}`)) return;
          try {
            await window.cardume.deleteConfigFile(a.arquivo);
          } catch (err) {
            alert(errMsg(err));
            return;
          }
          await afterConfigChange();
          setSel((cur) => cur.tab === 'agentes' && (cur.agentName === a.nome || cur.agentFile === a.arquivo) ? { tab: 'agentes' } : cur);
        }}
        onRemoveProject={async (p) => {
          if (!confirm(`Tirar o projeto "${p.nome}" do Cardume? A pasta continua no disco; as conversas dele somem.`)) return;
          await window.cardume.deleteProject(p.id);
          await reloadProjects();
          setSel({ tab: 'projetos', novo: true });
        }}
        onChangeRepo={async () => {
          if (!confirm('Trocar o repositório de configuração? A pasta atual continua no disco.')) return;
          await window.cardume.forgetRepo();
          setAgentChats([]);
          setSel({ tab: 'projetos', novo: true });
          setConfig(null);
          setStatus(null);
          setRepo(null);
        }}
      >
        <main className="relative z-[1] flex min-w-0 flex-1 flex-col pb-[5px] pr-[5px]">
          <div className={helpOpen ? 'hidden' : 'contents'}>{content}</div>
          {helpOpen && <HelpPage onBack={() => setHelpOpen(false)} />}
        </main>
      </Sidebar>

      <AccountsDialog open={accountsOpen} onOpenChange={setAccountsOpen} />
      <FirstRun open={firstRunOpen && !accountsOpen} onOpenChange={setFirstRunOpen} onAccounts={() => setAccountsOpen(true)} />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} projects={projects} chats={chats} agentChats={agentChats} config={config} onSelect={select} />
      <LoadResultDialog result={loadResult} onClose={() => setLoadResult(null)} />
      <PushDialog
        open={pushOpen}
        onOpenChange={setPushOpen}
        status={status}
        onDone={() => void checkStatus(false)}
      />
    </div>
  );
}

function without(s: Set<string>, id: string): Set<string> {
  if (!s.has(id)) return s;
  const n = new Set(s);
  n.delete(id);
  return n;
}
