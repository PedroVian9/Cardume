import { useRef, useState, type ReactNode } from 'react';
import {
  ArrowDown, ArrowUp, Braces, ChevronDown, Flag, GitBranch, GripVertical, ListChecks, MessageSquareText, Plus, Trash2, X, Zap,
} from 'lucide-react';
import type { AnswerField, Config, FieldType, Workflow, WorkflowStep } from '../../../shared/api';
import { BUILTIN_VARS, conditionFields, FIELD_RE, FIELD_TYPES, templateVars } from '../../../core/workflow';
import { cn, errMsg } from '@/lib/utils';
import { Avatar, Tag } from './ui/avatar';
import { agentTitle } from './ui/face';
import { Field, Input, Textarea } from './ui/input';
import { Section } from './ui/settings';
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from './ui/menu';
import { ENGINE_LABEL } from './EngineDot';
import { ModelPicker } from './Pickers';
import { FormShell } from './FormShell';

// Editor de workflow no jeito do OpenBot, mas em fila: um nó de início (o pedido do chat), os
// passos (cada um um agente) e o fim. Cada passo pode ter tarefa própria, pedir respostas
// estruturadas e só rodar se uma condição sobre as respostas anteriores for verdadeira.

interface StepRow extends WorkflowStep {
  key: number;
}

let nextKey = 1;
const withKey = (p: WorkflowStep): StepRow => ({ ...p, key: nextKey++ });

const TYPE_LABEL: Record<FieldType, string> = { texto: 'texto', 'sim/nao': 'sim/não', numero: 'número' };

function plainStep({ agente, modelo, esforco, tarefa, respostas, se }: StepRow): WorkflowStep {
  const out: WorkflowStep = { agente };
  if (modelo?.trim()) out.modelo = modelo.trim();
  if (esforco?.trim()) out.esforco = esforco.trim();
  if (tarefa?.trim()) out.tarefa = tarefa.trim();
  const campos = (respostas ?? []).filter((f) => f.nome.trim()).map((f) => ({ nome: f.nome.trim(), tipo: f.tipo }));
  if (campos.length) out.respostas = campos;
  if (se?.trim()) out.se = se.trim();
  return out;
}

export function WorkflowEditor({ workflow, config, onSaved, onDeleted }: {
  workflow?: Workflow;
  config: Config | null;
  onSaved: (arquivo: string) => void;
  onDeleted: () => void;
}) {
  const agents = config?.agents ?? [];
  const [nome, setNome] = useState(workflow?.nome ?? '');
  const [descricao, setDescricao] = useState(workflow?.descricao ?? '');
  const [passos, setPassos] = useState<StepRow[]>(() => (workflow?.passos ?? (agents[0] ? [{ agente: agents[0].nome }] : [])).map(withKey));
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const dragFrom = useRef<number | null>(null);

  const plain = passos.map(plainStep);
  const dirty = !workflow || nome !== workflow.nome || descricao.trim() !== (workflow.descricao ?? '') || JSON.stringify(plain) !== JSON.stringify(workflow.passos);

  // Problemas que impedem salvar: campo com nome inválido ou repetido, condição que não dá para ler.
  const problems = passos.map((p) => stepProblem(p));
  const firstProblem = problems.findIndex(Boolean);

  const setStep = (i: number, patch: Partial<WorkflowStep>) => setPassos((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= passos.length || from === to) return;
    setPassos((ps) => {
      const n = [...ps];
      const [x] = n.splice(from, 1);
      n.splice(to, 0, x!);
      return n;
    });
  };

  const save = async () => {
    if (firstProblem >= 0) {
      setError(`Passo ${firstProblem + 1}: ${problems[firstProblem]}`);
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      const arquivo = await window.cardume.saveWorkflow({ nome: nome.trim(), descricao: descricao.trim() || undefined, passos: plain }, workflow?.arquivo);
      setSaved(true);
      setTimeout(() => setSaved(false), 1600);
      onSaved(arquivo);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!workflow || !confirm(`Apagar o workflow "${workflow.nome}" (${workflow.arquivo})?`)) return;
    try {
      await window.cardume.deleteConfigFile(workflow.arquivo);
      onDeleted();
    } catch (err) {
      setError(errMsg(err));
    }
  };

  return (
    <FormShell
      wide
      icon={<Avatar name={nome || 'workflow'} size={20} kind="workflow" />}
      title={workflow ? workflow.nome : 'Novo workflow'}
      sub={workflow ? workflow.arquivo : `workflows/${nome.trim() || '<nome>'}.yaml`}
      error={error}
      dirty={dirty}
      saving={saving}
      saved={saved}
      canSave={!!nome.trim() && passos.length > 0}
      onSave={save}
      extra={workflow && (
        <button onClick={remove} title="Apagar workflow" className="flex size-7 items-center justify-center rounded-md text-text-muted hover:bg-surface-hover hover:text-danger-text">
          <Trash2 className="size-4" />
        </button>
      )}
    >
      <div className="grid grid-cols-[220px_1fr] gap-3">
        <Field label="Nome">
          <Input value={nome} autoFocus={!workflow} placeholder="corrigir-tarefa" onChange={(e) => setNome(e.target.value.toLowerCase().replace(/\s+/g, '-'))} />
        </Field>
        <Field label="Descrição">
          <Input value={descricao} placeholder="Do plano ao QA, para uma tarefa do board" onChange={(e) => setDescricao(e.target.value)} />
        </Field>
      </div>

      <Section title="Fluxo" action={<span className="text-xs text-text-dim">arraste para reordenar</span>}>
        {!agents.length && <p className="rounded-lg bg-warning/12 px-3 py-2 text-sm text-warning">Crie um agente antes de montar um workflow.</p>}

        <div className="flex flex-col">
          <Node icon={<Zap />} tone="accent" title="Pedido" sub="A mensagem enviada no chat vira {{pedido}} para todos os passos." />

          {passos.map((p, i) => {
            const agent = agents.find((a) => a.nome === p.agente);
            // Campos que os passos de cima respondem: dá para usar na condição e na tarefa deste.
            const fields = passos.slice(0, i).flatMap((q, j) => (q.respostas ?? []).filter((f) => f.nome.trim()).map((f) => ({ ...f, passo: j + 1 })));
            return (
              <div key={p.key} className="flex flex-col">
                <Connector condition={p.se?.trim()} />
                <div
                  onDragOver={(e) => { e.preventDefault(); if (over !== i) setOver(i); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragFrom.current !== null) move(dragFrom.current, i);
                    dragFrom.current = null;
                    setDrag(null);
                    setOver(null);
                  }}
                  className={cn(
                    'group rounded-card border bg-surface transition-colors',
                    drag === i && 'opacity-40',
                    over === i && drag !== null && drag !== i ? 'border-accent' : problems[i] ? 'border-danger/50' : 'border-border-strong',
                  )}
                >
                  <div className="flex items-center gap-2 px-2 py-2">
                    <span
                      draggable
                      onDragStart={(e) => { dragFrom.current = i; setDrag(i); e.dataTransfer.effectAllowed = 'move'; }}
                      onDragEnd={() => { setDrag(null); setOver(null); }}
                      className="flex h-9 cursor-grab items-center active:cursor-grabbing"
                    >
                      <GripVertical className="size-4 shrink-0 text-text-dim" />
                    </span>
                    <span className="relative">
                      <Avatar name={p.agente || '?'} size={38} />
                      <span className="absolute -bottom-1 -right-1 flex size-[18px] items-center justify-center rounded-full border-2 border-surface bg-light text-[10px] font-bold text-light-fg">{i + 1}</span>
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col items-start">
                      <MenuRoot>
                        <MenuTrigger asChild>
                          <button className="flex max-w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 text-md font-medium hover:bg-surface-hover data-[state=open]:bg-surface-hover">
                            <span className="truncate">{p.agente ? agentTitle(p.agente) : 'escolher agente'}</span>
                            {!agent && p.agente && <Tag className="text-warning">não existe</Tag>}
                            <ChevronDown className="size-3.5 shrink-0 text-text-muted" />
                          </button>
                        </MenuTrigger>
                        <MenuContent>
                          {agents.map((a) => (
                            <MenuItem key={a.nome} icon={<Avatar name={a.nome} size={22} />} hint={ENGINE_LABEL[a.motor]} checked={a.nome === p.agente}
                              onSelect={() => setStep(i, { agente: a.nome, modelo: undefined, esforco: undefined })}>{a.titulo ?? a.nome}</MenuItem>
                          ))}
                        </MenuContent>
                      </MenuRoot>
                      {agent && (
                        <ModelPicker motor={agent.motor} value={{ modelo: p.modelo, esforco: p.esforco }}
                          fallback={{ modelo: agent.modelo, esforco: agent.esforco }} align="start"
                          onChange={(v) => setStep(i, { modelo: v.modelo, esforco: v.esforco })} className="-ml-1 h-6 text-text-muted" />
                      )}
                    </div>
                    <div className="flex items-center opacity-0 transition-opacity group-hover:opacity-100">
                      <IconBtn title="Subir" disabled={i === 0} onClick={() => move(i, i - 1)}><ArrowUp /></IconBtn>
                      <IconBtn title="Descer" disabled={i === passos.length - 1} onClick={() => move(i, i + 1)}><ArrowDown /></IconBtn>
                      <IconBtn title="Tirar passo" onClick={() => setPassos((ps) => ps.filter((_, j) => j !== i))}><X /></IconBtn>
                    </div>
                  </div>

                  <StepDetails step={p} index={i} fields={fields} problem={problems[i]} onChange={(patch) => setStep(i, patch)} />
                </div>
              </div>
            );
          })}

          <Connector />
          <button
            disabled={!agents.length}
            onClick={() => setPassos((ps) => [...ps, withKey({ agente: ps.at(-1)?.agente ?? agents[0]!.nome })])}
            className="flex h-11 items-center justify-center gap-2 rounded-card border border-dashed border-border-grouped text-sm text-text-muted transition-colors hover:border-text-dim hover:text-text disabled:opacity-40"
          >
            <Plus className="size-4" /> Adicionar passo
          </button>
          <Connector />
          <Node icon={<Flag />} title="Fim" sub="A resposta de cada passo fica no chat. Passos com condição falsa aparecem como pulados." />
        </div>
      </Section>
    </FormShell>
  );
}

/** Erro de um passo, ou undefined. */
function stepProblem(p: WorkflowStep): string | undefined {
  const nomes = (p.respostas ?? []).map((f) => f.nome.trim()).filter(Boolean);
  const bad = nomes.find((n) => !FIELD_RE.test(n));
  if (bad) return `o campo "${bad}" só pode ter letras minúsculas, números e _.`;
  if (nomes.some((n) => BUILTIN_VARS.includes(n))) return 'os nomes "pedido" e "anterior" são reservados.';
  if (new Set(nomes).size !== nomes.length) return 'há campos de resposta repetidos.';
  if (p.se?.trim()) {
    try { conditionFields(p.se); } catch (err) { return `condição inválida, ${errMsg(err)}.`; }
  }
  return undefined;
}

/** Tarefa, respostas e condição de um passo. Cada parte aparece quando é usada ou quando o usuário liga. */
function StepDetails({ step, index, fields, problem, onChange }: {
  step: StepRow;
  index: number;
  fields: (AnswerField & { passo: number })[];
  problem?: string;
  onChange: (patch: Partial<WorkflowStep>) => void;
}) {
  const [open, setOpen] = useState<{ se: boolean; tarefa: boolean; respostas: boolean }>(() => ({
    se: !!step.se, tarefa: !!step.tarefa, respostas: !!step.respostas?.length,
  }));
  const tarefaRef = useRef<HTMLTextAreaElement>(null);
  const known = new Set([...BUILTIN_VARS, ...fields.map((f) => f.nome)]);
  let condFields: string[] = [];
  try { condFields = step.se ? conditionFields(step.se) : []; } catch { /* erro mostrado abaixo */ }
  const unknownInCond = condFields.filter((f) => !fields.some((x) => x.nome === f));
  const unknownInTask = templateVars(step.tarefa ?? '').filter((v) => !known.has(v));

  const insertVar = (v: string) => {
    const el = tarefaRef.current;
    const text = step.tarefa ?? '';
    const pos = el ? el.selectionStart : text.length;
    const next = `${text.slice(0, pos)}{{${v}}}${text.slice(pos)}`;
    onChange({ tarefa: next });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(pos + v.length + 4, pos + v.length + 4); });
  };
  const addToCondition = (f: AnswerField) => {
    const term = f.tipo === 'sim/nao' ? f.nome : `${f.nome} = `;
    onChange({ se: step.se?.trim() ? `${step.se.trim()} e ${term}` : term });
  };
  const campos = step.respostas ?? [];
  const setCampo = (j: number, patch: Partial<AnswerField>) => onChange({ respostas: campos.map((c, k) => (k === j ? { ...c, ...patch } : c)) });

  const toggles: { id: keyof typeof open; icon: ReactNode; label: string; disabled?: boolean; title?: string }[] = [
    { id: 'se', icon: <GitBranch />, label: 'Condição', disabled: index === 0, title: index === 0 ? 'O primeiro passo sempre roda.' : 'Rodar só se as respostas anteriores mandarem' },
    { id: 'tarefa', icon: <MessageSquareText />, label: 'Tarefa', title: 'Texto próprio para este passo, com {{variáveis}}' },
    { id: 'respostas', icon: <ListChecks />, label: 'Respostas', title: 'Campos que o agente devolve para os próximos passos' },
  ];

  return (
    <div className="flex flex-col gap-3 border-t border-border px-3 pb-3 pt-2.5">
      {open.se && index > 0 && (
        <Part icon={<GitBranch />} label="Só roda se" onClose={() => { onChange({ se: undefined }); setOpen((o) => ({ ...o, se: false })); }}>
          <Input value={step.se ?? ''} onChange={(e) => onChange({ se: e.target.value })} placeholder="plano_pronto e fazer_back = sim"
            className="h-8 font-mono text-xs" spellCheck={false} />
          {fields.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-0.5 text-[11px] text-text-dim">Campos:</span>
              {fields.map((f) => (
                <button key={`${f.passo}-${f.nome}`} onClick={() => addToCondition(f)} title={`Respondido no passo ${f.passo} (${TYPE_LABEL[f.tipo]})`}
                  className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] text-text-secondary hover:bg-white/[0.1] hover:text-text">
                  {f.nome}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-text-dim">Nenhum passo acima pede respostas. Ligue “Respostas” num passo anterior para ter campos aqui.</p>
          )}
          {unknownInCond.length > 0 && <p className="text-[11px] text-warning">Nenhum passo acima responde {unknownInCond.join(', ')}: a condição vai dar falso.</p>}
          <p className="text-[11px] text-text-dim [&_code]:font-mono [&_code]:text-text-secondary">Use <code>e</code>, <code>ou</code>, <code>não</code>, <code>=</code>, <code>!=</code>, <code>&gt;</code>, <code>&lt;</code>. Falso: o passo é pulado e o fluxo segue.</p>
        </Part>
      )}

      {open.tarefa && (
        <Part icon={<MessageSquareText />} label="Tarefa" onClose={() => { onChange({ tarefa: undefined }); setOpen((o) => ({ ...o, tarefa: false })); }}>
          <Textarea ref={tarefaRef} value={step.tarefa ?? ''} onChange={(e) => onChange({ tarefa: e.target.value })} rows={4}
            placeholder={'Vazio: o pedido original e a saída do passo anterior.\nEx.: Revise o plano para {{pedido}}.\n\n{{anterior}}'}
            className="min-h-[92px] font-mono text-xs leading-[18px]" spellCheck={false} />
          <div className="flex flex-wrap items-center gap-1">
            <Braces className="mr-0.5 size-3 text-text-dim" />
            {[...BUILTIN_VARS, ...fields.map((f) => f.nome)].filter((v, k, a) => a.indexOf(v) === k).map((v) => (
              <button key={v} onClick={() => insertVar(v)}
                className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] text-text-secondary hover:bg-white/[0.1] hover:text-text">
                {`{{${v}}}`}
              </button>
            ))}
          </div>
          {unknownInTask.length > 0 && <p className="text-[11px] text-warning">Sem valor neste ponto: {unknownInTask.map((v) => `{{${v}}}`).join(', ')} (fica vazio).</p>}
        </Part>
      )}

      {open.respostas && (
        <Part icon={<ListChecks />} label="Respostas" onClose={() => { onChange({ respostas: undefined }); setOpen((o) => ({ ...o, respostas: false })); }}>
          <p className="text-[11px] text-text-dim">O agente termina a resposta com estes campos. Os próximos passos usam nas condições e na tarefa.</p>
          <div className="flex flex-col gap-1.5">
            {campos.map((c, j) => (
              <div key={j} className="flex items-center gap-1.5">
                <Input value={c.nome} placeholder="plano_pronto" spellCheck={false}
                  onChange={(e) => setCampo(j, { nome: e.target.value.toLowerCase().replace(/[\s-]+/g, '_') })}
                  className="h-8 flex-1 font-mono text-xs" />
                <div className="flex h-8 shrink-0 items-center rounded-full border border-border-strong p-0.5">
                  {FIELD_TYPES.map((t) => (
                    <button key={t} onClick={() => setCampo(j, { tipo: t })}
                      className={cn('h-full rounded-full px-2.5 text-[11px] transition-colors', c.tipo === t ? 'bg-light font-semibold text-light-fg' : 'text-text-muted hover:text-text')}>
                      {TYPE_LABEL[t]}
                    </button>
                  ))}
                </div>
                <IconBtn title="Tirar campo" onClick={() => onChange({ respostas: campos.filter((_, k) => k !== j) })}><X /></IconBtn>
              </div>
            ))}
          </div>
          <button onClick={() => onChange({ respostas: [...campos, { nome: '', tipo: 'sim/nao' }] })}
            className="flex h-7 w-fit items-center gap-1 rounded-md px-1.5 text-xs text-text-muted hover:bg-surface-hover hover:text-text">
            <Plus className="size-3.5" /> Campo
          </button>
        </Part>
      )}

      {problem && <p className="text-xs text-danger-text">{problem}</p>}

      <div className="flex flex-wrap gap-1">
        {toggles.filter((t) => !open[t.id] || (t.id === 'se' && index === 0)).map((t) => (
          <button key={t.id} disabled={t.disabled} title={t.title}
            onClick={() => {
              setOpen((o) => ({ ...o, [t.id]: true }));
              if (t.id === 'respostas' && !campos.length) onChange({ respostas: [{ nome: '', tipo: 'sim/nao' }] });
            }}
            className="flex h-7 items-center gap-1.5 rounded-full border border-border-strong px-2.5 text-xs text-text-muted transition-colors hover:border-text-dim hover:text-text disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-3.5">
            <Plus className="!size-3" />{t.icon}{t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Part({ icon, label, onClose, children }: { icon: ReactNode; label: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5 text-xs font-medium text-text-secondary [&>svg]:size-3.5 [&>svg]:text-text-muted">
        {icon}
        {label}
        <button onClick={onClose} title={`Tirar ${label.toLowerCase()}`} className="ml-auto flex size-6 items-center justify-center rounded-md text-text-dim hover:bg-surface-hover hover:text-text">
          <X className="size-3.5" />
        </button>
      </div>
      {children}
    </div>
  );
}

/** Nó fixo do fluxo (início e fim). */
function Node({ icon, title, sub, tone }: { icon: ReactNode; title: string; sub: string; tone?: 'accent' }) {
  return (
    <div className="flex items-center gap-3 rounded-card border border-border-strong bg-surface/60 px-3 py-2.5">
      <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg [&>svg]:size-4', tone === 'accent' ? 'bg-accent/15 text-accent-text' : 'bg-white/[0.06] text-text-muted')}>
        {icon}
      </span>
      <div className="min-w-0">
        <div className="text-sm font-medium">{title}</div>
        <div className="text-xs text-text-muted">{sub}</div>
      </div>
    </div>
  );
}

/** Linha entre nós; com condição, mostra o "se" no meio. */
function Connector({ condition }: { condition?: string }) {
  return (
    <div className="flex flex-col items-start pl-[26px]">
      <div className={cn('w-px bg-border-grouped', condition ? 'h-2.5' : 'h-5')} />
      {condition && (
        <>
          <span className="-ml-3 flex max-w-full items-center gap-1.5 rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[11px] text-warning">
            <GitBranch className="size-3 shrink-0" />
            <span className="truncate font-mono">se {condition}</span>
          </span>
          <div className="h-2.5 w-px bg-border-grouped" />
        </>
      )}
    </div>
  );
}

function IconBtn({ children, title, onClick, disabled }: { children: ReactNode; title: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button title={title} onClick={onClick} disabled={disabled}
      className="flex size-7 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-surface-hover hover:text-text disabled:opacity-30 [&_svg]:size-4">
      {children}
    </button>
  );
}
