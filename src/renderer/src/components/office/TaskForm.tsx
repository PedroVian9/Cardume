import { useContext, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Crown, Play, Users, Workflow, X } from 'lucide-react';
import { MAX_ETAPAS, PRIORITY_LABEL, type AgentKey, type OfficeTask, type OfficeTaskInput, type TaskStepInput } from '../../../../shared/office';
import { useOffice } from '@/lib/office';
import { cn, errMsg } from '@/lib/utils';
import { Button } from '../ui/button';
import { Field, Input, Textarea } from '../ui/input';
import { Janela, LayerCtx, Pick, PickAgent, Segment, Who } from './bits';
import { flowId, flowsOf, FlowSteps, PickFlow } from './Flow';

const linhas = (s: string) => s.split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);

/** Criar ou editar uma tarefa, feita por um agente, por vários ou por um workflow. */
export function TaskForm({ inicial, tarefa, onClose, salas }: {
  inicial: OfficeTaskInput; /** Editando esta. */ tarefa?: OfficeTask; onClose: () => void;
  /** Agentes da sala em que o quadro foi aberto: aparecem primeiro. */ salas?: AgentKey[];
}) {
  const { projects, st, todos, porChave, nome, config } = useOffice();
  const noPopup = !!useContext(LayerCtx);
  const [t, setT] = useState(inicial);
  const [quem, setQuem] = useState<TaskStepInput[]>(() => (inicial.etapas?.length ? inicial.etapas : inicial.responsavel ? [{ agente: inicial.responsavel }] : []));
  const [fecha, setFecha] = useState<AgentKey | undefined>(inicial.etapas?.length ? inicial.responsavel : undefined);
  /** Quem faz: agentes escolhidos aqui ou a sequência de um workflow. Trocar de um para o outro não perde a escolha. */
  const [modo, setModo] = useState<'agentes' | 'workflow'>(inicial.fluxo ? 'workflow' : 'agentes');
  const [fluxo, setFluxo] = useState(inicial.fluxo);
  const porFluxo = modo === 'workflow';
  const info = useMemo(() => (porFluxo && fluxo ? flowsOf(config).find((f) => f.id === flowId(fluxo)) : undefined), [porFluxo, fluxo, config]);
  const [pronto, setPronto] = useState((inicial.criterios ?? []).join('\n'));
  const [outros, setOutros] = useState(false);
  const [erro, setErro] = useState<{ em?: 'titulo' | 'quem' | 'pausa'; texto: string }>();
  const [salvando, setSalvando] = useState<'criar' | 'comecar'>();
  const tituloRef = useRef<HTMLInputElement>(null);
  const muda = (p: Partial<OfficeTaskInput>) => { setErro(undefined); setT((x) => ({ ...x, ...p })); };
  // Com a tarefa andando, quem participa não muda.
  const presa = !!tarefa && tarefa.coluna !== 'fazer';
  const equipe = st?.equipes.find((e) => e.id === t.equipe);
  const varios = quem.length > 1;

  // Primeiro quem é da equipe (ou da sala); os outros, atrás de um botão.
  const agentes = useMemo(() => todos.filter((a) => !a.visitante), [todos]);
  const perto = equipe?.membros ?? salas;
  const escolhido = (k: AgentKey) => quem.some((q) => q.agente === k);
  const lista = perto?.length && !outros ? agentes.filter((a) => perto.includes(a.chave) || escolhido(a.chave)) : agentes;
  const quemFecha = fecha && escolhido(fecha) ? fecha : equipe?.lider && escolhido(equipe.lider) ? equipe.lider : quem[0]?.agente;
  const liga = (k: AgentKey) => {
    setErro(undefined);
    if (escolhido(k)) return setQuem(quem.filter((q) => q.agente !== k));
    if (quem.length >= MAX_ETAPAS) return setErro({ em: 'quem', texto: `Uma tarefa vai até ${MAX_ETAPAS} agentes.` });
    setQuem([...quem, { agente: k }]);
    if (!t.equipe) { const e = st?.equipes.find((x) => x.membros.includes(k)); if (e) setT((x) => ({ ...x, equipe: e.id })); }
  };
  const troca = (i: number, d: number) => setQuem((l) => { const n = [...l]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x!); return n; });

  const salva = async (comecar: boolean) => {
    if (!t.titulo.trim()) { setErro({ em: 'titulo', texto: 'Escreva um título para a tarefa.' }); tituloRef.current?.focus(); return; }
    if (porFluxo && !fluxo) { setErro({ em: 'quem', texto: 'Escolha o workflow que vai fazer esta tarefa.' }); return; }
    if (comecar && info?.problemas.length) { setErro({ em: 'quem', texto: `O workflow ${info.wf.nome} precisa de ajuste antes de começar.` }); return; }
    if (comecar && !porFluxo && !quem.length && !t.equipe) { setErro({ em: 'quem', texto: 'Para começar, escolha pelo menos um agente ou uma equipe.' }); return; }
    if (comecar && st?.ajustes.pausado) { setErro({ em: 'pausa', texto: 'O escritório está em pausa: nenhuma tarefa nova começa.' }); return; }
    const participam = porFluxo ? { fluxo: { nome: fluxo!.nome, pasta: fluxo!.pasta } } : {
      responsavel: varios ? quemFecha : quem[0]?.agente,
      etapas: varios ? quem.map((q) => ({ id: q.id, agente: q.agente, oque: q.oque?.trim() || undefined })) : [], ritmo: t.ritmo ?? 'ordem' as const,
    };
    const base = { titulo: t.titulo.trim(), detalhe: t.detalhe?.trim(), criterios: linhas(pronto), prioridade: t.prioridade, equipe: t.equipe, revisor: t.revisor };
    setErro(undefined);
    setSalvando(comecar ? 'comecar' : 'criar');
    try {
      if (tarefa) {
        await window.cardume.officeUpdateTask(tarefa.id, { ...base, ...(presa ? {} : { ...(porFluxo ? {} : { fluxo: null }), ...participam }) });
        if (comecar) await window.cardume.officeStartTask(tarefa.id);
      } else await window.cardume.officeAddTask({ ...base, ...participam, projetoId: t.projetoId }, comecar);
      onClose();
    } catch (e) { setErro({ texto: errMsg(e) }); setSalvando(undefined); }
  };

  return (
    <Janela title={`${tarefa ? 'Editar tarefa' : 'Nova tarefa'}${porFluxo && fluxo ? ` · ${fluxo.nome}` : ''}`} onClose={onClose} className="w-[min(720px,calc(100vw-32px))]">
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void salva(false); }}>
        <Field label="Título"><Input ref={tituloRef} autoFocus aria-invalid={erro?.em === 'titulo'} value={t.titulo} maxLength={120} onChange={(e) => muda({ titulo: e.target.value })} placeholder="Corrigir o cálculo do frete" /></Field>
        <Field label="Detalhes"><Textarea rows={4} value={t.detalhe ?? ''} onChange={(e) => muda({ detalhe: e.target.value })} placeholder="Contexto, onde mexer, o que não pode mudar" /></Field>
        <Field label="Pronto quando"><Textarea rows={2} value={pronto} onChange={(e) => setPronto(e.target.value)} placeholder={'Uma condição por linha\nOs testes passam'} /></Field>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Projeto"><Pick value={t.projetoId} disabled={!!tarefa} options={projects.map((p) => ({ id: p.id, nome: p.nome }))} onChange={(projetoId) => muda({ projetoId })} /></Field>
          <Field label="Equipe"><Pick value={t.equipe ?? ''} options={[{ id: '', nome: 'Nenhuma' }, ...(st?.equipes ?? []).map((e) => ({ id: e.id, nome: e.nome }))]} onChange={(v) => { muda({ equipe: v || undefined }); setOutros(false); }} /></Field>
          <Field label="Prioridade"><Pick value={t.prioridade ?? 'media'} options={(['alta', 'media', 'baixa'] as const).map((p) => ({ id: p, nome: PRIORITY_LABEL[p] }))} onChange={(prioridade) => muda({ prioridade })} /></Field>
        </div>

        <section aria-label="Quem faz" className="flex flex-col gap-2">
          {!presa && <Segment className="mb-1 self-start" value={modo} onChange={(m) => { setErro(undefined); setModo(m); }} options={[{ id: 'agentes', nome: <><Users />Agentes</>, title: 'Você escolhe quem participa' }, { id: 'workflow', nome: <><Workflow />Workflow</>, title: 'Uma sequência pronta: cada agente recebe o que o anterior fez' }]} />}
          <h3 className="flex items-baseline gap-2 px-0.5 text-sm text-text-secondary">Quem faz<span className="text-xs text-text-muted">{porFluxo ? presa ? 'Pare a tarefa para mudar' : info ? `${info.wf.nome} · até ${info.passos.length} ${info.passos.length === 1 ? 'turno' : 'turnos'}` : 'Escolha um workflow' : presa ? 'Pare a tarefa para mudar' : quem.length ? varios ? `${quem.length} agentes` : '' : equipe ? `Sem escolher, alguém livre de ${equipe.nome} pega` : 'Um agente ou vários'}</span></h3>
          {porFluxo && (presa ? <div className="rounded-md bg-surface p-3"><FlowSteps passos={tarefa!.fluxo?.passos ?? []} /></div> : <PickFlow value={fluxo} ruim={erro?.em === 'quem'} onChange={(r) => { setErro(undefined); setFluxo(tarefa?.fluxo && flowId(tarefa.fluxo) === flowId(r) ? tarefa.fluxo : r); }} />)}
          {!presa && !porFluxo && (
            <div className={cn('flex max-h-[150px] flex-wrap gap-1.5 overflow-y-auto rounded-md border bg-black/10 p-2', erro?.em === 'quem' ? 'border-danger' : 'border-border-strong')}>
              {lista.map((a) => {
                const on = escolhido(a.chave);
                return (
                  <button key={a.chave} type="button" aria-pressed={on} onClick={() => liga(a.chave)} title={a.equipe ? a.equipe.nome : undefined}
                    className={cn('flex h-8 items-center gap-1.5 rounded-full border pl-1 pr-2.5 text-sm transition-colors', on ? 'border-accent bg-accent/20 text-text' : 'border-transparent bg-surface text-text-muted hover:text-text')}>
                    <Who a={a} size={24} />{a.titulo}{on && <Check className="size-3.5 text-accent-text" />}
                  </button>
                );
              })}
              {lista.length < agentes.length && <button type="button" onClick={() => setOutros(true)} className="h-8 rounded-full px-2.5 text-sm text-text-muted hover:text-text">+ {agentes.length - lista.length} de outras equipes</button>}
              {!agentes.length && <p className="px-1 text-sm text-text-muted">Nenhum agente nas suas pastas ainda.</p>}
            </div>
          )}
          {varios && !porFluxo && (
            <>
              <ol className="flex flex-col gap-1.5">
                {quem.map((q, i) => (
                  <li key={q.agente} className="flex items-start gap-2 rounded-md bg-surface p-2">
                    <span className="flex h-8 w-[150px] shrink-0 items-center gap-2 text-sm font-medium">{t.ritmo !== 'juntos' && <span className="w-3 text-center text-xs tabular-nums text-text-muted">{i + 1}</span>}<Who a={porChave.get(q.agente)} size={26} /><span className="min-w-0 truncate" title={nome(q.agente)}>{nome(q.agente)}</span></span>
                    <Textarea rows={1} disabled={presa} aria-label={`O que ${nome(q.agente)} faz`} value={q.oque ?? ''} onChange={(e) => setQuem((l) => l.map((x, j) => (j === i ? { ...x, oque: e.target.value } : x)))} placeholder="O que faz nesta tarefa" className="min-h-8 flex-1 py-1.5 text-sm [field-sizing:content]" />
                    {!presa && <span className="flex h-8 shrink-0 items-center">
                      {t.ritmo !== 'juntos' && <><Button size="icon-sm" variant="ghost" title="Antes" disabled={!i} onClick={() => troca(i, -1)}><ArrowUp /></Button><Button size="icon-sm" variant="ghost" title="Depois" disabled={i === quem.length - 1} onClick={() => troca(i, 1)}><ArrowDown /></Button></>}
                      <Button size="icon-sm" variant="ghost" title="Tirar" onClick={() => liga(q.agente)}><X /></Button>
                    </span>}
                  </li>
                ))}
              </ol>
              <div className="grid grid-cols-2 items-end gap-3">
                <div className="flex flex-col gap-1.5"><span className="px-0.5 text-sm text-text-secondary">Ritmo</span><Segment className={cn('h-[38px] [&>button]:h-8', presa && 'pointer-events-none opacity-60')} value={t.ritmo ?? 'ordem'} onChange={(ritmo) => muda({ ritmo })} options={[{ id: 'ordem', nome: 'Um de cada vez', title: 'Cada um recebe o que os anteriores fizeram' }, { id: 'juntos', nome: 'Ao mesmo tempo', title: 'Melhor quando cada um mexe em arquivos diferentes' }]} /></div>
                <Field label="Quem fecha"><Pick disabled={presa} value={quemFecha} onChange={setFecha} options={quem.map((q) => ({ id: q.agente, nome: nome(q.agente), icone: <Crown /> }))} /></Field>
              </div>
              <p className="px-0.5 text-xs text-text-muted">{t.ritmo === 'juntos' ? 'Todos trabalham na mesma pasta: use quando cada um mexe em arquivos diferentes.' : 'Cada um recebe o que os anteriores fizeram.'} {quemFecha && `${nome(quemFecha)} junta tudo no fim.`} Usa {quem.length + 1} turnos.</p>
            </>
          )}
        </section>

        <Field label="Quem revisa"><PickAgent value={t.revisor} vazio={equipe ? 'Pela regra da equipe' : 'Ninguém'} onChange={(revisor) => muda({ revisor })} /></Field>

        {/* No popup os botões ficam à vista enquanto o formulário rola. */}
        <div className={cn('flex flex-col gap-3', noPopup && 'sticky -bottom-5 -mx-5 -mb-5 border-t border-white/[0.07] bg-[#16141e] px-5 py-3')}>
        {erro && (
          <div role="alert" className="flex items-center gap-3 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-text"><span className="flex-1">{erro.texto}</span>
            {erro.em === 'pausa' && <Button size="sm" variant="light" onClick={() => void window.cardume.officeSaveSettings({ pausado: false }).then(() => setErro(undefined))}>Tirar a pausa</Button>}</div>
        )}
        <div className="flex justify-end gap-2">
          <Button type="submit" disabled={!!salvando}>{tarefa ? 'Salvar' : 'Só criar'}</Button>
          {!presa && <Button variant="primary" disabled={!!salvando} onClick={() => void salva(true)}><Play />{salvando === 'comecar' ? 'Começando…' : tarefa ? 'Salvar e começar' : 'Criar e começar'}</Button>}
        </div>
        </div>
      </form>
    </Janela>
  );
}
