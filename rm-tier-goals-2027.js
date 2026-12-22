/* RM 2027 · Tier goals, tier growth and the official RM scorecard.
 * One shared definition for the RM Tracker and the Director Hub (kept identical in both repositories).
 * Tiers come only from verified rolling 12-month funded closings (Power BI): Channel 10+, A 4–9, B 2–3, C 0–1.
 * Referrals, preapprovals and pending contracts never promote anyone; they only show opportunities.
 * No browser or network dependencies. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RM27Tiers = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const CUT = Object.freeze({ Channel: 10, A: 4, B: 2 });
  // Default schedule (seeded in the shared database; the database copy wins once loaded).
  const DEFAULT_GOALS = Object.freeze([
    ['2027-01-01', 1, 17, 21, 'Proposed'], ['2027-02-01', 2, 17, 22, 'Proposed'], ['2027-03-01', 2, 19, 24, 'CORE plan'],
    ['2027-04-01', 2, 20, 25, 'Proposed'], ['2027-05-01', 3, 20, 26, 'Proposed'], ['2027-06-01', 3, 21, 27, 'Proposed'],
    ['2027-07-01', 3, 22, 28, 'Proposed'], ['2027-08-01', 4, 22, 29, 'Proposed'], ['2027-09-01', 4, 23, 30, 'Proposed'],
    ['2027-10-01', 5, 23, 32, 'Proposed'], ['2027-11-01', 5, 24, 33, 'Proposed'], ['2027-12-01', 6, 25, 35, 'Proposed']
  ].map(([month, channel, a_ex_channel, b, source]) => Object.freeze({ month, channel, a_ex_channel, b, source })));
  // Official scorecard weights (unchanged from the approved scorecard): tier growth 50 (Channel 15, A 15, B 20),
  // active agent-to-lead ratio 30 (goal 1.15 projected leads per active agent), active agent count 20 (goal 200).
  const WEIGHTS = Object.freeze({ tier: Object.freeze({ Channel: 15, A: 15, B: 20 }), ratio: 30, count: 20, ratioGoal: 1.15, countGoal: 200, passing: 80 });
  const TIER_ORDER = { C: 0, B: 1, A: 2, Channel: 3 };

  function tierOf(closes) { const c = Number(closes) || 0; return c >= CUT.Channel ? 'Channel' : c >= CUT.A ? 'A' : c >= CUT.B ? 'B' : 'C'; }
  function nextTier(t) { return t === 'C' ? 'B' : t === 'B' ? 'A' : t === 'A' ? 'Channel' : null; }
  function cutFor(t) { return t === 'Channel' ? CUT.Channel : t === 'A' ? CUT.A : t === 'B' ? CUT.B : 0; }
  function monthStart(d) { return String(d).slice(0, 7) + '-01'; }
  function monthEnd(ms) { const x = new Date(ms + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() + 1, 0); return x.toISOString().slice(0, 10); }
  function addMonths(ms, k) { const x = new Date(ms + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() + k, 1); return x.toISOString().slice(0, 10); }

  // Goal for a month from the shared schedule (rows from rm_tier_goals) or the default.
  function goalFor(month, rows) {
    const m = monthStart(month), list = rows && rows.length ? rows : DEFAULT_GOALS;
    const g = list.find(r => String(r.month).slice(0, 10) === m);
    return g ? { month: m, channel: Number(g.channel), a_ex_channel: Number(g.a_ex_channel), b: Number(g.b), combinedA: Number(g.channel) + Number(g.a_ex_channel), source: g.source || 'Proposed', note: g.note || null } : null;
  }
  // Counts from tier-portfolio rows ({tier}). Channel is separate from A here; combinedA adds them once.
  function counts(rows) {
    const c = { Channel: 0, A: 0, B: 0, C: 0 };
    (rows || []).forEach(r => { const t = r.tier || tierOf(r.closes); if (t in c) c[t]++; });
    return { ...c, combinedA: c.Channel + c.A, total: c.Channel + c.A + c.B + c.C, growthTiers: c.Channel + c.A + c.B };
  }
  // Projected tier at month end: verified closings, plus active contracts expected to fund by month end,
  // minus funded closings that age out of the rolling 12 months by month end. Shown as a projection only.
  function projectedCloses(row, pipe) { const p = pipe || {}; return Math.max(0, (Number(row.closes) || 0) + (Number(p.closing_this_month) || 0) - (Number(p.expiring_month_end) || 0)); }
  function projection(rows, pipeByKey) {
    const out = (rows || []).map(r => { const p = (pipeByKey && pipeByKey.get(r.agent_key)) || {}; const pc = projectedCloses(r, p); return { row: r, closes: pc, tier: tierOf(pc) }; });
    return { rows: out, counts: counts(out.map(x => ({ tier: x.tier }))) };
  }
  // Tier changes between two dated lists of tier_migrations rows.
  function movements(migrations, from, to) {
    const inRange = (migrations || []).filter(m => { const d = String(m.migration_date || m.created_at || '').slice(0, 10); return d >= from && d <= to; });
    const rank = t => t == null ? -1 : (TIER_ORDER[t] ?? -1);
    const up = inRange.filter(m => rank(m.to_tier) > rank(m.from_tier) && m.to_tier != null && m.from_tier != null);
    const down = inRange.filter(m => rank(m.to_tier) < rank(m.from_tier) && m.to_tier != null);
    const removed = inRange.filter(m => m.to_tier == null), added = inRange.filter(m => m.from_tier == null && m.to_tier != null);
    return { up, down, removed, added, all: inRange };
  }
  /* Growth opportunities, most actionable first. Each item: {type, label, row, tier, closes, needed, target, pipe, score}.
   * Types: promote_contract (active contract could complete the move), one_to_next (one closing from the next tier),
   * at_risk (closings ageing out would drop a tier), preapproved (buyers in preapproval = future growth). */
  function opportunities(rows, pipeByKey) {
    const out = [];
    (rows || []).forEach(r => {
      if (r.do_not_contact || r.hidden_in_tracker || /strategic|builder|title/i.test(r.relationship_type || '')) return; // counted in tiers, never targeted for outreach
      const p = (pipeByKey && pipeByKey.get(r.agent_key)) || {}, t = r.tier || tierOf(r.closes), nt = nextTier(t), c = Number(r.closes) || 0;
      const need = nt ? cutFor(nt) - c : null, contracts = Number(p.active_contracts) || 0, pre = Number(p.preapproved) || 0, exp60 = Number(p.expiring_60) || 0;
      if (nt && need > 0 && contracts >= need) out.push({ type: 'promote_contract', label: 'Active contract could move to ' + nt, row: r, tier: t, closes: c, needed: need, target: nt, pipe: p, score: 100 - need * 10 + (Number(p.closing_this_month) || 0) * 5 });
      else if (nt && need === 1) out.push({ type: 'one_to_next', label: '1 closing from ' + nt, row: r, tier: t, closes: c, needed: 1, target: nt, pipe: p, score: 80 + contracts * 3 + pre });
      if (t !== 'C' && exp60 > 0 && c - exp60 < cutFor(t)) out.push({ type: 'at_risk', label: exp60 + ' closing' + (exp60 === 1 ? '' : 's') + ' age out within 60 days', row: r, tier: t, closes: c, needed: cutFor(t) - (c - exp60), target: t, pipe: p, score: 90 + exp60 });
      if (pre > 0 && !(nt && need > 0 && contracts >= need)) out.push({ type: 'preapproved', label: pre + ' preapproved buyer' + (pre === 1 ? '' : 's'), row: r, tier: t, closes: c, needed: nt ? need : null, target: nt, pipe: p, score: 40 + pre * 4 - (need || 5) });
    });
    // One row per Realtor: the most actionable reason leads, the others are listed with it.
    const by = new Map();
    out.sort((a, b) => b.score - a.score).forEach(o => { const k = o.row.agent_key; if (!by.has(k)) by.set(k, { ...o, reasons: [o.label], types: [o.type] }); else { const x = by.get(k); x.reasons.push(o.label); x.types.push(o.type); } });
    return [...by.values()].map(o => ({ ...o, label: o.reasons.join(' · ') })).sort((a, b) => b.score - a.score || String(a.row.display_name).localeCompare(String(b.row.display_name)));
  }
  /* Official RM scorecard (approved weights). Inputs: tier counts {Channel, A (excluding Channel), B},
   * monthly goal {channel, a_ex_channel, b}, leadsMTD (Realtor referrals from agents in the latest Power BI upload),
   * activeAgents (agents in the latest Power BI upload), dayOfMonth, daysInMonth. With leadLabel (a finished month) nothing is projected.
   * A is scored as combined A/Channel against combined goal, matching the approved scorecard. */
  function scorecard({ tiers, goal, leadsMTD, activeAgents, dayOfMonth, daysInMonth, leadLabel }) {
    const pct = (a, g) => g > 0 ? Math.min(1, Math.max(0, Number(a) || 0) / g) : 1;
    const W = WEIGHTS, rows = [];
    if (tiers && goal) {
      const combinedA = (tiers.Channel || 0) + (tiers.A || 0);
      [['Channel partners', tiers.Channel, goal.channel, W.tier.Channel], ['A/Channel partners (combined)', combinedA, goal.channel + goal.a_ex_channel, W.tier.A], ['B partners', tiers.B, goal.b, W.tier.B]]
        .forEach(([label, actual, target, weight]) => rows.push({ category: 'Tier growth', label, actual, goal: target, remaining: Math.max(0, target - actual), pct: Math.round(pct(actual, target) * 100), weight, raw: pct(actual, target) * weight, points: Math.round(pct(actual, target) * weight * 10) / 10,
          how: label + ': ' + actual + ' of ' + target + ' this month = ' + Math.round(pct(actual, target) * 100) + '% of ' + weight + ' points (capped at 100%).' }));
    }
    if (leadsMTD != null && activeAgents) {
      const projected = Math.round(leadsMTD / Math.max(1, dayOfMonth) * daysInMonth), ratio = projected / activeAgents, p = Math.min(1, ratio / W.ratioGoal);
      rows.push({ category: 'Active agent-to-lead ratio', label: leadLabel ? 'Referred leads per active agent · ' + leadLabel : 'Projected referred leads per active agent', actual: Math.round(ratio * 100) / 100, goal: W.ratioGoal, remaining: Math.max(0, Math.round((W.ratioGoal - ratio) * 100) / 100), pct: Math.round(p * 100), weight: W.ratio, raw: p * W.ratio, points: Math.round(p * W.ratio * 10) / 10,
        how: (leadLabel ? leadsMTD + ' referred leads in ' + leadLabel + ' ÷ ' : leadsMTD + ' referred leads so far, projected ' + projected + ' for the month ÷ ') + activeAgents + ' active agents = ' + ratio.toFixed(2) + ' vs 1.15 goal.' });
    }
    if (activeAgents != null) {
      const p = Math.min(1, activeAgents / W.countGoal);
      rows.push({ category: 'Active agent count', label: 'Agents in the latest Power BI report', actual: activeAgents, goal: W.countGoal, remaining: Math.max(0, W.countGoal - activeAgents), pct: Math.round(p * 100), weight: W.count, raw: p * W.count, points: Math.round(p * W.count * 10) / 10,
        how: activeAgents + ' of ' + W.countGoal + ' active agents = ' + Math.round(p * 100) + '% of 20 points.' });
    }
    const complete = rows.length === 5, total = Math.round(rows.reduce((a, r) => a + r.raw, 0) * 10) / 10;
    return { rows, total: complete ? total : null, partial: total, complete, passing: W.passing, passed: complete ? total >= W.passing : null };
  }
  return { CUT, DEFAULT_GOALS, WEIGHTS, tierOf, nextTier, cutFor, goalFor, counts, projectedCloses, projection, movements, opportunities, scorecard, monthStart, monthEnd, addMonths };
});
