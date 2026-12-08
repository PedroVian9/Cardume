import { useState } from 'react';
import { Brain, FileText, Sparkles, Trash2, Workflow as WorkflowIcon } from 'lucide-react';
import type { Agent, Config, EngineName } from '../../../shared/api';
import { cn, errMsg } from '@/lib/utils';
import { AgentFace, colorOf, CORES, faceOf, ROSTO_NOME, ROSTOS } from './ui/face';
import { Field, Input, Textarea } from './ui/input';
import { Group, Row, Section, Switch } from './ui/settings';
import { ModelPicker } from './Pickers';
import { FormShell } from './FormShell';

export function AgentForm({ agent, config, onSaved, onDeleted }: {
  agent?: Agent;
  config: Config | null;
  onSaved: (arquivo: string) => void;
  onDeleted: () => void;
}) {
  const [nome, setNome] = useState(agent?.nome ?? '');
  const [motor, setMotor] = useState<EngineName>(agent?.motor ?? 'claude');
  const [modelo, setModelo] = useState<string | undefined>(agent?.modelo);
  const [esforco, setEsforco] = useState<string | undefined>(agent?.esforco);
  const [rosto, setRosto] = useState<string | undefined>(agent?.rosto);
  const [cor, setCor] = useState<string | undefined>(agent?.cor);
  const [skills, setSkills] = useState<string[]>(agent?.skills ?? []);
  const [instrucoes, setInstrucoes] = useState(agent?.instrucoes ?? '');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const dirty = !agent || nome !== agent.nome || motor !== agent.motor || (modelo ?? '') !== (agent.modelo ?? '') ||
    (esforco ?? '') !== (agent.esforco ?? '') || (rosto ?? '') !== (agent.rosto ?? '') || (cor ?? '') !== (agent.cor ?? '') ||
    JSON.stringify(skills) !== JSON.stringify(agent.skills) || instrucoes !== agent.instrucoes;
  const usedBy = config?.workflows.filter((w) => w.passos.some((p) => p.agente === agent?.nome)).map((w) => w.nome) ?? [];
  const available = config?.skills ?? [];
  const unknown = skills.filter((s) => !available.some((k) => k.nome === s));

  const save = async () => {
    setSaving(true);
    setError(undefined);
    try {
      const arquivo = await window.orca.saveAgent({ nome: nome.trim(), motor, modelo: modelo?.trim() || undefined, esforco, rosto, cor, skills, instrucoes }, agent?.arquivo);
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
    if (!agent) return;
    const aviso = usedBy.length ? `\n\nOs workflows ${usedBy.join(', ')} usam este agente.` : '';
    if (!confirm(`Apagar o agente "${agent.nome}" (${agent.arquivo})?${aviso}`)) return;
    try {
      await window.orca.deleteConfigFile(agent.arquivo);
      onDeleted();
    } catch (err) {
      setError(errMsg(err));
    }
  };

  return (
    <FormShell
      icon={<AgentFace name={nome || 'novo'} rosto={rosto} cor={cor} size={22} />}
      title={agent ? agent.nome : 'Novo agente'}
      sub={agent ? agent.arquivo : `agents/${nome.trim() || '<nome>'}.md`}
      error={error}
      dirty={dirty}
      saving={saving}
      saved={saved}
      canSave={!!nome.trim()}
      onSave={save}
      extra={agent && (
        <button onClick={remove} title="Apagar agente" className="flex size-7 items-center justify-center rounded-md text-text-muted hover:bg-surface-hover hover:text-danger-text">
          <Trash2 className="size-4" />
        </button>
      )}
    >
      <FacePicker nome={nome || 'novo'} rosto={rosto} cor={cor} onRosto={setRosto} onCor={setCor} />

      <Field label="Nome" hint="Minúsculas, números e hífen. Vira o nome do arquivo.">
        <Input value={nome} autoFocus={!agent} placeholder="backend" onChange={(e) => setNome(e.target.value.toLowerCase().replace(/\s+/g, '-'))} />
      </Field>

      <Section title="Cérebro">
        <Group>
          <Row icon={<Brain />} label="Motor e modelo" sub="Vale nos workflows e é o padrão no chat" chevron={false}
            value={
              <ModelPicker
                motor={motor}
                value={{ modelo, esforco }}
                onChange={(v) => { setModelo(v.modelo); setEsforco(v.esforco); }}
                onMotorChange={(m, v) => { setMotor(m); setModelo(v.modelo); setEsforco(v.esforco); }}
              />
            }
          />
        </Group>
      </Section>

      <Section title="Instruções">
        <Textarea
          value={instrucoes}
          onChange={(e) => setInstrucoes(e.target.value)}
          placeholder={'Você é o agente de backend do time.\n\n- Siga os padrões de src/api\n- Rode os testes antes de terminar'}
          className="min-h-[260px] resize-y font-mono text-[12.5px] leading-[19px]"
          spellCheck={false}
        />
      </Section>

      <Section title="Habilidades" action={<span className="text-xs text-text-dim">{skills.length} atribuída(s)</span>}>
        {!available.length && !unknown.length ? (
          <p className="px-1 text-sm text-text-muted">Nenhuma skill no repositório. Crie em <code className="font-mono text-xs">skills/&lt;nome&gt;/SKILL.md</code>.</p>
        ) : (
          <Group>
            {available.map((s) => {
              const on = skills.includes(s.nome);
              const toggle = (v: boolean) => setSkills(v ? [...skills, s.nome] : skills.filter((x) => x !== s.nome));
              return (
                <Row key={s.nome} icon={<Sparkles />} label={s.nome} sub={s.descricao ?? s.conteudo.split('\n')[0]} chevron={false} onClick={() => toggle(!on)}>
                  <Switch checked={on} onChange={toggle} label={s.nome} />
                </Row>
              );
            })}
            {unknown.map((s) => (
              <Row key={s} icon={<Sparkles />} label={<span className="text-warning">{s}</span>} sub="Não existe no repositório" chevron={false}
                onClick={() => setSkills(skills.filter((x) => x !== s))} value="Tirar" />
            ))}
          </Group>
        )}
      </Section>

      {agent && (
        <Section title="Uso">
          <Group>
            <Row icon={<WorkflowIcon />} label="Workflows" value={usedBy.length ? usedBy.join(', ') : 'Nenhum'} chevron={false} />
            <Row icon={<FileText />} label="Arquivo" value={<span className="font-mono text-xs">{agent.arquivo}</span>} chevron={false} />
          </Group>
        </Section>
      )}
    </FormShell>
  );
}

/** Rosto do agente: grande e vivo no topo, com as formas e as cores para escolher. */
function FacePicker({ nome, rosto, cor, onRosto, onCor }: {
  nome: string; rosto?: string; cor?: string; onRosto: (r: string | undefined) => void; onCor: (c: string | undefined) => void;
}) {
  const atual = faceOf(nome, rosto);
  const corAtual = colorOf(nome, cor);
  return (
    <div className="flex flex-col items-center gap-3 pb-1 pt-1">
      <AgentFace name={nome} rosto={rosto} cor={cor} size={120} live follow />
      <div className="flex flex-wrap justify-center gap-1">
        {ROSTOS.map((r) => (
          <button key={r} title={ROSTO_NOME[r]} onClick={() => onRosto(r)}
            className={cn('flex size-12 items-center justify-center rounded-[12px] transition-colors', atual === r ? 'bg-surface-hover ring-1 ring-text-dim' : 'hover:bg-surface')}>
            <AgentFace name={nome} rosto={r} cor={cor} size={36} />
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        {CORES.map((c) => (
          <button key={c} title={c} onClick={() => onCor(c)}
            className={cn('size-5 rounded-full transition-transform hover:scale-110', corAtual === c && 'ring-2 ring-text ring-offset-2 ring-offset-canvas')}
            style={{ background: c }} />
        ))}
        {(rosto || cor) && (
          <button onClick={() => { onRosto(undefined); onCor(undefined); }} className="ml-1 text-xs text-text-muted hover:text-text">Automático</button>
        )}
      </div>
    </div>
  );
}
