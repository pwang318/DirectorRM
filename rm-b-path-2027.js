/* Relationship lanes, shared by the RM Tracker and the Director Tracker (keep both copies identical).
 * Director rule, Dec 24, 2026: Channel, A and B belong to the Director; new and C agents belong to Amanda;
 * no lead or closing in 90 days means Reconnect with Amanda. Closings come only from the latest Power BI upload.
 * No browser or network dependencies. */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.RM27Lanes = api; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const PICKS = 5, NEAR_SLOTS = 4, QUIET = 90, STUCK = 7, REST = 14, RM = 'Amanda', DIRECTOR = 'Nyny';
  const day = v => String(v || '').slice(0, 10);
  const days = (from, to) => from ? Math.round((Date.parse(day(to) + 'T12:00:00Z') - Date.parse(day(from) + 'T12:00:00Z')) / 864e5) : null;
  const monday = d => { const x = new Date(day(d) + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7); return x.toISOString().slice(0, 10); };
  const live = r => !r.do_not_contact && !r.hidden_in_tracker && String(r.relationship_status || 'active') !== 'inactive' && !/strategic|builder|title/i.test(r.relationship_type || '');
  const kept = (list, key, kind, today) => (list || []).some(e => e.agent_key === key && e.kind === kind && (!e.keep_until || day(e.keep_until) >= today));
  const group = r => Number(r.closes) === 1 ? 'near' : Number(r.closes) === 0 && Number(r.total_leads_past_year) >= STUCK ? 'stuck' : null;
  // Amanda's C agents worth pushing: one closing from B, or sending leads that are not closing. `skip` holds nurture agents.
  function growth(rows, skip) {
    const mine = (rows || []).filter(r => r.owner === RM && live(r) && !(skip && skip.has(r.agent_key)));
    const by = (a, b) => (Number(b.total_leads_past_year) || 0) - (Number(a.total_leads_past_year) || 0) || String(a.agent_name).localeCompare(String(b.agent_name));
    return { near: mine.filter(r => group(r) === 'near').sort(by), stuck: mine.filter(r => group(r) === 'stuck').sort(by), rest: mine.filter(r => !group(r) && Number(r.closes || 0) < 2).sort(by) };
  }
  /* This week's five: whoever has waited longest for a real conversation, up to four who are one closing away and the rest from
   * leads-not-closing. Anyone she talked with in the last two weeks waits unless there is nobody else. lastTalk(agent_key) -> date. */
  function picks(g, lastTalk, today) {
    const wait = r => { const n = days(lastTalk ? lastTalk(r.agent_key) : null, today); return n == null ? 9999 : n; };
    const order = l => l.map((r, i) => ({ r, i, w: wait(r) })).sort((a, b) => (a.w < REST) - (b.w < REST) || b.w - a.w || a.i - b.i).map(x => x.r);
    const near = order(g.near), stuck = order(g.stuck), out = near.slice(0, NEAR_SLOTS).concat(stuck.slice(0, PICKS - NEAR_SLOTS));
    near.slice(NEAR_SLOTS).concat(stuck.slice(PICKS - NEAR_SLOTS), order(g.rest || [])).forEach(r => { if (out.length < PICKS) out.push(r); });
    return out;
  }
  function ask(r) { return group(r) === 'stuck' ? 'Go over their leads with ' + (r.lp || 'the LP') + ': where did each buyer stop, and who is still looking?' : 'Ask who they are working with who isn’t preapproved yet.'; }
  // C agents who reached B or higher in Power BI and are still Amanda's.
  function handoffs(rows, keep, today) { return (rows || []).filter(r => r.owner === RM && live(r) && Number(r.closes) >= 2 && !kept(keep, r.agent_key, 'handoff', today)).sort((a, b) => Number(b.closes) - Number(a.closes) || String(a.agent_name).localeCompare(String(b.agent_name))); }
  // The Director's Realtors with no lead and no closing for more than 90 days and nothing in process.
  function quiet(signals, pipe, keep, today) {
    return (signals || []).filter(s => s.owner === DIRECTOR && s.eligible && !kept(keep, s.agent_key, 'quiet', today)).map(s => {
      const last = [day(s.last_referral), day(s.latest_close)].filter(Boolean).sort().pop() || null; return { s, last, days: days(last, today) };
    }).filter(x => { const p = (pipe && pipe.get(x.s.agent_key)) || {}; return x.days != null && x.days > QUIET && !Number(p.active_contracts) && !Number(p.preapproved); }).sort((a, b) => b.days - a.days);
  }
  const TALK = /talked|spoke|connected|meaningful|positive|meeting held|requires follow-up/i, NOT_TALK = /voicemail|no answer|no response|unable|text sent|cancel|no.show/i;
  const talked = a => TALK.test(a.outcome || '') && !(NOT_TALK.test(a.outcome || '') && !/^talked/i.test(a.outcome || '')) && !/snapshot|override|classification|tuesday file update|^cold calls$/i.test(a.act_type || '');
  return { PICKS, QUIET, STUCK, monday, days, growth, picks, ask, group, handoffs, quiet, talked, kept };
});
