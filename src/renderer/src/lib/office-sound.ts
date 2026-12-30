// Sons do escritório, todos sintetizados na hora (nenhum arquivo de áudio): efeitos, ambiente e uma música calma que se inventa.

import type { OfficeLook, OfficeSettings, Weather } from '../../../shared/office';

export type Sfx = 'clique' | 'cafe' | 'pronto' | 'erro' | 'chamado' | 'papel' | 'passo' | 'festa' | 'jogo' | 'dardo' | 'agua' | 'porta' | 'bicho' | 'palmas' | 'sino';

let ctx: AudioContext | undefined;
let geral: GainNode, efeitos: GainNode, ambiente: GainNode, musica: GainNode;
let volumes: OfficeSettings['som'] | undefined;
let paraAmbiente: (() => void) | undefined;
let paraMusica: (() => void) | undefined;
let tempoAtual: Weather | undefined;

function audio(): AudioContext {
  if (ctx) return ctx;
  ctx = new AudioContext();
  geral = ctx.createGain();
  geral.connect(ctx.destination);
  [efeitos, ambiente, musica] = [ctx.createGain(), ctx.createGain(), ctx.createGain()];
  for (const g of [efeitos, ambiente, musica]) g.connect(geral);
  return ctx;
}

function tone(freq: number, t: number, dur: number, vol: number, tipo: OscillatorType = 'sine', ate?: number, saida: AudioNode = efeitos): void {
  const c = audio();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = tipo;
  o.frequency.setValueAtTime(freq, c.currentTime + t);
  if (ate) o.frequency.exponentialRampToValueAtTime(ate, c.currentTime + t + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + t);
  g.gain.exponentialRampToValueAtTime(vol, c.currentTime + t + Math.min(0.02, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t + dur);
  o.connect(g).connect(saida);
  o.start(c.currentTime + t);
  o.stop(c.currentTime + t + dur + 0.02);
}

let ruido: AudioBuffer | undefined;
function noise(t: number, dur: number, vol: number, freq: number, q = 1, tipo: BiquadFilterType = 'bandpass'): void {
  const c = audio();
  ruido ??= (() => { const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();
  const s = c.createBufferSource();
  s.buffer = ruido;
  const f = c.createBiquadFilter();
  f.type = tipo; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, c.currentTime + t);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t + dur);
  s.connect(f).connect(g).connect(efeitos);
  s.start(c.currentTime + t, Math.random());
  s.stop(c.currentTime + t + dur);
}

export function play(s: Sfx): void {
  if (!volumes?.ligado || !volumes.efeitos || document.hidden) return;
  audio();
  switch (s) {
    case 'clique': tone(660, 0, 0.05, 0.12, 'triangle'); break;
    case 'cafe': noise(0, 0.7, 0.18, 2400, 0.8); noise(0.5, 0.5, 0.08, 700, 2); break;
    case 'pronto': [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.28, 0.16)); break;
    case 'erro': tone(220, 0, 0.18, 0.16, 'triangle', 160); tone(160, 0.16, 0.26, 0.16, 'triangle', 110); break;
    case 'chamado': tone(880, 0, 0.16, 0.16); tone(1175, 0.14, 0.34, 0.16); break;
    case 'papel': noise(0, 0.22, 0.16, 3800, 0.6); noise(0.12, 0.16, 0.1, 2600, 0.6); break;
    case 'passo': noise(0, 0.05, 0.05, 420, 2); break;
    case 'festa': [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.4, 0.16, 'triangle')); noise(0.3, 0.7, 0.08, 6000, 0.5); break;
    case 'jogo': [440, 554, 659, 880].forEach((f, i) => tone(f, i * 0.07, 0.07, 0.08, 'square')); break;
    case 'dardo': noise(0, 0.05, 0.25, 900, 3); tone(140, 0.01, 0.09, 0.2, 'triangle', 80); break;
    case 'agua': [0, 0.12, 0.25].forEach((t) => tone(380 + Math.random() * 200, t, 0.1, 0.1, 'sine', 760)); break;
    case 'porta': noise(0, 0.12, 0.2, 260, 1); tone(110, 0.02, 0.16, 0.16, 'triangle', 70); break;
    case 'bicho': tone(720, 0, 0.14, 0.12, 'triangle', 980); tone(940, 0.14, 0.18, 0.1, 'triangle', 620); break;
    case 'palmas': for (let i = 0; i < 14; i++) noise(i * 0.07 + Math.random() * 0.03, 0.05, 0.14, 1500 + Math.random() * 900, 1); break;
    case 'sino': tone(1047, 0, 0.9, 0.14); tone(2094, 0, 0.5, 0.05); break;
  }
}

function startAmbience(tempo: Weather): () => void {
  const c = audio();
  const len = c.sampleRate * 4;
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3; }
  const s = c.createBufferSource();
  s.buffer = b; s.loop = true;
  const f = c.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 480;
  const g = c.createGain();
  g.gain.value = 0.16;
  s.connect(f).connect(g).connect(ambiente);
  s.start();
  const extras: AudioScheduledSourceNode[] = [s];
  if (tempo === 'chuva') {
    const r = c.createBufferSource();
    const rb = c.createBuffer(1, len, c.sampleRate);
    const rd = rb.getChannelData(0);
    for (let i = 0; i < len; i++) rd[i] = Math.random() * 2 - 1;
    r.buffer = rb; r.loop = true;
    const rf = c.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 2200;
    const rg = c.createGain(); rg.gain.value = 0.05;
    r.connect(rf).connect(rg).connect(ambiente);
    r.start();
    extras.push(r);
  }
  // Teclas ao longe, em pequenas rajadas.
  const teclas = setInterval(() => {
    if (document.hidden || Math.random() < 0.45) return;
    const n = 2 + Math.floor(Math.random() * 6);
    for (let i = 0; i < n; i++) tone(1500 + Math.random() * 900, i * (0.07 + Math.random() * 0.05), 0.02, 0.012, 'square', undefined, ambiente);
  }, 1700);
  return () => { clearInterval(teclas); for (const x of extras) x.stop(); g.disconnect(); };
}

/** Quatro acordes bem lentos e notas soltas da mesma escala, nunca iguais. */
function startMusic(): () => void {
  const acordes = [[220, 261.6, 329.6, 392], [174.6, 220, 261.6, 329.6], [196, 246.9, 293.7, 370], [164.8, 196, 246.9, 293.7]];
  const escala = [440, 523.3, 587.3, 659.3, 784, 880];
  let i = 0;
  const compasso = () => {
    if (document.hidden) return;
    const a = acordes[i++ % acordes.length]!;
    a.forEach((f, k) => tone(f, k * 0.05, 5.6, 0.035, 'sine', undefined, musica));
    tone(a[0]! / 2, 0, 5, 0.05, 'triangle', undefined, musica);
    for (let n = 0; n < 4; n++) if (Math.random() < 0.6) tone(escala[Math.floor(Math.random() * escala.length)]!, 0.4 + n * 1.3 + Math.random() * 0.2, 1.4, 0.03, 'triangle', undefined, musica);
  };
  compasso();
  const t = setInterval(compasso, 5600);
  return () => clearInterval(t);
}

/** Liga, desliga e ajusta os volumes. Com a tela fechada (`aberto` falso) ambiente e música param. */
export function setSound(som: OfficeSettings['som'], tempo: Weather, aberto: boolean): void {
  volumes = { ...som, ligado: som.ligado && aberto };
  const on = volumes.ligado;
  if (!on && !ctx) return;
  const c = audio();
  if (on) void c.resume();
  const g = (n: GainNode, v: number) => n.gain.setTargetAtTime(v / 100, c.currentTime, 0.1);
  g(geral, on ? som.geral : 0); g(efeitos, som.efeitos); g(ambiente, som.ambiente); g(musica, som.musica);
  if (paraAmbiente && (!on || !som.ambiente || tempoAtual !== tempo)) { paraAmbiente(); paraAmbiente = undefined; }
  if (on && som.ambiente && !paraAmbiente) { tempoAtual = tempo; paraAmbiente = startAmbience(tempo); }
  if (paraMusica && (!on || !som.musica)) { paraMusica(); paraMusica = undefined; }
  if (on && som.musica && !paraMusica) paraMusica = startMusic();
  if (!on) stopSpeaking();
}

// ---------------------------------------------------------------------------------- voz

/** Vozes instaladas no sistema, as de português primeiro. */
export function voices(): SpeechSynthesisVoice[] {
  return [...speechSynthesis.getVoices()].filter((v) => v.localService).sort((a, b) => Number(b.lang.startsWith('pt')) - Number(a.lang.startsWith('pt')) || a.name.localeCompare(b.name));
}

/** Texto falado: sem blocos de código, links e marcas de markdown. */
export function spoken(md: string): string {
  return md.replace(/```[\s\S]*?(```|$)/g, ' (código) ').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, 'link')
    .replace(/^\s*[#>\-*|]+\s*/gm, '').replace(/[*_~|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 1200);
}

export function speak(texto: string, look: OfficeLook, volume = 80): void {
  const t = spoken(texto);
  if (!t) return;
  const u = new SpeechSynthesisUtterance(t);
  const lista = voices();
  const v = lista.find((x) => x.name === look.voz) ?? lista.find((x) => x.lang.startsWith('pt'));
  if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'pt-BR';
  u.pitch = look.tom ?? 1;
  u.rate = look.velocidade ?? 1;
  u.volume = volume / 100;
  speechSynthesis.speak(u);
}
export const stopSpeaking = () => { if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel(); };
