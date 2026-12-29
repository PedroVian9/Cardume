import { memo } from 'react';
import type { Accessory, Glasses, Neck, OfficeLook, PetKind, VictoryMove } from '../../../../shared/office';
import { AgentFace, type FaceState } from '../ui/face';
import { dark, light } from '@/lib/office-iso';
import { cn } from '@/lib/utils';

// Os bonecos do app dentro do escritório: a pelúcia de sempre mais os acessórios, que são só do escritório.

export const ACCESSORIES: { id: Accessory; nome: string; cor: string }[] = [
  { id: 'nenhum', nome: 'Nada', cor: '#6a6a6a' }, { id: 'bone', nome: 'Boné', cor: '#7c4dff' }, { id: 'gorro', nome: 'Gorro', cor: '#e94741' }, { id: 'cartola', nome: 'Cartola', cor: '#23252e' },
  { id: 'coroa', nome: 'Coroa', cor: '#efb428' }, { id: 'laco', nome: 'Laço', cor: '#df2986' }, { id: 'capacete', nome: 'Capacete', cor: '#efb428' }, { id: 'chefe', nome: 'Chef', cor: '#f0ede6' },
  { id: 'festa', nome: 'Festa', cor: '#17b3a3' }, { id: 'palha', nome: 'Palha', cor: '#d9b36a' }, { id: 'formatura', nome: 'Formatura', cor: '#2b2d38' }, { id: 'bruxo', nome: 'Bruxo', cor: '#5b4b8a' },
];
export const GLASSES: { id: Glasses; nome: string }[] = [{ id: 'nenhum', nome: 'Nada' }, { id: 'redondo', nome: 'Redondo' }, { id: 'quadrado', nome: 'Quadrado' }, { id: 'escuro', nome: 'Escuro' }, { id: 'visor', nome: 'Visor' }];
export const NECKS: { id: Neck; nome: string; cor: string }[] = [
  { id: 'nenhum', nome: 'Nada', cor: '#6a6a6a' }, { id: 'gravata', nome: 'Gravata', cor: '#e94741' }, { id: 'borboleta', nome: 'Borboleta', cor: '#df2986' }, { id: 'cachecol', nome: 'Cachecol', cor: '#2f7fe6' }, { id: 'cracha', nome: 'Crachá', cor: '#7c4dff' },
];
export const MOVES: { id: VictoryMove; nome: string }[] = [
  { id: 'auto', nome: 'Automática' }, { id: 'pulo', nome: 'Pulo' }, { id: 'giro', nome: 'Giro' }, { id: 'danca', nome: 'Dança' }, { id: 'reverencia', nome: 'Reverência' }, { id: 'onda', nome: 'Aceno' }, { id: 'tremor', nome: 'Guitarra' }, { id: 'mortal', nome: 'Mortal' }, { id: 'palmas', nome: 'Palmas' },
];
const AUTO: VictoryMove[] = ['pulo', 'giro', 'danca', 'reverencia', 'onda', 'tremor', 'mortal', 'palmas'];
/** Comemoração do agente: a escolhida ou uma fixa pelo nome. */
export function moveOf(look: OfficeLook, nome: string): VictoryMove {
  if (look.comemoracao && look.comemoracao !== 'auto') return look.comemoracao;
  let h = 5;
  for (const c of nome) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AUTO[h % AUTO.length]!;
}

function Hat({ id, cor }: { id: Accessory; cor: string }) {
  const d = dark(cor, 0.28), l = light(cor, 0.18);
  switch (id) {
    case 'bone': return <g><path d="M30 20C30 4 70 4 70 20Z" fill={cor} /><path d="M50 8C62 8 70 12 70 20H56Z" fill={d} opacity=".5" /><path d="M64 17C78 15 90 19 91 24C82 22 72 23 62 22Z" fill={d} /><circle cx="50" cy="7.5" r="2.4" fill={l} /></g>;
    case 'gorro': return <g><path d="M29 20C27 0 73 0 71 20Z" fill={cor} /><rect x="26" y="15" width="48" height="9" rx="4.5" fill={l} /><circle cx="50" cy="1" r="6" fill="#f5f2ea" /></g>;
    case 'cartola': return <g><rect x="34" y="-10" width="32" height="28" rx="3" fill={cor} /><rect x="34" y="8" width="32" height="6" fill="#7c4dff" /><rect x="34" y="-10" width="9" height="28" rx="3" fill={l} opacity=".5" /><ellipse cx="50" cy="19" rx="29" ry="5" fill={d} /></g>;
    case 'coroa': return <g><path d="M29 20L26-1L39 10L50-6L61 10L74-1L71 20Z" fill={cor} /><path d="M29 20H71V15H29.5Z" fill={d} />{[26, 50, 74].map((x, i) => <circle key={x} cx={x} cy={i === 1 ? -6 : -1} r="3" fill={['#e94741', '#2f7fe6', '#22c377'][i]} />)}</g>;
    case 'laco': return <g transform="translate(70 12) rotate(24)"><path d="M0 0C-16-14-22-4-20 4C-18 12-8 10 0 0Z" fill={cor} /><path d="M0 0C16-14 22-4 20 4C18 12 8 10 0 0Z" fill={d} /><circle r="4.6" fill={l} /></g>;
    case 'capacete': return <g><path d="M27 20C25-4 75-4 73 20Z" fill={cor} /><path d="M45-1H55V20H45Z" fill={l} /><rect x="21" y="17" width="58" height="6" rx="3" fill={d} /></g>;
    case 'chefe': return <g><path d="M32 18C18 10 26-6 38-1C42-14 60-14 63-1C76-6 82 10 68 18Z" fill={cor} /><rect x="32" y="12" width="36" height="11" rx="2" fill={dark(cor, 0.12)} /></g>;
    case 'festa': return <g><path d="M36 20L50-16L64 20Z" fill={cor} /><path d="M41 7L59 14L61.5 18L39 10Z" fill="#ffd23f" /><path d="M46-5L55 0L57 4L44 1Z" fill="#ff9ac1" /><circle cx="50" cy="-16" r="5" fill="#ffd23f" /></g>;
    case 'palha': return <g><path d="M34 17C34-2 66-2 66 17Z" fill={cor} /><path d="M34 17C34 12 66 12 66 17V12H34Z" fill="#e94741" /><ellipse cx="50" cy="19" rx="36" ry="6" fill={light(cor, 0.1)} /><ellipse cx="50" cy="17" rx="17" ry="3" fill={d} opacity=".5" /></g>;
    case 'formatura': return <g><path d="M34 10V20C40 25 60 25 66 20V10Z" fill={d} /><path d="M50-6L90 7L50 20L10 7Z" fill={cor} /><path d="M50 7L80 11V24" stroke="#efb428" strokeWidth="2.4" fill="none" /><circle cx="80" cy="25" r="3.4" fill="#efb428" /></g>;
    case 'bruxo': return <g><path d="M33 18C40 2 42-14 62-20C57-10 62 4 67 18Z" fill={cor} /><ellipse cx="50" cy="19" rx="35" ry="6" fill={d} /><path d="M34 15C42 19 58 19 66 15L67 18C58 23 42 23 33 18Z" fill="#efb428" /><path d="M50-1L52 4L57 4.4L53 7.6L54.4 12.6L50 10L45.6 12.6L47 7.6L43 4.4L48 4Z" fill="#ffe28a" transform="translate(3 0) scale(.8)" /></g>;
    default: return null;
  }
}
function Eyewear({ id }: { id: Glasses }) {
  const s = { fill: 'none', stroke: '#1d1e27', strokeWidth: 3.4 };
  if (id === 'redondo') return <g {...s}><circle cx="36" cy="47" r="11" fill="rgba(255,255,255,.18)" /><circle cx="64" cy="47" r="11" fill="rgba(255,255,255,.18)" /><path d="M47 46C49 44 51 44 53 46" /></g>;
  if (id === 'quadrado') return <g {...s}><rect x="24" y="38" width="23" height="18" rx="4" fill="rgba(255,255,255,.18)" /><rect x="53" y="38" width="23" height="18" rx="4" fill="rgba(255,255,255,.18)" /><path d="M47 45H53" /></g>;
  if (id === 'escuro') return <g><path d="M22 39H78V44C78 56 56 58 53 45H47C44 58 22 56 22 44Z" fill="#15161d" /><path d="M28 42L38 42L31 52Z" fill="#fff" opacity=".25" /></g>;
  if (id === 'visor') return <g><rect x="18" y="37" width="64" height="18" rx="9" fill="#12131a" /><rect x="22" y="41" width="56" height="10" rx="5" fill="#a585ff" opacity=".9" /><rect x="26" y="42.5" width="20" height="3" rx="1.5" fill="#fff" opacity=".7" /></g>;
  return null;
}
function NeckWear({ id, cor }: { id: Neck; cor: string }) {
  if (id === 'gravata') return <g><path d="M45 72H55L53 78H47Z" fill={dark(cor, 0.25)} /><path d="M47 78H53L57 94L50 99L43 94Z" fill={cor} /></g>;
  if (id === 'borboleta') return <g><path d="M50 78L36 71V86Z" fill={cor} /><path d="M50 78L64 71V86Z" fill={dark(cor, 0.2)} /><circle cx="50" cy="78" r="3.6" fill={light(cor, 0.25)} /></g>;
  if (id === 'cachecol') return <g><path d="M20 72C36 84 64 84 80 72L78 81C63 91 37 91 22 81Z" fill={cor} /><path d="M62 82L72 80L74 100L64 101Z" fill={dark(cor, 0.2)} /></g>;
  if (id === 'cracha') return <g><path d="M36 68L49 82M64 68L51 82" stroke={cor} strokeWidth="2.6" fill="none" /><rect x="41" y="81" width="18" height="15" rx="3" fill="#f4f2ff" /><rect x="44" y="84" width="6" height="6" rx="1" fill={cor} /><path d="M52 86H57M52 89H56" stroke="#8b8fa3" strokeWidth="1.6" /></g>;
  return null;
}

export interface BotProps {
  nome: string;
  rosto?: string;
  cor?: string;
  humor?: string;
  look: OfficeLook;
  size?: number;
  state?: FaceState;
  /** Anima sempre (parado, só ao passar o mouse). */
  live?: boolean;
  follow?: boolean;
  className?: string;
}
/** O agente com os acessórios. Usado na planta, na lista e no estúdio. */
export const DressedFace = memo(function DressedFace({ nome, rosto, cor, humor, look, size = 46, state, live, follow, className }: BotProps) {
  const chapeu = look.chapeu && look.chapeu !== 'nenhum' ? look.chapeu : undefined;
  const pescoco = look.pescoco && look.pescoco !== 'nenhum' ? look.pescoco : undefined;
  return (
    <span className={cn('relative inline-flex align-top', className)} style={{ width: size, height: size }}>
      <AgentFace name={nome} rosto={rosto} cor={cor} humor={humor} size={size} state={state} live={live} follow={follow} />
      {(chapeu || pescoco || (look.oculos && look.oculos !== 'nenhum')) && (
        <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 size-full" style={{ overflow: 'visible' }}>
          {pescoco && <NeckWear id={pescoco} cor={look.corPescoco ?? NECKS.find((n) => n.id === pescoco)!.cor} />}
          {look.oculos && state !== 'asleep' && <Eyewear id={look.oculos} />}
          {chapeu && <g transform="translate(0 2)"><Hat id={chapeu} cor={look.corChapeu ?? ACCESSORIES.find((a) => a.id === chapeu)!.cor} /></g>}
        </svg>
      )}
    </span>
  );
});

// ---------------------------------------------------------------------------------- bicho

const PETS: Record<Exclude<PetKind, 'nenhum'>, { c: string; b: string }> = {
  gato: { c: '#8a8f9e', b: '#c9ced8' }, cachorro: { c: '#e09a4e', b: '#fbf3e6' }, coelho: { c: '#efe6dc', b: '#ffffff' }, pato: { c: '#f7f4ec', b: '#ffffff' },
  tartaruga: { c: '#6fae68', b: '#8a6a3f' }, raposa: { c: '#e2712f', b: '#fdf3e8' }, lagosta: { c: '#e0483f', b: '#f47a68' }, pug: { c: '#d9b98a', b: '#3a302b' },
};
/** Bicho do escritório, de lado, olhando para a direita. */
export function PetSprite({ tipo, size = 34, dormindo, andando }: { tipo: Exclude<PetKind, 'nenhum'>; size?: number; dormindo?: boolean; andando?: boolean }) {
  const { c, b } = PETS[tipo];
  const d = dark(c, 0.2);
  const olho = dormindo ? <path d="M43 25q2 2 4 0" stroke="#1d1e27" strokeWidth="1.8" fill="none" strokeLinecap="round" /> : <g><circle cx="45" cy="24" r="2.4" fill="#1d1e27" /><circle cx="45.8" cy="23.2" r=".8" fill="#fff" /></g>;
  const pata = (x: number, i: number) => <rect key={x} x={x} y="44" width="5.4" height="10" rx="2.7" fill={i % 2 ? d : c} className={andando ? (i % 2 ? 'of-pata-b' : 'of-pata-a') : undefined} />;
  const corpo = {
    gato: <><path d="M14 40C2 38 4 22 9 20" stroke={d} strokeWidth="5" strokeLinecap="round" fill="none" /><ellipse cx="25" cy="39" rx="16" ry="10" fill={c} /><ellipse cx="27" cy="43" rx="10" ry="5" fill={b} /><path d="M32 18L33 8L41 14ZM46 14L54 8L54 19Z" fill={c} /><circle cx="43" cy="25" r="11.5" fill={c} /><ellipse cx="48" cy="29" rx="5" ry="3.6" fill={b} /><path d="M49 26.6l2 0-1 1.6z" fill="#e58a9a" /></>,
    cachorro: <><path d="M11 34C5 30 6 26 9 25" stroke={c} strokeWidth="6" strokeLinecap="round" fill="none" /><ellipse cx="26" cy="38" rx="18" ry="9.5" fill={c} /><ellipse cx="30" cy="42" rx="12" ry="5" fill={b} /><path d="M33 18L31 5L42 13ZM45 13L55 5L54 18Z" fill={d} /><circle cx="43" cy="24" r="11" fill={c} /><path d="M43 14C46 20 46 26 44 34C52 35 58 32 56 28C53 27 50 24 49 18Z" fill={b} /><ellipse cx="55.5" cy="27" rx="2.4" ry="1.9" fill="#1d1e27" /></>,
    coelho: <><circle cx="9" cy="38" r="5" fill={b} /><ellipse cx="25" cy="39" rx="15" ry="11" fill={c} /><rect x="34" y="-4" width="7" height="22" rx="3.5" fill={c} transform="rotate(-8 37 8)" /><rect x="35.6" y="-1" width="3.6" height="16" rx="1.8" fill="#f2b8c0" transform="rotate(-8 37 8)" /><rect x="43" y="-4" width="7" height="22" rx="3.5" fill={c} transform="rotate(8 46 8)" /><circle cx="42" cy="26" r="10.5" fill={c} /><circle cx="51" cy="27" r="1.6" fill="#e58a9a" /></>,
    pato: <><path d="M7 32L16 30L16 42Z" fill={d} /><ellipse cx="25" cy="38" rx="16" ry="10.5" fill={c} /><path d="M16 36C22 30 32 34 32 40C24 46 17 42 16 36Z" fill={d} /><circle cx="43" cy="23" r="9.5" fill={c} /><path d="M50 21C58 20 61 24 59 27C55 29 51 28 50 26Z" fill="#f29a2e" /></>,
    tartaruga: <><path d="M8 42C6 22 40 18 42 42Z" fill={b} /><path d="M14 40L20 28L30 28L36 40M20 28L17 24M30 28L33 25" stroke={dark(b, 0.3)} strokeWidth="2" fill="none" /><rect x="6" y="40" width="38" height="5" rx="2.5" fill={light(b, 0.2)} /><ellipse cx="47" cy="32" rx="8" ry="7" fill={c} /><path d="M40 42L44 34L50 38Z" fill={c} /></>,
    raposa: <><path d="M14 40C-4 42-2 20 8 20C6 28 12 30 18 34Z" fill={c} /><path d="M3 24C3 20 6 19 8 20C7 24 8 27 10 29Z" fill={b} /><ellipse cx="27" cy="39" rx="15" ry="9" fill={c} /><path d="M33 17L33 5L42 13ZM46 13L55 5L54 18Z" fill={c} /><path d="M33 20C38 10 50 10 54 20L58 29C52 36 40 36 34 30Z" fill={c} /><path d="M44 34C50 35 56 32 58 29C54 27 50 27 47 30Z" fill={b} /><circle cx="58" cy="28.6" r="2" fill="#1d1e27" /></>,
    lagosta: <><path d="M4 34L12 30V46L4 42Z" fill={d} /><ellipse cx="25" cy="38" rx="16" ry="8.5" fill={c} /><path d="M17 31V45M24 30V46M31 31V45" stroke={d} strokeWidth="2" /><circle cx="41" cy="33" r="8.5" fill={c} /><path d="M44 26C50 14 58 12 62 8M42 25C44 14 50 8 54 4" stroke={d} strokeWidth="1.6" fill="none" /><path d="M44 40C52 38 52 32 55 28C62 26 64 32 60 36C58 34 56 36 58 39C52 44 48 44 44 42Z" fill={b} /></>,
    pug: <><path d="M10 34C4 32 5 26 10 27C13 29 9 32 8 30" stroke={d} strokeWidth="3.6" fill="none" strokeLinecap="round" /><ellipse cx="25" cy="38" rx="16.5" ry="10.5" fill={c} /><circle cx="42" cy="25" r="12" fill={c} /><path d="M31 17C28 20 28 26 32 28L36 17ZM48 13L55 18L52 24Z" fill={b} /><ellipse cx="48" cy="29" rx="7.4" ry="5.6" fill={b} /><path d="M38 15C42 13 46 14 48 16" stroke={d} strokeWidth="1.6" fill="none" /></>,
  }[tipo];
  return (
    <svg aria-hidden width={size} height={size} viewBox="-2 -6 66 64" style={{ overflow: 'visible' }}>
      {!dormindo && tipo !== 'lagosta' && [13, 20, 31, 37].map(pata)}
      {!dormindo && tipo === 'lagosta' && [15, 22, 29].map((x, i) => <path key={x} d={`M${x} 44L${x - 3} 53`} stroke={d} strokeWidth="2.6" strokeLinecap="round" className={andando ? (i % 2 ? 'of-pata-b' : 'of-pata-a') : undefined} />)}
      <g transform={dormindo ? 'translate(0 9)' : undefined}>{corpo}{olho}</g>
    </svg>
  );
}
