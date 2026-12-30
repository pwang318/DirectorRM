/*
 * Amanda's workload, read from her own tracker so both trackers always show the same numbers.
 * Opens the RM Tracker (same site) in a hidden frame, reads RM2027.workloadToday(), then removes it. Nothing is counted here.
 * One assignment = one agent to contact; objectives are the reasons folded into it. A failed read is shown as a failure, never as zero.
 */
(function (global) {
  'use strict';
  var KEEP = 5 * 60000, held = null, last = null, failed = false;
  // Shape used by the existing Director tiles: one row per agent.
  function rows(w) { return (w && w.list || []).map(function (x) { return { agent_name: x.name, act_type: x.label, follow_up_date: x.due, late: x.late, notes: x.objectives.join('; ') + '. Next: ' + x.next }; }); }
  function campaigns(w) { return (w && w.list || []).filter(function (x) { return x.objectives.some(function (o) { return /^Week \d relationship touch|^4-week campaign/i.test(o); }); }).map(function (x) { var o = x.objectives.filter(function (o) { return /^Week \d|^4-week/i.test(o); })[0]; return [x.name, (/Week \d/.exec(o) || ['Campaign'])[0], 'Due ' + x.due, x.next]; }); }
  function check(w) {
    if (!w || !w.ready || !Array.isArray(w.list)) return false;
    var sum = w.assignments + w.contract + w.ctc + w.tuesday + w.reasons + w.recaps;
    return w.list.length === w.assignments && sum === w.total;
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { rows: rows, campaigns: campaigns, check: check }; return; }
  var doc = global.document;
  function read() {
    return new Promise(function (done, fail) {
      var f = doc.createElement('iframe'), t0 = Date.now(), timer; f.title = 'Amanda’s tracker (background)'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
      f.style.cssText = 'position:fixed;left:-3000px;top:0;width:1280px;height:900px;border:0;visibility:hidden'; f.src = new URL('../amanda-tracker/?background=1#today', location.href).href;
      function end(ok, v) { clearInterval(timer); f.remove(); ok ? done(v) : fail(new Error(v)); }
      timer = setInterval(function () {
        var w = null, asked; try { var g = f.contentWindow; if (g.RM2027 && g.RM2027.workloadToday) { if (g.RM27Reasons && !f.asked && g.RM2027.state.loaded) { f.asked = 1; g.RM27Reasons.load().then(function () { f.answered = 1; }, function () { f.answered = 1; }); } w = f.answered ? g.RM2027.workloadToday() : null; w = w && JSON.parse(JSON.stringify(w)); } } catch (e) {}
        if (check(w)) end(true, w); else if (Date.now() - t0 > 60000) end(false, 'Amanda’s tracker did not finish loading');
      }, 400);
      doc.body.appendChild(f);
    });
  }
  function get(force) {
    if (held && !force && Date.now() - held.at < KEEP) return held.job;
    var mine = held = { at: Date.now() };
    mine.job = read().then(function (w) { last = w; failed = false; w.at = Date.now(); tell(); return w; }, function (e) { if (held === mine) held = null; failed = true; tell(); throw e; });
    mine.job.catch(function () {}); paint(); return mine.job;
  }
  function tell() { paint(); global.dispatchEvent(new CustomEvent('amanda-workload')); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nice(d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); }
  function one(n, w, p) { return n + ' ' + (n === 1 ? w : p || w + 's'); }
  function paint() {
    var h = doc.getElementById('amandaWorkload'); if (!h) return; var w = last, open = {}; h.querySelectorAll('details[open]').forEach(function (d) { open[d.dataset.k] = 1; });
    var head = '<div class="awHead"><h3>What is on Amanda’s list today</h3><button type="button" class="btn" data-aw>' + (held && !w ? 'Checking…' : 'Refresh') + '</button></div>';
    if (!w) { h.innerHTML = head + (failed ? '<p>Her list could not load, so no count is shown. Try Refresh.</p>' : '<p class="awMeta">Reading her tracker…</p>'); return; }
    var lines = [['Tuesday listing-agent updates', w.tuesday], ['New-contract calls', w.contract], ['Clear-to-close calls', w.ctc]].concat(w.groups.map(function (g) { return [g.label, g.n]; }), [['“Why did they go quiet?” answers', w.reasons], ['Daily recaps to send', w.recaps]]).filter(function (x) { return x[1]; });
    h.innerHTML = head + '<p class="awBig"><b>' + w.total + '</b> open · <b>' + one(w.assignments, 'agent') + '</b> to contact, covering ' + one(w.objectives, 'objective') + (w.overdue ? ' · ' + w.overdue + ' overdue' : '') + '</p>' +
      '<ul class="awLines">' + lines.map(function (x) { return '<li><span>' + esc(x[0]) + '</span><b>' + x[1] + '</b></li>'; }).join('') + '</ul>' +
      '<details data-k="who"' + (open.who ? ' open' : '') + '><summary>See the ' + one(w.assignments, 'agent') + '</summary><ul class="awWho">' + w.list.map(function (x) { return '<li><button type="button" data-view-agent="' + esc(x.name) + '">' + esc(x.agent) + '</button><span>' + esc(x.label) + ' · ' + (x.late ? '<b class="late">overdue since ' + nice(x.due) + '</b>' : 'due ' + nice(x.due)) + '</span><span>' + x.objectives.map(esc).join(' · ') + '</span></li>'; }).join('') + '</ul></details>' +
      '<p class="awMeta">' + (failed ? 'The last refresh failed. ' : '') + 'Same count as her tracker, read ' + new Date(w.at).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }) + ' ET. Each agent is listed once.</p>';
  }
  function mount() {
    var at = doc.getElementById('homeAmandaToday'); if (!at || doc.getElementById('amandaWorkload')) return !!at;
    var st = doc.createElement('style'); st.textContent = '#amandaWorkload{margin:0 0 14px;border:1px solid var(--line);border-radius:14px;background:#fff;padding:14px}#amandaWorkload .awHead{display:flex;justify-content:space-between;align-items:center;gap:10px}#amandaWorkload h3{margin:0;font-size:17px}#amandaWorkload .btn{min-height:40px;font-size:14px}#amandaWorkload .awBig{font-size:15px;margin:8px 0;line-height:1.5}#amandaWorkload ul{list-style:none;margin:0;padding:0}#amandaWorkload .awLines li{display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-top:1px solid var(--line);font-size:14px}#amandaWorkload summary{cursor:pointer;padding:11px 0;font-size:14px;font-weight:650;border-top:1px solid var(--line)}#amandaWorkload .awWho li{padding:9px 0;border-top:1px solid var(--line);font-size:13px;line-height:1.45;overflow-wrap:anywhere}#amandaWorkload .awWho span{display:block;color:var(--muted)}#amandaWorkload .awWho button{border:0;background:none;padding:0;font:inherit;font-size:15px;font-weight:650;color:var(--ink);cursor:pointer;text-align:left}#amandaWorkload .late{color:#a1342c;font-weight:650}#amandaWorkload .awMeta{font-size:13px;color:var(--muted);margin:6px 0 0}';
    doc.head.appendChild(st); at.insertAdjacentHTML('beforebegin', '<section id="amandaWorkload" aria-label="Amanda’s workload today"></section>');
    doc.getElementById('amandaWorkload').addEventListener('click', function (e) { if (e.target.closest('[data-aw]')) get(true); });
    paint(); setTimeout(get, 1500); // let the Director's own page load first
    setInterval(function () { if (!doc.hidden && (!last || Date.now() - last.at > KEEP)) get(); }, 60000);
    return true;
  }
  global.AmandaWorkload = { get: get, now: function () { return last; }, failed: function () { return failed; }, rows: rows, campaigns: campaigns };
  function start() { if (mount()) return; var n = 0, i = setInterval(function () { if (mount() || ++n > 60) clearInterval(i); }, 250); }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : globalThis);
