// Instala o Claude Code e o Codex pelo instalador oficial de cada um, a pedido da pessoa (botão "Instalar").
// Os dois instaladores baixam do site do fabricante, conferem o SHA-256 e gravam na pasta do usuário:
// não precisam de Node, de terminal nem de administrador. O Cardume só roda o script e acompanha a saída.
// Antes do clique a pessoa vê o endereço e o comando (`installPlan`), e o script roda só com as variáveis de `cleanEnv`:
// é código baixado da internet, e os tokens que estiverem no ambiente do Cardume não são da conta dele.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { EngineName } from './types.ts';
import { isWin, killTree } from './platform.ts';

/** Endereços oficiais. Só estes: nunca vêm da interface, de um agente ou de um repositório. */
export const INSTALLERS: Record<EngineName, { win: string; unix: string }> = {
  claude: { win: 'https://claude.ai/install.ps1', unix: 'https://claude.ai/install.sh' },
  codex: { win: 'https://chatgpt.com/codex/install.ps1', unix: 'https://chatgpt.com/codex/install.sh' },
};

export type InstallStage = 'baixando' | 'instalando';

export interface InstallRun {
  done: Promise<void>;
  cancel(): void;
}

/** Comando que roda o instalador oficial neste sistema. */
export function installCommand(engine: EngineName, windows = isWin): { file: string; args: string[] } {
  if (!windows) {
    const sh = engine === 'claude' ? 'bash' : 'sh';
    // Baixa tudo antes de rodar: uma conexão que cai no meio não executa um script pela metade.
    return { file: '/bin/bash', args: ['-c', `instalador="$(curl --proto '=https' -fsSL ${INSTALLERS[engine].unix})" && printf '%s\\n' "$instalador" | ${sh}`] };
  }
  const sistema = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  // UseBasicParsing: sem ele, o Invoke-WebRequest do PowerShell 5.1 pode parar num aviso que ninguém vê.
  const script = [
    "$ErrorActionPreference = 'Stop'",
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    '[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12',
    "$PSDefaultParameterValues['Invoke-WebRequest:UseBasicParsing'] = $true",
    `$instalador = Invoke-RestMethod -Uri '${INSTALLERS[engine].win}'`,
    'Invoke-Expression $instalador',
  ].join('; ');
  return { file: existsSync(sistema) ? sistema : 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script] };
}

/** O que o botão Instalar vai rodar, para a pessoa ver antes. */
export interface InstallPlan {
  url: string;
  comando: string;
}

export function installPlan(engine: EngineName, windows = isWin): InstallPlan {
  const { args } = installCommand(engine, windows);
  return { url: INSTALLERS[engine][windows ? 'win' : 'unix'], comando: args.at(-1)! };
}

/** Variáveis que o instalador recebe: as do sistema, as pastas do usuário, o proxy e os certificados. Nada mais passa. */
const ENV_OK = new Set([
  'PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'OS', 'PROCESSOR_ARCHITECTURE', 'PROCESSOR_ARCHITEW6432', 'NUMBER_OF_PROCESSORS',
  'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMW6432', 'PUBLIC',
  'TEMP', 'TMP', 'TMPDIR', 'USERNAME', 'USERDOMAIN', 'COMPUTERNAME', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'TERM', 'LANG', 'LC_ALL', 'LC_CTYPE',
  'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_BIN_HOME', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY',
  'SSL_CERT_FILE', 'SSL_CERT_DIR', 'CURL_CA_BUNDLE',
]);

export function cleanEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([k]) => ENV_OK.has(k.toUpperCase())));
}

/** Em que pé está, pelo que o instalador já escreveu. */
export function installStage(output: string): InstallStage {
  return /Setting up Claude Code|PATH (updated|is already)|is already (first )?on PATH/i.test(output) ? 'instalando' : 'baixando';
}

/** Motivo na língua de quem usa. */
export function installProblem(output: string): string {
  if (/32-bit/i.test(output)) return 'Este programa precisa de um Windows de 64 bits.';
  if (/not available in your region|supported-countries/i.test(output)) {
    return 'O site respondeu com uma página inesperada. A internet pode estar bloqueando o endereço, ou o serviço não funciona no seu país.';
  }
  if (/checksum|digest/i.test(output)) return 'O arquivo baixado veio incompleto ou alterado, e foi descartado. Tente de novo.';
  if (/access is denied|acesso negado|permission denied|blocked|bloquead|constrainedlanguage|virus|vírus/i.test(output)) {
    return 'O Windows ou o antivírus bloqueou a instalação. Num computador da empresa, peça ajuda ao suporte.';
  }
  if (/not enough space|espaço (suficiente|insuficiente)|no space left/i.test(output)) return 'Falta espaço no disco. Libere espaço e tente de novo.';
  if (/failed to (get|download)|could not be resolved|resolvido|unable to connect|conectar|connection|conexão|timed? ?out|tempo limite|could not resolve|proxy|403|SSL|TLS/i.test(output)) {
    return 'Não deu para baixar. Confira a internet (ou a VPN e o proxy da empresa) e tente de novo.';
  }
  return 'A instalação não terminou.';
}

const limpa = (s: string) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '');

/**
 * Roda o instalador. O erro sai como "motivo\n\nfim da saída": a interface mostra o motivo e guarda o resto em "detalhes".
 */
export function installCli(
  engine: EngineName,
  opts: { onStage?: (s: InstallStage) => void; command?: { file: string; args: string[] }; timeoutMs?: number } = {},
): InstallRun {
  const { file, args } = opts.command ?? installCommand(engine);
  let parou: 'cancelada' | 'demorou' | undefined;
  const child = spawn(file, args, {
    cwd: homedir(),
    // Sem ninguém no terminal, o instalador do Codex não pergunta nada.
    env: { ...cleanEnv(), CODEX_NON_INTERACTIVE: '1' },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const para = (motivo: typeof parou) => {
    parou ??= motivo;
    if (child.pid) killTree(child.pid);
  };
  const done = new Promise<void>((resolve, reject) => {
    let out = '';
    let etapa: InstallStage = 'baixando';
    opts.onStage?.(etapa);
    const timer = setTimeout(() => para('demorou'), opts.timeoutMs ?? 20 * 60_000);
    const falha = (motivo: string) => {
      const fim = limpa(out).trim().split('\n').slice(-12).join('\n').slice(-1500);
      reject(new Error(fim ? `${motivo}\n\n${fim}` : motivo));
    };
    const onData = (c: string) => {
      out = (out + c).slice(-20_000);
      const nova = installStage(limpa(out));
      if (nova !== etapa) opts.onStage?.(etapa = nova);
    };
    child.stdout.setEncoding('utf8').on('data', onData);
    child.stderr.setEncoding('utf8').on('data', onData);
    child.on('error', (err) => { clearTimeout(timer); falha(`Não deu para abrir o instalador: ${err.message}`); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (parou === 'cancelada') reject(new Error('Instalação cancelada.'));
      else if (parou === 'demorou') falha('A instalação demorou demais e foi interrompida. Confira a internet e tente de novo.');
      else if (code === 0) resolve();
      else falha(installProblem(limpa(out)));
    });
  });
  return { done, cancel: () => para('cancelada') };
}

/** O Codex que está no PATH veio do instalador oficial (e não do npm, que se atualiza de outro jeito)? */
export function isStandaloneCodex(path: string): boolean {
  return /[\\/]OpenAI[\\/]Codex[\\/]/i.test(path) || /[\\/]\.local[\\/]bin[\\/]codex$/.test(path);
}
