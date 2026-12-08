import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, ArrowUp, Check, ChevronRight, Copy, FolderOpen, GitBranch, Loader2, Plus, Square, Terminal } from 'lucide-react';
import type { Chat, ChatTarget, Config, EngineName, Message, Project, ToolUse } from '../../../shared/api';
import { cn, dayLabel, errMsg } from '@/lib/utils';
import { effortLabel } from '@/lib/models';
import { Avatar, colorOf, Tag } from './ui/avatar';
import { Markdown } from './Markdown';
import { ENGINE_LABEL } from './EngineDot';
import { ModelPicker, TargetMenu } from './Pickers';
import { ViewHeader } from './ViewHeader';

interface Live {
  autor: string;
  modelo?: string;
  esforco?: string;
  passo?: number;
  totalPassos?: number;
  workflow?: string;
  texto: string;
  ferramentas: ToolUse[];
}

const GAP_MS = 45 * 60_000;

export function ChatView({ project, chat, config, running, onChatChange, onNewChat }: {
  project: Project;
  chat: Chat;
  config: Config | null;
  running: boolean;
  onChatChange: () => void;
  onNewChat?: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [live, setLive] = useState<Live | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string>();
  const [current, setCurrent] = useState(chat);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => setCurrent(chat), [chat]);

  useEffect(() => {
    void window.orca.messages(chat.id).then(setMessages);
    input.current?.focus();
  }, [chat.id]);

  useEffect(() => window.orca.onRunEvent((ev) => {
    if (ev.chatId !== chat.id) return;
    if (ev.tipo === 'inicio') {
      setLive({ autor: ev.autor, modelo: ev.modelo, esforco: ev.esforco, passo: ev.passo, totalPassos: ev.totalPassos, workflow: ev.workflow, texto: '', ferramentas: [] });
    } else if (ev.tipo === 'texto') {
      setLive((l) => (l ? { ...l, texto: l.texto + ev.texto } : l));
    } else if (ev.tipo === 'ferramenta') {
      setLive((l) => (l ? { ...l, ferramentas: [...l.ferramentas, ev.ferramenta] } : l));
    } else if (ev.tipo === 'mensagem') {
      setMessages((m) => (m.some((x) => x.id === ev.mensagem.id) ? m : [...m, ev.mensagem]));
      if (ev.mensagem.papel !== 'user') setLive(null);
    } else if (ev.tipo === 'fim') {
      setLive(null);
    }
  }), [chat.id]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, live]);

  const alvo = current.alvo;
  const agent = alvo.tipo === 'agente' ? config?.agents.find((a) => a.nome === alvo.nome) : undefined;
  const workflow = alvo.tipo === 'workflow' ? config?.workflows.find((w) => w.nome === alvo.nome) : undefined;
  const motor: EngineName | undefined = alvo.tipo === 'direto' ? alvo.motor : agent?.motor;
  const alvoNome = alvo.tipo === 'direto' ? ENGINE_LABEL[alvo.motor] : alvo.nome;
  const missing = !!config && ((alvo.tipo === 'agente' && !agent) || (alvo.tipo === 'workflow' && !workflow));
  const motorOf = (autor?: string): EngineName | undefined =>
    config?.agents.find((a) => a.nome === autor)?.motor ?? (autor === 'claude' || autor === 'codex' ? autor : undefined);

  const update = async (patch: Partial<Pick<Chat, 'alvo' | 'modelo' | 'esforco'>>) => {
    try {
      setCurrent(await window.orca.updateChat(chat.id, patch));
      onChatChange();
    } catch (err) {
      setError(errMsg(err));
    }
  };

  // Ao trocar de agente, modelo e esforço voltam aos do agente; no modo direto do mesmo motor, ficam.
  const changeTarget = (t: ChatTarget) => {
    const keep = t.tipo === 'direto' && alvo.tipo === 'direto' && t.motor === alvo.motor;
    void update({ alvo: t, modelo: keep ? current.modelo : undefined, esforco: keep ? current.esforco : undefined });
  };

  const send = async () => {
    const texto = draft.trim();
    if (!texto || running || missing) return;
    setError(undefined);
    stick.current = true;
    try {
      await window.orca.send(chat.id, texto);
      setDraft('');
      if (input.current) input.current.style.height = 'auto';
    } catch (err) {
      setError(errMsg(err));
    }
  };

  const avatarFor = (t: ChatTarget, size: number, live?: boolean) =>
    t.tipo === 'workflow' && workflow?.passos[0]
      ? <Avatar name={workflow.passos[0].agente} size={size} live={live} follow={live} />
      : <Avatar name={t.tipo === 'direto' ? t.motor : t.nome} size={size} kind={t.tipo === 'workflow' ? 'workflow' : t.tipo === 'direto' ? 'engine' : 'agent'} live={live} follow={live} />;

  // A bolha do usuário segue a cor do agente (a "cor do chat").
  // Quem normalmente responde nesta conversa (sem rótulo de autor nas bolhas dele).
  const soloAuthor = alvo.tipo === 'agente' ? alvo.nome : alvo.tipo === 'direto' ? alvo.motor : undefined;
  const tabSub = alvo.tipo === 'agente'
    ? (agent ? (agent.instrucoes.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '').slice(0, 28) || ENGINE_LABEL[agent.motor]) : 'não existe')
    : alvo.tipo === 'workflow' ? `${workflow?.passos.length ?? 0} passos` : 'direto';

  const chatColor = alvo.tipo === 'agente' ? colorOf(alvo.nome) : alvo.tipo === 'workflow' ? colorOf(workflow?.passos[0]?.agente ?? alvo.nome) : '#f0f0f0';

  return (
    <div className="flex h-full flex-col">
      <ViewHeader className="bg-frame">
        {/* Aba da conversa: encaixa no painel de baixo, como uma aba de navegador. */}
        <div className="relative mt-1.5 flex h-8 min-w-0 shrink items-center self-end rounded-t-md border border-b-0 border-border bg-canvas px-1">
          <TargetMenu config={config} value={alvo} onChange={changeTarget}>
            <button disabled={running} title="Quem responde"
              className="no-drag flex h-7 min-w-0 items-center gap-1.5 rounded-md pl-1.5 pr-2 hover:bg-surface-hover disabled:opacity-60 data-[state=open]:bg-surface-hover">
              {avatarFor(alvo, 18)}
              <span className="truncate text-xs text-text">{alvoNome}</span>
              <span className="truncate text-xs text-text-muted">{tabSub}</span>
            </button>
          </TargetMenu>
        </div>
        {onNewChat && (
          <button title="Nova conversa" onClick={onNewChat} disabled={running}
            className="no-drag ml-0.5 flex size-7 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-surface-hover hover:text-text disabled:opacity-50">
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
              disabled={running}
              onChange={(v) => void update({ modelo: v.modelo, esforco: v.esforco })}
              onMotorChange={alvo.tipo === 'direto' ? (m, v) => void update({ alvo: { tipo: 'direto', motor: m }, modelo: v.modelo, esforco: v.esforco }) : undefined}
            />
          )}
          {alvo.tipo === 'workflow' && workflow && (
            <span className="flex items-center gap-1 px-2 text-xs text-text-secondary">
              {workflow.passos.map((p, i) => (
                <Fragment key={i}>{i > 0 && <ChevronRight className="size-3 text-text-dim" />}<span className="flex items-center gap-1"><Avatar name={p.agente} size={18} />{p.agente}</span></Fragment>
              ))}
            </span>
          )}
          <button title={`Os agentes rodam em ${project.pasta}`} onClick={() => void window.orca.openPath(project.pasta)}
            className="no-drag flex h-7 max-w-[200px] items-center gap-1.5 rounded-md px-2 text-xs text-text-muted hover:bg-surface-hover hover:text-text">
            <FolderOpen className="size-4 shrink-0" />
            <span className="truncate">{project.nome}</span>
          </button>
        </div>
      </ViewHeader>

      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto bg-canvas px-3 pb-6"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        <div className="flex flex-col">
          {!messages.length && !live && (
            <Intro avatar={avatarFor(alvo, 88, true)} nome={alvoNome} alvo={alvo}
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
                <MessageView m={m} motor={motorOf(m.autor)} showAuthor={showAuthor} chatColor={chatColor} />
              </Fragment>
            );
          })}
          {live && <LiveView live={live} showAuthor={!!live.passo || live.autor !== soloAuthor} />}
          {running && !live && <Working text="Preparando…" />}
        </div>
      </div>

      <div className="shrink-0 bg-canvas px-1.5 pb-1.5">
        <div>
          {error && <Notice tone="danger">{error}</Notice>}
          {missing && <Notice tone="warning">“{alvoNome}” não existe mais no repositório da equipe. Escolha outro no botão +.</Notice>}
          <div className="flex items-end gap-2 rounded-[24px] border border-white/[0.043] bg-surface px-2.5 py-2 transition-colors focus-within:border-white/[0.09]">
            <TargetMenu config={config} value={alvo} onChange={changeTarget} side="top">
              <button disabled={running} title="Quem responde"
                className="flex size-7 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-surface-hover hover:text-text disabled:opacity-50">
                <Plus className="size-4" />
              </button>
            </TargetMenu>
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
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder={alvo.tipo === 'workflow' ? `Pedido para o workflow ${alvoNome}` : `Mensagem para ${alvoNome}`}
              className="max-h-[240px] min-h-7 flex-1 resize-none bg-transparent py-1 text-md leading-5 text-text outline-none placeholder:text-text-dim"
            />
            {running ? (
              <button title="Parar" onClick={() => void window.orca.cancel(chat.id)}
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-light text-light-fg hover:bg-white">
                <Square className="size-2.5 fill-current" />
              </button>
            ) : (
              <button title="Enviar (Enter)" disabled={!draft.trim() || missing} onClick={() => void send()}
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-light text-light-fg transition-opacity hover:bg-white disabled:opacity-35">
                <ArrowUp className="size-4" strokeWidth={2.4} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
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

function Intro({ avatar, nome, alvo, desc, skills, passos }: {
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

function Author({ autor, motor, passo, totalPassos, workflow, modelo, esforco, busy }: {
  autor?: string; motor?: EngineName; passo?: number; totalPassos?: number; workflow?: string; modelo?: string; esforco?: string; busy?: boolean;
}) {
  const engine = autor === 'claude' || autor === 'codex';
  const nome = engine ? ENGINE_LABEL[autor] : autor ?? 'Orca';
  return (
    <div className="mb-1.5 mt-3 flex items-center gap-2 pl-1">
      {autor && <Avatar name={autor} size={24} kind={engine ? 'engine' : 'agent'} state={busy ? 'working' : 'idle'} />}
      <span className="text-sm font-semibold">{nome}</span>
      {passo && <Tag>{workflow ? `${workflow} · ` : ''}passo {passo}/{totalPassos}</Tag>}
      {(modelo || esforco) && <span className="text-xs text-text-muted">{[modelo, esforco && effortLabel(esforco)].filter(Boolean).join(' · ')}</span>}
      {!modelo && motor && !engine && <span className="text-xs text-text-dim">{ENGINE_LABEL[motor]}</span>}
      {busy && <Loader2 className="size-3.5 animate-spin text-text-muted" />}
    </div>
  );
}

function MessageView({ m, motor, showAuthor, chatColor }: { m: Message; motor?: EngineName; showAuthor: boolean; chatColor: string }) {
  if (m.papel === 'info') {
    return (
      <div className="fade-up my-2 flex items-center gap-2 pl-1 text-xs text-text-muted">
        <GitBranch className="size-3.5 shrink-0 text-warning" />
        {m.autor && <Avatar name={m.autor} size={18} />}
        <span className="selectable min-w-0"><InlineCode text={m.texto} /></span>
      </div>
    );
  }
  if (m.papel === 'user') {
    return (
      <div className="fade-up my-1.5 flex justify-end">
        <div className="selectable max-w-[min(80%,720px)] whitespace-pre-wrap rounded-bubble px-3 py-2 text-md leading-5"
          style={{ background: chatColor, color: '#141414' }}>
          {m.texto}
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
        <div className="group/msg relative max-w-[min(100%,max(720px,70%),1200px)]">
          <div className="rounded-bubble bg-surface px-3 py-2" title={[m.modelo, m.esforco && effortLabel(m.esforco)].filter(Boolean).join(' · ') || undefined}>
            {m.texto ? <Markdown text={m.texto} /> : <span className="text-sm italic text-text-muted">(sem texto)</span>}
          </div>
          {!!m.texto && <CopyButton text={m.texto} />}
        </div>
      )}
      {m.respostas && <Answers values={m.respostas} />}
    </div>
  );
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

/** Texto com `código` em fonte mono (avisos do Orca). */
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

function LiveView({ live, showAuthor }: { live: Live; showAuthor: boolean }) {
  return (
    <div className="my-1.5 flex flex-col items-start">
      {showAuthor && <Author {...live} busy />}
      {!!live.ferramentas.length && <Tools tools={live.ferramentas} live />}
      {live.texto
        ? <div className="max-w-[min(100%,max(720px,70%),1200px)] rounded-bubble bg-surface px-3 py-2"><Markdown text={live.texto} /></div>
        : <Working text={live.ferramentas.length ? 'Trabalhando…' : 'Pensando…'} />}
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
  const [open, setOpen] = useState(false);
  const last = tools.at(-1);
  return (
    <div className="mb-1.5 w-full max-w-[720px] pl-1">
      <button onClick={() => setOpen(!open)} className="flex max-w-full items-center gap-2 text-sm text-text-secondary hover:text-text">
        {live ? <Loader2 className="size-3.5 shrink-0 animate-spin text-text-muted" /> : <Terminal className="size-3.5 shrink-0 text-text-muted" />}
        <span className="shrink-0 font-semibold">{tools.length} {tools.length === 1 ? 'ação' : 'ações'}</span>
        {!open && last && <span className="truncate font-mono text-xs text-text-muted">{last.name}{last.detail ? ` ${last.detail}` : ''}</span>}
        <ChevronRight className={cn('size-3.5 shrink-0 text-text-muted transition-transform', open && 'rotate-90')} />
      </button>
      {open && (
        <ul className="mt-1.5 max-h-60 space-y-1 overflow-y-auto rounded-lg border border-border bg-frame/60 px-3 py-2">
          {tools.map((t, i) => (
            <li key={i} className="flex min-w-0 items-start gap-2 font-mono text-xs leading-[18px]">
              <span className="shrink-0 text-accent-text">{t.name}</span>
              {t.detail && <span className="selectable truncate text-text-muted" title={t.detail}>{t.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
