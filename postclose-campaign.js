/*
 * Director Hub · 30/60/90-day call campaigns.
 * Read-only mirror of the LP Tracker: the same shared Supabase records (core_call_blocks, core_tasks)
 * through core_api_postclose_summary, which returns counts only (no borrower names or loan numbers).
 * The Production Manager changes the schedule in the LP Tracker → Production → 30/60/90 calls.
 */
(function () {
  'use strict';
  var host = document.getElementById('directorPostcloseCampaign');
  if (!host) return;
  var body = host.querySelector('[data-pc-body]'), status = host.querySelector('[data-pc-status]');
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtDate(iso) { if (!iso) return '—'; var p = String(iso).slice(0, 10).split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); }
  function fmtClock(t) { var p = String(t || '').split(':'), h = +p[0], m = p[1] || '00'; if (!String(t || '') || !isFinite(h)) return ''; return (h % 12 || 12) + (m !== '00' ? ':' + m : '') + (h < 12 ? ' AM' : ' PM'); }
  function block(b) { return b ? fmtDate(b.block_date) + ' · ' + fmtClock(b.starts_at) + '–' + fmtClock(b.ends_at) + ' ET' : 'Not scheduled'; }
  function pct(a, b) { return b ? Math.round(100 * a / b) + '%' : '—'; }
  function render(d) {
    var rows = d.by_lp || [], team = rows.reduce(function (t, r) { t.a += +r.assigned; t.c += +r.completed; t.r += +r.remaining; t.k += +r.carried; return t; }, { a: 0, c: 0, r: 0, k: 0 });
    body.innerHTML =
      '<div class="grid two"><div><p class="meta">Next call block</p><p><strong>' + esc(block(d.next_block)) + '</strong></p></div>' +
      '<div><p class="meta">Current campaign</p><p><strong>' + (d.current_block ? esc(fmtDate(d.current_block)) : 'No report imported') + '</strong> · team completion <strong>' + pct(team.c, team.a) + '</strong> (' + team.c + ' of ' + team.a + ', ' + team.r + ' outstanding, ' + team.k + ' carried forward)</p></div></div>' +
      (rows.length ? '<table><thead><tr><th>LP</th><th>Assigned</th><th>30</th><th>60</th><th>90</th><th>Completed</th><th>Outstanding</th><th>Carried</th><th>Completion</th></tr></thead><tbody>' +
        rows.map(function (r) { return '<tr><td>' + esc(r.lp) + '</td><td>' + r.assigned + '</td><td>' + r.pc30 + '</td><td>' + r.pc60 + '</td><td>' + r.pc90 + '</td><td>' + r.completed + '</td><td>' + r.remaining + '</td><td>' + r.carried + '</td><td><strong>' + pct(+r.completed, +r.assigned) + '</strong></td></tr>'; }).join('') + '</tbody></table>' : '') +
      '<details style="margin-top:10px"><summary>Upcoming call blocks</summary><ul>' + (d.upcoming || []).map(function (b) { return '<li>' + esc(block(b)) + (b.status === 'cancelled' ? ' · <em>cancelled</em>' : '') + (b.note ? ' · ' + esc(b.note) : '') + '</li>'; }).join('') + '</ul></details>' +
      '<details><summary>Campaign history</summary><ul>' + ((d.history || []).map(function (h) { return '<li>' + esc(fmtDate(h.block_date)) + ': ' + h.completed + ' of ' + h.assigned + ' completed (' + pct(+h.completed, +h.assigned) + ')</li>'; }).join('') || '<li>No completed campaigns yet.</li>') + '</ul></details>' +
      (d.last_import ? '<p class="meta">Last report: ' + esc(d.last_import.file_name) + ' · ' + esc(new Date(d.last_import.imported_at).toLocaleString('en-US', { timeZone: 'America/New_York' })) + ' · ' + d.last_import.accepted_rows + ' calls · ' + d.last_import.exceptions + ' exception(s). Schedule changes and exceptions: LP Tracker → Production → 30/60/90 calls.</p>' : '');
  }
  function load() {
    if (typeof DIRECTOR_RM_URL === 'undefined' || typeof DIRECTOR_RM_KEY === 'undefined') { status.textContent = 'Shared database settings unavailable.'; return; }
    status.textContent = 'Loading shared call campaign…';
    fetch(DIRECTOR_RM_URL + '/rest/v1/rpc/core_api_postclose_summary', { method: 'POST', cache: 'no-store', headers: { apikey: DIRECTOR_RM_KEY, Authorization: 'Bearer ' + DIRECTOR_RM_KEY, 'Content-Type': 'application/json' }, body: '{}' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) { render(d || {}); status.textContent = 'Live from the shared LP Tracker database · ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); })
      .catch(function (e) { status.textContent = 'Could not load the call campaign (' + e.message + '). No numbers are shown rather than stale ones.'; body.innerHTML = ''; });
  }
  host.addEventListener('toggle', function () { if (host.open) load(); });
  if (host.open) load();
  window.directorPostcloseRefresh = load;
})();
