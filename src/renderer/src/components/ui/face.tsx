import { useEffect, useRef, useState } from 'react';
import { PlushBot, PLUSH_SHAPES, type PlushShapeId, type PlushState } from '@norbert_bodziony/bloub/plush';
import { render } from '@solidjs/web';
import { createSignal } from 'solid-js';
import { cn } from '@/lib/utils';

// Rostos dos agentes: as pelúcias da biblioteca bloub (MIT, Jérémy Perret), a mesma família de
// avatares que o OpenBot usa. A bloub é escrita em Solid; aqui ela é montada dentro de um <span>
// e o React só repassa as props. Cada agente tem uma forma e uma cor; sem nada no arquivo do
// agente, as duas saem do nome, então o mesmo agente tem sempre a mesma cara.

export const ROSTO_NOME: Record<PlushShapeId, string> = {
  losange: 'Losango', squircle: 'Squircle', carre: 'Quadrado', cercle: 'Círculo', galet: 'Seixo', nuage: 'Nuvem',
  goutte: 'Gota', fantome: 'Fantasma', capsule: 'Cápsula', hexagone: 'Hexágono', pentagone: 'Pentágono',
  triangle: 'Triângulo', meduse: 'Água-viva', poulpe: 'Polvo',
};

/** Formas na ordem do seletor (as mais "OpenBot" primeiro). */
export const ROSTOS: PlushShapeId[] = [
  ...(['losange', 'squircle', 'nuage', 'carre', 'cercle', 'galet', 'goutte', 'fantome'] as PlushShapeId[]),
  ...PLUSH_SHAPES.filter((s) => !['losange', 'squircle', 'nuage', 'carre', 'cercle', 'galet', 'goutte', 'fantome'].includes(s)),
];

/** Cores do corpo, na ordem do seletor. */
export const CORES = ['#ff8a1f', '#3ddc84', '#9b6cff', '#3b9bff', '#ff5fa2', '#ffc83d', '#2dd4bf', '#ff5a5a', '#e9e9e9'];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h);
}

// Rosto e cor escolhidos no arquivo de cada agente; o App atualiza quando a configuração muda.
const looks = new Map<string, { rosto?: string; cor?: string }>();
export function setAgentLooks(agents: { nome: string; rosto?: string; cor?: string }[]): void {
  looks.clear();
  for (const a of agents) looks.set(a.nome, { rosto: a.rosto, cor: a.cor });
}

export function faceOf(name: string, rosto?: string): PlushShapeId {
  const id = (rosto ?? looks.get(name)?.rosto) as PlushShapeId | undefined;
  if (id && PLUSH_SHAPES.includes(id)) return id;
  // Sem escolha: as formas mais bonitas primeiro, como no OpenBot.
  const base = ROSTOS.slice(0, 8);
  return base[hash(name) % base.length]!;
}

export function colorOf(name: string, cor?: string): string {
  return cor ?? looks.get(name)?.cor ?? CORES[hash(name + '·cor') % (CORES.length - 1)]!;
}

export type FaceState = 'idle' | 'working';

interface FaceProps {
  shape: PlushShapeId;
  color: string;
  state: PlushState;
  paused: boolean;
  follow: boolean;
  size: number;
}

/**
 * Rosto de um agente. Parado por padrão (listas); anima ao passar o mouse,
 * ou sempre com `live` (formulário do agente, tela inicial do chat). Trabalhando, pensa.
 */
export function AgentFace({ name, size = 40, rosto, cor, state = 'idle', live, follow, className }: {
  name: string;
  size?: number;
  rosto?: string;
  cor?: string;
  state?: FaceState;
  live?: boolean;
  /** Os olhos seguem o mouse. */
  follow?: boolean;
  className?: string;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const setter = useRef<((p: FaceProps) => void) | null>(null);
  const [hover, setHover] = useState(false);
  const props: FaceProps = {
    shape: faceOf(name, rosto),
    color: colorOf(name, cor),
    state: state === 'working' ? 'thinking' : 'idle',
    paused: !(live || hover || state === 'working'),
    follow: !!follow,
    size,
  };

  useEffect(() => {
    const [get, set] = createSignal<FaceProps>(props);
    setter.current = set;
    const dispose = render(() => PlushBot({
      get shape() { return get().shape; },
      get color() { return get().color; },
      get state() { return get().state; },
      get paused() { return get().paused; },
      get follow() { return get().follow; },
      get size() { return get().size; },
      // Avatar pequeno lê melhor o olhar com olhos maiores.
      get eyeScale() { return get().size <= 48 ? 1.25 : 1; },
      ariaLabel: '',
    }), host.current!);
    return () => {
      setter.current = null;
      dispose();
    };
    // Monta uma vez; as mudanças vão pelo sinal abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setter.current?.(props);
  });

  return (
    <span
      ref={host}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={cn('inline-flex shrink-0 items-center justify-center [&>*]:size-full', className)}
      style={{ width: size, height: size }}
    />
  );
}
