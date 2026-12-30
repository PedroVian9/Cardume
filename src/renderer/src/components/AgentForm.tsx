import { useEffect, useState, type ReactNode } from 'react';
import { AppWindow, ArrowLeft, BookOpen, Brain, CircleOff, Dices, FileText, Globe, Lock, ShieldCheck, Sparkles, Timer, Trash2, Workflow as WorkflowIcon, X } from 'lucide-react';
import type { Agent, AgentBrowser, AgentLimit, Config, EngineName } from '../../../shared/api';
import { agentBrowserYaml, normalizeSite } from '../../../shared/browser';
import { cn, errMsg } from '@/lib/utils';
import { AgentFace, colorOf, CORES, faceOf, humorOf, HUMORES, ROSTO_NOME, ROSTOS } from './ui/face';
import { Field, Input, Textarea } from './ui/input';
import { Group, Row, Section, Switch } from './ui/settings';
import { ModelPicker } from './Pickers';
import { FormShell } from './FormShell';
import { FolderSelect } from './FolderSelect';
import { defaultFolder, displayPath, samePath, useFolders } from '@/lib/folders';

export function AgentForm({ agent, config, pastaInicial, onSaved, onDeleted, onBack }: {
  agent?: Agent;
  config: Config | null;
  /** Pasta sugerida para um agente novo (a do grupo onde clicou em +). */
  pastaInicial?: string;
  onSaved: (arquivo: string, nome: string, pasta: string) => void | Promise<void>;
  onDeleted: () => void;
  onBack?: () => void;
}) {
  const { folders, projects } = useFolders();
  const [pasta, setPasta] = useState(() => agent?.origem ?? defaultFolder(folders, projects, pastaInicial));
  const [nome, setNome] = useState(agent?.nome ?? '');
  const [titulo, setTitulo] = useState(agent?.titulo ?? '');
  const [motor, setMotor] = useState<EngineName>(agent?.motor ?? 'claude');
  const [modelo, setModelo] = useState<string | undefined>(agent?.modelo);
  const [esforco, setEsforco] = useState<string | undefined>(agent?.esforco);
  const [rosto, setRosto] = useState<string | undefined>(agent?.rosto);
  const [cor, setCor] = useState<string | undefined>(agent?.cor);
  const [humor, setHumor] = useState<string | undefined>(agent?.humor);
  const [skills, setSkills] = useState<string[]>(agent?.skills ?? []);
  const [instrucoes, setInstrucoes] = useState(agent?.instrucoes ?? '');
  const [navegador, setNavegador] = useState<AgentBrowser | undefined>(agent?.navegador);
  const [casos, setCasos] = useState<boolean>(!!agent?.casos);
  const [chrome, setChrome] = useState<boolean>(!!agent?.chrome);
  const [limite, setLimite] = useState<AgentLimit | undefined>(agent?.limite);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const dirty = !agent || nome !== agent.nome || titulo !== (agent.titulo ?? '') || motor !== agent.motor || (modelo ?? '') !== (agent.modelo ?? '') ||
    (esforco ?? '') !== (agent.esforco ?? '') || (rosto ?? '') !== (agent.rosto ?? '') || (cor ?? '') !== (agent.cor ?? '') || (humor ?? '') !== (agent.humor ?? '') ||
    JSON.stringify(skills) !== JSON.stringify(agent.skills) || instrucoes !== agent.instrucoes
    || JSON.stringify(navegador ?? null) !== JSON.stringify(agent.navegador ?? null)
    || casos !== !!agent.casos || chrome !== !!agent.chrome || (limite?.acoes ?? 0) !== (agent.limite?.acoes ?? 0);
  const usedBy = config?.workflows.filter((w) => samePath(w.origem, agent?.origem) && w.passos.some((p) => p.agente === agent?.nome)).map((w) => w.nome) ?? [];
  const available = config?.skills ?? [];
  const unknown = skills.filter((s) => !available.some((k) => k.nome === s));

  const save = async () => {
    if (!pasta) return setError('Escolha a pasta onde o agente vai ficar.');
    setSaving(true);
    setError(undefined);
    try {
      const arquivo = await window.cardume.saveAgent(pasta, {
        nome: nome.trim(), titulo: titulo.trim() || undefined, motor, modelo: modelo?.trim() || undefined, esforco, rosto, cor, humor, skills, navegador,
        ...(casos ? { casos: true } : {}), ...(chrome ? { chrome: true } : {}), ...(limite?.acoes ? { limite } : {}), instrucoes,
      }, agent?.arquivo);
      setSaved(true);
      setTimeout(() => setSaved(false), 1600);
      await onSaved(arquivo, nome.trim(), pasta);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!agent) return;
    const aviso = usedBy.length ? `\n\nOs workflows ${usedBy.join(', ')} usam este agente.` : '';
    if (!confirm(`Apagar o agente "${agent.titulo ?? agent.nome}" (${agent.local ?? agent.arquivo})?${aviso}`)) return;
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
      sub={displayPath(folders, projects, pasta, agent?.local ?? `agents/${nome.trim() || '<nome>'}.md`)}
      error={error}
      dirty={dirty}
      saving={saving}
      saved={saved}
      canSave={!!nome.trim() && !!pasta}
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
      {!agent && !instrucoes.trim() && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-text-muted">Começar de um modelo:</span>
          {MODELOS.map((m) => (
            <button key={m.nome} onClick={() => { setNome(m.nome); setTitulo(m.titulo); setInstrucoes(m.instrucoes); setNavegador(m.navegador); setChrome(false); setCasos(!!m.casos); setLimite(m.limite); setRosto(m.rosto); setCor(m.cor); setHumor(m.humor); }}
              className="flex items-center gap-1.5 rounded-full border border-border-strong px-2.5 py-1 text-xs text-text-muted hover:bg-surface-hover hover:text-text [&_svg]:size-3.5">
              {m.icon}{m.titulo}
            </button>
          ))}
        </div>
      )}

      <FacePicker nome={nome || 'novo'} rosto={rosto} cor={cor} humor={humor}
        onChange={(v) => { setRosto(v.rosto); setCor(v.cor); setHumor(v.humor); }} />

      <FolderSelect what="o agente" value={pasta} onChange={setPasta} fixed={!!agent} onError={setError} />

      <Field label="Nome" hint="Minúsculas, números e hífen. Vira o nome do arquivo.">
        <Input value={nome} autoFocus={!agent} placeholder="backend" onChange={(e) => setNome(e.target.value.toLowerCase().replace(/\s+/g, '-'))} />
      </Field>

      <Field label="Nome de exibição" hint="Opcional. É o que aparece na lista e no chat; os workflows continuam usando o nome.">
        <Input value={titulo} placeholder="Time · Back-end" onChange={(e) => setTitulo(e.target.value)} />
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

      <BrowserMission value={navegador} onChange={setNavegador} chrome={chrome} onChrome={setChrome} motor={motor} />

      <CasesAndLimit casos={casos} onCasos={setCasos} limite={limite} onLimite={setLimite} />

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
            <Row icon={<FileText />} label="Arquivo" value={<span className="font-mono text-xs" title={agent.arquivo}>{displayPath(folders, projects, agent.origem, agent.local ?? agent.arquivo)}</span>} chevron={false} />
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

// ---------- navegador embutido ----------

/** Navegador do Cardume: liga o acesso e, opcional, limita os sites. À parte, o Claude in Chrome (a extensão do Chrome da máquina). */
function BrowserMission({ value, onChange, chrome, onChrome, motor }: {
  value?: AgentBrowser; onChange: (v: AgentBrowser | undefined) => void; chrome: boolean; onChrome: (v: boolean) => void; motor: string;
}) {
  const [texto, setTexto] = useState('');
  const [aviso, setAviso] = useState<string>();
  const sites = value?.sites ?? [];
  const leitura = value?.modo === 'leitura';
  const qualquer = !!value && !value.sites;
  /** `lista` undefined: qualquer site da internet. Vazia: nenhum. */
  const montar = (lista: string[] | undefined, soLeitura: boolean): AgentBrowser => ({ ...(soLeitura ? { modo: 'leitura' as const } : {}), ...(lista ? { sites: lista } : {}) });
  const mudarSites = (lista: string[] | undefined) => onChange(montar(lista, leitura));
  const adicionar = () => {
    const novos = texto.split(/[\s,;]+/).filter(Boolean);
    if (!novos.length) return;
    const validos = novos.map(normalizeSite).filter((x): x is string => !!x);
    if (validos.length < novos.length) setAviso('Use o domínio do site, como empresa.zendesk.com. Terminações sozinhas (com, com.br, github.io) não valem.');
    else setAviso(undefined);
    if (validos.length) mudarSites([...new Set([...sites, ...validos])]);
    setTexto('');
  };
  const linha = value ? agentBrowserYaml(value) : '';
  return (
    <Section title="Navegador" action={<span className="text-xs text-text-dim">sites com login</span>}>
      <div className="grid grid-cols-2 gap-2">
        {[
          { on: false, icon: <CircleOff />, titulo: 'Sem navegador', texto: 'Trabalha só com o pedido, o código e as ferramentas do motor.' },
          { on: true, icon: <Globe />, titulo: 'Usar o navegador', texto: 'Abre e lê páginas no navegador do Cardume com os logins que você fez nele (Zendesk, Jira, painéis). Você acompanha ao lado da conversa.' },
        ].map((m) => (
          <button key={String(m.on)} type="button" onClick={() => onChange(m.on ? value ?? { sites: [] } : undefined)}
            className={cn('flex flex-col gap-1 rounded-lg border p-3 text-left transition-colors [&_svg]:size-4',
              !!value === m.on ? 'border-accent/60 bg-accent/10' : 'border-border bg-surface hover:bg-surface-hover')}>
            <span className={cn('flex items-center gap-1.5 text-sm font-medium', !!value === m.on ? 'text-text' : 'text-text-secondary')}>{m.icon}{m.titulo}</span>
            <span className="text-xs text-text-muted">{m.texto}</span>
          </button>
        ))}
      </div>
      {value && (
        <>
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface/60 px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 flex items-center gap-1.5 text-xs text-text-muted"><Globe className="size-3.5" />Sites</span>
              {!sites.length && <span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning">{qualquer ? 'Qualquer site' : 'Nenhum site'}</span>}
              {sites.map((site) => (
                <span key={site} className="flex h-6 max-w-[320px] items-center gap-1 rounded-full border border-accent/40 bg-accent/10 pl-2 pr-1 font-mono text-[11.5px] text-text">
                  <span className="truncate">{site}</span>
                  <button type="button" onClick={() => mudarSites(sites.filter((x) => x !== site))} aria-label={`Tirar ${site}`} className="rounded-full p-0.5 text-text-dim hover:bg-white/10 hover:text-text"><X className="size-3" /></button>
                </span>
              ))}
              <input value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={adicionar}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); adicionar(); } }}
                placeholder={sites.length ? 'Mais um site' : 'empresa.zendesk.com'} spellCheck={false}
                className="h-6 min-w-[160px] flex-1 rounded-full border border-border-strong bg-black/10 px-2.5 text-xs text-text outline-none placeholder:text-text-dim" />
            </div>
            {aviso && <p className="text-[11.5px] text-warning">{aviso}</p>}
            {!!value.invalidos?.length && <p className="text-[11.5px] text-warning">No arquivo há algo que não vale como site e não libera nada: {value.invalidos.join(', ')}. Salvar tira daqui.</p>}
            <p className="text-[11.5px] text-text-dim">
              {sites.length
                ? 'O agente só abre estes sites e os subdomínios deles; o resto é recusado, inclusive por redirecionamento. Anexos em outro domínio pedem esse domínio aqui (os do Zendesk ficam em zdusercontent.com).'
                : qualquer
                  ? 'O agente pode abrir qualquer endereço da internet com os seus logins. Liste os sites para ele ficar só neles.'
                  : 'Acrescente os sites que o agente vai usar. Sem nenhum, ele não abre nada.'}
            </p>
          </div>
          <Group>
            <Row icon={<Globe />} label="Liberar qualquer site" chevron={false} onClick={() => mudarSites(qualquer ? [] : undefined)}
              sub="Sem lista: qualquer endereço da internet. Endereços desta máquina e da rede interna continuam recusados.">
              <Switch checked={qualquer} onChange={(v) => mudarSites(v ? undefined : [])} label="Liberar qualquer site" />
            </Row>
            <Row icon={<Lock />} label="Só leitura neste agente" chevron={false} onClick={() => onChange(montar(value.sites, !leitura))}
              sub="Só abre e lê páginas e anexos: não clica, não digita, não faz requisições com a sua sessão e não baixa, mesmo que a permissão da máquina deixe.">
              <Switch checked={leitura} onChange={(v) => onChange(montar(value.sites, v))} label="Só leitura neste agente" />
            </Row>
          </Group>
          <p className="px-1 text-xs text-text-dim">
            Entre nos sites pela aba Navegador antes: o agente usa a sessão que está lá, e campos de senha são recusados.
            Ele trabalha nas abas que ele mesmo abre e não vê as suas. Cada clique, texto digitado ou tecla pede a sua aprovação na conversa (no nível Total, não).
            Consultas POST (Grafana, WIQL), downloads e a máscara de dados pessoais são regras desta máquina, nos ajustes do Navegador.
            No arquivo fica <code className="font-mono">{linha}</code>.
          </p>
        </>
      )}
      <Group>
        <Row icon={<AppWindow />} label="Claude in Chrome" chevron={false} onClick={() => onChrome(!chrome)}
          sub="Usa o seu Chrome pela extensão Claude in Chrome, com os logins de lá. O Chrome precisa estar aberto com a extensão conectada; no nível Só leitura o agente só abre e lê páginas.">
          <Switch checked={chrome} onChange={onChrome} label="Claude in Chrome" />
        </Row>
      </Group>
      {chrome && (
        <p className={cn('px-1 text-xs', motor === 'claude' ? 'text-text-dim' : 'text-warning')}>
          {motor === 'claude'
            ? <>No arquivo fica <code className="font-mono">chrome: sim</code>. Para rodar sozinho (agenda), prefira o navegador do Cardume: o Chrome pode estar fechado.</>
            : 'O Claude in Chrome é uma opção do Claude Code: com o motor Codex, este agente roda sem ele.'}
        </p>
      )}
    </Section>
  );
}

// ---------- base de casos e limite de ações ----------

const LIMITES = [20, 40, 80, 150];

/** Base de casos da pasta (fichas em casos/) e teto de ações do agente num turno. */
function CasesAndLimit({ casos, onCasos, limite, onLimite }: {
  casos: boolean;
  onCasos: (v: boolean) => void;
  limite?: AgentLimit;
  onLimite: (v: AgentLimit | undefined) => void;
}) {
  const acoes = limite?.acoes;
  const [texto, setTexto] = useState(acoes ? String(acoes) : '');
  useEffect(() => setTexto(acoes ? String(acoes) : ''), [acoes]);
  const aplicar = (t: string) => {
    const n = Number(t);
    onLimite(t.trim() && Number.isFinite(n) && n > 0 ? { acoes: Math.min(1000, Math.max(5, Math.round(n))) } : undefined);
  };
  return (
    <Section title="Memória e limites">
      <Group>
        <Row icon={<BookOpen />} label="Base de casos" chevron={false} onClick={() => onCasos(!casos)}
          sub="Busca casos parecidos já analisados e grava a ficha do caso em casos/ na pasta do agente. Vai para o Git junto com os agentes (Enviar).">
          <Switch checked={casos} onChange={onCasos} label="Base de casos" />
        </Row>
        <Row icon={<Timer />} label="Limite de ações por turno" chevron={false}
          sub={acoes ? `Passou de ${acoes} ações (ler, buscar, abrir...), o Cardume para o turno e guarda a sessão: "continue" segue de onde parou.` : 'Sem limite: o agente decide quando parar.'}
          value={
            <span className="flex items-center gap-1">
              {LIMITES.map((n) => (
                <button key={n} type="button" onClick={(e) => { e.stopPropagation(); onLimite(acoes === n ? undefined : { acoes: n }); }}
                  className={cn('h-6 rounded-full px-2 text-xs', acoes === n ? 'bg-accent/15 text-accent-text' : 'text-text-muted hover:bg-surface-hover hover:text-text')}>{n}</button>
              ))}
              <input type="number" min={5} max={1000} value={texto} placeholder="-" onClick={(e) => e.stopPropagation()}
                onChange={(e) => setTexto(e.target.value)} onBlur={(e) => aplicar(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') aplicar((e.target as HTMLInputElement).value); }}
                aria-label="Limite de ações" className="h-6 w-14 rounded-md border border-border-strong bg-black/10 px-1.5 text-center text-xs text-text outline-none" />
            </span>
          } />
      </Group>
      <p className="px-1 text-xs text-text-dim">
        O limite conta as ações do agente principal; subagentes que ele abrir contam como uma ação.
        {(casos || acoes) ? <> No arquivo fica <code className="font-mono">{[casos ? 'casos: sim' : '', acoes ? `limite: { acoes: ${acoes} }` : ''].filter(Boolean).join(' / ')}</code>.</> : null}
      </p>
    </Section>
  );
}

const MODELOS: { nome: string; titulo: string; icon: ReactNode; navegador?: AgentBrowser; casos?: boolean; limite?: AgentLimit; rosto: string; cor: string; humor: string; instrucoes: string }[] = [
  {
    nome: 'revisor-preventivo', titulo: 'Revisor preventivo', icon: <ShieldCheck />, rosto: 'hexagone', cor: '#efb428', humor: 'mefiant',
    instrucoes: [
      'Você procura bugs antes que o usuário os encontre.',
      '',
      '- Revise o fluxo do pedido de ponta a ponta: entrada, validação, regras, persistência e integrações. Sem fluxo no pedido, comece pelo que mudou há pouco (git log).',
      '- Achou um problema? Procure o mesmo padrão nos fluxos vizinhos.',
      '- Para cada risco: arquivo e trecho, o cenário que quebraria, a gravidade e a correção sugerida com um teste.',
      '- Não altere arquivos: entregue a lista priorizada.',
    ].join('\n'),
  },
  {
    nome: 'analista-de-chamados', titulo: 'Analista de chamados', icon: <Globe />, navegador: { sites: [] }, casos: true, limite: { acoes: 80 }, rosto: 'nuage', cor: '#8855fd', humor: 'curieux',
    instrucoes: [
      'Você analisa chamados de suporte no navegador do Cardume (por exemplo, no Zendesk) e cruza com o código deste projeto.',
      '',
      '- Antes de começar, confira se a sessão do site está aberta. Se pedir login, pare e peça para a pessoa entrar pela aba Navegador.',
      '- No Zendesk, prefira a API do próprio site (requisicao em /api/v2/tickets/<id>.json e /api/v2/tickets/<id>/comments.json) a ler a tela.',
      '- Para cada chamado: o que o cliente relata, desde quando, ambiente e versão, passos para reproduzir e o que já foi respondido.',
      '- Agrupe os chamados parecidos, aponte a causa provável no código e diga se é bug, dúvida de uso ou configuração.',
      '- Não responda, não feche e não altere chamados sem a pessoa pedir.',
      '- Termine com uma tabela: chamado, resumo, classificação, causa provável e próximo passo.',
    ].join('\n'),
  },
];
