import { useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClock, Ban, Check, ChevronDown, ChevronUp, Clock3, CornerDownRight, Crown, Hourglass, MessageSquare, Minus, Pause, Pencil, Play, Plus, RotateCcw, Square, Trash2, Workflow, Zap } from 'lucide-react';
import { flowColor, PRIORITY_LABEL, stepDone, stepsOf, TASK_COLUMNS, type AgentKey, type OfficeAgenda, type OfficeTask, type OfficeTaskInput, type TaskColumn, type TaskLogKind, type TaskPriority } from '../../../../shared/office';
import { agendaInScope, taskInScope, type RoomScope } from '../../../../shared/office-scope';
import { useMaestro } from '@/lib/maestro';
import { upcoming, useAgora, useOffice, waitText, whenLabel } from '@/lib/office';
import { cn, errMsg, timeLabel } from '@/lib/utils';
import { Button } from '../ui/button';
import { Textarea } from '../ui/input';
import { Switch } from '../ui/settings';
import { Chip, Janela, Page, Pick, PickSala, useOfficeNav, useScope, Who } from './bits';
import { FlowSteps, FlowTrail, retoma } from './Flow';
import { FLOW_COR } from './trilho';
import { TaskForm } from './TaskForm';

const LOG: Record<TaskLogKind, string> = { criada: 'Criada', iniciada: 'Começou', pedido: 'Pediu ajuda', entregue: 'Entregue', devolvida: 'Devolvida', aprovada: 'Aprovada', travada: 'Travou', passada: 'Passada adiante', concluida: 'Concluída', reaberta: 'Reaberta', recusada: 'Pedido recusado' };
const COL_COR: Record<TaskColumn, string> = { fazer: '#979797', fazendo: '#a585ff', revisao: '#ff9412', feito: '#31cf76' };
const PRI: Record<TaskPriority, { cor: string; icone: React.ReactNode }> = { alta: { cor: '#ff6069', icone: <ChevronUp /> }, media: { cor: '#ffd23f', icone: <Minus /> }, baixa: { cor: '#8fd3ff', icone: <ChevronDown /> } };

/** Dá para começar: alguém escolhido, partes definidas, um workflow ou uma equipe de onde tirar alguém. */
const podeComecar = (t: OfficeTask) => !!(t.responsavel || t.equipe || t.etapas?.length || t.fluxo);
/** Tarefa nova já com o que se sabe: o projeto e a equipe da sala, ou o projeto escolhido no quadro. */
export const novaTarefa = (projects: { id: string }[], projeto?: string, escopo?: RoomScope): OfficeTaskInput => ({
  projetoId: [escopo?.sala.projeto, projeto].find((p) => p && projects.some((x) => x.id === p)) ?? projects[0]!.id, titulo: '',
  ...(escopo?.equipes.length === 1 ? { equipe: escopo.equipes[0]!.id } : {}),
});

/** A tela cheia do quadro. `espaco`: só o que é de uma sala. */
export function Board({ espaco }: { espaco?: string }) {
  const { st, projects } = useOffice();
  const nav = useOfficeNav();
  const escopo = useScope(espaco);
  const [projeto, setProjeto] = useState<string>(() => localStorage.getItem('cardume:escritorio:projeto') ?? '');
  const [form, setForm] = useState<OfficeTaskInput | null>(null);
  const [erro, setErro] = useState<string>();
  const existe = projects.some((p) => p.id === projeto);
  const faz = (p: Promise<unknown>) => { setErro(undefined); void p.catch((e) => setErro(errMsg(e))); };
  if (!st) return null;
  const auto = existe && st.automatico.includes(projeto);
  return (
    <Page largo title="Quadro" text="Tarefas que os agentes fazem, pedem uns aos outros e revisam." actions={(
      <div className="flex flex-wrap items-center gap-2">
        <PickSala espaco={espaco} onChange={(id) => nav.go('quadro', { espaco: id })} />
        <Pick className="h-8 w-[200px]" value={existe ? projeto : ''} options={[{ id: '', nome: 'Todos os projetos' }, ...projects.map((p) => ({ id: p.id, nome: p.nome }))]} onChange={(v) => { setProjeto(v); localStorage.setItem('cardume:escritorio:projeto', v); }} />
        {existe && <label title="As tarefas com responsável começam sozinhas, na ordem, até o limite dos ajustes" className="flex h-8 items-center gap-2 rounded-md bg-surface px-2.5 text-sm text-text-secondary"><Zap className={cn('size-4', auto ? 'text-[#ffd23f]' : 'text-text-muted')} />Automático<Switch label="Modo automático" checked={auto} onChange={(v) => faz(window.cardume.officeAutoBoard(projeto, v))} /></label>}
        <Button title={st.ajustes.pausado ? 'Voltar a abrir trabalho novo' : 'Segurar todo trabalho novo do quadro'} onClick={() => faz(window.cardume.officeSaveSettings({ pausado: !st.ajustes.pausado }))} className={cn(st.ajustes.pausado && 'bg-warning/15 text-warning')}>{st.ajustes.pausado ? <><Play />Retomar</> : <><Pause />Pausar</>}</Button>
        <Button variant="primary" disabled={!projects.length} onClick={() => setForm(novaTarefa(projects, projeto, escopo))}><Plus />Nova tarefa</Button>
      </div>
    )}>
      {erro && <p role="alert" className="-mt-2 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-text">{erro}</p>}
      <Kanban projeto={existe ? projeto : undefined} escopo={escopo} form={form} setForm={setForm} />
    </Page>
  );
}

/** As quatro colunas, na tela cheia ou num popup da planta. As partes de uma tarefa aparecem dentro dela. */
export function Kanban({ projeto, escopo, form, setForm }: { projeto?: string; escopo?: RoomScope; form: OfficeTaskInput | null; setForm: (t: OfficeTaskInput | null) => void }) {
  const { st, projects } = useOffice();
  const agora = useAgora(20_000);
  const [aberta, setAberta] = useState<string>();
  const [editando, setEditando] = useState<string>();
  const [arrasta, setArrasta] = useState<string>();
  const [sobre, setSobre] = useState<TaskColumn>();
  const [erro, setErro] = useState<string>();
  const todas = useMemo(() => st?.tarefas ?? [], [st?.tarefas]);
  const tarefas = useMemo(() => todas.filter((t) => !t.etapa && (!projeto || t.projetoId === projeto) && (!escopo || taskInScope(t, escopo))).sort((a, b) => a.ordem - b.ordem || a.criadoEm - b.criadoEm), [todas, projeto, escopo]);
  const agenda = upcoming(st?.agenda ?? [], agora).filter((a) => (!projeto || a.projetoId === projeto) && (!escopo || agendaInScope(a, escopo)));
  const tarefa = todas.find((t) => t.id === aberta);
  const edita = todas.find((t) => t.id === editando);
  const faz = (p: Promise<unknown>) => { setErro(undefined); void p.catch((e) => setErro(errMsg(e))); };
  const solta = (col: TaskColumn) => {
    setSobre(undefined);
    const t = tarefas.find((x) => x.id === arrasta);
    setArrasta(undefined);
    if (!t || t.coluna === col) return;
    if (col === 'fazendo' && !podeComecar(t)) return setEditando(t.id);
    faz(window.cardume.officeUpdateTask(t.id, { coluna: col, ordem: Math.max(0, ...tarefas.filter((x) => x.coluna === col).map((x) => x.ordem)) + 1 }));
  };
  if (!st) return null;
  return (
    <div className="@container flex shrink-0 grow flex-col gap-3">
      {erro && <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-text">{erro}</p>}
      {!projects.length && <p className="text-sm text-text-muted">Adicione um projeto na aba Projetos: cada tarefa roda na pasta de um projeto.</p>}
      <div className="grid shrink-0 grow grid-cols-4 gap-3 @max-[700px]:grid-cols-2">
        {TASK_COLUMNS.map((c) => {
          const lista = tarefas.filter((t) => t.coluna === c.id);
          const horas = agenda.filter((a) => (a.ultima?.estado === 'rodando' ? c.id === 'fazendo' : c.id === 'fazer'));
          return (
            <section key={c.id} aria-label={c.nome} onDragOver={(e) => { e.preventDefault(); if (sobre !== c.id) setSobre(c.id); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(undefined); }} onDrop={() => solta(c.id)}
              className={cn('flex min-h-[180px] min-w-0 flex-col gap-2 rounded-card border p-2 transition-colors', sobre === c.id && arrasta ? 'border-accent/60 bg-accent/10' : 'border-transparent bg-sidebar')}>
              <header className="flex h-7 items-center gap-2 px-1.5"><span className="size-2 rounded-full" style={{ background: COL_COR[c.id] }} /><h2 className="text-sm font-semibold">{c.nome}</h2><span className="text-xs tabular-nums text-text-muted">{lista.length}</span>
                {c.id === 'fazer' && !!projects.length && <button title="Nova tarefa" onClick={() => setForm(novaTarefa(projects, projeto, escopo))} className="ml-auto flex size-6 items-center justify-center rounded text-text-muted hover:bg-surface-hover hover:text-text"><Plus className="size-4" /></button>}
              </header>
              {lista.map((t) => <Card key={t.id} t={t} todas={todas} mostraProjeto={!projeto} onOpen={() => setAberta(t.id)} onEdit={() => setEditando(t.id)} faz={faz} arrastando={arrasta === t.id} onDragStart={() => setArrasta(t.id)} onDragEnd={() => { setArrasta(undefined); setSobre(undefined); }} />)}
              {horas.map((a) => <AgendaCard key={a.id} a={a} agora={agora} />)}
              {!lista.length && !horas.length && <p className="px-2 py-6 text-center text-xs text-text-dim">{c.id === 'fazer' ? 'Nada na fila' : c.id === 'feito' ? 'Nada pronto ainda' : 'Vazio'}</p>}
            </section>
          );
        })}
      </div>
      {form && <TaskForm inicial={form} salas={escopo?.agentes} onClose={() => setForm(null)} />}
      {edita && <TaskForm key={edita.id} inicial={edita} tarefa={edita} salas={escopo?.agentes} onClose={() => setEditando(undefined)} />}
      {tarefa && !edita && <TaskDetail t={tarefa} todas={todas} onEdit={() => setEditando(tarefa.id)} onClose={() => setAberta(undefined)} />}
    </div>
  );
}

/** Um agendamento no quadro: tracejado, porque quem começa é o relógio. */
function AgendaCard({ a, agora }: { a: OfficeAgenda; agora: number }) {
  const { nome } = useOffice();
  const nav = useOfficeNav();
  const rodando = a.ultima?.estado === 'rodando';
  return (
    <button onClick={() => (rodando && a.ultima?.chatId ? nav.openChat(a.ultima.chatId) : nav.openSchedule(a.id))} title={rodando ? 'Abrir a conversa' : `Agendamento: ${a.regra}`}
      className="flex flex-col gap-1.5 rounded-lg border border-dashed border-border-strong p-2.5 text-left hover:bg-surface">
      <span className="flex items-center gap-1.5 text-xs text-text-muted"><AlarmClock className={cn('size-3.5', rodando ? 'text-accent-text' : 'text-[#ffd23f]')} />{rodando ? 'Rodando agora' : whenLabel(a.proximaEm!, agora)}</span>
      <span className="line-clamp-2 text-sm font-medium leading-[18px]">{a.nome}</span>
      {!!a.agentes.length && <span className="flex min-w-0 items-center gap-1.5 text-xs text-text-secondary"><Faces xs={a.agentes} vivo={rodando} /><span className="truncate">{a.agentes.length === 1 ? nome(a.agentes[0]!) : a.workflow ?? `${a.agentes.length} agentes`}</span></span>}
      {!a.agentes.length && a.workflow && <span className="text-xs text-text-dim">{a.workflow}</span>}
    </button>
  );
}
/** Rostos em fila, um por cima do outro. */
function Faces({ xs, vivo, size = 22 }: { xs: AgentKey[]; vivo?: boolean; size?: number }) {
  const { porChave } = useOffice();
  return <span className="flex shrink-0 -space-x-1.5">{xs.slice(0, 4).map((k) => <Who key={k} a={porChave.get(k)} size={size} vivo={vivo} />)}{xs.length > 4 && <span className="flex items-center justify-center rounded-full bg-surface-hover text-[10px] font-semibold text-text-muted" style={{ width: size, height: size }}>+{xs.length - 4}</span>}</span>;
}

function Card({ t, todas, mostraProjeto, onOpen, onEdit, faz, arrastando, onDragStart, onDragEnd }: { t: OfficeTask; todas: OfficeTask[]; mostraProjeto: boolean; onOpen: () => void; onEdit: () => void; faz: (p: Promise<unknown>) => void; arrastando: boolean; onDragStart: () => void; onDragEnd: () => void }) {
  const { porChave, projects, st, nome } = useOffice();
  const nav = useOfficeNav();
  const equipe = st?.equipes.find((e) => e.id === t.equipe);
  const quem = t.revisando ?? t.responsavel;
  const partes = stepsOf(t, todas);
  const passos = t.fluxo?.passos ?? [], passo = passos.findIndex((p) => !stepDone(p));
  const daVez = t.coluna === 'fazendo' && passo >= 0 ? passos[passo]! : undefined, pergunta = daVez?.estado === 'espera';
  const travada = partes.find((p) => p.tarefa?.bloqueio);
  const fila = st?.filas[t.id], espera = waitText(fila, { st, nome });
  const vez = partes.filter((p) => p.tarefa && !p.feita && t.coluna === 'fazendo');
  const para = (e: React.MouseEvent, f: () => void) => { e.stopPropagation(); f(); };
  // O Maestro acabou de mexer nesta: ela brilha e vem para a vista.
  const doMaestro = useMaestro((s) => s.cena?.foco?.tarefa === t.id);
  const caixa = useRef<HTMLElement>(null);
  useEffect(() => { if (doMaestro) caixa.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [doMaestro]);
  return (
    <article ref={caixa} draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart(); }} onDragEnd={onDragEnd} onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(); }} tabIndex={0} role="button" aria-label={t.titulo}
      className={cn('fade-up flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 text-left outline-none transition-[background,opacity] hover:bg-surface-raised focus-visible:border-accent', arrastando && 'opacity-40', doMaestro && 'mz-carta')}>
      <div className="flex items-start gap-1.5">
        <span title={`Prioridade ${PRIORITY_LABEL[t.prioridade].toLowerCase()}`} className="mt-0.5 shrink-0 [&_svg]:size-4" style={{ color: PRI[t.prioridade].cor }}>{PRI[t.prioridade].icone}</span>
        <h3 className="line-clamp-3 min-w-0 flex-1 text-sm font-medium leading-[18px]">{t.titulo}</h3>
      </div>
      {t.pedidoPor && <p className="flex items-center gap-1 text-xs text-text-muted"><CornerDownRight className="size-3" />Pedido de {nome(t.pedidoPor)}</p>}
      {(t.bloqueio || travada) && <p className="rounded-md bg-danger/10 px-2 py-1 text-xs text-danger-text"><span className="line-clamp-2 break-words">{t.bloqueio ?? `${nome(travada!.etapa.agente)} travou: ${travada!.tarefa!.bloqueio}`}</span></p>}
      {t.fluxo && t.coluna !== 'feito' && <FlowTrail passos={passos} size={20} max={6} />}
      {pergunta && t.chatId && <div className="flex items-center gap-1.5 rounded-md bg-warning/10 p-1.5 pl-2 text-xs text-warning"><span className="min-w-0 flex-1 truncate">{nome(daVez!.agente)} perguntou</span><Button size="sm" variant="light" className="h-6 px-2" onClick={(e) => para(e, () => nav.openChat(t.chatId!))}>Responder</Button></div>}
      {!!partes.length && t.coluna !== 'feito' && (
        <div className="flex items-center gap-1" title={partes.map((p) => `${nome(p.etapa.agente)}: ${p.feita ? 'pronta' : p.tarefa?.bloqueio ? 'travada' : p.tarefa?.coluna === 'fazendo' ? 'fazendo' : 'a fazer'}`).join('\n')}>
          {partes.map((p) => <span key={p.etapa.id} className={cn('h-1 flex-1 rounded-full', p.feita ? 'bg-success' : p.tarefa?.bloqueio ? 'bg-danger' : p.tarefa?.coluna === 'fazendo' ? 'pulse bg-accent-text' : 'bg-white/10')} />)}
          <span className="ml-1 text-[11px] tabular-nums text-text-muted">{partes.filter((p) => p.feita).length}/{partes.length}</span>
        </div>
      )}
      {t.aguardaOk && <div className="flex flex-wrap items-center justify-end gap-1.5 rounded-md bg-warning/10 p-1.5 pl-2 text-xs text-warning"><span className="w-full">Precisa do seu OK</span><Button size="sm" className="h-6 px-2" onClick={(e) => para(e, () => faz(window.cardume.officeAnswerTask(t.id, false)))}>Recusar</Button><Button size="sm" variant="light" className="h-6 px-2" onClick={(e) => para(e, () => faz(window.cardume.officeAnswerTask(t.id, true)))}>Começar</Button></div>}
      <div className="flex flex-wrap items-center gap-1.5">
        {t.fluxo && !t.revisando ? <span className="flex min-w-0 max-w-full items-center gap-1.5 text-xs text-text-secondary"><Workflow className="size-3.5 shrink-0" style={{ color: flowColor(t.fluxo.nome) }} /><span className="truncate">{t.fluxo.nome}{daVez && ` · ${passo + 1}/${passos.length}`}</span></span> : partes.length && !t.revisando ? <span className="flex min-w-0 items-center gap-1.5 text-xs text-text-secondary"><Faces xs={[...new Set((vez.length ? vez : partes).map((p) => p.etapa.agente))]} vivo={!!vez.length} /><span className="truncate">{vez.length === 1 ? nome(vez[0]!.etapa.agente) : vez.length ? `${vez.length} trabalhando` : t.coluna === 'fazendo' && quem ? `${nome(quem)} fecha` : `${partes.length} agentes`}</span></span> : quem ? <span className="flex min-w-0 items-center gap-1.5 text-xs text-text-secondary"><Who a={porChave.get(quem)} size={22} vivo={t.coluna === 'fazendo' || !!t.revisando} /><span className="truncate">{nome(quem)}</span></span> : <span className="text-xs text-text-dim">Sem responsável</span>}
        {equipe && <Chip cor={equipe.cor}>{equipe.nome}</Chip>}
        {mostraProjeto && <Chip>{projects.find((p) => p.id === t.projetoId)?.nome ?? '?'}</Chip>}
        {(t.naFila || fila) && <Chip title={espera.inteiro} cor={fila ? FLOW_COR.fila : undefined}><Clock3 />{espera.curto}</Chip>}
        {!!t.espera?.length && !partes.length && <Chip><Hourglass />espera {t.espera.length}</Chip>}
        {t.voltas > 0 && <Chip title="Voltas de revisão"><RotateCcw />{t.voltas}</Chip>}
        <span className="ml-auto flex gap-1">
          {t.chatId && <Button size="icon-sm" variant="ghost" className="size-6" title="Abrir a conversa" onClick={(e) => para(e, () => nav.openChat(t.chatId!))}><MessageSquare /></Button>}
          {t.coluna === 'fazer' && !t.aguardaOk && !t.naFila && <Button size="icon-sm" className="size-6 bg-accent/20 text-accent-text hover:bg-accent/35" title={podeComecar(t) ? 'Começar' : 'Escolher quem faz'} onClick={(e) => para(e, () => (podeComecar(t) ? faz(window.cardume.officeStartTask(t.id)) : onEdit()))}><Play fill="currentColor" className="!size-3" /></Button>}
          {(t.coluna === 'fazendo' || t.naFila) && <Button size="icon-sm" variant="ghost" className="size-6" title="Parar" onClick={(e) => para(e, () => faz(window.cardume.officeStopTask(t.id)))}><Square fill="currentColor" className="!size-3" /></Button>}
        </span>
      </div>
    </article>
  );
}

function TaskDetail({ t, todas, onEdit, onClose }: { t: OfficeTask; todas: OfficeTask[]; onEdit: () => void; onClose: () => void }) {
  const { st, porChave, projects, nome } = useOffice();
  const nav = useOfficeNav();
  const [nota, setNota] = useState('');
  const [erro, setErro] = useState<string>();
  const faz = (p: Promise<unknown>, fecha = false) => { setErro(undefined); void p.then(() => { if (fecha) onClose(); }).catch((e) => setErro(errMsg(e))); };
  const pai = todas.find((x) => x.id === t.pai);
  const partes = stepsOf(t, todas);
  const equipe = st?.equipes.find((e) => e.id === t.equipe);
  const suaVez = t.coluna === 'revisao' && !t.revisando;
  const fila = st?.filas[t.id];
  return (
    <Janela onClose={onClose} title={t.titulo} description={[projects.find((p) => p.id === t.projetoId)?.nome ?? 'Projeto', t.naFila ? 'Na fila' : TASK_COLUMNS.find((c) => c.id === t.coluna)!.nome, equipe?.nome, `Prioridade ${PRIORITY_LABEL[t.prioridade].toLowerCase()}`].filter(Boolean).join(' · ')} className="w-[min(680px,calc(100vw-32px))]">
      <div className="flex flex-col gap-4">
        {t.bloqueio && <p className="flex gap-2 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-text"><Ban className="mt-0.5 size-4 shrink-0" />{t.bloqueio}</p>}
        {(fila || t.naFila) && <p className="flex gap-2 rounded-md px-3 py-2 text-sm" style={{ color: FLOW_COR.fila, background: `${FLOW_COR.fila}1a` }}><Clock3 className="mt-0.5 size-4 shrink-0" />{waitText(fila, { st, nome }).inteiro}</p>}
        {pai && <p className="text-xs text-text-muted">Pedida por {t.pedidoPor ? nome(t.pedidoPor) : 'um colega'} para a tarefa “{pai.titulo}”.</p>}
        {t.detalhe && <p className="selectable whitespace-pre-wrap text-sm text-text-secondary">{t.detalhe}</p>}
        {!!t.criterios?.length && <div><h3 className="mb-1 text-xs font-medium text-text-muted">Pronto quando</h3><ul className="flex flex-col gap-1 text-sm text-text-secondary">{t.criterios.map((c, i) => <li key={i} className="flex gap-2"><Check className={cn('mt-0.5 size-3.5 shrink-0', t.coluna === 'feito' ? 'text-success' : 'text-text-dim')} />{c}</li>)}</ul></div>}
        {t.fluxo ? (
          <div><h3 className="mb-2 flex items-center gap-1.5 text-xs font-medium text-text-muted"><Workflow className="size-3.5" style={{ color: flowColor(t.fluxo.nome) }} />Workflow {t.fluxo.nome}{t.revisor && <span>· {nome(t.revisor)} revisa</span>}</h3><div className="rounded-md bg-surface p-3"><FlowSteps passos={t.fluxo.passos} /></div></div>
        ) : partes.length ? (
          <div><h3 className="mb-1.5 text-xs font-medium text-text-muted">Quem faz · {t.ritmo === 'juntos' ? 'ao mesmo tempo' : 'um de cada vez'}</h3>
            <ol className="flex flex-col gap-1.5">{partes.map((p) => <Part key={p.etapa.id} p={p} andando={t.coluna === 'fazendo'} faz={faz} />)}
              {t.responsavel && <li className="flex items-center gap-2.5 px-2.5 py-1 text-sm text-text-muted"><Crown className="size-4 text-[#ffd23f]" /><Who a={porChave.get(t.responsavel)} size={22} /><span className="min-w-0 flex-1 truncate">{nome(t.responsavel)} fecha a tarefa</span></li>}</ol></div>
        ) : (
          <p className="flex items-center gap-2 text-sm">{t.responsavel ? <><Who a={porChave.get(t.responsavel)} size={26} vivo={t.coluna === 'fazendo'} />{nome(t.responsavel)}</> : <span className="text-text-muted">{equipe ? `Alguém de ${equipe.nome}` : 'Ninguém escolhido ainda'}</span>}{t.revisor && <span className="text-text-muted">· {nome(t.revisor)} revisa</span>}</p>
        )}
        {t.resumo && <div className="rounded-md bg-surface p-3"><h3 className="mb-1 text-xs font-medium text-text-muted">O que foi feito</h3><p className="selectable whitespace-pre-wrap text-sm text-text-secondary">{t.resumo}</p></div>}
        {suaVez && (
          <div className="flex flex-col gap-2 rounded-md border border-warning/30 bg-warning/5 p-3"><p className="text-sm font-medium">Sua revisão</p><Textarea rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="O que falta (para devolver)" />
            <div className="flex justify-end gap-2"><Button disabled={!nota.trim()} onClick={() => faz(window.cardume.officeAnswerTask(t.id, false, nota.trim()), true)}><RotateCcw />Devolver</Button><Button variant="primary" onClick={() => faz(window.cardume.officeAnswerTask(t.id, true, nota.trim() || undefined), true)}><Check />Aprovar</Button></div></div>
        )}
        <div><h3 className="mb-2 text-xs font-medium text-text-muted">Histórico</h3>
          <ol className="flex max-h-[200px] flex-col gap-2 overflow-y-auto border-l border-border-grouped pl-3">{[...t.historico].reverse().map((h, i) => <li key={i} className="text-sm"><span className="flex items-center gap-1.5">{h.agente && <Who a={porChave.get(h.agente)} size={18} />}<strong className="font-medium">{LOG[h.tipo]}</strong>{h.agente && <span className="text-text-muted">{nome(h.agente)}</span>}<span className="ml-auto text-xs text-text-dim">{timeLabel(h.em)}</span></span>{h.texto && <p className="mt-0.5 line-clamp-4 text-xs text-text-muted">{h.texto}</p>}</li>)}</ol></div>
        {erro && <p role="alert" className="text-sm text-danger-text">{erro}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="danger" onClick={() => { if (confirm(`Apagar a tarefa "${t.titulo}"? As conversas dela continuam no projeto.`)) faz(window.cardume.officeDeleteTask(t.id), true); }}><Trash2 />Apagar</Button>
          <Button onClick={onEdit}><Pencil />Editar</Button>
          <span className="flex-1" />
          {t.chatRevisao && <Button onClick={() => nav.openChat(t.chatRevisao!)}><MessageSquare />Revisão</Button>}
          {t.chatId && <Button onClick={() => nav.openChat(t.chatId!)}><MessageSquare />Conversa</Button>}
          {t.bloqueio && t.coluna === 'fazendo' && <Button variant="primary" onClick={() => faz(window.cardume.officeStartTask(t.id))}><RotateCcw />{retoma(t.fluxo?.passos) ?? 'Tentar de novo'}</Button>}
          {t.coluna === 'fazendo' || t.naFila ? <Button onClick={() => faz(window.cardume.officeStopTask(t.id))}><Square />Parar</Button>
            : t.coluna === 'fazer' && !t.aguardaOk && <Button variant="primary" onClick={() => (podeComecar(t) ? faz(window.cardume.officeStartTask(t.id)) : onEdit())}><Play />{podeComecar(t) ? retoma(t.fluxo?.passos) ?? 'Começar' : 'Escolher quem faz'}</Button>}
        </div>
      </div>
    </Janela>
  );
}

/** A parte de um agente: em que pé está, o resultado, a conversa dela e tentar de novo se travou. */
function Part({ p, andando, faz }: { p: ReturnType<typeof stepsOf>[number]; andando: boolean; faz: (x: Promise<unknown>) => void }) {
  const { porChave, nome, st } = useOffice();
  const nav = useOfficeNav();
  const { etapa, tarefa: f, feita } = p;
  const fila = f && st?.filas[f.id];
  const estado = feita ? 'Pronta' : f?.bloqueio ? 'Travou' : f?.espera?.length || f?.aguardaOk ? 'Espera um colega' : f?.coluna === 'fazendo' ? 'Fazendo' : f?.naFila ? 'Na fila' : 'A fazer';
  const cor = feita ? '#31cf76' : f?.bloqueio ? '#ff6069' : f?.coluna === 'fazendo' ? '#a585ff' : undefined;
  return (
    <li className="flex items-start gap-2.5 rounded-md bg-surface p-2.5">
      <Who a={porChave.get(etapa.agente)} size={28} vivo={f?.coluna === 'fazendo' && !f.bloqueio} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm font-medium"><span className="truncate">{nome(etapa.agente)}</span><Chip cor={cor}>{estado}</Chip></p>
        {etapa.oque && <p className="whitespace-pre-wrap text-sm text-text-secondary">{etapa.oque}</p>}
        {f?.bloqueio && <p className="mt-1 text-xs text-danger-text">{f.bloqueio}</p>}
        {fila && !feita && <p className="mt-1 text-xs" style={{ color: FLOW_COR.fila }}>{waitText(fila, { st, nome }).inteiro}</p>}
        {feita && f?.resumo && <p className="selectable mt-1 line-clamp-4 whitespace-pre-wrap text-xs text-text-muted">{f.resumo}</p>}
      </div>
      {f?.chatId && <Button size="icon-sm" variant="ghost" title="Abrir a conversa" onClick={() => nav.openChat(f.chatId!)}><MessageSquare /></Button>}
      {andando && f && !feita && (f.bloqueio || (f.coluna === 'fazer' && !f.naFila)) && <Button size="sm" variant="light" onClick={() => faz(window.cardume.officeStartTask(f.id))}><RotateCcw />Tentar de novo</Button>}
    </li>
  );
}
