import { useEffect, useRef, useState } from 'react';
import { examples, type AvatarDefinition } from 'open-bot-avatar';
import { mountAvatar, type MountedAvatar } from 'open-bot-avatar/dom';
import { cn } from '@/lib/utils';

// Rostos dos agentes: open-bot-avatar (MIT, Dominik Scholz). Cada agente tem uma forma e uma cor;
// sem nada no arquivo do agente, as duas saem do nome, então o mesmo agente tem sempre a mesma cara.

const own = (id: string, name: string, path: string, eyes: AvatarDefinition['eyes']): AvatarDefinition =>
  ({ version: 1, id, name, body: { path }, eyes });

const OWN: AvatarDefinition[] = [
  own('bolha', 'Bolha', 'M50 12C78 12 88 22 88 50C88 78 78 88 50 88C22 88 12 78 12 50C12 22 22 12 50 12Z', { x: 50, y: 46, spacing: 16, scale: 1.15 }),
  own('fantasma', 'Fantasma', 'M50 12C70 12 84 26 84 46V82C84 87 79 89 76 86L69 79L62 86C60 88 58 88 56 86L50 80L44 86C42 88 40 88 38 86L31 79L24 86C21 89 16 87 16 82V46C16 26 30 12 50 12Z', { x: 50, y: 44, spacing: 15, scale: 1.1 }),
  own('gota', 'Gota', 'M50 10C60 26 84 42 84 60C84 78 70 90 50 90C30 90 16 78 16 60C16 42 40 26 50 10Z', { x: 50, y: 60, spacing: 14, scale: 1.05 }),
  own('pedra', 'Pedra', 'M54 11C74 13 90 27 89 50C88 73 72 90 49 89C26 88 10 72 11 49C12 27 31 9 54 11Z', { x: 50, y: 47, spacing: 16, scale: 1.15 }),
];

/** Formas disponíveis, na ordem do seletor. */
export const ROSTOS: AvatarDefinition[] = [
  ...OWN,
  ...examples.filter((e) => ['chat', 'mug', 'lightbulb', 'sprout', 'controller', 'watering-can'].includes(e.id)),
];

/** Cores do corpo, na ordem do seletor. */
export const CORES = ['#ff7a1a', '#3b8cff', '#3ecf8e', '#8b7cf6', '#f472b6', '#fbbf24', '#2dd4bf', '#fb6f6f', '#e5e5e5'];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

// Rosto e cor escolhidos no arquivo de cada agente; o App atualiza quando a configuração muda.
const looks = new Map<string, { rosto?: string; cor?: string }>();
export function setAgentLooks(agents: { nome: string; rosto?: string; cor?: string }[]): void {
  looks.clear();
  for (const a of agents) looks.set(a.nome, { rosto: a.rosto, cor: a.cor });
}

export function faceOf(name: string, rosto?: string): AvatarDefinition {
  const id = rosto ?? looks.get(name)?.rosto;
  return ROSTOS.find((r) => r.id === id) ?? ROSTOS[hash(name) % ROSTOS.length]!;
}

export function colorOf(name: string, cor?: string): string {
  return cor ?? looks.get(name)?.cor ?? CORES[hash(name + '·') % (CORES.length - 1)]!;
}

export type FaceState = 'idle' | 'thinking' | 'working' | 'waiting' | 'blocked' | 'done';

/**
 * Rosto de um agente. Parado por padrão (listas); anima ao passar o mouse,
 * ou sempre com `live` (agente trabalhando, formulário do agente).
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
  const avatar = useRef<MountedAvatar | null>(null);
  const [hover, setHover] = useState(false);
  const animate = !!live || hover || state !== 'idle';
  const opts = {
    definition: faceOf(name, rosto),
    color: colorOf(name, cor),
    eyeColor: '#151515',
    state,
    still: !animate,
    followPointer: !!follow && animate,
    label: '',
  };

  useEffect(() => {
    avatar.current = mountAvatar(host.current!, opts);
    return () => {
      avatar.current?.destroy();
      avatar.current = null;
    };
    // Monta uma vez; as mudanças vão pelo update abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    avatar.current?.update(opts);
  });

  return (
    <span
      ref={host}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={cn('inline-block shrink-0', className)}
      style={{ width: size, height: size }}
    />
  );
}
