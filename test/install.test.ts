import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { cleanEnv, INSTALLERS, installCli, installCommand, installPlan, installProblem, installStage, isStandaloneCodex, type InstallStage } from '../src/engine/install.ts';
import { accountStatus } from '../src/engine/login.ts';
import { isWin, widenPath } from '../src/engine/platform.ts';

/** Instalador falso: um script do Node no lugar do PowerShell. */
const falso = (js: string) => ({ file: process.execPath, args: ['-e', js] });

test('instalar: só os endereços oficiais, por https', () => {
  for (const m of ['claude', 'codex'] as const) {
    for (const url of Object.values(INSTALLERS[m])) assert.match(url, /^https:\/\/(claude\.ai|chatgpt\.com)\//);
    assert.ok(installCommand(m, true).args.at(-1)!.includes(INSTALLERS[m].win));
    assert.ok(installCommand(m, false).args.at(-1)!.includes(INSTALLERS[m].unix));
    // O que a tela mostra antes do clique é o que roda.
    for (const win of [true, false]) {
      assert.deepEqual(installPlan(m, win), { url: INSTALLERS[m][win ? 'win' : 'unix'], comando: installCommand(m, win).args.at(-1) });
    }
  }
});

test('instalar: etapas e fim com sucesso', async () => {
  const etapas: InstallStage[] = [];
  await installCli('claude', { command: falso("console.log('Setting up Claude Code...')"), onStage: (e) => etapas.push(e) }).done;
  assert.deepEqual(etapas, ['baixando', 'instalando']);
  assert.equal(installStage('==> Downloading Codex CLI'), 'baixando');
  assert.equal(installStage('==> PATH updated for future PowerShell sessions.'), 'instalando');
});

test('instalar: o Codex roda sem perguntas', async () => {
  await installCli('codex', { command: falso("process.exit(process.env.CODEX_NON_INTERACTIVE === '1' ? 0 : 1)") }).done;
});

test('instalar: o script baixado não vê tokens nem o que mais estiver no ambiente do Cardume', async () => {
  const limpo = cleanEnv({ Path: 'x', HTTPS_PROXY: 'http://proxy', ANTHROPIC_API_KEY: 'a', GITHUB_TOKEN: 'b', CARDUME_HUB_TOKEN: 'c', NODE_OPTIONS: '-r x', BASH_ENV: 'y' });
  assert.deepEqual(limpo, { Path: 'x', HTTPS_PROXY: 'http://proxy' });
  process.env.CARDUME_TESTE_SEGREDO = 'nao-vaza';
  try {
    await installCli('claude', { command: falso("process.exit(process.env.CARDUME_TESTE_SEGREDO || !(process.env.PATH || process.env.Path) ? 1 : 0)") }).done;
  } finally {
    delete process.env.CARDUME_TESTE_SEGREDO;
  }
});

test('instalar: falha vira motivo claro, com a saída em seguida', async () => {
  const run = installCli('claude', { command: falso("console.error('Failed to get latest version: x'); process.exit(1)") });
  await assert.rejects(run.done, (e: Error) => {
    const [motivo, detalhe] = e.message.split('\n\n');
    return /internet/.test(motivo!) && /Failed to get latest/.test(detalhe!);
  });
  assert.match(installProblem('Checksum verification failed'), /incompleto/);
  assert.match(installProblem('Claude Code does not support 32-bit Windows.'), /64 bits/);
  assert.match(installProblem('Access is denied.'), /antivírus/);
  assert.match(installProblem('not available in your region'), /país/);
  assert.equal(installProblem('outra coisa'), 'A instalação não terminou.');
});

test('instalar: cancelar e tempo esgotado param o instalador', async () => {
  const preso = falso('setInterval(() => {}, 1000)');
  const run = installCli('codex', { command: preso });
  setTimeout(() => run.cancel(), 200);
  await assert.rejects(run.done, /Instalação cancelada/);
  await assert.rejects(installCli('codex', { command: preso, timeoutMs: 200 }).done, /demorou demais/);
});

test('instalar: a pasta criada pela instalação entra no PATH sem reabrir', { skip: !isWin }, () => {
  const antes = { path: process.env.PATH, local: process.env.LOCALAPPDATA };
  const dir = mkdtempSync(join(tmpdir(), 'cardume-path-'));
  const bin = join(dir, 'Programs', 'OpenAI', 'Codex', 'bin');
  try {
    process.env.LOCALAPPDATA = dir;
    widenPath();
    assert.ok(!process.env.PATH!.split(delimiter).includes(bin));
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, 'codex.exe'), '');
    widenPath();
    widenPath();
    assert.equal(process.env.PATH!.split(delimiter).filter((d) => d === bin).length, 1);
  } finally {
    process.env.PATH = antes.path;
    process.env.LOCALAPPDATA = antes.local;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('instalar: reconhece o Codex do instalador oficial', () => {
  assert.ok(isStandaloneCodex('C:\\Users\\ana\\AppData\\Local\\Programs\\OpenAI\\Codex\\bin\\codex.exe'));
  assert.ok(isStandaloneCodex('/home/ana/.local/bin/codex'));
  assert.ok(!isStandaloneCodex('C:\\Users\\ana\\AppData\\Roaming\\npm\\codex.cmd'));
});

test('login: Codex sem app-server cai no login status', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cardume-codex-'));
  try {
    const bin = join(dir, 'codex.cjs');
    writeFileSync(bin, "if (process.argv[2] === 'login') { console.log('Logged in using ChatGPT'); process.exit(0); } process.exit(1);");
    assert.equal((await accountStatus('codex', dir, bin)).loggedIn, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
