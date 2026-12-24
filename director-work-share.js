/*
 * "Log my work" to the shared records. Every entry is kept on this device first, then saved through the existing Director Hub
 * service (director-device-access, op "save"), which checks the authorized device and Director sign-in on the server.
 * If that cannot happen, the entry stays marked "This device only" with a Share button. Nothing is lost and nothing is claimed as shared
 * until the server returns its id.
 */
(function (global) {
  'use strict';
  var CONTACT = { spoke: 'Relationship conversation', attempt: 'Voicemail, text or email', none: 'Internal work (no new contact)' };
  function norm(v) { v = String(v || '').trim(); var c = v.indexOf(','); if (c > 0) v = v.slice(c + 1) + ' ' + v.slice(0, c); return v.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }

  // The exact saved name, or '' when there is no single active match.
  function resolveAgent(name, profiles) {
    var k = norm(name), hits = []; if (!k) return '';
    (profiles || []).forEach(function (p) {
      if (!p || /^__/.test(p.display_name || '') || p.relationship_status === 'inactive' || p.do_not_contact === true) return;
      if (norm(p.agent_name) === k || norm(p.display_name) === k) hits.push(p.agent_name);
    });
    hits = hits.filter(function (v, i) { return hits.indexOf(v) === i; });
    return hits.length === 1 ? hits[0] : '';
  }
  function localDay(iso) { var d = iso ? new Date(iso) : new Date(); return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d); }

  // Turns a device entry into the Director Hub's own record shape. Older entries did not ask about contact, so they never count as a conversation date.
  function toRecord(x, agent) {
    var known = CONTACT.hasOwnProperty(x.contact), day = x.when || localDay(x.createdAt), notes = String(x.notes || '').trim(), who = String(x.agent || '').trim();
    var team = x.visibility !== 'private', due = x.followup || null, label = x.type || 'Director activity';
    var action = due ? 'Follow up on: ' + label + (x.outcome ? ' (' + x.outcome + ')' : '') : '';
    var base = { clientId: x.id, source: 'Log my work', workType: label, outcome: x.outcome || '', originalNotes: notes };
    if (!agent) return { kind: 'team', title: (label + ' · ' + who).slice(0, 240), agent_name: null, lp_name: due ? 'Nyny' : null, status: due ? 'Action Required' : 'Complete', due_date: due, notes: notes, details: Object.assign(base, { relatedTo: who, interactionDate: day }) };
    var d = Object.assign(base, { recordType: 'interaction', interactionDate: day, meetingType: known ? CONTACT[x.contact] : label, sentiment: 'Not assessed', category: 'Relationship', feedback: notes, action: action, urgency: 'Routine', resolution: '',
      nextReviewDate: due, visibility: team ? 'team' : 'private', teamSummary: team ? notes : '', teamAction: '', interactionKey: norm(agent) + '|' + day + '|' + norm(notes).slice(0, 200) });
    if (!known) d.contactDateBasis = 'Note recorded ' + day + '; type of contact not given';
    return { kind: 'account', title: (label + ' · ' + who).slice(0, 240), agent_name: agent, lp_name: due ? 'Nyny' : null, status: due ? 'Action Required' : 'Complete', due_date: due, notes: notes, details: d };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { resolveAgent: resolveAgent, toRecord: toRecord, localDay: localDay }; return; }

  var doc = global.document, KEY = 'director_work_v2', DEVICE = 'rm-director-authorized-device-v1', busy = false;
  function read() { try { return JSON.parse(global.localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function mark(id, patch) { var a = read(); a.forEach(function (x) { if (x.id === id) Object.assign(x, patch); }); global.localStorage.setItem(KEY, JSON.stringify(a)); }
  function paired() { try { return !!global.localStorage.getItem(DEVICE); } catch (e) { return false; } }
  function profiles() { var d = global.__directorDashboard; return d && d.shared && d.shared.profiles || []; }
  function say(m) { if (typeof toastMsg === 'function') toastMsg(m); }
  function call(op, body) {
    return fetch(DIRECTOR_RM_URL + '/functions/v1/director-device-access', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', apikey: DIRECTOR_RM_KEY }, body: JSON.stringify(Object.assign({ op: op }, body)) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.locked ? 'Director sign-in required' : j.error || 'The shared save was not confirmed.'); return j; }); });
  }
  function shareOne(x, token) {
    var agent = resolveAgent(x.agent, profiles()), internal = /leadership|other director/i.test(x.type || '');
    if (!agent && !internal) return Promise.reject(new Error('“' + x.agent + '” does not match one active relationship. Pick the name from the list.'));
    // After an unconfirmed attempt, look for the record first so a retry never makes a second copy.
    var look = x.shareTried ? call('list', { session: token }).then(function (j) { var hit = (j.items || []).filter(function (i) { return i.details && i.details.clientId === x.id; })[0]; return hit && hit.id; }) : Promise.resolve(null);
    return look.then(function (id) { if (id) return id; mark(x.id, { shareTried: true }); return call('save', { session: token, values: toRecord(x, agent) }).then(function (j) { return j.id; }); })
      .then(function (id) { mark(x.id, { sharedId: id, shareError: '' }); });
  }
  function share(ids) {
    if (busy) return Promise.resolve();
    var list = read().filter(function (x) { return !x.sharedId && (!ids || ids.indexOf(x.id) >= 0); });
    if (!list.length) return Promise.resolve();
    if (!paired() || !global.RM27DirectorSession) { list.forEach(function (x) { mark(x.id, { shareError: 'This device is not set up for Director sign-in yet.' }); }); say('Saved on this device only. Set this device up in the Director Hub to share it.'); refresh(); return Promise.resolve(); }
    busy = true; var ok = 0, err = '';
    return global.RM27DirectorSession.withSession(function (token) {
      return list.reduce(function (p, x) {
        return p.then(function () { return shareOne(x, token).then(function () { ok++; }, function (e) { if (/sign-in required/i.test(e.message)) throw e; err = e.message; mark(x.id, { shareError: e.message }); }); });
      }, Promise.resolve());
    }).catch(function (e) { err = /cancel/i.test(e.message) ? 'Not signed in' : e.message; }).then(function () {
      busy = false; say(ok && !err ? (ok === 1 ? 'Saved to shared records' : ok + ' saved to shared records') : (ok ? ok + ' shared. ' : 'Saved on this device only. ') + err);
      refresh(); if (ok && global.RmDirectorBoard) global.RmDirectorBoard.reload();
    });
  }
  function refresh() { var t = doc.getElementById('drawerTitle'), back = doc.getElementById('drawerBack'); if (t && t.textContent === 'My Activity' && back && back.classList.contains('open') && typeof openMyActivity === 'function') openMyActivity(); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function badge(x) {
    return x.sharedId ? '<div class="meta"><b>In shared records.</b> Edit it in the Director Hub.</div>' :
      '<div class="meta" style="color:#8f5b0c"><b>This device only.</b> ' + esc(x.shareError || '') + ' <button type="button" class="btn" data-share-work="' + esc(x.id) + '">Share</button></div>';
  }
  function bar(work) { var n = work.filter(function (x) { return !x.sharedId; }).length; return n > 1 ? '<div class="result"><button type="button" class="btn primary" data-share-work="*">Share all ' + n + '</button></div>' : ''; }

  function setup() {
    var form = doc.getElementById('workForm'); if (!form || form.elements.contact) return;
    var type = form.elements.type.closest('.field'), follow = form.elements.followup.closest('.field');
    type.insertAdjacentHTML('afterend', '<div class="field"><label>How did you connect?</label><select name="contact" required><option value="">Choose…</option><option value="spoke">Talked or met</option><option value="attempt">Voicemail, text or email</option><option value="none">No contact, internal work</option></select></div><div class="field"><label>When</label><input name="when" type="date" required></div>');
    follow.insertAdjacentHTML('afterend', '<div class="field"><label>Who can see the notes</label><select name="visibility"><option value="team">Team</option><option value="private">Only me</option></select></div>');
    form.elements.agent.setAttribute('list', 'workAgentNames'); form.insertAdjacentHTML('beforeend', '<datalist id="workAgentNames"></datalist>');
    function fill() {
      var w = form.elements.when, today = localDay(); w.max = today; if (!w.value) w.value = today;
      var dl = doc.getElementById('workAgentNames'); if (dl.childElementCount) return;
      dl.innerHTML = profiles().filter(function (p) { return resolveAgent(p.agent_name, [p]); }).map(function (p) { return '<option value="' + esc(typeof directorDisplayName === 'function' ? directorDisplayName(p.display_name || p.agent_name) : p.agent_name) + '"></option>'; }).join('');
    }
    form.addEventListener('focusin', fill); form.addEventListener('reset', function () { setTimeout(fill, 0); }); fill();
  }
  doc.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-share-work]'); if (!b) return; e.preventDefault(); var id = b.getAttribute('data-share-work'); share(id === '*' ? null : [id]); });
  global.DirectorWorkShare = { share: share, badge: badge, bar: bar };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', setup); else setup();
})(typeof window !== 'undefined' ? window : globalThis);
