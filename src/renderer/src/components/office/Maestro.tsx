import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUp, ChevronDown, ChevronUp, Eye, EyeOff, History, LocateFixed, SquarePen, Trash2, Undo2, Users } from 'lucide-react';
import type { Chat, EngineName } from '../../../../shared/api';
import { withAttachments } from '../../../../shared/attachments';
import { MAESTRO_NOME, type MaestroAction } from '../../../../shared/office-maestro';
import { maestro, useMaestro } from '@/lib/maestro';
import { useOffice } from '@/lib/office';
import { cn, errMsg, timeLabel } from '@/lib/utils';
import { AttachmentDraftList, AttachmentPicker, useDraftAttachments } from '../ComposerAttachments';
import { ChatView } from '../ChatView';
import { ModelPicker, type ModelChoice } from '../Pickers';
import { MaestroMark } from '../ui/maestro-mark';

const MOTOR = 'cardume:maestro:motor';
/** Conversas na tela inicial antes do "Ver todas". */
const RECENTES = 3;
/** O que a pessoa começou a escrever na tela inicial: continua ali ao trocar de aba. */
let rascunho = '';

/** Coluna da esquerda do escritório: a conversa que cuida dele. */
export function MaestroPanel({ onAgentes }: { onAgentes: () => void }) {
  const { conversas: k, config, agentes } = useOffice();
  const chatId = useMaestro((s) => s.chatId), seguir = useMaestro((s) => s.seguir);
  const [chats, setChats] = useState<Chat[]>();
  const [todas, setTodas] = useState(false);
  const rele = useCallback(async () => { setChats(await window.cardume.maestroChats()); }, []);
  useEffect(() => { void rele().catch(() => setChats([])); }, [rele]);
  // Título, prévia e ordem mudam a cada resposta.
  const ids = useRef(new Set<string>());
  ids.current = new Set(chats?.map((c) => c.id));
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = window.cardume.onRunEvent((ev) => {
      if ((ev.tipo !== 'mensagem' && ev.tipo !== 'fim') || !ids.current.has(ev.chatId)) return;
      clearTimeout(t);
      t = setTimeout(() => void rele().catch(() => {}), 250);
    });
    return () => { off(); clearTimeout(t); };
  }, [rele]);

  const chat = chats?.find((c) => c.id === chatId);
  useEffect(() => { if (chats && chatId && !chat) maestro.abre(undefined); }, [chats, chatId, chat]);
  // A conversa à vista não conta como "não lida".
  const { visivel } = k;
  useEffect(() => { if (!chat) return; visivel(chat.id); return () => visivel(undefined); }, [chat?.id, visivel]); // eslint-disable-line react-hooks/exhaustive-deps
  const esperam = agentes.filter((a) => a.live.espera).length;

  return (
    <section aria-label={MAESTRO_NOME} className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-[53px] shrink-0 items-center gap-0.5 pl-3 pr-2">
        {chat ? <Icone nome="Voltar às conversas" onClick={() => maestro.abre(undefined)}><ArrowLeft /></Icone> : <MaestroMark size={24} />}
        <h2 className={cn('min-w-0 flex-1 truncate px-1.5 text-md font-semibold', !chat && 'pl-2')} title={chat?.titulo}>{chat?.titulo ?? MAESTRO_NOME}</h2>
        <Icone nome={seguir ? 'A tela acompanha cada ação. Clique para parar de acompanhar' : 'Acompanhar cada ação na tela'} on={seguir} onClick={() => maestro.seguir(!seguir)}>{seguir ? <Eye /> : <EyeOff />}</Icone>
        {!chat && !!chats?.length && <Icone nome={todas ? 'Só as recentes' : 'Todas as conversas'} on={todas} onClick={() => setTodas((v) => !v)}><History /></Icone>}
        {chat && <Icone nome="Nova conversa" onClick={() => maestro.abre(undefined)}><SquarePen /></Icone>}
        <Icone nome={esperam ? `Lista de agentes: ${esperam} ${esperam === 1 ? 'precisa' : 'precisam'} de você` : 'Lista de agentes'} onClick={onAgentes}>
          <Users />{esperam > 0 && <span aria-hidden className="absolute right-0.5 top-0.5 size-2 rounded-full bg-warning" />}
        </Icone>
      </header>
      {!chats ? null : chat ? (
        <div className="min-h-0 flex-1">
          <ChatView key={chat.id} painel fixo chat={chat} config={config} running={k.rodando.has(chat.id)} onChatChange={() => void rele()} onConfigChange={k.configMudou} acima={<Feitas chatId={chat.id} />} />
        </div>
      ) : <Inicio chats={chats} rodando={k.rodando} todas={todas} onTodas={() => setTodas(true)} rele={rele} />}
    </section>
  );
}

function Icone({ nome, on, onClick, children }: { nome: string; on?: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button title={nome} aria-label={nome} aria-pressed={on} onClick={onClick} className={cn('relative flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-surface-hover hover:text-text [&_svg]:size-4', on ? 'text-accent-text' : 'text-text-muted')}>{children}</button>;
}

function Inicio({ chats, rodando, todas, onTodas, rele }: { chats: Chat[]; rodando: ReadonlySet<string>; todas: boolean; onTodas: () => void; rele: () => Promise<void> }) {
  const { projects, config } = useOffice();
  const [motor, setMotor] = useState<EngineName>(() => (localStorage.getItem(MOTOR) === 'codex' ? 'codex' : 'claude'));
  const [modelo, setModelo] = useState<ModelChoice>({});
  const [texto, setTexto] = useState(rascunho);
  useEffect(() => { rascunho = texto; }, [texto]);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string>();
  const anexos = useDraftAttachments(setErro, busy);
  const campo = useRef<HTMLTextAreaElement>(null);
  // Com o rascunho de volta, o cursor continua no fim do texto.
  useEffect(() => { const t = campo.current; if (t) { t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length); cresce(); } }, []);
  const cresce = () => { const t = campo.current; if (t) { t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 240)}px`; } };

  const ideias = useMemo(() => {
    const p = projects[0]?.nome, w = config?.workflows[0]?.nome;
    return [
      p ? `Crie uma sala para o projeto ${p} e um agente revisor de código nela` : 'Crie uma sala de reunião ao lado da principal',
      w ? `Crie uma tarefa${p ? ` em ${p}` : ''} usando o workflow ${w}` : 'Monte um workflow em que um agente implementa e outro revisa',
      'O que está parado ou esperando por mim?',
    ];
  }, [projects, config]);

  const manda = async () => {
    const t = texto.trim();
    if ((!t && !anexos.files.length) || busy) return;
    setBusy(true);
    setErro(undefined);
    let chat: Chat | undefined;
    try {
      chat = await window.cardume.createMaestroChat(motor, modelo.modelo, modelo.esforco);
      const paths = await anexos.save(chat.id);
      await window.cardume.send(chat.id, withAttachments(t || 'Veja os arquivos anexados.', paths));
      rascunho = '';
      await rele();
      maestro.abre(chat.id);
    } catch (e) {
      if (chat) await window.cardume.deleteChat(chat.id).catch(() => {});
      setErro(errMsg(e));
      setBusy(false);
    }
  };
  const apaga = async (c: Chat) => {
    if (!confirm(`Apagar a conversa "${c.titulo}"?\n\nO que o Maestro fez no escritório continua.`)) return;
    try { await window.cardume.deleteChat(c.id); await rele(); } catch (e) { setErro(errMsg(e)); }
  };

  const lista = todas ? chats : chats.slice(0, RECENTES);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col" {...anexos.dropHandlers}>
      {anexos.dragging && <div className="pointer-events-none absolute inset-1.5 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-text-dim bg-canvas/85 text-sm text-text-secondary">Solte para anexar</div>}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2">
        {!!chats.length && (
          <section className="shrink-0 pb-2">
            <h3 className="px-2 pb-1 text-xs text-text-muted">Conversas</h3>
            {lista.map((c) => (
              <div key={c.id} className="group relative">
                <button onClick={() => maestro.abre(c.id)} className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-white/[0.04]">
                  {rodando.has(c.id) && <MaestroMark size={16} rege />}
                  {!rodando.has(c.id) && c.aguardando && <span title="Espera a sua resposta" className="size-2 shrink-0 rounded-full bg-warning" />}
                  <span className="min-w-0 flex-1 truncate">{c.titulo}</span>
                  <span className="shrink-0 text-xs text-text-dim group-hover:invisible">{timeLabel(c.atualizadoEm)}</span>
                </button>
                <button title="Apagar conversa" aria-label={`Apagar ${c.titulo}`} onClick={() => void apaga(c)} className="absolute right-1.5 top-1 flex size-6 items-center justify-center rounded text-text-muted opacity-0 hover:text-danger-text focus-visible:opacity-100 group-hover:opacity-100"><Trash2 className="size-3.5" /></button>
              </div>
            ))}
            {!todas && chats.length > RECENTES && <button onClick={onTodas} className="h-7 px-2 text-xs text-text-muted hover:text-text">Ver todas ({chats.length})</button>}
          </section>
        )}
        {!todas && (
          <div className="m-auto flex w-full flex-col items-center px-2 py-4 text-center">
            <MaestroMark size={52} />
            <p className="mt-3 max-w-[270px] text-sm text-text-muted">Peça e eu arrumo o escritório: agentes, salas, tarefas, equipes, workflows e agenda. Você vê cada passo na planta.</p>
            <div className="mt-4 flex w-full flex-col gap-1.5">
              {ideias.map((i) => <button key={i} onClick={() => { setTexto(i); requestAnimationFrame(() => { cresce(); campo.current?.focus(); }); }} className="rounded-xl border border-border px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface hover:text-text">{i}</button>)}
            </div>
          </div>
        )}
      </div>
      <div className="shrink-0 px-2 pb-2">
        {erro && <p role="alert" className="mb-2 rounded-lg bg-danger/12 px-3 py-2 text-sm text-danger-text">{erro}</p>}
        <AttachmentDraftList files={anexos.files} disabled={busy} onRemove={anexos.remove} />
        <div className="flex flex-col rounded-[20px] border border-white/[0.043] bg-surface px-2.5 pb-2 pt-2.5 transition-colors focus-within:border-text-dim focus-within:bg-surface-raised">
          <textarea ref={campo} rows={2} value={texto} aria-label="Pedido para o Maestro" placeholder="Peça qualquer coisa ao escritório" onPaste={anexos.onPaste}
            onChange={(e) => { setTexto(e.target.value); cresce(); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void manda(); } }}
            className="max-h-[240px] min-h-10 resize-none bg-transparent px-1 text-md leading-5 outline-none placeholder:text-text-muted" />
          <div className="mt-1.5 flex min-w-0 items-center gap-1">
            <AttachmentPicker disabled={busy} onAdd={(f) => { anexos.add(f); campo.current?.focus(); }} />
            <div className="ml-auto flex min-w-0 items-center gap-1">
              <ModelPicker motor={motor} value={modelo} onChange={setModelo} onMotorChange={(m, x) => { localStorage.setItem(MOTOR, m); setMotor(m); setModelo(x); }} className="overflow-hidden" />
              <button title="Enviar (Enter)" aria-label="Enviar" disabled={(!texto.trim() && !anexos.files.length) || busy} onClick={() => void manda()} className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white text-canvas transition-opacity disabled:opacity-35"><ArrowUp className="size-4" strokeWidth={2.4} /></button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** O que foi feito nesta conversa, com ver e desfazer. Some quando o app fecha: desfazer só vale enquanto ele lembra como era. */
function Feitas({ chatId }: { chatId: string }) {
  const [acoes, setAcoes] = useState<MaestroAction[]>([]);
  const [aberta, setAberta] = useState(false);
  const [erro, setErro] = useState<string>();
  useEffect(() => {
    let vivo = true;
    const junta = (a: MaestroAction) => setAcoes((l) => (l.some((x) => x.id === a.id) ? l : [...l, a]));
    void window.cardume.maestroActions(chatId).then((l) => { if (vivo) setAcoes((n) => [...l, ...n.filter((a) => !l.some((x) => x.id === a.id))]); }).catch(() => {});
    const off = window.cardume.onMaestroAction((a) => { if (a.chatId === chatId) { setErro(undefined); junta(a); } });
    return () => { vivo = false; off(); };
  }, [chatId]);
  const feitas = acoes.filter((a) => a.texto), ultima = feitas.at(-1);
  if (!ultima) return null;
  const desfaz = (a: MaestroAction) => { setErro(undefined); void window.cardume.maestroUndo(a.id).then((n) => setAcoes((l) => l.map((x) => (x.id === n.id ? n : x)))).catch((e) => setErro(errMsg(e))); };
  const linha = (a: MaestroAction) => (
    <li key={a.id} className="flex h-8 items-center gap-1 pl-1 pr-1 text-sm">
      <span className={cn('min-w-0 flex-1 truncate', a.desfeita ? 'text-text-dim line-through' : 'text-text-secondary')} title={a.texto}>{a.texto}</span>
      {a.foco && !a.desfeita && <Icone nome="Ver na planta" onClick={() => maestro.mostra(a, true)}><LocateFixed /></Icone>}
      {a.desfaz && <Icone nome="Desfazer" onClick={() => desfaz(a)}><Undo2 /></Icone>}
    </li>
  );
  return (
    <div className="mb-1.5 rounded-xl border border-border bg-sidebar px-2 py-0.5">
      {erro && <p role="alert" className="px-1 pt-1.5 text-xs text-danger-text">{erro}</p>}
      <div className="flex items-center gap-1">
        <ul className="max-h-[220px] min-w-0 flex-1 overflow-y-auto" aria-label="O que o Maestro fez">{(aberta ? feitas : [ultima]).map(linha)}</ul>
        {feitas.length > 1 && <button aria-expanded={aberta} title={aberta ? 'Só a última' : 'Tudo o que ele fez aqui'} onClick={() => setAberta((x) => !x)} className="flex h-7 shrink-0 items-center gap-0.5 self-end rounded-md px-1.5 text-xs tabular-nums text-text-muted hover:text-text">{feitas.length}{aberta ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}</button>}
      </div>
    </div>
  );
}
