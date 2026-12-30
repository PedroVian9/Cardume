import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODELOS = fileURLToPath(new URL('../resources/support-tools/', import.meta.url));
const roda = (bin: string, args: string[]) => spawnSync(bin, args, { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
const PY = ['python3', 'python'].find((b) => /^Python 3\./.test(roda(b, ['--version']).stdout ?? ''));
const semPython = PY ? false : 'sem Python 3 nesta máquina';

test('validar-xml-api: o id do serviço não leva para fora de servicos/', { skip: semPython }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'cardume-xml-'));
  try {
    cpSync(join(MODELOS, 'validar-xml-api'), join(dir, 'skill'), { recursive: true });
    const doc = join(dir, 'doc.md');
    writeFileSync(doc, '# Doc\n');
    const preparar = (id: string) => roda(PY!, [join(dir, 'skill', 'scripts', 'preparar_servico.py'), '--servico', id, '--doc', doc]);
    for (const id of ['../../fora', '..', '.', 'a/b', 'a\\b', join(dir, 'fora'), 'x.']) {
      const r = preparar(id);
      assert.notEqual(r.status, 0, id);
      assert.match(r.stderr, /Id de servico invalido/, id);
    }
    assert.equal(existsSync(join(dir, 'fora')), false);
    mkdirSync(join(dir, 'alvo'));
    symlinkSync(join(dir, 'alvo'), join(dir, 'skill', 'servicos', 'atalho'), 'junction');
    assert.match(preparar('atalho').stderr, /link para fora/);
    assert.equal(existsSync(join(dir, 'alvo', 'documentacao.md')), false);
    // Um id normal passa da conferência (e para depois, por não ter WSDL).
    assert.doesNotMatch(preparar('pedidos-v1').stderr, /invalido|link para fora/);
    assert.ok(existsSync(join(dir, 'skill', 'servicos', 'pedidos-v1', 'documentacao.md')));
    assert.match(roda(PY!, [join(dir, 'skill', 'scripts', 'validar_xml.py'), '--servico', '../x', '--arquivo', doc]).stderr, /Id de servico invalido/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('comparar-extracoes: o CSV gravado não leva fórmula para o Excel e compara igual à origem', { skip: semPython }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'cardume-csv-'));
  try {
    const script = join(MODELOS, 'comparar-extracoes', 'comparar.py');
    const a = join(dir, 'a.csv');
    const b = join(dir, 'b.csv');
    writeFileSync(a, 'id;nome;valor\n1;=HYPERLINK("http://x");-10,5\n2;@SUM(A1);+3\n3;-2+cmd|x;7\n');
    writeFileSync(b, 'id;nome;valor\n1;=1+1;-11\n2;@SUM(A1);+3\n3;-2+cmd|x;7\n');
    assert.equal(roda(PY!, ['-I', script, 'ler', a, '--saida', join(dir, 'lido')]).status, 0);
    const lido = join(dir, 'lido', 'dados.csv');
    const texto = readFileSync(lido, 'utf8');
    assert.match(texto, /'=HYPERLINK/);
    assert.match(texto, /'@SUM/);
    assert.match(texto, /'-2\+cmd/);
    assert.match(texto, /;-10,5\r?\n/, 'número negativo fica como está');
    assert.match(texto, /;\+3\r?\n/);
    assert.equal(roda(PY!, ['-I', script, 'comparar', a, lido, '--chave', 'id', '--saida', join(dir, 'igual')]).status, 0, 'ida e volta');
    assert.equal(roda(PY!, ['-I', script, 'comparar', a, b, '--chave', 'id', '--saida', join(dir, 'dif')]).status, 1);
    const dif = readFileSync(join(dir, 'dif', 'diferencas.csv'), 'utf8');
    assert.match(dif, /'=1\+1/);
    assert.doesNotMatch(dif, /(^|[;"])=/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
