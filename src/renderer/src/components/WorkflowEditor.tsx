import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, Plus, Trash2, X } from 'lucide-react';
import type { Config, Workflow, WorkflowStep } from '../../../shared/api';
import { cn, errMsg } from '@/lib/utils';
import { Avatar, Tag } from './ui/avatar';
import { Field, Input } from './ui/input';
import { Section } from './ui/settings';
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from './ui/menu';
import { ENGINE_LABEL } from './EngineDot';
import { ModelPicker } from './Pickers';
import { FormShell } from './FormShell';

interface StepRow extends WorkflowStep {
  key: number;
}

let nextKey = 1;
const withKey = (p: WorkflowStep): StepRow => ({ ...p, key: nextKey++ });

export function WorkflowEditor({ workflow, config, onSaved, onDeleted }: {
  workflow?: Workflow;
  config: Config | null;
  onSaved: (arquivo: string) => void;
  onDeleted: () => void;
}) {
  const agents = config?.agents ?? [];
  const [nome, setNome] = useState(workflow?.nome ?? '');
  const [passos, setPassos] = useState<StepRow[]>(() => (workflow?.passos ?? (agents[0] ? [{ agente: agents[0].nome }] : [])).map(withKey));
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const dragFrom = useRef<number | null>(null);

  const plain = passos.map(({ agente, modelo, esforco }) => {
    const out: WorkflowStep = { agente };
    if (modelo?.trim()) out.modelo = modelo.trim();
    if (esforco?.trim()) out.esforco = esforco.trim();
    return out;
  });
  const dirty = !workflow || nome !== workflow.nome || JSON.stringify(plain) !== JSON.stringify(workflow.passos);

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
    setSaving(true);
    setError(undefined);
    try {
      const arquivo = await window.orca.saveWorkflow({ nome: nome.trim(), passos: plain }, workflow?.arquivo);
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
      await window.orca.deleteConfigFile(workflow.arquivo);
      onDeleted();
    } catch (err) {
      setError(errMsg(err));
    }
  };

  return (
    <FormShell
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
      <Field label="Nome">
        <Input value={nome} autoFocus={!workflow} placeholder="corrigir-tarefa" onChange={(e) => setNome(e.target.value.toLowerCase().replace(/\s+/g, '-'))} />
      </Field>

      <Section title="Passos" action={<span className="text-xs text-text-dim">arraste para reordenar</span>}>
        <p className="-mt-1 px-1 text-xs text-text-muted">Rodam em sequência. Cada passo recebe o pedido original e a saída do passo anterior.</p>
        {!agents.length && <p className="rounded-lg bg-warning/12 px-3 py-2 text-sm text-warning">Crie um agente antes de montar um workflow.</p>}

        <ol className="flex flex-col">
          {passos.map((p, i) => {
            const agent = agents.find((a) => a.nome === p.agente);
            return (
              <li key={p.key}>
                {i > 0 && <div className="ml-[38px] h-4 w-px bg-border-grouped" />}
                <div
                  draggable
                  onDragStart={(e) => { dragFrom.current = i; setDrag(i); e.dataTransfer.effectAllowed = 'move'; }}
                  onDragEnd={() => { setDrag(null); setOver(null); }}
                  onDragOver={(e) => { e.preventDefault(); if (over !== i) setOver(i); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragFrom.current !== null) move(dragFrom.current, i);
                    dragFrom.current = null;
                    setDrag(null);
                    setOver(null);
                  }}
                  className={cn(
                    'group flex items-center gap-2 rounded-card border bg-surface px-2 py-2 transition-colors',
                    drag === i && 'opacity-40',
                    over === i && drag !== null && drag !== i ? 'border-accent' : 'border-border',
                  )}
                >
                  <GripVertical className="size-4 shrink-0 text-text-dim" />
                  <span className="relative">
                    <Avatar name={p.agente || '?'} size={40} />
                    <span className="absolute -bottom-1 -right-1 flex size-[18px] items-center justify-center rounded-full border-2 border-surface bg-light text-[10px] font-bold text-light-fg">{i + 1}</span>
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col items-start">
                    <MenuRoot>
                      <MenuTrigger asChild>
                        <button className="flex max-w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 text-md font-medium hover:bg-surface-hover data-[state=open]:bg-surface-hover">
                          <span className="truncate">{p.agente || 'escolher agente'}</span>
                          {!agent && p.agente && <Tag className="text-warning">não existe</Tag>}
                          <ChevronDown className="size-3.5 shrink-0 text-text-muted" />
                        </button>
                      </MenuTrigger>
                      <MenuContent>
                        {agents.map((a) => (
                          <MenuItem key={a.nome} icon={<Avatar name={a.nome} size={22} />} hint={ENGINE_LABEL[a.motor]} checked={a.nome === p.agente}
                            onSelect={() => setStep(i, { agente: a.nome, modelo: undefined, esforco: undefined })}>{a.nome}</MenuItem>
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
              </li>
            );
          })}
        </ol>

        <button
          disabled={!agents.length}
          onClick={() => setPassos((ps) => [...ps, withKey({ agente: ps.at(-1)?.agente ?? agents[0]!.nome })])}
          className={cn('flex h-12 items-center justify-center gap-2 rounded-card border border-dashed border-border-grouped text-sm text-text-muted transition-colors hover:border-text-dim hover:text-text disabled:opacity-40', passos.length > 0 && 'mt-4')}
        >
          <Plus className="size-4" /> Adicionar passo
        </button>
      </Section>
    </FormShell>
  );
}

function IconBtn({ children, title, onClick, disabled }: { children: React.ReactNode; title: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button title={title} onClick={onClick} disabled={disabled}
      className="flex size-7 items-center justify-center rounded-md text-text-muted hover:bg-surface-hover hover:text-text disabled:opacity-30 [&_svg]:size-4">
      {children}
    </button>
  );
}
