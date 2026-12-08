import { useEffect, useState } from 'react';
import { ArrowLeft, Brain, Dices, ShieldCheck, FileText, Sparkles, Trash2, Workflow as WorkflowIcon } from 'lucide-react';
import type { Agent, Config, EngineName, PermissionLevel } from '../../../shared/api';
import { PERMISSIONS, PERMISSION_HINT, PERMISSION_LABEL } from '@/lib/permissions';
import { cn, errMsg } from '@/lib/utils';
import { AgentFace, colorOf, CORES, faceOf, humorOf, HUMORES, ROSTO_NOME, ROSTOS } from './ui/face';
import { Field, Input, Textarea } from './ui/input';
import { Group, Row, Section, Switch } from './ui/settings';
import { ModelPicker } from './Pickers';
import { FormShell } from './FormShell';

export function AgentForm({ agent, config, onSaved, onDeleted, onBack }: {
  agent?: Agent;
  config: Config | null;
  onSaved: (arquivo: string, nome: string) => void | Promise<void>;
  onDeleted: () => void;
  onBack?: () => void;
}) {
  const [nome, setNome] = useState(agent?.nome ?? '');
  const [titulo, setTitulo] = useState(agent?.titulo ?? '');
  const [motor, setMotor] = useState<EngineName>(agent?.motor ?? 'claude');
  const [modelo, setModelo] = useState<string | undefined>(agent?.modelo);
  const [esforco, setEsforco] = useState<string | undefined>(agent?.esforco);
  const [permissao, setPermissao] = useState<PermissionLevel | undefined>(agent?.permissao);
  const [teto, setTeto] = useState<PermissionLevel>();
  useEffect(() => { void window.cardume.permissionCeiling().then(setTeto).catch(() => {}); }, []);
  const [rosto, setRosto] = useState<string | undefined>(agent?.rosto);
  const [cor, setCor] = useState<string | undefined>(agent?.cor);
  const [humor, setHumor] = useState<string | undefined>(agent?.humor);
  const [skills, setSkills] = useState<string[]>(agent?.skills ?? []);
  const [instrucoes, setInstrucoes] = useState(agent?.instrucoes ?? '');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const dirty = !agent || nome !== agent.nome || titulo !== (agent.titulo ?? '') || motor !== agent.motor || (modelo ?? '') !== (agent.modelo ?? '') ||
    (esforco ?? '') !== (agent.esforco ?? '') || (permissao ?? '') !== (agent.permissao ?? '') || (rosto ?? '') !== (agent.rosto ?? '') || (cor ?? '') !== (agent.cor ?? '') || (humor ?? '') !== (agent.humor ?? '') ||
    JSON.stringify(skills) !== JSON.stringify(agent.skills) || instrucoes !== agent.instrucoes;
  const usedBy = config?.workflows.filter((w) => w.passos.some((p) => p.agente === agent?.nome)).map((w) => w.nome) ?? [];
  const available = config?.skills ?? [];
  const unknown = skills.filter((s) => !available.some((k) => k.nome === s));

  const save = async () => {
    setSaving(true);
    setError(undefined);
    try {
      const arquivo = await window.cardume.saveAgent({ nome: nome.trim(), titulo: titulo.trim() || undefined, motor, modelo: modelo?.trim() || undefined, esforco, permissao, rosto, cor, humor, skills, instrucoes }, agent?.arquivo);
      setSaved(true);
      setTimeout(() => setSaved(false), 1600);
      await onSaved(arquivo, nome.trim());
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!agent) return;
    const aviso = usedBy.length ? `\n\nOs workflows ${usedBy.join(', ')} usam este agente.` : '';
    if (!confirm(`Apagar o agente "${agent.titulo ?? agent.nome}" (${agent.arquivo})?${aviso}`)) return;
    try {
      await window.cardume.deleteConfigFile(agent.arquivo);
      onDeleted();
    } catch (err) {
      setError(errMsg(err));
    }
  };

  return (
    <FormShell
      icon={<AgentFace name={nome || 'novo'} rosto={rosto} cor={cor} humor={humor} size={22} />}
      title={agent ? (titulo.trim() || agent.nome) : (titulo.trim() || 'Novo agente')}
      sub={agent ? agent.arquivo : `agents/${nome.trim() || '<nome>'}.md`}
      error={error}
      dirty={dirty}
      saving={saving}
      saved={saved}
      canSave={!!nome.trim()}
      onSave={save}
      extra={<>
        {onBack && <button type="button" onClick={onBack} disabled={saving} title="Voltar ao chat"
          className="no-drag flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs text-text-secondary hover:bg-surface-hover hover:text-text disabled:opacity-50">
          <ArrowLeft className="size-4" /> Voltar ao chat
        </button>}
        {agent && <button onClick={remove} title="Apagar agente" aria-label="Apagar agente" className="no-drag flex size-7 items-center justify-center rounded-md text-text-muted hover:bg-surface-hover hover:text-danger-text">
          <Trash2 className="size-4" />
        </button>}
      </>}
    >
      <FacePicker nome={nome || 'novo'} rosto={rosto} cor={cor} humor={humor}
        onChange={(v) => { setRosto(v.rosto); setCor(v.cor); setHumor(v.humor); }} />

      <Field label="Nome" hint="Minúsculas, números e hífen. Vira o nome do arquivo.">
        <Input value={nome} autoFocus={!agent} placeholder="backend" onChange={(e) => setNome(e.target.value.toLowerCase().replace(/\s+/g, '-'))} />
      </Field>

      <Field label="Nome de exibição" hint="Opcional. É o que aparece na lista e no chat; os workflows continuam usando o nome.">
        <Input value={titulo} placeholder="GAV · Back-end" onChange={(e) => setTitulo(e.target.value)} />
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
          <Row icon={<ShieldCheck />} label="Permissão"
            sub={permissao
              ? (teto && PERMISSIONS.indexOf(permissao) > PERMISSIONS.indexOf(teto)
                ? `Pede "${PERMISSION_LABEL[permissao]}", mas nesta máquina o teto é "${PERMISSION_LABEL[teto]}"`
                : PERMISSION_HINT[permissao])
              : `Sem pedido: usa o teto de cada máquina${teto ? ` (aqui: ${PERMISSION_LABEL[teto]})` : ''}`}
            chevron={false}
            value={
              <select value={permissao ?? ''} onChange={(e) => setPermissao((e.target.value || undefined) as PermissionLevel | undefined)}
                className="h-7 rounded-md border border-border bg-canvas px-2 text-sm text-text outline-none focus:border-text-dim">
                <option value="">Teto da máquina</option>
                {PERMISSIONS.map((p) => <option key={p} value={p}>{PERMISSION_LABEL[p]}</option>)}
              </select>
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

type Look = { rosto?: string; cor?: string; humor?: string };
const ABAS = [['forma', 'Forma'], ['cor', 'Cor'], ['humor', 'Humor']] as const;
const pick = <T,>(l: readonly T[]): T => l[Math.floor(Math.random() * l.length)]!;

/** Rosto do agente: grande e vivo no topo; abaixo, forma, cor e humor em abas. */
function FacePicker({ nome, rosto, cor, humor, onChange }: Look & { nome: string; onChange: (v: Look) => void }) {
  const [aba, setAba] = useState<(typeof ABAS)[number][0]>('forma');
  const atual = faceOf(nome, rosto);
  const corAtual = colorOf(nome, cor);
  const humorAtual = humorOf(nome, humor);
  const v = { rosto, cor, humor };
  const opt = (on: boolean) => cn('flex size-12 items-center justify-center rounded-[12px] transition-colors', on ? 'bg-surface-hover ring-1 ring-text-dim' : 'hover:bg-surface');
  return (
    <div className="flex flex-col items-center gap-3 pb-1 pt-1">
      <AgentFace name={nome} rosto={rosto} cor={cor} humor={humor} size={120} live follow />
      <div className="flex items-center gap-1">
        <div className="flex rounded-lg bg-surface p-0.5">
          {ABAS.map(([id, label]) => (
            <button key={id} onClick={() => setAba(id)}
              className={cn('h-7 rounded-md px-3 text-sm font-medium transition-colors', aba === id ? 'bg-surface-hover text-text' : 'text-text-muted hover:text-text')}>
              {label}
            </button>
          ))}
        </div>
        <button title="Sortear forma, cor e humor"
          onClick={() => onChange({ rosto: pick(ROSTOS), cor: pick(CORES).hex, humor: pick(HUMORES.slice(0, 10)).id })}
          className="flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-surface hover:text-text">
          <Dices className="size-4" />
        </button>
        {(rosto || cor || humor) && (
          <button onClick={() => onChange({})} className="h-8 rounded-md px-2 text-xs text-text-muted hover:bg-surface hover:text-text">Automático</button>
        )}
      </div>
      <div className={cn('flex min-h-[100px] flex-wrap content-start justify-center gap-1', aba === 'cor' ? 'max-w-[480px]' : 'max-w-[440px]')}>
        {aba === 'forma' && ROSTOS.map((r) => (
          <button key={r} title={ROSTO_NOME[r]} onClick={() => onChange({ ...v, rosto: r })} className={opt(atual === r)}>
            <AgentFace name={nome} rosto={r} cor={cor} humor={humor} size={34} />
          </button>
        ))}
        {aba === 'cor' && CORES.map((c) => (
          <button key={c.hex} title={c.nome} onClick={() => onChange({ ...v, cor: c.hex })} className={opt(corAtual.toLowerCase() === c.hex)}>
            <AgentFace name={nome} rosto={rosto} cor={c.hex} humor={humor} size={34} />
          </button>
        ))}
        {aba === 'humor' && HUMORES.map((h) => (
          <button key={h.id} title={h.nome} onClick={() => onChange({ ...v, humor: h.id })} className={opt(humorAtual === h.id)}>
            <AgentFace name={nome} rosto={rosto} cor={cor} humor={h.id} size={34} />
          </button>
        ))}
      </div>
    </div>
  );
}
