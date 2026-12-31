import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AgentFolderInfo, Chat, Config, HubTipo, LoadResult, Project, RepoStatus, Schedule, ScheduleRun } from '../../shared/api';
import type { Profile } from '../../shared/profile';
import { Sidebar, chatSelection, type Selection } from './components/Sidebar';
import { TelaSegura } from './components/ui/tela-segura';
import { ChatView } from './components/ChatView';
import { AgentChatActions } from './components/AgentChatActions';
import { Welcome } from './components/Welcome';
import { NewSession } from './components/NewSession';
import { FirstRun, FIRST_RUN_KEY } from './components/FirstRun';
import { LoadResultDialog, PushDialog } from './components/RepoDialogs';
import { AddFolderDialog } from './components/FolderDialogs';
import { findItem, FoldersProvider, folderLabel, samePath } from './lib/folders';
import { NavProvider, type NavApi } from './lib/nav';
import { EmptyState, PillButton } from './components/EmptyState';
import { errMsg } from './lib/utils';
import { loadModels } from './lib/models';
import { setAgentLooks } from './components/ui/face';
import { Bot, CalendarClock, Plus, Sparkles, Workflow as WorkflowIcon } from 'lucide-react';
import { BrowserProvider } from './lib/browser';
import { HubProvider, hubTab } from './lib/hub';
import { OfficeProvider, type OfficeChats } from './lib/office';
import { agentHistory } from './lib/agent-chats';
import { maestro } from './lib/maestro';
import type { OfficeNav } from './components/office/bits';
import { tipoOfId } from '../../shared/hub';
import type { HubNav } from './components/hub/HubView';

// Cada tela pesada é lida quando abre pela primeira vez: o app começa só com a lista e a conversa.
const ScheduleForm = lazy(() => import('./components/ScheduleForm').then((m) => ({ default: m.ScheduleForm })));
const AgentForm = lazy(() => import('./components/AgentForm').then((m) => ({ default: m.AgentForm })));
const WorkflowEditor = lazy(() => import('./components/WorkflowEditor').then((m) => ({ default: m.WorkflowEditor })));
const RepoSetup = lazy(() => import('./components/RepoSetup').then((m) => ({ default: m.RepoSetup })));
const HelpPage = lazy(() => import('./components/HelpPage').then((m) => ({ default: m.HelpPage })));
const SupportTeamDialog = lazy(() => import('./components/SupportTeamDialog').then((m) => ({ default: m.SupportTeamDialog })));
const SkillForm = lazy(() => import('./components/SkillForm').then((m) => ({ default: m.SkillForm })));
const BrowserPane = lazy(() => import('./components/browser/BrowserPane').then((m) => ({ default: m.BrowserPane })));
const OfficeView = lazy(() => import('./components/office/OfficeView').then((m) => ({ default: m.OfficeView })));
const AccountsDialog = lazy(() => import('./components/AccountsDialog').then((m) => ({ default: m.AccountsDialog })));
const CommandPalette = lazy(() => import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette })));
const HubScreen = lazy(() => import('./components/hub/HubView').then((m) => ({ default: m.HubScreen })));
const HubNewProductDialog = lazy(() => import('./components/hub/HubDialogs').then((m) => ({ default: m.HubNewProductDialog })));
const HubPublishDialog = lazy(() => import('./components/hub/HubDialogs').then((m) => ({ default: m.HubPublishDialog })));
const HubServerDialog = lazy(() => import('./components/hub/HubDialogs').then((m) => ({ default: m.HubServerDialog })));

/** Um diálogo entra na página na primeira vez que abre, e daí em diante fica (fechar mantém a animação). */
function Quando({ on, children }: { on: boolean; children: ReactNode }) {
  const [foi, setFoi] = useState(on);
  if (on && !foi) setFoi(true);
  return on || foi ? <Suspense fallback={null}>{children}</Suspense> : null;
}

const CHECK_EVERY_MS = 5 * 60_000;

export function App() {
  const [profile, setProfile] = useState<Profile>();
  const [config, setConfig] = useState<Config | null>(null);
  const [configError, setConfigError] = useState<string>();
  // Pastas de agentes e o estado do Git de cada uma (null = a pasta não é um repositório).
  const [folders, setFolders] = useState<AgentFolderInfo[]>([]);
  const [statuses, setStatuses] = useState<Record<string, RepoStatus | null>>({});
  const [checking, setChecking] = useState(false);
  const [loadingFolder, setLoadingFolder] = useState<string>();
  const [loadResult, setLoadResult] = useState<LoadResult | null>(null);
  const [loadError, setLoadError] = useState<string>();
  const [pushFolder, setPushFolder] = useState<string>();
  const [addFolderOpen, setAddFolderOpen] = useState(false);
  const [repoSetupOpen, setRepoSetupOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  // Hub do time (subaba de Agentes e de Skills): publicar, servidor e pasta de produto nova; `hubSinal` faz o hub reler.
  const [hubPublish, setHubPublish] = useState<{ tipo: HubTipo; arquivo?: string; produto?: string } | null>(null);
  const [hubNewProductOpen, setHubNewProductOpen] = useState(false);
  const [hubServerOpen, setHubServerOpen] = useState(false);
  const [hubSinal, setHubSinal] = useState(0);

  const [projects, setProjects] = useState<Project[]>([]);
  const [chats, setChats] = useState<Record<string, Chat[]>>({});
  const [agentChats, setAgentChats] = useState<Chat[]>([]);
  const [schedules, setSchedules] = useState<{ lista: Schedule[]; ultimas: Record<string, ScheduleRun> }>({ lista: [], ultimas: {} });
  const [running, setRunning] = useState<Set<string>>(new Set());
  // Rosto na lista: terminou sem você ver (avisando) ou a última resposta foi erro (falhou).
  const [unread, setUnread] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<Set<string>>(new Set());
  // Abre em Agentes: criar agentes e workflows é o foco; as conversas ficam na aba Projetos.
  const [sel, setSel] = useState<Selection>({ tab: 'agentes' });
  // Conversa aberta na ficha de um agente, no escritório.
  const [officeChat, setOfficeChat] = useState<string>();
  const visibleChatId = sel.tab === 'escritorio' ? officeChat : sel.agentFile ? undefined : sel.chatId;
  const selChatRef = useRef(visibleChatId);
  selChatRef.current = visibleChatId;
  useEffect(() => {
    if (visibleChatId) setUnread((s) => without(s, visibleChatId));
  }, [visibleChatId]);

  // Lista recolhida, por aba: dá para ter o escritório na tela toda e a lista de sessões aberta em Projetos.
  const [recolhidas, setRecolhidas] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(LISTA_KEY) ?? '[]') as string[]; } catch { return []; } });
  const recolhidasRef = useRef(recolhidas);
  recolhidasRef.current = recolhidas;
  const alternaLista = useCallback((tab: string) => setRecolhidas((r) => {
    const n = r.includes(tab) ? r.filter((x) => x !== tab) : [...r, tab];
    localStorage.setItem(LISTA_KEY, JSON.stringify(n));
    return n;
  }), []);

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
          ? { tab: 'agentes', agentName: current.agentName, agentPasta: current.agentPasta, novo: true }
          : { tab: 'projetos', projectId: current.tab === 'projetos' ? current.projectId : undefined, novo: true });
      }
      // Ctrl+B (Cmd+B): recolhe ou mostra a lista da aba.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        alternaLista(selRef.current.tab);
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

  // Histórico das telas, como num navegador: cada mudança de tela vira
  // uma entrada; voltar e avançar só andam na pilha (a entrada atual é igual ao topo, então não empilha de novo).
  const hist = useRef<{ pilha: Local[]; i: number }>({ pilha: [], i: -1 });
  const [, setHistVer] = useState(0);
  useEffect(() => {
    const atual: Local = { sel, ajuda: helpOpen };
    const h = hist.current;
    const topo = h.pilha[h.i];
    if (topo && sameLocal(topo, atual)) return;
    h.pilha = [...h.pilha.slice(0, h.i + 1), atual].slice(-HIST_MAX);
    h.i = h.pilha.length - 1;
    setHistVer((v) => v + 1);
  }, [sel, helpOpen]);
  const irPara = useCallback((i: number) => {
    const h = hist.current;
    const alvo = h.pilha[i];
    if (!alvo) return;
    h.i = i;
    setSel(alvo.sel);
    setHelpOpen(alvo.ajuda);
    setHistVer((v) => v + 1);
  }, []);
  const voltar = useCallback(() => irPara(hist.current.i - 1), [irPara]);
  const avancar = useCallback(() => irPara(hist.current.i + 1), [irPara]);
  // Recarregar: relê os dados do App e monta a tela de novo (formulários em edição ficam como estão).
  const [recarga, setRecarga] = useState(0);
  const [recarregando, setRecarregando] = useState(false);
  const recarregarRef = useRef<() => Promise<void>>(async () => {});
  // Alt+Seta e os botões laterais do mouse andam no histórico; F5 recarrega a tela (o Ctrl+R do Electron recarrega a janela inteira).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        if (e.key === 'ArrowLeft') voltar(); else avancar();
      }
      if (e.key === 'F5' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        void recarregarRef.current();
      }
    };
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3 || e.button === 4) {
        e.preventDefault();
        if (e.button === 3) voltar(); else avancar();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mouseup', onMouse);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mouseup', onMouse);
    };
  }, [voltar, avancar]);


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

  const reloadFolders = useCallback(async () => {
    setFolders(await window.cardume.agentFolders());
  }, []);

  const checkStatus = useCallback(async (pasta: string, fetch: boolean) => {
    setChecking(true);
    try {
      const s = await window.cardume.repoStatus(pasta, fetch);
      setStatuses((m) => ({ ...m, [pasta]: s }));
    } catch {
      // Sem Git (ou a pasta sumiu): sem Carregar e Enviar.
      setStatuses((m) => ({ ...m, [pasta]: null }));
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
      setProfile(await window.cardume.profile());
      await reloadFolders();
      void reloadConfig();
      void reloadChats();
      await reloadProjects();
      setRunning(new Set(await window.cardume.running()));
    })();
  }, [reloadProjects, reloadFolders, reloadConfig, reloadChats]);

  // Com o app aberto e parado, adianta a leitura das telas mais usadas.
  useEffect(() => {
    const t = setTimeout(() => { void import('./components/office/OfficeView'); void import('./components/AgentForm'); void import('./components/CommandPalette'); }, 4000);
    return () => clearTimeout(t);
  }, []);

  // Agenda: a lista e as conversas que um disparo abriu (aparecem no projeto sem recarregar).
  useEffect(() => {
    const load = () => void window.cardume.schedules().then(setSchedules).catch(() => {});
    load();
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = window.cardume.onSchedulesChanged(() => {
      clearTimeout(t);
      t = setTimeout(() => { load(); void reloadProjects(); }, 300);
    });
    return () => { off(); clearTimeout(t); };
  }, [reloadProjects]);

  // Git das pastas de agentes (o rodapé da conversa usa a do projeto): confere se há atualização de tempos em tempos.
  const pastasGit = folders.filter((f) => f.existe).map((f) => f.pasta);
  const pastasKey = pastasGit.join('|');
  useEffect(() => {
    if (!pastasKey) return;
    const lista = pastasKey.split('|');
    // Uma pasta por vez: cada conferência abre alguns processos do Git.
    let ultima = 0, andando = false, vivo = true;
    const all = async (fetch: boolean) => {
      if (andando) return;
      andando = true;
      for (const p of lista) if (vivo) await checkStatus(p, fetch);
      ultima = Date.now();
      andando = false;
    };
    void all(true);
    const t = setInterval(() => void all(true), CHECK_EVERY_MS);
    // Ir e voltar entre janelas não confere tudo de novo.
    const onFocus = () => { if (Date.now() - ultima > 30_000) void all(false); };
    window.addEventListener('focus', onFocus);
    return () => {
      vivo = false;
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
    };
  }, [pastasKey, checkStatus]);

  // Eventos de execução: o que está rodando e a lista de chats (título e ordem mudam).
  const chatsRef = useRef(chats);
  chatsRef.current = chats;
  const agentChatsRef = useRef(agentChats);
  agentChatsRef.current = agentChats;
  // Várias mensagens seguidas de uma conversa relêem a lista uma vez só.
  const relerRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => window.cardume.onRunEvent((ev) => {
    if (ev.tipo === 'inicio' || ev.tipo === 'vez') {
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
      if (projetoId || agentChatsRef.current.some((c) => c.id === ev.chatId)) {
        const m = relerRef.current, k = projetoId ?? '';
        if (!m.has(k)) m.set(k, setTimeout(() => { m.delete(k); void reloadChats(projetoId); }, 250));
      }
    }
  }), [reloadChats]);

  // O escritório abriu uma conversa (tarefa do quadro, reunião): ela aparece no projeto sem recarregar.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = window.cardume.onChatsChanged(() => {
      clearTimeout(t);
      t = setTimeout(() => { void reloadProjects(); void reloadChats(); }, 300);
    });
    return () => { off(); clearTimeout(t); };
  }, [reloadProjects, reloadChats]);
  // Uma conversa do Maestro (busca, notificação) abre no painel dele, na esquerda do escritório.
  useEffect(() => {
    if (sel.tab !== 'escritorio' || !sel.chatId) return;
    maestro.lado('maestro');
    if (recolhidasRef.current.includes('escritorio')) alternaLista('escritorio');
    maestro.abre(sel.chatId);
    // Troca a entrada do histórico, em vez de criar outra: voltar não pode cair aqui de novo.
    const limpa = { ...sel, chatId: undefined }, h = hist.current, topo = h.pilha[h.i];
    if (topo?.sel === sel) h.pilha[h.i] = { ...topo, sel: limpa };
    setSel(limpa);
  }, [sel]);
  // Agente ou workflow gravado pelo próprio app fora de um formulário (o Maestro): relê as listas.
  useEffect(() => window.cardume.onConfigChanged(() => void afterConfigRef.current()), []);
  const officeOpenRef = useRef<(chatId: string) => void>(() => {});
  const officeNav = useMemo<OfficeNav>(() => ({
    go: (tela, x) => setSel({ tab: 'escritorio', ...(tela !== 'planta' ? { officeTela: tela } : {}), ...(x?.agente ? { officeAgente: x.agente } : {}), ...(x?.sala ? { officeSala: x.sala } : {}), ...(x?.espaco ? { officeEspaco: x.espaco } : {}) }),
    openChat: (id) => officeOpenRef.current(id),
    editAgent: (nome, pasta, arquivo) => setSel({ tab: 'agentes', agentName: nome, agentPasta: pasta, agentFile: arquivo }),
    openTab: (tab) => setSel({ tab }),
    openSchedule: (scheduleId) => setSel({ tab: 'agenda', scheduleId }),
  }), []);

  const onLoad = async (pasta: string) => {
    setLoadingFolder(pasta);
    setLoadError(undefined);
    try {
      const r = await window.cardume.loadUpdates(pasta);
      setLoadResult(r);
      await reloadConfig();
    } catch (err) {
      setLoadError(errMsg(err));
      setLoadResult(null);
    } finally {
      setLoadingFolder(undefined);
      void checkStatus(pasta, false);
    }
  };

  // Gravar numa pasta de projeto a põe na lista: relê as pastas e o Git delas.
  const afterConfigChange = async () => {
    await Promise.all([reloadConfig(), reloadFolders()]);
    pastasGit.forEach((p) => void checkStatus(p, false));
  };

  const removeFolder = async (f: AgentFolderInfo) => {
    if (!confirm(`Tirar "${f.nome}" da lista de pastas de agentes?\n\nOs arquivos continuam em ${f.pasta}. As conversas dos agentes dessa pasta ficam guardadas e voltam se você adicionar a pasta de novo.`)) return;
    try {
      await window.cardume.removeAgentFolder(f.pasta);
      await Promise.all([reloadFolders(), reloadConfig(), reloadChats()]);
      setSel((cur) => (cur.tab === 'agentes' || cur.tab === 'skills' || cur.tab === 'workflows') ? { tab: cur.tab } : cur);
    } catch (err) { alert(errMsg(err)); }
  };

  const folderAdded = async () => {
    await Promise.all([reloadFolders(), reloadConfig(), reloadChats()]);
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

  // Todas as conversas (projetos e aba Agentes): o histórico de um agente é um só, onde quer que a conversa tenha começado.
  const todosChats = useMemo(() => {
    const ids = new Set(projects.map((p) => p.id));
    return [...Object.entries(chats).flatMap(([id, l]) => (ids.has(id) ? l : [])), ...agentChats];
  }, [projects, chats, agentChats]);
  const afterConfigRef = useRef<() => Promise<void>>(async () => {});
  const officeChats = useMemo<OfficeChats>(() => ({
    todos: todosChats, rodando: running, naoLidas: unread,
    rele: reloadChats, configMudou: () => afterConfigRef.current(), visivel: setOfficeChat,
    abre: (c) => setSel(c.alvo.tipo === 'agente' ? { tab: 'agentes', agentName: c.alvo.nome, agentPasta: c.repoAgente ?? c.alvo.pasta, chatId: c.id } : chatSelection({ ...c, chatId: c.id })),
  }), [todosChats, running, unread, reloadChats]);

  afterConfigRef.current = afterConfigChange;

  if (!profile) return <div className="h-full bg-canvas" />;
  if (!profile.nome) return <Welcome onDone={setProfile} />;

  const project = projects.find((p) => p.id === sel.projectId);
  const chat = (sel.tab === 'agentes' ? todosChats : sel.projectId ? chats[sel.projectId] : agentChats)?.find((c) => c.id === sel.chatId);

  const select = (next: Selection) => {
    setHelpOpen(false);
    if (next.tab === 'agentes' && next.agentName && !next.chatId && !next.agentFile && !next.novo) {
      if (sel.agentName === next.agentName && samePath(sel.agentPasta, next.agentPasta)) {
        if (sel.agentFile) setSel({ ...sel, agentFile: undefined });
        return;
      }
      const latest = agentHistory(todosChats, next.agentName, next.agentPasta, projects)[0];
      setSel(latest ? { ...next, chatId: latest.id } : { ...next, novo: true });
      return;
    }
    setSel(next);
  };

  // Telas que só mostram dados são montadas de novo ao recarregar; as que têm texto digitado (formulários,
  // conversa, nova sessão) só relêem as listas, para não perder o que a pessoa escreveu.
  const noHub = (sel.tab === 'agentes' || sel.tab === 'skills') && !!sel.hubKey;
  const hubTipo: HubTipo = sel.tab === 'skills' ? 'skill' : 'agente';
  const recarregar = async () => {
    if (recarregando) return;
    setRecarregando(true);
    const inicio = Date.now();
    try {
      if (sel.tab === 'agenda') setSchedules(await window.cardume.schedules());
      else if (sel.tab === 'navegador') await window.cardume.browserGo(undefined, 'recarregar');
      else if (noHub) { setHubSinal((n) => n + 1); await reloadConfig(); }
      else await Promise.all([reloadConfig(), reloadFolders(), reloadProjects(), reloadChats()]);
      if (noHub) setRecarga((n) => n + 1);
    } catch (err) {
      alert(errMsg(err));
    } finally {
      // O giro fica pelo menos um instante, para dar para ver que recarregou.
      setTimeout(() => setRecarregando(false), Math.max(0, 350 - (Date.now() - inicio)));
    }
  };
  recarregarRef.current = recarregar;
  const nav: NavApi = {
    podeVoltar: hist.current.i > 0,
    podeAvancar: hist.current.i < hist.current.pilha.length - 1,
    voltar, avancar, recarregando,
    recarregar: () => void recarregar(),
    lista: helpOpen ? undefined : { aberta: !recolhidas.includes(sel.tab), alterna: () => alternaLista(sel.tab) },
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

  // Conversa pelo id (navegador, escritório). Uma que acabou de nascer ainda não está nas listas: relê antes.
  const openChatById = async (chatId: string) => {
    const acha = (l: Chat[]) => l.find((x) => x.id === chatId);
    let c = acha([...Object.values(chats).flat(), ...agentChats]);
    if (!c) {
      await Promise.all([reloadProjects(), reloadChats()]);
      c = acha((await Promise.all([window.cardume.agentChats(), ...projects.map((p) => window.cardume.chats(p.id))])).flat());
    }
    if (!c) return;
    setHelpOpen(false);
    setSel(chatSelection({ ...c, chatId: c.id }));
  };
  officeOpenRef.current = (id) => void openChatById(id);

  // Abre a skill instalada do hub no editor: relê a configuração (acabou de chegar) e acha pela pasta.
  const openHubSkill = async (nome: string, pasta: string) => {
    const c = await window.cardume.config().catch(() => null);
    const mesmas = (c ?? config)?.skills.filter((k) => k.nome === nome) ?? [];
    const k = mesmas.find((x) => samePath(x.origem, pasta)) ?? mesmas[0];
    if (k) setSel({ tab: 'skills', skillFile: k.arquivo });
    else alert(`A skill "${nome}" não apareceu nas pastas. Confira se a pasta continua na lista de pastas de agentes.`);
  };
  const hubNav: HubNav = {
    // Um item ('a:') abre no hub do tipo dele; o resto fica no hub aberto, a menos que venha o tipo.
    go: (hubKey, tipo) => setSel({ tab: hubTab(tipo ?? (hubKey.startsWith('a:') ? tipoOfId(hubKey.slice(2)) : hubTipo)), hubKey }),
    publish: (o) => setHubPublish({ tipo: hubTipo, ...o }),
    newProduct: () => setHubNewProductOpen(true),
    server: () => setHubServerOpen(true),
    installed: afterConfigChange,
    openItem: (tipo, nome, pasta) => {
      if (tipo === 'skill') void openHubSkill(nome, pasta);
      else select({ tab: 'agentes', agentName: nome, agentPasta: pasta });
    },
  };

  let content;
  if (sel.tab === 'navegador') {
    content = <BrowserPane modo="aba" onOpenChat={(id) => void openChatById(id)} />;
  } else if (sel.tab === 'escritorio') {
    content = <OfficeView tela={sel.officeTela ?? 'planta'} agente={sel.officeAgente} sala={sel.officeSala} espaco={sel.officeEspaco} nav={officeNav} />;
  } else if (noHub) {
    content = <HubScreen key={hubTipo} tipo={hubTipo} hubKey={sel.hubKey!} config={config} nav={hubNav} />;
  } else if (sel.tab === 'projetos') {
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
          onNewPhase={async (texto) => {
            const novo = await window.cardume.createChat(project.id, chat.alvo, chat.modelo);
            sessionStorage.setItem(`cardume:rascunho:${novo.id}`, texto);
            await reloadChats(project.id);
            setSel({ tab: 'projetos', projectId: project.id, chatId: novo.id });
          }}
        />
      );
    } else {
      content = (
        <NewSession
          nome={profile.nome}
          projects={projects}
          chats={chats}
          config={config}
          projectId={sel.projectId}
          foco={sel}
          onProjectAdded={reloadProjects}
          onProjectChange={(id) => setSel((c) => (c.tab === 'projetos' && c.novo && c.projectId !== id ? { ...c, projectId: id } : c))}
          onCreated={async (c) => {
            await reloadProjects();
            setSel({ tab: 'projetos', projectId: c.projetoId, chatId: c.id });
          }}
        />
      );
    }
  } else if (repoSetupOpen && (sel.tab === 'agentes' || sel.tab === 'skills' || sel.tab === 'workflows')) {
    // Clonar ou criar o repositório da equipe: vira mais uma pasta de agentes.
    content = <RepoSetup embutido onCancel={() => setRepoSetupOpen(false)} onDone={async () => { setRepoSetupOpen(false); await folderAdded(); }} />;
  } else if (sel.tab === 'agentes') {
    const agent = sel.agentFile ? config?.agents.find((a) => a.arquivo === sel.agentFile) : sel.agentName ? findItem(config?.agents, sel.agentName, sel.agentPasta) : undefined;
    const agentPasta = agent?.origem ?? sel.agentPasta;
    const actions = sel.agentName && <AgentChatActions key={`${sel.agentName}@${agentPasta ?? ''}`} agentName={agent?.titulo ?? sel.agentName}
      agentChats={agentHistory(todosChats, sel.agentName, agentPasta, projects)} projects={projects}
      config={config} activeChatId={sel.chatId} running={running} unread={unread} failed={failed}
      onOpen={(c) => setSel({ tab: 'agentes', agentName: sel.agentName, agentPasta, chatId: c.id })} onUpdate={updateChat} onDelete={deleteChat}
      onNewChat={agent ? () => setSel({ tab: 'agentes', agentName: agent.nome, agentPasta: agent.origem, novo: true }) : undefined}
      onConfigure={agent ? () => setSel({ ...sel, agentFile: agent.arquivo }) : undefined} />;
    if (sel.agentFile) {
      content = <AgentForm key={sel.agentFile} agent={sel.agentFile === 'novo' ? undefined : agent} config={config} pastaInicial={sel.pasta}
        onBack={sel.agentName ? () => setSel({ ...sel, agentFile: undefined }) : undefined}
        onSaved={async (arquivo, nome, pasta) => {
          await Promise.all([afterConfigChange(), reloadChats()]);
          setSel((current) => current === sel ? { tab: 'agentes', agentFile: arquivo, agentName: nome, agentPasta: pasta } : current);
        }}
        onDeleted={async () => {
          await afterConfigChange();
          setSel({ tab: 'agentes' });
        }} />;
    } else if (chat && !sel.novo) {
      content = <ChatView key={chat.id} chat={chat} project={projects.find((p) => p.id === chat.projetoId)} fixo config={config} running={running.has(chat.id)}
        onChatChange={() => void reloadChats(chat.projetoId)} onConfigChange={afterConfigChange}
        headerActions={actions} />;
    } else if (agent) {
      content = <NewSession key={agent.nome} fixedAgent={agent} projects={projects} chats={chats} config={config}
        onProjectAdded={reloadProjects} headerActions={actions}
        onCreated={async (c) => {
          await reloadChats();
          setSel((current) => current === sel ? chatSelection({ ...c, chatId: c.id }) : current);
        }} />;
    } else content = (
      <EmptyState icon={<Bot />} title="Agentes" text="Cada agente tem instruções, skills, um motor (Claude Code ou Codex) e um modelo. Mora numa pasta que você escolhe ao criar (a de um projeto ou a de um repositório da equipe), em .cardume/agents/<nome>.md, e trabalha nessa pasta.">
        <PillButton onClick={() => setSel({ tab: 'agentes', agentFile: 'novo' })}><Plus /> Novo agente</PillButton>
        {!folders.length && <PillButton onClick={() => setAddFolderOpen(true)}>Adicionar pasta</PillButton>}
      </EmptyState>
    );
  } else if (sel.tab === 'skills') {
    const skill = config?.skills.find((k) => k.arquivo === sel.skillFile);
    content = sel.skillFile ? (
      <SkillForm
        key={sel.skillFile}
        skill={skill}
        config={config}
        pastaInicial={sel.pasta}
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
      <EmptyState icon={<Sparkles />} title="Skills" text="Conhecimento e procedimentos que os agentes usam. Ficam em .cardume/skills/<nome>/SKILL.md na pasta escolhida ao criar. Um agente usa primeiro as skills da própria pasta.">
        <PillButton onClick={() => setSel({ tab: 'skills', skillFile: 'novo' })}><Plus /> Nova skill</PillButton>
      </EmptyState>
    );
  } else if (sel.tab === 'agenda') {
    const s = schedules.lista.find((x) => x.id === sel.scheduleId);
    content = sel.scheduleId && (s || sel.scheduleId === 'novo') ? (
      <ScheduleForm
        key={sel.scheduleId}
        schedule={s}
        config={config}
        projects={projects}
        onSaved={async (novo) => {
          setSchedules(await window.cardume.schedules());
          setSel({ tab: 'agenda', scheduleId: novo.id });
        }}
        onDeleted={async () => {
          setSchedules(await window.cardume.schedules());
          setSel({ tab: 'agenda' });
        }}
        onOpenChat={async (chatId, projetoId) => {
          await reloadChats(projetoId);
          setSel({ tab: 'projetos', projectId: projetoId, chatId });
        }}
      />
    ) : (
      <EmptyState icon={<CalendarClock />} title="Agenda" text="Um agente ou workflow que roda sozinho num projeto, nos horários que você escolher: resumir o que mudou toda manhã, revisar um fluxo toda sexta. Roda com o Cardume aberto; cada execução vira uma conversa no projeto.">
        <PillButton onClick={() => setSel({ tab: 'agenda', scheduleId: 'novo' })}><Plus /> Novo agendamento</PillButton>
      </EmptyState>
    );
  } else {
    const wf = config?.workflows.find((w) => w.arquivo === sel.workflowFile);
    content = sel.workflowFile ? (
      <WorkflowEditor
        key={sel.workflowFile}
        workflow={wf}
        config={config}
        pastaInicial={sel.pasta}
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
    <FoldersProvider value={{ folders, projects, reload: reloadFolders }}>
    <BrowserProvider>
    <NavProvider value={nav}>
    <HubProvider active={noHub || !!hubPublish} sinal={hubSinal}>
    <OfficeProvider config={config} projects={projects} conversas={officeChats}>
    <div className="flex h-full bg-frame">
      <Sidebar
        recolhida={recolhidas.includes(sel.tab)}
        sel={sel}
        onSelect={select}
        folders={folders}
        folderActions={{
          statuses,
          loading: loadingFolder,
          onNew: (pasta) => setSel(sel.tab === 'skills' ? { tab: 'skills', skillFile: 'novo', pasta } : sel.tab === 'workflows' ? { tab: 'workflows', workflowFile: 'novo', pasta } : { tab: 'agentes', agentFile: 'novo', pasta }),
          onLoad: (pasta) => void onLoad(pasta),
          onPush: setPushFolder,
          onCheck: (pasta) => void checkStatus(pasta, true),
          onRemove: (f) => void removeFolder(f),
        }}
        onAddFolder={() => setAddFolderOpen(true)}
        onSupportTeam={() => setSupportOpen(true)}
        onHubPublish={(tipo, arquivo) => setHubPublish({ tipo, arquivo })}
        onHubNewProduct={() => setHubNewProductOpen(true)}
        onHubServer={() => setHubServerOpen(true)}
        config={config}
        configError={configError}
        projects={projects}
        chats={chats}
        schedules={schedules.lista}
        lastRuns={schedules.ultimas}
        running={running}
        unread={unread}
        failed={failed}
        checking={checking}
        loadError={loadError}
        helpOpen={helpOpen}
        onHelp={() => setHelpOpen((open) => !open)}
        onAccounts={() => setAccountsOpen(true)}
        onAddProject={addProject}
        onNewSession={(projetoId) => setSel({ tab: 'projetos', projectId: projetoId, novo: true })}
        onUpdateChat={updateChat}
        onDeleteChat={deleteChat}
        onOpenChat={(id) => void openChatById(id)}
        onDeleteAgent={async (a) => {
          const usedBy = config?.workflows.filter((w) => samePath(w.origem, a.origem) && w.passos.some((x) => x.agente === a.nome)).map((w) => w.nome) ?? [];
          const aviso = usedBy.length ? `

Os workflows ${usedBy.join(', ')} usam este agente.` : '';
          if (!confirm(`Apagar o agente "${a.titulo ?? a.nome}" (${folderLabel(folders, projects, a.origem)} / ${a.local ?? a.arquivo})?${aviso}`)) return;
          try {
            await window.cardume.deleteConfigFile(a.arquivo);
          } catch (err) {
            alert(errMsg(err));
            return;
          }
          await afterConfigChange();
          setSel((cur) => cur.tab === 'agentes' && ((cur.agentName === a.nome && samePath(cur.agentPasta, a.origem)) || cur.agentFile === a.arquivo) ? { tab: 'agentes' } : cur);
        }}
        onRemoveProject={async (p) => {
          if (!confirm(`Tirar o projeto "${p.nome}" do Cardume? A pasta continua no disco; as conversas dele somem.`)) return;
          await window.cardume.deleteProject(p.id);
          await reloadProjects();
          setSel({ tab: 'projetos', novo: true });
        }}
      >
        <main className="relative z-[1] flex min-w-0 flex-1 flex-col pb-[5px] pr-[5px]">
          <div className={helpOpen ? 'hidden' : 'contents'}><Fragment key={noHub ? recarga : 'fixo'}><TelaSegura chave={JSON.stringify(sel)}><Suspense fallback={null}>{content}</Suspense></TelaSegura></Fragment></div>
          {helpOpen && <Suspense fallback={null}><HelpPage onBack={() => setHelpOpen(false)} /></Suspense>}
        </main>
      </Sidebar>

      <Quando on={accountsOpen}><AccountsDialog open={accountsOpen} onOpenChange={setAccountsOpen} nome={profile.nome}
        onRenameMe={async (nome) => setProfile(await window.cardume.saveProfile(nome))} /></Quando>
      <FirstRun open={firstRunOpen && !accountsOpen} onOpenChange={setFirstRunOpen} onAccounts={() => setAccountsOpen(true)} />
      <Quando on={paletteOpen}><CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} projects={projects} chats={chats} agentChats={agentChats} config={config} onSelect={select} /></Quando>
      <LoadResultDialog result={loadResult} onClose={() => setLoadResult(null)} />
      <PushDialog
        open={!!pushFolder}
        onOpenChange={(o) => { if (!o) setPushFolder(undefined); }}
        pasta={pushFolder}
        nome={folderLabel(folders, projects, pushFolder)}
        status={pushFolder ? statuses[pushFolder] ?? null : null}
        onDone={() => { if (pushFolder) void checkStatus(pushFolder, false); }}
      />
      <AddFolderDialog open={addFolderOpen} onOpenChange={setAddFolderOpen} onAdded={() => void folderAdded()}
        onRepo={() => { setRepoSetupOpen(true); if (sel.tab !== 'agentes' && sel.tab !== 'skills' && sel.tab !== 'workflows') setSel({ tab: 'agentes' }); }} />
      <Quando on={supportOpen}><SupportTeamDialog open={supportOpen} onOpenChange={setSupportOpen} onDone={afterConfigChange} /></Quando>
      <Quando on={!!hubPublish}><HubPublishDialog open={!!hubPublish} onOpenChange={(o) => { if (!o) setHubPublish(null); }} config={config} inicial={hubPublish ?? undefined}
        onPublished={(id) => { setHubPublish(null); setHubSinal((n) => n + 1); setHelpOpen(false); setSel({ tab: hubTab(tipoOfId(id)), hubKey: `a:${id}` }); setRecarga((n) => n + 1); }} /></Quando>
      <Quando on={hubServerOpen}><HubServerDialog open={hubServerOpen} onOpenChange={setHubServerOpen}
        onSaved={() => { setHubSinal((n) => n + 1); if (noHub) setSel({ tab: hubTab(hubTipo), hubKey: 'inicio' }); setRecarga((n) => n + 1); }} /></Quando>
      <Quando on={hubNewProductOpen}><HubNewProductDialog open={hubNewProductOpen} onOpenChange={setHubNewProductOpen}
        onCreated={(id) => { setHubSinal((n) => n + 1); setSel({ tab: hubTab(noHub ? hubTipo : 'agente'), hubKey: `p:${id}` }); }} /></Quando>
    </div>
    </OfficeProvider>
    </HubProvider>
    </NavProvider>
    </BrowserProvider>
    </FoldersProvider>
  );
}

/** Uma entrada do histórico de navegação. */
interface Local {
  sel: Selection;
  ajuda: boolean;
}
const HIST_MAX = 100;
const LISTA_KEY = 'cardume:lista-recolhida';
const sameLocal = (a: Local, b: Local) => a.ajuda === b.ajuda && JSON.stringify(a.sel) === JSON.stringify(b.sel);

function without(s: Set<string>, id: string): Set<string> {
  if (!s.has(id)) return s;
  const n = new Set(s);
  n.delete(id);
  return n;
}
