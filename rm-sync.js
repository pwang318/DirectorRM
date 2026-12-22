/*
 * RM Sync · Director Hub leadership workspace (December 16 RM Sync).
 * Read-only: uses the public tracker tables the Director Hub already reads; no notes are displayed.
 * Power BI (via agent_profiles) = production and tier; Supabase = ownership and history; Velocify = referrals.
 */
(function (global) {
  'use strict';
  var DAY = 86400000;
  var PLANNING_SEASON_START = '2026-10-01';
  var NON_CONTACT_TYPES = ['Funded Unit Snapshot', 'Tuesday Call Plan Snapshot', 'Transaction Snapshot',
    'LP Tuesday File Update', 'Tuesday Contact Classification', 'Transaction Contact Override',
    'Missing Growth Plan', 'Portfolio · Needs Attention', 'Relationship Ownership Confirmation', 'Cold Calls'];
  var DIRECTOR_TIERS = { Channel: 1, A: 1, B: 1 };
  var NOT_A_REFERRAL = /fake|bad lead|test lead|duplicate/i;
  var Arsenal = typeof module !== 'undefined' && module.exports ? require('./rm-arsenal.js') : global.RmArsenal;

  function key(v) { return String(v || '').replace(/\u00a0/g, ' ').trim().toLowerCase().replace(/\s+/g, ' '); }
  function iso(v) { var s = String(v || '').slice(0, 10); return /^\d{4}-\d\d-\d\d$/.test(s) ? s : ''; }
  function dayNum(d) { var t = Date.parse(d + 'T00:00:00Z'); return isFinite(t) ? Math.round(t / DAY) : NaN; }
  function addDays(d, n) { return new Date((dayNum(d) + n) * DAY).toISOString().slice(0, 10); }
  function since(d, today) { return d ? dayNum(today) - dayNum(d) : null; }
  function maxDate(a, b) { return !a ? b : !b ? a : (a > b ? a : b); }
  function proper(name) {
    var s = String(name || '').trim();
    return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'\-])([a-z])/g, function (m, p, c) { return p + c.toUpperCase(); }) : s;
  }
  function isMeaningfulActivity(a) {
    return !!iso(a.act_date) && String(a.outcome || '').trim() !== '' && NON_CONTACT_TYPES.indexOf(a.act_type) < 0;
  }

  /* Performance: slower production is labelled "Slowed"; it is only "At risk" when the relationship is also inactive. */
  function performance(r, today) {
    var f = r.refs, closes = r.closes || 0, leads = r.leadsYear || 0, leadDays = since(r.lastLead, today);
    var reasons = [];
    if (f.p60 > 0 && f.r60 < f.p60) {
      reasons.push('Referrals ' + f.r60 + ' in 60 days vs ' + f.p60 + ' in the prior 60 (' + Math.round((f.r60 - f.p60) / f.p60 * 100) + '%)');
    }
    if ((closes > 0 || leads > 1) && leadDays !== null && leadDays > 60) {
      reasons.push('No new lead in ' + leadDays + ' days (Power BI last lead ' + r.lastLead + ') after ' + closes + ' close' + (closes === 1 ? '' : 's') + ' and ' + leads + ' leads in the past year');
    }
    var status = reasons.length ? (r.bucket === 'current' ? 'Slowed' : 'At risk')
      : f.r60 > f.p60 ? 'Growing' : (f.r60 || (leadDays !== null && leadDays <= 60)) ? 'Steady' : 'No recent business';
    return { status: status, reasons: reasons, leadDays: leadDays };
  }

  function pickStrategies(r, today) {
    var ids = [], add = function (id) { if (ids.indexOf(id) < 0) ids.push(id); };
    var director = DIRECTOR_TIERS[r.tier], closeDays = since(r.lastClose, today);
    // Leadership calls are saved for top partners past 60 days without a referral; a service problem always gets one.
    var lead = director && r.perf.leadDays !== null && r.perf.leadDays > 60;
    if (r.competitor || (r.satisfaction && r.satisfaction <= 3)) { add(6); add(8); }
    var cold = r.bucket === 'none' || r.bucket === '60';
    if (cold && director) { add(2); if (lead) add(8); add(11); }
    else if (cold) { add(1); add(19); add(11); }
    else if (r.bucket === '30') { add(1); add(19); }
    if (lead && r.perf.status !== 'Growing') add(8);
    if (r.perf.reasons.length) {
      if (closeDays !== null && closeDays <= 90) add(18);
      add(5);
      if (r.lp && r.lp !== 'Unassigned') add(4);
      add(10);
    }
    if (r.newMeeting && !r.teEvidence) { add(14); add(15); }
    if (r.planning === 'Not scheduled') add(3);
    if (r.highPotential || (r.tier === 'C' && r.closes >= 1)) add(16);
    if (r.perf.leadDays !== null && r.perf.leadDays > 90 && r.bucket !== 'current') add(20);
    if (!ids.length) add(9);
    return ids.slice(0, 3);
  }

  function ownerFor(r) { return DIRECTOR_TIERS[r.tier] || r.rm === 'Unassigned' ? 'Nyny' : r.rm; }

  function reengagementPlan(r, today) {
    var owner = ownerFor(r), offsets = [7, 14, 30];
    return pickStrategies(r, today).map(function (id, i) {
      var s = Arsenal.get(id);
      return { id: id, name: s.name, steps: s.steps, measure: s.measure, owner: owner, due: addDays(today, offsets[i]) };
    });
  }

  function build(input) {
    var today = input.today;
    var profiles = {}, touch = {}, bp = {}, refs = {}, te = {}, nrm = {}, cases = {};
    (input.profiles || []).forEach(function (p) { profiles[key(p.agent_name)] = p; });
    (input.activities || []).forEach(function (a) {
      var k = key(a.agent_name), d = iso(a.act_date);
      if (!d || d > today) return;
      if (isMeaningfulActivity(a)) touch[k] = maxDate(touch[k], d);
      if (/business planning/i.test(a.act_type || '') && d >= PLANNING_SEASON_START) bp[k] = maxDate(bp[k], d);
      if (a.act_type === 'New Realtor Meeting' && d >= addDays(today, -90)) nrm[k] = maxDate(nrm[k], d);
    });
    (input.calls || []).forEach(function (c) {
      var d = iso(c.call_date);
      if (d && d <= today && String(c.outcome || '').trim()) touch[key(c.agent_name)] = maxDate(touch[key(c.agent_name)], d);
    });
    (input.teEvidence || []).forEach(function (t) { te[key(t.agent_name)] = maxDate(te[key(t.agent_name)], iso(t.act_date)); });
    // Velocify is uploaded monthly, so the 60-day comparison ends at the last upload, not today.
    var leadEnd = iso(input.leadThrough) && iso(input.leadThrough) < today ? iso(input.leadThrough) : today;
    var seenLead = {};
    (input.leads || []).forEach(function (l) {
      var d = iso(l.date_added), k = key(l.referral_partner_name);
      if (!d || !k || d > leadEnd || NOT_A_REFERRAL.test(l.status || '')) return;
      var id = l.lead_key || (k + d + (l.buyer_name || ''));
      if (seenLead[id]) return; seenLead[id] = 1;
      var age = dayNum(leadEnd) - dayNum(d), r = refs[k] || (refs[k] = { r30: 0, p30: 0, r60: 0, p60: 0 });
      if (age < 30) r.r30++; else if (age < 60) r.p30++;
      if (age < 60) r.r60++; else if (age < 120) r.p60++;
    });
    (input.recoveryCases || []).forEach(function (c) { if (!c.closed_at) cases[key(c.agent_name)] = c; });

    var rows = [], exceptions = [], jordanActive = [];
    (input.assignments || []).forEach(function (a) {
      if (a.lp === '__REMOVED__') return;
      var k = key(a.agent_name), p = profiles[k];
      if (!p || p.relationship_status !== 'active' || p.do_not_contact) return;
      if (key(a.lp) === 'jordan') jordanActive.push(a.agent_name);
      var tier = p.tier || p.powerbi_level || '';
      var rm = a.rm && a.rm !== 'Unassigned' ? a.rm : 'Unassigned';
      if (rm === 'Amanda' && DIRECTOR_TIERS[tier]) exceptions.push({ agent: proper(a.agent_name), tier: tier, lp: a.lp || 'Unassigned' });
      var last = maxDate(iso(p.last_meaningful_contact_date), touch[k] || '');
      var days = last ? dayNum(today) - dayNum(last) : null;
      var nextMeeting = iso(p.next_meeting_date);
      var planning = bp[k] ? 'Completed' : (nextMeeting && nextMeeting >= today ? 'Scheduled' : 'Not scheduled');
      var row = {
        agent: proper(a.agent_name), key: k, tier: tier || '—', rm: rm, lp: a.lp || 'Unassigned',
        lastTouch: last || '', days: days, bucket: days === null ? 'none' : days > 60 ? '60' : days > 30 ? '30' : 'current',
        refs: refs[k] || { r30: 0, p30: 0, r60: 0, p60: 0 },
        planning: planning, planningDate: bp[k] || (planning === 'Scheduled' ? nextMeeting : ''),
        closes: +p.closes_past_year || 0, leadsYear: +p.total_leads_past_year || 0,
        lastClose: iso(p.latest_close_date), lastLead: iso(p.latest_lead_date),
        competitor: !!p.competitor_risk_flag, highPotential: !!p.high_potential_flag, satisfaction: +p.satisfaction_rating || 0,
        newMeeting: nrm[k] || '', teEvidence: te[k] && nrm[k] && te[k] >= nrm[k] ? te[k] : '',
        openCase: cases[k] || null
      };
      row.trend = row.refs.r60 > row.refs.p60 ? 'Up' : row.refs.r60 < row.refs.p60 ? 'Down' : row.refs.r60 ? 'Steady' : 'None';
      row.perf = performance(row, today);
      row.owner = ownerFor(row);
      row.plan = reengagementPlan(row, today);
      rows.push(row);
    });
    rows.sort(function (x, y) { return x.agent.localeCompare(y.agent); });
    return { rows: rows, amandaDirectorExceptions: exceptions, jordanActive: jordanActive, today: today };
  }

  function slowedAgents(model) {
    var rank = { 'At risk': 0, Slowed: 1 }, tierRank = { Channel: 0, A: 1, B: 2, C: 3 };
    return model.rows.filter(function (r) { return r.perf.status in rank; }).sort(function (a, b) {
      return rank[a.perf.status] - rank[b.perf.status] || (tierRank[a.tier] == null ? 9 : tierRank[a.tier]) - (tierRank[b.tier] == null ? 9 : tierRank[b.tier]) || b.closes - a.closes || a.agent.localeCompare(b.agent);
    });
  }

  function recoveryPlans(model) {
    return model.rows.filter(function (r) { return r.bucket !== 'current'; }).map(function (r) {
      var severe = r.bucket !== '30';
      return {
        agent: r.agent, tier: r.tier, owner: r.owner, lp: r.lp,
        reason: r.bucket === 'none' ? 'No meaningful contact on record' : 'No meaningful contact in ' + r.days + ' days',
        watch: r.trend === 'Down' ? 'Referrals down vs prior 60 days (watch only)' : '',
        deadline: addDays(model.today, severe ? 7 : 14), plan: r.plan,
        outcome: 'Meaningful conversation logged by deadline; renewed business counted only from a new Velocify referral or Power BI production dated after ' + model.today,
        priority: severe ? 'High' : 'Medium', openCase: !!r.openCase
      };
    }).sort(function (a, b) { return (a.priority > b.priority ? 1 : -1) || a.agent.localeCompare(b.agent); });
  }

  function summary(model) {
    var s = { total: model.rows.length, current: 0, d30: 0, d60: 0, none: 0, bpCompleted: 0, bpScheduled: 0, bpNot: 0, teOpen: 0, refsUp: 0, refsDown: 0, slowed: 0, atRisk: 0, growing: 0 };
    model.rows.forEach(function (r) {
      if (r.bucket === 'current') s.current++; else if (r.bucket === '30') s.d30++; else if (r.bucket === '60') s.d60++; else s.none++;
      if (r.planning === 'Completed') s.bpCompleted++; else if (r.planning === 'Scheduled') s.bpScheduled++; else s.bpNot++;
      if (r.newMeeting && !r.teEvidence) s.teOpen++;
      if (r.trend === 'Up') s.refsUp++; if (r.trend === 'Down') s.refsDown++;
      if (r.perf) { if (r.perf.status === 'Slowed') s.slowed++; if (r.perf.status === 'At risk') s.atRisk++; if (r.perf.status === 'Growing') s.growing++; }
    });
    return s;
  }

  var api = { build: build, recoveryPlans: recoveryPlans, slowedAgents: slowedAgents, summary: summary, isMeaningfulActivity: isMeaningfulActivity, PLANNING_SEASON_START: PLANNING_SEASON_START };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  global.RmSync = api;

  /* ---------------- Browser UI ---------------- */
  var doc = global.document;
  var state = { model: null, tab: 'planning', filter: 'all', owner: '', tier: '', q: '', sort: 'status', dir: 1 };
  function el(tag, attrs, html) { var e = doc.createElement(tag); for (var k in attrs || {}) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(d) { return d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '—'; }
  function todayET() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }

  function rest(path) {
    var url = typeof DIRECTOR_RM_URL !== 'undefined' ? DIRECTOR_RM_URL : global.DIRECTOR_RM_URL;
    var keyv = typeof DIRECTOR_RM_KEY !== 'undefined' ? DIRECTOR_RM_KEY : global.DIRECTOR_RM_KEY;
    var out = [], size = 1000;
    function page(from) {
      return fetch(url + '/rest/v1/' + path, { headers: { apikey: keyv, Authorization: 'Bearer ' + keyv, Range: from + '-' + (from + size - 1), 'Range-Unit': 'items' } })
        .then(function (r) { if (!r.ok) throw new Error(path.split('?')[0] + ' ' + r.status); return r.json(); })
        .then(function (rows) { out = out.concat(rows || []); return rows && rows.length === size ? page(from + size) : out; });
    }
    return page(0);
  }

  function load() {
    var today = todayET(), from = addDays(today, -400), leadSince = addDays(today, -190);
    var excl = NON_CONTACT_TYPES.map(function (t) { return '"' + t + '"'; }).join(',');
    return Promise.all([
      rest('agent_assignments?select=agent_name,lp,rm,level'),
      rest('agent_profiles?select=agent_name,tier,powerbi_level,relationship_status,do_not_contact,last_meaningful_contact_date,next_meeting_date,latest_close_date,latest_lead_date,closes_past_year,total_leads_past_year,competitor_risk_flag,high_potential_flag,satisfaction_rating'),
      rest('amanda_activities?select=agent_name,act_type,act_date,outcome&act_date=gte.' + from + '&act_type=not.in.(' + encodeURIComponent(excl) + ')'),
      rest('call_logs?select=agent_name,call_date,outcome'),
      rest('velocify_leads?select=lead_key,referral_partner_name,date_added,status&date_added=gte.' + leadSince),
      rest('amanda_activities?select=agent_name,act_date&notes=ilike.*total%20expert*'),
      rest('rm_recovery_cases?select=agent_name,closed_at').catch(function () { return []; }),
      rest('velocify_coverage?select=data_through').catch(function () { return []; })
    ]).then(function (r) {
      return build({ today: today, assignments: r[0], profiles: r[1], activities: r[2], calls: r[3], leads: r[4], teEvidence: r[5], recoveryCases: r[6], leadThrough: r[7] && r[7][0] && r[7][0].data_through });
    });
  }

  var CSS = '#view-rm-sync{--g:#dff3e6;--g2:#1f7a45;--y:#fff1cc;--y2:#8a5a00;--r:#fbdedc;--r2:#a12b22;--p:#4a2f6e}' +
    '#view-rm-sync .rmsTabs{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 12px}#view-rm-sync .rmsTabs button{min-height:40px;border:1px solid #d8cfe6;background:#fff;border-radius:999px;padding:6px 14px;font:inherit;cursor:pointer}' +
    '#view-rm-sync .rmsTabs button[aria-selected="true"]{background:var(--p);color:#fff;border-color:var(--p)}' +
    '#view-rm-sync .rmsTiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:10px 0}' +
    '#view-rm-sync .rmsTile{border:1px solid #e4dcef;border-radius:12px;padding:12px;background:#fff;cursor:pointer;text-align:left;font:inherit;color:inherit;min-height:44px}' +
    '#view-rm-sync .rmsTile[aria-pressed="true"]{outline:2px solid var(--p)}#view-rm-sync .rmsTile b{display:block;font-size:24px;margin-top:2px}#view-rm-sync .rmsTile small{color:#555f6d}' +
    '#view-rm-sync .g{background:var(--g)}#view-rm-sync .y{background:var(--y)}#view-rm-sync .r{background:var(--r)}' +
    '#view-rm-sync .rmsBar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}' +
    '#view-rm-sync .rmsBar select,#view-rm-sync .rmsBar input,#view-rm-sync .rmsBar button{min-height:40px;border:1px solid #cfc3e0;border-radius:8px;background:#fff;padding:6px 10px;font:inherit}' +
    '#view-rm-sync .rmsWrap{overflow:auto;max-width:100%;max-height:70vh;border:1px solid #e6e0ee;border-radius:10px;-webkit-overflow-scrolling:touch}' +
    '#view-rm-sync .rmsGrid{width:100%;border-collapse:separate;border-spacing:0;font-size:13px}' +
    '#view-rm-sync .rmsGrid th{position:sticky;top:0;background:var(--p);color:#fff;text-align:left;padding:8px;cursor:pointer;white-space:nowrap;z-index:1}' +
    '#view-rm-sync .rmsGrid td{padding:7px 8px;border-bottom:1px solid #ffffffaa;vertical-align:top}' +
    '#view-rm-sync tr.st-Completed td{background:var(--g)}#view-rm-sync tr.st-Scheduled td{background:var(--y)}#view-rm-sync tr.st-Not td{background:#fff}#view-rm-sync tr.st-Not td.status{background:var(--r);color:var(--r2);font-weight:650}' +
    '#view-rm-sync td.status{font-weight:650}#view-rm-sync tr.st-Completed td.status{color:var(--g2)}#view-rm-sync tr.st-Scheduled td.status{color:var(--y2)}' +
    '#view-rm-sync td.c-current{color:var(--g2)}#view-rm-sync td.c-30{background:var(--y)!important;color:var(--y2)}#view-rm-sync td.c-60,#view-rm-sync td.c-none{background:var(--r)!important;color:var(--r2)}' +
    '#view-rm-sync .up{color:var(--g2);font-weight:650}#view-rm-sync .down{color:var(--r2);font-weight:650}' +
    '#view-rm-sync .rmsCard{border:1px solid #e4dcef;border-left:6px solid #c9bedb;border-radius:12px;background:#fff;color:#1f2733;padding:12px 14px;margin:10px 0;font-size:14px}' +
    '#view-rm-sync .rmsCard *{color:inherit;font-size:inherit}#view-rm-sync .rmsCard.rmsRisk{border-left-color:var(--r2)}#view-rm-sync .rmsCard.rmsSlow{border-left-color:#d39b00}' +
    '#view-rm-sync .rmsCard h4{margin:0 0 4px;font-size:15px;font-weight:700}#view-rm-sync .rmsMeta,#view-rm-sync .rmsCard .rmsMeta,#view-rm-sync .rmsPlan small{font-size:12px;color:#555f6d}' +
    '#view-rm-sync .rmsPill{display:inline-block;border-radius:999px;padding:2px 8px;font-size:11px;font-weight:650;margin-right:6px}' +
    '#view-rm-sync .rmsCard .rmsPill.rmsRisk{background:var(--r);color:var(--r2);font-size:11px}#view-rm-sync .rmsCard .rmsPill.rmsSlow{background:var(--y);color:var(--y2);font-size:11px}' +
    '#view-rm-sync ol.rmsPlan{margin:8px 0 0 18px;padding:0}#view-rm-sync .rmsCard ol.rmsPlan li{margin:6px 0;font-size:13px}#view-rm-sync .rmsCard ol.rmsPlan small{font-size:12px;color:#555f6d}' +
    '#view-rm-sync .warn{border-left:4px solid var(--r2);padding:8px 12px;background:var(--r);margin:8px 0;border-radius:6px}' +
    '#view-rm-sync .ok{border-left:4px solid var(--g2);padding:8px 12px;background:var(--g);margin:8px 0;border-radius:6px}' +
    '#view-rm-sync .draft{display:inline-block;background:var(--y);color:var(--y2);border-radius:6px;padding:2px 8px;font-size:12px;font-weight:650}' +
    '#view-rm-sync .legend span{display:inline-block;padding:2px 8px;border-radius:6px;margin-right:6px;font-size:12px}' +
    '@media(max-width:640px){#view-rm-sync .rmsWrap{max-height:none;border:0}#view-rm-sync .rmsGrid thead{display:none}#view-rm-sync .rmsGrid tr{display:block;border:1px solid #e4dcef;border-radius:10px;margin:8px 0;overflow:hidden}#view-rm-sync .rmsGrid td{display:flex;justify-content:space-between;gap:10px;border:0}#view-rm-sync .rmsGrid td[data-l]::before{content:attr(data-l);color:#555f6d;font-size:11px}}';

  var FILTERS = {
    all: function () { return true; },
    bpCompleted: function (r) { return r.planning === 'Completed'; },
    bpScheduled: function (r) { return r.planning === 'Scheduled'; },
    bpNot: function (r) { return r.planning === 'Not scheduled'; },
    d30: function (r) { return r.bucket === '30'; },
    d60: function (r) { return r.bucket === '60' || r.bucket === 'none'; },
    atRisk: function (r) { return r.perf.status === 'At risk'; },
    slowed: function (r) { return r.perf.status === 'Slowed'; },
    teOpen: function (r) { return r.newMeeting && !r.teEvidence; }
  };
  var FILTER_LABEL = { all: 'All', bpCompleted: 'Planning completed', bpScheduled: 'Planning scheduled', bpNot: 'Planning not scheduled', d30: 'Inactive 31–60 days', d60: 'Inactive 60+ days', atRisk: 'At risk', slowed: 'Slowed', teOpen: 'Total Expert not recorded' };

  function scoped() {
    var q = state.q.toLowerCase();
    return state.model.rows.filter(function (r) {
      return (!state.owner || r.owner === state.owner) && (!state.tier || r.tier === state.tier) && (!q || r.agent.toLowerCase().indexOf(q) >= 0);
    });
  }
  function tile(id, label, value, cls, note) {
    return '<button type="button" class="rmsTile ' + cls + '" data-rms-filter="' + id + '" aria-pressed="' + (state.filter === id) + '"><small>' + esc(label) + '</small><b>' + value + '</b><small>' + esc(note || '') + '</small></button>';
  }
  function trendCell(r) {
    var d = r.refs.r60 - r.refs.p60;
    return r.refs.r60 + ' vs ' + r.refs.p60 + (d ? ' <span class="' + (d > 0 ? 'up' : 'down') + '">' + (d > 0 ? '▲' : '▼') + Math.abs(d) + '</span>' : '');
  }
  var SORTS = {
    agent: function (r) { return r.agent; }, tier: function (r) { return { Channel: 0, A: 1, B: 2, C: 3 }[r.tier] == null ? 9 : { Channel: 0, A: 1, B: 2, C: 3 }[r.tier]; },
    owner: function (r) { return r.owner; }, lp: function (r) { return r.lp; },
    status: function (r) { return { 'Not scheduled': 0, Scheduled: 1, Completed: 2 }[r.planning]; },
    date: function (r) { return r.planningDate || ''; }, contact: function (r) { return r.days == null ? 9999 : r.days; },
    closes: function (r) { return r.closes; }, refs: function (r) { return r.refs.r60 - r.refs.p60; }
  };
  function sorted(rows) {
    var f = SORTS[state.sort] || SORTS.status, d = state.dir;
    return rows.slice().sort(function (a, b) { var x = f(a), y = f(b); return (x < y ? -1 : x > y ? 1 : 0) * d || a.agent.localeCompare(b.agent); });
  }
  function th(k, label) { return '<th data-rms-sort="' + k + '" aria-sort="' + (state.sort === k ? (state.dir > 0 ? 'ascending' : 'descending') : 'none') + '">' + label + (state.sort === k ? (state.dir > 0 ? ' ▲' : ' ▼') : '') + '</th>'; }

  function planningTab(rows, s) {
    var list = sorted(rows.filter(FILTERS[state.filter] || FILTERS.all));
    return '<div class="rmsTiles">' +
      tile('bpCompleted', 'Planning completed', s.bpCompleted, 'g', 'since ' + fmt(PLANNING_SEASON_START)) +
      tile('bpScheduled', 'Planning scheduled', s.bpScheduled, 'y', 'next meeting on file') +
      tile('bpNot', 'Not scheduled', s.bpNot, 'r', 'needs a planning meeting') +
      tile('d30', 'Inactive 31–60 days', s.d30, 'y', 'no meaningful contact') +
      tile('d60', 'Inactive 60+ days', s.d60 + s.none, 'r', s.none + ' none on record') +
      tile('teOpen', 'Total Expert not recorded', s.teOpen, 'y', 'meetings in 90 days') + '</div>' +
      '<p class="legend"><span class="g">Completed</span><span class="y">Scheduled / 31–60 days</span><span class="r">Not scheduled / 60+ days</span> · Select a column header to sort.</p>' +
      '<p class="rmsMeta">' + list.length + ' of ' + rows.length + ' · ' + esc(FILTER_LABEL[state.filter]) + '. Log a held session as “Business Planning” in the RM Tracker and set the profile’s next meeting date to show it as scheduled.</p>' +
      '<div class="rmsWrap"><table class="rmsGrid" id="rmsPlanningGrid"><thead><tr>' + th('agent', 'Agent') + th('tier', 'Tier') + th('owner', 'Owner') + th('lp', 'LP') + th('status', 'Planning') + th('date', 'Date') + th('contact', 'Last contact') + th('closes', 'Closes (PBI)') + th('refs', 'Referrals 60d vs prior') + '</tr></thead><tbody>' +
      list.map(function (r) {
        return '<tr class="st-' + r.planning.split(' ')[0] + '"><td data-l="Agent"><b>' + esc(r.agent) + '</b></td><td data-l="Tier">' + esc(r.tier) + '</td><td data-l="Owner">' + esc(r.owner) + '</td><td data-l="LP">' + esc(r.lp) +
          '</td><td data-l="Planning" class="status">' + r.planning + '</td><td data-l="Date">' + fmt(r.planningDate) +
          '</td><td data-l="Last contact" class="c-' + r.bucket + '">' + (r.lastTouch ? fmt(r.lastTouch) + ' · ' + r.days + 'd' : 'None on record') +
          '</td><td data-l="Closes (PBI)">' + r.closes + '</td><td data-l="Referrals 60d">' + trendCell(r) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function planHtml(plan) {
    return '<ol class="rmsPlan">' + plan.map(function (p) {
      return '<li><b>' + esc(p.name) + '</b> · ' + esc(p.owner) + ' by ' + fmt(p.due) + '<br>' + esc(p.steps) + '<br><small>Success: ' + esc(p.measure) + '</small></li>';
    }).join('') + '</ol>';
  }

  function performanceTab(rows, s) {
    var list = slowedAgents({ rows: rows });
    if (state.filter === 'atRisk' || state.filter === 'slowed') list = list.filter(FILTERS[state.filter]);
    return '<div class="rmsTiles">' + tile('atRisk', 'At risk', s.atRisk, 'r', 'slowed and no recent contact') +
      tile('slowed', 'Slowed', s.slowed, 'y', 'production down, still in contact') +
      '<div class="rmsTile g"><small>Growing</small><b>' + s.growing + '</b><small>referrals up vs prior 60 days</small></div></div>' +
      '<p class="rmsMeta">Slowed = Velocify referrals down vs the prior 60 days, or no new Power BI lead in 60+ days after business in the past year. Slower production alone is labelled “Slowed”; it is “At risk” only when there has also been no meaningful contact for 30+ days. Renewed business counts only from new Velocify referrals or Power BI production.</p>' +
      (list.length ? list.map(function (r) {
        var risk = r.perf.status === 'At risk';
        return '<article class="rmsCard ' + (risk ? 'rmsRisk' : 'rmsSlow') + '"><h4><span class="rmsPill ' + (risk ? 'rmsRisk' : 'rmsSlow') + '">' + r.perf.status + '</span>' + esc(r.agent) + '</h4>' +
          '<div class="rmsMeta">' + esc(r.tier) + ' · Owner ' + esc(r.owner) + ' · LP ' + esc(r.lp) + ' · Past year (Power BI): ' + r.closes + ' closes, ' + r.leadsYear + ' leads · Last close ' + fmt(r.lastClose) +
          ' · Last contact ' + (r.lastTouch ? fmt(r.lastTouch) + ' (' + r.days + 'd)' : 'none on record') + ' · Referrals 30d ' + r.refs.r30 + ' (prior ' + r.refs.p30 + '), 60d ' + r.refs.r60 + ' (prior ' + r.refs.p60 + ')</div>' +
          '<div style="margin-top:6px"><b>Why:</b> ' + esc(r.perf.reasons.join('; ')) + '</div><div style="margin-top:6px"><b>Re-engagement plan</b></div>' + planHtml(r.plan) + '</article>';
      }).join('') : '<p>No slowed agents in this view.</p>');
  }

  function arsenalTab() {
    var counts = {};
    state.model.rows.forEach(function (r) { r.plan.forEach(function (p) { counts[p.id] = (counts[p.id] || 0) + 1; }); });
    return '<p><span class="draft">' + esc(global.RmArsenal.status) + '</span> 20 actions to take when a Realtor goes cold. The tracker assigns up to three to each relationship from its current signals, with an owner, due date and success measure.</p>' +
      '<div class="rmsWrap"><table class="rmsGrid"><thead><tr><th>#</th><th>Strategy</th><th>When to use</th><th>Steps</th><th>Success measure</th><th>In plans now</th></tr></thead><tbody>' +
      global.RmArsenal.ARSENAL.map(function (s) {
        return '<tr><td data-l="#">' + s.id + '</td><td data-l="Strategy"><b>' + esc(s.name) + '</b></td><td data-l="When">' + esc(s.when) + '</td><td data-l="Steps">' + esc(s.steps) + '</td><td data-l="Success">' + esc(s.measure) + '</td><td data-l="In plans">' + (counts[s.id] || 0) + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="rmsMeta">Compliance: nothing of value is given in exchange for referrals; co-marketing and events are compliance-approved with costs shared by fair share; no rate or approval promises.</p>';
  }

  function worklistsTab(rows) {
    var plans = recoveryPlans({ rows: rows, today: state.model.today }), te = rows.filter(FILTERS.teOpen), m = state.model;
    return '<details open><summary><b>Relationship recovery · ' + plans.length + '</b></summary>' + plans.map(function (p) {
      return '<article class="rmsCard ' + (p.priority === 'High' ? 'rmsRisk' : 'rmsSlow') + '"><h4><span class="rmsPill ' + (p.priority === 'High' ? 'rmsRisk' : 'rmsSlow') + '">' + p.priority + '</span>' + esc(p.agent) + ' <small>' + esc(p.tier) + '</small></h4><div class="rmsMeta">Owner ' + esc(p.owner) + ' · Contact due by ' + fmt(p.deadline) + ' · ' + esc(p.reason) + (p.watch ? ' · ' + esc(p.watch) : '') + (p.openCase ? ' · open recovery case on file' : '') + '</div>' + planHtml(p.plan) + '<div class="rmsMeta">Success: ' + esc(p.outcome) + '</div></article>';
    }).join('') + '</details>' +
      '<details><summary><b>Total Expert enrollment · ' + te.length + '</b></summary><p class="rmsMeta">New Realtor meetings in the last 90 days with no Total Expert enrollment recorded afterward. Enroll, then log it in the RM Tracker.</p><div class="rmsWrap"><table class="rmsGrid"><thead><tr><th>Agent</th><th>Owner</th><th>Meeting held</th><th>Enrollment</th></tr></thead><tbody>' +
      te.map(function (r) { return '<tr><td data-l="Agent">' + esc(r.agent) + '</td><td data-l="Owner">' + esc(r.owner) + '</td><td data-l="Meeting">' + fmt(r.newMeeting) + '</td><td data-l="Enrollment" class="c-30">Not recorded</td></tr>'; }).join('') + '</tbody></table></div></details>' +
      '<details><summary><b>Ownership safeguards</b></summary>' +
      (m.jordanActive.length ? '<div class="warn">' + m.jordanActive.length + ' active assignment(s) still list Jordan: ' + esc(m.jordanActive.join(', ')) + '</div>' : '<div class="ok">Jordan Johnston has no active LP assignments; his history is preserved.</div>') +
      (m.amandaDirectorExceptions.length ? '<div class="warn">' + m.amandaDirectorExceptions.length + ' Channel/A/B relationship(s) list Amanda as RM; shown under Nyny here: ' + esc(m.amandaDirectorExceptions.map(function (e) { return e.agent + ' (' + e.tier + ')'; }).join(', ')) + '</div>' : '<div class="ok">No Channel/A/B relationships are assigned to Amanda.</div>') + '</details>';
  }

  function render() {
    var host = doc.getElementById('rmSyncBody'), m = state.model;
    if (!host || !m) return;
    var rows = scoped(), s = summary({ rows: rows });
    var tabs = [['planning', 'Business planning'], ['performance', 'Agent performance'], ['arsenal', 'Arsenal'], ['worklists', 'Worklists']];
    var html = '<div class="rmsTabs" role="tablist">' + tabs.map(function (t) { return '<button type="button" role="tab" data-rms-tab="' + t[0] + '" aria-selected="' + (state.tab === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</div>';
    if (state.tab !== 'arsenal') {
      html += '<div class="rmsBar"><select id="rmsOwner" aria-label="Owner"><option value="">All owners</option>' + ['Nyny', 'Amanda'].map(function (o) { return '<option' + (state.owner === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') +
        '</select><select id="rmsTier" aria-label="Tier"><option value="">All tiers</option>' + ['Channel', 'A', 'B', 'C', '—'].map(function (o) { return '<option' + (state.tier === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') +
        '</select><input id="rmsSearch" type="search" placeholder="Find agent" aria-label="Find agent" value="' + esc(state.q) + '"><button type="button" id="rmsRefresh">Refresh</button><span class="rmsMeta">Live · ' + fmt(m.today) + '</span></div>';
    }
    html += '<div id="rmsTabBody">' + (state.tab === 'planning' ? planningTab(rows, s) : state.tab === 'performance' ? performanceTab(rows, s) : state.tab === 'arsenal' ? arsenalTab() : worklistsTab(rows)) + '</div>';
    host.innerHTML = html;
  }

  function refresh() {
    var host = doc.getElementById('rmSyncBody');
    if (host && !state.model) host.innerHTML = '<p>Loading live relationship data…</p>';
    return load().then(function (model) { state.model = model; render(); })
      .catch(function (e) { if (host) host.innerHTML = '<div class="warn">Could not load live data (' + esc(e.message) + '). Nothing shown is a real zero. <button type="button" id="rmsRefresh">Retry</button></div>'; });
  }

  function mount() {
    if (doc.getElementById('view-rm-sync')) return;
    var main = doc.querySelector('main.main') || doc.querySelector('.main'), nav = doc.querySelector('.nav');
    if (!main || !nav) return;
    doc.head.appendChild(el('style', { id: 'rm-sync-css' }, CSS));
    var section = el('section', { class: 'view', id: 'view-rm-sync' },
      '<div class="viewHead"><h2>RM Sync · Leadership</h2><button class="backBtn" data-view="overview">← Overview</button></div><div id="rmSyncBody"></div>');
    main.appendChild(section);
    var btn = el('button', { 'data-view': 'rm-sync', type: 'button' }, 'RM Sync'); nav.appendChild(btn);
    var loaded = false, searchTimer;
    function ensure() { if (!loaded) { loaded = true; refresh(); } }
    section.addEventListener('click', function (e) {
      var t = e.target.closest('[data-rms-tab]');
      if (t) { state.tab = t.dataset.rmsTab; state.filter = 'all'; return render(); }
      var f = e.target.closest('[data-rms-filter]');
      if (f) { state.filter = state.filter === f.dataset.rmsFilter ? 'all' : f.dataset.rmsFilter; return render(); }
      var s = e.target.closest('[data-rms-sort]');
      if (s) { var k = s.dataset.rmsSort; state.dir = state.sort === k ? -state.dir : 1; state.sort = k; return render(); }
      if (e.target.closest('#rmsRefresh')) { state.model = null; return refresh(); }
    });
    section.addEventListener('change', function (e) {
      if (e.target.id === 'rmsOwner') { state.owner = e.target.value; render(); }
      if (e.target.id === 'rmsTier') { state.tier = e.target.value; render(); }
    });
    section.addEventListener('input', function (e) {
      if (e.target.id !== 'rmsSearch') return;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { state.q = e.target.value; render(); var i = doc.getElementById('rmsSearch'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250);
    });
    btn.addEventListener('click', ensure);
    if (location.hash === '#rm-sync') { ensure(); setTimeout(function () { if (typeof showView === 'function') showView('rm-sync'); }, 0); }
    new MutationObserver(function () { if (btn.textContent !== 'RM Sync') btn.textContent = 'RM Sync'; }).observe(btn, { childList: true, characterData: true, subtree: true });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { setTimeout(mount, 0); });
  else setTimeout(mount, 0);
})(typeof window !== 'undefined' ? window : globalThis);
