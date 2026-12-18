/*
 * Retention 2027 · Director view of the same shared records the RM Tracker uses
 * (rm_recovery_cases, rm_next_actions, rm2027_business_planning, rm_outreach_log, rm2027_agent_signals).
 * Director-only controls live here: approve recovery strategies, record weekly internal reviews,
 * complete Director-owned actions. Nothing here is entered twice.
 */
(function (global) {
  'use strict';
  var doc = global.document; if (!doc) return;
  var CAT = { emergency: 'Critical relationship recovery · 90+ days', critical: 'High-priority recovery · 60–89 days', needs_attention: 'Proactive relationship outreach · 30–59 days', early_warning: 'Unusual slowdown' };
  var STATUS = { action_needed: 'Outreach needed', outreach_underway: 'Awaiting response', relationship_improving: 'Conversation completed', recovery_plan_active: 'Recovery plan established', recovered: 'Referral received', repeat_business_restored: 'Repeat business restored', closed_nurture: 'Long-term nurture (not lost)' };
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
function sess(fn) { if (!global.RM27DirectorSession) return Promise.reject(new Error('Director sign-in is not available on this page.')); return global.RM27DirectorSession.withSession(fn); }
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


  /* ---------- Monthly tier goals (shared schedule with the RM Tracker) ---------- */
  var T = global.RM27Tiers;
  function goalsLoad(force) {
    if (S.g && !force) return Promise.resolve(S.g);
    return Promise.all([api('rm_tier_goals?select=*&order=month.asc'), all('rm2027_tier_portfolio?select=agent_key,display_name,tier,closes,owner,lp,level_mismatch,powerbi_level'),
      api('rm_tier_month_actuals?select=*&order=month.desc&limit=60'), api('rm_tier_goal_revisions?select=*&order=revised_at.desc&limit=30'),
      api('rm_core_monthly_counts?select=*&order=month.asc'), api('rm_retention_config?key=eq.standards_goals&select=value')])
      .then(function (r) { S.g = { goals: r[0] || [], rows: r[1] || [], actuals: r[2] || [], revs: r[3] || [], core: r[4] || [], std: ((r[5] || [])[0] || {}).value || {} }; global.RM27TierGoalRows = S.g.goals; return S.g; })
      .catch(function (e) { S.g = { err: e.message }; return S.g; });
  }
  function gMonth() { return S.gMonth || (today() < '2027-01-01' ? '2027-01-01' : today().slice(0, 8) + '01'); }
  function gRows() { var sc = S.gScope || 'team', rows = (S.g && S.g.rows) || []; return sc === 'team' ? rows : rows.filter(function (r) { return r.owner === sc; }); }
  function goalTileText() {
    if (!T || !S.g || S.g.err || !S.g.rows) return 'Open';
    var g = T.goalFor(gMonth(), S.g.goals), c = T.counts(S.g.rows);
    return g ? c.combinedA + '/' + g.combinedA + ' · ' + c.B + '/' + g.b : 'Open';
  }
  function goalsHtml() {
    if (!T) return '<div class="warn">Tier goal module did not load.</div>';
    if (!S.g) { goalsLoad().then(render); return '<p>Loading tier goals…</p>'; }
    if (S.g.err) return '<div class="warn">Could not load tier goals (' + esc(S.g.err) + '). <button type="button" data-r27="greload">Retry</button></div>';
    var ms = gMonth(), sc = S.gScope || 'team', g = T.goalFor(ms, S.g.goals), c = T.counts(gRows());
    var prevMs = T.addMonths(ms, -1), prev = S.g.actuals.find(function (a) { return String(a.month).slice(0, 10) === prevMs && a.scope === sc; });
    var months = []; for (var i = 0; i < 12; i++) months.push(T.addMonths('2027-01-01', i));
    function row(label, actual, goal, last) {
      var rem = goal == null ? null : Math.max(0, goal - actual), pct = goal ? Math.round(actual / goal * 100) : null;
      return '<tr><td><b>' + esc(label) + '</b></td><td>' + actual + '</td><td>' + (goal == null ? '—' : goal) + '</td><td>' + (rem == null ? '—' : rem ? rem : '<span class="r27ok">Met</span>') + '</td><td>' + (pct == null ? '—' : pct + '%') + '</td><td>' + (last == null ? '<span class="meta">No snapshot</span>' : last) + '</td></tr>';
    }
    var mism = gRows().filter(function (r) { return r.level_mismatch; });
    var scopeTxt = sc === 'team' ? 'CORE Team' : sc + '’s portfolio';
    return '<h3>Monthly tier goals</h3>' +
      '<p><select data-r27gm aria-label="Month">' + months.map(function (m) { return '<option value="' + m + '"' + (m === ms ? ' selected' : '') + '>' + esc(new Date(m + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })) + '</option>'; }).join('') + '</select> ' +
      '<select data-r27gs aria-label="Scope">' + [['team', 'CORE Team'], ['Amanda', 'Amanda’s portfolio'], ['Nyny', 'Your portfolio (Nyny)']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === sc ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></p>' +
      '<p class="meta"><b>' + esc(scopeTxt) + '</b>' + (g ? ' · ' + esc(g.source) : '') + '' + '</p>' +
      '<div class="r27tw"><table class="r27t" data-r27goals><thead><tr><th>Tier</th><th>Actual now</th><th>Goal</th><th>Remaining</th><th>Achieved</th><th>Last month-end</th></tr></thead><tbody>' +
      row('Channel (10+)', c.Channel, g && g.channel, prev && prev.channel) + row('A excluding Channel (4–9)', c.A, g && g.a_ex_channel, prev && prev.a_ex_channel) +
      row('A/Channel combined', c.combinedA, g && g.combinedA, prev && (prev.channel + prev.a_ex_channel)) + row('B (2–3)', c.B, g && g.b, prev && prev.b) + '</tbody></table></div>' +
      (mism.length ? '<p class="r27miss">' + mism.length + ' Realtor' + (mism.length === 1 ? '' : 's') + ' where the Power BI level does not match verified closings: ' + mism.slice(0, 8).map(function (r) { return esc(nm(r.display_name)); }).join(', ') + '</p>' : '<p class="r27ok">Power BI levels match verified closings.</p>') +
      '<h3>2027 goal schedule</h3><div class="r27tw"><table class="r27t"><thead><tr><th>Month</th><th>Channel</th><th>A excl. Channel</th><th>A/Channel</th><th>B</th><th>Source</th><th></th></tr></thead><tbody>' +
      months.map(function (m) { var x = T.goalFor(m, S.g.goals); return '<tr' + (m === ms ? ' style="background:#f6f1fc"' : '') + '><td>' + esc(new Date(m + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })) + '</td><td>' + x.channel + '</td><td>' + x.a_ex_channel + '</td><td>' + x.combinedA + '</td><td>' + x.b + '</td><td>' + esc(x.source) + '</td><td><button type="button" data-r27gedit="' + m + '">Change</button></td></tr>'; }).join('') + '</tbody></table></div>' +
      '<h3>Goal revisions</h3>' + (S.g.revs.length ? S.g.revs.map(function (v) { var a = v.previous || {}, b = v.revised || {}; return '<p>' + esc(fmt(v.month)) + ' · ' + esc(fmt(v.revised_at)) + ' by ' + esc(v.revised_by) + ': ' + (a.channel != null ? a.channel + '/' + a.a_ex_channel + '/' + a.b + ' → ' : '') + b.channel + '/' + b.a_ex_channel + '/' + b.b + ' <span class="meta">' + esc(v.reason || '') + '</span></p>'; }).join('') : '<p class="meta">No revisions yet.</p>') +
      coreFormHtml() + '<h3>Month-end snapshots</h3>' + (S.g.actuals.length ? '<div class="r27tw"><table class="r27t"><thead><tr><th>Month</th><th>Scope</th><th>Channel</th><th>A excl. Channel</th><th>B</th><th>C</th><th>Power BI as of</th></tr></thead><tbody>' + S.g.actuals.map(function (a) { return '<tr><td>' + esc(fmt(a.month)) + '</td><td>' + esc(a.scope) + '</td><td>' + a.channel + '</td><td>' + a.a_ex_channel + '</td><td>' + a.b + '</td><td>' + a.c + '</td><td>' + esc(fmt(a.powerbi_as_of)) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="meta">None yet.</p>');
  }
  var CORE_FIELDS = [['relationship_leads', 'Relationship-sourced leads'], ['file_starts', 'Total file starts'], ['preapprovals', 'Preapprovals issued'], ['preapproval_contracts', 'Preapprovals that went under contract'], ['current_client_intros', 'Current-client introductions'], ['past_client_intros', 'Past-client introductions']];
  function coreFormHtml() {
    var m = S.coreMonth || gMonth(), months = []; for (var i = 0; i < 12; i++) months.push(T.addMonths('2027-01-01', i));
    if (months.indexOf(m) < 0) months.unshift(m);
    var val = function (k) { var x = (S.g.core || []).find(function (c) { return String(c.month).slice(0, 10) === m && c.metric === k; }); return x ? x.value : ''; };
    var std = S.g.std || {};
    return '<h3>CORE Team monthly numbers</h3><form data-r27core class="r27oo"><label>Month<select name="month" data-r27cm>' + months.map(function (x) { return '<option value="' + x + '"' + (x === m ? ' selected' : '') + '>' + esc(new Date(x + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })) + '</option>'; }).join('') + '</select></label>' +
      CORE_FIELDS.map(function (f) { return '<label>' + esc(f[1]) + '<input type="number" min="0" name="' + f[0] + '" value="' + esc(val(f[0])) + '"></label>'; }).join('') +
      '<button type="submit">Save CORE numbers</button></form>' +
      '<h3>Standards goals</h3><form data-r27std class="r27oo"><label>Verified reactivations per month<input type="number" min="0" name="reactivations" value="' + esc(std.reactivations == null ? '' : std.reactivations) + '"></label><button type="submit">Save goal</button></form>';
  }
  function coreSubmit(f) {
    var fd = new FormData(f), btn = f.querySelector('button[type=submit]'), vals = {};
    CORE_FIELDS.forEach(function (x) { vals[x[0]] = fd.get(x[0]) === '' ? null : Number(fd.get(x[0])); });
    btn.disabled = true;
    return sess(function (tok) { return rpc('rm2027_set_core_counts', { p: { month: fd.get('month'), values: vals, by: 'Nyny', session: tok } }); })
      .then(function () { return goalsLoad(true); }).then(render).catch(function (err) { btn.disabled = false; global.alert('Not saved: ' + err.message); });
  }
  function stdSubmit(f) {
    var fd = new FormData(f), btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    return sess(function (tok) { return rpc('rm2027_set_standards_goals', { p: { reactivations: fd.get('reactivations'), session: tok } }); })
      .then(function () { return goalsLoad(true); }).then(render).catch(function (err) { btn.disabled = false; global.alert('Not saved: ' + err.message); });
  }
  function editGoal(m) {
    var x = T.goalFor(m, S.g.goals), v = global.prompt('New goal for ' + m.slice(0, 7) + ' as Channel / A excluding Channel / B', x.channel + '/' + x.a_ex_channel + '/' + x.b);
    if (!v) return; var n = v.split(/[\/,\s]+/).map(Number);
    if (n.length !== 3 || n.some(function (k) { return !(k >= 0) || Math.floor(k) !== k; })) return global.alert('Enter three whole numbers, like 2/19/24.');
    var reason = global.prompt('Reason for the change (kept in the revision history):'); if (!reason || !reason.trim()) return;
    return sess(function (tok) { return rpc('rm2027_set_tier_goal', { p: { month: m, channel: n[0], a_ex_channel: n[1], b: n[2], reason: reason, by: 'Nyny', session: tok } }); })
      .then(function () { return goalsLoad(true); }).then(render).catch(function (err) { global.alert('Not saved: ' + err.message); });
  }

  /* ---------- Weekly 1:1 with Amanda ---------- */
  var SYS = /snapshot|classification|lp tuesday file update|missing growth plan|^portfolio ·/i;
  var TALK = /positive|connected|reached|talked|meeting (held|scheduled)|requires follow-up|needs manager/i;
  function addDays(d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function monday(d) { var x = new Date(d + 'T12:00:00Z'), w = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() - w + 1); return x.toISOString().slice(0, 10); }
  function bizDays(a, b) { var n = 0; for (var d = a; d <= b; d = addDays(d, 1)) { var w = new Date(d + 'T12:00:00Z').getUTCDay(); if (w && w < 6) n++; } return n; }
  function ooLoad() {
    var t = today(), lw = addDays(monday(t), -7); S.oo = S.oo || {}; S.oo.loading = true; S.oo.err = null;
    return Promise.all([all('amanda_activities?act_date=gte.' + lw + '&select=act_type,act_date,outcome,agent_name'), api('rm_retention_config?key=eq.daily_goals&select=value')])
      .then(function (r) { S.oo.acts = r[0] || []; S.oo.goals = (r[1] && r[1][0] && r[1][0].value) || { cold_calls: 25, conversations: 8, new_meetings: 1, break_bread: 1 }; })
      .catch(function (e) { S.oo.err = e.message; })
      .then(function () { S.oo.loading = false; });
  }
  function ooNotes(force) {
    S.oo = S.oo || {};
    if (S.oo.notes && !force) return Promise.resolve(S.oo.notes);
    return sess(function (tok) { return rpc('rm2027_one_on_one', { p: { op: 'get', rm: 'Amanda', session: tok } }); })
      .then(function (r) { S.oo.notes = r || []; S.oo.notesErr = null; return S.oo.notes; }, function (e) { S.oo.notesErr = e.message; return []; });
  }
  function ooMetrics(ws, we) {
    var d = S.data, o = S.oo, acts = (o.acts || []).filter(function (a) { return a.act_date >= ws && a.act_date <= we && !SYS.test(a.act_type || ''); });
    var c = function (re) { return acts.filter(function (a) { return re.test(a.act_type || ''); }).length; };
    var outs = (d.outreach || []).filter(function (x) { var dd = String(x.created_at).slice(0, 10); return dd >= ws && dd <= we && (x.employee || 'Amanda') === 'Amanda'; });
    var doneActs = (d.actions || []).filter(function (a) { var dd = String(a.completed_at || '').slice(0, 10); return a.owner === 'Amanda' && a.status === 'done' && dd >= ws && dd <= we; });
    var dueActs = (d.actions || []).filter(function (a) { return a.owner === 'Amanda' && a.due_date >= ws && a.due_date <= we; });
    var plans = (d.plans || []).filter(function (p) { return p.status === 'completed' && p.completed_on >= ws && p.completed_on <= we; });
    var mineKeys = {}; (d.signals || []).forEach(function (sg) { if (sg.owner === 'Amanda') mineKeys[sg.agent_key] = 1; });
    var refs = (d.refs || []).filter(function (r) { return r.referral_date >= ws && r.referral_date <= we && mineKeys[r.agent_key]; });
    var react = reactivations(ws, we).filter(function (x) { return mineKeys[x.s.agent_key]; });
    return { days: bizDays(ws, we < today() ? we : today()), cold: c(/^cold calls$/i), talks: acts.filter(function (a) { return TALK.test(a.outcome || ''); }).length,
      meetings: c(/^new realtor meeting$/i), breads: c(/^break breads?$/i), planning: plans.length, outreach: outs.length, meaningful: outs.filter(function (x) { return x.meaningful; }).length,
      done: doneActs.length, due: dueActs.length, referrals: refs.length, react: react.length, total: acts.length };
  }
  function oneOnOneHtml() {
    var t = today(), ws = monday(t), we = addDays(ws, 4), lws = addDays(ws, -7), lwe = addDays(lws, 4), o = S.oo || {};
    if (!o.acts && !o.loading && !o.err) { ooLoad().then(render); ooNotes().then(render); return '<p class="meta">Loading this week’s numbers…</p>'; }
    if (o.loading) return '<p class="meta">Loading this week’s numbers…</p>';
    if (o.err) return '<div class="warn">Could not load activity (' + esc(o.err) + ').</div>';
    var g = o.goals, a = ooMetrics(ws, we), b = ooMetrics(lws, lwe), d = S.data;
    function row(label, cur, prev, target) {
      var tg = target == null ? '' : (cur >= target ? '<span class="r27ok">✓ ' + target + '</span>' : '<span class="r27miss">' + cur + ' of ' + target + '</span>');
      return '<tr><td>' + esc(label) + '</td><td><b>' + cur + '</b></td><td>' + tg + '</td><td class="meta">' + prev + '</td></tr>';
    }
    var overdue = (d.actions || []).filter(function (x) { return x.owner === 'Amanda' && (x.status === 'open' || x.status === 'in_progress') && x.due_date < t; });
    var plans = (d.plans || []).filter(function (p) { return p.status === 'completed' && p.completed_on >= ws; });
    var react = reactivations(ws, t);
    var saved = (o.notes || []).find(function (n) { return n.week_start === ws; }) || {};
    var prior = (o.notes || []).filter(function (n) { return n.week_start < ws; });
    var snap = { week_start: ws, through: t, metrics: a, goals: g };
    return '<h3>Weekly 1:1 · Amanda · week of ' + esc(fmt(ws)) + '</h3>' +
      '<div class="r27tw"><table class="r27t"><thead><tr><th>Measure</th><th>This week</th><th>Target so far</th><th>Last week</th></tr></thead><tbody>' +
      row('Prospecting calls (cold calls logged)', a.cold, b.cold, g.cold_calls * a.days) +
      row('Live conversations', a.talks, b.talks, g.conversations * a.days) +
      row('New Realtor meetings', a.meetings, b.meetings, g.new_meetings * a.days) +
      row('Break Breads', a.breads, b.breads, g.break_bread * a.days) +
      row('Recovery outreach logged (meaningful)', a.outreach + ' (' + a.meaningful + ')', b.outreach + ' (' + b.meaningful + ')', null) +
      row('Recovery and follow-up actions completed', a.done, b.done, a.due) +
      row('2027 business plans completed', a.planning, b.planning, null) +
      row('Referred leads from her agents', a.referrals, b.referrals, null) +
      row('Verified reactivations', a.react, b.react, null) +
      '</tbody></table></div>' +
      '<h3>Slipped (' + overdue.length + ' overdue now)</h3>' + (overdue.length ? overdue.slice(0, 12).map(function (x) { var sg = d.byKey[x.agent_key] || {}; return '<p>' + esc(nm(sg.display_name || x.agent_name)) + ' · ' + esc(x.title) + ' <span class="meta">due ' + esc(fmt(x.due_date)) + '</span></p>'; }).join('') + (overdue.length > 12 ? '<p class="meta">+' + (overdue.length - 12) + ' more</p>' : '') : '<p class="meta">Nothing overdue.</p>') +
      '<h3>Wins</h3>' + ((react.length || plans.length) ? react.map(function (x) { return '<p>Reactivated ' + esc(nm(x.s.display_name || x.s.agent_name)) + ' — referral ' + esc(fmt(x.date)) + ' after ' + x.gap + ' days</p>'; }).join('') + plans.map(function (p) { var sg = d.byKey[p.agent_key] || {}; return '<p>2027 plan completed with ' + esc(nm(sg.display_name || p.agent_name || p.agent_key)) + '</p>'; }).join('') : '<p class="meta">No reactivations or completed plans yet this week.</p>') +
      '<h3>Notes (private to you)</h3>' + (o.notesErr ? '<div class="warn">' + esc(o.notesErr) + ' <button type="button" data-r27="oonotes">Sign in</button></div>' : '') +
      '<form data-r27oo="' + esc(ws) + '" data-snap="' + esc(JSON.stringify(snap)) + '" class="r27oo">' +
      '<label>Development focus for this week<input name="focus" value="' + esc(saved.focus || '') + '"></label>' +
      '<label>Wins to recognize<textarea name="wins" rows="2">' + esc(saved.wins || '') + '</textarea></label>' +
      '<label>What slipped and why<textarea name="slipped" rows="2">' + esc(saved.slipped || '') + '</textarea></label>' +
      '<label>Commitments for next week<textarea name="commitments" rows="2">' + esc(saved.commitments || '') + '</textarea></label>' +
      '<label>Other notes<textarea name="notes" rows="2">' + esc(saved.notes || '') + '</textarea></label>' +
      '<button type="submit">Save 1:1 notes</button></form>' +
      (prior.length ? '<h3>Previous 1:1s</h3>' + prior.map(function (n) { return '<details><summary>Week of ' + esc(fmt(n.week_start)) + (n.focus ? ' · ' + esc(n.focus) : '') + '</summary>' + ['wins', 'slipped', 'commitments', 'notes'].filter(function (k) { return n[k]; }).map(function (k) { return '<p><b>' + esc(k.charAt(0).toUpperCase() + k.slice(1)) + ':</b> ' + esc(n[k]) + '</p>'; }).join('') + '</details>'; }).join('') : '');
  }
  function render() {
    var host = doc.getElementById('rm27dBody'); if (!host) return;
    if (S.err) { host.innerHTML = '<div class="warn">Could not load live data (' + esc(S.err) + '). <button type="button" data-r27="reload">Retry</button></div>'; return; }
    if (!S.data) { host.innerHTML = '<p>Loading live relationship data…</p>'; return; }
    var d = S.data, t = today(), open = d.actions.filter(function (a) { return a.status === 'open' || a.status === 'in_progress'; });
    var mine = open.filter(function (a) { return a.owner === 'Nyny'; }), overdue = open.filter(function (a) { return a.due_date < t; });
    var em = d.cases.filter(function (c) { return c.severity === 'emergency'; }), cr = d.cases.filter(function (c) { return c.severity === 'critical'; });
    var needApproval = em.filter(function (c) { return !c.director_approved_at; }), reviewDue = em.filter(function (c) { return c.next_review_due && c.next_review_due <= t; });
    var planDone = d.plans.filter(function (p) { return p.status === 'completed'; }).length, meetings = d.plans.reduce(function (n, p) { return n + Number(p.total_meetings || 0); }, 0);
    var ms = t.slice(0, 8) + '01', react = reactivations(ms, t);
    var tiles = [['goals', goalTileText(), 'Monthly tier goals'], ['cases', em.length, 'Critical relationship recovery (90+)'], ['cases', cr.length, 'High-priority recovery (60–89)'], ['approve', needApproval.length, 'Awaiting your strategy approval'], ['review', reviewDue.length, 'Weekly internal reviews due'],
      ['mine', mine.length, 'Director-owned actions'], ['overdue', overdue.length, 'Overdue items (all owners)'], ['planning', planDone, '2027 plans completed (unique agents)'], ['react', react.length, 'Verified reactivations this month'], ['oneonone', '1:1', 'Weekly 1:1 with Amanda']];
    var h = '<p class="meta">Loaded ' + esc(S.loadedAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })) + '. <button type="button" class="r27link" data-r27="reload">Refresh</button></p>' +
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
    if (tab === 'goals') body = goalsHtml();
    else if (tab === 'cases') body = '<h3>Critical relationship recovery (90+ days)</h3>' + caseTable(em) + '<h3>High-priority recovery (60–89 days)</h3>' + caseTable(cr);
    else if (tab === 'approve') body = '<h3>Critical recovery cases awaiting your approval</h3>' + caseTable(needApproval);
    else if (tab === 'review') body = '<h3>Weekly internal reviews due</h3>' + caseTable(reviewDue);
    else if (tab === 'mine') body = '<h3>Director-owned actions</h3>' + actionList(mine);
    else if (tab === 'overdue') body = '<h3>Overdue commitments and actions</h3>' + actionList(overdue);
    else if (tab === 'planning') {
      var counts = {}; d.plans.forEach(function (p) { counts[p.status] = (counts[p.status] || 0) + 1; });
      body = '<h3>2027 business planning</h3><p>' + Object.keys(PLAN).map(function (k) { return esc(PLAN[k]) + ': <b>' + (counts[k] || 0) + '</b>'; }).join(' · ') + ' · Total meetings: <b>' + meetings + '</b></p>' +
        '<div class="r27tw"><table class="r27t"><thead><tr><th>Agent</th><th>Status</th><th>Date</th><th>Goals</th><th>Growth opportunities</th><th>Next action</th><th>Owner</th></tr></thead><tbody>' +
        d.plans.filter(function (p) { return p.status !== 'not_approached'; }).map(function (p) { var s = d.byKey[p.agent_key] || {}; return '<tr><td>' + esc(nm(s.display_name || p.agent_name || p.agent_key)) + '</td><td>' + esc(PLAN[p.status]) + '</td><td>' + esc(fmt(p.completed_on || p.scheduled_for || p.invited_on)) + '</td><td>' + esc(p.business_goals || '') + '</td><td>' + esc(p.growth_opportunities || '') + '</td><td>' + esc(p.next_action || '') + '</td><td>' + esc(p.owner || '') + '</td></tr>'; }).join('') + '</tbody></table></div>';
    } else if (tab === 'oneonone') {
      body = oneOnOneHtml();
    } else if (tab === 'react') {
      body = '<h3>Verified reactivations this month</h3><p class="meta">A new referral after 90+ days without one.</p>' + (react.length ? react.map(function (x) { return '<p>' + esc(nm(x.s.display_name || x.s.agent_name)) + ' — referral ' + esc(fmt(x.date)) + ' after ' + x.gap + ' days</p>'; }).join('') : '<p class="meta">None yet this month.</p>') +
        '<h3>Realtor feedback (latest)</h3>' + (d.outreach.filter(function (o) { return o.learned; }).slice(0, 15).map(function (o) { return '<p><b>' + esc(nm(o.agent_name)) + '</b> · ' + esc(fmt(o.created_at)) + ' · ' + esc(o.outcome) + '<br>' + esc(o.learned) + '</p>'; }).join('') || '<p class="meta">No feedback captured yet.</p>') +
        '<h3>Growth opportunities</h3>' + (d.plans.filter(function (p) { return p.growth_opportunities; }).map(function (p) { return '<p><b>' + esc(nm(p.agent_name)) + '</b> — ' + esc(p.growth_opportunities) + '</p>'; }).join('') || '<p class="meta">None documented yet.</p>') +
        '<h3>Historical relationship performance (monthly snapshots)</h3>' + (d.snaps.length ? '<div class="r27tw"><table class="r27t"><thead><tr><th>Month</th><th>Active partners</th><th>Referred leads</th><th>Critical</th><th>Emergency</th><th>Plans completed</th></tr></thead><tbody>' + d.snaps.map(function (x) { var m = x.metrics || {}, r = m.risk || {}; return '<tr><td>' + esc(String(x.month).slice(0, 7)) + '</td><td>' + esc(m.active_partners) + '</td><td>' + esc(m.referred_leads_mtd) + '</td><td>' + esc(r.critical) + '</td><td>' + esc(r.emergency) + '</td><td>' + esc(m.business_plans_completed) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="meta">Snapshots begin December 2026.</p>');
    }
    host.innerHTML = h + '<div class="r27body">' + body + '</div>';
  }
  var CSS = '.r27tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:10px 0 16px}.r27tile{text-align:left;border:1px solid #e3dcec;background:#fff;border-radius:12px;padding:12px;cursor:pointer;font:inherit}.r27tile b{display:block;font-size:24px;color:#3a2754}.r27tile span{font-size:12.5px;color:#6a5d7c}' +
    '.r27tw{overflow-x:auto}.r27t{width:100%;border-collapse:collapse;font-size:13px}.r27t th{text-align:left;font-size:11.5px;color:#76698a;border-bottom:1px solid #ebe5f2;padding:6px}.r27t td{padding:7px 6px;border-bottom:1px solid #f3eff7;vertical-align:top}' +
    '.r27t button,.r27act button{border:1px solid #7a5aa8;background:#fff;color:#5a3d86;border-radius:7px;padding:5px 8px;font:600 12px inherit;cursor:pointer;margin:2px 0}.r27act{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid #f1edf6}.r27link{border:0;background:none;color:#5a3d86;font-weight:600;cursor:pointer}' +
    '.r27ok{color:#1d6b43;font-weight:600}.r27miss{color:#a14d00;font-weight:600}.r27oo{display:grid;gap:8px;max-width:640px}.r27oo label{display:grid;gap:4px;font-size:12.5px;color:#5b4f6b}.r27oo input,.r27oo textarea{font:inherit;padding:7px 9px;border:1px solid #ddd5ea;border-radius:8px}.r27oo button{justify-self:start;border:0;background:#5b3f9e;color:#fff;border-radius:9px;padding:8px 14px;font-weight:600;cursor:pointer}' +
    '@media(max-width:760px){.r27tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}';
  function ooSubmit(e) {
    var cf = e.target.closest && e.target.closest('form[data-r27core]'); if (cf) { e.preventDefault(); return coreSubmit(cf); }
    var sf = e.target.closest && e.target.closest('form[data-r27std]'); if (sf) { e.preventDefault(); return stdSubmit(sf); }
    var f = e.target.closest && e.target.closest('form[data-r27oo]'); if (!f) return; e.preventDefault();
    var btn = f.querySelector('button[type=submit]'), fd = new FormData(f), p = { op: 'save', rm: 'Amanda', week_start: f.dataset.r27oo };
    ['focus', 'wins', 'slipped', 'commitments', 'notes'].forEach(function (k) { p[k] = fd.get(k) || ''; });
    try { p.snapshot = JSON.parse(f.dataset.snap); } catch (x) {}
    btn.disabled = true; btn.textContent = 'Saving…';
    sess(function (tok) { p.session = tok; return rpc('rm2027_one_on_one', { p: p }); })
      .then(function () { return ooNotes(true); }).then(function () { btn.textContent = 'Saved ✓'; setTimeout(render, 900); })
      .catch(function (err) { btn.disabled = false; btn.textContent = 'Save 1:1 notes'; global.alert('Not saved: ' + err.message); });
  }
  function mount() {
    if (doc.getElementById('view-rm-2027')) return;
    var main = doc.querySelector('main.main') || doc.querySelector('.main'), nav = doc.querySelector('.nav');
    if (!main || !nav) return setTimeout(mount, 300);
    var st = doc.createElement('style'); st.textContent = CSS; doc.head.appendChild(st);
    var sec = doc.createElement('section'); sec.className = 'view'; sec.id = 'view-rm-2027';
    sec.innerHTML = '<div class="viewHead"><h2>Retention & Recovery</h2><button class="backBtn" data-view="overview">← Overview</button></div><div id="rm27dBody"></div>';
    main.appendChild(sec);
    var btn = doc.createElement('button'); btn.type = 'button'; btn.setAttribute('data-view', 'rm-2027'); btn.textContent = 'Retention & Recovery'; nav.appendChild(btn);
    var loaded = false; function ensure() { if (!loaded) { loaded = true; render(); load().then(function () { render(); return goalsLoad(); }).then(render); } }
    btn.addEventListener('click', ensure);
    sec.addEventListener('submit', ooSubmit);
    sec.addEventListener('change', function (e) { if (e.target.matches('[data-r27gm]')) { S.gMonth = e.target.value; render(); } if (e.target.matches('[data-r27gs]')) { S.gScope = e.target.value; render(); } if (e.target.matches('[data-r27cm]')) { S.coreMonth = e.target.value; render(); } });
    sec.addEventListener('click', function (e) {
      if (e.target.closest('[data-r27="oonotes"]')) { return ooNotes(true).then(render); }
      var t = e.target.closest('[data-r27tab]'); if (t) { S.tab = t.dataset.r27tab; return render(); }
      var ge = e.target.closest('[data-r27gedit]'); if (ge) return editGoal(ge.dataset.r27gedit);
      if (e.target.closest('[data-r27="greload"]')) { S.g = null; return render(); }
      if (e.target.closest('[data-r27="reload"]')) { S.data = null; S.oo = null; S.g = null; render(); return load().then(render); }
      var a = e.target.closest('[data-r27approve]');
      if (a) { var strat = global.prompt('Approved recovery or long-term relationship strategy:'); if (!strat || !strat.trim()) return; a.disabled = true;
        return sess(function (tok) { return rpc('rm2027_update_case', { p: { id: a.dataset.r27approve, strategy: strat, director_approve: 'true', by: 'Nyny', review_note: 'Director approved strategy', session: tok } }); }).then(function () { return load(); }).then(render).catch(function (err) { a.disabled = false; global.alert('Not saved: ' + err.message); }); }
      var r = e.target.closest('[data-r27review]');
      if (r) { var note = global.prompt('Internal review — what changed and what happens next?'); if (!note || !note.trim()) return; r.disabled = true;
        return rpc('rm2027_update_case', { p: { id: r.dataset.r27review, review_note: note, by: 'Nyny' } }).then(function () { return load(); }).then(render).catch(function (err) { r.disabled = false; global.alert('Not saved: ' + err.message); }); }
      var dn = e.target.closest('[data-r27done]');
      if (dn) { var ev = global.prompt('What was done? (required)'); if (!ev || !ev.trim()) return; dn.disabled = true;
        return sess(function (tok) { return rpc('rm2027_update_action', { p: { id: dn.dataset.r27done, status: 'done', evidence: ev, by: 'Nyny', session: tok } }); }).then(function () { return load(); }).then(render).catch(function (err) { dn.disabled = false; global.alert('Not saved: ' + err.message); }); }
    });
    if (location.hash === '#rm-2027') { ensure(); setTimeout(function () { if (typeof showView === 'function') showView('rm-2027'); }, 0); }
  }
  global.RM2027Director = { load: load, state: S, reactivations: reactivations };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { setTimeout(mount, 0); }); else setTimeout(mount, 0);
})(typeof window !== 'undefined' ? window : globalThis);
