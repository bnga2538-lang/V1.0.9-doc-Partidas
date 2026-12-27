import {replayDozens} from './motor109.mjs';

export const VERSION = 'E V1.0.9 LAB';
export const INITIAL_BANK = 500;

function stakesFor(dozen) {
  return Object.fromEntries(dozen?.nums.map(number => [
    number, {dozen: dozen.unit, total: dozen.unit},
  ]) ?? []);
}

export function replayLab(hist, mode, {capital = null, audit = true} = {}) {
  if (capital !== null && (!Number.isSafeInteger(capital) || capital < 0)) {
    throw Error('Caja inválida');
  }
  const base = replayDozens(hist, mode);
  const summary = {
    net: 0, exposure: 0, bets: 0, hits: 0, exhaustions: 0,
    peak: 0, minimum: 0, maxDrawdown: 0, capitalRequired: 0,
  };
  const rows = [];
  let idle = 0;
  let stoppedAt = null;
  let unfinished = false;

  for (const row of base.rows) {
    const dozen = row.bets[0] ?? null;
    const exposure = dozen?.exposure ?? 0;
    const available = capital === null ? null : capital + summary.net;
    if (stoppedAt === null && available !== null && exposure > available) {
      stoppedAt = {spin: row.spin, available, exposure, shortfall: exposure - available};
    }
    const executed = stoppedAt === null;
    const delta = executed ? row.delta : 0;
    const hit = executed && row.delta > 0;
    const exhausted = executed && row.closed.some(item => item.outcome === 'Venció');

    if (executed) {
      summary.capitalRequired = Math.max(summary.capitalRequired, exposure - summary.net);
      summary.net += delta;
      summary.exposure += exposure;
      summary.bets += Number(exposure > 0);
      summary.hits += Number(hit);
      summary.exhaustions += Number(exhausted);
      summary.peak = Math.max(summary.peak, summary.net);
      summary.minimum = Math.min(summary.minimum, summary.net);
      summary.maxDrawdown = Math.max(summary.maxDrawdown, summary.peak - summary.net);
      idle += Number(exposure === 0);
      unfinished = Boolean(dozen && !hit && !exhausted);
    }

    if (audit) rows.push({
      spin: row.spin, actual: row.actual, proposals: {dozen}, stakes: stakesFor(dozen),
      family: dozen ? 'docena' : null,
      exposure: {dozen: exposure, total: exposure, executed: executed ? exposure : 0},
      executed, reason: executed ? null : 'caja_insuficiente_experimento_detenido',
      hits: {dozen: hit}, exhausted: {dozen: exhausted},
      delta: {dozen: delta, combined: delta},
      balances: {dozen: summary.net, combined: summary.net},
    });
  }

  const dozen = base.bets[0] ?? null;
  const pending = {
    spin: hist.length + 1,
    proposals: {dozen},
    stakes: audit ? stakesFor(dozen) : null,
    family: dozen ? 'docena' : null,
    series: {dozen: stoppedAt ? unfinished : Boolean(dozen && dozen.step > 1)},
  };
  return {rows, summaries: {dozen: summary, combined: summary, idle}, pending, stoppedAt};
}
