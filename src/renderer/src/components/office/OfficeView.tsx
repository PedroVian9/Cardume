import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  Activity, AlarmClock, Building2, Megaphone, ChevronDown, ChevronUp, Coffee, Columns3, Cpu, HelpCircle, History, Maximize, MessagesSquare, Minus, Newspaper, Pause, PencilRuler, Play, Plus, Presentation, RotateCcw, RotateCw, Settings, Square, Trophy, Users, Volume2, VolumeX, Workflow, X, TriangleAlert,
} from 'lucide-react';
import { dayDecor, daylight, extractWork, flowColor, nextUp, type AgentKey, type OfficeFlow, type OfficeMetrics } from '../../../../shared/office';
import { flowRoute } from '../../../../shared/office-flow';
import { buildLayout, isTable, roomsOf, spacesOf, type OfficeItem } from '../../../../shared/office-layout';
import { seatedIn } from '../../../../shared/office-plans';
import { centralTable, roomOfItem } from '../../../../shared/office-scope';
import { ensureDesks } from '../../../../shared/office-spaces';
import { speaking, upcoming, useAgora, useOffice, waitText, whenLabel } from '@/lib/office';
import { setSound, speak, stopSpeaking } from '@/lib/office-sound';
import { cn } from '@/lib/utils';
import { TabShape, ViewHeader } from '../ViewHeader';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { AgentCard } from './AgentCard';
import { Board } from './Board';
import { OfficeNavCtx, OfficePopCtx, useOfficeNav, Who, type OfficeNav, type OfficeScreen, type Pop } from './bits';
import { DailyPage } from './Daily';
import { useEditor } from './editor';
import { EditorPanel } from './EditorPanel';
import { OfficeSettingsPage } from './OfficeSettingsPage';
import { Paper } from './Paper';
import { OfficePopup } from './Popup';
import { today, useReplay } from './replay';
import { Rooms } from './Rooms';
import { FlowStrip, type FlowInfo } from './Flow';
import { NewIcon, Stage, type StageHandle } from './Stage';
import { Teams } from './Teams';
import type { Trilho } from './trilho';
import { maestro, ocupada, tellLook, useMaestro } from '@/lib/maestro';
import { MaestroMark } from '../ui/maestro-mark';

const TELAS: { id: OfficeScreen; nome: string; icone: ReactNode }[] = [
  { id: 'planta', nome: 'Escritório', icone: <Building2 /> }, { id: 'quadro', nome: 'Quadro', icone: <Columns3 /> }, { id: 'daily', nome: 'Daily', icone: <Coffee /> }, { id: 'equipes', nome: 'Equipes', icone: <Users /> },
  { id: 'conversas', nome: 'Conversas', icone: <MessagesSquare /> }, { id: 'jornal', nome: 'Jornal', icone: <Newspaper /> }, { id: 'ajustes', nome: 'Ajustes', icone: <Settings /> },
];

export function OfficeView({ tela, agente, sala, espaco, nav }: { tela: OfficeScreen; agente?: AgentKey; sala?: string; espaco?: string; nav: OfficeNav }) {
  const { st } = useOffice();
  const revisao = st?.tarefas.filter((t) => t.aguardaOk || (t.coluna === 'revisao' && !t.revisando)).length ?? 0;
  const [replayDia, setReplayDia] = useState<string>();
  // O Maestro mexe na planta: com ele em cena, ela vem para a frente (menos com um dia antigo passando).
  useEffect(() => window.cardume.onMaestroAction((a) => maestro.mostra(a)), []);
  useEffect(() => () => maestro.limpa(), []);
  const cena = useMaestro((s) => s.cena);
  const vaiRef = useRef(() => {});
  vaiRef.current = () => {
    if (!cena || ocupada()) return;
    const t = cena.foco?.tela;
    if (t === 'conversas' || t === 'jornal' || t === 'ajustes') { if (tela !== t) nav.go(t); } else if (tela !== 'planta') nav.go('planta');
  };
  useEffect(() => { vaiRef.current(); }, [cena?.id]);
  useEffect(() => { if (tela !== 'planta') tellLook({ tela, sala: espaco, agente }); }, [tela, espaco, agente]);
  return (
    <OfficeNavCtx.Provider value={nav}>
      <ViewHeader>
        {TELAS.map((t) => {
          const on = t.id === tela;
          const cont = <><span className="[&_svg]:size-3.5">{t.icone}</span><span className={cn('truncate', !on && 'max-[1360px]:hidden')}>{t.nome}</span>{t.id === 'quadro' && revisao > 0 && <span title="Esperam por você" className="rounded-full bg-warning px-1.5 text-[10px] font-bold leading-4 text-[#231300]">{revisao}</span>}{t.id === 'conversas' && st?.salas.some((s) => s.estado === 'rodando') && <span className="pulse size-1.5 rounded-full bg-accent-text" />}</>;
          return on ? <TabShape key={t.id}><span aria-current="page" className="flex h-7 items-center gap-1.5 px-2.5 text-xs">{cont}</span></TabShape>
            : <button key={t.id} title={t.nome} aria-label={t.nome} onClick={() => nav.go(t.id)} className="mt-1 flex h-8 items-center gap-1.5 self-end rounded-t-md px-2.5 pb-1 text-xs text-text-muted hover:text-text">{cont}</button>;
        })}
      </ViewHeader>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl rounded-tl-md border border-border bg-canvas">
        {!st ? null : tela === 'quadro' ? <Board espaco={espaco} /> : tela === 'daily' ? <DailyPage espaco={espaco} /> : tela === 'equipes' ? <Teams espaco={espaco} /> : tela === 'conversas' ? <Rooms sala={sala} onSala={(id) => nav.go('conversas', { sala: id })} />
          : tela === 'jornal' ? <Paper onReplay={(d) => { setReplayDia(d); nav.go('planta'); }} /> : tela === 'ajustes' ? <OfficeSettingsPage />
            : <Plan agente={agente} replayDia={replayDia} setReplayDia={setReplayDia} />}
      </div>
    </OfficeNavCtx.Provider>
  );
}

/** Zoom e ângulo da câmera, fora do estado da tela: só o que mostra um deles se redesenha quando a câmera se mexe. */
const camera = (() => {
  let v = { zoom: 100, ang: 45 };
  const ouve = new Set<() => void>();
  return { get: () => v, poe: (n: Partial<typeof v>) => { const m = { ...v, ...n }; if (m.zoom === v.zoom && m.ang === v.ang) return; v = m; ouve.forEach((f) => f()); }, assina: (f: () => void) => { ouve.add(f); return () => { ouve.delete(f); }; } };
})();
const poeZoom = (z: number) => camera.poe({ zoom: Math.round(z * 100) });
const poeAng = (ang: number) => camera.poe({ ang });
const useZoom = () => useSyncExternalStore(camera.assina, () => camera.get().zoom);
const useAng = () => useSyncExternalStore(camera.assina, () => camera.get().ang);

function Plan({ agente, replayDia, setReplayDia }: { agente?: AgentKey; replayDia?: string; setReplayDia: (d?: string) => void }) {
  const { st: snap, agentes: vivos, porChave, config, nome, projects } = useOffice();
  const st = snap!;
  const nav = useOfficeNav();
  const stage = useRef<StageHandle>(null);
  const ed = useEditor();
  const [flat, setFlat] = useState(() => localStorage.getItem('cardume:escritorio:planta') === '1');
  const [painel, setPainel] = useState(() => localStorage.getItem('cardume:escritorio:painel') !== '0');
  const [ajuda, setAjuda] = useState(false);
  const s = st.ajustes;
  const replay = useReplay(replayDia);
  // De segundo em segundo só na daily, quando a vez de falar anda.
  const agora = useAgora(st.daily && !replay ? 1000 : 5000);
  const agentes = replay?.agentes ?? vivos;

  // Uma mesa para cada agente: a planta é montada na primeira vez e cresce com o time.
  const presentes = useMemo(() => [...new Set([...vivos.filter((a) => !a.visitante).map((a) => a.chave), ...(st.novos ?? [])])], [vivos, st.novos]);
  const presentesKey = presentes.join('\n');
  const layout = useMemo(() => ensureDesks(st.layout ?? buildLayout(presentes.length), presentes), [st.layout, presentesKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (config && layout !== st.layout) void window.cardume.officeFitLayout(layout, st.layout); }, [layout, st.layout, config]);

  const escolhido = agente ? agentes.find((a) => a.chave === agente) : undefined;
  // Conversa pedida na planta (Aprovar?, Respondeu): a ficha do agente abre direto nela.
  const [abrir, setAbrir] = useState<{ agente: AgentKey; chat: string }>();
  const seleciona = useCallback((k?: AgentKey) => { setAbrir(undefined); nav.go('planta', k ? { agente: k } : undefined); }, [nav]);
  const abreConversa = (id: string) => {
    const a = agentes.find((x) => x.live.espera?.chatId === id || x.respondeu === id) ?? agentes.find((x) => x.live.chatId === id);
    if (!a) return nav.openChat(id);
    setAbrir({ agente: a.chave, chat: id });
    nav.go('planta', { agente: a.chave });
  };
  const [larga, setLarga] = useState(() => localStorage.getItem('cardume:escritorio:ficha') === 'larga');
  const alarga = () => setLarga((v) => { localStorage.setItem('cardume:escritorio:ficha', v ? '' : 'larga'); return !v; });
  const [salas, setSalas] = useState(() => localStorage.getItem('cardume:escritorio:salas') !== '0');
  // Aberto pela lista: a câmera vai até o agente.
  useEffect(() => { if (agente) { const t = setTimeout(() => stage.current?.focus(agente), 60); return () => clearTimeout(t); } }, [agente]);

  // O painel da edição cobre um lado: a planta se ajeita no espaço que sobra (e volta depois).
  const editou = useRef(false);
  useEffect(() => { if (!ed.ativo && !editou.current) return; editou.current = true; const t = setTimeout(() => stage.current?.fit(), 80); return () => clearTimeout(t); }, [ed.ativo]);

  // Falas: quem está na vez na daily ou na reunião e, no modo "Resposta", o fim do texto que está saindo.
  const [trechos, setTrechos] = useState<Record<string, string>>({});
  const buffer = useRef<Record<string, string>>({});
  const stRef = useRef(st);
  stRef.current = st;
  const porChaveRef = useRef(porChave);
  porChaveRef.current = porChave;
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const solta = () => { t ??= setTimeout(() => { t = undefined; setTrechos({ ...buffer.current }); }, 350); };
    const off = window.cardume.onRunEvent((ev) => {
      const aj = stRef.current.ajustes;
      if (ev.tipo === 'texto' && aj.baloes === 'texto') { buffer.current[ev.chatId] = ((buffer.current[ev.chatId] ?? '') + ev.texto).slice(-160); solta(); }
      if (ev.tipo === 'fim' && buffer.current[ev.chatId] !== undefined) { delete buffer.current[ev.chatId]; solta(); }
      if (ev.tipo === 'mensagem' && ev.mensagem.papel === 'assistant' && aj.som.lerRespostas) {
        const quem = [...porChaveRef.current.values()].find((a) => a.live.chatId === ev.chatId) ?? [...porChaveRef.current.values()].find((a) => a.nome === ev.mensagem.autor);
        speak(extractWork(ev.mensagem.texto).texto, quem?.look ?? {}, aj.som.voz);
      }
    });
    return () => { off(); clearTimeout(t); stopSpeaking(); };
  }, []);
  const sala = st.salas.find((x) => x.estado === 'rodando');
  const daily = replay ? undefined : st.daily;
  const vez = speaking(daily, agora);
  const falas = useMemo(() => {
    const falas: Record<AgentKey, string> = {};
    if (!replay) {
      if (s.baloes === 'texto') for (const a of agentes) { const t = a.live.chatId && a.live.estado === 'trabalhando' && trechos[a.live.chatId]; if (t) falas[a.chave] = t.replace(/[`*#]/g, '').slice(-110); }
      if (sala?.falando) falas[sala.falando] = falas[sala.falando] ?? 'Com a palavra…';
    }
    if (vez) falas[vez.agente] = vez.texto;
    return falas;
  }, [replay, s.baloes, agentes, trechos, sala?.falando, vez]); // eslint-disable-line react-hooks/exhaustive-deps

  const reunidos = useMemo(() => (replay ? [] : sala?.participantes ?? []), [replay, sala?.id, sala?.participantes]); // eslint-disable-line react-hooks/exhaustive-deps
  const links = useMemo(() => {
    if (replay) return [];
    const l: { de: AgentKey; para: AgentKey; cor: string }[] = [];
    for (const t of st.tarefas) {
      if (t.coluna === 'fazendo' && t.pedidoPor && t.responsavel && t.pedidoPor !== t.responsavel) l.push({ de: t.pedidoPor, para: t.responsavel, cor: '#efb428' });
      if (t.revisando && t.responsavel && t.revisando !== t.responsavel) l.push({ de: t.responsavel, para: t.revisando, cor: '#ff9412' });
    }
    if (sala?.falando) for (const k of sala.participantes) if (k !== sala.falando) l.push({ de: sala.falando, para: k, cor: '#a585ff' });
    return [...new Map(l.map((x) => [`${x.de}>${x.para}`, x])).values()].slice(0, 24);
  }, [replay, st.tarefas, sala]);

  // Workflows: o trilho de cada execução entre as mesas dos passos, e o de um que a pessoa está olhando no popup.
  const [previa, setPrevia] = useState<FlowInfo>();
  const revendo = !!replay;
  const trilhos = useMemo((): Trilho[] => {
    if (revendo || !s.trilhos) return [];
    const espera = (f: OfficeFlow): Partial<Trilho> => {
      const w = f.tarefa && f.passos[f.atual]?.estado === 'fila' ? st.filas[f.tarefa.id] : undefined;
      return w?.lugar ? { fila: w.lugar, porque: waitText(w, { st, nome }).inteiro } : {};
    };
    const vivos = st.fluxos.slice(-MAX_TRILHOS).map((f, i): Trilho => ({ id: f.chatId, nome: f.nome, titulo: f.tarefa?.titulo ?? f.nome, cor: flowColor(f.nome), atual: f.atual, total: f.passos.length, estado: f.estado, rota: flowRoute(layout, f.passos, i), ...espera(f) }));
    const mesa = (t: Trilho) => t.rota.paradas.find((p) => p.passos.includes(t.atual))?.agente;
    for (const t of vivos) if (t.fila) t.atras = vivos.filter((o) => o !== t && mesa(o) === mesa(t) && (o.fila ?? 1) < t.fila!).length;
    return previa ? [...vivos, { id: 'previa', nome: previa.wf.nome, titulo: previa.wf.nome, cor: previa.cor, atual: 0, total: previa.passos.length, estado: 'parou', rota: flowRoute(layout, previa.passos, vivos.length), previa: true }] : vivos;
  }, [revendo, s.trilhos, st.fluxos, st.filas, previa, layout]);
  const proximos = useMemo(() => {
    const r: Record<AgentKey, string> = {};
    if (!revendo) for (const f of st.fluxos) { const k = nextUp(f); if (k) r[k] ??= flowColor(f.nome); }
    return r;
  }, [revendo, st.fluxos]);

  const relogio = replay ? replay.t : agora;
  const minuto = Math.floor(relogio / 60_000);
  const dia = useMemo(() => dayDecor(minuto * 60_000, s), [minuto, s]);
  // O próximo agendamento de cada um: na placa quando falta menos de uma hora.
  const horas = useMemo(() => {
    const h: Record<AgentKey, string> = {};
    if (!replay) for (const x of upcoming(st.agenda, minuto * 60_000, 1)) if (x.proximaEm && x.ultima?.estado !== 'rodando') for (const k of x.agentes) h[k] ??= whenLabel(x.proximaEm, minuto * 60_000);
    return h;
  }, [replay, st.agenda, minuto]);
  const luz = Math.round(daylight(minuto * 60_000, s.luz) * 20) / 20;

  // Som: só com a planta aberta.
  useEffect(() => { setSound(s.som, s.tempo, !replay); }, [s.som, s.tempo, replay]);
  useEffect(() => () => setSound({ ...stRef.current.ajustes.som, ligado: false }, 'limpo', false), []);

  const ajusta = (p: Parameters<typeof window.cardume.officeSaveSettings>[0]) => void window.cardume.officeSaveSettings(p);
  const planta = () => setFlat((f) => { localStorage.setItem('cardume:escritorio:planta', f ? '0' : '1'); return !f; });
  // De frente; se já está, volta para a diagonal.
  const deFrente = () => { if (flat) { planta(); setTimeout(() => stage.current?.face(0), 60); } else stage.current?.face(camera.get().ang === 0 ? 45 : 0); };
  const verJornal = useCallback(() => nav.go('jornal'), [nav]);
  const abreRef = useRef(abreConversa);
  abreRef.current = abreConversa;
  const abre = useCallback((id: string) => { if (id) abreRef.current(id); }, []);
  const edStage = useMemo(() => ed, [ed.ativo ? ed : false]); // eslint-disable-line react-hooks/exhaustive-deps
  const conclui = () => { const l = ed.draft; ed.stop(); if (l && l !== layout) void window.cardume.officeSaveLayout(l); };
  const descarta = () => { if (!ed.podeDesfazer || confirm('Descartar as mudanças na planta?')) ed.stop(); };

  // Atalhos: os da edição só com o editor aberto. Não valem com texto em foco ou um diálogo aberto.
  const [pop, setPop] = useState<Pop>();
  const fechaPop = useCallback(() => setPop(undefined), []);
  const abreFluxo = useCallback((fluxo: string) => setPop({ tipo: 'workflows', fluxo }), []);
  useEffect(() => { if (pop?.tipo !== 'workflows') setPrevia(undefined); }, [pop?.tipo]);
  // O Maestro em cena: abre o popup ou leva a câmera até onde ele mexeu. Com o editor aberto, a planta é da pessoa.
  const cena = useMaestro((x) => x.cena);
  const popDele = useRef<Pop>(undefined);
  const mostraCena = useRef(() => {});
  mostraCena.current = () => {
    const f = cena?.foco;
    if (!f || ed.ativo || replay || ocupada()) return;
    // O popup que a pessoa abriu fica, a menos que ela tenha pedido para ver outra coisa.
    const dela = pop && pop !== popDele.current && cena?.ferramenta !== 'mostrar';
    if (f.tela === 'quadro' || f.tela === 'equipes' || f.tela === 'daily' || f.tela === 'agenda' || f.tela === 'workflows') { if (dela || pop?.tipo === f.tela) return; const p: Pop = { tipo: f.tela }; popDele.current = p; setPop(p); return; }
    // O que ele abriu sai da frente.
    if (pop && !dela) setPop(undefined);
    if (f.agente) stage.current?.focus(f.agente); else if (f.sala) stage.current?.focusSpace(f.sala); else if (f.tela === 'planta') stage.current?.fit();
  };
  useEffect(() => {
    if (!cena) return;
    // A planta nova chega um instante depois da ação; quem acabou de entrar ainda não tem lugar na primeira tentativa.
    const t = [260, 800].map((ms, i) => setTimeout(() => { if (!i || cena.foco?.agente) mostraCena.current(); }, ms));
    return () => t.forEach(clearTimeout);
  }, [cena?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const olha = () => tellLook({ tela: pop?.tipo ?? 'planta', sala: pop?.espaco ?? stage.current?.look(), agente, editando: ed.ativo });
    olha();
    const t = setInterval(() => { if (!document.hidden) olha(); }, 1500);
    return () => clearInterval(t);
  }, [pop, agente, ed.ativo]);
  useEffect(() => () => tellLook({}), []);
  const teclas = useRef<(e: KeyboardEvent) => void>(() => {});
  teclas.current = (e) => {
    if ((e.target as Element).closest?.('input,textarea,[contenteditable],[role=menu],[role=dialog]') || e.altKey) return;
    const k = e.key.toLowerCase();
    if (pop && k === 'escape') return; // o popup cuida do Esc dele
    const mod = e.ctrlKey || e.metaKey;
    const usa = (f: () => void) => { e.preventDefault(); f(); };
    if (ed.ativo) {
      if (mod && k === 'z') return usa(e.shiftKey ? ed.redo : ed.undo);
      if (mod && k === 'y') return usa(ed.redo);
      if (mod && k === 'c') return usa(ed.copy);
      if (mod && k === 'v') return usa(() => ed.paste());
      if (mod && k === 'd') return usa(ed.duplicate);
      if (mod && k === 'a') return usa(() => ed.setSel(new Set(ed.draft!.itens.map((i) => i.id))));
      if (mod) return;
      if (k === 'r') return usa(ed.rotate);
      if (k === 'delete' || k === 'backspace') return usa(ed.remove);
      if (k === 'escape') return usa(() => { if (ed.tool.tipo !== 'mover') ed.setTool({ tipo: 'mover' }); else if (ed.sel.size) ed.setSel(new Set()); else descarta(); });
      const seta = ({ arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] } as Record<string, [number, number]>)[k];
      if (seta) return usa(() => ed.nudge(...seta));
    }
    if (mod) return;
    if (k === 'q') usa(() => stage.current?.turn(-1));
    else if (k === 'e') usa(() => stage.current?.turn(1));
    else if (k === 'v') usa(deFrente);
    else if (k === '+' || k === '=') usa(() => stage.current?.zoom(1.25));
    else if (k === '-') usa(() => stage.current?.zoom(0.8));
    else if (k === '0' || k === 'f') usa(() => stage.current?.fit());
    else if (k === 'p') usa(planta);
    else if (k === '?') usa(() => setAjuda(true));
    else if (k === 'escape' && agente) usa(() => seleciona(undefined));
  };
  useEffect(() => { const f = (e: KeyboardEvent) => teclas.current(e); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);

  const [maquina, setMaquina] = useState(false);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const movel = useCallback((i: OfficeItem) => {
    if (i.agente) return seleciona(i.agente);
    // Quadro, painel e mesas abrem ali mesmo, com o que é da sala deles. A mesa central é de todo mundo.
    const espaco = roomOfItem(layoutRef.current, i)?.id;
    if (i.tipo === 'quadro' || i.tipo === 'mural') setPop({ tipo: 'quadro', espaco });
    else if (i.tipo === 'painel-equipe') setPop({ tipo: 'equipes', espaco });
    else if (isTable(i.tipo)) setPop({ tipo: 'daily', mesa: i.id, ...(i.central ? {} : { espaco }) });
    else if (i.tipo === 'impressora') nav.go('jornal');
    else if (i.tipo === 'estante') nav.openTab('skills');
    else if (i.tipo === 'relogio') setPop({ tipo: 'agenda', espaco });
    else if (i.tipo === 'servidor') setMaquina(true);
    else if (i.tipo === 'tv') setReplayDia(today());
    else if (i.tipo === 'pingue-pongue' || i.tipo === 'dardos') void window.cardume.officeTournament().catch(() => {});
  }, [nav, seleciona, setReplayDia]);

  const ficha = larga ? Math.max(FICHA.normal, Math.min(FICHA.larga, window.innerWidth / 2)) : FICHA.normal;
  const margem = ed.ativo ? 360 : escolhido ? ficha + 12 : 0;
  const nSalas = roomsOf(layout).length;
  const esperando = agentes.filter((a) => a.live.espera);
  return (
    <OfficePopCtx.Provider value={setPop}>
    <div className="relative flex min-h-0 flex-1">
      <Stage ref={stage} layout={layout} agentes={agentes} ajustes={s} horas={horas} daily={daily} torneio={replay ? undefined : st.torneio} reunidos={reunidos} links={links} trilhos={trilhos} proximos={proximos} onFlow={abreFluxo} falas={falas} dia={dia} luz={luz} bolo={st.bolo} jornal={st.jornalDeHoje}
        flat={flat} selecionado={escolhido?.chave} onSelect={seleciona} onOpenChat={abre} onFurniture={movel} onPaper={verJornal} editor={edStage} maestro={ed.ativo || replay ? undefined : cena} replay={!!replay} margem={margem} placar={ed.ativo || (!painel && (!salas || nSalas < 2)) ? 0 : 236} onZoom={poeZoom} onAngle={poeAng} />

      {/* Placar do andar */}
      {!ed.ativo && (
        <div data-ui className="pointer-events-none absolute left-3 top-3 z-10 flex w-[220px] flex-col gap-2">
          <div className="of-vidro pointer-events-auto rounded-xl p-3">
            <div className="flex items-baseline gap-2"><strong className="text-xl font-semibold tabular-nums">{new Date(relogio).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</strong><span className="text-xs text-text-muted first-letter:uppercase">{new Date(relogio).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              <button title={painel ? 'Recolher o placar' : 'Mostrar o placar'} aria-expanded={painel} onClick={() => setPainel((v) => { localStorage.setItem('cardume:escritorio:painel', v ? '0' : '1'); return !v; })} className="ml-auto flex size-6 items-center justify-center rounded text-text-muted hover:text-text">{painel ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}</button></div>
            {painel && <div className="mt-2 grid grid-cols-3 gap-1 text-center">
              {([['Trabalhando', agentes.filter((a) => a.live.estado === 'trabalhando').length, '#a585ff'], ['Esperando', esperando.length, '#ff9412'], ['Livres', agentes.filter((a) => a.live.estado === 'livre' && !a.visitante).length, '#31cf76']] as const).map(([n, v, c]) => <span key={n} className="rounded-lg bg-black/25 py-1.5"><strong className="block text-lg font-semibold leading-5 tabular-nums" style={{ color: v ? c : 'var(--text-dim)' }}>{v}</strong><span className="text-[10px] text-text-muted">{n}</span></span>)}
            </div>}
            {painel && st.placar.length > 0 && !replay && (
              <ol className="mt-3 flex flex-col gap-1 border-t border-white/[0.07] pt-2">{[...st.placar].sort((a, b) => b.xp - a.xp).slice(0, 3).map((p, i) => <li key={p.agente}><button onClick={() => seleciona(p.agente)} className="flex h-7 w-full items-center gap-2 rounded px-1 text-xs hover:bg-white/[0.06]"><span className="w-3 font-bold tabular-nums" style={{ color: ['#ffd23f', '#c9ced8', '#d99a5b'][i] }}>{i + 1}</span><Who a={porChave.get(p.agente)} size={22} /><span className="min-w-0 flex-1 truncate text-left">{nome(p.agente)}</span><span className="tabular-nums text-text-muted">{p.xp} XP</span></button></li>)}</ol>
            )}
          </div>
          {nSalas > 1 && (
            <div className="of-vidro pointer-events-auto flex flex-col rounded-xl p-1.5">
              <button title={salas ? 'Recolher as salas' : 'Mostrar as salas'} aria-expanded={salas} onClick={() => setSalas((v) => { localStorage.setItem('cardume:escritorio:salas', v ? '0' : '1'); return !v; })}
                className="flex h-7 shrink-0 items-center gap-2 rounded-md px-1.5 text-xs text-text-muted hover:bg-white/[0.06] hover:text-text"><Building2 className="size-3.5" /><span className="font-semibold">Salas</span><span className="tabular-nums">{nSalas}</span>{salas ? <ChevronUp className="ml-auto size-4" /> : <ChevronDown className="ml-auto size-4" />}</button>
              {salas && <div className="mt-1 flex max-h-[calc(100vh-520px)] min-h-[92px] flex-col overflow-y-auto border-t border-white/[0.07] pt-1">{roomsOf(layout).map((e) => {
                const donos = new Set(seatedIn(layout, e));
                const la = agentes.filter((a) => donos.has(a.chave));
                const ativos = la.filter((a) => a.live.estado === 'trabalhando').length;
                return <button key={e.id} title={`Ver ${e.nome} de perto`} onClick={() => stage.current?.focusSpace(e.id)} className="flex h-7 shrink-0 items-center gap-2 rounded-md px-1.5 text-xs hover:bg-white/[0.08]"><Building2 className="size-3.5 shrink-0 text-accent-text" /><span className="min-w-0 flex-1 truncate text-left font-medium">{e.nome}</span>{ativos > 0 && <span className="pulse size-1.5 rounded-full bg-accent-text" />}<span className="tabular-nums text-text-muted" title="Agentes com mesa aqui">{la.length}</span></button>;
              })}</div>}
            </div>
          )}
          {(maquina) && <Machine turnos={st.turnosUltimaHora} limite={s.turnosHora} onClose={() => setMaquina(false)} />}
        </div>
      )}

      {ed.tool.tipo === 'ligar' && (
        <div data-ui className="pointer-events-none absolute left-0 top-3 z-10 flex justify-center" style={{ right: margem }} role="status">
          <div className="of-vidro pointer-events-auto flex h-11 items-center gap-3 rounded-full pl-4 pr-1.5 text-sm font-medium">
            <NewIcon que="ligar" />{ed.tool.de ? `Agora clique na sala que vai se ligar a ${spacesOf(ed.draft!).find((x) => x.id === (ed.tool as { de?: string }).de)?.nome}` : ed.tool.feita ? `${ed.tool.feita} ligadas. Clique em outra sala para ligar mais` : 'Clique na primeira sala'}
            <Button size="sm" variant={ed.tool.feita ? 'primary' : 'light'} onClick={() => ed.setTool({ tipo: 'mover' })}>{ed.tool.feita ? 'Pronto' : 'Cancelar'}</Button>
          </div>
        </div>
      )}

      {/* O que está acontecendo no andar */}
      {!ed.ativo && !replay && (cena?.texto || daily || st.torneio || sala || s.pausado || st.fluxos.length > 0 || st.juntos.length > 0) && (
        <div data-ui className="pointer-events-none @container absolute left-[245px] top-3 z-10 flex flex-col items-center gap-2" style={{ right: margem + 12 }}>
          {cena?.texto && <div role="status" className="of-vidro pop pointer-events-auto flex h-11 max-w-full items-center gap-2.5 rounded-full pl-2 pr-4 text-sm"><MaestroMark size={28} rege /><strong className="font-semibold">Maestro</strong><span className="truncate text-text-secondary">{cena.texto}</span></div>}
          {s.pausado && <Faixa icone={<Pause />} titulo="Trabalho novo pausado"><Button size="sm" variant="light" onClick={() => ajusta({ pausado: false })}>Retomar</Button></Faixa>}
          {daily && <Faixa icone={<Coffee />} titulo={daily.titulo ? `Daily · ${daily.titulo}` : 'Daily'}>{vez && <span className="flex min-w-0 items-center gap-2 text-sm text-text-secondary"><Who a={porChave.get(vez.agente)} size={24} /><span className="truncate"><strong className="font-semibold text-text">{nome(vez.agente)}</strong>{vez.remoto && ' (da mesa)'}: {vez.texto}</span></span>}</Faixa>}
          {sala && <Faixa icone={<MessagesSquare />} titulo={sala.titulo}><span className="truncate text-sm text-text-muted">{sala.falando ? `${nome(sala.falando)} está falando` : 'Em andamento'}</span><Button size="sm" variant="light" onClick={() => nav.go('conversas', { sala: sala.id })}>Entrar</Button></Faixa>}
          {st.juntos.map((j) => <Faixa key={j.projetoId} icone={<TriangleAlert className="text-warning!" />} titulo={`${projects.find((p) => p.id === j.projetoId)?.nome ?? 'Projeto'}: ${j.n} trabalhos ao mesmo tempo`}><span className="truncate text-sm text-text-muted" title="Conversas e agendamentos não entram na fila do projeto.">Podem mexer nos mesmos arquivos</span></Faixa>)}
          {st.torneio && <Cup />}
          {st.fluxos.slice(-FAIXAS_FLUXO).map((f) => <FlowStrip key={f.chatId} f={f} onOpen={() => abreFluxo(f.chatId)} onConversa={() => abreConversa(f.chatId)} />)}
          {st.fluxos.length > FAIXAS_FLUXO && <button onClick={() => setPop({ tipo: 'workflows' })} className="of-vidro pointer-events-auto rounded-full px-3 py-1.5 text-xs text-text-muted hover:text-text">Mais {st.fluxos.length - FAIXAS_FLUXO} em andamento</button>}
        </div>
      )}

      {/* Barra de baixo */}
      {!replay && (
        <div data-ui className="pointer-events-none absolute bottom-3 left-0 z-10 flex justify-center" style={{ right: margem }}>
          <div className="of-vidro pointer-events-auto flex h-11 items-center gap-0.5 rounded-full px-1.5">
            <Dock nome="Virar à esquerda (Q)" onClick={() => stage.current?.turn(-1)}><RotateCcw /></Dock>
            <Compass onFace={(a) => stage.current?.face(a)} />
            <Dock nome="Virar à direita (E)" onClick={() => stage.current?.turn(1)}><RotateCw /></Dock>
            <Frente flat={flat} onClick={deFrente} />
            <Dock nome="Ver de cima (P)" on={flat} onClick={planta}><Square /></Dock>
            <Sep />
            <Dock nome="Afastar (-)" onClick={() => stage.current?.zoom(0.8)}><Minus /></Dock>
            <button title="Ver tudo (0)" onClick={() => stage.current?.fit()} className="w-11 text-center text-xs tabular-nums text-text-muted hover:text-text"><Zoom /></button>
            <Dock nome="Aproximar (+)" onClick={() => stage.current?.zoom(1.25)}><Plus /></Dock>
            <Dock nome="Ver tudo (0)" onClick={() => stage.current?.fit()}><Maximize /></Dock>
            {!ed.ativo && <>
              <Sep />
              {/* Com a ficha aberta sobra menos largura: ficam a câmera e o Editar. */}
              {!margem && <>
              <Dock nome={s.som.ligado ? 'Desligar o som' : 'Ligar o som'} on={s.som.ligado} onClick={() => ajusta({ som: { ...s.som, ligado: !s.som.ligado } })}>{s.som.ligado ? <Volume2 /> : <VolumeX />}</Dock>
              <Dock nome={s.calmo ? 'Sair do modo calmo' : 'Modo calmo: todos nas mesas'} on={s.calmo} onClick={() => ajusta({ calmo: !s.calmo })}><Coffee /></Dock>
              <Dock extra nome="Quadro" on={pop?.tipo === 'quadro'} onClick={() => setPop((p) => (p?.tipo === 'quadro' ? undefined : { tipo: 'quadro' }))}><Columns3 /></Dock>
              <Dock extra nome="Workflows" on={pop?.tipo === 'workflows'} onClick={() => setPop((p) => (p?.tipo === 'workflows' ? undefined : { tipo: 'workflows' }))}><Workflow /></Dock>
              <Dock extra nome="Daily de todas as equipes" on={pop?.tipo === 'daily'} onClick={() => setPop((p) => (p?.tipo === 'daily' ? undefined : { tipo: 'daily', mesa: centralTable(layout)?.id }))}><Megaphone /></Dock>
              <Dock extra nome="Agenda" on={pop?.tipo === 'agenda'} onClick={() => setPop((p) => (p?.tipo === 'agenda' ? undefined : { tipo: 'agenda' }))}><AlarmClock /></Dock>
              {!s.calmo && <Dock extra nome="Começar um torneio" onClick={() => void window.cardume.officeTournament().catch(() => {})}><Trophy /></Dock>}
              <Dock nome="Rever o dia" onClick={() => setReplayDia(today())}><History /></Dock>
              <Dock extra nome="Uso do computador" on={maquina} onClick={() => setMaquina((v) => !v)}><Cpu /></Dock>
              <Dock nome="Atalhos (?)" onClick={() => setAjuda(true)}><HelpCircle /></Dock>
              </>}
              {!(escolhido && larga) && <button onClick={() => { seleciona(undefined); ed.start(layout); }} className="ml-1 flex h-8 items-center gap-1.5 rounded-full bg-light px-3 text-xs font-semibold text-light-fg hover:bg-white [&_svg]:size-3.5"><PencilRuler />Editar</button>}
            </>}
          </div>
        </div>
      )}
      {replayDia && <ReplayBar r={replay} onClose={() => setReplayDia(undefined)} />}

      {pop && !ed.ativo && !replay && <OfficePopup key={`${pop.tipo}|${pop.espaco}|${pop.mesa}`} pop={pop} layout={layout} margem={margem} onClose={fechaPop} onPop={setPop} onPrevia={setPrevia} onConversa={abreConversa} />}
      {ed.ativo ? <EditorPanel ed={ed} onDone={conclui} onCancel={descarta} /> : escolhido && <AgentCard key={escolhido.chave} a={escolhido} largura={ficha} larga={larga} onLarga={alarga} abrir={abrir?.agente === escolhido.chave ? abrir : undefined} onClose={() => seleciona(undefined)} />}
      {!vivos.length && !ed.ativo && (
        <div data-ui className="of-vidro absolute left-1/2 top-1/2 z-10 w-[340px] -translate-x-1/2 -translate-y-1/2 rounded-xl p-5 text-center"><h2 className="text-lg font-semibold">O escritório está vazio</h2><p className="mt-1 text-sm text-text-muted">Cada agente das suas pastas ganha uma mesa aqui.</p><Button variant="light" className="mt-4 rounded-full" onClick={() => nav.openTab('agentes')}><Plus />Criar um agente</Button></div>
      )}
      <Shortcuts open={ajuda} onOpenChange={setAjuda} />
    </div>
    </OfficePopCtx.Provider>
  );
}
/** Trilhos no chão e faixas no alto: mais que isso, a planta vira um mapa de metrô. O resto fica no popup. */
const MAX_TRILHOS = 4, FAIXAS_FLUXO = 2;
/** Largura da ficha do agente. */
const FICHA = { normal: 420, larga: 680 };
function Dock({ nome, on, extra, onClick, children }: { nome: string; on?: boolean; /** Some na janela estreita: dá para chegar por outro caminho. */ extra?: boolean; onClick: () => void; children: ReactNode }) {
  return <button title={nome} aria-label={nome} aria-pressed={on} onClick={onClick} className={cn('flex size-8 items-center justify-center rounded-full transition-colors [&_svg]:size-4', extra && 'max-[1180px]:hidden', on ? 'bg-accent/30 text-accent-text' : 'text-text-muted hover:bg-white/10 hover:text-text')}>{children}</button>;
}
const Zoom = () => <>{useZoom()}%</>;
function Frente({ flat, onClick }: { flat: boolean; onClick: () => void }) {
  const on = useAng() === 0 && !flat;
  return <button aria-pressed={on} title="Ver de frente (V)" onClick={onClick} className={cn('mx-0.5 flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors [&_svg]:size-4', on ? 'bg-accent/30 text-accent-text' : 'text-text-muted hover:bg-white/10 hover:text-text')}><Presentation />Frente</button>;
}
/** Bússola da câmera: o ponteiro mostra de que lado se olha. Arrastar em volta gira; clicar num lado vai para ele. */
function Compass({ onFace }: { onFace: (a: number) => void }) {
  const ang = useAng();
  const mira = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
    if (Math.hypot(dx, dy) > 4) onFace((Math.round(Math.atan2(dx, dy) * (180 / Math.PI) / 15) * 15 + 360) % 360);
  };
  const lado = { 0: 'de frente', 90: 'do lado direito', 180: 'de costas', 270: 'do lado esquerdo' }[ang] ?? `${ang}°`;
  return (
    <button aria-label={`Câmera ${lado}. Arraste para girar`} title={`Câmera ${lado}. Arraste para girar (ou use o botão direito na planta)`} className="flex size-9 cursor-pointer touch-none items-center justify-center rounded-full hover:bg-white/10"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); mira(e); }} onPointerMove={(e) => { if (e.buttons & 1) mira(e); }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFace(0); } }}>
      <svg width="30" height="30" viewBox="-15 -15 30 30">
        <circle r="13" fill="#0006" stroke="#ffffff2e" />
        {Array.from({ length: 8 }, (_, i) => <line key={i} y1={i % 2 ? 10.5 : 9} y2="12" stroke={i === 0 ? '#a585ff' : '#ffffff66'} strokeWidth={i % 2 ? 1 : 1.8} strokeLinecap="round" transform={`rotate(${-i * 45})`} />)}
        <g transform={`rotate(${-ang})`}><path d="M0 7.5L-3.8 0H3.8Z" fill="#a585ff" /><circle r="2.6" fill="#f0f0f0" /></g>
      </svg>
    </button>
  );
}
const Sep = () => <span aria-hidden className="mx-1 h-5 w-px bg-white/10" />;
function Faixa({ icone, titulo, children }: { icone: ReactNode; titulo: string; children?: ReactNode }) {
  return <div className="of-vidro fade-up pointer-events-auto flex h-11 max-w-full items-center gap-3 rounded-full pl-3.5 pr-2.5 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-accent-text">{icone}<strong className="shrink-0 text-sm font-semibold">{titulo}</strong>{children}</div>;
}

function Cup() {
  const { st, porChave, nome } = useOffice();
  const t = st?.torneio;
  if (!t) return null;
  const p = t.partidas.find((x) => !x.vencedor && x.a && x.b);
  const lado = (k?: AgentKey) => k && <span className="flex items-center gap-1.5 text-sm"><Who a={porChave.get(k)} size={26} />{nome(k)}</span>;
  return (
    <Faixa icone={<Trophy />} titulo={t.jogo === 'dardos' ? 'Torneio de dardos' : 'Torneio de pingue-pongue'}>
      {t.campeao ? <span className="flex items-center gap-2 text-sm">{lado(t.campeao)}<span className="text-[#ffd23f]">venceu</span></span>
        : p ? <span className="flex items-center gap-2">{lado(p.a)}<strong className="rounded-md bg-black/30 px-2 text-md tabular-nums">{p.pontosA} × {p.pontosB}</strong>{lado(p.b)}</span> : <span className="text-sm text-text-muted">Próxima partida…</span>}
    </Faixa>
  );
}

/** Processador e memória deste computador, com um traço dos últimos dois minutos. */
function Machine({ turnos, limite, onClose }: { turnos: number; limite: number; onClose: () => void }) {
  const [h, setH] = useState<OfficeMetrics[]>([]);
  useEffect(() => {
    let vivo = true;
    const le = () => { if (!document.hidden) void window.cardume.officeMetrics().then((m) => { if (vivo) setH((l) => [...l.slice(-59), m]); }).catch(() => {}); };
    le();
    const t = setInterval(le, 2000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  const m = h.at(-1);
  const gb = (b: number) => (b / 1024 ** 3).toFixed(1).replace('.', ',');
  const linha = (f: (x: OfficeMetrics) => number) => h.map((x, i) => `${(i / Math.max(1, 59)) * 196},${34 - Math.min(100, f(x)) * 0.32}`).join(' ');
  return (
    <div className="of-vidro fade-up pointer-events-auto rounded-xl p-3">
      <div className="flex items-center gap-2 text-sm font-semibold"><Activity className="size-4 text-accent-text" />Este computador<button title="Fechar" onClick={onClose} className="ml-auto text-text-muted hover:text-text"><X className="size-3.5" /></button></div>
      {m && <>
        <svg viewBox="0 0 196 36" className="mt-2 w-full rounded bg-black/25"><polyline points={linha((x) => x.cpu)} fill="none" stroke="#a585ff" strokeWidth="1.6" /><polyline points={linha((x) => (x.memoria / x.memoriaTotal) * 100)} fill="none" stroke="#17b3a3" strokeWidth="1.6" /></svg>
        <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-1 text-xs [&_dd]:text-right [&_dd]:tabular-nums"><dt className="flex items-center gap-1.5 text-text-muted"><i className="size-2 rounded-full bg-[#a585ff]" />Processador</dt><dd>{Math.round(m.cpu)}%</dd><dt className="flex items-center gap-1.5 text-text-muted"><i className="size-2 rounded-full bg-[#17b3a3]" />Memória</dt><dd>{gb(m.memoria)} de {gb(m.memoriaTotal)} GB</dd><dt className="text-text-muted">Turnos do quadro</dt><dd>{turnos} de {limite}/h</dd></dl>
      </>}
    </div>
  );
}

function ReplayBar({ r, onClose }: { r?: ReturnType<typeof useReplay>; onClose: () => void }) {
  const cor: Record<string, string> = { inicio: '#a585ff', ok: '#31cf76', erro: '#fd2f3b', espera: '#ff9412' };
  return (
    <div data-ui className="absolute inset-x-0 bottom-3 z-10 flex justify-center px-[180px] max-[1100px]:px-3">
      <div className="of-vidro flex h-14 w-full max-w-[760px] items-center gap-3 rounded-full px-3">
        {!r ? <span className="flex-1 text-center text-sm text-text-muted">Lendo o diário…</span> : !r.eventos.length ? <span className="flex-1 text-center text-sm text-text-muted">Nada aconteceu neste dia.</span> : <>
          <Button size="round" variant="light" title={r.tocando ? 'Pausar' : 'Tocar'} onClick={() => r.set(r.t >= r.ate ? { t: r.de, tocando: true } : { tocando: !r.tocando })}>{r.tocando ? <Pause /> : <Play />}</Button>
          <span className="text-sm font-semibold tabular-nums">{new Date(r.t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
          <span className="relative flex-1">
            <span aria-hidden className="absolute inset-x-0 -top-2 h-1.5">{r.eventos.filter((e) => cor[e.tipo]).slice(-400).map((e) => <i key={e.id} className="absolute h-1.5 w-px" style={{ left: `${((e.em - r.de) / Math.max(1, r.ate - r.de)) * 100}%`, background: cor[e.tipo] }} />)}</span>
            <input aria-label="Hora do dia" type="range" min={r.de} max={r.ate} step={1000} value={r.t} onChange={(e) => r.set({ t: Number(e.target.value), tocando: false })} className="block h-1 w-full cursor-pointer accent-[var(--accent)]" />
          </span>
          <button title="Velocidade" onClick={() => r.set({ vel: r.vel === 60 ? 300 : r.vel === 300 ? 900 : 60 })} className="w-12 rounded-full bg-white/10 py-1 text-xs font-semibold tabular-nums hover:bg-white/15">{r.vel}×</button>
        </>}
        <Button size="round" variant="ghost" title="Voltar ao agora" onClick={onClose}><X /></Button>
      </div>
    </div>
  );
}

function Shortcuts({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const lista = (t: string, l: [string, string][]) => <section><h3 className="mb-1.5 text-xs font-medium text-text-muted">{t}</h3><dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-sm">{l.map(([a, b]) => [<dt key={a} className="text-text-secondary">{a}</dt>, <dd key={b}><kbd className="rounded border border-border-strong bg-surface px-1.5 py-0.5 font-sans text-xs text-text-muted">{b}</kbd></dd>])}</dl></section>;
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Atalhos do escritório">
      <div className="grid grid-cols-2 gap-8">
        {lista('Câmera', [['Virar', 'Q  E'], ['Girar livre', 'botão direito'], ['Ver de frente', 'V'], ['Zoom', '+  -  roda'], ['Ver tudo', '0'], ['Ver de cima', 'P'], ['Mover', 'arrastar'], ['Fechar a ficha', 'Esc'], ['Recolher a lista', 'Ctrl + B']])}
        {lista('Edição da planta', [['Girar', 'R'], ['Mover um quadrado', 'setas'], ['Escolher vários', 'Shift + arrastar'], ['Duplicar', 'Ctrl + D'], ['Copiar e colar', 'Ctrl + C  V'], ['Tirar', 'Del'], ['Desfazer e refazer', 'Ctrl + Z  Y']])}
      </div>
      <p className="mt-5 text-sm text-text-muted">Clique nos móveis: o quadro branco mostra as tarefas da sala, o painel as equipes dela, a mesa a daily e o relógio a agenda. A TV revê o dia e a estante abre as skills. A mesa da daily geral se escolhe em Editar, clicando nela.</p>
    </Dialog>
  );
}
