import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AlarmClock, CalendarClock, ChevronDown, ChevronUp, Coffee, Columns3, Maximize2, Pause, Play, Plus, Star, Users, Workflow, X } from 'lucide-react';
import type { OfficeTaskInput } from '../../../../shared/office';
import { isTable, type OfficeLayout } from '../../../../shared/office-layout';
import { agendaInScope, centralTable, roomScope, setCentral, type RoomScope } from '../../../../shared/office-scope';
import { useOffice, whenLabel, useAgora } from '@/lib/office';
import { cn, errMsg } from '@/lib/utils';
import { Button } from '../ui/button';
import { Kanban, novaTarefa } from './Board';
import { Chip, LayerCtx, Segment, useOfficeNav, Who, type Pop } from './bits';
import { DailyBoard, useDailyCall } from './Daily';
import { FlowBoard, type FlowInfo } from './Flow';
import { TeamCards } from './Teams';

/** Onde a pessoa deixou o popup, a partir do meio. Vale enquanto o app está aberto. */
let lugar = { x: 0, y: 0 };
/** O maior tamanho de cada um. A altura segue o conteúdo até esse limite: com pouco a mostrar, cobre pouco da planta. */
const TAM: Record<Pop['tipo'], { w: number; h: number }> = { quadro: { w: 1080, h: 640 }, daily: { w: 820, h: 600 }, equipes: { w: 760, h: 520 }, agenda: { w: 560, h: 480 }, workflows: { w: 720, h: 600 } };
const ICONE = { quadro: <Columns3 />, daily: <Coffee />, equipes: <Users />, agenda: <CalendarClock />, workflows: <Workflow /> };
const NOME = { quadro: 'Quadro', daily: 'Daily', equipes: 'Equipes', agenda: 'Agenda', workflows: 'Workflows' };

/** Popup aberto a partir de um móvel: fica no meio, sem escurecer a planta, que continua viva em volta. */
export function OfficePopup({ pop, layout, margem, onClose, onPop, onPrevia, onConversa }: { pop: Pop; layout: OfficeLayout; /** Coberto à direita (ficha do agente). */ margem: number; onClose: () => void; onPop: (p: Pop) => void; /** Mostra na planta o trilho de um workflow que ainda não roda. */ onPrevia: (f?: FlowInfo) => void; onConversa: (chatId: string) => void }) {
  const { st, projects } = useOffice();
  const nav = useOfficeNav();
  const [todos, setTodos] = useState(false);
  const [recolhido, setRecolhido] = useState(false);
  const recolhidoRef = useRef(recolhido);
  recolhidoRef.current = recolhido;
  const [form, setForm] = useState<OfficeTaskInput | null>(null);
  const [camada, setCamada] = useState<HTMLElement | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const equipes = st?.equipes;
  const daSala = useMemo(() => roomScope(layout, pop.espaco, equipes ?? []), [layout, pop.espaco, equipes]);
  const escopo = todos ? undefined : daSala;
  const mesa = layout.itens.find((i) => i.id === pop.mesa && isTable(i.tipo));
  const central = centralTable(layout);
  const chama = useDailyCall(escopo, escopo ? mesa : central);

  // Arrastar pelo título: direto no elemento, sem redesenhar o conteúdo. Nunca sai da planta.
  const poe = (x: number, y: number) => {
    const a = area.current, c = caixa.current;
    if (!a || !c) return;
    // Recolhido, encosta em cima da barra de baixo e devolve a planta; aberto, volta para onde estava.
    if (recolhidoRef.current) { c.style.transform = ''; return; }
    const mx = Math.max(0, (a.clientWidth - c.offsetWidth) / 2 - 8), my = Math.max(0, (a.clientHeight - c.offsetHeight) / 2 - 8);
    lugar = { x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) };
    c.style.transform = `translate(${lugar.x}px, ${lugar.y}px)`;
  };
  useEffect(() => { poe(lugar.x, lugar.y); const o = new ResizeObserver(() => poe(lugar.x, lugar.y)); if (area.current) o.observe(area.current); if (caixa.current) o.observe(caixa.current); return () => o.disconnect(); }, []);
  useEffect(() => { poe(lugar.x, lugar.y); }, [recolhido]);
  const pega = useRef<{ x: number; y: number }>(undefined);

  // Esc: sai do campo, volta uma tela dentro do popup e só depois fecha. Menus e diálogos cuidam do próprio Esc.
  const fecha = useRef(onClose);
  fecha.current = onClose;
  useEffect(() => {
    caixa.current?.focus({ preventScroll: true });
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement;
      if (e.key !== 'Escape' || e.defaultPrevented || alvo.closest?.('[role=menu],[data-local-escape]') || document.querySelector('[role=dialog][data-state=open]')) return;
      e.preventDefault();
      if (alvo.matches?.('input,textarea') && caixa.current?.contains(alvo)) { alvo.blur(); caixa.current.focus({ preventScroll: true }); return; }
      const voltar = [...(caixa.current?.querySelectorAll<HTMLElement>('[data-voltar]') ?? [])].at(-1);
      if (voltar) voltar.click(); else fecha.current();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  if (!st) return null;
  const { w, h } = TAM[pop.tipo];
  const espaco = escopo?.sala.id;
  const expande = () => (pop.tipo === 'agenda' || pop.tipo === 'workflows' ? nav.openTab(pop.tipo) : nav.go(pop.tipo, { espaco }));
  const fixa = () => { if (mesa) void window.cardume.officeSaveLayout(setCentral(layout, mesa.id)).then(() => onPop({ tipo: 'daily', mesa: mesa.id })); };
  return (
    <div ref={area} className={cn('pointer-events-none absolute inset-y-0 left-0 z-[15] flex justify-center overflow-hidden', recolhido ? 'items-end pb-[66px]' : 'items-center')} style={{ right: margem }}>
      <div ref={caixa} data-ui role="dialog" aria-label={`${NOME[pop.tipo]}${escopo ? ` · ${escopo.sala.nome}` : ''}`} tabIndex={-1}
        className="of-vidro pop pointer-events-auto relative flex max-h-[var(--alto)] flex-col overflow-hidden rounded-2xl outline-none data-alto:has-[[data-camada]]:h-[var(--alto)] [animation-fill-mode:none]"
        // Com uma tarefa ou equipe aberta dentro dele, a altura é a cheia.
        data-alto={!recolhido || undefined}
        style={{ '--alto': `min(${h}px, max(72%, min(420px, 100% - 24px)))`, width: `min(${recolhido ? 520 : w}px, max(78%, min(640px, 100% - 24px)))`, background: 'rgb(22 20 30)' } as CSSProperties}>
        <header className="flex h-[52px] shrink-0 cursor-grab touch-none items-center gap-2.5 border-b border-white/[0.07] pl-4 pr-2 active:cursor-grabbing"
          onPointerDown={(e) => { if (recolhido || e.button || (e.target as Element).closest('button')) return; e.currentTarget.setPointerCapture(e.pointerId); pega.current = { x: e.clientX - lugar.x, y: e.clientY - lugar.y }; }}
          onPointerMove={(e) => { if (pega.current) poe(e.clientX - pega.current.x, e.clientY - pega.current.y); }}
          onPointerUp={() => { pega.current = undefined; }} onPointerCancel={() => { pega.current = undefined; }} onDoubleClick={(e) => { if (!(e.target as Element).closest('button')) poe(0, 0); }}>
          <span className="text-accent-text [&_svg]:size-4">{ICONE[pop.tipo]}</span>
          <h2 className="min-w-0 truncate text-md font-semibold">{NOME[pop.tipo]}</h2>
          {daSala ? <Segment className="min-w-0" value={todos ? 'todos' : 'sala'} onChange={(v) => setTodos(v === 'todos')} options={[{ id: 'sala', nome: <span className="max-w-[140px] truncate">{daSala.sala.nome}</span>, title: 'Só o que é desta sala' }, { id: 'todos', nome: 'Todo o escritório' }]} />
            : <span className="truncate text-xs text-text-muted">Todo o escritório</span>}
          <span className="flex-1" />
          {!recolhido && !form && pop.tipo === 'quadro' && <Button size="sm" variant="primary" disabled={!projects.length} onClick={() => setForm(novaTarefa(projects, undefined, escopo))}><Plus />Nova tarefa</Button>}
          {!recolhido && pop.tipo === 'daily' && <Button size="sm" variant="primary" disabled={chama.rolando || !chama.quantos} onClick={chama.chama}><Play />{chama.rolando ? 'Acontecendo' : escopo ? 'Chamar a sala' : 'Chamar todos'}</Button>}
          {!recolhido && pop.tipo === 'agenda' && <Button size="sm" variant="primary" onClick={() => nav.openSchedule('novo')}><Plus />Novo</Button>}
          <span className="flex">
            <Aperta nome={recolhido ? 'Abrir' : 'Recolher'} onClick={() => setRecolhido((v) => !v)}>{recolhido ? <ChevronDown /> : <ChevronUp />}</Aperta>
            <Aperta nome="Abrir na tela cheia" onClick={expande}><Maximize2 /></Aperta>
            <Aperta nome="Fechar (Esc)" onClick={onClose}><X /></Aperta>
          </span>
        </header>
        <LayerCtx.Provider value={camada}>
          <div ref={setCamada} className={cn('relative flex min-h-0 flex-auto flex-col', recolhido && 'hidden')}>
            <div className={cn('flex min-h-0 flex-auto flex-col gap-3 overflow-y-auto p-3', pop.tipo === 'quadro' && 'min-h-[340px]')}>
              {st.ajustes.pausado && pop.tipo === 'quadro' && <p className="flex items-center gap-2 rounded-md bg-warning/10 px-3 py-1.5 text-sm text-warning"><Pause className="size-4" /><span className="flex-1">Trabalho novo pausado</span><Button size="sm" variant="light" onClick={() => void window.cardume.officeSaveSettings({ pausado: false })}>Retomar</Button></p>}
              {chama.erro && pop.tipo === 'daily' && <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-text">{chama.erro}</p>}
              {pop.tipo === 'quadro' && <Kanban escopo={escopo} form={form} setForm={setForm} />}
              {pop.tipo === 'equipes' && <TeamCards escopo={escopo} onQuadro={() => onPop({ tipo: 'quadro', espaco: pop.espaco })} />}
              {pop.tipo === 'daily' && <DailyBoard escopo={escopo} />}
              {pop.tipo === 'agenda' && <AgendaList escopo={escopo} />}
              {pop.tipo === 'workflows' && <FlowBoard foco={pop.fluxo} onPrevia={onPrevia} onConversa={onConversa} novaTarefa={projects.length ? () => novaTarefa(projects) : undefined} />}
            </div>
          </div>
        </LayerCtx.Provider>
        {pop.tipo === 'daily' && !recolhido && mesa && (
          <footer className="flex h-11 shrink-0 items-center gap-2 border-t border-white/[0.07] px-4 text-xs text-text-muted">
            <Star className={cn('size-3.5', mesa.id === central?.id && 'text-[#ffd23f]')} fill={mesa.id === central?.id ? 'currentColor' : 'none'} />
            <span className="flex-1">{mesa.id === central?.id ? mesa.central ? 'Esta é a mesa da daily geral.' : 'A daily geral acontece aqui até você escolher outra mesa.' : 'A daily desta mesa é só da sala.'}</span>
            <Button size="sm" variant="ghost" onClick={() => nav.go('conversas')}>Reuniões</Button>
            {!mesa.central && <Button size="sm" onClick={fixa}>Usar para a daily geral</Button>}
          </footer>
        )}
      </div>
    </div>
  );
}
const Aperta = ({ nome, onClick, children }: { nome: string; onClick: () => void; children: ReactNode }) => <button title={nome} aria-label={nome} onClick={onClick} className="flex size-8 items-center justify-center rounded-full text-text-muted hover:bg-white/10 hover:text-text [&_svg]:size-4">{children}</button>;

/** Os agendamentos, com quem trabalha em cada um e quando. */
function AgendaList({ escopo }: { escopo?: RoomScope }) {
  const { st, nome, projects } = useOffice();
  const nav = useOfficeNav();
  const agora = useAgora(20_000);
  const lista = (st?.agenda ?? []).filter((a) => !escopo || agendaInScope(a, escopo)).sort((a, b) => (a.proximaEm ?? Infinity) - (b.proximaEm ?? Infinity));
  const [erro, setErro] = useState<string>();
  if (!lista.length) return <div className="m-auto flex max-w-[320px] py-8 flex-col items-center gap-2 text-center text-sm text-text-muted"><AlarmClock className="size-6" />Nenhum agendamento{escopo ? ' nesta sala' : ''}. Um agente pode começar sozinho nos horários que você escolher.</div>;
  return (
    <>
      {erro && <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-text">{erro}</p>}
      <ul className="flex flex-col gap-1.5">{lista.map((a) => {
        const rodando = a.ultima?.estado === 'rodando';
        return (
          <li key={a.id} className={cn('flex items-center gap-3 rounded-lg bg-surface px-3 py-2.5', !a.ativo && !rodando && 'opacity-55')}>
            <span className="w-[92px] shrink-0 text-sm font-semibold tabular-nums">{rodando ? <span className="text-accent-text">Rodando</span> : a.proximaEm ? whenLabel(a.proximaEm, agora) : 'Desligado'}</span>
            <button onClick={() => nav.openSchedule(a.id)} className="min-w-0 flex-1 text-left"><span className="block truncate text-sm font-medium hover:underline">{a.nome}</span><span className="block truncate text-xs text-text-muted">{[a.agentes.map(nome).join(', ') || a.workflow, projects.find((p) => p.id === a.projetoId)?.nome, a.regra].filter(Boolean).join(' · ')}</span></button>
            {a.ultima?.estado === 'erro' && <Chip cor="#ff6069">Falhou</Chip>}
            {a.ultima?.chatId && <Button size="sm" variant="ghost" onClick={() => nav.openChat(a.ultima!.chatId!)}>{rodando ? 'Acompanhar' : 'Última'}</Button>}
            {!rodando && <Button size="icon-sm" title="Rodar agora" onClick={() => { setErro(undefined); void window.cardume.runSchedule(a.id).catch((e) => setErro(errMsg(e))); }}><Play /></Button>}
          </li>
        );
      })}</ul>
    </>
  );
}
