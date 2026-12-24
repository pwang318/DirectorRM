/*
 * Amanda's open follow-ups, by the same rule as her RM Tracker: due since Sep 15, 2026, a real promised follow-up that is hers,
 * and nothing logged for that agent on or after the due date. One row per agent, oldest first.
 */
(function (root, factory) { var api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.AmandaFollowups = api; })(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  var START = '2026-09-15', NOT_A_PROMISE = /^(cold calls?|new agent prospect|new agent outreach)$/i, S = '\u2063\u2063\u2063', E = '\u2064\u2064\u2064';
  var SYSTEM = /^(?:tuesday call plan snapshot|tuesday contact classification|funded unit snapshot|transaction snapshot|transaction contact override|data sync|power bi sync|power bi agent snapshot|portfolio profile|tier migration|lp tuesday file update)$|(?:^|\s)(?:snapshot|sync|classification)$/i;
  // Imports and system rows are not work on the relationship.
  var NOT_WORK = /^(?:cold calls|relationship ownership confirmation|new contract|clear to close)$/i;
  function key(v) { return String(v || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function system(a) { return SYSTEM.test(String(a.act_type || '').trim()) || /\[TXN_TRIGGER\]/i.test(String(a.notes || '')); }
  function owner(notes) {
    var n = String(notes || ''), a = n.lastIndexOf(S), b = a < 0 ? -1 : n.indexOf(E, a + 3); if (b < 0) return '';
    try { var bits = n.slice(a + 3, b).replace(/\u200B/g, '0').replace(/\u200C/g, '1'), out = ''; for (var i = 0; i + 7 < bits.length; i += 8) out += String.fromCharCode(parseInt(bits.slice(i, i + 8), 2)); return JSON.parse(decodeURIComponent(escape(atob(out)))).nextStepOwner || ''; } catch (e) { return ''; }
  }
  function open(due, recent, today, allowed) {
    var last = {}, seen = {};
    (recent || []).forEach(function (a) { var k = key(a.agent_name), d = String(a.act_date || '').slice(0, 10); if (!k || !d || d > today || system(a) || NOT_WORK.test(String(a.act_type || '').trim())) return; if (!last[k] || d > last[k]) last[k] = d; });
    return (due || []).filter(function (a) {
      var d = String(a.follow_up_date || '').slice(0, 10), o = owner(a.notes);
      return key(a.agent_name) && d >= START && d <= today && !NOT_A_PROMISE.test(String(a.act_type || '').trim()) && !system(a) && (!o || o === 'Amanda') && !(last[key(a.agent_name)] >= d) && (!allowed || allowed(a));
    }).sort(function (a, b) { return String(a.follow_up_date).localeCompare(String(b.follow_up_date)); }).filter(function (a) { var k = key(a.agent_name); if (seen[k]) return false; seen[k] = 1; return true; });
  }
  // Loads the activity history the rule needs, in pages, since the database returns at most 1,000 rows at a time.
  function history(get) {
    var out = [], q = 'amanda_activities?select=agent_name,act_date,act_type&act_date=gte.' + START + '&act_type=not.in.(%22Cold%20Calls%22,%22Funded%20Unit%20Snapshot%22,%22Tuesday%20Call%20Plan%20Snapshot%22,%22Transaction%20Snapshot%22,%22LP%20Tuesday%20File%20Update%22,%22Tuesday%20Contact%20Classification%22,%22Transaction%20Contact%20Override%22,%22Relationship%20Ownership%20Confirmation%22,%22New%20Contract%22,%22Clear%20to%20Close%22)&order=id.asc&limit=1000&offset=';
    return (function page(o) { return get(q + o).then(function (r) { out = out.concat(r || []); return r && r.length === 1000 && o < 20000 ? page(o + 1000) : out; }); })(0);
  }
  // One shared request for every place that shows this count. A failure is retried once and then reported, never shown as zero.
  var held = null;
  function source(get, today) {
    if (held && held.day === today && Date.now() - held.at < 30000) return held.job;
    var ask = function () { return Promise.all([get('amanda_activities?select=id,agent_name,act_type,act_date,outcome,notes,follow_up_date&follow_up_date=gte.' + START + '&follow_up_date=lte.' + today + '&order=follow_up_date.asc&limit=1000'), history(get)]).then(function (r) { return { due: r[0], history: r[1] }; }); };
    var mine = { day: today, at: Date.now() }; held = mine;
    mine.job = ask().catch(function () { return ask(); }).catch(function (e) { if (held === mine) held = null; throw e; });
    return mine.job;
  }
  return { open: open, history: history, source: source };
});
