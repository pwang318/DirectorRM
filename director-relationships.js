/*
 * Director relationship board: overdue, awaiting response, needs attention, upcoming and healthy, Realtors first.
 * Counts and lists both come from one database function (director_relationships), so a tile always equals its list.
 * Private Director items stay hidden behind Director sign-in; until then they are counted, not named.
 */
(function (global) {
  'use strict';
  var RANK = { Channel: 0, A: 1, B: 2, C: 3 };
  var TABS = [['overdue', 'Overdue', 'Past the date set'], ['awaiting', 'Awaiting response', 'Outreach sent, no reply'], ['attention', 'Needs attention', 'Slowing or quiet'],
    ['upcoming', 'Upcoming', 'Dated commitments'], ['healthy', 'Healthy', 'On normal cadence']];

  function key(v) { return String(v || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function days(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); }
  function rank(g) { return RANK[g] == null ? 4 : RANK[g]; }

  // One place decides what each tile holds. Counts are the length of these lists.
  function lists(data, lane) {
    var tasks = (data.tasks || []).filter(function (t) { return t.lane === lane; });
    var people = (data.people || []).filter(function (p) { return p.lane === lane; });
    var byTier = function (a, b) { return rank(a.grade) - rank(b.grade) || (b.leads || 0) - (a.leads || 0) || String(a.agent).localeCompare(String(b.agent)); };
    var byDue = function (a, b) { return String(a.due || '9').localeCompare(String(b.due || '9')) || rank(a.grade) - rank(b.grade); };
    return {
      overdue: tasks.filter(function (t) { return t.bucket === 'overdue'; }).sort(byDue),
      awaiting: tasks.filter(function (t) { return t.bucket === 'awaiting' && !t.folded; }).sort(byTier),
      upcoming: tasks.filter(function (t) { return t.bucket === 'upcoming'; }).sort(byDue),
      attention: people.filter(function (p) { return p.group === 'attention'; }).sort(byTier),
      healthy: people.filter(function (p) { return p.group === 'healthy'; }).sort(byTier),
      all: people.slice().sort(function (a, b) { return String(a.agent).localeCompare(String(b.agent)); })
    };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { lists: lists, days: days }; return; }

  var doc = global.document, state = { data: null, lane: 'realtor', tab: 'overdue', q: '', error: '', token: null, busy: false, open: {} };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(d) { return d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.slice(0, 4) === state.data.today.slice(0, 4) ? undefined : 'numeric', timeZone: 'UTC' }) : ''; }
  function name(n) { return typeof directorDisplayName === 'function' ? directorDisplayName(n) : n; }
  function rpc(fn, body) {
    return fetch(DIRECTOR_RM_URL + '/rest/v1/rpc/' + fn, { method: 'POST', cache: 'no-store', headers: { apikey: DIRECTOR_RM_KEY, Authorization: 'Bearer ' + DIRECTOR_RM_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { if (!r.ok) throw new Error('Relationships could not load (' + r.status + ')'); return r.json(); });
  }

  var CSS = '#dirRel{margin:0 0 20px}#dirRel .drHead{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;justify-content:space-between;margin-bottom:12px}#dirRel h2{margin:0;font-size:20px}' +
    '#dirRel .drLane{display:inline-flex;border:1px solid var(--line);border-radius:10px;background:#fff;padding:3px}#dirRel .drLane button{border:0;background:none;border-radius:8px;padding:8px 12px;min-height:40px;font-size:13px;color:var(--ink);cursor:pointer}#dirRel .drLane button[aria-pressed=true]{background:var(--navy);color:#fff}' +
    '#dirRel .drTiles{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}#dirRel .drTile{text-align:left;border:1px solid var(--line);border-radius:12px;background:#fff;padding:12px;min-height:44px;cursor:pointer;color:var(--ink)}#dirRel .drTile b{display:block;font-size:26px;line-height:1.1;font-variant-numeric:tabular-nums}#dirRel .drTile span{display:block;font-size:13px;font-weight:600;margin-top:3px}#dirRel .drTile small{font-size:12px;color:var(--muted)}' +
    '#dirRel .drTile[aria-pressed=true]{outline:2px solid var(--navy);outline-offset:-1px}#dirRel .drTile.overdue b{color:#a8323c}#dirRel .drTile.attention b{color:#8f5b0c}#dirRel .drTile.healthy b{color:#25664f}' +
    '#dirRel .drList{background:#fff;border:1px solid var(--line);border-radius:12px;margin-top:10px;overflow:hidden}#dirRel .drRow{border-bottom:1px solid var(--line)}#dirRel .drRow:last-child{border-bottom:0}' +
    '#dirRel .drRow>summary,#dirRel .drPlain{list-style:none;cursor:pointer;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 12px;padding:12px 14px}#dirRel .drPlain{cursor:default}#dirRel summary::-webkit-details-marker{display:none}#dirRel .drRow>summary:hover{background:#f8faf7}' +
    '#dirRel .drName{font-weight:650;font-size:15px;overflow-wrap:anywhere}#dirRel .drTier{display:inline-block;font-size:12px;font-weight:600;border:1px solid var(--line);border-radius:6px;padding:0 6px;margin-left:6px}#dirRel .drWhen{font-size:13px;white-space:nowrap;text-align:right;color:var(--muted)}#dirRel .drWhen.late{color:#a8323c;font-weight:650}' +
    '#dirRel .drWhy{grid-column:1/-1;font-size:14px;line-height:1.45;overflow-wrap:anywhere}#dirRel .drMeta{grid-column:1/-1;font-size:13px;color:var(--muted)}' +
    '#dirRel dl{margin:0;padding:2px 14px 12px;display:grid;grid-template-columns:150px minmax(0,1fr);gap:7px 12px;font-size:14px;line-height:1.45}#dirRel dt{color:var(--muted)}#dirRel dd{margin:0;overflow-wrap:anywhere}#dirRel .drActs{display:flex;flex-wrap:wrap;gap:8px;padding:0 14px 14px}#dirRel .drActs .btn,#dirRel .drActs a{min-height:40px;font-size:13px;display:inline-flex;align-items:center;text-decoration:none;color:inherit}' +
    '#dirRel .drBar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;margin-top:10px;font-size:13px;color:var(--muted)}#dirRel .drBar button{border:0;background:none;color:var(--blue);font-weight:600;font-size:13px;cursor:pointer;min-height:40px;padding:0}#dirRel input{min-height:42px;border:1px solid var(--line);border-radius:10px;padding:8px 12px;font-size:16px;width:min(280px,100%)}#dirRel .drEmpty{padding:18px 14px;font-size:14px;color:var(--muted)}' +
    '@media(max-width:760px){#dirRel .drTiles{grid-template-columns:repeat(2,minmax(0,1fr))}#dirRel .drTile:first-child{grid-column:1/-1}#dirRel .drTile{padding:10px 12px}#dirRel dl{grid-template-columns:1fr;gap:1px 0}#dirRel dd{margin-bottom:8px}#dirRel .drLane{width:100%}#dirRel .drLane button{flex:1}}';

  function person(agent) { return state.data.people.filter(function (p) { return key(p.agent) === key(agent); })[0]; }
  function noun(t) { return /relationship check/i.test(t || '') ? 'Director conversation' : t || 'Conversation'; }
  function ago(n) { return n === 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'; }
  function contactLine(p) {
    if (!p.lastContact) return 'None on record';
    var c = p.lastContact;
    return fmt(c.date) + ' (' + ago(days(c.date, state.data.today)) + ') · ' + esc(c.file ? 'File update call' : noun(c.type)) + (c.who ? ' · ' + esc(c.who) : '') + (c.note ? '<br>' + esc(c.note) : '');
  }
  function status(p) {
    return { overdue: 'Overdue action', attention: 'Needs attention', scheduled: 'Quiet, next step is booked', healthy: 'Healthy' }[p.group] + (p.signals.length ? ': ' + p.signals.join('; ') : '');
  }
  function detail(p, task) {
    var rows = [];
    function add(k, v) { if (v) rows.push('<dt>' + k + '</dt><dd>' + v + '</dd>'); }
    if (task && task.next && task.next !== task.action) add('Next step', esc(task.next));
    if (task && task.summary) add('Record', (task.since ? fmt(task.since) + ' · ' : '') + esc(task.summary));
    if (p) {
      add('Status', esc(status(p)));
      add('Last conversation', contactLine(p));
      if (p.lastAttempt) add('Since then', fmt(p.lastAttempt.date) + ' · ' + esc(noun(p.lastAttempt.type)) + ', no reply logged');
      if (p.profileContact) add('Profile date', fmt(p.profileContact) + ' is saved as last contact, with no conversation logged that day');
      add('Latest feedback', p.feedback ? esc(p.feedback.text) + '<br><small>' + (p.feedback.undated ? 'Noted ' + fmt(p.feedback.date) + '; conversation date not recorded' : fmt(p.feedback.date)) + '</small>' : 'None documented');
      add(p.lane === 'realtor' ? 'Growth plan' : 'Plan', esc(p.strategy || p.recommendation || 'Not set'));
      if (p.lane === 'realtor' && p.leads != null) add('Production', p.closes + ' closing' + (p.closes === 1 ? '' : 's') + ', ' + p.leads + ' leads in the past year' + (p.lastLead ? ' · last lead ' + fmt(p.lastLead) : ''));
      add('Next date', p.nextTouch ? fmt(p.nextTouch) : 'None set');
      add('LP / RM', esc(p.lp + ' / ' + p.rm));
    } else if (task) add('LP / RM', esc((task.lp || 'Unassigned') + ' / ' + (task.rm || 'Unassigned')));
    var agent = p ? p.agent : task && task.agent;
    return '<dl>' + rows.join('') + '</dl><div class="drActs">' + (agent ? '<button type="button" class="btn" data-view-agent="' + esc(agent) + '">Open profile and notes</button>' : '') +
      '<a class="btn" href="https://pwang318.github.io/amanda-tracker/" target="_blank" rel="noopener">Update in Director Hub</a></div>';
  }
  function tier(g) { return g ? '<span class="drTier">' + esc(g) + '</span>' : ''; }
  function row(id, agent, grade, when, late, why, meta, body) {
    return '<details class="drRow" data-dr-row="' + esc(id) + '"' + (state.open[id] ? ' open' : '') + '><summary><span class="drName">' + esc(name(agent)) + tier(grade) + '</span><span class="drWhen' + (late ? ' late' : '') + '">' + when + '</span><span class="drWhy">' + esc(why) + '</span><span class="drMeta">' + esc(meta) + '</span></summary>' + body + '</details>';
  }
  function taskRow(t) {
    var today = state.data.today, late = t.bucket === 'overdue', n = t.due ? days(today, t.due) : null;
    var when = late ? -n + ' day' + (n === -1 ? '' : 's') + ' late' : t.due ? (n === 0 ? 'Today' : fmt(t.due)) : t.since ? 'Sent ' + fmt(t.since) : 'No date set';
    if (t.locked) return '';
    var p = person(t.agent), quiet = t.bucket === 'awaiting' && !t.due;
    var why = t.action || (quiet && p && p.strategy ? 'If no reply: ' + p.strategy : p && p.strategy) || t.summary || 'Open the record for details';
    var meta = [late ? 'Due ' + fmt(t.due) : '', t.status, 'LP ' + (t.lp || 'Unassigned'), t.owner && t.owner !== 'Nyny' ? 'Owner ' + t.owner : '', t.private ? 'Private' : ''].filter(Boolean).join(' · ');
    return row(t.id, t.agent || t.type, t.grade, when, late, why, meta, detail(p, t));
  }
  function personRow(p, tab) {
    var why = tab === 'healthy' ? (p.strategy || p.recommendation || 'No action needed. Keep the normal cadence.') : p.signals.length ? p.signals.join('. ') + '.' : status(p);
    var meta = (tab === 'attention' && p.strategy ? 'Next: ' + p.strategy + ' · ' : '') + 'LP ' + p.lp + (p.coMarketing ? ' · Co-marketing' : '');
    return row(tab + ':' + p.agent, p.agent, p.grade, p.nextTouch ? 'Next ' + fmt(p.nextTouch) : p.lastContact ? 'Spoke ' + fmt(p.lastContact.date) : 'No date set', false, why, meta, detail(p));
  }

  function render() {
    var host = doc.getElementById('dirRel'); if (!host) return;
    if (!state.data) { host.innerHTML = '<div class="drList"><div class="drEmpty">' + (state.error ? esc(state.error) + '. <button type="button" class="btn" data-dr="reload">Try again</button>' : 'Loading your relationships…') + '</div></div>'; return; }
    var L = lists(state.data, state.lane), all = lists(state.data, 'partner'), q = key(state.q);
    var tab = q ? 'all' : state.tab, rows = L[tab] || [];
    if (q) rows = rows.filter(function (p) { return key(p.agent + ' ' + name(p.agent) + ' ' + p.lp).indexOf(q) >= 0; });
    var locked = rows.filter(function (r) { return r.locked; }).length;
    var body = rows.map(function (r) { return r.group ? personRow(r, tab) : taskRow(r); }).join('');
    if (locked) body += '<div class="drPlain"><span class="drWhy">' + locked + ' more ' + (locked === 1 ? 'is a private Director item' : 'are private Director items') + '.</span><span class="drActs" style="padding:0;grid-column:1/-1"><button type="button" class="btn" data-dr="signin">Sign in to see ' + (locked === 1 ? 'it' : 'them') + '</button></span></div>';
    var title = { all: q ? 'Search results' : 'Everyone', overdue: 'Overdue', awaiting: 'Awaiting response', attention: 'Needs attention, highest value first', upcoming: 'Upcoming', healthy: 'Healthy' }[tab];
    var focused = doc.activeElement && doc.activeElement.id === 'drSearch', caret = focused ? doc.activeElement.selectionStart : 0;
    host.innerHTML = '<div class="drHead"><h2>' + (state.lane === 'realtor' ? 'My Realtors' : 'Builders and strategic partners') + '</h2><div class="drLane" role="group" aria-label="Relationship type">' +
      '<button type="button" data-dr-lane="realtor" aria-pressed="' + (state.lane === 'realtor') + '">Realtors</button><button type="button" data-dr-lane="partner" aria-pressed="' + (state.lane === 'partner') + '">Builders &amp; partners' + (all.overdue.length && state.lane === 'realtor' ? ' (' + all.overdue.length + ' overdue)' : '') + '</button></div></div>' +
      '<div class="drTiles">' + TABS.map(function (t) { return '<button type="button" class="drTile ' + t[0] + '" data-dr-tab="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '"><b>' + L[t[0]].length + '</b><span>' + t[1] + '</span><small>' + t[2] + '</small></button>'; }).join('') + '</div>' +
      '<div class="drBar"><span><b style="color:var(--ink)">' + title + ' · ' + rows.length + '</b></span><input id="drSearch" type="search" placeholder="Find by name or LP" aria-label="Find a relationship by name or LP" value="' + esc(state.q) + '"></div>' +
      '<div class="drList">' + (body || '<div class="drEmpty">' + (q ? 'No match in this view.' : 'Nothing here right now.') + '</div>') + '</div>' +
      '<div class="drBar"><button type="button" data-dr-tab="all">All ' + L.all.length + (state.lane === 'realtor' ? ' Realtors' : ' partners') + '</button><span>' + (state.error ? esc(state.error) + ' · showing the last good copy' : 'As of ' + fmt(state.data.today) + ' Eastern') + '</span></div>';
    if (focused) { var i = doc.getElementById('drSearch'); i.focus(); i.setSelectionRange(caret, caret); }
  }

  function load() {
    if (state.busy) return Promise.resolve();
    state.busy = true;
    return rpc('director_relationships', state.token ? { p_session: state.token } : {}).then(function (d) {
      if (!d || !Array.isArray(d.tasks)) throw new Error('Relationships could not load');
      if (state.token && !d.signedIn) state.token = null;
      state.data = d; state.error = '';
    }).catch(function (e) { state.error = e.message || 'Relationships could not load'; }).then(function () { state.busy = false; render(); if (state.data && typeof renderAccountDirectory === 'function') renderAccountDirectory(); });
  }
  function signIn() {
    if (!global.RM27DirectorSession) return;
    global.RM27DirectorSession.get().then(function (t) { state.token = t; return load(); }).catch(function (e) { if (!/cancel/i.test(e.message) && typeof toastMsg === 'function') toastMsg(e.message); });
  }

  // Director meetings and shared notes, under the profile they belong to.
  function sharedNotes(agent) {
    var host = doc.getElementById('drawerResults'); if (!host) return;
    var box = doc.createElement('div'); box.className = 'result'; box.dataset.drNotes = key(agent); box.innerHTML = '<h3>Director meetings and shared notes</h3><div class="meta">Loading…</div>'; host.appendChild(box);
    rpc('relationship_history', { search_name: agent }).then(function (h) {
      if (!box.isConnected) return;
      var rows = (h && h.events || []).filter(function (e) { return !/^(rm|lp|lp-current|buyer):/.test(e.id); });
      box.innerHTML = '<h3>Director meetings and shared notes</h3>' + (rows.length ? rows.slice(0, 12).map(function (e) {
        return '<div class="minirow" style="display:block"><b>' + esc(e.date) + ' · ' + esc(/relationship check/i.test(e.type || '') ? 'Director note' : noun(e.type)) + '</b><div style="font-size:14px;line-height:1.45">' + esc(e.summary) + '</div>' + (e.action ? '<div class="meta">Next: ' + esc(e.action) + '</div>' : '') + '</div>';
      }).join('') : '<div class="meta">None saved for this relationship.</div>');
    }).catch(function () { if (box.isConnected) box.querySelector('.meta').textContent = 'Notes could not load.'; });
  }

  // The account directory and profile drawer use the same contact dates as the board.
  function apply() {
    var dash = global.__directorDashboard; if (!state.data || !dash || !dash.directory) return;
    var by = {}; state.data.people.forEach(function (p) { by[key(p.agent)] = p; });
    dash.directory.forEach(function (d) { var p = by[key(d.agent)]; if (!p) return; d.lane = p.lane === 'partner' ? 'PARTNER' : 'REALTOR'; d.lastMeaningfulContact = p.lastContact ? p.lastContact.date : ''; d.nextFollowUp = p.nextTouch || ''; d.attention = p.signals.join(' · '); });
  }

  function mount() {
    var home = doc.getElementById('directorFocusHome');
    if (!home) { setTimeout(mount, 150); return; }
    if (doc.getElementById('dirRel')) return;
    var st = doc.createElement('style'); st.textContent = CSS; doc.head.appendChild(st);
    var s = doc.createElement('section'); s.id = 'dirRel'; s.setAttribute('aria-label', 'My relationships');
    home.querySelector('.focusHeading').after(s);
    s.addEventListener('click', function (e) {
      var t = e.target.closest('[data-dr-tab]'), l = e.target.closest('[data-dr-lane]'), a = e.target.closest('[data-dr]');
      if (t) { state.tab = t.dataset.drTab; state.q = ''; render(); }
      else if (l) { state.lane = l.dataset.drLane; state.q = ''; render(); }
      else if (a) { if (a.dataset.dr === 'signin') signIn(); else load(); }
    });
    s.addEventListener('input', function (e) { if (e.target.id === 'drSearch') { state.q = e.target.value; render(); } });
    s.addEventListener('toggle', function (e) { var r = e.target.dataset && e.target.dataset.drRow; if (r) { if (e.target.open) state.open[r] = 1; else delete state.open[r]; } }, true);
    var original = global.openRelationship;
    if (typeof original === 'function') global.openRelationship = function (agent) { apply(); original(agent); sharedNotes(agent); };
    global.RmDirectorBoard = { reload: load, apply: apply, state: state, lists: lists };
    render(); load();
    setInterval(function () { if (doc.visibilityState === 'visible' && !s.contains(doc.activeElement)) load(); }, 60000);
    doc.addEventListener('visibilitychange', function () { if (doc.visibilityState === 'visible') load(); });
    var sync = doc.getElementById('dirSyncNow'); if (sync) sync.addEventListener('click', load);
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', mount); else mount();
})(typeof window !== 'undefined' ? window : globalThis);
