/*
 * Accounts to move: C agents who reached 2 closings (to the Director) and the Director's Realtors with 90 quiet days (to Reconnect).
 * Also Amanda's five C-to-B agents for the week, for the Monday review. Rules: rm-b-path-2027.js. Moves run in the database
 * through rm2027_owner_decision, need the Director sign-in, and change everything together or nothing.
 */
(function (global) {
  'use strict';
  var doc = global.document, L = global.RM27Lanes; if (!doc || !L) return;
  var S = { d: null, err: '', msg: '', busy: '' };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nm(n) { return typeof directorDisplayName === 'function' ? directorDisplayName(n) : n; }
  function key(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()); }
  function nice(d) { return d ? new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'none'; }
  function rpc(fn, args) {
    return fetch(DIRECTOR_RM_URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: DIRECTOR_RM_KEY, Authorization: 'Bearer ' + DIRECTOR_RM_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) })
      .then(function (r) { return r.json().catch(function () { return null; }).then(function (j) { if (!r.ok) throw new Error((j && j.message) || 'Request failed (' + r.status + ')'); return j; }); });
  }
  function load() {
    var t = today(), mon = L.monday(t);
    return Promise.all([dSb('rm2027_tier_portfolio?select=*&limit=1000'), rpc('rm2027_agent_signals'), rpc('rm2027_agent_pipeline'), dSb('rm_owner_exceptions?select=agent_key,kind,keep_until&limit=1000'),
      dSb('rm_weekly_growth?owner=eq.Amanda&week_start=eq.' + mon + '&select=agent_names&limit=1'), dSb('amanda_activities?act_date=gte.' + mon + '&act_date=lte.' + t + '&select=agent_name,act_type,act_date,outcome&order=id.asc&limit=1000')])
      .then(function (r) {
        var pipe = new Map(((r[2] || {}).agents || []).map(function (a) { return [a.agent_key, a]; })), by = new Map((r[0] || []).map(function (x) { return [x.agent_key, x]; })), talk = {};
        (r[5] || []).forEach(function (a) { if (L.talked(a)) talk[key(a.agent_name)] = a.act_date; });
        var names = ((r[4] || [])[0] || {}).agent_names || [];
        S.d = { up: L.handoffs(r[0], r[3], t), quiet: L.quiet(r[1], pipe, r[3], t), week: names.map(function (n) { return { name: n, row: by.get(key(n)), talked: talk[key(n)] || '' }; }) }; S.err = '';
      }).catch(function () { S.err = '1'; }).then(render);
  }
  function row(name, line, yes, no) {
    var off = S.busy ? ' disabled' : '';
    return '<li><div><button type="button" class="dlWho" data-view-agent="' + esc(name) + '">' + esc(nm(name)) + '</button><div class="dlMeta">' + line + '</div></div><div class="dlActs"><button type="button" class="btn primary" data-dl="' + yes[0] + '" data-agent="' + esc(name) + '"' + off + '>' + yes[1] + '</button><button type="button" class="btn" data-dl="' + no[0] + '" data-agent="' + esc(name) + '"' + off + '>' + no[1] + '</button></div></li>';
  }
  function render() {
    var h = doc.getElementById('directorLanes'); if (!h) return; var d = S.d, body;
    if (!d) body = S.err ? '<p class="dlMeta">This list could not load. <button type="button" class="btn" data-dl="reload">Try again</button></p>' : '<p class="dlMeta">Loading…</p>';
    else {
      var talked = d.week.filter(function (x) { return x.talked; }).length;
      body = (d.up.length ? '<h4>Reached B: ready to move to you</h4><ul>' + d.up.map(function (r) { return row(r.agent_name, r.closes + ' closings, latest ' + nice(r.latest_close_date) + ' · LP ' + esc(r.lp || 'none'), ['to_director', 'Move to me'], ['keep_rm', 'Keep with Amanda']); }).join('') + '</ul>' : '') +
        (d.quiet.length ? '<h4>Quiet more than 90 days</h4><ul>' + d.quiet.map(function (q) { return row(q.s.agent_name, q.days + ' days · last lead ' + nice(q.s.last_referral) + ', last closing ' + nice(q.s.latest_close) + ' · LP ' + esc(q.s.lp || 'none'), ['to_reconnect', 'Move to Reconnect'], ['keep_director', 'Keep 30 days']); }).join('') + '</ul>' : '') +
        (!d.up.length && !d.quiet.length ? '<p class="dlMeta">Nothing to move right now.</p>' : '') +
        '<details><summary>Amanda’s C-to-B focus this week' + (d.week.length ? ' · ' + talked + ' of ' + d.week.length + ' talked with' : '') + '</summary>' + (d.week.length ? '<ul>' + d.week.map(function (x) { return '<li><div><button type="button" class="dlWho" data-view-agent="' + esc(x.name) + '">' + esc(nm(x.name)) + '</button><div class="dlMeta">' + (x.row ? x.row.closes + ' closing' + (x.row.closes === 1 ? '' : 's') + ' · ' + (x.row.total_leads_past_year || 0) + ' leads · ' : '') + (x.talked ? 'talked ' + nice(x.talked) : 'no conversation yet') + '</div></div></li>'; }).join('') + '</ul>' : '<p class="dlMeta">Her list is set the first time her tracker opens each week.</p>') + '</details>';
    }
    h.innerHTML = '<div class="focusSectionHead"><h3>Accounts to move' + (d && d.up.length + d.quiet.length ? ' · ' + (d.up.length + d.quiet.length) : '') + '</h3></div>' + (S.msg ? '<p class="dlMsg" role="status">' + esc(S.msg) + '</p>' : '') + body;
  }
  var ASK = {
    to_director: function (n) { return 'Move ' + n + ' from Amanda to you? Open follow-ups come with the account, and Amanda gets a task to introduce you.'; },
    to_reconnect: function (n) { return 'Move ' + n + ' to Amanda’s Reconnect list? The LP is removed until business comes back. Follow-ups you logged yourself stay on your list until you close them.'; }
  }, DONE = { to_director: ' is yours now.', keep_rm: ' stays with Amanda.', to_reconnect: ' is on Amanda’s Reconnect list.', keep_director: ' stays with you. This will ask again in 30 days if nothing comes in.' };
  function decide(op, agent) {
    if (S.busy || (ASK[op] && !global.confirm(ASK[op](nm(agent))))) return;
    if (!global.RM27DirectorSession) { S.msg = 'Director sign-in is not available on this page.'; return render(); }
    S.busy = agent; S.msg = 'Saving…'; render();
    global.RM27DirectorSession.withSession(function (tok) { return rpc('rm2027_owner_decision', { p: { op: op, agent_name: agent, session: tok } }); })
      .then(function () { S.msg = nm(agent) + DONE[op]; }, function (e) { S.msg = 'Not changed: ' + e.message; })
      .then(function () { S.busy = ''; return load(); });
  }
  function mount() {
    var at = doc.querySelector('#directorFocusHome .focusColumns'); if (!at || doc.getElementById('directorLanes')) return !!at;
    var st = doc.createElement('style'); st.textContent = '#directorLanes{margin:14px 0}#directorLanes h3{margin:0;font-size:17px}#directorLanes h4{margin:14px 0 2px;font-size:14px}#directorLanes ul{list-style:none;margin:0;padding:0}#directorLanes li{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;justify-content:space-between;padding:11px 0;border-top:1px solid var(--line)}#directorLanes .dlWho{border:0;background:none;padding:0;font:inherit;font-weight:650;font-size:15px;color:var(--ink);text-align:left;cursor:pointer;overflow-wrap:anywhere}#directorLanes .dlMeta{font-size:13px;color:var(--muted);line-height:1.45}#directorLanes .dlActs{display:flex;flex-wrap:wrap;gap:8px}#directorLanes .btn{min-height:40px;font-size:14px}#directorLanes .dlMsg{margin:10px 0;padding:10px 12px;border-radius:10px;background:var(--soft);font-size:14px}#directorLanes summary{cursor:pointer;padding:12px 0 4px;font-size:14px;font-weight:600}';
    doc.head.appendChild(st);
    at.insertAdjacentHTML('beforebegin', '<section id="directorLanes" class="card" aria-label="Accounts to move"></section>');
    doc.getElementById('directorLanes').addEventListener('click', function (e) { var b = e.target.closest('[data-dl]'); if (!b) return; if (b.dataset.dl === 'reload') { S.err = ''; render(); load(); } else decide(b.dataset.dl, b.dataset.agent); });
    render(); load(); return true;
  }
  function start() { if (mount()) return; var n = 0, i = setInterval(function () { if (mount() || ++n > 60) clearInterval(i); }, 250); }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
  global.DirectorLanes = { reload: load };
})(typeof window !== 'undefined' ? window : globalThis);
