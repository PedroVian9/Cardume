import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  AlarmClock, Brain, Building2, DoorOpen, FileText, FolderCheck, Globe, Heart, ListChecks, MessageCircleQuestion, MessageSquare, Moon, Move, PenLine, Plus, Search, ShieldQuestion, Sparkle, Terminal, TriangleAlert, Trophy, Users, Workflow, Wrench,
} from 'lucide-react';
import { ACTIVITY_LABEL, type AgentKey, type DailyLive, type OfficeActivity, type OfficeDay, type OfficeEvent, type OfficeSettings, type Tournament } from '../../../../shared/office';
import { footprint, FURNITURE, isDesk, isTable, itemPoint, MAX_SPACES, roomsOf, spaceAt, spacesOf, type FurnitureId, type OfficeItem, type OfficeLayout, type Rect, type Space } from '../../../../shared/office-layout';
import { originShift, passages, SIDES, type Side } from '../../../../shared/office-spaces';
import type { MaestroAction } from '../../../../shared/office-maestro';
import { Batuta, BatutaChao } from './Batuta';
import { depthOf, normAngle, outline, project, stageBounds, unproject, viewAt, WALL, zIndex, type View } from '@/lib/office-iso';
import { statusText, STATUS_COLOR, useOfficeEvent, type OfficeAgent } from '@/lib/office';
import { play } from '@/lib/office-sound';
import { cn } from '@/lib/utils';
import type { FaceState } from '../ui/face';
import { AgentFace } from '../ui/face';
import { DressedFace, moveOf, PetSprite } from './Bot';
import { areaDaCena, areaDoMovel, montaCena, mudou, movelEm, pintaCena, tapa, type Cena, type Movel } from './cena';
import { CAIXA, Crew, DOING_LABEL, type Scene } from './crew';
import type { Editor, Grip, NewSpace } from './editor';
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from '../ui/menu';
import { Overlay, Vivos } from './Scene';
import { CAIXA_CARRO, doTrilho, FLOW_COR, type Trilho } from './trilho';

export const ACT_COLOR: Record<OfficeActivity, string> = {
  pensando: '#a585ff', comando: '#31cf76', arquivo: '#5aa9ff', lendo: '#8fd3ff', busca: '#ffd23f', web: '#17b3a3', plano: '#ff9ac1', delegando: '#ff9a3d', ferramenta: '#c0a6ff', escrevendo: '#f0f0f0',
};
const ACT_ICON: Record<OfficeActivity, ReactNode> = {
  pensando: <Brain />, comando: <Terminal />, arquivo: <PenLine />, lendo: <FileText />, busca: <Search />, web: <Globe />, plano: <ListChecks />, delegando: <Users />, ferramenta: <Wrench />, escrevendo: <PenLine />,
};
export const faceState = (a: OfficeAgent, dorme = true): FaceState =>
  (a.live.estado === 'esperando' ? 'notify' : a.live.estado === 'trabalhando' ? 'working' : a.live.estado === 'falhou' ? 'failed' : dorme && a.live.humor === 'dormindo' ? 'asleep' : 'idle');

export interface StageHandle {
  focus: (k: AgentKey) => void;
  /** Aproxima de um escritório. */
  focusSpace: (id: string) => void;
  fit: () => void;
  /** Vira 45 graus por vez (90 vista de cima). */
  turn: (n: number) => void;
  /** Vai para um ângulo: 0 é de frente. */
  face: (ang: number) => void;
  zoom: (f: number) => void;
  /** A sala no meio da tela, se a pessoa chegou perto. */
  look: () => string | undefined;
}
interface Link { de: AgentKey; para: AgentKey; cor: string }
interface Fx { id: number; tipo: 'confete' | 'grande' | 'voa' | 'solta'; k: AgentKey; para?: AgentKey; icone?: ReactNode; texto?: string; cor?: string }

interface Props {
  layout: OfficeLayout;
  agentes: OfficeAgent[];
  ajustes: OfficeSettings;
  /** Quanto falta para o agendamento de cada um, só quando está perto. */
  horas: Record<AgentKey, string>;
  daily?: DailyLive;
  torneio?: Tournament;
  reunidos: AgentKey[];
  links: Link[];
  /** Workflows em andamento: o trilho no chão e o carrinho com o trabalho. */
  trilhos: Trilho[];
  /** Quem recebe o trabalho em seguida e a cor do workflow. */
  proximos: Record<AgentKey, string>;
  onFlow: (chatId: string) => void;
  /** O que cada um diz agora (daily, reunião, fim da resposta). */
  falas: Record<AgentKey, string>;
  dia: OfficeDay;
  luz: number;
  bolo: boolean;
  jornal: boolean;
  flat: boolean;
  selecionado?: AgentKey;
  onSelect: (k?: AgentKey) => void;
  onOpenChat: (chatId: string) => void;
  onFurniture: (i: OfficeItem) => void;
  onPaper: () => void;
  editor: Editor;
  /** O que o Maestro acabou de fazer. */
  maestro?: MaestroAction;
  /** Replay: sem festa nem sons dos acontecimentos de verdade. */
  replay?: boolean;
  /** Espaço ocupado por painéis à direita. */
  margem: number;
  /** Espaço do placar, à esquerda: de frente, de lado e de cima a planta não fica atrás dele. */
  placar: number;
  onZoom?: (z: number) => void;
  onAngle?: (ang: number) => void;
}

/** Pixels do canvas do cenário, no máximo. */
const MAX_PIXELS = 14e6;
const CAIXA_BICHO: Rect = { x: -22, y: -36, w: 44, h: 44 };

const reduz = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const Stage = memo(forwardRef<StageHandle, Props>(function Stage(p, ref) {
  const { layout: salvo, agentes, ajustes, editor } = p;
  const layout = editor.draft ?? salvo;
  const [ang, setAng] = useState(() => normAngle(Number(localStorage.getItem('cardume:escritorio:angulo') ?? 45) || 0));
  const angRef = useRef(ang);
  const view = useMemo(() => viewAt(ang, p.flat, layout.largura, layout.altura), [ang, p.flat, layout.largura, layout.altura]);
  const espacos = spacesOf(layout);
  const box = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const placas = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  /** Tamanho da área da planta, para não medir a página a cada quadro. */
  const tam = useRef({ w: 0, h: 0 });
  /** O que está pintado no canvas: a parte do mundo, os pixels por unidade e se já não vale. */
  const pintado = useRef<{ r: Rect; k: number; sujo: boolean; nitido?: ReturnType<typeof setTimeout> }>({ r: { x: 0, y: 0, w: 0, h: 0 }, k: 1, sujo: true });
  const cenario = useRef<Cena>(undefined as unknown as Cena);
  const cam = useRef({ x: 0, y: 0, z: 1, tx: 0, ty: 0, tz: 1 });
  const crew = useRef<Crew>(undefined as unknown as Crew);
  crew.current ??= new Crew();
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const viewRef = useRef(view);
  viewRef.current = view;
  const margem = useRef(p.margem);
  margem.current = p.margem;
  const bordaRef = useRef({ placar: 0, folga: 0 });
  bordaRef.current = { placar: p.placar, folga: editor.gizmos ? 90 : 40 };
  const calmo = ajustes.calmo || reduz();
  const [, bate] = useState(0);
  const [fx, setFx] = useState<Fx[]>([]);
  const [festa, setFesta] = useState<Record<AgentKey, number>>({});
  /** Móveis clicados há pouco, dando um pulinho: quando começou. */
  const pulos = useRef(new Map<string, number>());
  const [bordas, setBordas] = useState<{ k: AgentKey; x: number; y: number }[]>([]);
  const [panning, setPanning] = useState(false);

  // ------------------------------------------------------------------ câmera
  /** Pinta no canvas a parte à vista com uma folga em volta: mover a câmera dentro dela só desloca a imagem pronta. */
  const cenografia = useCallback((rapido = false) => {
    const el = tela.current, cena = cenario.current, { w, h } = tam.current;
    if (!el || !cena || !w || !h) return;
    const c = cam.current, area = areaDaCena(cena.view);
    const folga = rapido ? 0.05 : 0.4;
    const vw = w / c.z, vh = h / c.z;
    const x = Math.max(area.x, -c.x / c.z - vw * folga), y = Math.max(area.y, -c.y / c.z - vh * folga);
    const x1 = Math.min(area.x + area.w, (w - c.x) / c.z + vw * folga), y1 = Math.min(area.y + area.h, (h - c.y) / c.z + vh * folga);
    const p = pintado.current;
    clearTimeout(p.nitido);
    p.nitido = undefined;
    if (x1 <= x || y1 <= y) { p.r = { x, y, w: 0, h: 0 }; p.k = c.z; p.sujo = false; return; }
    const k = Math.min(c.z * (window.devicePixelRatio || 1), Math.sqrt(MAX_PIXELS / ((x1 - x) * (y1 - y))));
    // Tamanhos em blocos: o canvas não é realocado a cada grau da volta.
    const cw = Math.ceil(((x1 - x) * k) / 256) * 256, ch = Math.ceil(((y1 - y) * k) / 256) * 256;
    if (el.width !== cw || el.height !== ch) { el.width = cw; el.height = ch; }
    p.r = { x, y, w: cw / k, h: ch / k };
    p.k = k;
    p.sujo = false;
    pintaCena(el.getContext('2d')!, cena, p.r, k, rapido, crew.current.salto);
    el.style.transform = `translate(${x}px,${y}px) scale(${1 / k})`;
  }, []);
  /** Repinta só uma parte do que já está no canvas. */
  const retoca = useCallback((partes: Rect[]) => {
    const g = tela.current?.getContext('2d'), { r, k } = pintado.current;
    if (g && r.w) for (const p of partes) pintaCena(g, cenario.current, r, k, false, crew.current.salto, p);
  }, []);
  const vars = useRef({ inv: '', placa: '' });
  /** Zoom em andamento: bonecos e placas são só esticados, e voltam a ficar nítidos quando ele para. */
  const esticando = useRef<ReturnType<typeof setTimeout>>(undefined);
  const zAntes = useRef(1);
  /** Última vez que a vista mudou: o bicho espera a câmera parar para andar. */
  const mexeuEm = useRef(0);
  const paint = useCallback(() => {
    const c = cam.current;
    const w = world.current, pl = placas.current;
    if (!w || !pl) return;
    mexeuEm.current = performance.now();
    w.style.transform = `translate3d(${c.x.toFixed(2)}px,${c.y.toFixed(2)}px,0) scale(${c.z.toFixed(4)})`;
    if (Math.abs(c.z / zAntes.current - 1) > 0.0005) {
      zAntes.current = c.z;
      if (esticando.current) clearTimeout(esticando.current); else w.toggleAttribute('data-zoom', true);
      esticando.current = setTimeout(() => {
        esticando.current = undefined;
        const el = world.current, k = Math.min(3, pintado.current.k);
        if (!el) return;
        el.toggleAttribute('data-zoom', false);
        // A camada guarda a nitidez de quando nasceu: solta por dois quadros e ela é refeita no zoom de agora.
        el.style.willChange = 'auto';
        requestAnimationFrame(() => requestAnimationFrame(() => { el.style.willChange = 'transform'; }));
        if (Math.abs(crew.current.k / k - 1) > 0.02) { crew.current.k = k; crew.current.repinta(); }
      }, 160);
    }
    const inv = Math.min(1.9, Math.max(0.62, 1 / c.z)).toFixed(3);
    // As placas das salas continuam legíveis com a planta inteira na tela.
    const placa = Math.min(4.4, Math.max(0.62, 0.95 / c.z)).toFixed(3);
    if (inv !== vars.current.inv) pl.style.setProperty('--inv', vars.current.inv = inv);
    if (placa !== vars.current.placa) pl.style.setProperty('--placa', vars.current.placa = placa);
    // De longe, só quem precisa de você, fala ou está escolhido mostra a placa inteira.
    pl.toggleAttribute('data-longe', c.z < 0.5);
    // A folga acabou: pinta em volta da câmera. Só mudou o zoom: fica nítido quando ele para.
    const p = pintado.current, cena = cenario.current;
    if (p.sujo || !cena) return;
    const a = areaDaCena(cena.view), { w: W, h: H } = tam.current, e = 1;
    const cobre = Math.max(a.x, -c.x / c.z) >= p.r.x - e && Math.max(a.y, -c.y / c.z) >= p.r.y - e && Math.min(a.x + a.w, (W - c.x) / c.z) <= p.r.x + p.r.w + e && Math.min(a.y + a.h, (H - c.y) / c.z) <= p.r.y + p.r.h + e;
    const quer = c.z * (window.devicePixelRatio || 1);
    if (!cobre || quer / p.k > 2.5) cenografia();
    else if (Math.abs(quer / p.k - 1) > 0.03) { clearTimeout(p.nitido); p.nitido = setTimeout(() => { cenografia(); crew.current.k = Math.min(3, pintado.current.k); crew.current.repinta(); acorda.current(); }, 130); }
  }, [cenografia]);
  /** Liga o quadro a quadro: ele dorme quando nada se mexe. */
  const acorda = useRef<() => void>(() => {});
  const goto = useCallback((sx: number, sy: number, z: number, ja = false) => {
    const el = box.current;
    if (!el) return;
    const c = cam.current;
    const W = el.clientWidth - margem.current, H = el.clientHeight;
    c.tz = Math.min(3, Math.max(0.2, z));
    c.tx = W / 2 - sx * c.tz;
    c.ty = H / 2 - sy * c.tz;
    acorda.current();
    if (ja) { c.x = c.tx; c.y = c.ty; c.z = c.tz; paint(); }
    p.onZoom?.(c.tz);
  }, [paint]); // eslint-disable-line react-hooks/exhaustive-deps
  const fit = useCallback((ja = false) => {
    const el = box.current;
    if (!el) return;
    const b = stageBounds(viewRef.current);
    // Na diagonal os cantos ficam vazios e o placar não atrapalha.
    const { fi, flat } = viewRef.current;
    const esq = flat || Math.abs(fi - 45) > 15 || spacesOf(layoutRef.current).length > 1 ? bordaRef.current.placar : 0;
    const z = Math.min((el.clientWidth - margem.current - esq - bordaRef.current.folga) / b.w, (el.clientHeight - 120) / b.h, 1.7);
    goto(b.x + (b.w - esq / z) / 2, b.y + b.h / 2 + 14 / z, z, ja);
  }, [goto]);
  const zoomAt = useCallback((f: number, px?: number, py?: number) => {
    const el = box.current!;
    const c = cam.current;
    const mx = px ?? (el.clientWidth - margem.current) / 2, my = py ?? el.clientHeight / 2;
    const z = Math.min(3, Math.max(0.2, c.tz * f));
    c.tx = mx - ((mx - c.tx) / c.tz) * z;
    c.ty = my - ((my - c.ty) / c.tz) * z;
    c.tz = z;
    acorda.current();
    p.onZoom?.(z);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const livreRef = useRef(false);

  // Girar em volta do que está no meio da tela, passando por todos os graus do caminho.
  const giro = useRef<number>(undefined);
  /** Girando agora (animação ou arrasto): o cenário é pintado sem folga em volta. */
  const girando = useRef(false);
  const poeAngulo = useCallback((a: number) => {
    const n = normAngle(a, 1);
    if (n === angRef.current) return;
    angRef.current = n;
    mexeuEm.current = performance.now();
    setAng(n);
    onAngleRef.current?.(n);
  }, []);
  const onAngleRef = useRef(p.onAngle);
  onAngleRef.current = p.onAngle;
  const paraGiro = () => { if (giro.current) cancelAnimationFrame(giro.current); giro.current = undefined; };
  const gira = useCallback((alvo: number) => {
    paraGiro();
    girando.current = true;
    let antes = performance.now(), aqui = angRef.current;
    const passo = (agora: number) => {
      const falta = ((alvo - aqui + 540) % 360) - 180;
      const dt = Math.min(0.05, Math.max(0.004, (agora - antes) / 1000));
      antes = agora;
      const fim = viewRef.current.flat || reduz() || Math.abs(falta) < 0.6;
      aqui += fim ? falta : Math.sign(falta) * Math.min(Math.abs(falta), Math.max(Math.abs(falta) * (1 - Math.exp(-dt * 11)), dt * 30));
      if (!fim) { poeAngulo(aqui); giro.current = requestAnimationFrame(passo); return; }
      giro.current = undefined;
      girando.current = false;
      poeAngulo(alvo);
      localStorage.setItem('cardume:escritorio:angulo', String(normAngle(alvo)));
      // Parou: pinta com a folga e, se a pessoa não moveu a câmera, tudo cabe de novo.
      requestAnimationFrame(() => { cenografia(); crew.current.repinta(); if (!livreRef.current) fit(); });
    };
    giro.current = requestAnimationFrame(passo);
  }, [fit, poeAngulo, cenografia]);
  useEffect(() => { onAngleRef.current?.(angRef.current); return () => { paraGiro(); clearTimeout(pintado.current.nitido); clearTimeout(esticando.current); }; }, []);

  const foca = useCallback((id: string) => {
    const e = spacesOf(layoutRef.current).find((s) => s.id === id), el = box.current;
    if (!e || !el) return;
    const v = viewRef.current;
    const ps = [[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]].map(([x, y]) => project(v, x!, y!));
    const x0 = Math.min(...ps.map((q) => q[0])), x1 = Math.max(...ps.map((q) => q[0])), y0 = Math.min(...ps.map((q) => q[1])) - WALL * 38, y1 = Math.max(...ps.map((q) => q[1]));
    livreRef.current = true;
    const esq = bordaRef.current.placar;
    const z = Math.min((el.clientWidth - margem.current - esq - 60) / (x1 - x0), (el.clientHeight - 150) / (y1 - y0), 1.7);
    goto((x0 + x1) / 2 - esq / 2 / z, (y0 + y1) / 2 + 14 / z, z);
  }, [goto]);
  useImperativeHandle(ref, () => ({
    focusSpace: foca,
    focus: (k) => { const s = crew.current.screen(k); if (s) { livreRef.current = true; goto(s[0], s[1], Math.max(1.35, cam.current.tz)); } },
    fit: () => { livreRef.current = false; fit(); },
    turn: (n) => { const p = viewRef.current.flat ? 90 : 45; gira((n > 0 ? Math.floor(angRef.current / p) + 1 : Math.ceil(angRef.current / p) - 1) * p); },
    face: gira,
    zoom: (f) => { livreRef.current = true; zoomAt(f); },
    look: () => {
      if (!livreRef.current) return undefined;
      const c = cam.current, q = unproject(viewRef.current, ((tam.current.w - margem.current) / 2 - c.tx) / c.tz, (tam.current.h / 2 - c.ty) / c.tz);
      return spaceAt(layoutRef.current, q.x, q.y)?.id;
    },
  }), [fit, goto, zoomAt, gira, foca]);

  // Outro ângulo ou outra planta: o que estava no meio da tela continua no meio. Depois, se a pessoa não moveu a câmera, tudo cabe.
  useLayoutEffect(() => { const el = box.current!; tam.current = { w: el.clientWidth, h: el.clientHeight }; }, []);
  const cenaAntes = useRef<{ view: View; layout: OfficeLayout } | undefined>(undefined);
  useLayoutEffect(() => {
    const a = cenaAntes.current;
    cenaAntes.current = { view, layout };
    if (!a || a.view.flat !== view.flat) { fit(true); return; }
    if (a.view === view && a.layout === layout) return;
    const el = box.current!;
    const c = cam.current;
    const q = unproject(a.view, ((el.clientWidth - margem.current) / 2 - c.tx) / c.tz, (el.clientHeight / 2 - c.ty) / c.tz);
    const d = originShift(layout, a.layout);
    const [sx, sy] = project(view, q.x + (d?.dx ?? 0), q.y + (d?.dy ?? 0));
    goto(sx, sy, c.tz, true);
    if (!livreRef.current && !giro.current && (a.view.w !== view.w || a.view.h !== view.h)) fit();
  }, [view, layout, fit, goto]);
  useEffect(() => { if (!livreRef.current) fit(); }, [p.margem, p.placar, fit]);
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => { tam.current = { w: el.clientWidth, h: el.clientHeight }; if (pintado.current.sujo) cenografia(); if (!livreRef.current) fit(true); else paint(); });
    ro.observe(el);
    // O React registra `wheel` como passivo: aqui precisa segurar a rolagem.
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      livreRef.current = true;
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0014), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => { ro.disconnect(); el.removeEventListener('wheel', wheel); };
  }, [fit, zoomAt, paint, cenografia]);

  // ------------------------------------------------------------------ equipe
  const cena: Scene = { agentes, ajustes, daily: p.daily, torneio: p.torneio, reunidos: p.reunidos, proximos: Object.keys(p.proximos), pausado: editor.ativo };
  const cenaRef = useRef(cena);
  cenaRef.current = cena;
  useEffect(() => { crew.current.setQuiet(calmo || editor.ativo); }, [calmo, editor.ativo]);
  useEffect(() => { crew.current.direct(cenaRef.current); }, [agentes, ajustes, p.daily, p.torneio, p.reunidos, p.proximos, layout, editor.ativo]);
  useEffect(() => {
    let quadro = 0;
    crew.current.onChange = () => { quadro ||= requestAnimationFrame(() => { quadro = 0; bate((n) => n + 1); }); };
    const t = setInterval(() => { if (document.hidden) return; crew.current.direct(cenaRef.current); if (pet.current.ate < performance.now()) acorda.current(); }, 1000);
    return () => { clearInterval(t); cancelAnimationFrame(quadro); };
  }, []);

  const pega = useRef<{ id: number; x: number; y: number; cx: number; cy: number; moveu: boolean; edita: boolean; /** Ângulo de partida: botão direito gira. */ ang?: number } | null>(null);

  // ------------------------------------------------------------------ bicho
  const petEl = useRef<HTMLDivElement>(null);
  const petTapa = useRef<HTMLCanvasElement>(null);
  const petOnde = useRef('');
  const petCena = useRef<Cena>(undefined);
  const pet = useRef({ x: NaN, y: 0, path: [] as { x: number; y: number }[], ate: 0, dorme: false, vira: 1, passo: 0 });
  const [petModo, setPetModo] = useState<'anda' | 'para' | 'dorme'>('para');
  const [carinho, setCarinho] = useState(0);
  const [carinhoOn, setCarinhoOn] = useState(false);
  useEffect(() => {
    if (!carinho) return;
    setCarinhoOn(true);
    const t = setTimeout(() => setCarinhoOn(false), 2000);
    return () => clearTimeout(t);
  }, [carinho]);
  const temPet = ajustes.vida && ajustes.pet.tipo !== 'nenhum';
  /** Põe o bicho no lugar dele na vista de agora. */
  const pintaPet = useCallback((espera = false) => {
    const b = pet.current, el = petEl.current, c = crew.current;
    if (!el || !c.view || Number.isNaN(b.x)) return;
    c.pet = b;
    const [sx, sy] = project(c.view, b.x, b.y);
    const z = zIndex(depthOf(c.view, b.x, b.y)) + 4;
    const anda = b.path.length > 0 && !espera, pe = Math.floor(b.passo / 0.13) % 2 === 1;
    // Parado, não toca na página: gravar o mesmo lugar fazia a planta ser montada de novo a cada quadro.
    const onde = `${sx.toFixed(1)}|${sy.toFixed(1)}|${z}|${b.vira}|${c.k}|${anda}|${pe}`;
    if (onde === petOnde.current && cenario.current === petCena.current) return;
    petOnde.current = onde;
    petCena.current = cenario.current;
    el.style.transform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0)`;
    el.style.zIndex = String(z);
    (el.firstElementChild as HTMLElement).style.transform = `scaleX(${b.vira})`;
    // Andando, ele tem uma camada só dele e troca as patas; parado, faz parte da planta.
    el.toggleAttribute('data-anda', anda);
    el.toggleAttribute('data-pe', pe);
    if (petTapa.current && cenario.current) tapa(petTapa.current, cenario.current, sx, sy, z, c.k, CAIXA_BICHO, c.salto);
  }, []);
  const passoPet = useCallback((dt: number, agora: number) => {
    const b = pet.current, c = crew.current;
    if (!petEl.current || !c.view) return;
    if (Number.isNaN(b.x)) { const f = c.randomFree(); b.x = f.x; b.y = f.y; }
    // Com a vista mudando ele para onde está, e segue o caminho quando a câmera sossega.
    if (girando.current || (pega.current?.moveu && !pega.current.edita) || agora - mexeuEm.current < 250) { pintaPet(true); return; }
    if (b.path.length) {
      b.passo += dt;
      let falta = dt * 1.7;
      while (falta > 0 && b.path.length) {
        const q = b.path[0]!;
        const d = Math.hypot(q.x - b.x, q.y - b.y);
        const antes = project(c.view, b.x, b.y)[0];
        if (d <= falta) { b.x = q.x; b.y = q.y; falta -= d; b.path.shift(); } else { b.x += ((q.x - b.x) / d) * falta; b.y += ((q.y - b.y) / d) * falta; falta = 0; }
        const dx = project(c.view, b.x, b.y)[0] - antes;
        if (Math.abs(dx) > 0.01) b.vira = dx > 0 ? 1 : -1;
      }
      if (!b.path.length) { b.ate = agora + 5000 + Math.random() * 12_000; setPetModo(b.dorme ? 'dorme' : 'para'); if (b.dorme) b.ate += 25_000; }
    } else if (agora > b.ate && !calmo && !cenaRef.current.pausado) {
      const s = cenaRef.current;
      const cama = layoutRef.current.itens.find((i) => i.tipo === 'cama-pet');
      const fav = s.ajustes.pet.favorito && c.actors.get(s.ajustes.pet.favorito);
      b.dorme = !!cama && Math.random() < 0.25;
      const alvo = b.dorme ? itemPoint(cama!, 0.5, 0.5) : fav && Math.random() < 0.55 ? { x: fav.x + 0.7, y: fav.y + 0.4 } : c.randomFree();
      b.path = c.route(b, alvo) ?? [];
      b.ate = agora + 4000;
      if (b.path.length) setPetModo('anda');
    }
    pintaPet();
  }, [calmo, pintaPet]);
  useEffect(() => { pet.current.path = []; pet.current.x = NaN; }, [layout.largura, layout.altura]);

  // ------------------------------------------------------------------ quadro a quadro
  const linhas = useRef(new Map<string, SVGPathElement>());
  const pintaLinhas = useCallback(() => {
    for (const [k, el] of linhas.current) {
      const [de, para] = k.split('\n') as [string, string];
      const a = crew.current.screen(de), b = crew.current.screen(para);
      el.setAttribute('d', a && b ? `M${a[0]} ${a[1]}Q${(a[0] + b[0]) / 2} ${Math.min(a[1], b[1]) - 46} ${b[0]} ${b[1]}` : '');
    }
  }, []);
  const passoPetRef = useRef(passoPet);
  passoPetRef.current = passoPet;
  useEffect(() => {
    let id = 0;
    let antes = 0;
    let conta = 0;
    let vida = 1;
    const quadro = (agora: number) => {
      const dt = antes ? Math.min(0.08, (agora - antes) / 1000) : 0.016;
      antes = agora;
      const c = cam.current;
      let mexe = pulos.current.size > 0;
      if (mexe) {
        const ids = [...pulos.current.keys()];
        // Uma altura só por quadro: a mesa, o que dela cobre o boneco e quem está sentado nela sobem juntos.
        const salto = new Map<string, number>();
        for (const [k, t] of pulos.current) if (agora - t > 380) pulos.current.delete(k); else salto.set(k, -8 * Math.sin((Math.max(0, agora - t) / 380) * Math.PI));
        crew.current.salto = salto;
        const partes = ids.map((k) => { const a = areaDoMovel(k, cenario.current); return { x: a.x, y: a.y - 9, w: a.w, h: a.h + 9 }; });
        retoca(partes);
        crew.current.repintaEm(partes);
        petOnde.current = '';
        pintaPet(agora - mexeuEm.current < 250);
      }
      if (Math.abs(c.tx - c.x) + Math.abs(c.ty - c.y) > 0.3 || Math.abs(c.tz - c.z) > 0.0005) {
        const k = 1 - Math.exp(-dt * 14);
        c.x += (c.tx - c.x) * k; c.y += (c.ty - c.y) * k; c.z += (c.tz - c.z) * k;
        mexe = true;
        paint();
      }
      // Quem anda não passa de 60 quadros por segundo, mesmo numa tela mais rápida; a câmera usa todos.
      vida += dt;
      if (vida > 0.0145) { crew.current.step(Math.min(0.08, vida)); passoPetRef.current(Math.min(0.08, vida), agora); vida = 0; }
      if (crew.current.moving()) mexe = true;
      if (pet.current.path.length) mexe = true;
      if (mexe || !conta) pintaLinhas();
      // Quem espera por você fora da tela vira uma seta na borda.
      if (++conta % 20 === 0 || !mexe) {
        const W = tam.current.w - margem.current, H = tam.current.h;
        const fora = cenaRef.current.pausado ? [] : cenaRef.current.agentes.filter((a) => a.live.espera).flatMap((a) => {
          const s = crew.current.screen(a.chave);
          if (!s) return [];
          const x = s[0] * c.z + c.x, y = s[1] * c.z + c.y;
          return x > 0 && y > 0 && x < W && y < H ? [] : [{ k: a.chave, x: Math.round(Math.min(W - 34, Math.max(34, x))), y: Math.round(Math.min(H - 90, Math.max(34, y))) }];
        });
        setBordas((v) => (JSON.stringify(v) === JSON.stringify(fora) ? v : fora));
      }
      // Nada se mexe: dorme até a câmera, alguém ou o bicho andar.
      if (mexe) id = requestAnimationFrame(quadro); else { id = 0; antes = 0; conta = 0; vida = 1; }
    };
    const liga = () => { id ||= requestAnimationFrame(quadro); };
    acorda.current = crew.current.acorda = liga;
    liga();
    return () => { cancelAnimationFrame(id); acorda.current = () => {}; crew.current.acorda = () => {}; };
  }, [paint, retoca, pintaLinhas, pintaPet]);
  // Estado novo: as linhas entre os agentes e as setas da borda se atualizam.
  useEffect(() => { acorda.current(); });

  // ------------------------------------------------------------------ acontecimentos
  const seq = useRef(0);
  const solta = (f: Omit<Fx, 'id'>, ms = 2200) => {
    const id = ++seq.current;
    setFx((l) => [...l.slice(-14), { ...f, id }]);
    setTimeout(() => setFx((l) => l.filter((x) => x.id !== id)), ms);
  };
  const comemora = (k: AgentKey) => { setFesta((m) => ({ ...m, [k]: (m[k] ?? 0) + 1 })); setTimeout(() => setFesta(({ [k]: _x, ...m }) => m), 2000); };
  useOfficeEvent((e: OfficeEvent) => {
    if (p.replay || editor.ativo || !ajustes.vida) return;
    const k = e.agente;
    const festeja = ajustes.comemoracoes && !calmo;
    if (e.tipo === 'ok' && k) { play('pronto'); if (festeja) { comemora(k); solta({ tipo: 'confete', k }); } } else if (e.tipo === 'erro' && k) { play('erro'); if (ajustes.reacoes) solta({ tipo: 'solta', k, icone: <TriangleAlert />, cor: '#ff6069' }); } else if (e.tipo === 'espera') play('chamado');
    else if (e.tipo === 'agenda' && k && ajustes.despertador) { play('sino'); solta({ tipo: 'solta', k, icone: <AlarmClock />, cor: '#ffd23f', texto: e.titulo }, 3200); } else if ((e.tipo === 'entrega' || e.tipo === 'pedido' || e.tipo === 'revisao') && k && e.para && ajustes.entregas) { play('papel'); // Num workflow quem leva é o carrinho.
      if (!calmo && !(e.tipo === 'entrega' && trilhos.some((t) => t.estado === 'rodando' && doTrilho(t).includes(k) && doTrilho(t).includes(e.para!)))) solta({ tipo: 'voa', k, para: e.para }, 1700); } else if (e.tipo === 'tarefa' && k) { if (ajustes.reacoes) solta({ tipo: 'solta', k, icone: <Sparkle />, cor: '#a585ff', texto: `+${e.n ?? 0} XP` }, 2600); } else if (e.tipo === 'projeto') { play('festa'); if (festeja) agentes.filter((a) => a.live.estado === 'livre').forEach((a) => comemora(a.chave)); if (festeja && k) solta({ tipo: 'grande', k }, 3000); } else if (e.tipo === 'torcida' && k) { play('palmas'); if (festeja) comemora(k); solta({ tipo: 'solta', k, icone: <Heart fill="currentColor" />, cor: '#ff6f91' }); } else if (e.tipo === 'daily' || e.tipo === 'reuniao') play('sino');
    else if (e.tipo === 'workflow' && k) {
      // Todo mundo que participou comemora junto.
      const t = p.trilhos.find((x) => x.nome === e.titulo && x.estado === 'pronto');
      play('festa');
      solta({ tipo: 'solta', k, icone: <Workflow />, cor: t?.cor ?? '#a585ff', texto: 'Workflow pronto' }, 3200);
      if (festeja) { solta({ tipo: 'grande', k }, 3000); for (const q of new Set(t ? doTrilho(t) : [k])) comemora(q); }
    }
    else if (e.tipo === 'torneio' && k) { play('festa'); solta({ tipo: 'solta', k, icone: <Trophy />, cor: '#ffd23f' }, 3200); if (festeja) { comemora(k); solta({ tipo: 'grande', k }, 3000); } }
  });

  // ------------------------------------------------------------------ ponteiro
  const tile = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    const c = cam.current;
    const q = unproject(viewRef.current, (e.clientX - r.left - c.x) / c.z, (e.clientY - r.top - c.y) / c.z);
    return { x: Math.floor(q.x), y: Math.floor(q.y) };
  };
  const movelSob = (e: { clientX: number; clientY: number }): OfficeItem | undefined => {
    const r = box.current!.getBoundingClientRect(), c = cam.current, g = tela.current?.getContext('2d');
    if (!g || !cenario.current) return undefined;
    const x = (e.clientX - r.left - c.x) / c.z, y = (e.clientY - r.top - c.y) / c.z;
    return movelEm(g, cenario.current, x, y, unproject(viewRef.current, x, y), editor.ativo);
  };
  /** O móvel embaixo do cursor: o nome dele na dica e a mãozinha. */
  const passa = useRef({ quadro: 0, x: 0, y: 0, alvo: null as EventTarget | null });
  const olha = useRef(() => {});
  olha.current = () => {
    passa.current.quadro = 0;
    const el = box.current;
    if (!el || pega.current) return;
    const livre = !(passa.current.alvo as Element | null)?.closest?.('[data-ui],[data-bot]') && (!editor.ativo || editor.tool.tipo === 'mover');
    const i = livre ? movelSob({ clientX: passa.current.x, clientY: passa.current.y }) : undefined;
    const a = i?.agente ? porChave.get(i.agente) : undefined;
    const dica = !i || editor.ativo ? '' : a ? `${a.titulo} · ${statusText(a)}` : isTable(i.tipo) ? (i.central ? 'Mesa central: daily de todas as equipes' : `${FURNITURE[i.tipo].nome}: daily`) : FURNITURE[i.tipo].nome;
    if (el.title !== dica) el.title = dica;
    el.style.cursor = i ? (editor.ativo ? 'move' : 'pointer') : '';
  };
  const alcaDown = useRef<Grip | undefined>(undefined);
  const onDown = (e: React.PointerEvent) => {
    const alca = alcaDown.current;
    alcaDown.current = undefined;
    if ((e.target as Element).closest('[data-ui]')) return;
    if (alca && e.button === 0) editor.grab(alca, tile(e));
    const edita = editor.ativo && e.button === 0 && (!!alca || editor.down(tile(e), movelSob(e), e));
    pega.current = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: cam.current.tx, cy: cam.current.ty, moveu: false, edita, ...(e.button === 2 ? { ang: angRef.current } : {}) };
    if (edita) box.current!.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (editor.ativo) editor.move(tile(e));
    const g = pega.current;
    if (!g) { Object.assign(passa.current, { x: e.clientX, y: e.clientY, alvo: e.target }); passa.current.quadro ||= requestAnimationFrame(() => olha.current()); }
    if (!g || g.edita) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.moveu && Math.hypot(dx, dy) > 5) { g.moveu = true; setPanning(true); box.current!.style.cursor = ''; box.current!.title = ''; if (g.ang === undefined) livreRef.current = true; box.current!.setPointerCapture(g.id); }
    if (g.moveu && g.ang !== undefined) { paraGiro(); girando.current = true; poeAngulo(g.ang - dx * 0.55); return; }
    if (g.moveu) { const c = cam.current; c.tx = c.x = g.cx + dx; c.ty = c.y = g.cy + dy; paint(); }
  };
  const suprime = useRef(false);
  const onUp = () => {
    const g = pega.current;
    pega.current = null;
    if (g?.edita) editor.up();
    setPanning(false);
    suprime.current = !!g && (g.moveu || g.edita);
    // Soltou no meio do caminho: assenta no ângulo mais perto (e enquadra tudo, se a câmera não foi movida).
    if (g?.moveu && g.ang !== undefined) gira(normAngle(angRef.current));
    setTimeout(() => { suprime.current = false; }, 0);
  };
  const clicaMovel = useCallback((i: OfficeItem) => {
    if (suprime.current) return;
    if (!reduz()) { pulos.current.set(i.id, performance.now()); acorda.current(); }
    play(SOM[i.tipo] ?? 'clique');
    onFurnitureRef.current(i);
  }, []);
  const onFurnitureRef = useRef(p.onFurniture);
  onFurnitureRef.current = p.onFurniture;
  const onSelectRef = useRef(p.onSelect), onOpenChatRef = useRef(p.onOpenChat);
  onSelectRef.current = p.onSelect; onOpenChatRef.current = p.onOpenChat;
  const escolhe = useCallback((k: AgentKey) => { if (!suprime.current) { play('clique'); onSelectRef.current(k); } }, []);
  const abreChat = useCallback((id: string) => onOpenChatRef.current(id), []);
  const onFlowRef = useRef(p.onFlow);
  onFlowRef.current = p.onFlow;
  const abreFluxo = useCallback((id: string) => { play('papel'); onFlowRef.current(id); }, []);

  // ------------------------------------------------------------------ o que cada móvel mostra
  const porChave = useMemo(() => new Map(agentes.map((a) => [a.chave, a])), [agentes]);
  const usando = new Set<string>();
  for (const a of crew.current.actors.values()) if (a.chegou && a.dest) { const m = /^[us]:(.+):\d+$/.exec(a.dest.key); if (m) usando.add(m[1]!); }
  const times = useMemo(() => layout.itens.flatMap((i) => {
    const e = i.agente ? porChave.get(i.agente)?.equipe : undefined;
    return e ? [{ cor: e.cor, ...footprint(i) }] : [];
  }), [layout, porChave]);
  // Mesma lista, mesmas cores: o piso não é redesenhado a cada estado novo.
  const timesKey = JSON.stringify(times);
  const timesFixos = useMemo(() => times, [timesKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const itens = editor.cena?.itens ?? layout.itens;
  const equipes = useMemo(() => new Map(agentes.flatMap((a) => (a.equipe ? [[a.equipe.id, a.equipe.cor] as const] : []))), [agentes]);
  const noite = 1 - p.luz;
  const reuniao = !!(p.reunidos.length || p.daily), canal = TV[Math.floor(Date.now() / 60_000) % TV.length];
  const moveis: Movel[] = itens.map((i) => {
    const a = i.agente ? porChave.get(i.agente) : undefined;
    return {
      item: i, tela: a ? telaDe(a) : i.tipo === 'mesa-reuniao' && reuniao ? '#a585ff' : i.tipo === 'tv' ? canal : undefined,
      equipe: a?.equipe?.cor ?? (i.equipe ? equipes.get(i.equipe) : undefined), ligado: usando.has(i.id),
      ...(editor.ativo ? { escolhido: editor.sel.has(i.id), ruim: editor.cena?.ruins.has(i.id) } : {}),
    };
  });
  for (const f of editor.fantasmas) moveis.push({ item: f.item, fantasma: true, ruim: f.ruim });
  // O cenário só é montado e pintado de novo quando algo nele muda.
  const moveisKey = moveis.map((m) => `${m.tela ?? ''},${m.equipe ?? ''},${m.ligado ? 1 : ''}${m.escolhido ? 'e' : ''}${m.ruim ? 'r' : ''}${m.fantasma ? `f${m.item.x},${m.item.y},${m.item.rot},${m.item.tipo},${m.item.cor},${m.item.modelo}` : ''}`).join('|');
  const moveisFixos = useMemo(() => moveis, [itens, moveisKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const trilhos = editor.ativo ? SEM_TRILHOS : p.trilhos;
  const cenaAgora = useMemo(() => montaCena({ trilhos, layout, view, times: timesFixos, moveis: moveisFixos, dia: p.dia, luz: p.luz, tempo: ajustes.tempo, grade: editor.ativo }), [trilhos, layout, view, timesFixos, moveisFixos, p.dia, p.luz, ajustes.tempo, editor.ativo]);
  const pintada = useRef<Cena>(undefined);
  if (cenario.current !== cenaAgora) { cenario.current = cenaAgora; pintado.current.sujo = true; }
  useLayoutEffect(() => {
    // Só mudou a tela de uma mesa ou um móvel em uso: repinta o pedaço dele.
    const partes = pintada.current && pintado.current.r.w ? mudou(pintada.current, cenaAgora) : undefined;
    pintada.current = cenaAgora;
    if (partes) { pintado.current.sujo = false; retoca(partes); } else cenografia(girando.current);
    crew.current.cena = cenaAgora;
    crew.current.k = Math.min(3, pintado.current.k);
    crew.current.setLayout(layout, view);
    // Tudo o que está no chão muda de lugar no mesmo quadro em que o chão gira.
    pintaPet(girando.current);
    pintaLinhas();
    acorda.current();
  }, [cenaAgora, layout, view, cenografia, retoca, pintaPet, pintaLinhas]);
  // Depois do cenário: o carrinho usa a vista e a planta novas.
  const trilhosEm = useRef(layout);
  useLayoutEffect(() => { crew.current.carros.manda(trilhos, calmo || trilhosEm.current !== layout); trilhosEm.current = layout; }, [trilhos, layout, calmo]);
  const brilhos = useMemo(() => itens.flatMap((i) => {
    if (i.tipo === 'luminaria') return [{ id: i.id, cor: i.cor ?? '#f3d9a4', r: 150, f: 0.16 + noite * 0.28, ...ponto(view, i, 0.5, 0.5, 1.2) }];
    if (i.tipo === 'fliperama' || i.tipo === 'maquina') return [{ id: i.id, cor: i.cor ?? '#7c4dff', r: 90, f: 0.1 + noite * 0.22, ...ponto(view, i, 0.5, 0.9, 0.8) }];
    const a = isDesk(i.tipo) && i.agente ? porChave.get(i.agente) : undefined;
    return a && a.live.estado !== 'livre' ? [{ id: i.id, cor: telaDe(a)!, r: 110, f: 0.14 + noite * 0.2, ...ponto(view, i, 1, 1.1, 0.7) }] : [];
  }), [itens, view, noite, porChave]);
  let ajudaResta = ajustes.ajudantes && !calmo ? ajustes.maxAjudantes : 0;
  const mesaCopa = itens.find((i) => i.tipo === 'mesa-alta') ?? itens.find((i) => i.tipo === 'mesa-centro') ?? itens.find((i) => i.tipo === 'bancada');
  const recepcao = itens.find((i) => i.tipo === 'recepcao');
  const limites = stageBounds(view);

  return (
    <div ref={box} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={editor.leave}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        if (suprime.current || (e.target as Element).closest('[data-ui],[data-bot]')) return;
        const movel = editor.ativo ? undefined : movelSob(e);
        if (movel) clicaMovel(movel);
        else if (!editor.ativo) p.onSelect(undefined);
        else if (editor.gizmos && editor.tool.tipo === 'mover') { const q = tile(e); const s = spaceAt(layout, q.x, q.y); if (s) editor.setEspaco(s.id); }
      }}
      className={cn('of-palco relative min-h-0 flex-1 touch-none overflow-hidden', panning ? 'cursor-grabbing' : editor.ativo && editor.tool.tipo !== 'mover' ? 'cursor-crosshair' : 'cursor-grab')}
      style={{ '--ceu': noite > 0.5 ? '#231b45' : '#2a2550' } as CSSProperties}>
      <div ref={world} className="absolute left-0 top-0" style={{ transformOrigin: '0 0', willChange: 'transform' }}>
        <canvas ref={tela} aria-hidden className="pointer-events-none absolute left-0 top-0" style={{ transformOrigin: '0 0' }} />
        {!calmo && <Vivos paredes={cenaAgora.paredes} view={view} dia={p.dia} tempo={ajustes.tempo} />}
        {editor.drag?.tipo === 'area' && <AreaBox view={view} a={editor.drag.de} b={editor.drag.ate} />}
        {brilhos.map((b) => <span key={b.id} aria-hidden className="pointer-events-none absolute rounded-full" style={{ left: b.x - b.r, top: b.y - b.r * 0.72, width: b.r * 2, height: b.r * 1.44, zIndex: 60_000, opacity: b.f, background: `radial-gradient(closest-side, ${b.cor}, transparent)` }} />)}

        {/* Copa: rosquinhas na sexta, bolo quando um projeto termina; jornal na recepção. */}
        {!editor.ativo && mesaCopa && (p.dia.rosquinhas || p.bolo) && <Treat at={tampo(view, mesaCopa)} bolo={p.bolo} />}
        {!editor.ativo && recepcao && p.jornal && (
          <button data-ui title="Ler o jornal de hoje" onClick={p.onPaper} className="absolute" style={{ ...pos(ponto(view, recepcao, 1.15, 0.5, 0.64)), zIndex: zIndex(prof(view, recepcao)) + 60 }}>
            <svg width="26" height="20" viewBox="0 0 26 20" className="of-boia -translate-x-1/2 -translate-y-3"><path d="M2 8L15 2L25 8L12 15Z" fill="#f2efe6" /><path d="M2 8V10L12 17V15ZM12 17V15L25 8V10Z" fill="#c9c4b4" /><path d="M7 8L15 4.4M9 9.4L17 5.6M11 10.8L19 7" stroke="#6a665a" strokeWidth="1" /></svg>
          </button>
        )}

        {temPet && !editor.ativo && (
          <div ref={petEl} className="absolute left-0 top-0">
            <button data-ui title={`${ajustes.pet.nome || 'Bicho'} (clique para fazer carinho)`} className="absolute -left-[17px] -top-[30px]"
              onClick={() => { play('bicho'); setPetModo('para'); pet.current.path = []; pet.current.ate = performance.now() + 3500; setCarinho((n) => n + 1); }}>
              <PetSprite tipo={ajustes.pet.tipo as Exclude<typeof ajustes.pet.tipo, 'nenhum'>} dormindo={petModo === 'dorme'} andando={petModo === 'anda' && !calmo} />
              {carinhoOn && <span key={carinho} className="of-solta absolute left-1/2 top-0 text-[#ff6f91]"><Heart className="size-3.5" fill="currentColor" /></span>}
            </button>
            <canvas ref={petTapa} aria-hidden className="pointer-events-none absolute" style={{ left: CAIXA_BICHO.x, top: CAIXA_BICHO.y, width: CAIXA_BICHO.w, height: CAIXA_BICHO.h, display: 'none' }} />
          </div>
        )}

        <BatutaChao view={view} layout={layout} acao={p.maestro} />
        {ajustes.linhas && !editor.ativo && (
          <Overlay view={view} z={70_000}>
            {p.links.map((l) => (
              <path key={`${l.de}>${l.para}`} ref={(el) => { const k = `${l.de}\n${l.para}`; if (el) linhas.current.set(k, el); else linhas.current.delete(k); }}
                fill="none" stroke={l.cor} strokeWidth="2" strokeLinecap="round" strokeDasharray="2 7" opacity=".85" className={calmo ? undefined : 'of-corre'} />
            ))}
          </Overlay>
        )}

        {trilhos.map((t) => !t.previa && <Carrinho key={t.id} t={t} crew={crew.current} calmo={calmo} onAbre={abreFluxo} />)}
        {agentes.map((a) => {
          const mostra = Math.min(a.live.ajudantes.length, 4, ajudaResta);
          ajudaResta -= mostra;
          return (
            <Body key={a.chave} a={a} crew={crew.current} apagado={editor.ativo} selecionado={p.selecionado === a.chave} ajudantes={mostra} festa={festa[a.chave]} calmo={calmo} humores={ajustes.humores} onPick={escolhe} />
          );
        })}
        {/* Noite: um véu azulado por cima da cena e por baixo das placas, que continuam legíveis. */}
        <div aria-hidden className="pointer-events-none absolute transition-opacity duration-1000" style={{ left: limites.x - 4000, top: limites.y - 4000, width: limites.w + 8000, height: limites.h + 8000, zIndex: 78_000, background: '#0e0c2b', opacity: noite * 0.24 }} />
        {/* Placas, alças e efeitos: a parte que muda de tamanho com o zoom. */}
        <div ref={placas} className="absolute left-0 top-0" style={{ zIndex: 79_000 }}>
          {editor.gizmos && editor.espaco && <SpaceGizmo view={view} layout={layout} editor={editor} onGrip={(g) => { alcaDown.current = g; }} />}
          {editor.tool.tipo === 'ligar' && <LinkGuide view={view} layout={layout} editor={editor} />}
          {(espacos.length > 1 || editor.gizmos) && (editor.ativo ? espacos : roomsOf(layout)).map((e) => <SpaceSign key={e.id} e={e} view={view} on={editor.tool.tipo === 'ligar' ? editor.tool.de === e.id : editor.gizmos && editor.espaco?.id === e.id}
            onGrip={editor.gizmos ? () => { alcaDown.current = { id: e.id }; } : undefined} onClick={() => { if (editor.tool.tipo === 'ligar') editor.ligaEm(e.id); else if (!suprime.current) foca(e.id); }} liga={editor.tool.tipo === 'ligar'} />)}
          {!editor.ativo && agentes.map((a) => (
            <Tag key={a.chave} a={a} crew={crew.current} ajustes={ajustes} selecionado={p.selecionado === a.chave} fala={p.falas[a.chave]} hora={p.horas[a.chave]} proximo={p.proximos[a.chave]} fazendo={DOING_LABEL[crew.current.doing(a.chave) ?? 'mesa']} junto={['daily', 'reuniao'].includes(crew.current.doing(a.chave) ?? '')}
              onPick={escolhe} onOpenChat={abreChat} />
          ))}
          <Batuta view={view} layout={layout} acao={p.maestro} calmo={calmo} />
          {fx.map((f) => <Effect key={f.id} f={f} crew={crew.current} />)}
        </div>
      </div>

      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ boxShadow: 'inset 0 0 160px 30px rgba(8,6,18,.6)' }} />
      {bordas.map((b) => {
        const a = porChave.get(b.k);
        return a && (
          <button key={b.k} data-ui title={`${a.titulo}: ${statusText(a)}`} onClick={() => { const s = crew.current.screen(b.k); if (s) goto(s[0], s[1], cam.current.tz); }}
            className="pop absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center rounded-full border border-warning/60 bg-canvas/90 p-1 shadow-lg shadow-black/50" style={{ left: b.x, top: b.y }}>
            <DressedFace nome={a.nome} rosto={a.agente?.rosto} cor={a.agente?.cor} humor={a.agente?.humor} look={a.look} size={30} state="notify" />
          </button>
        );
      })}
      {(!p.margem || editor.ativo) && <Minimap layout={layout} view={view} crew={crew.current} agentes={agentes} cam={cam} box={box} margem={margem}
        onGo={(x, y) => { const [sx, sy] = project(viewRef.current, x, y); livreRef.current = true; goto(sx, sy, cam.current.tz); }} />}
    </div>
  );
}));

const SOM: Partial<Record<FurnitureId, Parameters<typeof play>[0]>> = {
  cafeteira: 'cafe', fliperama: 'jogo', 'pingue-pongue': 'jogo', dardos: 'dardo', aquario: 'agua', bebedouro: 'agua', geladeira: 'porta', microondas: 'sino', maquina: 'porta', cabine: 'porta', impressora: 'papel', estante: 'papel', mural: 'papel', quadro: 'papel', relogio: 'sino', 'cama-pet': 'bicho', tigela: 'bicho',
};
const SEM_TRILHOS: Trilho[] = [];
const TV = ['#3a2f7a', '#17567a', '#7a2f5a', '#2f6a4a'];
const telaDe = (a: OfficeAgent): string | undefined => (a.live.estado === 'livre' ? undefined : a.live.estado === 'trabalhando' ? ACT_COLOR[a.live.atividade ?? 'pensando'] : STATUS_COLOR[a.live.estado]);
function ponto(v: View, i: OfficeItem, x: number, y: number, z: number) { const q = itemPoint(i, x, y); const [sx, sy] = project(v, q.x, q.y, z); return { x: sx, y: sy }; }
const pos = (q: { x: number; y: number }): CSSProperties => ({ left: q.x, top: q.y });
const prof = (v: View, i: OfficeItem) => { const f = footprint(i); return depthOf(v, f.x + f.w / 2, f.y + f.h / 2); };
const tampo = (v: View, i: OfficeItem) => ({ ...ponto(v, i, FURNITURE[i.tipo].w / 2, FURNITURE[i.tipo].h / 2, i.tipo === 'mesa-centro' ? 0.28 : i.tipo === 'bancada' ? 0.56 : 0.66), z: zIndex(prof(v, i)) + 60 });

const Body = memo(function Body({ a, crew, apagado, selecionado, ajudantes, festa, calmo, humores, onPick }: { a: OfficeAgent; crew: Crew; apagado: boolean; selecionado: boolean; ajudantes: number; festa?: number; calmo: boolean; humores: boolean; onPick: (k: AgentKey) => void }) {
  const anexa = useCallback((el: HTMLDivElement | null) => crew.attach(a.chave, 'body', el), [crew, a.chave]);
  const anexaTapa = useCallback((el: HTMLCanvasElement | null) => crew.attach(a.chave, 'tapa', el), [crew, a.chave]);
  const nomes = a.live.ajudantes.map((h) => (h.tarefa ? `${h.nome}: ${h.tarefa}` : h.nome));
  return (
    <div ref={anexa} data-bot className={cn('absolute left-0 top-0', apagado && 'pointer-events-none opacity-35')}>
      <div className="relative">
        <button onClick={() => onPick(a.chave)} title={`${a.titulo} · ${statusText(a)}`} aria-label={`${a.titulo}: ${statusText(a)}`}
          className={cn('absolute -left-6 -top-[43px] block size-12 outline-none', festa && !calmo && `of-mv of-mv-${moveOf(a.look, a.nome)}`)}>
          <DressedFace nome={a.nome} rosto={a.agente?.rosto} cor={a.agente?.cor} humor={a.agente?.humor} look={a.look} size={48} state={faceState(a, humores)} live={!calmo && a.live.estado === 'trabalhando'} />
        </button>
      </div>
      <span aria-hidden className={cn('absolute -left-[17px] -top-[7px] -z-10 h-3 w-[34px] rounded-full', selecionado ? 'of-anel border-2 border-accent-text bg-accent/40' : 'bg-black/35 blur-[2px]')} />
      {ajudantes > 0 && (
        <span className="absolute left-3 top-[-14px] flex -space-x-1.5" title={nomes.join('\n')}>
          {a.live.ajudantes.slice(0, ajudantes).map((h) => <span key={h.id} className="of-boia inline-flex"><AgentFace name={h.nome} size={19} state="working" /></span>)}
          {a.live.ajudantes.length > ajudantes && <span className="rounded-full bg-black/70 px-1 text-[9px] font-semibold leading-4 text-text">+{a.live.ajudantes.length - ajudantes}</span>}
        </span>
      )}
      <canvas ref={anexaTapa} aria-hidden className="pointer-events-none absolute" style={{ left: CAIXA.x, top: CAIXA.y, width: CAIXA.w, height: CAIXA.h, display: 'none' }} />
    </div>
  );
});

const Tag = memo(function Tag({ a, crew, ajustes, selecionado, fala, hora, proximo, fazendo, junto, onPick, onOpenChat }: {
  a: OfficeAgent; crew: Crew; ajustes: OfficeSettings; selecionado: boolean; fala?: string; /** Agendamento perto de começar. */ hora?: string; /** Recebe o trabalho de um workflow em seguida: a cor dele. */ proximo?: string; fazendo?: string; /** Numa roda (daily, reunião): só quem fala mostra o nome, para as placas não se cobrirem. */ junto?: boolean; onPick: (k: AgentKey) => void; onOpenChat: (id: string) => void;
}) {
  const anexa = useCallback((el: HTMLDivElement | null) => crew.attach(a.chave, 'tag', el), [crew, a.chave]);
  const l = a.live;
  const at = l.atividade ?? 'pensando';
  return (
    <div ref={anexa} className="of-placa group/tag absolute left-0 top-0" style={{ zIndex: l.espera || a.respondeu ? 82_000 : selecionado || fala ? 81_000 : 80_000 }}>
      {/* O que pede a sua atenção continua legível com a planta inteira na tela. */}
      <div data-ui className="pointer-events-none absolute bottom-0 left-0 flex w-max flex-col items-center gap-1 *:pointer-events-auto" style={{ transform: `translateX(-50%) scale(var(${l.espera || a.respondeu ? '--placa' : '--inv'}))`, transformOrigin: '50% 100%' }}>
        {l.espera && ajustes.placas ? (
          <button onClick={() => onOpenChat(l.espera!.chatId)} title="Abrir a conversa" className="of-chama flex items-center gap-1.5 rounded-lg bg-warning py-1 pl-1.5 pr-2 text-xs font-semibold text-[#231300] shadow-lg shadow-black/40 [&_svg]:size-3.5">
            {l.espera.tipo === 'aprovacao' ? <ShieldQuestion /> : <MessageCircleQuestion />}{l.espera.tipo === 'aprovacao' ? 'Aprovar?' : 'Responder'}{l.espera.n > 1 && <span className="rounded-full bg-black/20 px-1.5">{l.espera.n}</span>}
          </button>
        ) : fala ? (
          <span className="pop max-w-[210px] rounded-xl rounded-bl-sm bg-light px-2.5 py-1.5 text-xs leading-4 text-light-fg shadow-lg shadow-black/40"><span className="line-clamp-3">{fala}</span></span>
        ) : l.estado === 'trabalhando' && ajustes.baloes !== 'nenhum' ? (
          <span className="flex items-center gap-1 rounded-full bg-[rgb(20_18_30/0.86)] px-1.5 py-1 text-[11px] font-medium leading-3 shadow-md shadow-black/40 [&_svg]:size-3" style={{ color: ACT_COLOR[at] }}>
            {ACT_ICON[at]}
            <span className={cn('text-text', !selecionado && 'max-w-0 overflow-hidden whitespace-nowrap transition-[max-width] duration-300 group-hover/tag:max-w-[160px]')}>{ACTIVITY_LABEL[at]}</span>
            {l.total ? <span className="tabular-nums text-text-muted">{l.feitas ?? 0}/{l.total}</span> : <span className="of-pontos flex gap-[2px]"><i /><i /><i /></span>}
            {l.rodando > 1 && <span className="whitespace-nowrap text-text">{l.rodando} trabalhos</span>}
            {!!l.fila && <span className="whitespace-nowrap" style={{ color: FLOW_COR.fila }}>+{l.fila} na fila</span>}
          </span>
        ) : a.respondeu ? (
          <button onClick={() => onOpenChat(a.respondeu!)} title={`Ler a resposta de ${a.titulo}`} className="pop flex items-center gap-1.5 rounded-lg bg-success py-1 pl-1.5 pr-2 text-xs font-semibold text-[#04220f] shadow-lg shadow-black/40 hover:brightness-110 [&_svg]:size-3.5"><MessageSquare />Respondeu</button>
        ) : proximo && l.estado === 'livre' ? <span className="pointer-events-none! flex items-center gap-1 rounded-full bg-[rgb(20_18_30/0.86)] px-1.5 py-1 text-[11px] font-medium leading-3 shadow-md shadow-black/40 [&_svg]:size-3" style={{ color: proximo }}><Workflow />É o próximo</span>
        : hora && l.estado !== 'falhou' ? <span className="pointer-events-none! flex items-center gap-1 rounded-full bg-[rgb(20_18_30/0.86)] px-1.5 py-1 text-[11px] font-medium leading-3 tabular-nums text-[#ffd23f] shadow-md shadow-black/40 [&_svg]:size-3"><AlarmClock />{hora}</span>
        : l.estado === 'falhou' ? <span className="rounded-full bg-danger/90 p-1 text-white [&_svg]:size-3"><TriangleAlert /></span>
          : ajustes.humores && l.humor === 'dormindo' ? <span className="of-boia flex items-center gap-0.5 text-[11px] font-bold text-[#b9c6ff] [&_svg]:size-3"><Moon fill="currentColor" />z z</span>
            : ajustes.humores && l.humor === 'aliviado' ? <span className="of-boia text-[#ffd23f] [&_svg]:size-3.5"><Sparkle fill="currentColor" /></span>
              : selecionado && fazendo ? <span className="rounded-full bg-[rgb(20_18_30/0.86)] px-2 py-1 text-[11px] font-medium leading-3 text-text-secondary">{fazendo}</span> : null}
        {ajustes.nomes && (
          <button onClick={() => onPick(a.chave)} className={cn(!selecionado && !fala && !l.espera && 'of-nome', junto && !fala && !selecionado && 'opacity-0 group-hover/tag:opacity-100', 'flex h-[19px] items-center gap-1 rounded-full px-1.5 text-[11px] font-semibold leading-none shadow-md shadow-black/30 transition-colors', selecionado ? 'bg-accent text-white' : 'bg-[rgb(20_18_30/0.78)] text-text-secondary hover:text-text')}>
            <span className="size-1.5 rounded-full" style={{ background: a.visitante ? '#8fd3ff' : l.estado === 'livre' ? '#31cf76' : STATUS_COLOR[l.estado] }} />
            <span className="max-w-[110px] truncate">{a.titulo}</span>
            {a.equipe && <span aria-hidden className="h-2 w-[3px] rounded-full" style={{ background: a.equipe.cor }} />}
          </button>
        )}
      </div>
    </div>
  );
});

/** O carrinho de uma execução: leva a pasta do trabalho de mesa em mesa. Clicar abre os passos. */
const Carrinho = memo(function Carrinho({ t, crew, calmo, onAbre }: { t: Trilho; crew: Crew; calmo: boolean; onAbre: (id: string) => void }) {
  const anexa = useCallback((el: HTMLDivElement | null) => crew.carros.attach(t.id, 'el', el), [crew, t.id]);
  const anexaTapa = useCallback((el: HTMLCanvasElement | null) => crew.carros.attach(t.id, 'tapa', el), [crew, t.id]);
  const aviso = t.estado === 'esperando' ? { cor: FLOW_COR.espera, d: 'M-2.2-1.6C-2.2-4.6 2.2-4.6 2.2-1.7C2.2 0 0 0 0 1.6M0 4V4.1' } : t.estado === 'erro' ? { cor: FLOW_COR.erro, d: 'M0-4V.8M0 3.8V3.9' } : t.estado === 'pronto' ? { cor: FLOW_COR.feito, d: 'M-3.2.2L-.8 2.6L3.4-2.4' } : undefined;
  return (
    <div ref={anexa} className="absolute left-0 top-0" style={{ display: 'none' }}>
      <span aria-hidden className="absolute -left-[17px] -top-[6px] h-3 w-[34px] rounded-full bg-black/40 blur-[2px]" />
      <button data-ui onClick={() => onAbre(t.id)} aria-label={`Workflow ${t.nome}, passo ${t.atual + 1} de ${t.total}`} title={t.porque ? `${t.titulo}: ${t.porque}` : `${t.titulo} · passo ${t.atual + 1} de ${t.total}`} className="absolute -left-[22px] -top-[42px]">
        <svg width="44" height="46" viewBox="-22 -42 44 46" className="block">
          <g style={{ transform: 'scaleX(var(--vira, 1))' }}>
            <path d="M-14-9L-18-25H-21" fill="none" stroke="#c9ced8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M-15-14H16L13-6H-13Z" fill={t.cor} /><path d="M-15-14H16L15.2-11.8H-14.4Z" fill="#fff" opacity=".45" />
            <circle cx="-8" cy="-3" r="3.4" fill="#17141f" stroke="#c9ced8" strokeWidth="1.5" /><circle cx="9" cy="-3" r="3.4" fill="#17141f" stroke="#c9ced8" strokeWidth="1.5" />
          </g>
          <g className={calmo || t.fila || t.estado !== 'rodando' ? undefined : 'of-boia'}><path d="M-10-31H-3L-1-28.5H11V-15H-10Z" fill="#c98d17" /><path d="M-7-33H8V-18H-7Z" fill="#f5f1e6" /><path d="M-4-29.5H5M-4-26.5H3" stroke="#a8a294" strokeWidth="1.4" /><path d="M-12-24.5H12L10.5-14H-10.5Z" fill="#efb428" /></g>
          {t.fila && <g transform="translate(10 -33)"><rect x="-10.5" y="-7.5" width="21" height="15" rx="7.5" fill={FLOW_COR.fila} stroke="#17141f" strokeWidth="1.8" /><text y="3.8" textAnchor="middle" fontSize="10.5" fontWeight="800" fill="#10131f">{t.fila}º</text></g>}
          {aviso && <g transform="translate(12 -32)"><circle r="8.2" fill={aviso.cor} stroke="#17141f" strokeWidth="1.8" /><path d={aviso.d} fill="none" stroke="#17141f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></g>}
        </svg>
      </button>
      <canvas ref={anexaTapa} aria-hidden className="pointer-events-none absolute" style={{ left: CAIXA_CARRO.x, top: CAIXA_CARRO.y, width: CAIXA_CARRO.w, height: CAIXA_CARRO.h, display: 'none' }} />
    </div>
  );
});

function Effect({ f, crew }: { f: Fx; crew: Crew }) {
  const [de] = useState(() => crew.screen(f.k));
  const [para] = useState(() => (f.para ? crew.screen(f.para) : undefined));
  if (!de) return null;
  if (f.tipo === 'voa') {
    return para ? (
      <span aria-hidden className="of-voa pointer-events-none absolute z-[90000]" style={{ left: de[0], top: de[1], '--dx': `${para[0] - de[0]}px`, '--dy': `${para[1] - de[1]}px` } as CSSProperties}>
        <span className="of-arco flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-lg bg-[#efb428] text-[#3a2600] shadow-lg shadow-black/50 [&_svg]:size-4"><FolderCheck /></span>
      </span>
    ) : null;
  }
  if (f.tipo === 'solta') return <span aria-hidden className="of-solta pointer-events-none absolute z-[90000] flex items-center gap-1 whitespace-nowrap text-sm font-bold drop-shadow-lg [&_svg]:size-5" style={{ left: de[0], top: de[1] - 34, color: f.cor }}>{f.icone}{f.texto}</span>;
  const n = f.tipo === 'grande' ? 60 : 24;
  return (
    <span aria-hidden className="pointer-events-none absolute z-[90000]" style={{ left: de[0], top: de[1] - 12 }}>
      {Array.from({ length: n }, (_, i) => {
        const ang = (i / n) * Math.PI * 2 + (i % 3);
        const r = (f.tipo === 'grande' ? 90 : 42) + ((i * 37) % 46);
        return <i key={i} className="of-confete absolute h-[7px] w-[4px] rounded-[1px]" style={{ background: ['#a585ff', '#ffd23f', '#31cf76', '#ff6f91', '#5aa9ff'][i % 5], '--cx': `${Math.cos(ang) * r}px`, '--cy': `${Math.sin(ang) * r * 0.7 - 46}px`, '--cr': `${(i * 83) % 720}deg`, animationDelay: `${(i % 6) * 18}ms` } as CSSProperties} />;
      })}
    </span>
  );
}

function Treat({ at, bolo }: { at: { x: number; y: number; z: number }; bolo: boolean }) {
  return (
    <span title={bolo ? 'Bolo: um projeto terminou hoje' : 'Sexta é dia de rosquinha'} className="absolute" style={{ left: at.x, top: at.y, zIndex: at.z }}>
      {bolo ? (
        <svg width="30" height="30" viewBox="0 0 30 30" className="-translate-x-1/2 -translate-y-6"><ellipse cx="15" cy="25" rx="13" ry="4" fill="#c9ced8" /><path d="M5 15V23C5 27 25 27 25 23V15Z" fill="#c77a4a" /><path d="M5 18C8 21 11 17 15 20C19 17 22 21 25 18V14H5Z" fill="#ffd9e6" /><ellipse cx="15" cy="14" rx="10" ry="3.6" fill="#fff1f6" /><path d="M15 13V6" stroke="#a585ff" strokeWidth="2.4" strokeLinecap="round" /><path d="M15 1C17 3 17 5 15 6C13 5 13 3 15 1Z" fill="#ffb02e" /></svg>
      ) : (
        <svg width="32" height="22" viewBox="0 0 32 22" className="-translate-x-1/2 -translate-y-4"><path d="M2 10L16 3L30 10L16 18Z" fill="#f2c9d8" /><path d="M2 10V13L16 21V18ZM16 21V18L30 10V13Z" fill="#c98aa4" />{[[11, 9, '#ff7eb0'], [17, 7, '#8a5a3f'], [16, 12.6, '#ffd23f'], [22, 10, '#a585ff']].map(([x, y, c]) => <g key={String(x)}><ellipse cx={x} cy={y} rx="3.4" ry="2.3" fill={c as string} /><ellipse cx={x} cy={y} rx="1" ry=".7" fill="#6a3a4a" /></g>)}</svg>
      )}
    </span>
  );
}

function AreaBox({ view, a, b }: { view: View; a: { x: number; y: number }; b: { x: number; y: number } }) {
  const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), x1 = Math.max(a.x, b.x) + 1, y1 = Math.max(a.y, b.y) + 1;
  return <Overlay view={view} z={75_000}><polygon points={[[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => project(view, x!, y!).join(',')).join(' ')} fill="rgba(124,77,255,.16)" stroke="#a585ff" strokeWidth="1.5" strokeDasharray="5 4" /></Overlay>;
}

/** Placa com o nome da sala, no alto da parede do fundo. Na edição, é por ela que se arrasta a sala inteira. */
function SpaceSign({ e, view, on, onGrip, onClick, liga }: { e: Space; view: View; on: boolean; onGrip?: () => void; onClick: () => void; liga?: boolean }) {
  // O meio do lado mais alto na tela.
  const meios = [[e.x + e.w / 2, e.y], [e.x + e.w / 2, e.y + e.h], [e.x, e.y + e.h / 2], [e.x + e.w, e.y + e.h / 2]].map(([x, y]) => project(view, x!, y!, e.corredor ? 0.1 : onGrip ? 2.75 : 1.75));
  const [x, y] = e.corredor ? project(view, e.x + e.w / 2, e.y + e.h / 2) : meios.reduce((a, b) => (b[1] < a[1] - 0.5 ? b : a));
  return (
    <div className="absolute" style={{ left: x, top: y, zIndex: 79_500 }}>
      <button {...(onGrip ? {} : { 'data-ui': '' })} onPointerDown={onGrip} onClick={onGrip ? undefined : onClick} title={liga ? `Ligar ${e.nome}` : onGrip ? `Arraste para mover ${e.nome}` : `Ver ${e.nome} de perto`}
        className={cn('absolute bottom-0 left-0 flex h-[22px] w-max items-center gap-1 rounded-md border px-1.5 text-[11px] font-semibold shadow-md shadow-black/40 [&_svg]:size-3', on ? 'border-accent-text bg-accent text-white' : 'border-white/15 bg-[rgb(20_18_30/0.82)] text-text-secondary hover:text-text', onGrip && 'cursor-move', e.corredor && !on && 'opacity-75')}
        style={{ transform: `translateX(-50%) scale(var(${e.corredor ? '--inv' : '--placa'}))`, transformOrigin: '50% 100%' }}>
        {onGrip ? <Move /> : <Building2 />}<span className="max-w-[150px] truncate">{e.nome}</span>
      </button>
    </div>
  );
}

const LADO_NOME: Record<Side, string> = { direita: 'à direita', esquerda: 'à esquerda', cima: 'acima', baixo: 'abaixo' };
/** Ligando duas salas: a primeira fica marcada e uma linha segue o cursor até a segunda. */
function LinkGuide({ view, layout, editor }: { view: View; layout: OfficeLayout; editor: Editor }) {
  const t = editor.tool.tipo === 'ligar' ? editor.tool : undefined;
  const c = editor.cursor;
  const de = spacesOf(layout).find((s) => s.id === t?.de);
  const alvo = c ? spaceAt(layout, c.x, c.y) : undefined;
  const meio = (s: Space) => project(view, s.x + s.w / 2, s.y + s.h / 2);
  const fim = alvo && alvo !== de ? meio(alvo) : c ? project(view, c.x + 0.5, c.y + 0.5) : undefined;
  const ini = de && meio(de);
  return (
    <Overlay view={view} z={76_000}>
      {spacesOf(layout).map((s) => <polygon key={s.id} points={outline(view, s)} fill="#a585ff" fillOpacity={s === de ? 0.3 : s === alvo ? 0.22 : 0.05} stroke="#a585ff" strokeOpacity={s === de || s === alvo ? 1 : 0.4} strokeWidth={s === de || s === alvo ? 3 : 1.5} strokeLinejoin="round" />)}
      {ini && fim && <><line x1={ini[0]} y1={ini[1]} x2={fim[0]} y2={fim[1]} stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeDasharray="2 10" className="of-corre" /><circle cx={ini[0]} cy={ini[1]} r="8" fill="#a585ff" stroke="#fff" strokeWidth="3" /><circle cx={fim[0]} cy={fim[1]} r="8" fill={alvo && alvo !== de ? '#31cf76' : '#a585ff'} stroke="#fff" strokeWidth="3" /></>}
    </Overlay>
  );
}

/** O que dá para criar ao lado de uma sala, com um desenho de como fica. */
export const NEW_SPACES: { id: NewSpace; nome: string; desc: string }[] = [
  { id: 'sala', nome: 'Sala ao lado', desc: 'Encostada, com uma porta' },
  { id: 'sala-corredor', nome: 'Sala com corredor', desc: 'Um corredor leva até ela' },
  { id: 'corredor', nome: 'Só o corredor', desc: 'Para encostar salas nele depois' },
];
export function NewIcon({ que, className }: { que: NewSpace | 'ligar'; className?: string }) {
  const sala = (x: number, w: number, novo?: boolean) => <rect x={x} y="3.5" width={w} height="13" rx="1.5" fill={novo ? '#a585ff' : 'none'} fillOpacity=".3" stroke={novo ? '#a585ff' : 'currentColor'} strokeWidth="1.5" />;
  const via = (x: number, w: number, traco?: boolean) => <rect x={x} y="7.5" width={w} height="5" fill="#a585ff" fillOpacity={traco ? 0 : 0.55} stroke="#a585ff" strokeWidth="1.2" strokeDasharray={traco ? '2 1.6' : undefined} />;
  return (
    <svg viewBox="0 0 40 20" className={cn('h-5 w-10 text-text-muted', className)} aria-hidden>
      {que === 'sala' && <>{sala(5, 15)}{sala(20, 15, true)}<path d="M20 8V12" stroke="#fff" strokeWidth="2.6" /></>}
      {que === 'sala-corredor' && <>{sala(1.5, 12)}{via(13.5, 12)}{sala(25.5, 13, true)}</>}
      {que === 'corredor' && <>{sala(1.5, 14)}{via(15.5, 22)}</>}
      {que === 'ligar' && <>{sala(1.5, 12)}{via(13.5, 13, true)}{sala(26.5, 12)}</>}
    </svg>
  );
}

/** A sala escolhida na edição: contorno, uma alça em cada parede para esticar, um + de cada lado e a prévia do arrasto. */
function SpaceGizmo({ view, layout, editor, onGrip }: { view: View; layout: OfficeLayout; editor: Editor; onGrip: (g: Grip) => void }) {
  const s = editor.espaco!;
  const pr = editor.previa;
  const r: Rect = pr?.rect ?? s;
  const cor = pr?.erro ? '#ff6069' : '#a585ff';
  const meio = (q: Rect, lado: Side, fora: number): [number, number] => (lado === 'direita' ? [q.x + q.w + fora, q.y + q.h / 2] : lado === 'esquerda' ? [q.x - fora, q.y + q.h / 2] : lado === 'baixo' ? [q.x + q.w / 2, q.y + q.h + fora] : [q.x + q.w / 2, q.y - fora]);
  const [cx, cy] = project(view, r.x + r.w / 2, r.y + r.h / 2);
  const cheio = spacesOf(layout).length >= MAX_SPACES;
  return (
    <>
      <Overlay view={view} z={76_000}><polygon points={outline(view, r)} fill={pr ? cor : 'none'} fillOpacity=".16" stroke={cor} strokeWidth="2.5" strokeLinejoin="round" strokeDasharray={pr ? '7 5' : undefined} /></Overlay>
      {SIDES.map((lado) => {
        const [x, y] = project(view, ...meio(r, lado, 0));
        const [ax, ay] = project(view, ...meio(r, lado, 1));
        const g = (Math.atan2(ay - y, ax - x) * 180) / Math.PI;
        const [mx, my] = project(view, ...meio(r, lado, 1.7));
        return (
          <div key={lado}>
            <span className="absolute" style={{ left: x, top: y, zIndex: 79_200 }}>
              <button aria-label={`Esticar ${LADO_NOME[lado]}`} title="Arraste para mudar o tamanho" onPointerDown={() => onGrip({ id: s.id, lado })}
                className="absolute flex size-7 cursor-grab items-center justify-center rounded-full border-2 border-white bg-accent text-white shadow-lg shadow-black/50 hover:brightness-125" style={{ transform: 'translate(-50%,-50%) scale(var(--inv))' }}>
                <svg width="16" height="16" viewBox="-8 -8 16 16" style={{ transform: `rotate(${g}deg)` }}><path d="M-2.5-4L-6 0L-2.5 4M2.5-4L6 0L2.5 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </span>
            {!pr && !cheio && (
              <span className="absolute" style={{ left: mx, top: my, zIndex: 79_100 }}>
                <MenuRoot>
                  <MenuTrigger asChild><button data-ui aria-label={`Criar ${LADO_NOME[lado]}`} title={`Criar sala ou corredor ${LADO_NOME[lado]}`}
                  className="absolute flex size-7 items-center justify-center rounded-full bg-light text-light-fg shadow-lg shadow-black/50 hover:bg-white [&_svg]:size-4" style={{ transform: 'translate(-50%,-50%) scale(var(--inv))' }}><Plus /></button></MenuTrigger>
                  <MenuContent>{NEW_SPACES.map((n) => <MenuItem key={n.id} large icon={<NewIcon que={n.id} className="h-3.5 w-7 shrink-0" />} hint={n.desc} onSelect={() => editor.novoEspaco(n.id, lado)}>{n.nome}</MenuItem>)}</MenuContent>
                </MenuRoot>
              </span>
            )}
          </div>
        );
      })}
      {pr && <span className="pointer-events-none absolute" style={{ left: cx, top: cy, zIndex: 79_600 }}><span className="absolute w-max rounded-lg px-2.5 py-1 text-sm font-bold tabular-nums text-white shadow-lg shadow-black/50" style={{ background: pr.erro ? '#c9343f' : '#7c4dff', transform: 'translate(-50%,-50%) scale(var(--inv))' }}>{pr.erro ?? `${r.w} × ${r.h}`}</span></span>}
    </>
  );
}

/** Planta inteira no canto: pontos dos agentes e a parte que está na tela. */
function Minimap({ layout, view, crew, agentes, cam, box, margem, onGo }: {
  layout: OfficeLayout; view: View; crew: Crew; agentes: OfficeAgent[]; cam: React.RefObject<{ x: number; y: number; z: number }>; box: React.RefObject<HTMLDivElement | null>; margem: React.RefObject<number>; onGo: (x: number, y: number) => void;
}) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) tick((n) => n + 1); }, 400); return () => clearInterval(t); }, []);
  const k = Math.min(150 / layout.largura, 110 / layout.altura);
  const el = box.current, c = cam.current;
  const parado = useMemo(() => <>
      {spacesOf(layout).map((e) => <rect key={e.id} x={e.x} y={e.y} width={e.w} height={e.h} fill={e.corredor ? '#7c4dff66' : '#ffffff0f'} stroke="#ffffff40" strokeWidth={1 / k} />)}
      {passages(layout).passarela.map((q) => <rect key={`${q.x},${q.y}`} x={q.x} y={q.y} width="1" height="1" fill="#7c4dff88" />)}
      {layout.itens.map((i) => { const r = footprint(i); return <rect key={i.id} x={r.x + 0.08} y={r.y + 0.08} width={r.w - 0.16} height={r.h - 0.16} rx=".2" fill={i.tipo === 'tapete' ? '#4a3f7855' : isDesk(i.tipo) ? '#6b6680' : '#45435a'} />; })}
    </>, [layout, k]);
  const canto = el ? [[0, 0], [el.clientWidth - margem.current, 0], [el.clientWidth - margem.current, el.clientHeight], [0, el.clientHeight]].map(([x, y]) => { const q = unproject(view, (x! - c.x) / c.z, (y! - c.y) / c.z); return `${q.x},${q.y}`; }).join(' ') : '';
  return (
    <svg data-ui role="img" aria-label="Mapa do escritório" width={layout.largura * k} height={layout.altura * k} viewBox={`0 0 ${layout.largura} ${layout.altura}`}
      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onGo((e.clientX - r.left) / k, (e.clientY - r.top) / k); }}
      // Sem largura para os dois, o mapa fica acima da barra de baixo.
      className={cn('of-vidro absolute left-3 cursor-pointer overflow-hidden rounded-lg', el && el.clientWidth - margem.current < 1140 ? 'bottom-[68px]' : 'bottom-3')}>
      {parado}
      {canto && <polygon points={canto} fill="#ffffff0d" stroke="#ffffff66" strokeWidth={1.2 / k} />}
      {agentes.map((a) => { const x = crew.actors.get(a.chave); return x && !Number.isNaN(x.x) ? <circle key={a.chave} cx={x.x} cy={x.y} r={3.2 / k} fill={a.live.estado === 'livre' ? '#31cf76' : STATUS_COLOR[a.live.estado]} stroke="#141220" strokeWidth={1 / k} /> : null; })}
    </svg>
  );
}
