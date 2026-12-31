import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Building2, Check, Copy, CopyPlus, DoorOpen, Download, FolderKanban, Milestone, Eraser, LayoutTemplate, Minus, Plus, Redo2, RotateCw, Save, Trash2, Undo2, Upload, X } from 'lucide-react';
import { CATEGORIES, buildLayout, FLOORS, FURNITURE, FURNITURE_IDS, isDesk, isTable, LAYOUT_STYLES, MAX_SIZE, minSide, ROOM_TEMPLATES, roomsOf, spacesOf, WALLS, type OfficeLayout, type Space, type FurnitureCategory, type FurnitureId } from '../../../../shared/office-layout';
import { linked, passages } from '../../../../shared/office-spaces';
import { buildProjects, MAX_PLAN_ROOMS, PLAN_STYLES, projectRooms, seatedIn, type PlanStyle, type ProjectRoom } from '../../../../shared/office-plans';
import type { SavedLayout } from '../../../../shared/office';
import { useOffice } from '@/lib/office';
import { cn, errMsg } from '@/lib/utils';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Section, Switch } from '../ui/settings';
import { Cores } from './AgentCard';
import { PickAgent, Pick, Segment, Who } from './bits';
import type { Editor, EditorTab } from './editor';
import { FurniturePreview } from './Scene';
import { NEW_SPACES, NewIcon } from './Stage';

const PISO_COR: Record<string, string> = { concreto: '#2c2d39', madeira: '#6a503c', carpete: '#3a3557', azulejo: '#465061', xadrez: 'repeating-conic-gradient(#565a6a 0 25%, #31343f 0 50%) 0 0/12px 12px', grama: '#33684a' };
const ABAS: { id: EditorTab; nome: string; title: string }[] = [
  { id: 'espaco', nome: 'Salas', title: 'Salas, corredores e tamanho' }, { id: 'moveis', nome: 'Móveis', title: 'Catálogo de móveis' }, { id: 'conjuntos', nome: 'Conjuntos', title: 'Grupos de móveis prontos' }, { id: 'piso', nome: 'Piso', title: 'Piso e paredes' }, { id: 'plantas', nome: 'Plantas', title: 'Plantas prontas e guardadas' },
];

/** Painel de edição da planta, no lugar da ficha do agente. */
export function EditorPanel({ ed, onDone, onCancel }: { ed: Editor; onDone: () => void; onCancel: () => void }) {
  const { aba } = ed;
  const [cat, setCat] = useState<FurnitureCategory>('mesas');
  const l = ed.draft!;
  const um = ed.escolhidos.length === 1 ? ed.escolhidos[0] : undefined;
  return (
    <aside data-ui className="of-vidro fade-up absolute bottom-3 right-3 top-3 z-20 flex w-[348px] flex-col overflow-hidden rounded-xl">
      <header className="flex items-center gap-1 px-4 pb-3 pt-3.5">
        <h2 className="flex-1 text-lg font-semibold">Editar o escritório</h2>
        <Button size="icon-sm" variant="ghost" title="Desfazer (Ctrl+Z)" disabled={!ed.podeDesfazer} onClick={ed.undo}><Undo2 /></Button>
        <Button size="icon-sm" variant="ghost" title="Refazer (Ctrl+Y)" disabled={!ed.podeRefazer} onClick={ed.redo}><Redo2 /></Button>
      </header>
      {ed.escolhidos.length > 0 ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          <div className="flex items-center gap-2">
            <button onClick={() => ed.setSel(new Set())} title="Voltar ao catálogo" className="flex size-7 items-center justify-center rounded-full text-text-muted hover:bg-white/10 hover:text-text"><ArrowLeft className="size-4" /></button>
            <h3 className="text-md font-semibold">{um ? FURNITURE[um.tipo].nome : `${ed.escolhidos.length} móveis`}</h3>
          </div>
          {um && <div className="my-3 flex justify-center rounded-lg bg-black/20 py-2"><FurniturePreview item={um} size={130} /></div>}
          <div className="my-3 grid grid-cols-4 gap-1.5">
            <Acao icone={<RotateCw />} nome="Girar" tecla="R" onClick={ed.rotate} />
            <Acao icone={<CopyPlus />} nome="Duplicar" tecla="Ctrl+D" onClick={ed.duplicate} />
            <Acao icone={<Copy />} nome="Copiar" tecla="Ctrl+C" onClick={ed.copy} />
            <Acao icone={<Trash2 />} nome="Tirar" tecla="Del" perigo onClick={ed.remove} />
          </div>
          <div className="flex flex-col gap-5">
            {um && <Section title="Cor"><Cores valor={um.cor ?? FURNITURE[um.tipo].cores[0]} cores={FURNITURE[um.tipo].cores} onChange={(cor) => ed.patch({ cor })} /></Section>}
            {um && FURNITURE[um.tipo].modelos && (
              <Section title="Modelo">
                <div className="grid grid-cols-3 gap-1.5">
                  {FURNITURE[um.tipo].modelos!.map((m) => (
                    <Cartao key={m.id} nome={m.nome} on={(um.modelo ?? FURNITURE[um.tipo].modelos![0]!.id) === m.id} onClick={() => ed.patch({ modelo: m.id })}><FurniturePreview item={{ ...um, modelo: m.id }} size={62} /></Cartao>
                  ))}
                </div>
              </Section>
            )}
            {um && isDesk(um.tipo) && <Section title="Dono da mesa"><PickAgent value={um.agente} vazio="Mesa livre" onChange={(agente) => ed.patch({ agente })} /></Section>}
            {um?.tipo === 'painel-equipe' && <Section title="Equipe"><Equipe value={um.equipe} onChange={(equipe) => ed.patch({ equipe })} /></Section>}
            {um && isTable(um.tipo) && (
              <Section title="Daily">
                <label className="flex items-center gap-3 rounded-lg bg-black/20 px-3 py-2.5"><span className="min-w-0 flex-1"><span className="block text-sm font-medium">Mesa central</span><span className="block text-xs text-text-muted">{um.central ? 'A daily de todas as equipes acontece aqui' : 'Hoje a daily desta mesa é só da sala'}</span></span>
                  <Switch label="Mesa central" checked={!!um.central} onChange={(v) => ed.patch({ central: v || undefined })} /></label>
              </Section>
            )}
          </div>
        </div>
      ) : (
        <>
          <Segment className="mx-4 shrink-0 [&_button]:px-1" value={aba} onChange={ed.setAba} options={ABAS} />
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            {aba === 'espaco' && <Spaces ed={ed} />}
            {aba === 'moveis' && (
              <>
                <div className="mb-3 flex flex-wrap gap-1">{CATEGORIES.map((c) => <button key={c.id} onClick={() => setCat(c.id)} className={cn('h-7 rounded-full px-2.5 text-xs font-medium', cat === c.id ? 'bg-light text-light-fg' : 'bg-white/[0.06] text-text-muted hover:text-text')}>{c.nome}</button>)}</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {FURNITURE_IDS.filter((f) => FURNITURE[f].categoria === cat).map((f: FurnitureId) => (
                    <Cartao key={f} nome={FURNITURE[f].nome} on={ed.tool.tipo === 'novo' && ed.tool.item.tipo === f} onClick={() => ed.setTool(ed.tool.tipo === 'novo' && ed.tool.item.tipo === f ? { tipo: 'mover' } : { tipo: 'novo', item: { tipo: f, rot: 0, cor: FURNITURE[f].cores[0] } })}><FurniturePreview item={{ tipo: f }} size={72} /></Cartao>
                  ))}
                </div>
              </>
            )}
            {aba === 'conjuntos' && <div className="flex flex-col gap-1.5">{ROOM_TEMPLATES.map((s) => {
              const on = ed.tool.tipo === 'sala' && ed.tool.sala.id === s.id;
              return <button key={s.id} aria-pressed={on} onClick={() => ed.setTool(on ? { tipo: 'mover' } : { tipo: 'sala', sala: s })} className={cn('flex h-12 items-center gap-3 rounded-lg border px-3 text-left', on ? 'border-accent-text bg-accent/20' : 'border-transparent bg-black/20 hover:bg-white/[0.06]')}><LayoutTemplate className="size-4 text-accent-text" /><span className="flex-1 text-sm font-medium">{s.nome}</span><span className="text-xs tabular-nums text-text-muted">{s.w}×{s.h}</span></button>;
            })}</div>}
            {aba === 'piso' && (
              <div className="flex flex-col gap-5">
                <Section title="Pincel">
                  <div className="grid grid-cols-4 gap-1.5">
                    {FLOORS.map((f) => <Cartao key={f.id} nome={f.nome} on={ed.tool.tipo === 'pintar' && ed.tool.piso === f.id} onClick={() => ed.setTool({ tipo: 'pintar', piso: f.id })}><span className="size-9 rounded-md" style={{ background: PISO_COR[f.id] }} /></Cartao>)}
                    <Cartao nome="Borracha" on={ed.tool.tipo === 'pintar' && ed.tool.piso === null} onClick={() => ed.setTool({ tipo: 'pintar', piso: null })}><Eraser className="size-6 text-text-muted" /></Cartao>
                  </div>
                </Section>
                {spacesOf(l).length > 1 && <Section title="Mudar em"><Pick value={ed.espaco!.id} options={spacesOf(l).map((e) => ({ id: e.id, nome: e.nome, icone: e.corredor ? <Milestone /> : <Building2 /> }))} onChange={ed.setEspaco} /></Section>}
                <Section title="Piso da sala toda"><Pick value={ed.espaco!.piso ?? l.piso} options={FLOORS} onChange={(piso) => ed.mudaEspaco({ piso })} /></Section>
                <Section title="Paredes"><Cores valor={ed.espaco!.parede ?? l.parede} cores={WALLS} onChange={(parede) => ed.mudaEspaco({ parede })} /></Section>
              </div>
            )}
            {aba === 'plantas' && <Plants ed={ed} />}
          </div>
        </>
      )}
      <p className={cn('min-h-9 border-t border-white/[0.07] px-4 py-2 text-xs', ed.aviso ? 'text-warning' : 'text-text-dim')} role="status">
        {ed.aviso ?? (ed.tool.tipo === 'novo' ? 'Clique no piso para pôr. R gira, Esc solta.' : ed.tool.tipo === 'sala' ? 'Clique onde o conjunto deve ficar.' : ed.tool.tipo === 'pintar' ? 'Arraste para pintar.' : ed.tool.tipo === 'ligar' ? 'Clique nas duas salas, na planta. Esc cancela.' : aba === 'espaco' ? 'Na planta: o + cria ao lado, as alças roxas esticam e a placa com o nome move.' : 'Arraste para mover. Shift+arraste escolhe vários.')}
      </p>
      <footer className="flex gap-2 border-t border-white/[0.07] p-3">
        <Button className="flex-1 bg-white/[0.07]" onClick={onCancel}><X />Descartar</Button>
        <Button className="flex-1" variant="primary" onClick={onDone}><Check />Concluir</Button>
      </footer>
    </aside>
  );
}

function Acao({ icone, nome, tecla, perigo, onClick }: { icone: ReactNode; nome: string; tecla: string; perigo?: boolean; onClick: () => void }) {
  return <button onClick={onClick} title={`${nome} (${tecla})`} className={cn('flex h-14 flex-col items-center justify-center gap-1 rounded-lg bg-white/[0.06] text-[11px] font-medium hover:bg-white/[0.1] [&_svg]:size-4', perigo ? 'text-danger-text' : 'text-text-secondary')}>{icone}{nome}</button>;
}
function Cartao({ nome, on, onClick, children }: { nome: string; on: boolean; onClick: () => void; children: ReactNode }) {
  return <button onClick={onClick} aria-pressed={on} title={nome} className={cn('flex min-w-0 flex-col items-center justify-end gap-1 rounded-lg border px-1 pb-1.5 pt-2 transition-colors', on ? 'border-accent-text bg-accent/20' : 'border-transparent bg-black/20 hover:bg-white/[0.06]')}>{children}<span className="w-full truncate text-center text-[11px] text-text-secondary">{nome}</span></button>;
}
function Equipe({ value, onChange }: { value?: string; onChange: (id?: string) => void }) {
  const { st } = useOffice();
  return <Pick value={value ?? ''} options={[{ id: '', nome: 'Nenhuma' }, ...(st?.equipes ?? []).map((e) => ({ id: e.id, nome: e.nome, icone: <span className="size-3 rounded-full" style={{ background: e.cor }} /> }))]} onChange={(v) => onChange(v || undefined)} />;
}

/** Salas e corredores: criar, ligar, escolher qual editar, o tamanho, a quem se liga e quem trabalha nela. */
function Spaces({ ed }: { ed: Editor }) {
  const { projects } = useOffice();
  const l = ed.draft!;
  const s = ed.espaco!;
  const todos = spacesOf(l);
  const salas = todos.filter((e) => !e.corredor), corredores = todos.filter((e) => e.corredor);
  const [tira, setTira] = useState(false);
  useEffect(() => setTira(false), [s.id]);
  const moveis = (e: Space) => l.itens.filter((i) => i.x >= e.x && i.y >= e.y && i.x < e.x + e.w && i.y < e.y + e.h);
  const linha = (e: Space) => {
    const on = e.id === s.id;
    const n = seatedIn(l, e).length;
    const Icone = e.corredor ? Milestone : Building2;
    return (
      <div key={e.id} className={cn('rounded-lg border', on ? 'border-accent-text bg-accent/15' : 'border-transparent bg-black/20 hover:bg-white/[0.06]')}>
        {on ? (
          <div className="flex h-10 items-center gap-2 px-3"><Icone className="size-4 shrink-0 text-accent-text" /><Nome key={e.id} valor={e.nome} onChange={(nome) => ed.mudaEspaco({ nome })} />
            {(e.corredor || salas.length > 1) && <Button size="icon-sm" variant="ghost" title={e.corredor ? 'Tirar este corredor' : 'Tirar esta sala'} onClick={() => (moveis(e).length ? setTira((v) => !v) : ed.tiraEspaco())}><Trash2 /></Button>}
          </div>
        ) : <button onClick={() => ed.setEspaco(e.id)} className="flex h-10 w-full items-center gap-2 px-3 text-left"><Icone className="size-4 shrink-0 text-text-muted" /><span className="min-w-0 flex-1 truncate text-sm font-medium">{e.nome}</span><span className="text-xs tabular-nums text-text-muted">{n ? `${n} ${n === 1 ? 'agente' : 'agentes'}` : `${e.w}×${e.h}`}</span></button>}
        {on && tira && <div className="flex items-center gap-2 border-t border-white/10 px-3 py-2 text-xs text-text-secondary"><span className="flex-1">Os {moveis(e).length} móveis saem junto.</span><Button size="sm" className="bg-white/[0.07]" onClick={() => setTira(false)}>Manter</Button><Button size="sm" variant="light" onClick={ed.tiraEspaco}>Tirar</Button></div>}
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-5">
      <Section title={`Criar ao lado de ${s.nome}`}>
        <div className="grid grid-cols-3 gap-1.5">
          {NEW_SPACES.map((n) => (
            <button key={n.id} onClick={() => ed.novoEspaco(n.id)} title={n.desc} className="flex flex-col items-center gap-1.5 rounded-lg bg-black/20 px-1.5 pb-2 pt-3 text-center hover:bg-white/[0.08]">
              <NewIcon que={n.id} className="h-7 w-14" /><span className="text-xs font-medium leading-tight">{n.nome}</span>
            </button>
          ))}
        </div>
        <div className="flex h-9 items-center gap-2 px-1 text-xs text-text-muted"><span className="shrink-0">Móveis da sala nova</span>
          <Pick className="h-8 text-xs" value={ed.modeloNovo?.id ?? 'vazio'} options={[{ id: 'vazio', nome: 'Vazia' }, ...ROOM_TEMPLATES.map((t) => ({ id: t.id, nome: t.nome }))]} onChange={(id) => ed.setModeloNovo(ROOM_TEMPLATES.find((t) => t.id === id))} />
        </div>
        {todos.length > 1 && (
          <button aria-pressed={ed.tool.tipo === 'ligar'} onClick={() => ed.setTool(ed.tool.tipo === 'ligar' ? { tipo: 'mover' } : { tipo: 'ligar' })}
            className={cn('flex h-[52px] items-center gap-3 rounded-lg border px-3 text-left', ed.tool.tipo === 'ligar' ? 'border-accent-text bg-accent/20' : 'border-transparent bg-black/20 hover:bg-white/[0.08]')}>
            <NewIcon que="ligar" className="h-6 w-12 shrink-0" /><span className="min-w-0"><span className="block text-sm font-medium">Ligar duas salas</span><span className="block text-xs text-text-muted">Clique em uma e depois na outra</span></span>
          </button>
        )}
      </Section>
      <Section title={todos.length > 1 ? `Salas (${salas.length})` : 'Sala'}>{salas.map(linha)}</Section>
      {corredores.length > 0 && <Section title={`Corredores (${corredores.length})`}>{corredores.map(linha)}</Section>}
      <Section title="Tamanho">
        <Medida nome="Largura" valor={s.w} min={minSide(s)} onChange={(w) => ed.tamanho(w, s.h)} />
        <Medida nome="Comprimento" valor={s.h} min={minSide(s)} onChange={(h) => ed.tamanho(s.w, h)} />
      </Section>
      {!s.corredor && <People ed={ed} s={s} />}
      {!s.corredor && projects.length > 0 && (
        <Section title="Projeto da sala">
          <Pick value={s.projeto ?? ''} options={[{ id: '', nome: 'Nenhum' }, ...projects.map((p) => ({ id: p.id, nome: p.nome, icone: <FolderKanban /> }))]} onChange={(v) => ed.mudaEspaco({ projeto: v || undefined })} />
          <p className="px-1 text-xs text-text-muted">Os pedidos feitos aqui na planta aos agentes desta sala já começam nele.</p>
        </Section>
      )}
      {todos.length > 1 && <Links ed={ed} s={s} />}
    </div>
  );
}

/** Quem tem mesa na sala, e trazer mais alguém. */
function People({ ed, s }: { ed: Editor; s: Space }) {
  const { todos } = useOffice();
  const aqui = seatedIn(ed.draft!, s);
  const fora = todos.filter((a) => !a.visitante && !aqui.includes(a.chave));
  return (
    <Section title="Quem trabalha aqui">
      {aqui.length > 0 && <div className="flex flex-wrap gap-1.5 rounded-lg bg-black/20 p-2">{aqui.map((k) => { const a = todos.find((x) => x.chave === k); return <span key={k} className="flex h-7 items-center gap-1.5 rounded-full bg-white/[0.06] pl-0.5 pr-2.5 text-xs font-medium"><Who a={a} size={22} />{a?.titulo ?? k.split('|')[0]}</span>; })}</div>}
      <Pick value={undefined} placeholder="Trazer um agente para cá" options={fora.map((a) => ({ id: a.chave, nome: a.titulo, icone: <Who a={a} size={22} /> }))} onChange={ed.traz} />
    </Section>
  );
}

/** A quais salas esta se liga, por porta ou por corredor. */
function Links({ ed, s }: { ed: Editor; s: Space }) {
  const l = ed.draft!;
  const sem = passages(l).semCaminho;
  const outras = spacesOf(l).filter((e) => e.id !== s.id).map((e) => ({ e, on: linked(l, s.id, e.id) })).sort((a, b) => Number(b.on) - Number(a.on));
  return (
    <Section title={`${s.nome} se liga a`}>
      {outras.map(({ e, on }) => {
        const falha = on && sem.some((p) => p.includes(s.id) && p.includes(e.id));
        const encosta = (s.x + s.w === e.x || e.x + e.w === s.x) ? s.y < e.y + e.h && e.y < s.y + s.h : (s.y + s.h === e.y || e.y + e.h === s.y) && s.x < e.x + e.w && e.x < s.x + s.w;
        return <div key={e.id} className="flex min-h-10 items-center gap-2 rounded-lg bg-black/20 px-3 py-1.5"><DoorOpen className={cn('size-4 shrink-0', on ? 'text-accent-text' : 'text-text-dim')} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{e.nome}</span>{on && <span className={cn('block text-xs', falha ? 'text-warning' : 'text-text-muted')}>{falha ? 'Sem lugar para o corredor: aproxime as duas.' : encosta ? 'Por uma porta' : 'Por um corredor'}</span>}</span><Switch checked={on} onChange={() => ed.liga(e.id)} label={`Ligar a ${e.nome}`} /></div>;
      })}
    </Section>
  );
}
/** Nome que só vale ao sair do campo ou no Enter: um passo só no desfazer. */
function Nome({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  const [v, setV] = useState(valor);
  useEffect(() => setV(valor), [valor]);
  const grava = () => { const n = v.trim(); if (n && n !== valor) onChange(n); else setV(valor); };
  return <input aria-label="Nome" value={v} maxLength={30} onChange={(e) => setV(e.target.value)} onBlur={grava} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className="min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 text-sm font-semibold outline-none hover:bg-white/[0.06] focus:bg-black/30" />;
}
function Medida({ nome, valor, min, onChange }: { nome: string; valor: number; min: number; onChange: (v: number) => void }) {
  const [v, setV] = useState(valor);
  useEffect(() => setV(valor), [valor]);
  // Se não couber, o aviso aparece embaixo e o controle volta para a medida de verdade.
  const grava = (n: number) => { const q = Math.min(MAX_SIZE, Math.max(min, Math.round(n) || valor)); if (q !== valor) onChange(q); setV(valor); };
  return (
    <div className="flex h-11 items-center gap-2 rounded-lg bg-black/20 pl-3 pr-1.5 text-sm">
      <span className="w-[84px] text-text-secondary">{nome}</span>
      <input aria-label={nome} type="range" min={min} max={MAX_SIZE} value={v} onChange={(e) => setV(Number(e.target.value))} onPointerUp={() => grava(v)} onKeyUp={() => grava(v)} className="h-1 min-w-0 flex-1 cursor-pointer accent-[var(--accent)]" />
      <Button size="icon-sm" variant="ghost" aria-label={`Diminuir ${nome.toLowerCase()}`} onClick={() => grava(valor - 1)}><Minus /></Button>
      <span className="w-6 text-center font-semibold tabular-nums">{v}</span>
      <Button size="icon-sm" variant="ghost" aria-label={`Aumentar ${nome.toLowerCase()}`} onClick={() => grava(valor + 1)}><Plus /></Button>
    </div>
  );
}

/** Desenho pequeno de uma planta: salas, corredores e portas. */
function MiniPlan({ l }: { l: OfficeLayout }) {
  const p = passages(l);
  return (
    <svg viewBox={`-1 -1 ${l.largura + 2} ${l.altura + 2}`} className="h-[64px] w-[104px] shrink-0" aria-hidden>
      {spacesOf(l).map((e) => <rect key={e.id} x={e.x + 0.15} y={e.y + 0.15} width={e.w - 0.3} height={e.h - 0.3} rx=".5" fill={e.corredor ? '#7c4dff' : e.piso === 'grama' ? '#33684a' : e.projeto ? '#4a4568' : '#2f2d3d'} stroke={e.corredor ? 'none' : '#8d86b5'} strokeWidth=".35" />)}
      {p.portas.map((o, i) => <circle key={i} cx={(o.a.x + o.b.x) / 2 + 0.5} cy={(o.a.y + o.b.y) / 2 + 0.5} r=".6" fill="#fff" />)}
    </svg>
  );
}

/** Uma sala por projeto, ligadas por corredores, com os agentes já nas mesas. */
function ProjectPlans({ ed }: { ed: Editor }) {
  const { agentes, projects, st } = useOffice();
  const achadas = useMemo((): ProjectRoom[] => {
    const ks = agentes.filter((a) => !a.visitante).map((a) => a.chave);
    const r = projectRooms(projects, st?.equipes ?? [], ks);
    // Sem projeto nem equipe ainda: quatro salas para começar.
    return projects.length || st?.equipes.length ? r : Array.from({ length: 4 }, (_, i) => ({ nome: `Projeto ${i + 1}`, agentes: ks.filter((_k, n) => n % 4 === i) }));
  }, [agentes.map((a) => a.chave).join('\n'), projects, st?.equipes]); // eslint-disable-line react-hooks/exhaustive-deps
  const [extras, setExtras] = useState<string[]>([]);
  const [fora, setFora] = useState<ReadonlySet<string>>(new Set());
  const [novo, setNovo] = useState('');
  const todas = [...achadas, ...extras.map((nome): ProjectRoom => ({ nome, agentes: [] }))];
  const salas = todas.filter((s) => !fora.has(s.nome)).slice(0, MAX_PLAN_ROOMS);
  const plantas = useMemo(() => (salas.length ? PLAN_STYLES.map((e) => ({ ...e, l: buildProjects(salas, e.id) })) : []), [JSON.stringify(salas)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [usada, setUsada] = useState<PlanStyle>();
  return (
    <Section title="Uma sala por projeto">
      <p className="px-1 text-xs text-text-muted">Escolha as salas e o desenho. Cada equipe com o nome do projeto já senta na sala dele.</p>
      <div className="flex flex-col rounded-lg bg-black/20 p-1.5">
        {todas.map((s) => {
          const on = !fora.has(s.nome);
          return (
            <label key={s.nome} className="flex h-8 cursor-pointer items-center gap-2.5 rounded-md px-1.5 text-sm hover:bg-white/[0.05]">
              <input type="checkbox" checked={on} onChange={() => setFora((f) => { const n = new Set(f); if (on) n.add(s.nome); else n.delete(s.nome); return n; })} className="size-4 accent-[var(--accent)]" />
              <span className={cn('min-w-0 flex-1 truncate', !on && 'text-text-dim')}>{s.nome}</span><span className="text-xs tabular-nums text-text-muted">{s.agentes.length ? `${s.agentes.length} ${s.agentes.length === 1 ? 'agente' : 'agentes'}` : 'vazia'}</span>
            </label>
          );
        })}
        <form className="mt-1 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const n = novo.trim().slice(0, 30); if (n && !todas.some((s) => s.nome === n)) { setExtras((x) => [...x, n]); setNovo(''); } }}>
          <Input value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Outra sala" aria-label="Nome de outra sala" maxLength={30} className="h-8 text-sm" /><Button type="submit" size="sm" className="h-8 bg-white/[0.07]" disabled={!novo.trim()}><Plus />Pôr</Button>
        </form>
      </div>
      {todas.length - fora.size > MAX_PLAN_ROOMS && <p className="px-1 text-xs text-warning">Entram as {MAX_PLAN_ROOMS} primeiras salas.</p>}
      {plantas.map((e) => (
        <button key={e.id} onClick={() => { ed.load(e.l); setUsada(e.id); }} className={cn('flex items-center gap-3 rounded-lg border px-3 py-2 text-left', usada === e.id ? 'border-accent-text bg-accent/15' : 'border-transparent bg-black/20 hover:bg-white/[0.06]')}>
          <MiniPlan l={e.l} /><span className="min-w-0"><strong className="block text-sm font-semibold">{e.nome}</strong><span className="text-xs text-text-muted">{e.desc}</span></span>
        </button>
      ))}
      <p className="px-1 text-xs text-text-muted">Escolher troca a planta toda. Ctrl+Z desfaz, e nada é gravado antes de Concluir.</p>
    </Section>
  );
}

/** Plantas prontas, as guardadas nesta máquina e ida e volta em arquivo. */
function Plants({ ed }: { ed: Editor }) {
  const { agentes } = useOffice();
  const [salvas, setSalvas] = useState<SavedLayout[]>([]);
  const [nome, setNome] = useState('');
  const arq = useRef<HTMLInputElement>(null);
  useEffect(() => { void window.cardume.officeLayouts().then(setSalvas).catch(() => {}); }, []);
  const falha = (e: unknown) => ed.setAviso(errMsg(e));
  const exporta = () => {
    // O dono da mesa e a equipe ficam de fora: a chave do agente tem o caminho da pasta neste computador.
    const l = { ...ed.draft!, itens: ed.draft!.itens.map(({ agente: _a, equipe: _e, ...i }) => i), ...(ed.draft!.espacos ? { espacos: ed.draft!.espacos.map(({ projeto: _p, ...e }) => e) } : {}) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(l, null, 1)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: 'escritorio.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  return (
    <div className="flex flex-col gap-5">
      <ProjectPlans ed={ed} />
      <Section title="Uma sala só">
        {LAYOUT_STYLES.map((s) => <button key={s.id} onClick={() => ed.load(buildLayout(agentes.filter((a) => !a.visitante).length, s.id))} className="rounded-lg bg-black/20 px-3 py-2.5 text-left hover:bg-white/[0.06]"><strong className="block text-sm font-semibold">{s.nome}</strong><span className="text-xs text-text-muted">{s.desc}</span></button>)}
      </Section>
      <Section title="Guardadas neste computador">
        {salvas.map((s) => (
          <div key={s.nome} className="flex h-10 items-center gap-1 rounded-lg bg-black/20 pl-3 pr-1.5">
            <button onClick={() => ed.load(s.layout)} className="min-w-0 flex-1 truncate text-left text-sm font-medium hover:text-accent-text">{s.nome}</button>
            <Button size="icon-sm" variant="ghost" title="Apagar" onClick={() => void window.cardume.officeDropLayout(s.nome).then(setSalvas).catch(falha)}><Trash2 /></Button>
          </div>
        ))}
        <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (nome.trim()) void window.cardume.officeStoreLayout(nome.trim(), ed.draft!).then((x) => { setSalvas(x); setNome(''); }).catch(falha); }}>
          <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome desta planta" maxLength={40} /><Button type="submit" className="h-[38px]" disabled={!nome.trim()}><Save />Guardar</Button>
        </form>
      </Section>
      <Section title="Arquivo">
        <div className="flex gap-1.5"><Button className="flex-1 bg-white/[0.07]" onClick={exporta}><Download />Exportar</Button><Button className="flex-1 bg-white/[0.07]" onClick={() => arq.current?.click()}><Upload />Importar</Button></div>
        <input ref={arq} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void f.text().then((t) => ed.load(JSON.parse(t))).catch(() => ed.setAviso('O arquivo não é uma planta do escritório.')); }} />
      </Section>
    </div>
  );
}
