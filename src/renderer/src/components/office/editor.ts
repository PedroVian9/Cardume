import { useCallback, useMemo, useRef, useState } from 'react';
import {
  addRot, applyTemplate, cleanLayout, footprint, FURNITURE, inside, itemId, placeProblem, spaceAt, spacesOf, spin,
  type FloorId, type OfficeItem, type OfficeLayout, type Rect, type RoomTemplate, type Space,
} from '../../../../shared/office-layout';
import type { AgentKey } from '../../../../shared/office';
import { addRoomByHall, addSpace, linked, moveSpace, removeSpace, resizeSpace, seatAgent, setSpaceSize, snapSpace, toggleLink, updateSpace, type Side } from '../../../../shared/office-spaces';

// Edição da planta: o rascunho fica aqui (com desfazer e refazer) e só vai para o disco em "Concluir".

export type Tool =
  | { tipo: 'mover' }
  | { tipo: 'novo'; item: Pick<OfficeItem, 'tipo' | 'rot' | 'cor' | 'modelo'> }
  | { tipo: 'sala'; sala: RoomTemplate }
  | { tipo: 'pintar'; piso: FloorId | null }
  /** Ligar duas salas: a primeira clicada fica em `de`. */
  | { tipo: 'ligar'; de?: string; feita?: string };
/** O que o + da planta cria: sala encostada (porta), corredor com uma sala no fim, ou só o corredor. */
export type NewSpace = 'sala' | 'sala-corredor' | 'corredor';
export type EditorTab = 'espaco' | 'moveis' | 'conjuntos' | 'piso' | 'plantas';
/** Alça puxada na planta: a borda de uma sala, ou ela inteira. */
export type Grip = { id: string; lado?: Side };
interface P { x: number; y: number }
type Drag = { tipo: 'itens'; de: P; dx: number; dy: number; ids: Set<string> } | { tipo: 'area'; de: P; ate: P } | { tipo: 'pinta' } | { tipo: 'espaco'; alca: Grip; de: P; dx: number; dy: number };

/** Gira um grupo em volta do próprio quadro, mantendo tudo em quadrados inteiros. */
function turnGroup(itens: OfficeItem[]): OfficeItem[] {
  const rs = itens.map(footprint);
  const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y));
  const w = Math.max(...rs.map((r) => r.x + r.w)) - x0, h = Math.max(...rs.map((r) => r.y + r.h)) - y0;
  return itens.map((i, k) => {
    const r = rs[k]!;
    const a = spin(r.x - x0, r.y - y0, w, h, 1);
    const b = spin(r.x - x0 + r.w, r.y - y0 + r.h, w, h, 1);
    return { ...i, x: x0 + Math.min(a.x, b.x), y: y0 + Math.min(a.y, b.y), rot: addRot(i.rot, 1) };
  });
}

export function useEditor() {
  const [draft, setDraft] = useState<OfficeLayout | null>(null);
  const [tool, setToolRaw] = useState<Tool>({ tipo: 'mover' });
  const [sel, setSel] = useState<ReadonlySet<string>>(new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const [cursor, setCursor] = useState<P | null>(null);
  const [aviso, setAviso] = useState<string>();
  const [aba, setAbaRaw] = useState<EditorTab>('espaco');
  const [espacoId, setEspaco] = useState<string>();
  /** Móveis da próxima sala nova; sem ele, vazia. */
  const [modeloNovo, setModeloNovo] = useState<RoomTemplate>();
  const hist = useRef<{ antes: OfficeLayout[]; depois: OfficeLayout[] }>({ antes: [], depois: [] });
  const clip = useRef<OfficeItem[]>([]);
  const [, ver] = useState(0);

  const commit = useCallback((l: OfficeLayout) => {
    setDraft((atual) => {
      if (!atual || atual === l) return atual;
      hist.current.antes = [...hist.current.antes.slice(-79), atual];
      hist.current.depois = [];
      return l;
    });
    setAviso(undefined);
    ver((n) => n + 1);
  }, []);
  const setTool = (t: Tool) => { setToolRaw(t); setDrag(null); if (t.tipo !== 'mover') setSel(new Set()); };

  const setAba = (a: EditorTab) => { setAbaRaw(a); if (tool.tipo !== 'mover') setTool({ tipo: 'mover' }); };
  const start = (l: OfficeLayout) => { setAbaRaw('espaco'); setEspaco(undefined); hist.current = { antes: [], depois: [] }; setDraft(l); setSel(new Set()); setToolRaw({ tipo: 'mover' }); setAviso(undefined); };
  const stop = () => { setDraft(null); setSel(new Set()); setDrag(null); setCursor(null); };
  const undo = () => { const a = hist.current.antes.pop(); if (a && draft) { hist.current.depois.push(draft); setDraft(a); ver((n) => n + 1); } };
  const redo = () => { const d = hist.current.depois.pop(); if (d && draft) { hist.current.antes.push(draft); setDraft(d); ver((n) => n + 1); } };

  const escolhidos = draft?.itens.filter((i) => sel.has(i.id)) ?? [];
  const cabe = (l: OfficeLayout, itens: OfficeItem[]): boolean => {
    const ids = new Set(itens.map((i) => i.id));
    return itens.every((i, k) => !placeProblem({ ...l, itens: [...l.itens.filter((o) => !ids.has(o.id)), ...itens.slice(0, k)] }, i));
  };
  const troca = (novos: OfficeItem[], motivo = 'Não cabe aí.') => {
    if (!draft) return false;
    if (!cabe(draft, novos)) { setAviso(motivo); return false; }
    const m = new Map(novos.map((i) => [i.id, i]));
    commit({ ...draft, itens: draft.itens.map((i) => m.get(i.id) ?? i) });
    return true;
  };
  const rotate = () => {
    if (tool.tipo === 'novo') setToolRaw({ ...tool, item: { ...tool.item, rot: addRot(tool.item.rot, 1) } });
    else if (escolhidos.length) troca(escolhidos.length === 1 ? [{ ...escolhidos[0]!, rot: addRot(escolhidos[0]!.rot, 1) }] : turnGroup(escolhidos), 'Sem espaço para girar.');
  };
  const nudge = (dx: number, dy: number) => { if (escolhidos.length) troca(escolhidos.map((i) => ({ ...i, x: i.x + dx, y: i.y + dy }))); };
  const patch = (p: Partial<OfficeItem>) => { if (draft) commit({ ...draft, itens: draft.itens.map((i) => (sel.has(i.id) ? { ...i, ...p } : p.agente && i.agente === p.agente ? { ...i, agente: undefined } : p.central && i.central ? { ...i, central: undefined } : i)) }); };
  const remove = () => { if (draft && sel.size) { commit({ ...draft, itens: draft.itens.filter((i) => !sel.has(i.id)) }); setSel(new Set()); } };
  const copy = () => { clip.current = escolhidos; };
  const paste = (itens = clip.current) => {
    if (!draft || !itens.length) return;
    // Procura o canto mais perto onde o grupo todo cabe.
    for (let r = 1; r < 40; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const novos = itens.map(({ agente: _a, central: _c, ...i }) => ({ ...i, id: itemId(), x: i.x + dx, y: i.y + dy }));
      if (!cabe(draft, novos)) continue;
      commit({ ...draft, itens: [...draft.itens, ...novos] });
      setSel(new Set(novos.map((i) => i.id)));
      return;
    }
    setAviso('Sem espaço para a cópia. Aumente a sala primeiro.');
  };

  const pinta = (p: P, piso: FloorId | null) => {
    setDraft((l) => {
      const k = `${p.x},${p.y}`;
      if (!l || (l.pintura[k] ?? null) === piso || !spaceAt(l, p.x, p.y)) return l;
      const pintura = { ...l.pintura };
      if (piso) pintura[k] = piso; else delete pintura[k];
      return { ...l, pintura };
    });
  };

  /** Canto do móvel novo para ele ficar centrado no cursor. */
  const novoItem = (p: P): OfficeItem | undefined => {
    if (tool.tipo !== 'novo') return undefined;
    const f = footprint({ ...tool.item, x: 0, y: 0 });
    return { ...tool.item, id: 'novo', x: p.x - Math.floor(f.w / 2), y: p.y - Math.floor(f.h / 2) };
  };
  /** Um clique da ferramenta de ligar: a primeira sala e depois a segunda. */
  const ligaEm = (id: string) => {
    if (!draft || tool.tipo !== 'ligar') return;
    const nome = (x: string) => spacesOf(draft).find((s) => s.id === x)?.nome ?? '';
    setAviso(undefined);
    if (!tool.de) { setToolRaw({ tipo: 'ligar', de: id }); setEspaco(id); return; }
    if (tool.de === id) { setToolRaw({ tipo: 'ligar' }); return; }
    if (linked(draft, tool.de, id)) { setAviso(`${nome(tool.de)} e ${nome(id)} já estão ligadas.`); return; }
    commit(toggleLink(draft, tool.de, id));
    setToolRaw({ tipo: 'ligar', feita: `${nome(tool.de)} e ${nome(id)}` });
  };
  const down = (p: P, item: OfficeItem | undefined, e: { shiftKey: boolean; ctrlKey: boolean }): boolean => {
    if (!draft) return false;
    if (tool.tipo === 'ligar') { const s = spaceAt(draft, p.x, p.y); if (s) ligaEm(s.id); return !!s; }
    if (tool.tipo === 'pintar') {
      hist.current.antes = [...hist.current.antes.slice(-79), draft];
      hist.current.depois = [];
      setDrag({ tipo: 'pinta' });
      pinta(p, tool.piso);
      return true;
    }
    if (tool.tipo === 'novo') {
      const i = novoItem(p)!;
      const erro = placeProblem(draft, i);
      if (erro) { setAviso(erro.tipo === 'fora' ? 'Fora das salas.' : `Em cima de ${FURNITURE[erro.com!.tipo].nome.toLowerCase()}.`); return true; }
      commit({ ...draft, itens: [...draft.itens, { ...i, id: itemId() }] });
      return true;
    }
    if (tool.tipo === 'sala') {
      const s = tool.sala;
      const x = p.x - Math.floor(s.w / 2), y = p.y - Math.floor(s.h / 2);
      const l = applyTemplate(draft, s, x, y);
      if (!spacesOf(draft).some((e) => inside(e, { x, y, w: s.w, h: s.h })) || l.itens.slice(draft.itens.length).some((i) => placeProblem(draft, i))) { setAviso('O conjunto não cabe aí.'); return true; }
      commit(l);
      setToolRaw({ tipo: 'mover' });
      return true;
    }
    if (item) {
      let ids = new Set(sel);
      if (e.shiftKey || e.ctrlKey) { if (ids.has(item.id)) ids.delete(item.id); else ids.add(item.id); } else if (!ids.has(item.id)) ids = new Set([item.id]);
      setSel(ids);
      if (ids.has(item.id)) setDrag({ tipo: 'itens', de: p, dx: 0, dy: 0, ids });
      return true;
    }
    if (e.shiftKey) { setDrag({ tipo: 'area', de: p, ate: p }); return true; }
    setSel(new Set());
    return false;
  };
  const move = (p: P) => {
    setCursor((c) => (c?.x === p.x && c.y === p.y ? c : p));
    if (!drag) return;
    if (drag.tipo === 'pinta' && tool.tipo === 'pintar') pinta(p, tool.piso);
    else if ((drag.tipo === 'itens' || drag.tipo === 'espaco') && (drag.dx !== p.x - drag.de.x || drag.dy !== p.y - drag.de.y)) setDrag({ ...drag, dx: p.x - drag.de.x, dy: p.y - drag.de.y });
    else if (drag.tipo === 'area') setDrag({ ...drag, ate: p });
  };
  const up = () => {
    if (!drag || !draft) return;
    if (drag.tipo === 'itens' && (drag.dx || drag.dy)) troca(draft.itens.filter((i) => drag.ids.has(i.id)).map((i) => ({ ...i, x: i.x + drag.dx, y: i.y + drag.dy })));
    if (drag.tipo === 'area') {
      const x0 = Math.min(drag.de.x, drag.ate.x), x1 = Math.max(drag.de.x, drag.ate.x) + 1, y0 = Math.min(drag.de.y, drag.ate.y), y1 = Math.max(drag.de.y, drag.ate.y) + 1;
      setSel(new Set(draft.itens.filter((i) => { const r = footprint(i); return r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0; }).map((i) => i.id)));
    }
    if (drag.tipo === 'pinta') ver((n) => n + 1);
    if (drag.tipo === 'espaco' && previa && (drag.dx || drag.dy)) { if (previa.layout) commit(previa.layout); else setAviso(previa.erro); }
    setDrag(null);
  };

  /** Itens como aparecem agora (com o arrasto em andamento) e os que não cabem. */
  const cena = useMemo(() => {
    if (!draft) return undefined;
    if (drag?.tipo !== 'itens' || (!drag.dx && !drag.dy)) return { itens: draft.itens, ruins: new Set<string>() };
    const itens = draft.itens.map((i) => (drag.ids.has(i.id) ? { ...i, x: i.x + drag.dx, y: i.y + drag.dy } : i));
    return { itens, ruins: new Set(itens.filter((i) => drag.ids.has(i.id) && placeProblem(draft, i, drag.ids)).map((i) => i.id)) };
  }, [draft, drag]);
  const fantasmas = useMemo((): { item: OfficeItem; ruim: boolean }[] => {
    if (!draft || !cursor) return [];
    if (tool.tipo === 'novo') { const i = novoItem(cursor)!; return [{ item: i, ruim: !!placeProblem(draft, i) }]; }
    if (tool.tipo === 'sala') return tool.sala.itens.map((i, k) => { const item = { ...i, id: `s${k}`, x: i.x + cursor.x - Math.floor(tool.sala.w / 2), y: i.y + cursor.y - Math.floor(tool.sala.h / 2) }; return { item, ruim: !!placeProblem(draft, item) }; });
    return [];
  }, [draft, cursor, tool]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- salas e corredores
  const espaco: Space | undefined = draft ? spacesOf(draft).find((s) => s.id === espacoId) ?? spacesOf(draft)[0] : undefined;
  const tenta = (f: (l: OfficeLayout) => OfficeLayout) => { if (draft) try { commit(f(draft)); } catch (e) { setAviso((e as Error).message); } };
  const grab = (alca: Grip, p: P) => { setEspaco(alca.id); setSel(new Set()); setDrag({ tipo: 'espaco', alca, de: p, dx: 0, dy: 0 }); };
  /** Como a sala fica se soltar agora. */
  const previa = useMemo((): { rect: Rect; layout?: OfficeLayout; erro?: string } | undefined => {
    if (!draft || drag?.tipo !== 'espaco') return undefined;
    const s = spacesOf(draft).find((o) => o.id === drag.alca.id)!;
    const { lado } = drag.alca;
    const n = lado === 'direita' ? drag.dx : lado === 'esquerda' ? -drag.dx : lado === 'baixo' ? drag.dy : -drag.dy;
    const at = lado ? { x: s.x, y: s.y } : snapSpace(draft, s.id, s.x + drag.dx, s.y + drag.dy);
    const rect = !lado ? { ...at, w: s.w, h: s.h }
      : lado === 'direita' || lado === 'esquerda' ? { x: lado === 'esquerda' ? Math.min(s.x - n, s.x + s.w - 1) : s.x, y: s.y, w: Math.max(1, s.w + n), h: s.h }
        : { x: s.x, y: lado === 'cima' ? Math.min(s.y - n, s.y + s.h - 1) : s.y, w: s.w, h: Math.max(1, s.h + n) };
    try { return { rect, layout: lado ? resizeSpace(draft, s.id, lado, n) : moveSpace(draft, s.id, at.x, at.y) }; } catch (e) { return { rect, erro: (e as Error).message }; }
  }, [draft, drag]);
  const novoEspaco = (que: NewSpace, lado?: Side) => {
    if (!draft || !espaco) return;
    const o = { de: espaco.id, lado, modelo: modeloNovo };
    try { const r = que === 'sala-corredor' ? addRoomByHall(draft, o) : addSpace(draft, { ...o, corredor: que === 'corredor' }); commit(r.layout); setSel(new Set()); setEspaco(r.id); } catch (e) { setAviso((e as Error).message); }
  };
  const load = (v: unknown) => { try { commit(cleanLayout(v)); setSel(new Set()); } catch (e) { setAviso((e as Error).message); } };

  return {
    draft, ativo: !!draft, tool, setTool, sel, setSel, drag, cursor, aviso, setAviso, start, stop, commit, undo, redo, podeDesfazer: hist.current.antes.length > 0, podeRefazer: hist.current.depois.length > 0,
    escolhidos, rotate, nudge, patch, remove, copy, paste, duplicate: () => paste(escolhidos), down, move, up, leave: () => setCursor(null), cena, fantasmas, load,
    aba, setAba, espaco, setEspaco, previa, grab, novoEspaco, modeloNovo, setModeloNovo,
    /** As alças e os botões das salas aparecem na planta. */
    gizmos: !!draft && aba === 'espaco' && !sel.size && tool.tipo !== 'ligar', ligaEm,
    traz: (k: AgentKey) => { if (espaco) tenta((l) => seatAgent(l, espaco.id, k)); },
    tamanho: (w: number, h: number) => { if (espaco) tenta((l) => setSpaceSize(l, espaco.id, w, h)); },
    mudaEspaco: (p: Partial<Pick<Space, 'nome' | 'piso' | 'parede' | 'projeto'>>) => { if (espaco) tenta((l) => updateSpace(l, espaco.id, p)); },
    tiraEspaco: () => { if (espaco) tenta((l) => removeSpace(l, espaco.id)); },
    liga: (id: string) => { if (espaco) tenta((l) => toggleLink(l, espaco.id, id)); },
  };
}
export type Editor = ReturnType<typeof useEditor>;
