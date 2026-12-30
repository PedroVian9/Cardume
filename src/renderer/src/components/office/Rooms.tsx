import { useEffect, useRef, useState } from 'react';
import { ArrowUp, CheckCheck, ChevronRight, ListPlus, MessageSquare, MessagesSquare, Plus, Presentation, Square, Trash2 } from 'lucide-react';
import type { OfficeLine, OfficeRoom, OfficeRoomInput } from '../../../../shared/office';
import { useOffice } from '@/lib/office';
import { cn, errMsg, timeLabel } from '@/lib/utils';
import { Markdown } from '../Markdown';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Field, Input, Textarea } from '../ui/input';
import { Faixa } from './AgentCard';
import { Chip, Pick, PickAgents, Segment, useOfficeNav, Who } from './bits';

const TIPO = { reuniao: 'Reunião', grupo: 'Grupo', daily: 'Daily' } as const;

export function Rooms({ sala, onSala }: { sala?: string; onSala: (id?: string) => void }) {
  const { st, porChave } = useOffice();
  const [nova, setNova] = useState(false);
  const salas = [...(st?.salas ?? [])].sort((a, b) => b.atualizadoEm - a.atualizadoEm);
  const atual = salas.find((s) => s.id === sala) ?? salas[0];
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex w-[270px] shrink-0 flex-col border-r border-border">
        <div className="flex items-center gap-2 px-4 pb-2 pt-5"><h1 className="flex-1 text-lg font-semibold">Conversas</h1><Button size="sm" variant="primary" onClick={() => setNova(true)}><Plus />Nova</Button></div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {salas.map((s) => (
            <button key={s.id} onClick={() => onSala(s.id)} className={cn('flex w-full flex-col gap-1.5 rounded-lg px-3 py-2.5 text-left', atual?.id === s.id ? 'bg-surface' : 'hover:bg-white/[0.03]')}>
              <span className="flex items-center gap-2 text-text-muted [&_svg]:size-4">{s.tipo === 'grupo' ? <MessagesSquare /> : <Presentation />}<strong className="min-w-0 flex-1 truncate text-sm font-medium text-text">{s.titulo}</strong>{s.estado === 'rodando' && <span className="pulse size-2 rounded-full bg-accent-text" />}</span>
              <span className="flex items-center gap-1"><span className="flex -space-x-1.5">{s.participantes.slice(0, 5).map((k) => <Who key={k} a={porChave.get(k)} size={22} />)}</span><span className="ml-auto text-xs text-text-dim">{timeLabel(s.atualizadoEm)}</span></span>
            </button>
          ))}
          {!salas.length && <p className="px-3 py-6 text-center text-sm text-text-muted">Junte dois ou mais agentes: uma reunião com pauta, resumo e ações, ou um grupo para conversar.</p>}
        </div>
      </div>
      {atual ? <Room key={atual.id} s={atual} onGone={() => onSala(undefined)} /> : <div className="flex flex-1 items-center justify-center"><Button variant="light" className="rounded-full" onClick={() => setNova(true)}><Plus />Nova conversa</Button></div>}
      {nova && <NewRoom onClose={() => setNova(false)} onCreated={(id) => { setNova(false); onSala(id); }} />}
    </div>
  );
}

function Room({ s, onGone }: { s: OfficeRoom; onGone: () => void }) {
  const { porChave, nome, projects } = useOffice();
  const nav = useOfficeNav();
  const [linhas, setLinhas] = useState<OfficeLine[]>([]);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState<string>();
  const [acoes, setAcoes] = useState<ReadonlySet<number>>(new Set());
  const fim = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let vivo = true;
    const junta = (n: OfficeLine[]) => setLinhas((l) => [...new Map([...l, ...n].map((x) => [x.id, x])).values()].sort((a, b) => a.id - b.id));
    const off = window.cardume.onOfficeLine((l) => { if (l.salaId === s.id) junta([l]); });
    void window.cardume.officeLines(s.id).then((l) => { if (vivo) junta(l); }).catch((e) => setErro(errMsg(e)));
    return () => { vivo = false; off(); };
  }, [s.id]);
  useEffect(() => { fim.current?.scrollIntoView({ block: 'end' }); }, [linhas.length, s.falando]);
  const faz = (p: Promise<unknown>) => { setErro(undefined); void p.catch((e) => setErro(errMsg(e))); };
  const envia = () => { const t = texto.trim(); if (!t) return; setTexto(''); faz(window.cardume.officeSpeak(s.id, t)); };
  const rodando = s.estado === 'rodando';
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-border px-6 py-3">
        <div className="min-w-0 flex-1"><h2 className="truncate text-lg font-semibold">{s.titulo}</h2><p className="truncate text-xs text-text-muted">{TIPO[s.tipo]} · {projects.find((p) => p.id === s.projetoId)?.nome ?? 'sem projeto'} · {s.participantes.map(nome).join(', ')}</p></div>
        {rodando && <Button size="sm" onClick={() => faz(window.cardume.officeStopRoom(s.id))}><Square fill="currentColor" />Parar</Button>}
        {s.estado === 'aberta' && !!linhas.length && s.tipo !== 'daily' && <Button size="sm" variant="light" onClick={() => faz(window.cardume.officeEndRoom(s.id, s.tipo === 'reuniao'))}><CheckCheck />{s.tipo === 'reuniao' ? 'Encerrar com resumo' : 'Encerrar'}</Button>}
        <Button size="icon-sm" variant="ghost" title="Apagar" onClick={() => { if (confirm(`Apagar "${s.titulo}"?`)) { faz(window.cardume.officeDeleteRoom(s.id)); onGone(); } }}><Trash2 /></Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto flex max-w-[760px] flex-col gap-4">
          {s.pauta && <div className="rounded-lg bg-surface px-4 py-3"><h3 className="mb-1 text-xs font-medium text-text-muted">Pauta</h3><p className="selectable whitespace-pre-wrap text-sm">{s.pauta}</p></div>}
          {linhas.map((l) => l.autor === 'sistema' ? <p key={l.id} className={cn('text-center text-xs', l.tipo === 'erro' ? 'text-danger-text' : 'text-text-dim')}>{l.texto}</p>
            : l.autor === 'voce' ? <div key={l.id} className="selectable ml-16 self-end whitespace-pre-wrap rounded-bubble rounded-br-md bg-accent px-4 py-2.5 text-md text-white">{l.texto}</div>
              : (
                <article key={l.id} className="fade-up flex gap-3"><span className="shrink-0"><Who a={porChave.get(l.autor)} size={36} /></span>
                  <div className="min-w-0 flex-1"><p className="flex items-baseline gap-2"><strong className="text-sm font-semibold">{nome(l.autor)}</strong><span className="text-xs text-text-dim">{timeLabel(l.em)}</span>{s.chats[l.autor] && <button title="Abrir a conversa deste agente" onClick={() => nav.openChat(s.chats[l.autor]!)} className="text-text-dim hover:text-text"><MessageSquare className="size-3" /></button>}</p>
                    {l.tipo === 'silencio' ? <p className="text-sm italic text-text-dim">Sem nada a acrescentar.</p> : l.tipo === 'erro' ? <p className="text-sm text-danger-text">{l.texto}</p> : <Markdown text={l.texto} />}</div></article>
              ))}
          {s.falando && <div className="flex items-center gap-3 text-sm text-text-muted"><Who a={porChave.get(s.falando)} size={36} vivo />{nome(s.falando)} está falando<span className="of-pontos flex gap-[3px]"><i /><i /><i /></span></div>}
          {s.estado === 'encerrada' && (s.resumo || !!s.decisoes?.length || !!s.acoes?.length) && (
            <section className="rounded-card border border-accent/30 bg-accent/[0.07] p-4"><h3 className="text-md font-semibold">Ata</h3>
              {s.resumo && <div className="mt-2"><Markdown text={s.resumo} /></div>}
              {!!s.decisoes?.length && <><h4 className="mt-3 text-xs font-medium text-text-muted">Decisões</h4><ul className="mt-1 list-disc pl-5 text-sm">{s.decisoes.map((d, i) => <li key={i}>{d}</li>)}</ul></>}
              {!!s.acoes?.length && (
                <><h4 className="mt-3 text-xs font-medium text-text-muted">Ações</h4>
                  <div className="mt-1 flex flex-col gap-1">{s.acoes.map((a, i) => <label key={i} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md bg-black/20 px-3 py-1.5 text-sm"><input type="checkbox" disabled={!!a.tarefaId} checked={!!a.tarefaId || acoes.has(i)} onChange={() => setAcoes((x) => { const n = new Set(x); if (!n.delete(i)) n.add(i); return n; })} className="accent-[var(--accent)]" /><span className="flex-1">{a.titulo}</span>{a.responsavel && <span className="flex items-center gap-1 text-xs text-text-muted"><Who a={porChave.get(a.responsavel)} size={20} />{nome(a.responsavel)}</span>}{a.tarefaId && <Chip>no quadro</Chip>}</label>)}</div>
                  {s.acoes.some((a) => !a.tarefaId) && <Button size="sm" variant="primary" className="mt-2" disabled={!acoes.size} onClick={() => { faz(window.cardume.officeActionsToTasks(s.id, [...acoes])); setAcoes(new Set()); }}><ListPlus />Criar {acoes.size || ''} {acoes.size === 1 ? 'tarefa' : 'tarefas'}</Button>}</>
              )}
            </section>
          )}
          <div ref={fim} />
        </div>
      </div>
      {erro && <p role="alert" className="px-6 pb-2 text-center text-sm text-danger-text">{erro}</p>}
      {s.estado !== 'encerrada' && s.tipo !== 'daily' && (
        <div className="px-6 pb-5">
          <div className="mx-auto flex max-w-[760px] items-end gap-2 rounded-xl border border-border-strong bg-surface p-2 pl-4 focus-within:border-text-muted/40">
            <textarea rows={1} value={texto} aria-label="Mensagem" onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); envia(); } }} placeholder={rodando ? 'Quem ainda vai falar lê a sua mensagem' : 'Fale com todos, ou com @nome'} className="max-h-32 min-h-8 flex-1 resize-none bg-transparent py-1.5 text-md outline-none placeholder:text-text-dim" />
            {!rodando && !!linhas.length && !texto.trim() && <Button className="rounded-full" onClick={() => faz(window.cardume.officeSpeak(s.id, ''))}>Mais uma rodada<ChevronRight /></Button>}
            <Button size="round" variant="light" title="Enviar (Enter)" disabled={!texto.trim()} onClick={envia}><ArrowUp /></Button>
          </div>
        </div>
      )}
    </div>
  );
}

function NewRoom({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { projects, st } = useOffice();
  const [r, setR] = useState<OfficeRoomInput>({ tipo: 'reuniao', titulo: '', projetoId: projects[0]?.id ?? '', participantes: [], rodadas: 2 });
  const [erro, setErro] = useState<string>();
  const [indo, setIndo] = useState(false);
  const cria = async () => {
    setIndo(true);
    try { const s = await window.cardume.officeCreateRoom({ ...r, titulo: r.titulo.trim() }); onCreated(s.id); } catch (e) { setErro(errMsg(e)); setIndo(false); }
  };
  const pronto = !!r.titulo.trim() && !!r.projetoId && r.participantes.length >= 2;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title="Nova conversa" className="w-[min(600px,calc(100vw-32px))]">
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (pronto && !indo) void cria(); }}>
        <Segment value={r.tipo} onChange={(tipo) => setR({ ...r, tipo })} options={[{ id: 'reuniao', nome: <><Presentation />Reunião com pauta</> }, { id: 'grupo', nome: <><MessagesSquare />Grupo</> }]} />
        <Field label="Título"><Input autoFocus maxLength={80} value={r.titulo} onChange={(e) => setR({ ...r, titulo: e.target.value })} placeholder="Como dividir o módulo de pagamentos" /></Field>
        {r.tipo === 'reuniao' && <Field label="Pauta"><Textarea rows={3} value={r.pauta ?? ''} onChange={(e) => setR({ ...r, pauta: e.target.value })} placeholder="O que precisa sair decidido" /></Field>}
        <div className="flex flex-col gap-1.5"><span className="flex items-center gap-2 px-0.5 text-sm text-text-secondary">Participantes{st?.equipes.map((e) => <button key={e.id} type="button" onClick={() => setR({ ...r, participantes: e.membros, equipe: e.id })} className="rounded-full px-2 text-xs" style={{ background: `${e.cor}30`, color: e.cor }}>{e.nome}</button>)}</span><PickAgents value={r.participantes} onChange={(participantes) => setR({ ...r, participantes })} /></div>
        <Field label="Projeto" hint="Os agentes falam a partir dessa pasta."><Pick value={r.projetoId} options={projects.map((p) => ({ id: p.id, nome: p.nome }))} onChange={(projetoId) => setR({ ...r, projetoId })} /></Field>
        {r.tipo === 'reuniao' && <Faixa nome="Rodadas" valor={r.rodadas ?? 2} min={1} max={5} passo={1} fmt={String} onChange={(rodadas) => setR({ ...r, rodadas })} />}
        <p className="text-xs text-text-dim">Cada fala é um turno na conta do agente: {!r.participantes.length ? 'escolha quem participa' : r.tipo === 'reuniao' ? `até ${r.participantes.length * (r.rodadas ?? 2)} turnos` : `${r.participantes.length} por mensagem sua`}.</p>
        {erro && <p role="alert" className="text-sm text-danger-text">{erro}</p>}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" disabled={!pronto || indo}>{r.tipo === 'reuniao' ? 'Começar reunião' : 'Criar grupo'}</Button></div>
      </form>
    </Dialog>
  );
}
