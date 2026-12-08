import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseClaudeUsage, parseCodexUsage, windowName } from '../src/engine/usage.ts';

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
