import { useCallback, useEffect, useRef, useState } from 'react';
import type { Chat, Config, ConfigRepo, LoadResult, Project, RepoStatus } from '../../shared/api';
import { Sidebar, type Selection } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { AgentForm } from './components/AgentForm';
import { WorkflowEditor } from './components/WorkflowEditor';
import { RepoSetup } from './components/RepoSetup';
import { AccountsDialog } from './components/AccountsDialog';
import { LoadResultDialog, PushDialog } from './components/RepoDialogs';
import { EmptyState, PillButton } from './components/EmptyState';
import { errMsg } from './lib/utils';
import { loadModels } from './lib/models';
import { setAgentLooks } from './components/ui/face';
import { Bot, FolderPlus, Plus, SquarePen, Workflow as WorkflowIcon } from 'lucide-react';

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
  const [running, setRunning] = useState<Set<string>>(new Set());
  // Rosto na lista: terminou sem você ver (avisando) ou a última resposta foi erro (falhou).
  const [unread, setUnread] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<Selection>({ tab: 'projetos' });
  const selChatRef = useRef(sel.chatId);
  selChatRef.current = sel.chatId;
  useEffect(() => {
    const id = sel.chatId;
    if (id) setUnread((s) => without(s, id));
  }, [sel.chatId]);

  const reloadConfig = useCallback(async () => {
    try {
      const c = await window.orca.config();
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
      setStatus(await window.orca.repoStatus(fetch));
    } catch {
      /* sem repositório ou sem git: o rodapé mostra o que der */
    } finally {
      setChecking(false);
    }
  }, []);

  const reloadChats = useCallback(async (projetoId: string) => {
    const list = await window.orca.chats(projetoId);
    setChats((c) => ({ ...c, [projetoId]: list }));
  }, []);
  // Projetos e as conversas de todos (a barra lateral mostra tudo agrupado).
  const reloadProjects = useCallback(async () => {
    const list = await window.orca.projects();
    setProjects(list);
    await Promise.all(list.map((p) => reloadChats(p.id)));
  }, [reloadChats]);

  // Início
  useEffect(() => {
    void (async () => {
      // Lista guardada primeiro (rápido); depois pergunta de novo aos CLIs.
      void loadModels().then(() => loadModels(true));
      const r = await window.orca.repo();
      setRepo(r);
      await reloadProjects();
      setRunning(new Set(await window.orca.running()));
    })();
  }, [reloadProjects]);

  // Com repositório: lê a configuração e confere se há atualização de tempos em tempos.
  useEffect(() => {
    if (!repo) return;
    void reloadConfig();
    void checkStatus(true);
    const t = setInterval(() => void checkStatus(true), CHECK_EVERY_MS);
    const onFocus = () => void checkStatus(false);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
    };
  }, [repo, reloadConfig, checkStatus]);

  // Eventos de execução: o que está rodando e a lista de chats (título e ordem mudam).
  const chatsRef = useRef(chats);
  chatsRef.current = chats;
  useEffect(() => window.orca.onRunEvent((ev) => {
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
      if (projetoId) void reloadChats(projetoId);
    }
  }), [reloadChats]);

  const onLoad = async () => {
    setLoading(true);
    setLoadError(undefined);
    try {
      const r = await window.orca.loadUpdates();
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
    const pasta = await window.orca.pickFolder('Pasta do projeto');
    if (!pasta) return;
    try {
      const p = await window.orca.addProject(pasta);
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
  const chat = sel.projectId ? chats[sel.projectId]?.find((c) => c.id === sel.chatId) : undefined;

  let content;
  if (sel.tab === 'projetos') {
    if (project && chat) {
      content = (
        <ChatView
          key={chat.id}
          project={project}
          chat={chat}
          config={config}
          running={running.has(chat.id)}
          onChatChange={() => void reloadChats(project.id)}
          onNewChat={async () => {
            const c = await window.orca.createChat(project.id, chat.alvo, chat.modelo);
            await reloadChats(project.id);
            setSel({ tab: 'projetos', projectId: project.id, chatId: c.id });
          }}
        />
      );
    } else if (project) {
      content = (
        <EmptyState icon={<FolderPlus />} title={project.nome} text={project.pasta}>
          <PillButton onClick={async () => {
            const c = await window.orca.createChat(project.id, defaultTarget(config));
            await reloadChats(project.id);
            setSel({ tab: 'projetos', projectId: project.id, chatId: c.id });
          }}><SquarePen /> Nova conversa</PillButton>
        </EmptyState>
      );
    } else {
      content = (
        <EmptyState icon={<FolderPlus />} title="Nenhum projeto aberto" text="Um projeto é uma pasta do seu computador. Os agentes trabalham dentro dela.">
          <PillButton onClick={addProject}><Plus /> Adicionar projeto</PillButton>
        </EmptyState>
      );
    }
  } else if (sel.tab === 'agentes') {
    const agent = config?.agents.find((a) => a.arquivo === sel.agentFile);
    content = sel.agentFile ? (
      <AgentForm
        key={sel.agentFile}
        agent={agent}
        config={config}
        onSaved={async (arquivo) => {
          await afterConfigChange();
          setSel({ tab: 'agentes', agentFile: arquivo });
        }}
        onDeleted={async () => {
          await afterConfigChange();
          setSel({ tab: 'agentes' });
        }}
      />
    ) : (
      <EmptyState icon={<Bot />} title="Agentes" text="Cada agente tem instruções, skills, um motor (Claude Code ou Codex) e um modelo. Fica em agents/<nome>.md no repositório da equipe.">
        <PillButton onClick={() => setSel({ tab: 'agentes', agentFile: 'novo' })}><Plus /> Novo agente</PillButton>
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
        onSelect={setSel}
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
        onAccounts={() => setAccountsOpen(true)}
        onAddProject={addProject}
        onNewChat={async (projetoId) => {
          const c = await window.orca.createChat(projetoId, defaultTarget(config));
          await reloadChats(projetoId);
          setSel({ tab: 'projetos', projectId: projetoId, chatId: c.id });
        }}
        onDeleteChat={async (c) => {
          if (!confirm(`Apagar a conversa "${c.titulo}"? As mensagens somem deste computador.`)) return;
          await window.orca.deleteChat(c.id);
          await reloadChats(c.projetoId);
          if (sel.chatId === c.id) setSel({ tab: 'projetos', projectId: c.projetoId });
        }}
        onRemoveProject={async (p) => {
          if (!confirm(`Tirar o projeto "${p.nome}" do Orca? A pasta continua no disco; as conversas dele somem.`)) return;
          await window.orca.deleteProject(p.id);
          await reloadProjects();
          setSel({ tab: 'projetos' });
        }}
        onChangeRepo={async () => {
          if (!confirm('Trocar o repositório de configuração? A pasta atual continua no disco.')) return;
          await window.orca.forgetRepo();
          setConfig(null);
          setStatus(null);
          setRepo(null);
        }}
      >
        <main className="relative z-[1] flex min-w-0 flex-1 flex-col pb-[5px] pr-[5px]">{content}</main>
      </Sidebar>

      <AccountsDialog open={accountsOpen} onOpenChange={setAccountsOpen} />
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

function defaultTarget(config: Config | null) {
  const first = config?.agents[0];
  return first ? ({ tipo: 'agente', nome: first.nome } as const) : ({ tipo: 'direto', motor: 'claude' } as const);
}

function without(s: Set<string>, id: string): Set<string> {
  if (!s.has(id)) return s;
  const n = new Set(s);
  n.delete(id);
  return n;
}
