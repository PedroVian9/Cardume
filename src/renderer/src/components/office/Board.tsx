import { useMemo, useState } from 'react';
import { Ban, Check, ChevronDown, ChevronUp, Clock3, CornerDownRight, Hourglass, MessageSquare, Minus, Pause, Play, Plus, RotateCcw, Square, Trash2, Zap } from 'lucide-react';
import { keyName, PRIORITY_LABEL, TASK_COLUMNS, type OfficeTask, type OfficeTaskInput, type TaskColumn, type TaskLogKind, type TaskPriority } from '../../../../shared/office';
import { useOffice } from '@/lib/office';
import { cn, errMsg, timeLabel } from '@/lib/utils';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Field, Input, Textarea } from '../ui/input';
import { Switch } from '../ui/settings';
import { Chip, Page, Pick, PickAgent, useOfficeNav, Who } from './bits';

const LOG: Record<TaskLogKind, string> = { criada: 'Criada', iniciada: 'Começou', pedido: 'Pediu ajuda', entregue: 'Entregue', devolvida: 'Devolvida', aprovada: 'Aprovada', travada: 'Travou', passada: 'Passada adiante', concluida: 'Concluída', reaberta: 'Reaberta', recusada: 'Pedido recusado' };
const COL_COR: Record<TaskColumn, string> = { fazer: '#979797', fazendo: '#a585ff', revisao: '#ff9412', feito: '#31cf76' };
const PRI: Record<TaskPriority, { cor: string; icone: React.ReactNode }> = { alta: { cor: '#ff6069', icone: <ChevronUp /> }, media: { cor: '#ffd23f', icone: <Minus /> }, baixa: { cor: '#8fd3ff', icone: <ChevronDown /> } };

export function Board() {
  const { st, projects } = useOffice();
  const [projeto, setProjeto] = useState<string>(() => localStorage.getItem('cardume:escritorio:projeto') ?? '');
  const [form, setForm] = useState<OfficeTaskInput | null>(null);
  const [aberta, setAberta] = useState<string>();
  const [arrasta, setArrasta] = useState<string>();
  const [sobre, setSobre] = useState<TaskColumn>();
  const [erro, setErro] = useState<string>();
  const existe = projects.some((p) => p.id === projeto);
  const tarefas = useMemo(() => (st?.tarefas ?? []).filter((t) => !existe || t.projetoId === projeto).sort((a, b) => a.ordem - b.ordem || a.criadoEm - b.criadoEm), [st?.tarefas, projeto, existe]);
  const tarefa = st?.tarefas.find((t) => t.id === aberta);
  const faz = (p: Promise<unknown>) => { setErro(undefined); void p.catch((e) => setErro(errMsg(e))); };
  const solta = (col: TaskColumn) => {
    setSobre(undefined);
    const t = tarefas.find((x) => x.id === arrasta);
    setArrasta(undefined);
    if (t && t.coluna !== col) faz(window.cardume.officeUpdateTask(t.id, { coluna: col, ordem: Math.max(0, ...tarefas.filter((x) => x.coluna === col).map((x) => x.ordem)) + 1 }));
  };
  if (!st) return null;
  const auto = existe && st.automatico.includes(projeto);
  return (
    <Page largo title="Quadro" text="Tarefas que os agentes fazem, pedem uns aos outros e revisam." actions={(
      <div className="flex flex-wrap items-center gap-2">
        <Pick className="h-8 w-[200px]" value={existe ? projeto : ''} options={[{ id: '', nome: 'Todos os projetos' }, ...projects.map((p) => ({ id: p.id, nome: p.nome }))]} onChange={(v) => { setProjeto(v); localStorage.setItem('cardume:escritorio:projeto', v); }} />
        {existe && <label title="As tarefas com responsável começam sozinhas, na ordem, até o limite dos ajustes" className="flex h-8 items-center gap-2 rounded-md bg-surface px-2.5 text-sm text-text-secondary"><Zap className={cn('size-4', auto ? 'text-[#ffd23f]' : 'text-text-muted')} />Automático<Switch label="Modo automático" checked={auto} onChange={(v) => faz(window.cardume.officeAutoBoard(projeto, v))} /></label>}
        <Button title={st.ajustes.pausado ? 'Voltar a abrir trabalho novo' : 'Segurar todo trabalho novo do quadro'} onClick={() => faz(window.cardume.officeSaveSettings({ pausado: !st.ajustes.pausado }))} className={cn(st.ajustes.pausado && 'bg-warning/15 text-warning')}>{st.ajustes.pausado ? <><Play />Retomar</> : <><Pause />Pausar</>}</Button>
        <Button variant="primary" disabled={!projects.length} onClick={() => setForm({ projetoId: existe ? projeto : projects[0]!.id, titulo: '' })}><Plus />Nova tarefa</Button>
      </div>
    )}>
      {erro && <p role="alert" className="-mt-2 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-text">{erro}</p>}
      {!projects.length && <p className="text-sm text-text-muted">Adicione um projeto na aba Projetos: cada tarefa roda na pasta de um projeto.</p>}
      <div className="grid min-h-0 flex-1 grid-cols-4 gap-3 max-[1100px]:grid-cols-2">
        {TASK_COLUMNS.map((c) => {
          const lista = tarefas.filter((t) => t.coluna === c.id);
          return (
            <section key={c.id} aria-label={c.nome} onDragOver={(e) => { e.preventDefault(); if (sobre !== c.id) setSobre(c.id); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(undefined); }} onDrop={() => solta(c.id)}
              className={cn('flex min-h-[220px] flex-col gap-2 rounded-card border p-2 transition-colors', sobre === c.id && arrasta ? 'border-accent/60 bg-accent/10' : 'border-transparent bg-sidebar')}>
              <header className="flex h-7 items-center gap-2 px-1.5"><span className="size-2 rounded-full" style={{ background: COL_COR[c.id] }} /><h2 className="text-sm font-semibold">{c.nome}</h2><span className="text-xs tabular-nums text-text-muted">{lista.length}</span>
                {c.id === 'fazer' && !!projects.length && <button title="Nova tarefa" onClick={() => setForm({ projetoId: existe ? projeto : projects[0]!.id, titulo: '' })} className="ml-auto flex size-6 items-center justify-center rounded text-text-muted hover:bg-surface-hover hover:text-text"><Plus className="size-4" /></button>}
              </header>
              {lista.map((t) => <Card key={t.id} t={t} mostraProjeto={!existe} onOpen={() => setAberta(t.id)} faz={faz} arrastando={arrasta === t.id} onDragStart={() => setArrasta(t.id)} onDragEnd={() => { setArrasta(undefined); setSobre(undefined); }} />)}
              {!lista.length && <p className="px-2 py-6 text-center text-xs text-text-dim">{c.id === 'fazer' ? 'Nada na fila' : c.id === 'feito' ? 'Nada pronto ainda' : 'Vazio'}</p>}
            </section>
          );
        })}
      </div>
      {form && <TaskDialog inicial={form} onClose={() => setForm(null)} />}
      {tarefa && <TaskDetail t={tarefa} onClose={() => setAberta(undefined)} />}
    </Page>
  );
}

function Card({ t, mostraProjeto, onOpen, faz, arrastando, onDragStart, onDragEnd }: { t: OfficeTask; mostraProjeto: boolean; onOpen: () => void; faz: (p: Promise<unknown>) => void; arrastando: boolean; onDragStart: () => void; onDragEnd: () => void }) {
  const { porChave, projects, st, nome } = useOffice();
  const nav = useOfficeNav();
  const equipe = st?.equipes.find((e) => e.id === t.equipe);
  const quem = t.revisando ?? t.responsavel;
  const para = (e: React.MouseEvent, f: () => void) => { e.stopPropagation(); f(); };
  return (
    <article draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart(); }} onDragEnd={onDragEnd} onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(); }} tabIndex={0} role="button" aria-label={t.titulo}
      className={cn('fade-up flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 text-left outline-none transition-[background,opacity] hover:bg-surface-raised focus-visible:border-accent', arrastando && 'opacity-40')}>
      <div className="flex items-start gap-1.5">
        <span title={`Prioridade ${PRIORITY_LABEL[t.prioridade].toLowerCase()}`} className="mt-0.5 shrink-0 [&_svg]:size-4" style={{ color: PRI[t.prioridade].cor }}>{PRI[t.prioridade].icone}</span>
        <h3 className="line-clamp-3 min-w-0 flex-1 text-sm font-medium leading-[18px]">{t.titulo}</h3>
      </div>
      {t.pedidoPor && <p className="flex items-center gap-1 text-xs text-text-muted"><CornerDownRight className="size-3" />Pedido de {nome(t.pedidoPor)}</p>}
      {t.bloqueio && <p className="line-clamp-2 rounded-md bg-danger/10 px-2 py-1 text-xs text-danger-text">{t.bloqueio}</p>}
      {t.aguardaOk && <div className="flex flex-wrap items-center justify-end gap-1.5 rounded-md bg-warning/10 p-1.5 pl-2 text-xs text-warning"><span className="w-full">Precisa do seu OK</span><Button size="sm" className="h-6 px-2" onClick={(e) => para(e, () => faz(window.cardume.officeAnswerTask(t.id, false)))}>Recusar</Button><Button size="sm" variant="light" className="h-6 px-2" onClick={(e) => para(e, () => faz(window.cardume.officeAnswerTask(t.id, true)))}>Começar</Button></div>}
      <div className="flex flex-wrap items-center gap-1.5">
        {quem ? <span className="flex min-w-0 items-center gap-1.5 text-xs text-text-secondary"><Who a={porChave.get(quem)} size={22} vivo={t.coluna === 'fazendo' || !!t.revisando} /><span className="truncate">{nome(quem)}</span></span> : <span className="text-xs text-text-dim">Sem responsável</span>}
        {equipe && <Chip cor={equipe.cor}>{equipe.nome}</Chip>}
        {mostraProjeto && <Chip>{projects.find((p) => p.id === t.projetoId)?.nome ?? '?'}</Chip>}
        {t.naFila && <Chip><Clock3 />na fila</Chip>}
        {!!t.espera?.length && <Chip><Hourglass />espera {t.espera.length}</Chip>}
        {t.voltas > 0 && <Chip title="Voltas de revisão"><RotateCcw />{t.voltas}</Chip>}
        <span className="ml-auto flex gap-1">
          {t.chatId && <Button size="icon-sm" variant="ghost" className="size-6" title="Abrir a conversa" onClick={(e) => para(e, () => nav.openChat(t.chatId!))}><MessageSquare /></Button>}
          {t.coluna === 'fazer' && !t.aguardaOk && !t.naFila && t.responsavel && <Button size="icon-sm" className="size-6 bg-accent/20 text-accent-text hover:bg-accent/35" title="Começar" onClick={(e) => para(e, () => faz(window.cardume.officeStartTask(t.id)))}><Play fill="currentColor" className="!size-3" /></Button>}
          {(t.coluna === 'fazendo' || t.naFila) && <Button size="icon-sm" variant="ghost" className="size-6" title="Parar" onClick={(e) => para(e, () => faz(window.cardume.officeStopTask(t.id)))}><Square fill="currentColor" className="!size-3" /></Button>}
        </span>
      </div>
    </article>
  );
}

function TaskDialog({ inicial, onClose }: { inicial: OfficeTaskInput; onClose: () => void }) {
  const { projects, st } = useOffice();
  const [t, setT] = useState(inicial);
  const [erro, setErro] = useState<string>();
  const salva = async (comeca: boolean) => {
    try { const nova = await window.cardume.officeAddTask({ ...t, titulo: t.titulo.trim() }); if (comeca) await window.cardume.officeStartTask(nova.id); onClose(); } catch (e) { setErro(errMsg(e)); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title="Nova tarefa">
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (t.titulo.trim()) void salva(false); }}>
        <Field label="Título"><Input autoFocus value={t.titulo} maxLength={120} onChange={(e) => setT({ ...t, titulo: e.target.value })} placeholder="Corrigir o cálculo do frete" /></Field>
        <Field label="Detalhes"><Textarea rows={4} value={t.detalhe ?? ''} onChange={(e) => setT({ ...t, detalhe: e.target.value })} placeholder="O que precisa ficar pronto e como conferir" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Projeto"><Pick value={t.projetoId} options={projects.map((p) => ({ id: p.id, nome: p.nome }))} onChange={(projetoId) => setT({ ...t, projetoId })} /></Field>
          <Field label="Prioridade"><Pick value={t.prioridade ?? 'media'} options={(['alta', 'media', 'baixa'] as const).map((p) => ({ id: p, nome: PRIORITY_LABEL[p] }))} onChange={(prioridade) => setT({ ...t, prioridade })} /></Field>
          <Field label="Responsável"><PickAgent value={t.responsavel} onChange={(responsavel) => setT({ ...t, responsavel, equipe: t.equipe ?? st?.equipes.find((e) => responsavel && e.membros.includes(responsavel))?.id })} /></Field>
          <Field label="Revisor"><PickAgent value={t.revisor} vazio="Pela regra da equipe" onChange={(revisor) => setT({ ...t, revisor })} /></Field>
          {!!st?.equipes.length && <Field label="Equipe"><Pick value={t.equipe ?? ''} options={[{ id: '', nome: 'Nenhuma' }, ...st.equipes.map((e) => ({ id: e.id, nome: e.nome }))]} onChange={(v) => setT({ ...t, equipe: v || undefined })} /></Field>}
        </div>
        {erro && <p role="alert" className="text-sm text-danger-text">{erro}</p>}
        <div className="flex justify-end gap-2"><Button type="submit" disabled={!t.titulo.trim()}>Criar</Button><Button variant="primary" disabled={!t.titulo.trim() || !t.responsavel} title={t.responsavel ? undefined : 'Escolha um responsável'} onClick={() => void salva(true)}><Play />Criar e começar</Button></div>
      </form>
    </Dialog>
  );
}

function TaskDetail({ t, onClose }: { t: OfficeTask; onClose: () => void }) {
  const { st, porChave, projects, nome } = useOffice();
  const nav = useOfficeNav();
  const [titulo, setTitulo] = useState(t.titulo);
  const [detalhe, setDetalhe] = useState(t.detalhe ?? '');
  const [nota, setNota] = useState('');
  const [erro, setErro] = useState<string>();
  const faz = (p: Promise<unknown>, fecha = false) => { setErro(undefined); void p.then(() => { if (fecha) onClose(); }).catch((e) => setErro(errMsg(e))); };
  const muda = (p: Parameters<typeof window.cardume.officeUpdateTask>[1]) => faz(window.cardume.officeUpdateTask(t.id, p));
  const pai = st?.tarefas.find((x) => x.id === t.pai);
  const suaVez = t.coluna === 'revisao' && !t.revisando;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title="Tarefa" description={`${projects.find((p) => p.id === t.projetoId)?.nome ?? 'Projeto'} · ${TASK_COLUMNS.find((c) => c.id === t.coluna)!.nome}`} className="w-[min(640px,calc(100vw-32px))]">
      <div className="flex flex-col gap-4">
        <Field label="Título"><Input value={titulo} maxLength={120} onChange={(e) => setTitulo(e.target.value)} onBlur={() => { if (titulo.trim() && titulo.trim() !== t.titulo) muda({ titulo: titulo.trim() }); }} /></Field>
        <Field label="Detalhes"><Textarea rows={3} value={detalhe} onChange={(e) => setDetalhe(e.target.value)} onBlur={() => { if (detalhe !== (t.detalhe ?? '')) muda({ detalhe }); }} /></Field>
        {pai && <p className="text-xs text-text-muted">Pedida por {t.pedidoPor ? nome(t.pedidoPor) : 'um colega'} para a tarefa “{pai.titulo}”.</p>}
        <div className="grid grid-cols-3 gap-3">
          <Field label="Responsável"><PickAgent value={t.responsavel} onChange={(responsavel) => muda({ responsavel })} /></Field>
          <Field label="Revisor"><PickAgent value={t.revisor} vazio="Pela equipe" onChange={(revisor) => muda({ revisor })} /></Field>
          <Field label="Prioridade"><Pick value={t.prioridade} options={(['alta', 'media', 'baixa'] as const).map((p) => ({ id: p, nome: PRIORITY_LABEL[p] }))} onChange={(prioridade) => muda({ prioridade })} /></Field>
        </div>
        {t.bloqueio && <p className="flex gap-2 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-text"><Ban className="mt-0.5 size-4 shrink-0" />{t.bloqueio}</p>}
        {t.resumo && <div className="rounded-md bg-surface p-3"><h3 className="mb-1 text-xs font-medium text-text-muted">O que foi feito</h3><p className="selectable whitespace-pre-wrap text-sm text-text-secondary">{t.resumo}</p></div>}
        {suaVez && (
          <div className="flex flex-col gap-2 rounded-md border border-warning/30 bg-warning/5 p-3"><p className="text-sm font-medium">Sua revisão</p><Textarea rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="O que falta (para devolver)" />
            <div className="flex justify-end gap-2"><Button disabled={!nota.trim()} onClick={() => faz(window.cardume.officeAnswerTask(t.id, false, nota.trim()), true)}><RotateCcw />Devolver</Button><Button variant="primary" onClick={() => faz(window.cardume.officeAnswerTask(t.id, true, nota.trim() || undefined), true)}><Check />Aprovar</Button></div></div>
        )}
        <div><h3 className="mb-2 text-xs font-medium text-text-muted">Histórico</h3>
          <ol className="flex max-h-[200px] flex-col gap-2 overflow-y-auto border-l border-border-grouped pl-3">{[...t.historico].reverse().map((h, i) => <li key={i} className="text-sm"><span className="flex items-center gap-1.5">{h.agente && <Who a={porChave.get(h.agente)} size={18} />}<strong className="font-medium">{LOG[h.tipo]}</strong>{h.agente && <span className="text-text-muted">{keyName(h.agente) && nome(h.agente)}</span>}<span className="ml-auto text-xs text-text-dim">{timeLabel(h.em)}</span></span>{h.texto && <p className="mt-0.5 line-clamp-4 text-xs text-text-muted">{h.texto}</p>}</li>)}</ol></div>
        {erro && <p role="alert" className="text-sm text-danger-text">{erro}</p>}
        <div className="flex gap-2">
          <Button variant="danger" onClick={() => { if (confirm(`Apagar a tarefa "${t.titulo}"? A conversa dela continua no projeto.`)) faz(window.cardume.officeDeleteTask(t.id), true); }}><Trash2 />Apagar</Button>
          <span className="flex-1" />
          {t.chatRevisao && <Button onClick={() => nav.openChat(t.chatRevisao!)}><MessageSquare />Revisão</Button>}
          {t.chatId && <Button onClick={() => nav.openChat(t.chatId!)}><MessageSquare />Conversa</Button>}
          {t.coluna === 'fazendo' || t.naFila ? <Button onClick={() => faz(window.cardume.officeStopTask(t.id))}><Square />Parar</Button>
            : t.coluna === 'fazer' && !t.aguardaOk && <Button variant="primary" disabled={!t.responsavel} onClick={() => faz(window.cardume.officeStartTask(t.id))}><Play />Começar</Button>}
        </div>
      </div>
    </Dialog>
  );
}
