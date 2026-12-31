import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlarmClock, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, EyeOff, ExternalLink, File as FileIcon, Folder, Hand, Maximize2, MessageSquare, Minimize2, Pencil, Play, Plus, Square, Trophy, Volume2, X } from 'lucide-react';
import type { Chat } from '../../../../shared/api';
import { ACTIVITY_LABEL, isWorkOf, levelOf, type OfficeFile, type OfficeFileEntry, type OfficeLook } from '../../../../shared/office';
import { roomOfAgent } from '../../../../shared/office-plans';
import { ago, STATUS_COLOR, statusText, useOffice, whenLabel, type OfficeAgent } from '@/lib/office';
import { speak, voices } from '@/lib/office-sound';
import { agentHistory, pickChat } from '@/lib/agent-chats';
import { samePath } from '@/lib/folders';
import { cn, errMsg, timeLabel } from '@/lib/utils';
import { ChatView } from '../ChatView';
import { MenuContent, MenuItem, MenuLabel, MenuRoot, MenuSeparator, MenuTrigger } from '../ui/menu';
import { EngineIcon } from '../EngineDot';
import { Button } from '../ui/button';

import { Group, Row, Section } from '../ui/settings';
import { ACCESSORIES, DressedFace, GLASSES, MOVES, NECKS } from './Bot';
import { Chip, OfficePopCtx, Pick, Segment, useOfficeNav } from './bits';
import { faceState } from './Stage';

type Aba = 'conversa' | 'agora' | 'pc' | 'visual';

/** Ficha do agente, à direita da planta: a conversa com ele, o que faz agora, os arquivos da pasta em que trabalha e a aparência. */
export function AgentCard({ a, onClose, largura, larga, onLarga, abrir }: {
  a: OfficeAgent; onClose: () => void; largura: number; larga: boolean; onLarga: () => void;
  /** Conversa pedida de fora da ficha (placa Aprovar? ou Respondeu). */ abrir?: { chat: string };
}) {
  const [aba, setAba] = useState<Aba>('conversa');
  const conversa = useConversation(a, abrir);
  const abreConversa = (id: string) => { conversa.escolhe(id); setAba('conversa'); };
  useEffect(() => { if (abrir) setAba('conversa'); }, [abrir]);
  const nav = useOfficeNav();
  const { st } = useOffice();
  const abas: { id: Aba; nome: string }[] = a.visitante ? [{ id: 'conversa', nome: 'Conversa' }, { id: 'agora', nome: 'Agora' }, { id: 'pc', nome: 'Computador' }] : [{ id: 'conversa', nome: 'Conversa' }, { id: 'agora', nome: 'Agora' }, { id: 'pc', nome: 'Computador' }, { id: 'visual', nome: 'Visual' }];
  const nivel = levelOf(a.placar?.xp ?? 0);
  return (
    <aside data-ui className="of-vidro fade-up absolute bottom-3 right-3 top-3 z-20 flex max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-xl transition-[width] duration-200" style={{ width: largura, background: 'rgb(22 20 30 / 0.94)' }}>
      <header className="relative flex shrink-0 items-center gap-3 px-4 pb-3 pt-3.5" style={{ background: `linear-gradient(135deg, ${(a.equipe?.cor ?? '#7c4dff')}33, transparent 70%)` }}>
        <DressedFace nome={a.nome} rosto={a.agente?.rosto} cor={a.agente?.cor} humor={a.agente?.humor} look={a.look} size={aba === 'conversa' ? 48 : 64} state={faceState(a)} live follow />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">{a.titulo}</h2>
          <p className="flex items-center gap-1.5 truncate text-sm text-text-secondary"><span className="size-2 shrink-0 rounded-full" style={{ background: a.live.estado === 'livre' ? '#31cf76' : STATUS_COLOR[a.live.estado] }} />{statusText(a)}</p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {a.agente && <Chip><EngineIcon motor={a.agente.motor} className="size-3" />{a.agente.modelo ?? 'padrão'}</Chip>}
            {a.equipe && <Chip cor={a.equipe.cor}>{a.equipe.nome}</Chip>}
            {a.visitante && <Chip>Visitante</Chip>}
          </div>
        </div>
        <button onClick={onLarga} title={larga ? 'Estreitar a ficha' : 'Alargar a ficha'} className="absolute right-10 top-2.5 flex size-7 items-center justify-center rounded-full text-text-muted hover:bg-white/10 hover:text-text">{larga ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}</button>
        <button onClick={onClose} title="Fechar (Esc)" className="absolute right-2.5 top-2.5 flex size-7 items-center justify-center rounded-full text-text-muted hover:bg-white/10 hover:text-text"><X className="size-4" /></button>
      </header>
      {!a.visitante && aba !== 'conversa' && (
        <div className="shrink-0 px-4 pb-3 pt-2">
          <div className="flex items-center gap-2 text-xs text-text-muted"><span className="font-semibold text-text">Nível {nivel.nivel}</span><span className="tabular-nums">{nivel.atual}/{nivel.meta} XP</span>
            <span className="ml-auto flex items-center gap-2">{!!a.placar?.tarefas && <span>{a.placar.tarefas} {a.placar.tarefas === 1 ? 'tarefa' : 'tarefas'}</span>}{!!a.placar?.trofeus && <span className="flex items-center gap-0.5 text-[#ffd23f]"><Trophy className="size-3" />{a.placar.trofeus}</span>}</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full rounded-full bg-accent-text" style={{ width: `${(nivel.atual / nivel.meta) * 100}%` }} /></div>
        </div>
      )}
      <Segment value={aba} options={abas} onChange={setAba} className={cn('mx-4 shrink-0', (aba === 'conversa' || a.visitante) && 'mt-3')} />
      {aba === 'conversa' ? <Conversation a={a} c={conversa} /> : <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {aba === 'agora' && <Now a={a} onChat={abreConversa} />}
        {aba === 'pc' && <Computer chatId={a.live.chatId} key={a.live.chatId ?? 'nenhum'} />}
        {aba === 'visual' && !a.visitante && <Studio a={a} key={a.chave} />}
      </div>}
      {!a.visitante && aba !== 'conversa' && (
        <footer className="flex gap-2 border-t border-white/[0.07] p-3">
          <Button size="sm" className="flex-1 bg-white/[0.07]" onClick={() => void window.cardume.officeCheer(a.chave)}><Hand />Parabenizar</Button>
          <Button size="sm" className="flex-1 bg-white/[0.07]" onClick={() => nav.editAgent(a.nome, a.agente?.origem, a.agente?.arquivo)}><Pencil />Editar agente</Button>
          <Button size="icon-sm" className="bg-white/[0.07]" title="Tirar da planta" disabled={!st} onClick={() => { void window.cardume.officeSaveLook(a.chave, { ...a.look, oculto: true }); onClose(); }}><EyeOff /></Button>
        </footer>
      )}
    </aside>
  );
}

function Now({ a, onChat }: { a: OfficeAgent; onChat: (chatId: string) => void }) {
  const { projects, st, porChave } = useOffice();
  const nav = useOfficeNav();
  const l = a.live;
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const projeto = projects.find((p) => p.id === l.projetoId);
  const popup = useContext(OfficePopCtx);
  const tarefas = st?.tarefas.filter((t) => isWorkOf(t, a.chave) && t.coluna !== 'feito') ?? [];
  const agenda = (st?.agenda ?? []).filter((x) => x.agentes.includes(a.chave) && x.ativo && x.proximaEm).sort((x, y) => x.proximaEm! - y.proximaEm!);
  return (
    <div className="flex flex-col gap-4">
      {l.espera && (
        <button onClick={() => onChat(l.espera!.chatId)} className="flex items-center gap-3 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2.5 text-left hover:bg-warning/15">
          <span className="min-w-0 flex-1"><strong className="block text-sm font-semibold text-warning">{l.espera.tipo === 'aprovacao' ? 'Espera a sua aprovação' : 'Fez uma pergunta'}</strong><span className="text-xs text-text-secondary">Há {ago(Date.now() - l.espera.desde)}. A resposta é dada na conversa.</span></span>
          <ChevronRight className="size-4 text-warning" />
        </button>
      )}
      {l.estado !== 'trabalhando' && !l.chatId && !l.espera && !tarefas.length && !agenda.length && <Vazio>Nada em andamento. Mande um pedido na aba Conversa.</Vazio>}
      {(l.estado === 'trabalhando' || l.chatId) && (
        <Group className="border-white/[0.06] bg-black/20">
          {l.estado === 'trabalhando' && <Row label="Fazendo" value={l.atividade ? ACTIVITY_LABEL[l.atividade] : 'Trabalhando'} />}
          {l.estado === 'trabalhando' && l.desde && <Row label="Há" value={<span className="tabular-nums">{ago(Date.now() - l.desde)}</span>} />}
          {!!l.total && <Row label="Lista de tarefas" value={`${l.feitas ?? 0} de ${l.total}`} />}
          {l.workflow && <Row label="Workflow" value={`${l.workflow.nome}${l.workflow.passo ? ` · passo ${l.workflow.passo}/${l.workflow.total}` : ''}`} onClick={popup && l.chatId ? () => popup({ tipo: 'workflows', fluxo: l.chatId }) : undefined} />}
          {l.agenda && <Row label="Agendamento" value={l.agenda} />}
          {projeto && <Row label="Projeto" value={projeto.nome} />}
          {l.rodando > 1 && <Row label="Conversas rodando" value={l.rodando} />}
          {!!l.fila && <Row label="Na fila dele" value={l.fila === 1 ? '1 tarefa' : `${l.fila} tarefas`} />}
          {l.chatId && <Row icon={<MessageSquare />} label="Abrir a conversa" onClick={() => onChat(l.chatId!)} />}
        </Group>
      )}
      {l.estado === 'trabalhando' && l.chatId && <Button size="sm" variant="danger" onClick={() => void window.cardume.cancel(l.chatId!)}><Square fill="currentColor" />Parar</Button>}
      {l.ajudantes.length > 0 && (
        <Section title={`Ajudantes (${l.ajudantes.length})`}>
          <Group className="border-white/[0.06] bg-black/20">{l.ajudantes.map((h) => <Row key={h.id} label={h.nome} sub={h.tarefa} />)}</Group>
        </Section>
      )}
      {tarefas.length > 0 && (
        <Section title="No quadro">
          <Group className="border-white/[0.06] bg-black/20">{tarefas.slice(0, 6).map((t) => <Row key={t.id} label={t.titulo} sub={t.bloqueio ?? (t.revisando ? `Em revisão com ${porChave.get(t.revisando)?.titulo ?? '?'}` : undefined)} onClick={() => (popup ? popup({ tipo: 'quadro' }) : nav.go('quadro'))} />)}</Group>
        </Section>
      )}
      {agenda.length > 0 && (
        <Section title="Agendado">
          <Group className="border-white/[0.06] bg-black/20">{agenda.slice(0, 5).map((x) => <Row key={x.id} icon={<AlarmClock />} label={x.nome} sub={x.regra} value={whenLabel(x.proximaEm!, Date.now())} onClick={() => nav.openSchedule(x.id)} />)}</Group>
        </Section>
      )}
    </div>
  );
}

/** A conversa aberta na ficha e o histórico do agente: o mesmo da aba Agentes e dos projetos. */
function useConversation(a: OfficeAgent, abrir?: { chat: string }) {
  const { conversas: k, projects } = useOffice();
  const lista = useMemo(() => (a.agente ? agentHistory(k.todos, a.nome, a.agente.origem, projects) : k.todos.filter((c) => c.id === a.live.chatId)), [k.todos, a.nome, a.agente, a.live.chatId, projects]);
  // Fica na conversa em que a ficha abriu: outra que comece depois não toma o lugar do que você está escrevendo.
  const [id, setId] = useState<string | 'nova' | undefined>(abrir?.chat);
  const [criada, setCriada] = useState<Chat>();
  const auto = pickChat(lista, { espera: a.live.espera?.chatId, rodando: k.rodando, naoLidas: k.naoLidas })?.id;
  useEffect(() => { if (abrir) setId(abrir.chat); }, [abrir]);
  useEffect(() => { if (!id && auto) setId(auto); }, [id, auto]);
  const chat = id === 'nova' ? undefined : k.todos.find((c) => c.id === id) ?? (criada?.id === id ? criada : undefined);
  return { lista, chat, nova: id === 'nova', escolhe: setId, abreCriada: (c: Chat) => { setCriada(c); setId(c.id); } };
}

function Conversation({ a, c }: { a: OfficeAgent; c: ReturnType<typeof useConversation> }) {
  const { conversas: k, config, projects } = useOffice();
  const { chat, lista } = c;
  const { visivel } = k;
  // À vista, ela deixa de contar como não lida; ao sair da aba, volta a avisar.
  useEffect(() => { visivel(chat?.id); return () => visivel(undefined); }, [chat?.id, visivel]);
  const projeto = (x?: Chat) => projects.find((p) => p.id === x?.projetoId);
  const onde = (x: Chat) => projeto(x)?.nome ?? 'Pasta do agente';
  const outras = lista.filter((x) => x.id !== chat?.id && k.naoLidas.has(x.id)).length;
  return (
    <div className="mt-2 flex min-h-0 flex-1 flex-col border-t border-white/[0.07]">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-white/[0.07] pl-2 pr-2">
        <MenuRoot>
          <MenuTrigger asChild>
            <button title="Conversas com este agente" className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 text-left text-sm hover:bg-white/[0.06] data-[state=open]:bg-white/[0.06]">
              <MessageSquare className="size-3.5 shrink-0 text-text-muted" /><span className="truncate font-medium">{chat ? chat.titulo || 'Conversa' : 'Conversa nova'}</span>
              {chat && <span className="shrink-0 truncate text-xs text-text-muted">{onde(chat)}</span>}
              <ChevronDown className="ml-auto size-3.5 shrink-0 text-text-muted" />{outras > 0 && <span title="Há resposta em outra conversa" className="size-2 shrink-0 rounded-full bg-success" />}
            </button>
          </MenuTrigger>
          <MenuContent className="max-h-[360px] w-[340px] overflow-y-auto">
            <MenuLabel>{lista.length ? 'Conversas com este agente' : 'Nenhuma conversa ainda'}</MenuLabel>
            {lista.slice(0, 40).map((x) => (
              <MenuItem key={x.id} checked={x.id === chat?.id} onSelect={() => c.escolhe(x.id)} hint={<span className="flex items-center gap-1.5">{(k.rodando.has(x.id) || k.naoLidas.has(x.id)) && <span className={cn('size-2 rounded-full', k.rodando.has(x.id) ? 'pulse bg-accent-text' : 'bg-success')} />}{onde(x)} · {timeLabel(x.atualizadoEm)}</span>}>{x.titulo || 'Conversa'}</MenuItem>
            ))}
            {!a.visitante && <><MenuSeparator /><MenuItem icon={<Plus />} onSelect={() => c.escolhe('nova')}>Conversa nova</MenuItem></>}
          </MenuContent>
        </MenuRoot>
        {!a.visitante && <Button size="icon-sm" variant="ghost" title="Conversa nova" onClick={() => c.escolhe('nova')}><Plus /></Button>}
        {chat && <Button size="icon-sm" variant="ghost" title={a.visitante ? 'Abrir na tela toda' : 'Abrir na aba Agentes'} onClick={() => k.abre(chat)}><ExternalLink /></Button>}
      </div>
      <div className="min-h-0 flex-1">
        {chat ? (
          <ChatView key={chat.id} painel fixo chat={chat} project={projeto(chat)} config={config} running={k.rodando.has(chat.id)} onChatChange={() => void k.rele(chat.projetoId)} onConfigChange={k.configMudou} />
        ) : a.visitante ? <div className="p-4"><Vazio>Esta conversa já terminou.</Vazio></div> : <Ask a={a} onCreated={c.abreCriada} />}
      </div>
    </div>
  );
}

/** Conversa nova: o primeiro pedido e em qual projeto ele trabalha. */
function Ask({ a, onCreated }: { a: OfficeAgent; onCreated: (c: Chat) => void }) {
  const { projects, st, conversas } = useOffice();
  // Começa no projeto da sala dele ou no da pasta dele; senão, na pasta do agente.
  const [projeto, setProjeto] = useState<string>(() => {
    const sala = st?.layout ? roomOfAgent(st.layout, a.chave)?.projeto : undefined;
    return (projects.find((p) => p.id === sala) ?? projects.find((p) => samePath(p.pasta, a.agente?.origem)))?.id ?? '';
  });
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string>();
  const campo = useRef<HTMLTextAreaElement>(null);
  useEffect(() => campo.current?.focus(), []);
  const envia = async () => {
    const t = texto.trim();
    if (!t || enviando || !a.agente) return;
    setEnviando(true);
    setErro(undefined);
    let c: Chat | undefined;
    try {
      if (!projeto && !a.agente.origem) throw new Error('Escolha um projeto.');
      c = projeto
        ? await window.cardume.createChat(projeto, { tipo: 'agente', nome: a.nome, ...(a.agente.origem ? { pasta: a.agente.origem } : {}) })
        : await window.cardume.createAgentChat(a.agente.origem!, a.nome);
      await window.cardume.send(c.id, t);
      await conversas.rele(c.projetoId);
      onCreated(c);
    } catch (e) {
      if (c) await window.cardume.deleteChat(c.id).catch(() => {});
      setErro(errMsg(e));
      setEnviando(false);
    }
  };
  return (
    <div className="flex h-full flex-col justify-end p-3">
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden px-4 text-center">
        <DressedFace nome={a.nome} rosto={a.agente?.rosto} cor={a.agente?.cor} humor={a.agente?.humor} look={a.look} size={84} state={faceState(a)} live follow />
        <h3 className="mt-3 text-lg font-semibold">Fale com {a.titulo}</h3>
        <p className="mt-1 text-sm text-text-muted">A resposta chega aqui. A mesma conversa aparece na aba Agentes.</p>
      </div>
      {erro && <p role="alert" className="mb-2 px-1 text-sm text-danger-text">{erro}</p>}
      <div className="rounded-[18px] border border-white/[0.09] bg-surface p-2.5 focus-within:border-text-dim">
        <textarea ref={campo} value={texto} rows={3} disabled={enviando} onChange={(e) => setTexto(e.target.value)} placeholder={`Mensagem para ${a.titulo}`} aria-label={`Mensagem para ${a.titulo}`}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void envia(); } }}
          className="block w-full resize-none bg-transparent px-1 text-md leading-5 outline-none placeholder:text-text-muted" />
        <div className="mt-1.5 flex items-center gap-2">
          <Pick value={projeto} onChange={setProjeto} className="h-7 border-0 bg-white/[0.06] px-2 text-xs" options={[...(a.agente?.origem ? [{ id: '', nome: 'Pasta do agente', icone: <Folder /> }] : []), ...projects.map((p) => ({ id: p.id, nome: p.nome, icone: <Folder /> }))]} />
          <Button size="round-sm" variant="light" title="Enviar (Enter)" disabled={!texto.trim() || enviando} onClick={() => void envia()}><ArrowUp /></Button>
        </div>
      </div>
    </div>
  );
}

/** O computador do agente: a pasta onde a conversa dele roda, só para ler. */
function Computer({ chatId }: { chatId?: string }) {
  const [caminho, setCaminho] = useState('');
  const [lista, setLista] = useState<OfficeFileEntry[] | null>(null);
  const [aberto, setAberto] = useState<{ nome: string; arquivo: OfficeFile } | null>(null);
  const [erro, setErro] = useState<string>();
  useEffect(() => {
    if (!chatId) return;
    let vivo = true;
    setErro(undefined);
    window.cardume.officeFiles(chatId, caminho).then((l) => { if (vivo) setLista(l); }).catch((e) => { if (vivo) { setLista([]); setErro(errMsg(e)); } });
    return () => { vivo = false; };
  }, [chatId, caminho]);
  if (!chatId) return <Vazio>O computador liga quando o agente tem uma conversa. Mande um pedido na aba Conversa.</Vazio>;
  const abre = async (e: OfficeFileEntry) => {
    if (e.pasta) { setCaminho(e.caminho); return; }
    try { setErro(undefined); setAberto({ nome: e.nome, arquivo: await window.cardume.officeFile(chatId, e.caminho) }); } catch (x) { setErro(errMsg(x)); }
  };
  return (
    <div className="flex h-full min-h-[260px] flex-col overflow-hidden rounded-lg border border-white/[0.09] bg-[#101018]">
      <div className="flex h-8 shrink-0 items-center gap-1.5 border-b border-white/[0.07] bg-white/[0.04] px-2">
        {(aberto || caminho) && <button title="Voltar" className="flex size-6 items-center justify-center rounded text-text-muted hover:text-text" onClick={() => (aberto ? setAberto(null) : setCaminho(caminho.replace(/[\\/]?[^\\/]+$/, '')))}><ChevronLeft className="size-4" /></button>}
        <span className="truncate font-mono text-xs text-text-secondary">{aberto?.nome ?? (caminho || 'Pasta da conversa')}</span>
        <Chip className="ml-auto">só leitura</Chip>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {erro && <p className="p-3 text-xs text-danger-text">{erro}</p>}
        {aberto ? (
          aberto.arquivo.tipo === 'texto' ? <pre className="selectable whitespace-pre p-3 font-mono text-[11px] leading-[17px] text-text-secondary">{aberto.arquivo.texto}{aberto.arquivo.cortado ? '\n\n… (arquivo grande: só o começo)' : ''}</pre>
            : aberto.arquivo.tipo === 'imagem' ? <img src={aberto.arquivo.dataUrl} alt={aberto.nome} className="mx-auto max-w-full p-3" />
              : <p className="p-3 text-xs text-text-muted">Arquivo binário ({Math.round(aberto.arquivo.tamanho / 1024)} KB).</p>
        ) : lista?.map((e) => (
          <button key={e.caminho} onClick={() => void abre(e)} className="flex h-7 w-full items-center gap-2 px-3 text-left text-xs hover:bg-white/[0.05]">
            {e.pasta ? <Folder className="size-3.5 shrink-0 text-accent-text" fill="currentColor" fillOpacity={0.25} /> : <FileIcon className="size-3.5 shrink-0 text-text-muted" />}
            <span className="truncate">{e.nome}</span>
            {e.tamanho !== undefined && <span className="ml-auto shrink-0 tabular-nums text-text-dim">{e.tamanho < 1024 ? `${e.tamanho} B` : `${Math.round(e.tamanho / 1024)} KB`}</span>}
          </button>
        ))}
        {lista && !lista.length && !erro && !aberto && <p className="p-3 text-xs text-text-muted">Pasta vazia.</p>}
      </div>
    </div>
  );
}

const CORES = ['#7c4dff', '#2f7fe6', '#17b3a3', '#22c377', '#efb428', '#e45206', '#e94741', '#df2986', '#f0ede6', '#23252e'];

function Studio({ a }: { a: OfficeAgent }) {
  const nav = useOfficeNav();
  const [look, setLook] = useState<OfficeLook>(a.look);
  const [vozes, setVozes] = useState(voices);
  useEffect(() => { const f = () => setVozes(voices()); speechSynthesis.addEventListener('voiceschanged', f); return () => speechSynthesis.removeEventListener('voiceschanged', f); }, []);
  const muda = (p: Partial<OfficeLook>) => { const l = { ...look, ...p }; setLook(l); void window.cardume.officeSaveLook(a.chave, l); };
  const [prova, setProva] = useState(0);
  const rosto = { nome: a.nome, rosto: a.agente?.rosto, cor: a.agente?.cor, humor: a.agente?.humor };
  const mini = (l: OfficeLook) => <DressedFace {...rosto} look={l} size={38} />;
  const move = look.comemoracao && look.comemoracao !== 'auto' ? look.comemoracao : 'pulo';
  return (
    <div className="flex flex-col gap-5">
      <div className="flex h-[132px] items-end justify-center rounded-lg pb-4" style={{ background: 'radial-gradient(70% 90% at 50% 100%, #7c4dff55, transparent)' }}>
        <span key={prova} className={prova ? `of-mv of-mv-${move}` : undefined}><DressedFace {...rosto} look={look} size={92} live follow /></span>
      </div>
      <Grade titulo="Chapéu" itens={ACCESSORIES.map((x) => ({ id: x.id, nome: x.nome, ver: mini({ chapeu: x.id }) }))} valor={look.chapeu ?? 'nenhum'} onChange={(chapeu) => muda({ chapeu, corChapeu: undefined })} />
      {look.chapeu && look.chapeu !== 'nenhum' && <Cores valor={look.corChapeu ?? ACCESSORIES.find((x) => x.id === look.chapeu)!.cor} onChange={(corChapeu) => muda({ corChapeu })} />}
      <Grade titulo="Óculos" itens={GLASSES.map((x) => ({ id: x.id, nome: x.nome, ver: mini({ oculos: x.id }) }))} valor={look.oculos ?? 'nenhum'} onChange={(oculos) => muda({ oculos })} />
      <Grade titulo="Pescoço" itens={NECKS.map((x) => ({ id: x.id, nome: x.nome, ver: mini({ pescoco: x.id }) }))} valor={look.pescoco ?? 'nenhum'} onChange={(pescoco) => muda({ pescoco, corPescoco: undefined })} />
      {look.pescoco && look.pescoco !== 'nenhum' && <Cores valor={look.corPescoco ?? NECKS.find((x) => x.id === look.pescoco)!.cor} onChange={(corPescoco) => muda({ corPescoco })} />}
      <Section title="Comemoração">
        <div className="flex gap-2"><Pick value={look.comemoracao ?? 'auto'} options={MOVES} onChange={(comemoracao) => { muda({ comemoracao }); setProva((n) => n + 1); }} /><Button size="icon" className="size-[38px]" title="Ver" onClick={() => setProva((n) => n + 1)}><Play /></Button></div>
      </Section>
      <Section title="Voz">
        <div className="flex gap-2"><Pick value={look.voz ?? ''} options={[{ id: '', nome: 'Automática' }, ...vozes.map((v) => ({ id: v.name, nome: v.name.replace(/^Microsoft /, ''), hint: v.lang }))]} onChange={(voz) => muda({ voz: voz || undefined })} /><Button size="icon" className="size-[38px]" title="Ouvir" onClick={() => speak(`Oi, eu sou ${a.titulo}. Terminei a tarefa.`, look)}><Volume2 /></Button></div>
        <Faixa nome="Tom" valor={look.tom ?? 1} onChange={(tom) => muda({ tom })} />
        <Faixa nome="Velocidade" valor={look.velocidade ?? 1} onChange={(velocidade) => muda({ velocidade })} />
      </Section>
      <button onClick={() => nav.editAgent(a.nome, a.agente?.origem, a.agente?.arquivo)} className="text-left text-xs text-text-muted hover:text-text">O rosto, a cor e o humor ficam no arquivo do agente. <span className="text-accent-text">Editar agente</span></button>
    </div>
  );
}
function Grade<T extends string>({ titulo, itens, valor, onChange }: { titulo: string; itens: { id: T; nome: string; ver: ReactNode }[]; valor: T; onChange: (v: T) => void }) {
  return (
    <Section title={titulo}>
      <div className="grid grid-cols-5 gap-1.5">
        {itens.map((x) => <button key={x.id} title={x.nome} aria-label={x.nome} aria-pressed={x.id === valor} onClick={() => onChange(x.id)} className={cn('flex h-[58px] items-end justify-center rounded-lg border pb-1.5 transition-colors', x.id === valor ? 'border-accent-text bg-accent/20' : 'border-transparent bg-black/20 hover:bg-white/[0.06]')}>{x.ver}</button>)}
      </div>
    </Section>
  );
}
export function Cores({ valor, onChange, cores = CORES }: { valor?: string; onChange: (c: string) => void; cores?: string[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {cores.map((c) => <button key={c} type="button" aria-label={`Cor ${c}`} aria-pressed={valor === c} onClick={() => onChange(c)} className={cn('size-6 rounded-full border border-white/15', valor === c && 'ring-2 ring-white ring-offset-2 ring-offset-[#1c1a26]')} style={{ background: c }} />)}
      <label title="Outra cor" className="relative size-6 cursor-pointer overflow-hidden rounded-full border border-white/15" style={{ background: 'conic-gradient(red,yellow,lime,cyan,blue,magenta,red)' }}><input type="color" value={valor ?? '#7c4dff'} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" /></label>
    </div>
  );
}
export function Faixa({ nome, valor, onChange, min = 0.5, max = 2, passo = 0.1, fmt }: { nome: string; valor: number; onChange: (v: number) => void; min?: number; max?: number; passo?: number; fmt?: (v: number) => string }) {
  const [v, setV] = useState(valor);
  useEffect(() => setV(valor), [valor]);
  return (
    <label className="flex items-center gap-3 px-1 text-sm text-text-muted"><span className="w-20 shrink-0">{nome}</span>
      <input type="range" min={min} max={max} step={passo} value={v} onChange={(e) => setV(Number(e.target.value))} onPointerUp={() => onChange(v)} onKeyUp={() => onChange(v)} className="h-1 min-w-0 flex-1 cursor-pointer accent-[var(--accent)]" />
      <span className="w-9 text-right tabular-nums text-text-secondary">{fmt ? fmt(v) : v.toFixed(1)}</span>
    </label>
  );
}
export function Vazio({ children }: { children: ReactNode }) { return <p className="rounded-lg bg-black/20 px-3 py-4 text-center text-sm text-text-muted">{children}</p>; }
