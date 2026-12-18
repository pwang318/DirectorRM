/*
 * Retention 2027 · Director view of the same shared records the RM Tracker uses
 * (rm_recovery_cases, rm_next_actions, rm2027_business_planning, rm_outreach_log, rm2027_agent_signals).
 * Director-only controls live here: approve recovery strategies, record weekly internal reviews,
 * complete Director-owned actions. Nothing here is entered twice.
 */
(function (global) {
  'use strict';
  var doc = global.document; if (!doc) return;
  var CAT = { emergency: 'Emergency · 90+ days', critical: 'Critical · 60–89 days', needs_attention: 'Needs attention · 30–59', early_warning: 'Early warning' };
  var STATUS = { action_needed: 'Action needed', outreach_underway: 'Outreach underway', recovery_plan_active: 'Recovery plan active', relationship_improving: 'Relationship improving', recovered: 'Recovered', closed_nurture: 'Closed / long-term nurture' };
  var PLAN = { not_approached: 'Not approached', invited: 'Invited / awaiting response', scheduled: 'Scheduled', completed: 'Completed', not_interested: 'Not interested', deferred: 'Deferred' };
  var S = { data: null, err: null, tab: 'cases' };
  function cfg() { return { url: typeof DIRECTOR_RM_URL !== 'undefined' ? DIRECTOR_RM_URL : global.DIRECTOR_RM_URL, key: typeof DIRECTOR_RM_KEY !== 'undefined' ? DIRECTOR_RM_KEY : global.DIRECTOR_RM_KEY }; }
  function api(path, opt) {
    var c = cfg(); opt = opt || {};
    return fetch(c.url + '/rest/v1/' + path, { method: opt.method || 'GET', headers: Object.assign({ apikey: c.key, Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json' }, opt.headers || {}), body: opt.body ? JSON.stringify(opt.body) : undefined })
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {} if (!r.ok) throw new Error((j && j.message) || ('Request failed (' + r.status + ')')); return j; }); });
  }
  function all(path) { var out = []; function page(from) { return api(path, { headers: { Range: from + '-' + (from + 999), 'Range-Unit': 'items' } }).then(function (rows) { out = out.concat(rows || []); return rows && rows.length === 1000 ? page(from + 1000) : out; }); } return page(0); }
  function rpc(fn, args) { return api('rpc/' + fn, { method: 'POST', body: args || {} }); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nm(s) { s = String(s || ''); return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'\-])([a-z])/g, function (m, p, c) { return p + c.toUpperCase(); }) : s; }
  function key(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function fmt(d) { return d ? new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '—'; }
  function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
  function load() {
    S.err = null;
    return rpc('rm2027_sync_cases').catch(function () {}).then(function () {
      return Promise.all([rpc('rm2027_agent_signals'), all('rm_recovery_cases?closed_at=is.null&select=*'), all('rm_next_actions?select=*&order=due_date.asc'),
        all('rm2027_business_planning?select=*'), all('rm_outreach_log?select=*&order=created_at.desc'), api('rm_monthly_snapshots?select=*&order=month.desc&limit=24'),
        all('rm2027_referrals?select=agent_key,referral_date')]);
    }).then(function (r) {
      var d = { signals: r[0] || [], cases: r[1], actions: r[2], plans: r[3], outreach: r[4], snaps: r[5], refs: r[6] };
      d.byKey = {}; d.signals.forEach(function (s) { d.byKey[s.agent_key] = s; d.byKey[key(s.agent_name)] = s; });
      S.data = d; S.loadedAt = new Date();
    }).catch(function (e) { S.err = e.message; });
  }
  function reactivations(from, to) {
    var by = {}; (S.data.refs || []).forEach(function (r) { (by[r.agent_key] = by[r.agent_key] || []).push(r.referral_date); });
    var out = []; Object.keys(by).forEach(function (k) { var d = by[k].sort(); for (var i = 1; i < d.length; i++) { if (d[i] >= from && d[i] <= to) { var gap = Math.round((Date.parse(d[i]) - Date.parse(d[i - 1])) / 864e5); if (gap >= 90) out.push({ s: S.data.byKey[k] || { agent_name: k }, date: d[i], gap: gap }); break; } } });
    return out;
  }
  function render() {
    var host = doc.getElementById('rm27dBody'); if (!host) return;
    if (S.err) { host.innerHTML = '<div class="warn">Could not load live data (' + esc(S.err) + '). Nothing shown is a real zero. <button type="button" data-r27="reload">Retry</button></div>'; return; }
    if (!S.data) { host.innerHTML = '<p>Loading live relationship data…</p>'; return; }
    var d = S.data, t = today(), open = d.actions.filter(function (a) { return a.status === 'open' || a.status === 'in_progress'; });
    var mine = open.filter(function (a) { return a.owner === 'Nyny'; }), overdue = open.filter(function (a) { return a.due_date < t; });
    var em = d.cases.filter(function (c) { return c.severity === 'emergency'; }), cr = d.cases.filter(function (c) { return c.severity === 'critical'; });
    var needApproval = em.filter(function (c) { return !c.director_approved_at; }), reviewDue = em.filter(function (c) { return c.next_review_due && c.next_review_due <= t; });
    var planDone = d.plans.filter(function (p) { return p.status === 'completed'; }).length, meetings = d.plans.reduce(function (n, p) { return n + Number(p.total_meetings || 0); }, 0);
    var ms = t.slice(0, 8) + '01', react = reactivations(ms, t);
    var tiles = [['cases', em.length, 'Emergency relationships'], ['cases', cr.length, 'Critical relationships'], ['approve', needApproval.length, 'Awaiting your strategy approval'], ['review', reviewDue.length, 'Weekly internal reviews due'],
      ['mine', mine.length, 'Director-owned actions'], ['overdue', overdue.length, 'Overdue items (all owners)'], ['planning', planDone, '2027 plans completed (unique agents)'], ['react', react.length, 'Verified reactivations this month']];
    var h = '<p class="meta">Same records as Amanda’s RM Tracker. Loaded ' + esc(S.loadedAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })) + '. <button type="button" class="r27link" data-r27="reload">Refresh</button></p>' +
      '<div class="r27tiles">' + tiles.map(function (x) { return '<button type="button" class="r27tile" data-r27tab="' + x[0] + '"><b>' + x[1] + '</b><span>' + esc(x[2]) + '</span></button>'; }).join('') + '</div>';
    var tab = S.tab, body = '';
    function caseTable(list) {
      return list.length ? '<div class="r27tw"><table class="r27t"><thead><tr><th>Agent</th><th>Tier</th><th>Days</th><th>Status</th><th>Feedback / reason</th><th>Strategy</th><th>Owner</th><th>Review due</th><th>Director</th></tr></thead><tbody>' + list.map(function (c) {
        var s = d.byKey[key(c.agent_name)] || {}, fb = d.outreach.find(function (o) { return key(o.agent_name) === key(c.agent_name) && o.learned; });
        return '<tr><td><b>' + esc(nm(s.display_name || c.agent_name)) + '</b>' + (c.origin && /backlog/.test(c.origin) ? '<br><small class="meta">inactive before go-live</small>' : '') + '</td><td>' + esc(s.tier || '—') + '</td><td>' + esc(s.days_since_referral != null ? s.days_since_referral : c.days_at_open) + '</td><td>' + esc(STATUS[c.recovery_status]) + '</td><td>' + esc(fb ? fb.learned : (c.reduced_activity_reason || 'Not yet captured')) + '</td><td>' + esc(c.strategy || 'Not yet set') + '</td><td>' + esc(c.owner || '—') + '</td><td>' + esc(fmt(c.next_review_due)) + '</td><td>' +
          (c.severity === 'emergency' ? (c.director_approved_at ? 'Approved ' + esc(fmt(c.director_approved_at)) : '<button type="button" data-r27approve="' + esc(c.id) + '">Approve strategy</button>') + ' <button type="button" data-r27review="' + esc(c.id) + '">Log review</button>' : '<button type="button" data-r27review="' + esc(c.id) + '">Log review</button>') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="meta">None.</p>';
    }
    function actionList(list) {
      return list.length ? list.map(function (a) { var s = d.byKey[a.agent_key] || {}; return '<div class="r27act"><div><b>' + esc(nm(s.display_name || a.agent_name)) + '</b> · ' + esc(a.title) + '<br><span class="meta">' + esc(a.detail) + ' · Owner ' + esc(a.owner) + ' · Due ' + esc(fmt(a.due_date)) + (a.due_date < t ? ' · <b style="color:#b42318">overdue</b>' : '') + '</span></div>' + (a.owner === 'Nyny' ? '<button type="button" data-r27done="' + esc(a.id) + '">Complete</button>' : '') + '</div>'; }).join('') : '<p class="meta">None.</p>';
    }
    if (tab === 'cases') body = '<h3>Emergency</h3>' + caseTable(em) + '<h3>Critical</h3>' + caseTable(cr);
    else if (tab === 'approve') body = '<h3>Emergency cases awaiting your approval</h3><p class="meta">Approve once a recovery or long-term relationship strategy is documented.</p>' + caseTable(needApproval);
    else if (tab === 'review') body = '<h3>Weekly internal reviews due</h3><p class="meta">Internal progress review — not a weekly call to the Realtor.</p>' + caseTable(reviewDue);
    else if (tab === 'mine') body = '<h3>Director-owned actions</h3>' + actionList(mine);
    else if (tab === 'overdue') body = '<h3>Overdue commitments and actions</h3>' + actionList(overdue);
    else if (tab === 'planning') {
      var counts = {}; d.plans.forEach(function (p) { counts[p.status] = (counts[p.status] || 0) + 1; });
      body = '<h3>2027 business planning</h3><p>' + Object.keys(PLAN).map(function (k) { return esc(PLAN[k]) + ': <b>' + (counts[k] || 0) + '</b>'; }).join(' · ') + ' · Total meetings: <b>' + meetings + '</b></p>' +
        '<div class="r27tw"><table class="r27t"><thead><tr><th>Agent</th><th>Status</th><th>Date</th><th>Goals</th><th>Growth opportunities</th><th>Next action</th><th>Owner</th></tr></thead><tbody>' +
        d.plans.filter(function (p) { return p.status !== 'not_approached'; }).map(function (p) { var s = d.byKey[p.agent_key] || {}; return '<tr><td>' + esc(nm(s.display_name || p.agent_name || p.agent_key)) + '</td><td>' + esc(PLAN[p.status]) + '</td><td>' + esc(fmt(p.completed_on || p.scheduled_for || p.invited_on)) + '</td><td>' + esc(p.business_goals || '') + '</td><td>' + esc(p.growth_opportunities || '') + '</td><td>' + esc(p.next_action || '') + '</td><td>' + esc(p.owner || '') + '</td></tr>'; }).join('') + '</tbody></table></div>';
    } else if (tab === 'react') {
      body = '<h3>Verified reactivations this month</h3><p class="meta">A new verified referral after 90+ days without one. Conversations alone never count.</p>' + (react.length ? react.map(function (x) { return '<p>' + esc(nm(x.s.display_name || x.s.agent_name)) + ' — referral ' + esc(fmt(x.date)) + ' after ' + x.gap + ' days</p>'; }).join('') : '<p class="meta">None yet this month.</p>') +
        '<h3>Realtor feedback (latest)</h3>' + (d.outreach.filter(function (o) { return o.learned; }).slice(0, 15).map(function (o) { return '<p><b>' + esc(nm(o.agent_name)) + '</b> · ' + esc(fmt(o.created_at)) + ' · ' + esc(o.outcome) + '<br>' + esc(o.learned) + '</p>'; }).join('') || '<p class="meta">No feedback captured yet.</p>') +
        '<h3>Growth opportunities</h3>' + (d.plans.filter(function (p) { return p.growth_opportunities; }).map(function (p) { return '<p><b>' + esc(nm(p.agent_name)) + '</b> — ' + esc(p.growth_opportunities) + '</p>'; }).join('') || '<p class="meta">None documented yet.</p>') +
        '<h3>Historical relationship performance (monthly snapshots)</h3>' + (d.snaps.length ? '<div class="r27tw"><table class="r27t"><thead><tr><th>Month</th><th>Active partners</th><th>Referred leads</th><th>Critical</th><th>Emergency</th><th>Plans completed</th></tr></thead><tbody>' + d.snaps.map(function (x) { var m = x.metrics || {}, r = m.risk || {}; return '<tr><td>' + esc(String(x.month).slice(0, 7)) + '</td><td>' + esc(m.active_partners) + '</td><td>' + esc(m.referred_leads_mtd) + '</td><td>' + esc(r.critical) + '</td><td>' + esc(r.emergency) + '</td><td>' + esc(m.business_plans_completed) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="meta">Snapshots begin December 2026.</p>');
    }
    host.innerHTML = h + '<div class="r27body">' + body + '</div>';
  }
  var CSS = '.r27tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:10px 0 16px}.r27tile{text-align:left;border:1px solid #e3dcec;background:#fff;border-radius:12px;padding:12px;cursor:pointer;font:inherit}.r27tile b{display:block;font-size:24px;color:#3a2754}.r27tile span{font-size:12.5px;color:#6a5d7c}' +
    '.r27tw{overflow-x:auto}.r27t{width:100%;border-collapse:collapse;font-size:13px}.r27t th{text-align:left;font-size:11.5px;color:#76698a;border-bottom:1px solid #ebe5f2;padding:6px}.r27t td{padding:7px 6px;border-bottom:1px solid #f3eff7;vertical-align:top}' +
    '.r27t button,.r27act button{border:1px solid #7a5aa8;background:#fff;color:#5a3d86;border-radius:7px;padding:5px 8px;font:600 12px inherit;cursor:pointer;margin:2px 0}.r27act{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid #f1edf6}.r27link{border:0;background:none;color:#5a3d86;font-weight:600;cursor:pointer}' +
    '@media(max-width:760px){.r27tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}';
  function mount() {
    if (doc.getElementById('view-rm-2027')) return;
    var main = doc.querySelector('main.main') || doc.querySelector('.main'), nav = doc.querySelector('.nav');
    if (!main || !nav) return setTimeout(mount, 300);
    var st = doc.createElement('style'); st.textContent = CSS; doc.head.appendChild(st);
    var sec = doc.createElement('section'); sec.className = 'view'; sec.id = 'view-rm-2027';
    sec.innerHTML = '<div class="viewHead"><h2>Retention & Recovery</h2><button class="backBtn" data-view="overview">← Overview</button></div><div id="rm27dBody"></div>';
    main.appendChild(sec);
    var btn = doc.createElement('button'); btn.type = 'button'; btn.setAttribute('data-view', 'rm-2027'); btn.textContent = 'Retention & Recovery'; nav.appendChild(btn);
    var loaded = false; function ensure() { if (!loaded) { loaded = true; render(); load().then(render); } }
    btn.addEventListener('click', ensure);
    sec.addEventListener('click', function (e) {
      var t = e.target.closest('[data-r27tab]'); if (t) { S.tab = t.dataset.r27tab; return render(); }
      if (e.target.closest('[data-r27="reload"]')) { S.data = null; render(); return load().then(render); }
      var a = e.target.closest('[data-r27approve]');
      if (a) { var strat = global.prompt('Approved recovery or long-term relationship strategy:'); if (!strat || !strat.trim()) return; a.disabled = true;
        return rpc('rm2027_update_case', { p: { id: a.dataset.r27approve, strategy: strat, director_approve: 'true', by: 'Nyny', review_note: 'Director approved strategy' } }).then(function () { return load(); }).then(render).catch(function (err) { a.disabled = false; global.alert('Not saved: ' + err.message); }); }
      var r = e.target.closest('[data-r27review]');
      if (r) { var note = global.prompt('Internal review — what changed and what happens next?'); if (!note || !note.trim()) return; r.disabled = true;
        return rpc('rm2027_update_case', { p: { id: r.dataset.r27review, review_note: note, by: 'Nyny' } }).then(function () { return load(); }).then(render).catch(function (err) { r.disabled = false; global.alert('Not saved: ' + err.message); }); }
      var dn = e.target.closest('[data-r27done]');
      if (dn) { var ev = global.prompt('What was done? (required)'); if (!ev || !ev.trim()) return; dn.disabled = true;
        return rpc('rm2027_update_action', { p: { id: dn.dataset.r27done, status: 'done', evidence: ev, by: 'Nyny' } }).then(function () { return load(); }).then(render).catch(function (err) { dn.disabled = false; global.alert('Not saved: ' + err.message); }); }
    });
    if (location.hash === '#rm-2027') { ensure(); setTimeout(function () { if (typeof showView === 'function') showView('rm-2027'); }, 0); }
  }
  global.RM2027Director = { load: load, state: S, reactivations: reactivations };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { setTimeout(mount, 0); }); else setTimeout(mount, 0);
})(typeof window !== 'undefined' ? window : globalThis);
