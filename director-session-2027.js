/*
 * Director sign-in for Director-only actions (strategy approvals, closing Director requests, weekly 1:1 notes).
 * Uses the existing Director Hub device authorization: this browser must already be paired in the RM Tracker's
 * 🔒 Director Hub (same site, so the pairing is shared). The PIN is sent only to the Director access service,
 * never stored. The session token lives in memory and expires with the server session.
 */
(function (global) {
  'use strict';
  var doc = global.document; if (!doc) return;
  var DEVICE_KEY = 'rm-director-authorized-device-v1';
  var cached = null, cachedAt = 0, pending = null;
  function cfg() {
    var url = typeof DIRECTOR_RM_URL !== 'undefined' ? DIRECTOR_RM_URL : (typeof SB_URL !== 'undefined' ? SB_URL : global.SB_URL);
    var keyv = typeof DIRECTOR_RM_KEY !== 'undefined' ? DIRECTOR_RM_KEY : (typeof SB_KEY !== 'undefined' ? SB_KEY : global.SB_KEY);
    return { url: url, key: keyv };
  }
  function device() { try { return global.localStorage.getItem(DEVICE_KEY); } catch (e) { return null; } }
  function fromHub() { try { return typeof global.rmDirectorSession === 'function' ? global.rmDirectorSession() : null; } catch (e) { return null; } }
  function askPin() {
    return new Promise(function (resolve) {
      var o = doc.createElement('div');
      o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Director sign-in');
      o.style.cssText = 'position:fixed;inset:0;z-index:20000;background:rgba(25,18,40,.45);display:flex;align-items:center;justify-content:center;font:14px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
      o.innerHTML = '<form style="background:#fff;border-radius:14px;padding:20px;width:min(340px,92vw);box-shadow:0 20px 50px rgba(0,0,0,.25)"><h3 style="margin:0 0 6px;color:#2f2150">Director sign-in</h3><p style="margin:0 0 12px;color:#6b6280;font-size:13px">Enter your four-digit Director PIN to continue.</p><input type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required autocomplete="off" aria-label="Director PIN" style="width:100%;font-size:20px;letter-spacing:6px;padding:8px 10px;border:1px solid #d8d0e6;border-radius:10px;box-sizing:border-box"><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button type="button" data-x style="border:1px solid #d8d0e6;background:#fff;border-radius:9px;padding:8px 12px;cursor:pointer">Cancel</button><button type="submit" style="border:0;background:#5b3f9e;color:#fff;border-radius:9px;padding:8px 14px;font-weight:600;cursor:pointer">Unlock</button></div></form>';
      doc.body.appendChild(o);
      var inp = o.querySelector('input'); setTimeout(function () { inp.focus(); }, 0);
      function done(v) { o.remove(); resolve(v); }
      o.querySelector('[data-x]').onclick = function () { done(null); };
      o.querySelector('form').onsubmit = function (e) { e.preventDefault(); var v = inp.value; inp.value = ''; done(v); };
      o.addEventListener('keydown', function (e) { if (e.key === 'Escape') done(null); });
    });
  }
  function unlock(pin) {
    var c = cfg(), dev = device();
    if (!dev) return Promise.reject(new Error('This device is not authorized yet. Pair it once in the RM Tracker’s 🔒 Director Hub, then try again.'));
    return fetch(c.url + '/functions/v1/director-device-access', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', apikey: c.key }, body: JSON.stringify({ op: 'unlock', device: dev, pin: pin }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok || !j.session) throw new Error(j.error || 'Director sign-in failed.'); return j.session; }); });
  }
  function get(opts) {
    opts = opts || {};
    var hub = fromHub(); if (hub) return Promise.resolve(hub);
    if (cached && !opts.force && Date.now() - cachedAt < 25 * 60 * 1000) return Promise.resolve(cached);
    if (pending) return pending;
    pending = askPin().then(function (pin) { if (!pin) throw new Error('Director sign-in cancelled.'); return unlock(pin); })
      .then(function (tok) { cached = tok; cachedAt = Date.now(); pending = null; return tok; }, function (e) { pending = null; throw e; });
    return pending;
  }
  function forget() { cached = null; cachedAt = 0; }
  // Runs fn(token); if the server says the session expired, asks once more.
  function withSession(fn) {
    return get().then(function (tok) { return fn(tok); }).catch(function (e) {
      if (/Director sign-in required/i.test(e && e.message || '')) { forget(); return get({ force: true }).then(fn); }
      throw e;
    });
  }
  global.RM27DirectorSession = { get: get, forget: forget, withSession: withSession };
})(typeof window !== 'undefined' ? window : globalThis);
