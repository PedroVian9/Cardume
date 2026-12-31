import { useState, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { DEFAULT_SETTINGS, HOLIDAYS, PET_LABEL, type Occasion, type OfficeSettings, type PetKind } from '../../../../shared/office';
import { useOffice } from '@/lib/office';
import { cn } from '@/lib/utils';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Group, Row, Section, Switch } from '../ui/settings';
import { Faixa } from './AgentCard';
import { Page, Pick, PickAgent, Segment, Who } from './bits';
import { PetSprite } from './Bot';

const DIAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const DIAS_NOME = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export function OfficeSettingsPage() {
  const { st, todos } = useOffice();
  if (!st) return null;
  const s = st.ajustes;
  const muda = (p: Partial<OfficeSettings>) => void window.cardume.officeSaveSettings(p);
  const liga = (k: keyof OfficeSettings, label: string, sub?: string) => <Row label={label} sub={sub}><Switch label={label} checked={s[k] as boolean} onChange={(v) => muda({ [k]: v })} /></Row>;
  const som = (p: Partial<OfficeSettings['som']>) => muda({ som: { ...s.som, ...p } });
  const escondidos = todos.filter((a) => a.look.oculto);
  return (
    <Page title="Ajustes do escritório" text="Tudo fica guardado neste computador." actions={<Button onClick={() => { if (confirm('Voltar todos os ajustes do escritório para o padrão? A planta, as equipes e o quadro ficam como estão.')) muda(DEFAULT_SETTINGS); }}>Voltar ao padrão</Button>}>
      <Section title="Vida no escritório"><Group>
        {liga('vida', 'Escritório vivo', 'Agentes andam, descansam e se reúnem')}
        {liga('calmo', 'Modo calmo', 'Todos nas mesas, só com placas e ícones; sem confete nem torneio')}
        {liga('placas', 'Placas de quem espera por você', 'Quem precisa de aprovação ou resposta vai para a frente')}
        {liga('humores', 'Humores', 'Focado, travado, aliviado e cochilando')}
        {liga('comemoracoes', 'Comemorações', 'Movimento próprio e confete quando terminam')}
        {liga('entregas', 'Entregas entre mesas', 'Uma pasta voa quando um agente passa trabalho a outro')}
        {liga('linhas', 'Linhas entre quem conversa')}
        {liga('trilhos', 'Trilho dos workflows', 'O caminho entre as mesas dos passos, com um carrinho que leva o trabalho')}
        {liga('reacoes', 'Reações', 'XP, corações e alertas em cima de cada um')}
        {liga('despertador', 'Despertador da agenda', 'Toca quando um agendamento acorda o agente')}
        {liga('ajudantes', 'Mostrar ajudantes', 'Os subagentes aparecem ao lado de quem os chamou')}
        {liga('visitantes', 'Visitantes', 'Conversas diretas com o Claude Code e o Codex sentam na recepção')}
        {liga('nomes', 'Nomes')}
        <Row label="Balão de quem trabalha"><Segment className="w-[260px]" value={s.baloes} onChange={(baloes) => muda({ baloes })} options={[{ id: 'nenhum', nome: 'Nada' }, { id: 'atividade', nome: 'Atividade' }, { id: 'texto', nome: 'Resposta', title: 'O fim da resposta em andamento' }]} /></Row>
        <Row label="Cochila depois de"><Num v={s.cochilo} min={5} max={240} sufixo="min" onChange={(cochilo) => muda({ cochilo })} /></Row>
      </Group></Section>

      <Section title="Rotina"><Group>
        <Row label="Daily" sub="Cada um diz o que fez, montado do diário, sem gastar turno"><Hora v={s.daily.hora} onChange={(hora) => muda({ daily: { ...s.daily, hora } })} /><Switch label="Daily" checked={s.daily.ativo} onChange={(ativo) => muda({ daily: { ...s.daily, ativo } })} /></Row>
        {s.daily.ativo && <Row label="Dias da daily"><span className="flex gap-1">{DIAS.map((d, i) => { const on = s.daily.dias.includes(i); return <button key={i} aria-label={DIAS_NOME[i]} title={DIAS_NOME[i]} aria-pressed={on} onClick={() => muda({ daily: { ...s.daily, dias: on ? s.daily.dias.filter((x) => x !== i) : [...s.daily.dias, i] } })} className={cn('size-7 rounded-full text-xs font-semibold', on ? 'bg-accent text-white' : 'bg-surface-hover text-text-muted')}>{d}</button>; })}</span></Row>}
        <Row label="Jornal do dia"><Hora v={s.jornal.hora} onChange={(hora) => muda({ jornal: { ...s.jornal, hora } })} /><Switch label="Jornal" checked={s.jornal.ativo} onChange={(ativo) => muda({ jornal: { ...s.jornal, ativo } })} /></Row>
        <Row label="Torneios por dia" sub="Pingue-pongue ou dardos, com quem está livre"><Segment className="w-[150px]" value={s.torneios} onChange={(torneios) => muda({ torneios })} options={[{ id: 0, nome: '0' }, { id: 1, nome: '1' }, { id: 2, nome: '2' }]} /></Row>
        <Row label="Diário guardado"><Num v={s.guardarDias} min={1} max={60} sufixo="dias" onChange={(guardarDias) => muda({ guardarDias })} /></Row>
      </Group></Section>

      <Section title="Trabalho do quadro e das conversas"><Group>
        {liga('pausado', 'Pausar trabalho novo', 'O que já está rodando termina')}
        {liga('umPorProjeto', 'Uma tarefa por vez em cada projeto', 'Duas tarefas na mesma pasta podem sobrescrever uma à outra. Projetos diferentes andam juntos')}
        {liga('umPorAgente', 'Um trabalho por vez para cada agente', 'Quem precisa de um agente ocupado espera na mesa dele')}
        <Row label="Tarefas ao mesmo tempo"><Num v={s.simultaneas} min={1} max={8} onChange={(simultaneas) => muda({ simultaneas })} /></Row>
        <Row label="Turnos por hora" sub={`${st.turnosUltimaHora} na última hora`}><Num v={s.turnosHora} min={1} max={200} onChange={(turnosHora) => muda({ turnosHora })} /></Row>
      </Group></Section>

      <Section title="Ambiente"><Group>
        <Row label="Luz"><Segment className="w-[260px]" value={s.luz} onChange={(luz) => muda({ luz })} options={[{ id: 'auto', nome: 'Pela hora' }, { id: 'dia', nome: 'Dia' }, { id: 'noite', nome: 'Noite' }]} /></Row>
        <Row label="Tempo lá fora"><Segment className="w-[320px]" value={s.tempo} onChange={(tempo) => muda({ tempo })} options={[{ id: 'limpo', nome: 'Limpo' }, { id: 'nublado', nome: 'Nublado' }, { id: 'chuva', nome: 'Chuva' }, { id: 'neve', nome: 'Neve' }]} /></Row>
        {liga('estacoes', 'Enfeites da estação')}
        {s.estacoes && <Row label="Hemisfério"><Segment className="w-[180px]" value={s.hemisferio} onChange={(hemisferio) => muda({ hemisferio })} options={[{ id: 'sul', nome: 'Sul' }, { id: 'norte', nome: 'Norte' }]} /></Row>}
        {liga('sexta', 'Rosquinhas na sexta')}
        {HOLIDAYS.map((h) => <Row key={h.id} label={h.nome} sub={`${br(h.de)}${h.de === h.ate ? '' : ` a ${br(h.ate)}`}`}><Switch label={h.nome} checked={s.feriados[h.id]} onChange={(v) => muda({ feriados: { ...s.feriados, [h.id]: v } })} /></Row>)}
      </Group></Section>
      <Dates datas={s.datas} onChange={(datas) => muda({ datas })} />

      <Section title="Bicho">
        <div className="grid grid-cols-9 gap-1.5 max-[1000px]:grid-cols-5">{(Object.keys(PET_LABEL) as PetKind[]).map((k) => <button key={k} aria-pressed={s.pet.tipo === k} onClick={() => muda({ pet: { ...s.pet, tipo: k } })} className={cn('flex h-[78px] flex-col items-center justify-end gap-1 rounded-lg border pb-2 text-xs', s.pet.tipo === k ? 'border-accent-text bg-accent/15' : 'border-transparent bg-surface hover:bg-surface-hover')}>{k !== 'nenhum' && <PetSprite tipo={k} size={40} />}<span className="text-text-secondary">{PET_LABEL[k]}</span></button>)}</div>
        {s.pet.tipo !== 'nenhum' && <Group><Row label="Nome"><Texto v={s.pet.nome} onChange={(nome) => muda({ pet: { ...s.pet, nome } })} /></Row><Row label="Pessoa favorita"><span className="w-[220px]"><PickAgent value={s.pet.favorito} vazio="Nenhuma" onChange={(favorito) => muda({ pet: { tipo: s.pet.tipo, nome: s.pet.nome, favorito } })} /></span></Row></Group>}
      </Section>

      <Section title="Som"><Group>
        <Row label="Som do escritório" sub="Só toca com esta aba aberta"><Switch label="Som" checked={s.som.ligado} onChange={(ligado) => som({ ligado })} /></Row>
        {s.som.ligado && <div className="flex flex-col gap-3 border-b border-border px-3 py-3">{([['geral', 'Geral'], ['efeitos', 'Efeitos'], ['ambiente', 'Ambiente'], ['musica', 'Música'], ['voz', 'Voz']] as const).map(([k, n]) => <Faixa key={k} nome={n} valor={s.som[k]} min={0} max={100} passo={5} fmt={String} onChange={(v) => som({ [k]: v })} />)}</div>}
        <Row label="Ler respostas em voz alta" sub="Com as vozes do sistema; a de cada agente fica na ficha dele"><Switch label="Ler respostas" checked={s.som.lerRespostas} onChange={(lerRespostas) => som({ lerRespostas })} /></Row>
      </Group></Section>

      {escondidos.length > 0 && <Section title="Fora da planta"><Group>{escondidos.map((a) => <Row key={a.chave} label={<span className="flex items-center gap-2"><Who a={a} size={24} />{a.titulo}</span>}><Button size="sm" onClick={() => void window.cardume.officeSaveLook(a.chave, { ...a.look, oculto: false })}>Trazer de volta</Button></Row>)}</Group></Section>}
    </Page>
  );
}

const br = (md: string) => `${md.slice(3)}/${md.slice(0, 2)}`;
function Num({ v, min, max, sufixo, onChange }: { v: number; min: number; max: number; sufixo?: string; onChange: (n: number) => void }) {
  const [t, setT] = useState(String(v));
  const [antes, setAntes] = useState(v);
  if (antes !== v) { setAntes(v); setT(String(v)); }
  const salva = () => { const n = Math.round(Number(t)); if (!t.trim() || !Number.isFinite(n)) setT(String(v)); else { const c = Math.min(max, Math.max(min, n)); setT(String(c)); if (c !== v) onChange(c); } };
  return <span className="flex items-center gap-1.5 text-sm text-text-muted"><Input inputMode="numeric" value={t} onChange={(e) => setT(e.target.value)} onBlur={salva} onKeyDown={(e) => { if (e.key === 'Enter') salva(); }} className="h-8 w-16 text-center" />{sufixo}</span>;
}
function Texto({ v, onChange }: { v: string; onChange: (t: string) => void }) { const [t, setT] = useState(v); return <Input value={t} maxLength={20} onChange={(e) => setT(e.target.value)} onBlur={() => { if (t.trim() !== v) onChange(t.trim()); }} className="h-8 w-[220px]" />; }
function Hora({ v, onChange }: { v: string; onChange: (h: string) => void }) { const [t, setT] = useState(v); return <Input type="time" value={t} onChange={(e) => setT(e.target.value)} onBlur={() => { if (t && t !== v) onChange(t); }} className="h-8 w-[100px] [color-scheme:dark]" />; }

const ICONES: { id: Occasion['icone']; nome: string }[] = [{ id: 'bolo', nome: 'Bolo' }, { id: 'estrela', nome: 'Estrela' }, { id: 'coracao', nome: 'Coração' }, { id: 'balao', nome: 'Balão' }, { id: 'bandeira', nome: 'Bandeira' }];
function Dates({ datas, onChange }: { datas: Occasion[]; onChange: (d: Occasion[]) => void }): ReactNode {
  const [nome, setNome] = useState('');
  const [dia, setDia] = useState('');
  const [icone, setIcone] = useState<Occasion['icone']>('bolo');
  const m = /^(\d{1,2})\/(\d{1,2})$/.exec(dia.trim());
  const valido = !!nome.trim() && !!m && Number(m[1]) >= 1 && Number(m[1]) <= 31 && Number(m[2]) >= 1 && Number(m[2]) <= 12;
  return (
    <Section title="Suas datas"><Group>
      {datas.map((d, i) => <Row key={i} label={d.nome} sub={ICONES.find((x) => x.id === d.icone)?.nome} value={br(d.dia)}><Button size="icon-sm" variant="ghost" title="Tirar" onClick={() => onChange(datas.filter((_, k) => k !== i))}><Trash2 /></Button></Row>)}
      {datas.length < 12 && <form className="flex items-center gap-2 p-2" onSubmit={(e) => { e.preventDefault(); if (!valido || !m) return; onChange([...datas, { nome: nome.trim(), dia: `${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`, icone }]); setNome(''); setDia(''); }}><Input className="h-8 flex-1" aria-label="Nome da data" value={nome} maxLength={24} onChange={(e) => setNome(e.target.value)} placeholder="Aniversário da equipe" /><Input className="h-8 w-[80px]" aria-label="Dia e mês" value={dia} onChange={(e) => setDia(e.target.value)} placeholder="dd/mm" /><Pick className="h-8 w-[120px]" value={icone} options={ICONES} onChange={setIcone} /><Button type="submit" disabled={!valido}><Plus />Pôr</Button></form>}
    </Group></Section>
  );
}
