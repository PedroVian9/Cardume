import { useMemo, useState } from 'react';
import { Check, Clock3, Flag, GitBranch, MessageCircleQuestion, MessageSquare, Pencil, Play, Plus, RotateCcw, SkipForward, Square, TriangleAlert, Workflow as Icone, X } from 'lucide-react';
import type { Config, Workflow } from '../../../../shared/api';
import { agentKey, FLOW_STEP_LABEL, flowColor, stepDone, type FlowRef, type FlowStep, type FlowStepState, type OfficeFlow, type OfficeTaskInput } from '../../../../shared/office';
import { flowSteps } from '../../../../shared/office-flow';
import { ago, useAgora, useOffice, waitText } from '@/lib/office';
import { cn, errMsg } from '@/lib/utils';
import { Button } from '../ui/button';
import { Chip, useOfficeNav, Who } from './bits';
import { TaskForm } from './TaskForm';
import { FLOW_COR } from './trilho';

const FLOW_ESTADO: Record<OfficeFlow['estado'], { nome: string; cor: string }> = {
  rodando: { nome: 'Rodando', cor: FLOW_COR.fazendo }, esperando: { nome: 'Espera você', cor: FLOW_COR.espera }, pronto: { nome: 'Pronto', cor: FLOW_COR.feito }, erro: { nome: 'Deu erro', cor: FLOW_COR.erro }, parou: { nome: 'Parou', cor: '#979797' },
};
const marca = (e: FlowStepState, n: number) => (e === 'fila' ? <Clock3 /> : e === 'feito' ? <Check strokeWidth={3} /> : e === 'pulado' ? <SkipForward /> : e === 'erro' ? <X strokeWidth={3} /> : e === 'espera' ? <MessageCircleQuestion /> : n);

/** Um workflow das pastas como o escritório o mostra: os passos, o que falta nele e como apontar para ele. */
export interface FlowInfo { id: string; ref: FlowRef; wf: Workflow; passos: FlowStep[]; problemas: string[]; cor: string }
const mesmaPasta = (a?: string, b?: string) => agentKey('', a) === agentKey('', b);
export function flowsOf(config: Config | null): FlowInfo[] {
  return (config?.workflows ?? []).map((wf) => ({
    id: agentKey(wf.nome, wf.origem), wf, ref: { nome: wf.nome, ...(wf.origem ? { pasta: wf.origem } : {}) }, passos: flowSteps(wf, config!.agents), cor: flowColor(wf.nome),
    problemas: config!.problemas.filter((p) => p.arquivo === (wf.local ?? wf.arquivo) && mesmaPasta(p.origem, wf.origem)).map((p) => p.mensagem),
  }));
}
export const flowId = (r?: FlowRef | null) => (r ? agentKey(r.nome, r.pasta) : undefined);

/** Os passos em fila: rostos ligados por uma linha que se acende conforme o trabalho anda. Com muitos, mostra os de perto do passo da vez. */
export function FlowTrail({ passos, size = 22, max = 7, className }: { passos: FlowStep[]; size?: number; max?: number; className?: string }) {
  const { porChave, nome } = useOffice();
  const vez = Math.max(0, passos.findIndex((p) => !stepDone(p)));
  const de = passos.length <= max ? 0 : Math.min(passos.length - max, Math.max(0, vez - Math.floor(max / 2)));
  const vista = passos.slice(de, de + max);
  const mais = (n: number) => n > 0 && <span className="px-0.5 text-[10px] tabular-nums text-text-muted">+{n}</span>;
  return (
    <span className={cn('flex min-w-0 items-center', className)}>
      {mais(de)}
      {vista.map((p, k) => {
        const i = de + k, cor = FLOW_COR[p.estado];
        return (
          <span key={i} className="flex min-w-0 items-center">
            {k > 0 && <span aria-hidden className={cn('h-[2px] w-2.5 shrink rounded-full', p.estado === 'fazendo' && 'pulse')} style={{ background: p.estado === 'falta' || p.estado === 'pulado' ? 'rgb(255 255 255 / .14)' : cor }} />}
            <span title={`${i + 1}. ${nome(p.agente)}: ${FLOW_STEP_LABEL[p.estado]}${p.se && p.estado === 'falta' ? ` (só se ${p.se})` : ''}`} className={cn('relative shrink-0 rounded-full', p.estado === 'pulado' && 'opacity-35 grayscale', p.estado === 'falta' && 'opacity-70')} style={{ boxShadow: p.estado === 'falta' ? undefined : `0 0 0 1.5px ${cor}` }}>
              <span className="flex"><Who a={porChave.get(p.agente)} size={size} vivo={p.estado === 'fazendo' || p.estado === 'espera'} /></span>
              {(p.estado === 'feito' || p.estado === 'erro' || p.estado === 'espera' || p.estado === 'fila') && <span className="absolute -bottom-1 -right-1 flex size-3 items-center justify-center rounded-full text-[#0c1a12] [&_svg]:size-2" style={{ background: cor }}>{marca(p.estado, i + 1)}</span>}
            </span>
          </span>
        );
      })}
      {mais(passos.length - de - vista.length)}
    </span>
  );
}

/** Os passos um embaixo do outro, com o que cada um faz, a condição e o que entregou. */
export function FlowSteps({ passos }: { passos: FlowStep[] }) {
  const { porChave, nome } = useOffice();
  return (
    <ol className="flex flex-col">
      {passos.map((p, i) => {
        const cor = FLOW_COR[p.estado], quieto = p.estado === 'falta' || p.estado === 'pulado', proximo = passos[i + 1];
        return (
          <li key={i} className="relative flex gap-3 pb-3 last:pb-0">
            {proximo && <span aria-hidden className="absolute bottom-0 left-[11px] top-6 w-[2px]" style={{ background: proximo.estado === 'falta' || proximo.estado === 'pulado' ? 'rgb(255 255 255 / .1)' : FLOW_COR[proximo.estado] }} />}
            <span className={cn('relative mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums [&_svg]:size-3.5', quieto ? 'border border-border-strong text-text-muted' : 'text-[#120c22]', p.estado === 'fazendo' && 'pulse')} style={quieto ? undefined : { background: cor }}>{marca(p.estado, i + 1)}</span>
            <div className={cn('min-w-0 flex-1', p.estado === 'pulado' && 'opacity-55')}>
              <p className="flex min-h-7 items-center gap-2 text-sm font-medium"><Who a={porChave.get(p.agente)} size={24} vivo={p.estado === 'fazendo' || p.estado === 'espera'} /><span className="min-w-0 truncate">{nome(p.agente)}</span>{p.estado !== 'falta' && <Chip cor={quieto ? undefined : cor}>{FLOW_STEP_LABEL[p.estado]}</Chip>}</p>
              {p.oque && <p className="mt-0.5 line-clamp-2 text-sm text-text-secondary">{p.oque}</p>}
              {p.se && <p className="mt-0.5 flex items-start gap-1.5 text-xs text-text-muted"><GitBranch className="mt-0.5 size-3 shrink-0" />Só se {p.se}</p>}
              {p.resumo && <p className="selectable mt-1 line-clamp-4 whitespace-pre-wrap text-xs text-text-muted">{p.resumo}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Escolher um workflow: um cartão para cada um, com quem participa. O escolhido abre os passos. */
export function PickFlow({ value, onChange, ruim }: { value?: FlowRef | null; onChange: (r: FlowRef) => void; ruim?: boolean }) {
  const { config } = useOffice();
  const nav = useOfficeNav();
  const fluxos = useMemo(() => flowsOf(config), [config]);
  const atual = fluxos.find((f) => f.id === flowId(value));
  if (!fluxos.length) return <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border-strong px-4 py-6 text-center text-sm text-text-muted"><Icone className="size-5" />Você ainda não tem workflows. Um workflow é uma sequência de agentes: cada um recebe o que o anterior fez.<Button size="sm" onClick={() => nav.openTab('workflows')}><Plus />Criar um workflow</Button></div>;
  return (
    <>
      <div role="radiogroup" aria-label="Workflow" className={cn('grid max-h-[212px] grid-cols-2 gap-1.5 overflow-y-auto rounded-md border bg-black/10 p-2', ruim ? 'border-danger' : 'border-border-strong')}>
        {fluxos.map((f) => {
          const on = f === atual;
          return (
            <button key={f.id} type="button" role="radio" aria-checked={on} title={f.wf.descricao} onClick={() => onChange(f.ref)}
              className={cn('flex min-w-0 flex-col gap-2 rounded-md border p-2.5 text-left transition-colors', on ? 'border-accent bg-accent/15' : 'border-transparent bg-surface hover:bg-surface-hover')}>
              <span className="flex w-full items-center gap-2 text-sm font-medium"><Icone className="size-4 shrink-0" style={{ color: f.cor }} /><span className="min-w-0 flex-1 truncate">{f.wf.nome}</span>{!!f.problemas.length && <TriangleAlert className="size-3.5 shrink-0 text-warning" />}{on && <Check className="size-4 shrink-0 text-accent-text" />}</span>
              <FlowTrail passos={f.passos} size={20} max={6} />
            </button>
          );
        })}
      </div>
      {value && !atual && <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-text">O workflow {value.nome} não está mais nas suas pastas. Escolha outro.</p>}
      {atual && (
        <div className="fade-up rounded-md bg-surface p-3">
          {atual.wf.descricao && <p className="mb-3 text-sm text-text-secondary">{atual.wf.descricao}</p>}
          <FlowSteps passos={atual.passos} />
          {!!atual.problemas.length && <Problemas f={atual} />}
        </div>
      )}
    </>
  );
}
function Problemas({ f }: { f: FlowInfo }) {
  const nav = useOfficeNav();
  return <div className="mt-3 flex items-start gap-2 rounded-md bg-warning/10 px-3 py-2 text-sm text-warning"><TriangleAlert className="mt-0.5 size-4 shrink-0" /><span className="min-w-0 flex-1">{f.problemas.slice(0, 3).join('; ')}. Ele só começa depois do ajuste.</span><Button size="sm" onClick={() => nav.openTab('workflows')}><Pencil />Ajustar</Button></div>;
}

/** O que está rodando e os workflows prontos para usar. Passar por um deles mostra o trilho dele na planta. */
export function FlowBoard({ foco, onPrevia, onConversa, novaTarefa }: { /** Conversa da execução aberta pela faixa ou pelo carrinho: vem primeiro. */ foco?: string; onPrevia?: (f?: FlowInfo) => void; onConversa: (chatId: string) => void; novaTarefa?: () => OfficeTaskInput }) {
  const { st, config } = useOffice();
  const [form, setForm] = useState<OfficeTaskInput | null>(null);
  const fluxos = useMemo(() => flowsOf(config), [config]);
  const nav = useOfficeNav();
  if (!st) return null;
  const vivos = [...st.fluxos].sort((a, b) => Number(b.chatId === foco) - Number(a.chatId === foco) || b.inicio - a.inicio);
  return (
    <div className="flex flex-col gap-4">
      {vivos.map((f) => <LiveFlow key={f.chatId} f={f} onConversa={onConversa} />)}
      <section aria-label="Seus workflows">
        {!!vivos.length && <h3 className="mb-2 px-1 text-sm font-semibold">Seus workflows</h3>}
        <ul className="grid grid-cols-2 gap-2">
          {fluxos.map((f) => (
            <li key={f.id} onPointerEnter={() => onPrevia?.(f)} onPointerLeave={() => onPrevia?.()} className="flex flex-col gap-2.5 rounded-lg border border-border bg-surface p-3">
              <p className="flex items-center gap-2 text-sm font-medium"><Icone className="size-4 shrink-0" style={{ color: f.cor }} /><span className="min-w-0 truncate" title={f.wf.nome}>{f.wf.nome}</span></p>
              {f.wf.descricao && <p className="line-clamp-2 text-xs text-text-muted">{f.wf.descricao}</p>}
              <FlowTrail passos={f.passos} size={24} max={6} />
              <span className="mt-auto flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-xs text-text-muted" title={f.problemas.join('\n')}>{f.problemas.length ? <span className="text-warning">Precisa de ajuste</span> : `${f.passos.length} ${f.passos.length === 1 ? 'passo' : 'passos'}`}</span>
                {f.problemas.length ? <Button size="sm" onClick={() => nav.openTab('workflows')}><Pencil />Ajustar</Button>
                  : novaTarefa && <Button size="sm" variant="light" onFocus={() => onPrevia?.(f)} onBlur={() => onPrevia?.()} onClick={() => setForm({ ...novaTarefa(), fluxo: f.ref })}><Play />Usar numa tarefa</Button>}
              </span>
            </li>
          ))}
        </ul>
        {!fluxos.length && <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-text-muted"><Icone className="size-6" />Nenhum workflow ainda. Um workflow é uma sequência de agentes: cada um recebe o que o anterior fez.<Button size="sm" variant="light" onClick={() => nav.openTab('workflows')}><Plus />Criar um workflow</Button></div>}
      </section>
      {form && <TaskForm inicial={form} onClose={() => setForm(null)} />}
    </div>
  );
}

/** Uma execução: o passo a passo ao vivo e o que dá para fazer com ela. */
function LiveFlow({ f, onConversa }: { f: OfficeFlow; onConversa: (chatId: string) => void }) {
  const { projects, st, nome } = useOffice();
  const agora = useAgora(1000);
  const [erro, setErro] = useState<string>();
  const naFila = f.passos[f.atual]?.estado === 'fila';
  const e = naFila ? { nome: 'Na fila', cor: FLOW_COR.fila } : FLOW_ESTADO[f.estado];
  const tarefa = st?.tarefas.find((t) => t.id === f.tarefa?.id);
  // Os resumos ficam na tarefa: o estado vivo não leva texto de conversa.
  const passos = tarefa?.fluxo && tarefa.fluxo.passos.length === f.passos.length ? f.passos.map((p, i) => (p.estado === 'feito' ? { ...p, resumo: tarefa.fluxo!.passos[i]!.resumo } : p)) : f.passos;
  const faz = (p: Promise<unknown>) => { setErro(undefined); void p.catch((x) => setErro(errMsg(x))); };
  const falhou = f.estado === 'erro' || f.estado === 'parou';
  return (
    <article className="rounded-lg border bg-surface p-4" style={{ borderColor: `${flowColor(f.nome)}55` }}>
      <header className="mb-3 flex items-start gap-2">
        <Icone className="mt-0.5 size-4 shrink-0" style={{ color: flowColor(f.nome) }} />
        <div className="min-w-0 flex-1"><h3 className="truncate text-md font-semibold">{f.tarefa?.titulo ?? f.nome}</h3><p className="truncate text-xs text-text-muted">{[f.tarefa && f.nome, f.agenda && `Agendamento ${f.agenda}`, projects.find((p) => p.id === f.projetoId)?.nome, ago((f.fim ?? agora) - f.inicio)].filter(Boolean).join(' · ')}</p></div>
        <Chip cor={e.cor}>{e.nome}</Chip>
      </header>
      {tarefa?.bloqueio && <p className="mb-3 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-text">{tarefa.bloqueio}</p>}
      {naFila && tarefa && <p className="mb-3 flex gap-2 rounded-md px-3 py-2 text-sm" style={{ color: FLOW_COR.fila, background: `${FLOW_COR.fila}1a` }}><Clock3 className="mt-0.5 size-4 shrink-0" />{waitText(st?.filas[tarefa.id], { st, nome }).inteiro}</p>}
      <FlowSteps passos={passos} />
      {erro && <p role="alert" className="mt-2 text-sm text-danger-text">{erro}</p>}
      <footer className="mt-3 flex justify-end gap-2">
        {(f.estado === 'rodando' || f.estado === 'esperando') && (tarefa || f.estado === 'rodando') && <Button size="sm" onClick={() => faz(tarefa ? window.cardume.officeStopTask(tarefa.id) : Promise.resolve(window.cardume.cancel(f.chatId)))}><Square />Parar</Button>}
        <Button size="sm" variant={f.estado === 'esperando' ? 'primary' : 'secondary'} onClick={() => onConversa(f.chatId)}><MessageSquare />{f.estado === 'esperando' ? 'Responder' : 'Conversa'}</Button>
        {falhou && tarefa && tarefa.coluna !== 'feito' && <Button size="sm" variant="primary" onClick={() => faz(window.cardume.officeStartTask(tarefa.id))}><RotateCcw />{retoma(tarefa.fluxo?.passos) ?? 'Tentar de novo'}</Button>}
      </footer>
    </article>
  );
}
/** "Continuar do passo 3", quando já há passos prontos. */
export function retoma(passos?: FlowStep[]): string | undefined {
  const i = passos?.findIndex((p) => !stepDone(p)) ?? -1;
  return i > 0 ? `Continuar do passo ${i + 1}` : undefined;
}

/** A execução numa faixa no alto da planta: onde o trabalho está e quem vem depois. */
export function FlowStrip({ f, onOpen, onConversa }: { f: OfficeFlow; onOpen: () => void; onConversa: () => void }) {
  const { nome, st } = useOffice();
  const espera = f.tarefa && f.passos[f.atual]?.estado === 'fila' ? waitText(st?.filas[f.tarefa.id], { st, nome }) : undefined;
  const p = f.passos[f.atual], cor = flowColor(f.nome);
  const texto = espera ? espera.curto : f.estado === 'pronto' ? 'Tudo pronto' : f.estado === 'erro' ? `Parou no passo ${f.atual + 1}` : p ? `${nome(p.agente)} · ${f.atual + 1}/${f.passos.length}` : '';
  return (
    <div className="of-vidro fade-up pointer-events-auto flex h-11 min-w-0 max-w-full items-center rounded-full pr-1.5" style={{ borderColor: `${cor}66` }}>
      <button onClick={onOpen} title={espera?.inteiro ?? `Ver os passos de ${f.nome}`} className="flex h-full min-w-0 items-center gap-3 rounded-full pl-3.5 pr-2.5 text-sm hover:bg-white/[0.05]">
        {f.estado === 'pronto' ? <Flag className="size-4 shrink-0 text-success" /> : <Icone className="size-4 shrink-0" style={{ color: cor }} />}
        <strong className="min-w-0 truncate font-semibold">{f.tarefa?.titulo ?? f.nome}</strong>
        <FlowTrail passos={f.passos} size={22} max={6} className="shrink-0 @max-[520px]:hidden" />
        <span className="shrink-0 truncate text-text-muted" style={espera ? { color: FLOW_COR.fila } : f.estado === 'rodando' ? undefined : { color: FLOW_ESTADO[f.estado].cor }}>{texto}</span>
      </button>
      {f.estado === 'esperando' && <Button size="sm" variant="light" className="shrink-0" onClick={onConversa}>Responder</Button>}
    </div>
  );
}
