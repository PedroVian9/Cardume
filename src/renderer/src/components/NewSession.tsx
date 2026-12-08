import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, Folder, FolderPlus, Loader2, Workflow as WorkflowIcon } from 'lucide-react';
import type { Chat, ChatTarget, Config, EngineName, Project } from '../../../shared/api';
import { errMsg } from '@/lib/utils';
import { Avatar } from './ui/avatar';
import { agentTitle } from './ui/face';
import { MenuContent, MenuItem, MenuLabel, MenuRoot, MenuSeparator, MenuTrigger } from './ui/menu';
import { ENGINE_LABEL } from './EngineDot';
import { ModelPicker, TargetMenu } from './Pickers';
import { ViewHeader } from './ViewHeader';

// Nova sessão, como na aba Code do Claude: primeiro a pasta e quem trabalha, depois o pedido.
// A sessão só passa a existir quando o primeiro pedido é enviado.

const LAST_TARGET = 'cardume.sessoes.ultimoAlvo';
const LAST_FOLDER = 'cardume.sessoes.ultimaPasta';

export function NewSession({ projects, chats, config, projectId, onCreated, onProjectAdded }: {
  projects: Project[];
  chats: Record<string, Chat[]>;
  config: Config | null;
  /** Pasta já escolhida (veio do "+" de uma pasta ou de uma sessão aberta). */
  projectId?: string;
  onCreated: (c: Chat) => void;
  /** Pasta nova entrou: o app relê a lista de projetos. */
  onProjectAdded: () => Promise<void>;
}) {
  // Pastas mais usadas por último primeiro.
  const recent = [...projects].sort((a, b) => last(b) - last(a));
  function last(p: Project) { return chats[p.id]?.[0]?.atualizadoEm ?? p.criadoEm; }

  const [pasta, setPasta] = useState<string | undefined>(
    () => projectId ?? projects.find((p) => p.id === localStorage.getItem(LAST_FOLDER))?.id ?? recent[0]?.id,
  );
  useEffect(() => { if (projectId) setPasta(projectId); }, [projectId]);
  // Os projetos podem chegar depois da tela: cai na última pasta usada.
  useEffect(() => {
    if (pasta && projects.some((p) => p.id === pasta)) return;
    setPasta(projects.find((p) => p.id === localStorage.getItem(LAST_FOLDER))?.id ?? recent[0]?.id);
  }, [projects]); // eslint-disable-line react-hooks/exhaustive-deps
  const project = projects.find((p) => p.id === pasta);

  const [alvo, setAlvo] = useState<ChatTarget>(() => initialTarget(config));
  const [modelo, setModelo] = useState<{ modelo?: string; esforco?: string }>({});
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => input.current?.focus(), [pasta]);

  // A configuração pode chegar depois: troca um alvo que não existe pelo padrão.
  useEffect(() => {
    if (!config) return;
    // Sem escolha guardada, o padrão é o primeiro agente (a configuração chega depois da tela).
    if (!localStorage.getItem(LAST_TARGET)) { setAlvo(initialTarget(config)); return; }
    const ok = alvo.tipo === 'direto'
      || (alvo.tipo === 'agente' && config.agents.some((a) => a.nome === alvo.nome))
      || (alvo.tipo === 'workflow' && config.workflows.some((w) => w.nome === alvo.nome));
    if (!ok) setAlvo(initialTarget(config));
  }, [config]); // eslint-disable-line react-hooks/exhaustive-deps

  const agent = alvo.tipo === 'agente' ? config?.agents.find((a) => a.nome === alvo.nome) : undefined;
  const workflow = alvo.tipo === 'workflow' ? config?.workflows.find((w) => w.nome === alvo.nome) : undefined;
  const motor: EngineName | undefined = alvo.tipo === 'direto' ? alvo.motor : agent?.motor;
  const alvoNome = alvo.tipo === 'direto' ? ENGINE_LABEL[alvo.motor] : alvo.tipo === 'agente' ? agentTitle(alvo.nome) : alvo.nome;

  const pickFolder = async () => {
    const dir = await window.cardume.pickFolder('Pasta da sessão');
    if (!dir) return;
    try {
      const p = await window.cardume.addProject(dir);
      await onProjectAdded();
      setPasta(p.id);
      localStorage.setItem(LAST_FOLDER, p.id);
      return p;
    } catch (err) {
      setError(errMsg(err));
    }
  };

  const changeTarget = (t: ChatTarget) => {
    setAlvo(t);
    setModelo({});
    localStorage.setItem(LAST_TARGET, JSON.stringify(t));
  };

  const start = async () => {
    const texto = draft.trim();
    if (!texto || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const proj = project ?? (await pickFolder());
      if (!proj) return;
      localStorage.setItem(LAST_FOLDER, proj.id);
      let chat = await window.cardume.createChat(proj.id, alvo, modelo.modelo);
      if (modelo.esforco) chat = await window.cardume.updateChat(chat.id, { esforco: modelo.esforco });
      await window.cardume.send(chat.id, texto);
      onCreated(chat);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <ViewHeader />
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-6 pb-[12vh]">
        <div className="fade-up flex w-full max-w-[680px] flex-col">
          <h1 className="mb-6 text-center text-[26px] font-semibold leading-8 tracking-tight">O que vamos fazer?</h1>

          <div className="flex flex-col rounded-[24px] border border-white/[0.043] bg-surface px-3 pb-2 pt-3 transition-colors focus-within:border-text-dim focus-within:bg-surface-raised">
            <textarea
              ref={input}
              rows={3}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                const t = e.target;
                t.style.height = 'auto';
                t.style.height = `${Math.min(t.scrollHeight, 280)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void start();
                }
              }}
              placeholder={alvo.tipo === 'workflow' ? `Pedido para o workflow ${alvoNome}` : `Pedido para ${alvoNome}`}
              className="max-h-[280px] min-h-[60px] resize-none bg-transparent px-1 text-md leading-5 text-text outline-none placeholder:text-text-muted"
            />
            <div className="mt-2 flex items-center gap-1">
              <TargetMenu config={config} value={alvo} onChange={changeTarget} side="bottom">
                <button title="Quem trabalha nesta sessão"
                  className="flex h-7 min-w-0 items-center gap-1.5 rounded-full bg-white/[0.06] pl-1 pr-2.5 text-xs font-medium text-text-secondary hover:bg-white/[0.1] hover:text-text data-[state=open]:bg-white/[0.1]">
                  {alvo.tipo === 'workflow'
                    ? <span className="flex size-5 items-center justify-center"><WorkflowIcon className="size-3.5" /></span>
                    : <Avatar name={alvo.tipo === 'direto' ? alvo.motor : alvo.nome} size={20} kind={alvo.tipo === 'direto' ? 'engine' : 'agent'} />}
                  <span className="truncate">{alvoNome}</span>
                  {workflow && <span className="text-text-muted">· {workflow.passos.length} passos</span>}
                  <ChevronDown className="size-3.5 shrink-0 text-text-muted" />
                </button>
              </TargetMenu>
              <div className="ml-auto flex items-center gap-1">
                {motor && alvo.tipo !== 'workflow' && (
                  <ModelPicker
                    variant="pill"
                    motor={motor}
                    value={modelo}
                    fallback={agent ? { modelo: agent.modelo, esforco: agent.esforco } : undefined}
                    onChange={setModelo}
                    onMotorChange={alvo.tipo === 'direto' ? (m, v) => { changeTarget({ tipo: 'direto', motor: m }); setModelo(v); } : undefined}
                  />
                )}
                <button title="Começar (Enter)" disabled={!draft.trim() || busy} onClick={() => void start()}
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-canvas transition-opacity disabled:opacity-35">
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" strokeWidth={2.4} />}
                </button>
              </div>
            </div>
          </div>

          {/* Pasta onde a sessão trabalha */}
          <div className="mt-2.5 flex items-center gap-2 px-2">
            <MenuRoot>
              <MenuTrigger asChild>
                <button title={project?.pasta ?? 'Escolher a pasta'}
                  className="flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-md px-2 text-xs font-medium text-text-secondary hover:bg-surface hover:text-text data-[state=open]:bg-surface">
                  <Folder className="size-3.5 shrink-0" />
                  <span className="truncate">{project ? project.nome : 'Escolher pasta'}</span>
                  {project && <span className="hidden truncate font-normal text-text-dim sm:inline">{shortPath(project.pasta)}</span>}
                  <ChevronDown className="size-3.5 shrink-0 text-text-muted" />
                </button>
              </MenuTrigger>
              <MenuContent align="start" className="w-[320px]">
                {recent.length > 0 && <MenuLabel>Pastas recentes</MenuLabel>}
                {recent.slice(0, 8).map((p) => (
                  <MenuItem key={p.id} icon={<Folder />} checked={p.id === pasta} hint={tail(shortPath(p.pasta), 30)}
                    onSelect={() => { setPasta(p.id); localStorage.setItem(LAST_FOLDER, p.id); }}>
                    {p.nome}
                  </MenuItem>
                ))}
                {recent.length > 0 && <MenuSeparator />}
                <MenuItem icon={<FolderPlus />} onSelect={() => void pickFolder()}>Escolher outra pasta…</MenuItem>
              </MenuContent>
            </MenuRoot>
          </div>

          {error && <p className="mt-3 px-2 text-sm text-danger-text">{error}</p>}
        </div>
      </div>
    </div>
  );
}

function initialTarget(config: Config | null): ChatTarget {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_TARGET) ?? 'null') as ChatTarget | null;
    if (saved && (saved.tipo === 'direto' || !config
      || (saved.tipo === 'agente' && config.agents.some((a) => a.nome === saved.nome))
      || (saved.tipo === 'workflow' && config.workflows.some((w) => w.nome === saved.nome)))) return saved;
  } catch { /* valor velho */ }
  const first = config?.agents[0];
  return first ? { tipo: 'agente', nome: first.nome } : { tipo: 'direto', motor: 'claude' };
}

/** C:\Users\pedro\GitHub\Cardume → ~\GitHub\Cardume */
function shortPath(p: string): string {
  return p.replace(/^[A-Za-z]:\\Users\\[^\\]+/, '~').replace(/^\/(Users|home)\/[^/]+/, '~');
}

function tail(s: string, n: number): string {
  return s.length > n ? `…${s.slice(-(n - 1))}` : s;
}
