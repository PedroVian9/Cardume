import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseClaudeUsage, parseCodexUsage, windowName } from '../src/engine/usage.ts';
import type { UsageInfo } from '../src/engine/usage.ts';
import { createUsageGate } from '../src/engine/usage-gate.ts';

test('limites do Claude: 5 horas e a semanal que mais aperta', () => {
  const u = parseClaudeUsage({
    subscription_type: 'max',
    rate_limits_available: true,
    rate_limits: {
      five_hour: { utilization: 34, resets_at: '2026-12-08T01:13:00Z' },
      seven_day: { utilization: 21, resets_at: '2026-12-11T22:13:00Z' },
      seven_day_opus: { utilization: 40, resets_at: null },
    },
  });
  assert.equal(u.plano, 'Max');
  assert.deepEqual(u.janelas.map((j) => [j.nome, j.usadoPct]), [['5 horas', 34], ['Semanal', 40]]);
  assert.equal(u.janelas[0]!.renovaEm, Date.parse('2026-12-08T01:13:00Z'));
  assert.match(parseClaudeUsage({ rate_limits_available: false, rate_limits: null }).erro!, /não tem limites/);
});

test('limites do Codex: janelas por duração, reset em segundos', () => {
  const u = parseCodexUsage({ rateLimits: { primary: { usedPercent: 1, windowDurationMins: 43200, resetsAt: 1799076331 }, secondary: null, planType: 'free' } });
  assert.equal(u.plano, 'Free');
  assert.deepEqual(u.janelas, [{ nome: 'Mensal', minutos: 43200, usadoPct: 1, renovaEm: 1799076331000 }]);
  assert.equal(windowName(300), '5 horas');
  assert.equal(windowName(10080), 'Semanal');
});

test('conta com limites mas sem números é falha de leitura, não "sem limites"', () => {
  const u = parseClaudeUsage({ subscription_type: 'team', rate_limits_available: true, rate_limits: null });
  assert.equal(u.falhou, true);
  assert.match(u.erro!, /Não deu para ler/);
  assert.equal(u.plano, 'Team');
  assert.equal(parseClaudeUsage({ rate_limits_available: false, rate_limits: null }).falhou, undefined);
});

test('falha espera 5, 10, 20 min... até 1 hora, mesmo pelo botão, e mantém a última leitura boa', async () => {
  let agora = 0;
  let falha = false;
  let leituras = 0;
  const gate = createUsageGate(() => agora);
  const read = async (): Promise<UsageInfo> => {
    leituras++;
    return falha ? { motor: 'claude', janelas: [], falhou: true, erro: 'x', lidoEm: agora }
      : { motor: 'claude', janelas: [{ nome: '5 horas', minutos: 300, usadoPct: 40 }], lidoEm: agora };
  };
  const MIN = 60_000;
  const boa = await gate.get('c', read);
  agora += 3 * MIN;
  await gate.get('c', read);
  assert.equal(leituras, 1);

  falha = true;
  agora += MIN;
  assert.equal(await gate.get('c', read), boa);
  assert.equal(leituras, 2);
  for (const espera of [5, 10, 20, 40, 60, 60]) {
    const antes: number = leituras;
    agora += espera * MIN - 1;
    assert.equal(await gate.get('c', read, true), boa);
    assert.equal(leituras, antes);
    agora += 1;
    await gate.get('c', read);
    assert.equal(leituras, antes + 1);
  }

  gate.clear();
  assert.equal((await gate.get('c', read)).erro, 'x');
});

test('botão relê depois de 10 s, e janela renovada relê sozinha', async () => {
  let agora = 0;
  let leituras = 0;
  const gate = createUsageGate(() => agora);
  const read = async (): Promise<UsageInfo> => {
    leituras++;
    return { motor: 'claude', janelas: [{ nome: '5 horas', minutos: 300, usadoPct: 40, renovaEm: 60_000 }], lidoEm: agora };
  };
  await gate.get('c', read);
  agora = 9_000;
  await gate.get('c', read, true);
  assert.equal(leituras, 1);
  agora = 10_000;
  await gate.get('c', read, true);
  assert.equal(leituras, 2);
  agora = 60_000;
  await gate.get('c', read);
  assert.equal(leituras, 3);
});
