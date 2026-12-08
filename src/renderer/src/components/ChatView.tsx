import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, ArrowLeftRight, ArrowUp, Check, ChevronRight, CornerDownLeft, CircleDashed, Copy, FileDiff, FileText, FolderOpen, ImageIcon, GitBranch, Loader2, Paperclip, Plus, RotateCcw, ShieldCheck, SkipForward, Square, Terminal, X } from 'lucide-react';
import { splitMessages, type QueuedMessage, type Staged } from '../../../shared/api';
import { fileName, isImage, splitAttachments, withAttachments } from '../../../shared/attachments';
import type { Chat, ChatTarget, Config, EngineName, FileChange, Message, PauseInfo, PendingApproval, PermissionLevel, Project, Proposal, ToolUse, Workflow } from '../../../shared/api';
import { hideStreamingBlock } from '../../../core/question';
import { PERMISSION_HINT, PERMISSION_LABEL } from '@/lib/permissions';
import { cn, dayLabel, errMsg } from '@/lib/utils';
import { effortLabel } from '@/lib/models';
import { Avatar, colorOf, Tag } from './ui/avatar';
import { agentTitle } from './ui/face';
import { ChatLinks, Markdown, OpenLink } from './Markdown';
import { ENGINE_LABEL } from './EngineDot';
import { ModelPicker, TargetMenu, targetKey } from './Pickers';
import { HeaderTab, TabShape, ViewHeader } from './ViewHeader';

interface Live {
  autor: string;
  modelo?: string;
  esforco?: string;
  permissao?: PermissionLevel;
  passo?: number;
  totalPassos?: number;
  workflow?: string;
  texto: string;
  ferramentas: ToolUse[];
  /** O que o Cardume faz antes do CLI responder (escolher a conta, ler a pasta). */
  status?: string;
}

const GAP_MS = 45 * 60_000;

export function ChatView({ project, chat, config, running, onChatChange, onConfigChange, onNewChat, headerActions }: {
  project?: Project;
  chat: Chat;
  config: Config | null;
  running: boolean;
  onChatChange: () => void;
  onConfigChange: () => Promise<void>;
  onNewChat?: () => void;
  headerActions?: ReactNode;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [live, setLive] = useState<Live | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string>();
  const [current, setCurrent] = useState(chat);
  const [pause, setPause] = useState<PauseInfo>();
  const [approval, setApproval] = useState<PendingApproval | null>(null);
  const [answeringApproval, setAnsweringApproval] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Mensagens enviadas com o agente trabalhando: esperam na fila e saem uma a uma, como no OpenBot.
  const [queue, setQueue] = useState<QueuedMessage[]>([]);
  const [steerable, setSteerable] = useState(false);
  // Arquivos anexados ao próximo envio (já copiados para a pasta de anexos da conversa).
  const [attachments, setAttachments] = useState<Staged[]>([]);
  const [dragging, setDragging] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => setCurrent(chat), [chat]);
  // A fila mora no processo principal: trocar de conversa não perde nada.
  useEffect(() => {
    setAttachments([]);
    setQueue([]);
    void window.cardume.queue(chat.id).then((q) => { setQueue(q.fila); setSteerable(q.agora); }).catch(() => {});
  }, [chat.id]);

  // Teto de permissão desta máquina (relido ao abrir a conversa).
  const [teto, setTeto] = useState<PermissionLevel>();
  // Relê o teto a cada turno: ele pode ter mudado na tela de Contas.
  useEffect(() => { void window.cardume.permissionCeiling().then(setTeto).catch(() => {}); }, [chat.id, running]);

  useEffect(() => {
    void window.cardume.messages(chat.id).then((saved) => {
      const ids = new Set(saved.map((m) => m.id));
      setMessages((current) => [...saved, ...current.filter((m) => !ids.has(m.id))]);
    });
    input.current?.focus();
  }, [chat.id]);

  useEffect(() => {
    let active = true;
    void window.cardume.pause(chat.id).then((value) => { if (active) setPause(value); }).catch(() => {});
    return () => { active = false; };
  }, [chat.id, chat.aguardando, running, messages]);

  useEffect(() => {
    let approvalChanged = false;
    let active = true;
    const off = window.cardume.onRunEvent((ev) => {
      if (ev.chatId !== chat.id) return;
      if (ev.tipo === 'fila') {
        setQueue(ev.fila);
        setSteerable(ev.agora);
      } else if (ev.tipo === 'inicio') {
        setLive({ autor: ev.autor, modelo: ev.modelo, esforco: ev.esforco, permissao: ev.permissao, passo: ev.passo, totalPassos: ev.totalPassos, workflow: ev.workflow, texto: '', ferramentas: [] });
      } else if (ev.tipo === 'status') {
        setLive((l) => (l ? { ...l, status: ev.texto || undefined } : l));
      } else if (ev.tipo === 'texto') {
        setLive((l) => (l ? { ...l, texto: l.texto + ev.texto } : l));
      } else if (ev.tipo === 'ferramenta') {
        setLive((l) => {
          if (!l) return l;
          const ferramentas = [...l.ferramentas];
          ferramentas[ev.indice] = ev.ferramenta;
          return { ...l, ferramentas };
        });
      } else if (ev.tipo === 'approval') {
        approvalChanged = true;
        setApproval(ev.pedido);
      } else if (ev.tipo === 'mensagem') {
        setMessages((m) => (m.some((x) => x.id === ev.mensagem.id) ? m : [...m, ev.mensagem]));
        // Avisos (troca de conta, passo pulado) chegam no meio do turno e não encerram o que está ao vivo.
        if (ev.mensagem.papel === 'assistant' || ev.mensagem.papel === 'error') setLive(null);
      } else if (ev.tipo === 'fim') {
        approvalChanged = true;
        setApproval(null);
        setLive(null);
      }
    });
    // Reabrir a conversa no meio de um turno: o que já aconteceu vem do processo principal.
    void window.cardume.liveState(chat.id).then((s) => { if (s) setLive((l) => l ?? s); }).catch(() => {});
    void window.cardume.pendingApproval(chat.id).then((p) => { if (active && !approvalChanged) setApproval(p); }).catch(() => {});
    return () => { active = false; off(); };
  }, [chat.id]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, live]);

  const standalone = !!chat.repoAgente;
  const alvo = current.alvo;
  const agent = alvo.tipo === 'agente' ? config?.agents.find((a) => a.nome === alvo.nome) : undefined;
  const workflow = pause?.workflow?.definicao ?? (alvo.tipo === 'workflow' ? config?.workflows.find((w) => w.nome === alvo.nome) : undefined);
  const motor: EngineName | undefined = 'motor' in alvo ? alvo.motor : agent?.motor;
  const alvoNome = alvo.tipo === 'planejar' ? 'Planejar' : alvo.tipo === 'direto' ? ENGINE_LABEL[alvo.motor] : alvo.tipo === 'agente' ? agentTitle(alvo.nome) : alvo.nome;
  const missing = !!config && ((alvo.tipo === 'agente' && !agent) || (alvo.tipo === 'workflow' && !workflow));
  const motorOf = (autor?: string): EngineName | undefined =>
    config?.agents.find((a) => a.nome === autor)?.motor ?? (autor === 'claude' || autor === 'codex' ? autor : undefined);

  const update = async (patch: Partial<Pick<Chat, 'alvo' | 'modelo' | 'esforco'>>) => {
    try {
      const changed = patch.alvo && targetKey(patch.alvo) !== targetKey(alvo);
      if (changed && pause && !confirm('Trocar quem responde e descartar a pergunta pendente?')) return;
      setCurrent(await window.cardume.updateChat(chat.id, patch, changed ? pause?.mensagemId : undefined));
      if (changed) setPause(undefined);
      onChatChange();
    } catch (err) {
      setError(errMsg(err));
    }
  };

  // Ao trocar de agente, modelo e esforço voltam aos do agente; no modo direto do mesmo motor, ficam.
  const changeTarget = (t: ChatTarget) => {
    if (targetKey(t) !== targetKey(alvo)) void update({ alvo: t, modelo: undefined, esforco: undefined });
  };

  const attach = async (stage: () => Promise<Staged | Staged[]>) => {
    setError(undefined);
    try {
      const novos = [await stage()].flat();
      setAttachments((atuais) => [...atuais, ...novos.filter((n) => !atuais.some((a) => a.caminho === n.caminho))]);
      input.current?.focus();
    } catch (err) {
      setError(errMsg(err));
    }
  };

  /** Arquivos arrastados ou colados: os que têm caminho no disco são copiados; prints colados são gravados. */
  const attachFiles = (files: File[]) => {
    if (!files.length) return;
    const comCaminho = files.map((f) => window.cardume.pathForFile(f)).filter(Boolean);
    if (comCaminho.length) void attach(() => window.cardume.stageAttachments(chat.id, comCaminho));
    for (const f of files.filter((f) => !window.cardume.pathForFile(f))) {
      const nome = f.name && f.name !== 'image.png' ? f.name : `imagem-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}.png`;
      void attach(async () => window.cardume.stageAttachmentData(chat.id, nome, await f.arrayBuffer()));
    }
  };

  // `value` explícito (resposta de um botão da pergunta) não leva os anexos do rascunho.
  const send = async (value?: string) => {
    const texto = (value ?? draft).trim();
    const anexos = value === undefined ? attachments : [];
    if ((!texto && !anexos.length) || submitting || (missing && !pause)) return;
    setError(undefined);
    setSubmitting(true);
    stick.current = true;
    try {
      await window.cardume.send(chat.id, withAttachments(texto || 'Veja os arquivos anexados.', anexos.map((a) => a.caminho)));
      if (value === undefined) { setDraft(''); setAttachments([]); }
      if (input.current) input.current.style.height = 'auto';
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSubmitting(false);
    }
  };

  const steerNow = async (id: string) => {
    stick.current = true;
    try {
      if (!(await window.cardume.steerNow(chat.id, id))) setError('Agora não dá para mandar no meio do turno: a mensagem sai quando ele terminar.');
    } catch (err) {
      setError(errMsg(err));
    }
  };

  const rerun = (passo: number) => {
    if (pause && !confirm('Refazer o passo e descartar a pergunta pendente?')) return;
    setError(undefined);
    stick.current = true;
    void window.cardume.rerun(chat.id, passo, pause?.mensagemId).catch((err) => setError(errMsg(err)));
  };

  const discard = async () => {
    try {
      await window.cardume.discardPause(chat.id);
      setPause(undefined);
      onChatChange();
    } catch (err) {
      setError(errMsg(err));
    }
  };

  const useProposal = async (id: string, resumo: string) => {
    setSubmitting(true);
    setError(undefined);
    try {
      setCurrent(await window.cardume.confirmProposal(chat.id, id, resumo));
      onChatChange();
      await onConfigChange();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSubmitting(false);
    }
  };

  const answerApproval = async (id: string, approved: boolean) => {
    setAnsweringApproval(true);
    try {
      if (!await window.cardume.answerApproval(chat.id, id, approved)) {
        setApproval((current) => current?.id === id ? null : current);
      }
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setAnsweringApproval(false);
    }
  };

  const avatarFor = (t: ChatTarget, size: number, live?: boolean) =>
    t.tipo === 'workflow' && workflow?.passos[0]
      ? <Avatar name={workflow.passos[0].agente} size={size} live={live} follow={live} />
      : <Avatar name={'motor' in t ? t.motor : t.nome} size={size} kind={t.tipo === 'workflow' ? 'workflow' : 'motor' in t ? 'engine' : 'agent'} live={live} follow={live} />;

  // A bolha do usuário segue a cor do agente (a "cor do chat").
  // Quem normalmente responde nesta conversa (sem rótulo de autor nas bolhas dele).
  const soloAuthor = alvo.tipo === 'agente' ? alvo.nome : alvo.tipo === 'planejar' ? 'Planejar' : undefined;
  const tabSub = alvo.tipo === 'agente'
    ? (agent ? (agent.instrucoes.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '').slice(0, 28) || ENGINE_LABEL[agent.motor]) : 'não existe')
    : alvo.tipo === 'workflow' ? `${workflow?.passos.length ?? 0} passos` : alvo.tipo === 'planejar' ? ENGINE_LABEL[alvo.motor] : 'direto';

  const chatColor = alvo.tipo === 'agente' ? colorOf(alvo.nome) : alvo.tipo === 'workflow' ? colorOf(workflow?.passos[0]?.agente ?? alvo.nome) : '#f0f0f0';

  return (
    <ChatLinks.Provider value={chat.id}>
    <div className="relative flex h-full flex-col"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={(e) => {
        setDragging(false);
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        attachFiles([...e.dataTransfer.files]);
      }}>
      {dragging && (
        <div className="pointer-events-none absolute inset-1.5 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-text-dim bg-canvas/85 text-sm text-text-secondary">
          <Paperclip className="mr-2 size-4" /> Solte para anexar
        </div>
      )}
      <ViewHeader>
        {/* Aba da conversa: encaixa no cartão de baixo, como uma aba de navegador. */}
        {standalone ? <HeaderTab title={alvoNome} sub={chat.titulo} icon={avatarFor(alvo, 18)} /> : <TabShape>
          <TargetMenu config={config} value={alvo} onChange={changeTarget}>
            <button disabled={running} title="Quem responde"
              className="no-drag flex h-7 min-w-0 items-center gap-1.5 rounded-md pl-1.5 pr-2 text-xs leading-[18px] disabled:opacity-60">
              {avatarFor(alvo, 18)}
              <span className="truncate text-text">{alvoNome}</span>
              <span className="truncate text-text-muted">· {tabSub}</span>
            </button>
          </TargetMenu>
        </TabShape>}
        {onNewChat && (
          <button title="Nova conversa" onClick={onNewChat} disabled={running}
            className="no-drag ml-[3px] flex size-7 shrink-0 items-center justify-center rounded-sm text-text-muted hover:bg-surface-hover hover:text-text disabled:opacity-50">
            <Plus className="size-4" />
          </button>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          {alvo.tipo !== 'workflow' && motor && (
            <ModelPicker
              variant="pill"
              motor={motor}
              value={{ modelo: current.modelo, esforco: current.esforco }}
              fallback={agent ? { modelo: agent.modelo, esforco: agent.esforco } : undefined}
              disabled={running || !!pause}
              onChange={(v) => void update({ modelo: v.modelo, esforco: v.esforco })}
              onMotorChange={'motor' in alvo ? (m, v) => void update({ alvo: { tipo: alvo.tipo, motor: m }, modelo: v.modelo, esforco: v.esforco }) : undefined}
            />
          )}
          {alvo.tipo === 'workflow' && workflow && (
            <span className="flex items-center gap-1 px-2 text-xs text-text-secondary">
              {workflow.passos.map((p, i) => (
                <Fragment key={i}>{i > 0 && <ChevronRight className="size-3 text-text-dim" />}<span className="flex items-center gap-1"><Avatar name={p.agente} size={18} />{agentTitle(p.agente)}</span></Fragment>
              ))}
            </span>
          )}
          {teto && alvo.tipo !== 'workflow' && (() => {
            const nivel = alvo.tipo === 'planejar' ? 'leitura' : teto;
            return (
              <span title={`Permissão: ${PERMISSION_LABEL[nivel]}. ${PERMISSION_HINT[nivel]}`}
                className={cn('no-drag flex h-7 items-center gap-1 rounded-md px-2 text-xs', nivel === 'total' ? 'text-warning' : 'text-text-muted')}>
                <ShieldCheck className="size-4 shrink-0" />{PERMISSION_LABEL[nivel]}
              </span>
            );
          })()}
          {project && <button title={`Os agentes rodam em ${project.pasta}`} onClick={() => void window.cardume.openPath(project.pasta)}
            className="no-drag flex h-7 max-w-[200px] items-center gap-1.5 rounded-md px-2 text-xs text-text-muted hover:bg-surface-hover hover:text-text">
            <FolderOpen className="size-4 shrink-0" />
            <span className="truncate">{project.nome}</span>
          </button>}
          {headerActions}
        </div>
      </ViewHeader>

      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto px-3 pb-6"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        <div className="flex flex-col">
          {!messages.length && !live && (
            <ChatIntro avatar={avatarFor(alvo, 88, true)} nome={alvoNome} alvo={alvo}
              desc={agent?.instrucoes ?? workflow?.descricao} skills={agent?.skills} passos={workflow?.passos.map((p) => p.agente)} />
          )}
          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const showDate = !prev || m.criadoEm - prev.criadoEm > GAP_MS;
            // Como no OpenBot: na conversa com um agente só, a bolha fala sozinha. O nome aparece em
            // workflows (cada passo é um agente) ou quando quem responde muda no meio da conversa.
            const showAuthor = m.papel !== 'user' && (!!m.passo || (prev?.papel !== 'user' && prev?.autor !== m.autor) || m.autor !== soloAuthor);
            return (
              <Fragment key={m.id}>
                {showDate && <DateSep ts={m.criadoEm} />}
                <MessageView m={m} motor={motorOf(m.autor)} showAuthor={showAuthor} chatColor={chatColor} projetoId={project?.id} />
                {m.pergunta && <QuestionCard message={m} active={pause?.mensagemId === m.id && !running && !submitting} onAnswer={(option) => void send(option)} />}
                {m.proposta && <ProposalCard proposta={m.proposta} active={alvo.tipo === 'planejar' && i === messages.length - 1 && !pause}
                  busy={running || submitting} onUse={(resumo) => void useProposal(m.id, resumo)} />}
              </Fragment>
            );
          })}
          {live && <LiveView live={live} showAuthor={!!live.passo || live.autor !== soloAuthor} planner={alvo.tipo === 'planejar'} structured={alvo.tipo !== 'direto'} />}
          {running && !live && <Working text="Preparando…" />}
        </div>
      </div>

      <div className="shrink-0 px-1.5 pb-1.5">
        <div>
          {error && <Notice tone="danger">{error}</Notice>}
          {approval && <ApprovalCard pedido={approval} busy={answeringApproval} onAnswer={(approved) => void answerApproval(approval.id, approved)} />}
          {workflow && <WorkflowProgress workflow={workflow} messages={messages} live={live} running={running} pausedStep={pause?.workflow?.passo}
            onStop={() => void window.cardume.cancel(chat.id)}
            onRerun={rerun} onEnd={() => void discard()} />}
          {missing && !pause && <Notice tone="warning">“{alvoNome}” não existe mais no repositório da equipe.{!standalone && ' Escolha outro no botão +.'}</Notice>}
          {!!queue.length && (
            <ul className="mb-2 space-y-1">
              {queue.map((q) => (
                <li key={q.id} className="flex items-center gap-2 rounded-lg bg-surface px-3 py-1.5 text-sm text-text-secondary">
                  <span className="shrink-0 text-xs text-text-muted">Na fila</span>
                  <span className="min-w-0 flex-1 truncate" title={q.texto}>{queued(q.texto)}</span>
                  <button onClick={() => void steerNow(q.id)} disabled={running && !steerable}
                    title={!running ? 'Enviar' : steerable ? 'O agente lê no meio do que está fazendo' : 'Este turno não aceita mensagem no meio: sai quando ele terminar'}
                    className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-text-muted hover:bg-white/[0.06] hover:text-text disabled:opacity-40 disabled:hover:bg-transparent">
                    <CornerDownLeft className="size-3" />{running ? 'Enviar agora' : 'Enviar'}
                  </button>
                  <button title="Tirar da fila" onClick={() => void window.cardume.unqueue(chat.id, q.id)} className="shrink-0 text-text-muted hover:text-text"><X className="size-3.5" /></button>
                </li>
              ))}
            </ul>
          )}
          {!!attachments.length && (
            <ul className="mb-2 flex flex-wrap gap-1.5 px-1">
              {attachments.map((a) => <li key={a.caminho}><FileChip caminho={a.caminho} onRemove={() => setAttachments((l) => l.filter((x) => x.caminho !== a.caminho))} /></li>)}
            </ul>
          )}
          <div className="flex items-end gap-2 rounded-[24px] border border-white/[0.043] bg-surface px-2.5 py-2 transition-colors focus-within:border-text-dim focus-within:bg-surface-raised">
            {!standalone && <TargetMenu config={config} value={alvo} onChange={changeTarget} side="top">
              <button disabled={running} title="Quem responde"
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-text-muted hover:bg-white/[0.1] hover:text-text disabled:opacity-50">
                <Plus className="size-4" />
              </button>
            </TargetMenu>}
            <button title="Anexar arquivos" onClick={() => void attach(() => window.cardume.pickAttachments(chat.id))}
              className="flex size-7 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-white/[0.08] hover:text-text">
              <Paperclip className="size-4" />
            </button>
            <textarea
              ref={input}
              rows={1}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                const t = e.target;
                t.style.height = 'auto';
                t.style.height = `${Math.min(t.scrollHeight, 240)}px`;
              }}
              onPaste={(e) => {
                const files = [...e.clipboardData.files];
                if (!files.length) return;
                e.preventDefault();
                attachFiles(files);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder={pause ? 'Responda à pergunta' : alvo.tipo === 'planejar' ? 'Descreva a tarefa' : alvo.tipo === 'workflow' ? `Pedido para o workflow ${alvoNome}` : `Mensagem para ${alvoNome}`}
              className="max-h-[240px] min-h-7 flex-1 resize-none bg-transparent py-1 text-md leading-5 text-text outline-none placeholder:text-text-muted"
            />
            {running && (!!draft.trim() || !!attachments.length) && (
              <button title="Colocar na fila (Enter)" onClick={() => void send()}
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/[0.1] text-text hover:bg-white/[0.16]">
                <ArrowUp className="size-4" strokeWidth={2.4} />
              </button>
            )}
            {running ? (
              <button title="Parar" onClick={() => void window.cardume.cancel(chat.id)}
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white text-canvas">
                <Square className="size-2.5 fill-current" />
              </button>
            ) : (
              <button title="Enviar (Enter)" disabled={(!draft.trim() && !attachments.length) || submitting || (missing && !pause)} onClick={() => void send()}
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white text-canvas transition-opacity disabled:opacity-35">
                <ArrowUp className="size-4" strokeWidth={2.4} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
    </ChatLinks.Provider>
  );
}

/** Texto da mensagem sem a lista de anexos, com a contagem deles. */
function queued(texto: string): string {
  const { texto: t, anexos } = splitAttachments(texto);
  return anexos.length ? `${t} (${anexos.length} ${anexos.length === 1 ? 'anexo' : 'anexos'})` : t;
}

/** Ficha de um arquivo anexado: no rascunho tem o X; na bolha, clicar abre o arquivo. */
function FileChip({ caminho, onRemove, onBubble }: { caminho: string; onRemove?: () => void; onBubble?: boolean }) {
  const Icon = isImage(caminho) ? ImageIcon : FileText;
  const nome = fileName(caminho);
  return (
    <span className={cn('flex max-w-[260px] items-center gap-1.5 rounded-lg py-1 pl-2 text-xs', onRemove ? 'bg-surface pr-1 text-text-secondary' : 'bg-black/10 pr-2')}>
      <Icon className="size-3.5 shrink-0" />
      {onBubble
        ? <OpenLink alvo={caminho} className="truncate underline-offset-2 hover:underline" title={caminho}>{nome}</OpenLink>
        : <span className="truncate" title={caminho}>{nome}</span>}
      {onRemove && <button title="Tirar" onClick={onRemove} className="flex size-4 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-white/[0.1] hover:text-text"><X className="size-3" /></button>}
    </span>
  );
}

function DateSep({ ts }: { ts: number }) {
  return <div className="pb-1 pt-4 text-center text-xs text-text-muted">{dayLabel(ts)}</div>;
}

function Notice({ tone, children }: { tone: 'danger' | 'warning'; children: ReactNode }) {
  return (
    <div className={cn('mb-2 flex items-start gap-2 rounded-lg px-3 py-2 text-sm', tone === 'danger' ? 'bg-danger/12 text-danger-text' : 'bg-warning/12 text-warning')}>
      <AlertCircle className="mt-px size-4 shrink-0" />
      <span className="selectable min-w-0">{children}</span>
    </div>
  );
}

export function ChatIntro({ avatar, nome, alvo, desc, skills, passos }: {
  avatar: ReactNode; nome: string; alvo: ChatTarget; desc?: string; skills?: string[]; passos?: string[];
}) {
  return (
    <div className="fade-up mx-auto mb-6 mt-[14vh] flex max-w-md flex-col items-center text-center">
      {avatar}
      <h2 className="mt-4 text-xl font-semibold">{nome}</h2>
      <p className="mt-1.5 line-clamp-3 text-sm text-text-muted">
        {alvo.tipo === 'agente' && (desc?.split('\n').find((l) => l.trim()) || 'Agente sem instruções.')}
        {alvo.tipo === 'workflow' && (desc || 'Os passos rodam em fila. Cada um recebe o seu pedido e o que os anteriores responderam.')}
        {alvo.tipo === 'direto' && 'Sem instruções de agente: só o CLI, na pasta do projeto.'}
        {alvo.tipo === 'planejar' && 'Descreva a tarefa para escolher ou criar um workflow.'}
      </p>
      {!!skills?.length && <div className="mt-3 flex flex-wrap justify-center gap-1">{skills.map((s) => <Tag key={s}>{s}</Tag>)}</div>}
      {!!passos?.length && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 text-sm">
          {passos.map((p, i) => (
            <Fragment key={i}>
              {i > 0 && <ChevronRight className="size-3.5 text-text-dim" />}
              <span className="flex items-center gap-1.5 rounded-full bg-surface py-1 pl-1 pr-2.5"><Avatar name={p} size={22} />{p}</span>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

function Author({ autor, motor, passo, totalPassos, workflow, modelo, esforco, permissao, busy }: {
  autor?: string; motor?: EngineName; passo?: number; totalPassos?: number; workflow?: string; modelo?: string; esforco?: string; permissao?: PermissionLevel; busy?: boolean;
}) {
  const engine = autor === 'claude' || autor === 'codex';
  const nome = engine ? ENGINE_LABEL[autor] : autor ? agentTitle(autor) : 'Cardume';
  return (
    <div className="mb-1.5 mt-3 flex items-center gap-2 pl-1">
      {autor && <Avatar name={autor} size={24} kind={engine ? 'engine' : 'agent'} state={busy ? 'working' : 'idle'} />}
      <span className="text-sm font-semibold">{nome}</span>
      {passo && <Tag>{workflow ? `${workflow} · ` : ''}passo {passo}/{totalPassos}</Tag>}
      {(modelo || esforco) && <span className="text-xs text-text-muted">{[modelo, esforco && effortLabel(esforco)].filter(Boolean).join(' · ')}</span>}
      {!modelo && motor && !engine && <span className="text-xs text-text-dim">{ENGINE_LABEL[motor]}</span>}
      {permissao && permissao !== 'editar' && (
        <span title={PERMISSION_HINT[permissao]}
          className={cn('flex items-center gap-1 text-xs', permissao === 'total' ? 'text-warning' : 'text-text-muted')}>
          <ShieldCheck className="size-3.5" />{PERMISSION_LABEL[permissao]}
        </span>
      )}
      {busy && <Loader2 className="size-3.5 animate-spin text-text-muted" />}
    </div>
  );
}

function MessageView({ m, motor, showAuthor, chatColor, projetoId }: { m: Message; motor?: EngineName; showAuthor: boolean; chatColor: string; projetoId?: string }) {
  if (m.papel === 'info') {
    const Icon = m.evento === 'conta' ? ArrowLeftRight : m.evento === 'refazer' ? RotateCcw : m.evento === 'pulado' ? SkipForward : GitBranch;
    return (
      <div className="fade-up my-2 flex items-center gap-2 pl-1 text-xs text-text-muted">
        <Icon className="size-3.5 shrink-0 text-warning" />
        {m.autor && <Avatar name={m.autor} size={18} />}
        <span className="selectable min-w-0"><InlineCode text={m.texto} /></span>
      </div>
    );
  }
  if (m.papel === 'user') {
    const { texto, anexos } = splitAttachments(m.texto);
    return (
      <div className="fade-up my-1.5 flex justify-end">
        <div className="selectable max-w-[min(80%,720px)] whitespace-pre-wrap rounded-bubble px-3 py-2 text-md leading-5"
          style={{ background: chatColor, color: '#141414' }}>
          {texto}
          {!!anexos.length && (
            <ul className={cn('flex flex-wrap gap-1.5', texto && 'mt-2')}>
              {anexos.map((a) => <li key={a}><FileChip caminho={a} onBubble /></li>)}
            </ul>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="fade-up my-1.5 flex flex-col items-start">
      {showAuthor && <Author {...m} motor={motor} />}
      {!!m.ferramentas?.length && <Tools tools={m.ferramentas} />}
      {m.papel === 'error' ? (
        <div className="selectable flex max-w-[min(100%,720px)] items-start gap-2 whitespace-pre-wrap rounded-bubble bg-danger/12 px-3 py-2 text-sm text-danger-text">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">{m.texto}</span>
        </div>
      ) : (
        (m.texto || (!m.pergunta && !m.proposta)) && (splitMessages(m.texto).length ? splitMessages(m.texto) : ['']).map((parte, i) => (
          <div key={i} className={cn('group/msg relative max-w-[min(100%,max(720px,70%),1200px)]', i > 0 && 'mt-2')}>
            <div className="rounded-bubble bg-surface px-3 py-2" title={[m.modelo, m.esforco && effortLabel(m.esforco)].filter(Boolean).join(' · ') || undefined}>
              {parte ? <Markdown text={parte} /> : <span className="text-sm italic text-text-muted">(sem texto)</span>}
            </div>
            {!!parte && <CopyButton text={parte} />}
          </div>
        ))
      )}
      {m.respostas && <Answers values={m.respostas} />}
      {projetoId && !!m.arquivos?.length && <Files files={m.arquivos} projetoId={projetoId} />}
    </div>
  );
}

function ApprovalCard({ pedido, busy, onAnswer }: { pedido: PendingApproval; busy: boolean; onAnswer: (approved: boolean) => void }) {
  return (
    <section aria-label="Aprovação de comando" className="mb-2 rounded-lg border border-warning/50 bg-surface px-3 py-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-warning">
        <ShieldCheck className="size-4" /> Aprovar comando
      </h3>
      <pre className="selectable my-2 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-md bg-canvas p-2 text-xs text-text">{pedido.comando}</pre>
      <p className="selectable break-all text-xs text-text-muted">{pedido.pasta}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-text-muted">O pedido expira em até 2 minutos.</p>
        <div className="flex gap-2">
          <button disabled={busy} onClick={() => onAnswer(false)} className="rounded-md border border-border-strong px-3 py-1 text-sm hover:bg-surface-hover disabled:opacity-50">Negar</button>
          <button disabled={busy} onClick={() => onAnswer(true)} className="rounded-md bg-white px-3 py-1 text-sm font-medium text-canvas disabled:opacity-50">Aprovar</button>
        </div>
      </div>
    </section>
  );
}

function QuestionCard({ message, active, onAnswer }: { message: Message; active: boolean; onAnswer: (option: string) => void }) {
  const question = message.pergunta!;
  return (
    <section className="my-2 w-full max-w-[720px] rounded-lg border border-border-strong bg-surface p-3">
      <p className="selectable whitespace-pre-wrap text-sm font-medium">{question.pergunta}</p>
      {active && (message.permissao === 'leitura' || message.permissao === 'editar') && (
        <p className="mt-2 text-xs text-text-muted">A resposta mantém a permissão de {PERMISSION_LABEL[message.permissao].toLowerCase()}. Comandos como <code>gh pr create</code> exigem permissão para rodar comandos.</p>
      )}
      {!!question.opcoes?.length && <div className="mt-2 flex flex-wrap gap-2">
        {question.opcoes.map((option, i) => (
          <button key={i} disabled={!active} onClick={() => onAnswer(option)}
            className="rounded-md border border-border-strong px-2.5 py-1 text-sm hover:bg-surface-hover disabled:opacity-50">{option}</button>
        ))}
      </div>}
    </section>
  );
}

function ProposalCard({ proposta, active, busy, onUse }: { proposta: Proposal; active: boolean; busy: boolean; onUse: (resumo: string) => void }) {
  const [resumo, setResumo] = useState(proposta.resumo);
  return (
    <section className="my-2 w-full max-w-[720px] rounded-lg border border-border-strong bg-surface p-3">
      <h3 className="text-sm font-semibold">{proposta.workflow.nome}</h3>
      <ol className="my-2 list-decimal space-y-1 pl-5 text-sm text-text-secondary">
        {proposta.workflow.passos.map((passo, i) => (
          <li key={i}><span className="font-medium">{agentTitle(passo.agente)}</span>{passo.instrucao && <p className="whitespace-pre-wrap text-xs text-text-muted">{passo.instrucao}</p>}</li>
        ))}
      </ol>
      {active ? <>
        <label className="block text-xs text-text-muted">
          Resumo da tarefa
          <textarea rows={3} value={resumo} onChange={(e) => setResumo(e.target.value)} disabled={busy}
            className="mt-1 w-full rounded-md border border-border-strong bg-canvas p-2 text-sm text-text" />
        </label>
        <button onClick={() => onUse(resumo)} disabled={busy || !resumo.trim()}
          className="mt-2 rounded-md bg-white px-3 py-1.5 text-sm font-medium text-canvas disabled:opacity-50">
          {proposta.tipo === 'novo' ? 'Criar e usar' : 'Usar este'}
        </button>
      </> : <p className="selectable whitespace-pre-wrap text-sm text-text-muted">{proposta.resumo}</p>}
    </section>
  );
}

/** O que o agente mexeu no turno: resumo +/- e, ao clicar num arquivo, o diff em relação ao último commit. */
function Files({ files, projetoId }: { files: FileChange[]; projetoId: string }) {
  const [open, setOpen] = useState(false);
  const [diff, setDiff] = useState<{ caminho: string; texto?: string; erro?: string }>();
  const soma = (k: 'mais' | 'menos') => files.reduce((n, f) => n + (f[k] ?? 0), 0);
  const show = async (caminho: string) => {
    if (diff?.caminho === caminho) return setDiff(undefined);
    setDiff({ caminho });
    try {
      setDiff({ caminho, texto: await window.cardume.fileDiff(projetoId, caminho) });
    } catch (err) {
      setDiff({ caminho, erro: errMsg(err) });
    }
  };
  return (
    <div className="mt-1.5 w-full max-w-[720px] pl-1">
      <button onClick={() => setOpen(!open)} className="flex max-w-full items-center gap-2 text-sm text-text-secondary hover:text-text">
        <FileDiff className="size-3.5 shrink-0 text-text-muted" />
        <span className="shrink-0 font-semibold">{files.length} {files.length === 1 ? 'arquivo alterado' : 'arquivos alterados'}</span>
        <span className="font-mono text-xs text-success">+{soma('mais')}</span>
        <span className="font-mono text-xs text-danger-text">−{soma('menos')}</span>
        <ChevronRight className={cn('size-3.5 shrink-0 text-text-muted transition-transform', open && 'rotate-90')} />
      </button>
      {open && (
        <ul className="mt-1.5 max-h-[420px] overflow-y-auto rounded-lg border border-border bg-frame/60 py-1">
          {files.map((f) => (
            <li key={f.caminho}>
              <button onClick={() => void show(f.caminho)} title="Ver o diff"
                className="flex w-full min-w-0 items-center gap-2 px-3 py-1 text-left font-mono text-xs leading-[18px] hover:bg-surface-hover">
                <span className={cn('w-3 shrink-0 font-semibold', f.status === 'A' ? 'text-success' : f.status === 'D' ? 'text-danger-text' : 'text-warning')}>{f.status}</span>
                <span className="selectable min-w-0 flex-1 truncate text-text-secondary">{f.caminho}</span>
                {f.mais !== undefined && <span className="text-success">+{f.mais}</span>}
                {f.menos !== undefined && <span className="text-danger-text">−{f.menos}</span>}
              </button>
              {diff?.caminho === f.caminho && (
                <div className="mx-2 mb-1.5 overflow-hidden rounded-md border border-border bg-canvas">
                  {diff.erro ? <p className="px-3 py-2 text-xs text-danger-text">{diff.erro}</p>
                    : diff.texto === undefined ? <p className="px-3 py-2 text-xs text-text-muted">Carregando…</p>
                    : <DiffText text={diff.texto} />}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DiffText({ text }: { text: string }) {
  const lines = text.split('\n').filter((l) => !/^(diff --git|index |--- |\+\+\+ )/.test(l));
  if (!lines.some((l) => l.trim())) return <p className="px-3 py-2 text-xs text-text-muted">Sem diferença em relação ao último commit.</p>;
  return (
    <pre className="selectable max-h-80 overflow-auto py-1 font-mono text-[11px] leading-4">
      {lines.slice(0, 2_000).map((l, i) => (
        <div key={i} className={cn('whitespace-pre px-3',
          l.startsWith('+') ? 'bg-success/10 text-success' : l.startsWith('-') ? 'bg-danger/10 text-danger-text' : l.startsWith('@@') ? 'text-accent-text' : 'text-text-muted')}>
          {l || ' '}
        </div>
      ))}
    </pre>
  );
}

type StepState = 'pendente' | 'rodando' | 'feito' | 'pulado' | 'erro' | 'parado' | 'aguardando';

/** Estado de cada passo no último pedido do workflow (refazer zera os passos dali em diante). */
function stepStates(workflow: Workflow, messages: Message[], live: { passo?: number; workflow?: string } | null, pausedStep?: number): StepState[] {
  const states: StepState[] = workflow.passos.map(() => 'pendente');
  const ultimo = messages.findLastIndex((m) => m.papel === 'user' && !m.respostaPara);
  if (ultimo < 0 && !live) return states;
  for (const m of messages.slice(ultimo + 1)) {
    if (m.workflow !== workflow.nome || !m.passo || m.passo > states.length) continue;
    const i = m.passo - 1;
    if (m.evento === 'refazer') states.fill('pendente', i);
    else if (m.evento === 'pulado') states[i] = 'pulado';
    else if (m.evento === 'encerrado') states[i] = 'parado';
    else if (m.papel === 'error') states[i] = 'erro';
    else if (m.papel === 'assistant' && !m.pergunta) states[i] = /_\(interrompido\)_$/.test(m.texto) ? 'parado' : 'feito';
  }
  if (pausedStep && pausedStep <= states.length) states[pausedStep - 1] = 'aguardando';
  if (live?.passo && live.workflow === workflow.nome && live.passo <= states.length) states[live.passo - 1] = 'rodando';
  return states;
}

const STEP_LABEL: Record<StepState, string> = { pendente: 'na fila', rodando: 'rodando', feito: 'feito', pulado: 'pulado', erro: 'falhou', parado: 'parado', aguardando: 'aguardando você' };

function WorkflowProgress({ workflow, messages, live, running, pausedStep, onStop, onEnd, onRerun }: {
  workflow: Workflow; messages: Message[]; live: Live | null; running: boolean; pausedStep?: number; onStop: () => void; onEnd: () => void; onRerun: (passo: number) => void;
}) {
  const states = stepStates(workflow, messages, live, pausedStep);
  const started = messages.some((m) => m.papel === 'user');
  if (!started || (!running && states.every((s) => s === 'pendente'))) return null;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface/60 px-2 py-1.5">
      {workflow.passos.map((p, i) => {
        const st = states[i]!;
        return (
          <Fragment key={i}>
            {i > 0 && <ChevronRight className="size-3 shrink-0 text-text-dim" />}
            <span className={cn('group/step flex items-center gap-1 rounded-full py-0.5 pl-0.5 pr-1.5 text-xs',
              st === 'rodando' ? 'bg-white/[0.08] text-text' : st === 'feito' ? 'text-text-secondary' : 'text-text-muted')}
              title={`Passo ${i + 1}: ${agentTitle(p.agente)} · ${STEP_LABEL[st]}`}>
              <StepIcon st={st} />
              <span className={cn(st === 'pulado' && 'line-through')}>{agentTitle(p.agente)}</span>
              {st === 'aguardando' && <span className="text-warning">Aguardando você</span>}
              {!running && started && (
                <button onClick={() => onRerun(i + 1)} title={`Refazer a partir do passo ${i + 1}`}
                  className="ml-0.5 hidden size-4 items-center justify-center rounded-full text-text-muted hover:bg-white/[0.1] hover:text-text group-hover/step:flex">
                  <RotateCcw className="size-3" />
                </button>
              )}
            </span>
          </Fragment>
        );
      })}
      {running && (
        <button onClick={onStop} title="Parar o workflow" className="ml-auto flex h-6 items-center gap-1 rounded-full px-2 text-xs text-text-muted hover:bg-surface-hover hover:text-text">
          <Square className="size-2.5 fill-current" /> Parar
        </button>
      )}
      {!running && pausedStep && (
        <button onClick={onEnd} className="ml-auto rounded-full px-2 py-1 text-xs text-text-muted hover:bg-surface-hover hover:text-text">Encerrar workflow</button>
      )}
    </div>
  );
}

function StepIcon({ st }: { st: StepState }) {
  if (st === 'rodando') return <Loader2 className="size-3.5 animate-spin text-accent-text" />;
  if (st === 'feito') return <Check className="size-3.5 text-success" />;
  if (st === 'pulado') return <SkipForward className="size-3.5 text-text-dim" />;
  if (st === 'erro') return <AlertCircle className="size-3.5 text-danger-text" />;
  if (st === 'parado') return <X className="size-3.5 text-warning" />;
  if (st === 'aguardando') return <AlertCircle className="size-3.5 text-warning" />;
  return <CircleDashed className="size-3.5 text-text-dim" />;
}

/** Respostas estruturadas de um passo de workflow, como fichas abaixo da bolha. */
function Answers({ values }: { values: Record<string, string | number | boolean> }) {
  return (
    <div className="mt-1.5 flex max-w-[720px] flex-wrap gap-1 pl-1">
      {Object.entries(values).map(([k, v]) => (
        <span key={k} className="flex max-w-[320px] items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px]">
          <span className="font-mono text-text-muted">{k}</span>
          <span className={cn('truncate', v === true ? 'text-success' : v === false ? 'text-text-dim' : 'text-text-secondary')} title={String(v)}>
            {v === true ? 'sim' : v === false ? 'não' : String(v)}
          </span>
        </span>
      ))}
    </div>
  );
}

/** Texto com `código` em fonte mono (avisos do Cardume). */
function InlineCode({ text }: { text: string }) {
  return <>{text.split(/(`[^`]+`)/).map((part, i) => (part.startsWith('`') && part.endsWith('`') && part.length > 1
    ? <code key={i} className="rounded bg-white/[0.06] px-1 font-mono text-[11px] text-text-secondary">{part.slice(1, -1)}</code>
    : <Fragment key={i}>{part}</Fragment>))}</>;
}

/** Copiar a resposta: aparece no canto da bolha ao passar o mouse, no lugar das reações do OpenBot. */
function CopyButton({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      title="Copiar"
      onClick={() => { void navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1200); }}
      className="absolute -bottom-2.5 right-3 flex size-6 items-center justify-center rounded-full bg-surface p-0.5 text-text-muted opacity-0 ring-2 ring-canvas transition-opacity hover:text-text group-hover/msg:opacity-100"
    >
      {ok ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
    </button>
  );
}

/**
 * Durante o streaming de um passo de workflow, o bloco JSON das respostas (que o Cardume tira quando o
 * passo termina) não aparece: corta do início do último bloco ```json, ou de um objeto JSON solto no fim.
 */
export function hideAnswerBlock(texto: string): string {
  const fence = texto.search(/```(?:json)?\s*\{(?![\s\S]*```(?:json)?\s*\{)/i);
  if (fence >= 0) return texto.slice(0, fence).trimEnd();
  const solto = texto.search(/(^|\n)\s*\{\s*"[a-z_][a-z0-9_]*"\s*:(?![\s\S]*\n\s*\{\s*")/i);
  return solto >= 0 ? texto.slice(0, solto).trimEnd() : texto;
}

function LiveView({ live, showAuthor, planner, structured }: { live: Live; showAuthor: boolean; planner: boolean; structured: boolean }) {
  const question = structured ? hideStreamingBlock(live.texto, 'pergunta') : live.texto;
  const text = planner ? hideStreamingBlock(question, 'proposta') : question;
  const texto = live.passo ? hideAnswerBlock(text) : text;
  return (
    <div className="my-1.5 flex flex-col items-start">
      {showAuthor && <Author {...live} busy />}
      {!!live.ferramentas.length && <Tools tools={live.ferramentas} live />}
      {texto
        ? splitMessages(texto).map((parte, i) => (
          <div key={i} className={cn('min-w-0 max-w-[min(100%,max(720px,70%),1200px)] rounded-bubble bg-surface px-3 py-2', i > 0 && 'mt-2')}><Markdown text={parte} /></div>
        ))
        : <Working text={live.status ?? (live.ferramentas.length ? 'Trabalhando…' : 'Pensando…')} />}
    </div>
  );
}

function Working({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 py-2 pl-1 text-sm text-text-muted">
      <Loader2 className="size-3.5 animate-spin" />
      <span className="pulse">{text}</span>
    </div>
  );
}

function Tools({ tools, live }: { tools: ToolUse[]; live?: boolean }) {
  // Ao vivo, a lista fica aberta: dá para ver cada ação assim que ela começa.
  const [open, setOpen] = useState(!!live);
  const last = tools.at(-1);
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => { const el = list.current; if (el && live) el.scrollTop = el.scrollHeight; }, [tools, live, open]);
  return (
    <div className="mb-1.5 w-full max-w-[720px] pl-1">
      <button onClick={() => setOpen(!open)} className="flex max-w-full items-center gap-2 text-sm text-text-secondary hover:text-text">
        {live ? <Loader2 className="size-3.5 shrink-0 animate-spin text-text-muted" /> : <Terminal className="size-3.5 shrink-0 text-text-muted" />}
        <span className="shrink-0 font-semibold">{tools.length} {tools.length === 1 ? 'ação' : 'ações'}</span>
        {!open && last && <span className="truncate font-mono text-xs text-text-muted">{last.name}{last.detail ? ` ${last.detail}` : ''}</span>}
        <ChevronRight className={cn('size-3.5 shrink-0 text-text-muted transition-transform', open && 'rotate-90')} />
      </button>
      {open && (
        <ul ref={list} className="mt-1.5 max-h-60 space-y-1 overflow-y-auto rounded-lg border border-border bg-frame/60 px-3 py-2">
          {tools.map((t, i) => (
            <li key={i} className="flex min-w-0 items-start gap-2 font-mono text-xs leading-[18px]">
              {live && (i === tools.length - 1
                ? <Loader2 className="mt-[3px] size-3 shrink-0 animate-spin text-text-muted" />
                : <Check className="mt-[3px] size-3 shrink-0 text-success" />)}
              <span className="shrink-0 text-accent-text">{t.name}</span>
              {t.detail && <span className="selectable truncate text-text-muted" title={t.detail}>{t.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
