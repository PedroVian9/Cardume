// Arquivos da pasta de trabalho de uma conversa, só leitura, para o "PC" do agente no escritório.
// Nada fora da pasta (nem por link simbólico) e nunca um arquivo de credenciais.

import { closeSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import { basename, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { isSensitivePath } from '../../engine/host-permissions.ts';
import type { OfficeFile, OfficeFileEntry } from '../../shared/office.ts';

const MAX_ITENS = 500;
const MAX_TEXTO = 256 * 1024;
const MAX_IMAGEM = 6 * 1024 * 1024;
const IMAGENS: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const PULA = new Set(['.git']);
/** Arquivos que costumam guardar segredos: aparecem na lista, sem abrir. */
const SEGREDO = /^(\.env(\..+)?|.*\.(pem|key|pfx|p12)|id_(rsa|ed25519|ecdsa)|\.npmrc|\.netrc|credentials(\..+)?)$/i;

function inside(raiz: string, caminho: string): string {
  const base = realpathSync(raiz);
  const alvo = resolve(base, caminho || '.');
  const real = realpathSync(alvo);
  const rel = relative(base, real);
  if (rel === '..' || rel.startsWith('..\\') || rel.startsWith('../') || isAbsolute(rel)) throw new Error('Este caminho fica fora da pasta de trabalho.');
  if (isSensitivePath(real)) throw new Error('Este arquivo guarda credenciais: o escritório não abre.');
  return real;
}

export function listFiles(raiz: string, caminho: string): OfficeFileEntry[] {
  const dir = inside(raiz, caminho);
  const base = realpathSync(raiz);
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => !PULA.has(d.name) && !isSensitivePath(join(dir, d.name)))
    .flatMap((d): OfficeFileEntry[] => {
      try {
        const st = statSync(join(dir, d.name));
        return [{ nome: d.name, caminho: relative(base, join(dir, d.name)).split(/[\\/]/).join('/'), pasta: st.isDirectory(), ...(st.isFile() ? { tamanho: st.size } : {}) }];
      } catch { return []; }
    })
    .sort((a, b) => Number(b.pasta) - Number(a.pasta) || a.nome.localeCompare(b.nome, 'pt-BR'))
    .slice(0, MAX_ITENS);
}

export function readFile(raiz: string, caminho: string): OfficeFile {
  const file = inside(raiz, caminho);
  const st = statSync(file);
  if (!st.isFile()) throw new Error('Isto não é um arquivo.');
  if (SEGREDO.test(basename(file))) throw new Error('Este arquivo costuma guardar senhas ou chaves: abra no seu editor.');
  const mime = IMAGENS[extname(file).toLowerCase()];
  if (mime && st.size <= MAX_IMAGEM) return { tipo: 'imagem', dataUrl: `data:${mime};base64,${readFileSync(file).toString('base64')}` };
  const buf = Buffer.alloc(Math.min(st.size, MAX_TEXTO));
  const fd = openSync(file, 'r');
  try { readSync(fd, buf, 0, buf.length, 0); } finally { closeSync(fd); }
  if (buf.subarray(0, 8000).includes(0)) return { tipo: 'binario', tamanho: st.size };
  return { tipo: 'texto', texto: buf.toString('utf8'), cortado: st.size > MAX_TEXTO };
}
