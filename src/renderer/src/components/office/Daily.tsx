import { useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClock, Ban, ChevronRight, CircleDashed, Coffee, History, Loader, Play } from 'lucide-react';
import { isWorkOf, type AgentKey, type OfficeLine } from '../../../../shared/office';
import type { OfficeItem } from '../../../../shared/office-layout';
import { centralTable, type RoomScope } from '../../../../shared/office-scope';
import { speaking, statusText, upcoming, useAgora, useOffice, useOfficeEvent, whenLabel, type OfficeAgent } from '@/lib/office';
import { cn, errMsg, timeLabel } from '@/lib/utils';
import { Button } from '../ui/button';
import { Chip, Page, PickSala, useOfficeNav, useScope, Who } from './bits';

/** Chamar a daily: só a gente da sala, na mesa dela, ou todo mundo na mesa central. */
export function useDailyCall(escopo: RoomScope | undefined, mesa: OfficeItem | undefined) {
  const { st, agentes } = useOffice();
  const [erro, setErro] = useState<string>();
  const quem = agentes.filter((a) => !a.visitante && (!escopo || escopo.agentes.includes(a.chave))).map((a) => a.chave);
  const d = st?.daily;
  // A mesma daily: na mesma mesa e com a mesma gente (a do relógio não traz a mesa).
  const rolando = !!d && (d.mesa ? d.mesa === mesa?.id : !escopo) && d.falas.every((f) => quem.includes(f.agente)) && (!!escopo || !d.titulo);
  const chama = () => { setErro(undefined); void window.cardume.officeDailyNow({ ...(escopo ? { agentes: quem, titulo: escopo.sala.nome } : {}), ...(mesa ? { mesa: mesa.id } : {}) }).catch((e) => setErro(errMsg(e))); };
  return { chama, rolando, erro, quantos: quem.length };
}

/** O que cada um fez, faz, vai fazer e o que está travado, por equipe. Tudo sai do diário, do quadro e da agenda: não gasta turno. */
export function DailyBoard({ escopo }: { escopo?: RoomScope }) {
  const { st, agentes } = useOffice();
  const agora = useAgora(st?.daily ? 1000 : 15_000);
  const [fez, setFez] = useState<Record<AgentKey, string>>({});
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  const le = () => { clearTimeout(espera.current); espera.current = setTimeout(() => void window.cardume.officeDailyPreview().then(setFez).catch(() => {}), 400); };
  useEffect(() => { void window.cardume.officeDailyPreview().then(setFez).catch(() => {}); return () => clearTimeout(espera.current); }, []);
  useOfficeEvent(le);
  const vez = speaking(st?.daily, agora);
  const grupos = useMemo(() => {
    const gente = agentes.filter((a) => !a.visitante && (!escopo || escopo.agentes.includes(a.chave)));
    const equipes = (escopo?.equipes ?? st?.equipes ?? []).map((e) => ({ id: e.id, nome: e.nome, cor: e.cor, gente: gente.filter((a) => e.membros.includes(a.chave)) }));
    const soltos = gente.filter((a) => !equipes.some((e) => e.gente.includes(a)));
    return [...equipes, ...(soltos.length ? [{ id: '', nome: equipes.length ? 'Sem equipe' : 'Agentes', cor: '#979797', gente: soltos }] : [])].filter((g) => g.gente.length);
  }, [agentes, escopo, st?.equipes]);
  if (!st) return null;
  if (!grupos.length) return <p className="m-auto text-sm text-text-muted">Nenhum agente por aqui ainda.</p>;
  return (
    <div className="flex flex-col gap-4">
      {grupos.map((g) => (
        <section key={g.id} aria-label={g.nome}>
          <h3 className="mb-1.5 flex items-center gap-2 px-1 text-sm font-semibold"><span className="size-2.5 rounded-full" style={{ background: g.cor }} />{g.nome}<span className="text-xs font-normal tabular-nums text-text-muted">{g.gente.length}</span></h3>
          <ul className="flex flex-col gap-1.5">{g.gente.map((a) => <Relato key={a.chave} a={a} fez={fez[a.chave]} fala={vez?.agente === a.chave ? vez.texto : undefined} agora={agora} />)}</ul>
        </section>
      ))}
    </div>
  );
}

function Relato({ a, fez, fala, agora }: { a: OfficeAgent; fez?: string; fala?: string; agora: number }) {
  const { st } = useOffice();
  const nav = useOfficeNav();
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => { if (fala) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [fala]);
  const minhas = (st?.tarefas ?? []).filter((t) => isWorkOf(t, a.chave) && t.coluna !== 'feito' && !t.etapas?.length);
  const travadas = minhas.filter((t) => t.bloqueio);
  const fazendo = minhas.find((t) => t.coluna === 'fazendo' && !t.bloqueio);
  const depois = minhas.filter((t) => t.coluna === 'fazer' && !t.bloqueio && (!t.etapa || t.naFila)).slice(0, 2);
  const hora = upcoming((st?.agenda ?? []).filter((x) => x.agentes.includes(a.chave)), agora).find((x) => x.proximaEm);
  const ativo = a.live.estado === 'trabalhando' || a.live.estado === 'esperando';
  return (
    <li ref={ref} className={cn('flex gap-3 rounded-lg border bg-surface p-2.5 transition-colors', fala ? 'border-accent bg-accent/15' : 'border-transparent')}>
      <button title={`Abrir ${a.titulo}`} onClick={() => nav.go('planta', { agente: a.chave })} className="shrink-0 self-start"><Who a={a} size={36} vivo={ativo || !!fala} /></button>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium">{a.titulo}{fala && <span className="ml-2 text-xs font-normal text-accent-text">com a palavra</span>}</p>
        <p className={cn('first-letter:uppercase', fez || fala ? 'text-text-secondary' : 'text-text-dim')}>{fala ?? fez ?? 'Nada novo hoje'}</p>
        {(ativo || !!depois.length || hora || !!travadas.length) && (
          <ul className="mt-1.5 flex flex-col gap-1 text-xs text-text-muted [&_svg]:mt-px [&_svg]:size-3.5 [&_svg]:shrink-0 [&>li]:flex [&>li]:gap-1.5">
            {ativo && <li><Loader className={a.live.espera ? 'text-warning' : 'text-accent-text'} /><span>{statusText(a)}{fazendo && !a.live.espera ? `: ${fazendo.titulo}` : ''}</span></li>}
            {depois.map((t) => <li key={t.id}><CircleDashed /><span className="truncate">A seguir: {t.titulo}</span></li>)}
            {hora && <li><AlarmClock className="text-[#ffd23f]" /><span className="truncate">{hora.nome}, {whenLabel(hora.proximaEm!, agora)}</span></li>}
            {travadas.map((t) => <li key={t.id} className="text-danger-text"><Ban /><span className="line-clamp-2">{t.titulo}: {t.bloqueio}</span></li>)}
          </ul>
        )}
      </div>
    </li>
  );
}

/** A tela cheia da daily, com as anteriores. */
export function DailyPage({ espaco }: { espaco?: string }) {
  const { st } = useOffice();
  const nav = useOfficeNav();
  const escopo = useScope(espaco);
  const central = st?.layout ? centralTable(st.layout) : undefined;
  const c = useDailyCall(escopo, escopo ? undefined : central);
  if (!st) return null;
  const antes = st.salas.filter((s) => s.tipo === 'daily').sort((a, b) => b.criadoEm - a.criadoEm).slice(0, 30);
  return (
    <Page title="Daily" text="O que cada um fez, está fazendo e o que vem depois. Sai do diário, do quadro e da agenda, sem gastar turno." actions={(
      <div className="flex gap-2"><PickSala espaco={espaco} onChange={(id) => nav.go('daily', { espaco: id })} /><Button variant="primary" disabled={c.rolando || !c.quantos} onClick={c.chama}><Play />{c.rolando ? 'Acontecendo' : escopo ? 'Chamar a sala' : 'Chamar todos'}</Button></div>
    )}>
      {c.erro && <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-text">{c.erro}</p>}
      {st.daily && <p className="flex items-center gap-2 rounded-md bg-accent/10 px-3 py-2 text-sm"><Coffee className="size-4 text-accent-text" /><span className="flex-1">A daily{st.daily.titulo ? ` de ${st.daily.titulo}` : ''} está acontecendo na planta.</span><Button size="sm" variant="light" onClick={() => nav.go('planta')}>Ver</Button></p>}
      <DailyBoard escopo={escopo} />
      {!!antes.length && <section><h2 className="mb-2 flex items-center gap-2 text-md font-semibold"><History className="size-4 text-text-muted" />Anteriores</h2><ul className="overflow-hidden rounded-card border border-border bg-surface">{antes.map((s) => <Anterior key={s.id} id={s.id} titulo={s.titulo} em={s.criadoEm} n={s.participantes.length} />)}</ul></section>}
    </Page>
  );
}

function Anterior({ id, titulo, em, n }: { id: string; titulo: string; em: number; n: number }) {
  const { porChave, nome } = useOffice();
  const [linhas, setLinhas] = useState<OfficeLine[]>();
  const [aberta, setAberta] = useState(false);
  const abre = () => { setAberta((v) => !v); if (!linhas) void window.cardume.officeLines(id).then(setLinhas).catch(() => setLinhas([])); };
  return (
    <li className="border-b border-border last:border-0">
      <button aria-expanded={aberta} onClick={abre} className="flex h-11 w-full items-center gap-2 px-3 text-left text-sm hover:bg-surface-hover"><ChevronRight className={cn('size-4 text-text-muted transition-transform', aberta && 'rotate-90')} /><span className="min-w-0 flex-1 truncate font-medium">{titulo}</span><Chip>{n}</Chip><span className="text-xs text-text-dim">{timeLabel(em)}</span></button>
      {aberta && <ul className="flex flex-col gap-2 px-4 pb-3 pt-1">{linhas?.map((l) => <li key={l.id} className="flex gap-2.5 text-sm"><Who a={porChave.get(l.autor)} size={24} /><span className="min-w-0"><strong className="font-medium">{nome(l.autor)}</strong><span className="block text-text-secondary">{l.texto}</span></span></li>)}</ul>}
    </li>
  );
}
