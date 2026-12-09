export interface Question {
  pergunta: string;
  opcoes?: string[];
  /** Explicação de cada opção, na mesma ordem de `opcoes` (vazia quando não há). */
  descricoes?: string[];
  /** Permite marcar várias opções e enviar juntas. */
  multipla?: boolean;
}

export const QUESTION_INSTRUCTION = [
  'Se tiver a ferramenta perguntar, use-a para pedir a decisão ao usuário (pergunta, opcoes com rotulo e descricao, multipla) e encerre o turno; nesse caso não escreva o bloco abaixo.',
  'Sem essa ferramenta, se precisar de uma resposta do usuário antes de continuar, encerre o turno com um bloco pergunta, sem escrever nada depois dele.',
  'Sempre que houver respostas prováveis, liste-as em opcoes (2 a 4, curtas); o usuário ainda pode digitar outra resposta.',
  '```pergunta',
  '{"pergunta":"Qual ambiente devo usar?","opcoes":[{"rotulo":"Teste","descricao":"Banco e serviços de teste"},{"rotulo":"Homologação","descricao":"Ambiente da equipe"}],"multipla":false}',
  '```',
  'Em trabalho com 3 ou mais passos, use a ferramenta de plano (plano, ou update_plan se for essa a que você tem) para montar a lista de tarefas antes de começar e atualizá-la ao concluir cada passo; não escreva a lista em texto.',
  'Cada opção pode ser só um texto ou um objeto com rotulo e descricao (opcional). Use "multipla":true quando mais de uma opção puder valer.',
  'Espere a resposta no próximo turno. Se o passo pede um bloco JSON de respostas, entregue-o somente quando o passo terminar.',
].join('\n');

type Marker = 'pergunta' | 'proposta';

const opening = (marker: Marker) => new RegExp('(?:^|\\r?\\n)[ \\t]*```' + marker + '(?=[ \\t\\r\\n]|$)', 'g');

export function finalBlock(texto: string, marker: Marker): { texto: string; payload: string } | undefined {
  const start = [...texto.matchAll(opening(marker))].at(-1);
  if (!start) return;
  const tail = /^[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```\s*$/.exec(texto.slice(start.index + start[0].length));
  if (tail) return { texto: texto.slice(0, start.index).trimEnd(), payload: tail[1]! };
}

export function extractQuestion(texto: string): { texto: string; pergunta?: Question } {
  // O último bloco vale mesmo que o modelo tenha escrito texto depois dele: o texto é mantido.
  const start = [...texto.matchAll(opening('pergunta'))].at(-1);
  if (!start) return { texto };
  const rest = texto.slice(start.index + start[0].length);
  const m = /^[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(rest);
  if (!m) return { texto };
  try {
    const value = JSON.parse(m[1]!);
    if (typeof value?.pergunta !== 'string' || !value.pergunta.trim()) return { texto };
    const raw: unknown = value.opcoes;
    const list = Array.isArray(raw) ? raw : undefined;
    const opts = list?.map((o) => typeof o === 'string' ? { rotulo: o, descricao: '' }
      : { rotulo: o?.rotulo ?? o?.label, descricao: o?.descricao ?? o?.description ?? '' });
    if (raw !== undefined && (!opts || opts.some((o) => typeof o.rotulo !== 'string' || !o.rotulo.trim() || typeof o.descricao !== 'string'))) {
      return { texto };
    }
    const pergunta: Question = { pergunta: value.pergunta.trim() };
    if (opts) {
      pergunta.opcoes = opts.map((o) => o.rotulo.trim());
      if (opts.some((o) => o.descricao.trim())) pergunta.descricoes = opts.map((o) => o.descricao.trim());
    }
    if (value.multipla === true && opts?.length) pergunta.multipla = true;
    const depois = m[2]!.trim();
    // O modelo costuma repetir a pergunta no texto logo antes do card: fica só o card.
    const antes = texto.slice(0, start.index).trimEnd();
    const semEco = antes.split('\n').at(-1)?.trim() === pergunta.pergunta ? antes.slice(0, antes.lastIndexOf('\n') + 1).trimEnd() : antes;
    return { texto: [semEco, depois].filter(Boolean).join('\n\n'), pergunta };
  } catch {
    return { texto };
  }
}

export function hideStreamingBlock(texto: string, marker: Marker): string {
  const start = texto.search(opening(marker));
  return start < 0 ? texto : texto.slice(0, start).trimEnd();
}
