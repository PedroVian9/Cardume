// Divide um markdown que ainda está chegando em blocos que não mudam mais, e o último, que ainda muda.

const CERCA = /^ {0,3}(`{3,}|~{3,})/;
/** Linha que pode continuar o bloco de cima mesmo depois de uma linha em branco: item de lista, recuo, citação, tabela. */
const CONTINUA = /^(\s|[-*+]\s|\d+[.)]\s|>|\|)/;

/** Os blocos, na ordem; juntos com uma linha em branco entre eles, são o texto de novo. */
export function markdownBlocks(texto: string): string[] {
  const linhas = texto.split('\n');
  const out: string[] = [];
  let ini = 0;
  let cerca: string | undefined;
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]!;
    const m = CERCA.exec(l)?.[1];
    if (cerca) {
      if (m && m[0] === cerca[0] && m.length >= cerca.length && !l.trim().slice(m.length).trim()) cerca = undefined;
      continue;
    }
    // Só corta onde o que vem depois começa sozinho: texto, título ou bloco de código na primeira coluna.
    if (i > ini && l.trim() && !linhas[i - 1]!.trim() && !CONTINUA.test(l)) {
      const bloco = linhas.slice(ini, i - 1).join('\n');
      if (bloco.trim()) { out.push(bloco); ini = i; }
    }
    if (m) cerca = m;
  }
  out.push(linhas.slice(ini).join('\n'));
  return out;
}
