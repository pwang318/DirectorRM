/*
 * Monday summary: one look at the week. Leads against normal, who is slower but still active (no alarm), who has gone quiet and why,
 * what Amanda got done, and what is stuck. Numbers come from rm2027_week_summary; "normal" is the average of the same days in the eight weeks before.
 */
(function (global) {
  'use strict';
  var doc = global.document; if (!doc) return;
  var S = { week: '', open: null, d: null, acts: null, err: false, seq: 0 };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nm(n) { return typeof directorDisplayName === 'function' ? directorDisplayName(n) : n; }
  function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()); }
  function add(d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function monday(d) { return add(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7)); }
  function nice(d) { return d ? new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'none'; }
  function one(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  // A busy moment can push one read past the 3-second limit: try once more, a little later, before saying it could not load.
  function rpc(fn, args) { return call(fn, args).catch(function () { return new Promise(function (ok) { setTimeout(ok, 2500); }).then(function () { return call(fn, args); }); }); }
  function call(fn, args) {
    return fetch(DIRECTOR_RM_URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: DIRECTOR_RM_KEY, Authorization: 'Bearer ' + DIRECTOR_RM_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) })
      .then(function (r) { return r.json().catch(function () { return null; }).then(function (j) { if (!r.ok) throw new Error((j && j.message) || 'Request failed (' + r.status + ')'); return j; }); });
  }
  function load() {
    var seq = ++S.seq, w = S.week; S.d = null; S.err = false; render();
    Promise.all([rpc('rm2027_week_summary', { p_from: w }), dSb('amanda_activities?select=id,agent_name,act_type,act_date,outcome,notes,created_at&act_date=gte.' + w + '&act_date=lte.' + add(w, 6) + '&order=id.asc&limit=1000')])
      .then(function (r) { if (seq !== S.seq) return; if (!r[0] || !r[0].leads) throw new Error('empty'); S.d = r[0]; S.acts = global.AmandaDay ? global.AmandaDay.build(r[1], w) : null; render(); })
      .catch(function () { if (seq !== S.seq) return; S.err = true; render(); });
  }
  function who(name, line) { return '<li><button type="button" class="dwWho" data-view-agent="' + esc(name) + '">' + esc(nm(name)) + '</button><span>' + line + '</span></li>'; }
  function list(rows, max, f) { return '<ul>' + rows.slice(0, max).map(f).join('') + '</ul>' + (rows.length > max ? '<details><summary>' + (rows.length - max) + ' more</summary><ul>' + rows.slice(max).map(f).join('') + '</ul></details>' : ''); }
  function word(n, usual) { return n >= usual * 1.2 ? 'above normal' : n <= usual * .8 ? 'below normal' : 'about normal'; }
  function render() {
    var h = doc.getElementById('directorWeek'); if (!h) return; var d = S.d, cur = monday(today()), isCur = S.week === cur, body, head = '';
    if (S.err) body = '<p>The summary could not load. <button type="button" class="btn" data-dw="load">Try again</button></p>';
    else if (!d) body = '<p class="dwMeta">Loading…</p>';
    else {
      var L = d.leads, N = d.normal, label = global.RM27Reasons ? global.RM27Reasons.label : String, A = S.acts, rs = d.quiet.reasons || {}, none = rs.none || 0, W = global.AmandaWorkload && global.AmandaWorkload.now(), late = W ? W.overdue : 0, noData = d.through < d.from, q = d.quiet.nyny + d.quiet.amanda, seen = {};
      var learned = d.learned.slice().reverse().filter(function (x) { return seen[x.agent_name] ? false : (seen[x.agent_name] = 1); }), needs = d.recaps.filter(function (r) { return r.needs; });
      head = noData ? 'leads update monthly' : one(L.total, 'lead') + ', ' + word(L.total, N.total);
      body = '<h4>Leads</h4>' + (noData ? '<p>Leads come from the monthly Velocify upload, now through ' + nice(d.through) + '. This week fills in after the next one.</p>' : '<p><b>' + one(L.total, 'lead') + '</b> through ' + nice(d.through) + '. Normal for these days is ' + N.total + '.<br>Yours ' + L.nyny + ' (normal ' + N.nyny + ') · Amanda’s ' + L.amanda + ' (normal ' + N.amanda + ')</p>') +
        '<h4>Slower than usual, still active · ' + d.slower.length + '</h4>' + (d.slower.length ? list(d.slower, 5, function (x) { return who(x.agent_name, one(x.l30, 'lead') + ' in 30 days, usually ' + x.usual + ' a month' + (x.in_process ? ' · ' + one(x.in_process, 'loan') + ' in process' : '') + (x.owner === 'Amanda' ? ' · Amanda' : '')); }) : '<p>Nobody right now.</p>') +
        '<h4>No lead or closing in 60+ days · ' + q + '</h4><p>Yours ' + d.quiet.nyny + ' · Amanda’s ' + d.quiet.amanda + '. ' + (none ? 'We know why for ' + (q - none) + '.' : 'We know why for all of them.') + '</p>' +
        (Object.keys(rs).filter(function (k) { return k !== 'none'; }).length ? '<p class="dwMeta">' + Object.keys(rs).filter(function (k) { return k !== 'none'; }).sort(function (a, b) { return rs[b] - rs[a]; }).map(function (k) { return esc(label(k)) + ' ' + rs[k]; }).join(' · ') + '</p>' : '') +
        (d.quiet.crossed.length ? '<p><b>Newly quiet this week</b></p>' + list(d.quiet.crossed, 8, function (x) { return who(x.agent_name, 'last business ' + nice(x.last_business) + (x.reason ? ' · ' + esc(label(x.reason)) : '') + (x.owner === 'Amanda' ? ' · Amanda' : '')); }) : '') +
        (learned.length ? '<p><b>What we learned</b></p>' + list(learned, 8, function (x) { return who(x.agent_name, esc(label(x.reason)) + (x.note ? ': ' + esc(x.note) : '')); }) : '') +
        '<h4>Amanda</h4>' + (A ? '<p>' + (A.list.length ? '<b>' + A.talked + ' talked</b> · ' + A.attempt + ' voicemail or text · ' + one(A.update, 'update') : 'Nothing logged.') + '<br>' + (d.recaps.length ? one(d.recaps.length, 'daily recap') + ' sent' : 'No daily recaps sent') + '</p>' : '<p class="dwMeta">Her activity could not load.</p>') +
        '<h4>Stuck</h4>' + (needs.length || d.asks.length || late ? '<ul>' + needs.map(function (r) { return '<li><b>' + nice(r.d) + '</b><span>' + esc(r.needs) + '</span></li>'; }).join('') + d.asks.map(function (a) { return who(a.agent_name, 'waiting on you: ' + esc(a.detail) + ', due ' + nice(a.due)); }).join('') + (late ? '<li><span>Amanda has ' + one(late, 'agent') + ' overdue for contact right now.</span></li>' : '') + '</ul>' : '<p>Nothing right now.</p>');
    }
    h.innerHTML = '<details' + (S.open ? ' open' : '') + '><summary><b>Monday summary</b><span class="dwMeta">' + (S.week ? nice(S.week) + '–' + nice(add(S.week, 6)) : '') + (head ? ' · ' + head : '') + '</span></summary><div class="dwNav"><button type="button" class="btn" data-dw="last" aria-pressed="' + !isCur + '">Last week</button><button type="button" class="btn" data-dw="cur" aria-pressed="' + isCur + '">This week so far</button></div>' + body + '</details>';
  }
  function mount() {
    var at = doc.querySelector('#directorFocusHome .focusColumns'); if (!at || doc.getElementById('directorWeek')) return !!at;
    var st = doc.createElement('style'); st.textContent = '#directorWeek{margin:14px 0}#directorWeek>details>summary{cursor:pointer;display:flex;flex-wrap:wrap;gap:3px 10px;align-items:baseline;min-height:40px;font-size:17px}#directorWeek h4{margin:16px 0 4px;font-size:14px}#directorWeek p{margin:4px 0;font-size:14px;line-height:1.55}#directorWeek .dwMeta{font-size:13px;color:var(--muted);font-weight:400}#directorWeek ul{list-style:none;margin:0;padding:0}#directorWeek li{padding:8px 0;border-top:1px solid var(--line);font-size:14px;line-height:1.45;overflow-wrap:anywhere}#directorWeek li>span{display:block;color:var(--muted);font-size:13px}#directorWeek .dwWho{border:0;background:none;padding:0;font:inherit;font-weight:650;color:var(--ink);cursor:pointer;text-align:left}#directorWeek details details summary{cursor:pointer;padding:9px 0;font-size:14px}#directorWeek .dwNav{display:flex;gap:8px;margin:8px 0}#directorWeek .btn{min-height:40px;font-size:14px}#directorWeek .btn[aria-pressed=true]{background:var(--navy);color:#fff}' +
      '#rm27Reasons{margin:14px 0}#rm27Reasons h3{margin:0;font-size:17px}#rm27Reasons .cardhead{display:flex;justify-content:space-between;gap:10px;align-items:baseline}#rm27Reasons .muted,#rm27Reasons small{color:var(--muted);font-size:13px}#rm27Reasons .rqRow{display:grid;gap:7px;padding:12px 0;border-top:1px solid var(--line)}#rm27Reasons select,#rm27Reasons input{width:100%;font:inherit;font-size:16px;padding:9px 10px;border:1px solid var(--line);border-radius:10px;background:#fff;color:var(--ink)}#rm27Reasons .rqRow .btn{justify-self:start;min-height:40px}';
    doc.head.appendChild(st);
    var before = doc.getElementById('directorLanes') || at;
    before.insertAdjacentHTML('beforebegin', '<section id="directorWeek" class="card" aria-label="Monday summary"></section>' + (global.RM27Reasons ? global.RM27Reasons.html() : ''));
    var dow = new Date(today() + 'T12:00:00Z').getUTCDay(), early = dow === 1 || dow === 2; S.open = early; S.week = early ? add(monday(today()), -7) : monday(today());
    var host = doc.getElementById('directorWeek');
    host.addEventListener('click', function (e) { var b = e.target.closest('[data-dw]'); if (!b) return; var v = b.dataset.dw; if (v !== 'load') S.week = v === 'last' ? add(monday(today()), -7) : monday(today()); load(); });
    host.addEventListener('toggle', function (e) { if (e.target.parentNode === host) S.open = e.target.open; }, true);
    global.addEventListener('amanda-workload', render);
    load(); if (global.RM27Reasons) { global.RM27Reasons.attach({ who: 'Nyny', call: rpc, saved: load }); setInterval(function () { if (!doc.hidden) global.RM27Reasons.attach(); }, 60000); }
    return true;
  }
  function start() { if (mount()) return; var n = 0, i = setInterval(function () { if (mount() || ++n > 60) clearInterval(i); }, 250); }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : globalThis);
