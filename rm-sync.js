/*
 * RM Sync · Director Hub leadership workspace (December 16 RM Sync).
 * Read-only: uses the same public tracker tables the Director Hub already reads.
 * Sources of truth: Power BI (tier/production, via agent_profiles), Supabase (ownership, history),
 * Velocify (referrals). Nothing here writes, merges or deletes data, and no notes are displayed.
 */
(function (global) {
  'use strict';
  var DAY = 86400000;
  var PLANNING_SEASON_START = '2026-10-01'; // 2027 business planning season
  var NON_CONTACT_TYPES = ['Funded Unit Snapshot', 'Tuesday Call Plan Snapshot', 'Transaction Snapshot',
    'LP Tuesday File Update', 'Tuesday Contact Classification', 'Transaction Contact Override',
    'Missing Growth Plan', 'Portfolio · Needs Attention', 'Relationship Ownership Confirmation', 'Cold Calls'];
  var DIRECTOR_TIERS = { Channel: 1, A: 1, B: 1 };
  var NOT_A_REFERRAL = /fake|bad lead|test lead|duplicate/i;

  function key(v) { return String(v || '').replace(/\u00a0/g, ' ').trim().toLowerCase().replace(/\s+/g, ' '); }
  function iso(v) { var s = String(v || '').slice(0, 10); return /^\d{4}-\d\d-\d\d$/.test(s) ? s : ''; }
  function dayNum(d) { var t = Date.parse(d + 'T00:00:00Z'); return isFinite(t) ? Math.round(t / DAY) : NaN; }
  function addDays(d, n) { return new Date((dayNum(d) + n) * DAY).toISOString().slice(0, 10); }
  function maxDate(a, b) { return !a ? b : !b ? a : (a > b ? a : b); }
  function proper(name) {
    var s = String(name || '').trim();
    return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'\-])([a-z])/g, function (m, p, c) { return p + c.toUpperCase(); }) : s;
  }

  function isMeaningfulActivity(a) {
    return !!iso(a.act_date) && String(a.outcome || '').trim() !== '' && NON_CONTACT_TYPES.indexOf(a.act_type) < 0;
  }

  /* Pure: builds one row per active managed relationship. */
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
    var seenLead = {};
    (input.leads || []).forEach(function (l) {
      var d = iso(l.date_added), k = key(l.referral_partner_name);
      if (!d || !k || d > today || NOT_A_REFERRAL.test(l.status || '')) return;
      var id = l.lead_key || (k + d + (l.buyer_name || ''));
      if (seenLead[id]) return; seenLead[id] = 1;
      var age = dayNum(today) - dayNum(d), r = refs[k] || (refs[k] = { r30: 0, p30: 0, r60: 0, p60: 0 });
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
      var bucket = days === null ? 'none' : days > 60 ? '60' : days > 30 ? '30' : 'current';
      var r = refs[k] || { r30: 0, p30: 0, r60: 0, p60: 0 };
      var trend = r.r60 > r.p60 ? 'Up' : r.r60 < r.p60 ? 'Down' : r.r60 ? 'Steady' : 'None';
      var nextMeeting = iso(p.next_meeting_date);
      var planning = bp[k] ? 'Completed' : (nextMeeting && nextMeeting >= today ? 'Scheduled' : 'Not scheduled');
      rows.push({
        agent: proper(a.agent_name), key: k, tier: tier || '—', rm: rm, lp: a.lp || 'Unassigned',
        lastTouch: last || '', days: days, bucket: bucket, refs: r, trend: trend,
        planning: planning, planningDate: bp[k] || (planning === 'Scheduled' ? nextMeeting : ''),
        lastClose: iso(p.latest_close_date), lastLead: iso(p.latest_lead_date),
        newMeeting: nrm[k] || '', teEvidence: te[k] && nrm[k] && te[k] >= nrm[k] ? te[k] : '',
        openCase: cases[k] || null
      });
    });
    rows.sort(function (x, y) { return x.agent.localeCompare(y.agent); });
    return { rows: rows, amandaDirectorExceptions: exceptions, jordanActive: jordanActive, today: today };
  }

  /* Inactivity is the risk signal; a referral slowdown alone is only a watch item. */
  function recoveryPlans(model) {
    return model.rows.filter(function (r) { return r.bucket !== 'current'; }).map(function (r) {
      var severe = r.bucket !== '30';
      var owner = r.rm === 'Amanda' && DIRECTOR_TIERS[r.tier] ? 'Nyny' : (r.rm === 'Unassigned' ? 'Nyny' : r.rm);
      return {
        agent: r.agent, tier: r.tier, owner: owner, lp: r.lp,
        reason: r.bucket === 'none' ? 'No meaningful contact on record' : 'No meaningful contact in ' + r.days + ' days',
        watch: r.trend === 'Down' ? 'Referrals down vs prior 60 days (watch only)' : '',
        deadline: addDays(model.today, severe ? 7 : 14),
        outcome: 'Meaningful conversation logged by deadline; renewed business counted only from a new Velocify referral or Power BI production dated after ' + model.today,
        priority: severe ? 'High' : 'Medium', openCase: !!r.openCase
      };
    }).sort(function (a, b) { return (a.priority > b.priority ? 1 : -1) || a.agent.localeCompare(b.agent); });
  }

  function summary(model) {
    var s = { total: model.rows.length, current: 0, d30: 0, d60: 0, none: 0, bpCompleted: 0, bpScheduled: 0, bpNot: 0, teOpen: 0, refsUp: 0, refsDown: 0 };
    model.rows.forEach(function (r) {
      if (r.bucket === 'current') s.current++; else if (r.bucket === '30') s.d30++; else if (r.bucket === '60') s.d60++; else s.none++;
      if (r.planning === 'Completed') s.bpCompleted++; else if (r.planning === 'Scheduled') s.bpScheduled++; else s.bpNot++;
      if (r.newMeeting && !r.teEvidence) s.teOpen++;
      if (r.trend === 'Up') s.refsUp++; if (r.trend === 'Down') s.refsDown++;
    });
    return s;
  }

  var api = { build: build, recoveryPlans: recoveryPlans, summary: summary, isMeaningfulActivity: isMeaningfulActivity, PLANNING_SEASON_START: PLANNING_SEASON_START };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  global.RmSync = api;

  /* ---------------- Browser UI ---------------- */
  var doc = global.document, state = { model: null, filter: 'all', owner: '' };
  function el(tag, attrs, html) { var e = doc.createElement(tag); for (var k in attrs || {}) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(d) { return d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '—'; }
  function todayET() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }

  function rest(path) {
    var url = global.DIRECTOR_RM_URL, keyv = global.DIRECTOR_RM_KEY;
    if (typeof DIRECTOR_RM_URL !== 'undefined') { url = DIRECTOR_RM_URL; keyv = DIRECTOR_RM_KEY; }
    var out = [], size = 1000;
    function page(from) {
      return fetch(url + '/rest/v1/' + path, { headers: { apikey: keyv, Authorization: 'Bearer ' + keyv, Range: from + '-' + (from + size - 1), 'Range-Unit': 'items' } })
        .then(function (r) { if (!r.ok) throw new Error(path.split('?')[0] + ' ' + r.status); return r.json(); })
        .then(function (rows) { out = out.concat(rows || []); return rows && rows.length === size ? page(from + size) : out; });
    }
    return page(0);
  }

  function load() {
    var today = todayET(), since = addDays(today, -400), leadSince = addDays(today, -125);
    var excl = NON_CONTACT_TYPES.map(function (t) { return '"' + t + '"'; }).join(',');
    return Promise.all([
      rest('agent_assignments?select=agent_name,lp,rm,level'),
      rest('agent_profiles?select=agent_name,tier,powerbi_level,relationship_status,do_not_contact,last_meaningful_contact_date,next_meeting_date,latest_close_date,latest_lead_date'),
      rest('amanda_activities?select=agent_name,act_type,act_date,outcome&act_date=gte.' + since + '&act_type=not.in.(' + encodeURIComponent(excl) + ')'),
      rest('call_logs?select=agent_name,call_date,outcome'),
      rest('velocify_leads?select=lead_key,referral_partner_name,date_added,status&date_added=gte.' + leadSince),
      rest('amanda_activities?select=agent_name,act_date&notes=ilike.*total%20expert*'),
      rest('rm_recovery_cases?select=agent_name,closed_at').catch(function () { return []; })
    ]).then(function (r) {
      return build({ today: today, assignments: r[0], profiles: r[1], activities: r[2], calls: r[3], leads: r[4], teEvidence: r[5], recoveryCases: r[6] });
    });
  }

  var CSS = '#view-rm-sync .rmsTiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:14px 0}' +
    '#view-rm-sync .rmsTile{border:1px solid #e4dcef;border-radius:12px;padding:14px;background:#fff;cursor:pointer;text-align:left;font:inherit;color:inherit;min-height:44px}' +
    '#view-rm-sync .rmsTile[aria-pressed="true"]{outline:2px solid #6b4a94}' +
    '#view-rm-sync .rmsTile b{display:block;font-size:26px;margin-top:4px}#view-rm-sync .rmsTile small{color:#667085}' +
    '#view-rm-sync .g{background:#e8f6ee}#view-rm-sync .y{background:#fff6df}#view-rm-sync .r{background:#fdeceb}' +
    '#view-rm-sync .rmsBar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}' +
    '#view-rm-sync .rmsBar button,#view-rm-sync .rmsBar select{min-height:40px;border:1px solid #cfc3e0;border-radius:8px;background:#fff;padding:6px 12px;font:inherit}' +
    '#view-rm-sync .rmsBar .primary{background:#4a2f6e;color:#fff;border-color:#4a2f6e}' +
    '#view-rm-sync .rmsTable{width:100%;border-collapse:collapse;font-size:13px}#view-rm-sync .rmsTable th,#view-rm-sync .rmsTable td{padding:8px;border-bottom:1px solid #eee;text-align:left;vertical-align:top}' +
    '#view-rm-sync .rmsWrap{overflow-x:auto;-webkit-overflow-scrolling:touch;max-width:100%}' +
    '#view-rm-sync details{border-top:1px solid #ece6f3;padding:12px 0}#view-rm-sync summary{cursor:pointer;font-weight:650}' +
    '#view-rm-sync .warn{border-left:4px solid #c0392b;padding:8px 12px;background:#fdeceb;margin:8px 0;border-radius:6px}' +
    '#view-rm-sync .ok{border-left:4px solid #2e8b57;padding:8px 12px;background:#e8f6ee;margin:8px 0;border-radius:6px}' +
    '@media(max-width:600px){#view-rm-sync .rmsTable thead{display:none}#view-rm-sync .rmsTable tr{display:block;border-bottom:1px solid #e4dcef;padding:8px 0}#view-rm-sync .rmsTable td{display:block;border:0;padding:2px 0}#view-rm-sync .rmsTable td[data-l]::before{content:attr(data-l) ": ";color:#667085;font-size:11px}}';

  var FILTERS = {
    all: ['All relationships', function () { return true; }],
    d30: ['Inactive 31–60 days', function (r) { return r.bucket === '30'; }],
    d60: ['Inactive 60+ days', function (r) { return r.bucket === '60' || r.bucket === 'none'; }],
    bpCompleted: ['Business planning completed', function (r) { return r.planning === 'Completed'; }],
    bpScheduled: ['Business planning scheduled', function (r) { return r.planning === 'Scheduled'; }],
    bpNot: ['Business planning not scheduled', function (r) { return r.planning === 'Not scheduled'; }],
    refsDown: ['Referrals down (watch only)', function (r) { return r.trend === 'Down'; }],
    teOpen: ['Total Expert enrollment not recorded', function (r) { return r.newMeeting && !r.teEvidence; }]
  };

  function tile(id, label, value, cls, note) {
    return '<button type="button" class="rmsTile ' + cls + '" data-rms-filter="' + id + '" aria-pressed="' + (state.filter === id) + '"><small>' + esc(label) + '</small><b>' + value + '</b><small>' + esc(note || '') + '</small></button>';
  }
  function planCls(p) { return p === 'Completed' ? 'g' : p === 'Scheduled' ? 'y' : 'r'; }
  function inactCls(b) { return b === 'current' ? 'g' : b === '30' ? 'y' : 'r'; }

  function render() {
    var host = doc.getElementById('rmSyncBody'), m = state.model;
    if (!host || !m) return;
    var rows = m.rows.filter(function (r) { return !state.owner || r.rm === state.owner; });
    var s = summary({ rows: rows }), f = FILTERS[state.filter] || FILTERS.all;
    var list = rows.filter(f[1]);
    var plans = recoveryPlans({ rows: rows, today: m.today });
    var te = rows.filter(FILTERS.teOpen[1]);
    var html = '<div class="rmsBar"><label>Owner <select id="rmsOwner"><option value="">Everyone</option>' +
      ['Nyny', 'Amanda', 'Unassigned'].map(function (o) { return '<option' + (state.owner === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') +
      '</select></label><button type="button" class="primary" id="rmsExcel">Download Excel report</button><button type="button" id="rmsRefresh">Refresh</button><span id="rmsStatus" role="status"></span></div>';
    html += '<h3>Business planning · 2027 season</h3><div class="rmsTiles">' +
      tile('bpCompleted', 'Completed', s.bpCompleted, 'g', 'since ' + fmt(PLANNING_SEASON_START)) +
      tile('bpScheduled', 'Scheduled', s.bpScheduled, 'y', 'next meeting on file') +
      tile('bpNot', 'Not scheduled', s.bpNot, 'r', 'needs a planning meeting') + '</div>';
    html += '<h3>Relationship activity</h3><div class="rmsTiles">' +
      tile('all', 'Active relationships', s.total, '', 'current ownership') +
      tile('d30', 'Inactive 31–60 days', s.d30, 'y', 'no meaningful contact') +
      tile('d60', 'Inactive 60+ days', s.d60 + s.none, 'r', s.none + ' with no contact on record') +
      tile('refsDown', 'Referrals down', s.refsDown, '', 'last 60 vs prior 60 · watch only') +
      tile('teOpen', 'Total Expert not recorded', s.teOpen, 'y', 'new Realtor meetings · 90 days') + '</div>';
    html += '<p style="font-size:12px;color:#667085">Inactivity counts meaningful RM activity with an outcome and LP calls. Slower production alone is never treated as a confirmed risk. The 90-day reactivation workflow is unchanged.</p>';
    html += '<details open><summary>' + esc(f[0]) + ' · ' + list.length + '</summary><div class="rmsWrap"><table class="rmsTable"><thead><tr><th>Agent</th><th>Tier</th><th>Owner</th><th>LP</th><th>Last meaningful contact</th><th>Business planning</th><th>Referrals 30d (prior)</th><th>Referrals 60d (prior)</th></tr></thead><tbody>' +
      list.map(function (r) {
        return '<tr><td data-l="Agent"><a href="#" data-view-agent="' + esc(r.agent) + '">' + esc(r.agent) + '</a></td><td data-l="Tier">' + esc(r.tier) + '</td><td data-l="Owner">' + esc(r.rm) + '</td><td data-l="LP">' + esc(r.lp) +
          '</td><td data-l="Last contact" class="' + inactCls(r.bucket) + '">' + (r.lastTouch ? fmt(r.lastTouch) + ' (' + r.days + 'd)' : 'None on record') +
          '</td><td data-l="Business planning" class="' + planCls(r.planning) + '">' + r.planning + (r.planningDate ? ' · ' + fmt(r.planningDate) : '') +
          '</td><td data-l="Referrals 30d">' + r.refs.r30 + ' (' + r.refs.p30 + ')</td><td data-l="Referrals 60d">' + r.refs.r60 + ' (' + r.refs.p60 + ')</td></tr>';
      }).join('') + '</tbody></table></div></details>';
    html += '<details><summary>Relationship recovery worklist · ' + plans.length + '</summary><div class="rmsWrap"><table class="rmsTable"><thead><tr><th>Agent</th><th>Owner</th><th>Priority</th><th>Why</th><th>Deadline</th><th>Measurable outcome</th></tr></thead><tbody>' +
      plans.map(function (p) {
        return '<tr><td data-l="Agent">' + esc(p.agent) + ' <small>' + esc(p.tier) + '</small></td><td data-l="Owner">' + esc(p.owner) + '</td><td data-l="Priority" class="' + (p.priority === 'High' ? 'r' : 'y') + '">' + p.priority +
          '</td><td data-l="Why">' + esc(p.reason) + (p.watch ? '<br><small>' + esc(p.watch) + '</small>' : '') + (p.openCase ? '<br><small>Open recovery case on file</small>' : '') +
          '</td><td data-l="Deadline">' + fmt(p.deadline) + '</td><td data-l="Outcome"><small>' + esc(p.outcome) + '</small></td></tr>';
      }).join('') + '</tbody></table></div></details>';
    html += '<details><summary>Total Expert enrollment worklist · ' + te.length + '</summary><p style="font-size:12px;color:#667085">New Realtor meetings in the last 90 days with no Total Expert enrollment recorded afterward. Confirm enrollment in Total Expert, then log it in the RM Tracker.</p><div class="rmsWrap"><table class="rmsTable"><thead><tr><th>Agent</th><th>Owner</th><th>Meeting held</th><th>Enrollment</th></tr></thead><tbody>' +
      te.map(function (r) { return '<tr><td data-l="Agent">' + esc(r.agent) + '</td><td data-l="Owner">' + esc(r.rm) + '</td><td data-l="Meeting">' + fmt(r.newMeeting) + '</td><td data-l="Enrollment" class="y">Not recorded</td></tr>'; }).join('') + '</tbody></table></div></details>';
    html += '<details><summary>Ownership safeguards</summary>' +
      (m.jordanActive.length ? '<div class="warn">' + m.jordanActive.length + ' active assignment(s) still list Jordan: ' + esc(m.jordanActive.join(', ')) + '</div>' : '<div class="ok">Jordan Johnston has no active LP assignments. His historical calls remain attributed to him.</div>') +
      (m.amandaDirectorExceptions.length ? '<div class="warn">' + m.amandaDirectorExceptions.length + ' Director-tier (Channel/A/B) relationship(s) list Amanda as RM. They are routed to Nyny in this worklist; confirm the owner in Admin: ' +
        esc(m.amandaDirectorExceptions.map(function (e) { return e.agent + ' (' + e.tier + ')'; }).join(', ')) + '</div>' : '<div class="ok">No Director-tier relationships are assigned to Amanda.</div>') + '</details>';
    host.innerHTML = html;
  }

  function loadExcelJs() {
    if (global.ExcelJS) return Promise.resolve(global.ExcelJS);
    return new Promise(function (ok, fail) {
      var s = doc.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
      s.onload = function () { global.ExcelJS ? ok(global.ExcelJS) : fail(new Error('Excel library unavailable')); }; s.onerror = function () { fail(new Error('Excel library unavailable')); };
      doc.head.appendChild(s);
    });
  }
  var FILL = { g: 'FFE8F6EE', y: 'FFFFF6DF', r: 'FFFDECEB', h: 'FF4A2F6E' };
  function sheet(wb, name, cols, data, colorFn) {
    var ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = cols.map(function (c) { return { header: c[0], key: c[1], width: c[2] || 18 }; });
    ws.getRow(1).eachCell(function (c) { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL.h } }; });
    data.forEach(function (d) {
      var row = ws.addRow(d);
      if (colorFn) colorFn(d, row);
    });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    return ws;
  }
  function paint(cell, cls) { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILL[cls] } }; }

  function exportExcel() {
    var m = state.model, status = doc.getElementById('rmsStatus');
    if (!m) return;
    status.textContent = 'Building report…';
    loadExcelJs().then(function (ExcelJS) {
      var wb = new ExcelJS.Workbook(), s = summary(m), plans = recoveryPlans(m);
      wb.creator = 'Director Hub · RM Sync';
      sheet(wb, 'Summary', [['Measure', 'k', 40], ['Count', 'v', 12]], [
        { k: 'Report date', v: m.today }, { k: 'Active relationships', v: s.total },
        { k: 'Business planning completed (since ' + PLANNING_SEASON_START + ')', v: s.bpCompleted },
        { k: 'Business planning scheduled', v: s.bpScheduled }, { k: 'Business planning not scheduled', v: s.bpNot },
        { k: 'Inactive 31–60 days', v: s.d30 }, { k: 'Inactive 60+ days (incl. none on record)', v: s.d60 + s.none },
        { k: 'Referrals down vs prior 60 days (watch only)', v: s.refsDown }, { k: 'Total Expert enrollment not recorded', v: s.teOpen }
      ]);
      sheet(wb, 'Business Planning', [['Agent', 'agent', 28], ['Tier', 'tier', 8], ['Owner', 'rm', 12], ['LP', 'lp', 12], ['Status', 'planning', 16], ['Date', 'planningDate', 14], ['Last meaningful contact', 'lastTouch', 20]],
        m.rows, function (d, row) { paint(row.getCell(5), planCls(d.planning)); });
      sheet(wb, 'Inactivity 30-60', [['Agent', 'agent', 28], ['Tier', 'tier', 8], ['Owner', 'rm', 12], ['Last meaningful contact', 'lastTouch', 20], ['Days', 'days', 8], ['Bucket', 'b', 16]],
        m.rows.filter(function (r) { return r.bucket !== 'current'; }).map(function (r) { return Object.assign({}, r, { b: r.bucket === '30' ? '31–60 days' : r.bucket === '60' ? '60+ days' : 'None on record' }); }),
        function (d, row) { paint(row.getCell(6), inactCls(d.bucket)); });
      sheet(wb, 'Referral Trends', [['Agent', 'agent', 28], ['Tier', 'tier', 8], ['Owner', 'rm', 12], ['Last 30', 'a', 9], ['Prior 30', 'b', 9], ['Last 60', 'c', 9], ['Prior 60', 'd', 9], ['Trend', 'trend', 10]],
        m.rows.map(function (r) { return Object.assign({}, r, { a: r.refs.r30, b: r.refs.p30, c: r.refs.r60, d: r.refs.p60 }); }),
        function (d, row) { if (d.trend === 'Up') paint(row.getCell(8), 'g'); if (d.trend === 'Down') paint(row.getCell(8), 'y'); });
      sheet(wb, 'Recovery Plans', [['Agent', 'agent', 28], ['Tier', 'tier', 8], ['Owner', 'owner', 12], ['Priority', 'priority', 10], ['Why', 'reason', 34], ['Watch', 'watch', 34], ['Deadline', 'deadline', 12], ['Measurable outcome', 'outcome', 70]],
        plans, function (d, row) { paint(row.getCell(4), d.priority === 'High' ? 'r' : 'y'); });
      sheet(wb, 'Total Expert', [['Agent', 'agent', 28], ['Owner', 'rm', 12], ['Meeting held', 'newMeeting', 14], ['Enrollment', 'e', 16]],
        m.rows.filter(FILTERS.teOpen[1]).map(function (r) { return Object.assign({}, r, { e: 'Not recorded' }); }));
      return wb.xlsx.writeBuffer();
    }).then(function (buf) {
      var a = doc.createElement('a');
      a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = 'RM Sync Business Planning ' + m.today + '.xlsx'; doc.body.appendChild(a); a.click(); a.remove();
      status.textContent = 'Report downloaded.';
    }).catch(function (e) { status.textContent = 'Could not build the report: ' + e.message; });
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
    var loaded = false;
    function ensure() { if (!loaded) { loaded = true; refresh(); } }
    section.addEventListener('click', function (e) {
      var t = e.target.closest('[data-rms-filter]');
      if (t) { state.filter = state.filter === t.dataset.rmsFilter ? 'all' : t.dataset.rmsFilter; render(); var d = section.querySelector('details'); if (d) d.open = true; return; }
      if (e.target.closest('#rmsExcel')) return exportExcel();
      if (e.target.closest('#rmsRefresh')) { state.model = null; return refresh(); }
    });
    section.addEventListener('change', function (e) { if (e.target.id === 'rmsOwner') { state.owner = e.target.value; render(); } });
    btn.addEventListener('click', ensure);
    if (location.hash === '#rm-sync') { ensure(); setTimeout(function () { if (typeof showView === 'function') showView('rm-sync'); }, 0); }
    global.addEventListener('hashchange', function () { if (location.hash === '#rm-sync') ensure(); });
    // Keep the nav label even when later scripts relabel buttons.
    new MutationObserver(function () { if (btn.textContent !== 'RM Sync') btn.textContent = 'RM Sync'; }).observe(btn, { childList: true, characterData: true, subtree: true });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { setTimeout(mount, 0); });
  else setTimeout(mount, 0);
})(typeof window !== 'undefined' ? window : globalThis);
