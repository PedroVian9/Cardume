import { useState } from 'react';
import { Crown, Pencil, Plus, Trash2, Trophy, Users } from 'lucide-react';
import { levelOf, TEAM_COLORS, type OfficeTeam, type OfficeTeamInput } from '../../../../shared/office';
import type { RoomScope } from '../../../../shared/office-scope';
import { useOffice } from '@/lib/office';
import { errMsg } from '@/lib/utils';
import { Button } from '../ui/button';
import { Field, Input, Textarea } from '../ui/input';
import { Cores, Faixa } from './AgentCard';
import { Chip, Janela, Page, Pick, PickAgent, PickAgents, PickSala, useOfficeNav, useScope, Who } from './bits';

const NOVA: OfficeTeamInput = { nome: '', cor: TEAM_COLORS[0]!, membros: [], aceita: 'todos', autonomia: 'perguntar', revisao: 'colega', turnosHora: 12 };
const REVISAO = { ninguem: 'Sem revisão', colega: 'Um colega revisa', voce: 'Você revisa' } as const;

export function Teams({ espaco }: { espaco?: string }) {
  const { st, porChave, nome } = useOffice();
  const nav = useOfficeNav();
  const escopo = useScope(espaco);
  const [form, setForm] = useState<OfficeTeamInput | null>(null);
  if (!st) return null;
  return (
    <Page title="Equipes" text="Quem trabalha junto, quem revisa e até onde os agentes podem pedir ajuda sozinhos." actions={<div className="flex gap-2"><PickSala espaco={espaco} onChange={(id) => nav.go('equipes', { espaco: id })} /><Button variant="primary" onClick={() => setForm({ ...NOVA, cor: TEAM_COLORS[st.equipes.length % TEAM_COLORS.length]! })}><Plus />Nova equipe</Button></div>}>
      {!st.equipes.length && <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-border-strong py-12 text-center"><Users className="size-7 text-text-muted" /><p className="max-w-[360px] text-sm text-text-muted">Uma equipe dá cor às mesas na planta e regras para o quadro: quem revisa e quantos turnos ela pode abrir por hora.</p></div>}
      <TeamCards escopo={escopo} onQuadro={() => nav.go('quadro', { espaco })} />
      {st.placar.length > 0 && (
        <section><h2 className="mb-2 flex items-center gap-2 text-md font-semibold"><Trophy className="size-4 text-[#ffd23f]" />Ranking</h2>
          <ol className="overflow-hidden rounded-card border border-border bg-surface">{[...st.placar].sort((a, b) => b.xp - a.xp).map((p, i) => { const n = levelOf(p.xp); return (
            <li key={p.agente} className="flex h-12 items-center gap-3 border-b border-border px-4 last:border-0"><span className="w-5 text-center text-sm font-semibold tabular-nums" style={{ color: ['#ffd23f', '#c9ced8', '#d99a5b'][i] ?? '#6a6a6a' }}>{i + 1}</span><Who a={porChave.get(p.agente)} size={30} /><span className="min-w-0 flex-1 truncate text-sm font-medium">{nome(p.agente)}</span>
              <span className="text-xs text-text-muted">nível {n.nivel}</span><span className="h-1.5 w-24 overflow-hidden rounded-full bg-white/[0.07]"><span className="block h-full rounded-full bg-accent-text" style={{ width: `${(n.atual / n.meta) * 100}%` }} /></span><span className="w-16 text-right text-sm font-semibold tabular-nums">{p.xp} XP</span></li>
          ); })}</ol></section>
      )}
      {form && <TeamDialog inicial={form} onClose={() => setForm(null)} />}
    </Page>
  );
}

/** As equipes em cartões: na tela cheia e no popup do painel da sala. */
export function TeamCards({ escopo, onQuadro }: { escopo?: RoomScope; onQuadro: () => void }) {
  const { st, porChave, nome } = useOffice();
  const nav = useOfficeNav();
  const [form, setForm] = useState<OfficeTeamInput & { id?: string } | null>(null);
  if (!st) return null;
  const equipes = escopo?.equipes ?? st.equipes;
  return (
    <div className="@container">
      {!equipes.length && !!escopo && <p className="py-10 text-center text-sm text-text-muted">Nenhuma equipe em {escopo.sala.nome} ainda. Quem senta aqui não está em nenhuma.</p>}
      <div className="grid grid-cols-2 gap-3 @max-[620px]:grid-cols-1">
        {equipes.map((e) => {
          const abertas = st.tarefas.filter((t) => t.equipe === e.id && !t.etapa && t.coluna !== 'feito').length;
          return (
            <article key={e.id} className="overflow-hidden rounded-card border border-border bg-surface">
              <header className="flex items-start gap-2 px-4 pb-2 pt-4" style={{ background: `linear-gradient(120deg, ${e.cor}30, transparent 65%)` }}>
                <div className="min-w-0 flex-1"><h2 className="flex items-center gap-2 text-lg font-semibold"><span className="size-3 rounded-full" style={{ background: e.cor }} /><span className="truncate">{e.nome}</span></h2>{e.proposito && <p className="mt-0.5 line-clamp-2 text-sm text-text-muted">{e.proposito}</p>}</div>
                <Button size="icon-sm" variant="ghost" title="Editar" onClick={() => setForm(e)}><Pencil /></Button>
                <Button size="icon-sm" variant="ghost" title="Apagar" onClick={() => { if (confirm(`Apagar a equipe "${e.nome}"? Os agentes e as tarefas continuam.`)) void window.cardume.officeDeleteTeam(e.id); }}><Trash2 /></Button>
              </header>
              <div className="flex flex-wrap gap-x-1 gap-y-2 px-3 py-3">
                {e.membros.map((k) => { const a = porChave.get(k); return (
                  <button key={k} title={a ? undefined : 'Este agente não está mais nas pastas'} onClick={() => nav.go('planta', { agente: k })} className="flex w-[76px] flex-col items-center gap-1 rounded-md py-1 hover:bg-surface-hover">
                    <span className="relative flex"><Who a={a} size={44} vivo />{e.lider === k && <Crown className="absolute -right-1 -top-1 size-4 text-[#ffd23f]" fill="currentColor" />}</span><span className="w-full truncate text-center text-xs text-text-secondary">{nome(k)}</span>
                  </button>
                ); })}
              </div>
              <footer className="flex flex-wrap gap-1.5 border-t border-border px-4 py-3">
                <Chip>{REVISAO[e.revisao]}</Chip><Chip>{e.autonomia === 'auto' ? 'Pedidos saem sozinhos' : 'Pedidos esperam seu OK'}</Chip><Chip>até {e.turnosHora} turnos/h</Chip>{abertas > 0 && <button title="Ver no quadro" onClick={onQuadro} className="rounded-full hover:brightness-125"><Chip cor={e.cor}>{abertas} no quadro</Chip></button>}
              </footer>
            </article>
          );
        })}
      </div>
      {form && <TeamDialog inicial={form} onClose={() => setForm(null)} />}
    </div>
  );
}

function TeamDialog({ inicial, onClose }: { inicial: OfficeTeamInput & { id?: string; criadoEm?: number }; onClose: () => void }) {
  const [t, setT] = useState(inicial);
  const [erro, setErro] = useState<string>();
  const muda = (p: Partial<OfficeTeam>) => setT((x) => ({ ...x, ...p }));
  const salva = async () => {
    const { id, criadoEm: _c, ...e } = t;
    try { await window.cardume.officeSaveTeam({ ...e, nome: e.nome.trim(), lider: e.lider && e.membros.includes(e.lider) ? e.lider : undefined }, id); onClose(); } catch (x) { setErro(errMsg(x)); }
  };
  return (
    <Janela onClose={onClose} title={t.id ? 'Editar equipe' : 'Nova equipe'} className="w-[min(600px,calc(100vw-32px))]">
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void salva(); }}>
        <Field label="Nome"><Input autoFocus value={t.nome} maxLength={40} onChange={(e) => muda({ nome: e.target.value })} placeholder="Plataforma" /></Field>
        <Field label="Para que serve"><Textarea rows={2} value={t.proposito ?? ''} maxLength={300} onChange={(e) => muda({ proposito: e.target.value })} placeholder="Vai nas instruções das tarefas desta equipe" /></Field>
        <div className="flex flex-col gap-1.5"><span className="px-0.5 text-sm text-text-secondary">Cor</span><Cores valor={t.cor} cores={TEAM_COLORS} onChange={(cor) => muda({ cor })} /></div>
        <div className="flex flex-col gap-1.5"><span className="px-0.5 text-sm text-text-secondary">Membros</span><PickAgents value={t.membros} onChange={(membros) => muda({ membros })} /></div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Líder"><PickAgent value={t.lider} so={t.membros} onChange={(lider) => muda({ lider })} /></Field>
          <Field label="Revisão"><Pick value={t.revisao} options={(['ninguem', 'colega', 'voce'] as const).map((id) => ({ id, nome: REVISAO[id] }))} onChange={(revisao) => muda({ revisao })} /></Field>
          <Field label="Pedidos entre agentes"><Pick value={t.autonomia} options={[{ id: 'perguntar', nome: 'Esperam seu OK' }, { id: 'auto', nome: 'Saem sozinhos' }]} onChange={(autonomia) => muda({ autonomia })} /></Field>
          <Field label="Quem pode pedir"><Pick value={t.aceita} options={[{ id: 'todos', nome: 'Qualquer agente' }, { id: 'equipe', nome: 'Só a própria equipe' }]} onChange={(aceita) => muda({ aceita })} /></Field>
        </div>
        <Faixa nome="Turnos/hora" valor={t.turnosHora} min={1} max={60} passo={1} fmt={String} onChange={(turnosHora) => muda({ turnosHora })} />
        {erro && <p role="alert" className="text-sm text-danger-text">{erro}</p>}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" disabled={!t.nome.trim() || !t.membros.length}>Salvar</Button></div>
      </form>
    </Janela>
  );
}
