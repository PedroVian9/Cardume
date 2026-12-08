#!/usr/bin/env node
// CLI falso para os testes: grava os argumentos recebidos e imprime uma saída gravada.
import { readFileSync, writeFileSync } from 'node:fs';

const record = process.env.FAKE_RECORD;
if (record) {
  writeFileSync(record, JSON.stringify({
    args: process.argv.slice(2),
    cwd: process.cwd(),
    claudeConfigDir: process.env.CLAUDE_CONFIG_DIR ?? null,
    codexHome: process.env.CODEX_HOME ?? null,
  }));
}

if (process.env.FAKE_STDERR) process.stderr.write(process.env.FAKE_STDERR);
if (process.env.FAKE_OUTPUT) process.stdout.write(readFileSync(process.env.FAKE_OUTPUT, 'utf8'));
process.exit(Number(process.env.FAKE_EXIT ?? 0));
