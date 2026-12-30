/*
 * Amanda's day: everything she logged, in time order, for any date. Reads the shared activity records only; imports and LP rows are left out.
 * Times are when the entry was saved, in Eastern Time. amanda_activities.created_at is stored in UTC without a zone.
 */
(function (global) {
  'use strict';
  var TZ = 'America/New_York';
  var IMPORT = /snapshot|classification$|\bsync$|^tier migration$|^lp |ownership confirmation|^portfolio profile$/i;
  function utc(v) { v = String(v || ''); return v ? new Date(/(z|[+-]\d\d(:?\d\d)?)$/i.test(v) ? v : v.replace(' ', 'T') + 'Z') : null; }
  function dayOf(d) { return d && !isNaN(d) ? new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d) : ''; }
  function clock(d) { return d && !isNaN(d) ? d.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }) : ''; }
  function add(day, n) { var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  // UTC instant of midnight Eastern, correct across daylight saving.
  function midnight(day) { for (var h = 4; h <= 5; h++) { var d = new Date(day + 'T0' + h + ':00:00Z'); if (dayOf(d) === day && dayOf(new Date(d - 1)) !== day) return d; } return new Date(day + 'T05:00:00Z'); }
  function kind(a) {
    var o = String(a.outcome || ''), t = String(a.act_type || '');
    if (/override/i.test(t) || /^updated$|non-call|^completed$/i.test(o)) return 'update';
    if (/unable|no answer|voicemail|text sent|follow-up text/i.test(o) && !/talked|spoke/i.test(o)) return 'attempt';
    if (/talked|connected|reached|positive|meaningful|meeting|requires follow-up|answered/i.test(o)) return 'talked';
    return 'update';
  }
  function clean(n) {
    return String(n || '').split('\u2063')[0].replace(/[\u200B-\u200F\u2060-\u206F\uFEFF]/g, '').replace(/⏳ INTAKE PENDING \{[^}]*\}/g, '').replace(/\[[A-Za-z0-9][A-Za-z0-9_ -]*(:[^\]]*)?\]/g, ' ')
      .replace(/\s*\|\s*Assignment reason:[\s\S]*$/, '').replace(/^\s*RM assignment: [^.]*\.\s*/, '').replace(/\s+/g, ' ').trim();
  }
  // Which file it was about, and her shorthand written out.
  function fileLine(n) { return ['TXN_CLIENT', 'TXN_PROPERTY', 'UPDATE_KIND'].map(function (k) { return ((new RegExp('\\[' + k + ':([^\\]]*)\\]').exec(String(n || '')) || [])[1] || '').trim(); }).filter(Boolean).join(' · '); }
  function plain(s) { return String(s || '').replace(/(^|[\s.;,(])TT\b\s*[-–:]?\s*(\S+)?/g, function (m, a, w) { return a + (!w ? 'Talked to them' : /^(with|about|to|and)$/i.test(w) ? 'Talked ' + w : 'Talked to them: ' + w); }).replace(/(^|[\s.;,(])(?:LM|Lm)\b\s*[-–:]?\s*/g, '$1Left a message ').replace(/\s{2,}/g, ' ').replace(/ ([.,;])/g, '$1').trim(); }
  function hers(a) { return a && !IMPORT.test(String(a.act_type || '').trim()) && !/\[TXN_TRIGGER\]/i.test(a.notes || '') && !/^__|^rm tracker$/i.test(a.agent_name || '') && (typeof dRmMeta !== 'function' || dRmMeta(a.notes).rmAttendees.indexOf('Amanda') >= 0); }
  // What she wrote about the conversation, without the text the form adds.
  function said(a) { var n = clean(a.notes); if (!/^\s*(\[2027 guided outreach\]\s*)?Outcome:/i.test(n)) return n; var m = /What we learned:\s*([\s\S]*?)\s*(?:Reason documented:|Growth opportunity:|Strategy:|Next:|$)/i.exec(n); return m ? m[1] : ''; }
  // A conversation has a real note when it says more than "talked, sent update".
  function noted(a) { return said(a).replace(/\b(tt|lm|vm|sent|update|updates|text|texted|touch(ed)?|base|all set|good)\b/gi, ' ').split(/[^A-Za-z0-9$%'’]+/).filter(Boolean).length >= 6; }
  // Six or more contacts saved within five minutes were typed in afterwards, not one by one as they happened.
  function mark(list) { var L = list.filter(function (x) { return x.time && x.kind !== 'update'; }).sort(function (a, b) { return a.at - b.at; }), spans = []; for (var i = 0; i + 5 < L.length; i++) if (L[i + 5].at - L[i].at <= 3e5) for (var j = i; j <= i + 5; j++) L[j].burst = true;
    L.forEach(function (x, i) { if (!x.burst) return; var s = spans[spans.length - 1]; if (s && L[i - 1] && L[i - 1].burst && x.at - L[i - 1].at <= 3e5) { s.to = x.time; s.n++; } else spans.push({ from: x.time, to: x.time, n: 1 }); }); return spans; }
  function build(rows, day) {
    var list = (rows || []).filter(hers).map(function (a) {
      var at = utc(a.created_at), ed = utc(a.edited_at), saved = dayOf(at), actual = String(a.act_date || '').slice(0, 10);
      return { id: a.id, agent: a.agent_name, type: /override/i.test(a.act_type) ? 'Contact info updated' : a.act_type || 'Activity', outcome: a.outcome || '', kind: kind(a), note: plain(clean(a.notes)), file: fileLine(a.notes), newBuild: /\[NEW_BUILD:YES\]/.test(a.notes || ''), noted: noted(a), follow: a.follow_up_date || '', at: at, time: saved === day ? clock(at) : '',
        // Entries saved on another day, or saved this day for an earlier one, say so instead of borrowing a time.
        flag: actual && actual !== day ? 'for ' + actual : saved && saved !== day ? 'logged ' + saved : '', edited: ed && at && ed - at > 3e5 ? ed : null };
    }).sort(function (x, y) { return (y.at || 0) - (x.at || 0) || y.id - x.id; });
    var spans = mark(list), conv = list.filter(function (x) { return x.kind === 'talked' && !/^(Listing Agent|Buyer Agent|Transaction) Update$/i.test(x.type); });
    var n = function (k) { return list.filter(function (x) { return x.kind === k; }).length; }, timed = list.filter(function (x) { return x.time; });
    return { list: list, bursts: spans, burst: list.filter(function (x) { return x.burst; }).length, conv: conv.length, noted: conv.filter(function (x) { return x.noted; }).length, talked: n('talked'), attempt: n('attempt'), update: n('update'), first: timed.length ? timed[timed.length - 1].time : '', last: timed.length ? timed[0].time : '' };
  }
  function query(day) {
    var f = function (d) { return d.toISOString().slice(0, 19); };
    return 'amanda_activities?select=id,agent_name,act_type,act_date,outcome,notes,follow_up_date,created_at,edited_at&or=(act_date.eq.' + day + ',and(created_at.gte.' + f(midnight(day)) + ',created_at.lt.' + f(midnight(add(day, 1))) + '))&order=created_at.desc&limit=1000';
  }
  // Recaps are required every workday from Jan 4, 2027; the past seven days can still be filled in. today is excluded until it is over.
  function missing(rows, day, off) { var out = []; for (var i = 7; i > 0; i--) { var d = add(day, -i); if (d >= '2027-01-04' && !off(d) && !(rows || []).some(function (r) { return r.work_date === d; })) out.push(d); } return out; }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { missing: missing, build: build, query: query, midnight: midnight, clean: clean, add: add }; return; }

  global.AmandaDay = { build: build };
  var doc = global.document, S = { day: '', filter: 'all', all: false, data: null, prior: null, recap: null, recapErr: false, late: [], error: '', at: null, seq: 0 };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function today() { return dayOf(new Date()); }
  function nice(d, o) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }, o)); }
  function flagText(f) { return f.replace(/\d{4}-\d\d-\d\d/, function (d) { return nice(d, { weekday: undefined }); }); }
  function nm(n) { return typeof directorDisplayName === 'function' ? directorDisplayName(n) : n; }
  var LABEL = { talked: 'Talked', attempt: 'Voicemail or text', update: 'Updates' };
  var CSS = '#amandaDay{margin-top:14px;border:1px solid var(--line);border-radius:14px;background:#fff;padding:14px}#amandaDay .adHead{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between}#amandaDay h3{margin:0;font-size:17px}#amandaDay .adNav{display:flex;gap:6px;align-items:center}' +
    '#amandaDay button.adB,#amandaDay input{min-height:40px;border:1px solid var(--line);border-radius:10px;background:#fff;color:var(--ink);padding:6px 11px;font-size:14px;cursor:pointer}#amandaDay input{font-size:16px}#amandaDay .adB[aria-pressed=true]{background:var(--navy);color:#fff}#amandaDay .adB:disabled{opacity:.4}#amandaDay .adSum{margin:10px 0;font-size:14px;line-height:1.45}' +
    '#amandaDay .adChips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}#amandaDay ol{list-style:none;margin:0;padding:0}#amandaDay li{display:grid;grid-template-columns:74px minmax(0,1fr);gap:2px 10px;padding:11px 0;border-top:1px solid var(--line)}#amandaDay time{font-size:13px;color:var(--muted);font-variant-numeric:tabular-nums;padding-top:2px}' +
    '#amandaDay .adWho{border:0;background:none;padding:0;font:inherit;font-weight:650;font-size:15px;color:var(--ink);text-align:left;cursor:pointer;overflow-wrap:anywhere}#amandaDay .adMeta{font-size:13px;color:var(--muted);line-height:1.45}#amandaDay .adMeta b.talked{color:#25664f}#amandaDay .adMeta b.attempt{color:#8f5b0c}#amandaDay .adNote{font-size:14px;line-height:1.45;overflow-wrap:anywhere;margin-top:3px}#amandaDay .adRecap{margin:10px 0;padding:11px 13px;border-radius:10px;background:var(--soft);font-size:14px;line-height:1.5}#amandaDay .adRecap p{margin:3px 0 9px;white-space:pre-wrap;overflow-wrap:anywhere}#amandaDay .adQual{display:grid;gap:6px;margin:0 0 12px}#amandaDay .adQual span{padding:9px 12px;border-radius:10px;font-size:14px;line-height:1.45}#amandaDay .adQual .bad{background:#fff3dc;color:#6b4300}#amandaDay .adQual .good{background:#e8f4ee;color:#25664f}#amandaDay .adLate{background:#fff3dc;color:#6b4300}#amandaDay .adLate .adChips{margin:7px 0 0}#amandaDay .adEmpty{padding:14px 0;font-size:15px;line-height:1.5}';

  function render() {
    var host = doc.getElementById('amandaDay'); if (!host) return;
    var t = today(), isToday = S.day === t, D = S.data, body;
    var forDaniel = S.recap && String(S.recap.did).startsWith('Submitted to Daniel · Outstanding at closeout\n');
    var sentOn = function (v) { var d = new Date(v); return (dayOf(d) === S.day ? '' : esc(nice(dayOf(d))) + ' at ') + clock(d); }; // first submitted; a later edit is shown beside it
    var recap = !D && !S.error ? '' : S.recapErr ? '<div class="adRecap">Her recap could not load. <button type="button" class="adB" data-ad="reload">Try again</button></div>' : S.recap ? '<div class="adRecap"><b>Her recap</b><p>' + esc(S.recap.did) + '</p>' + (S.recap.needs ? '<b>' + (forDaniel ? 'Next steps and timing' : 'Stuck or needs from you') + '</b><p>' + esc(S.recap.needs) + '</p>' : '') + '<div class="adMeta">Sent ' + sentOn(S.recap.created_at || S.recap.updated_at) + (S.recap.created_at && sentOn(S.recap.created_at) !== sentOn(S.recap.updated_at) ? ' · edited ' + sentOn(S.recap.updated_at) : '') + '</div></div>' : '<div class="adRecap adMeta">' + (isToday ? 'No recap yet today.' : S.late.indexOf(S.day) >= 0 ? '<b>Recap missing for this day.</b>' : 'No recap for this day.') + '</div>';
    if (S.late.length) recap += '<div class="adRecap adLate"><b>Recaps missing this past week</b><div class="adChips">' + S.late.map(function (d) { return '<button type="button" class="adB" data-ad="day:' + d + '">' + esc(nice(d)) + '</button>'; }).join('') + '</div></div>';
    if (S.error) body = '<div class="adEmpty">Her log could not load. <button type="button" class="adB" data-ad="reload">Try again</button></div>';
    else if (!D) body = '<div class="adEmpty">Loading…</div>';
    else if (!D.list.length) body = '<div class="adEmpty"><b>Nothing logged ' + (isToday ? 'yet today' : 'this day') + '.</b>' + (S.prior ? '<br>Last entry before this: ' + esc(nice(S.prior.day)) + (S.prior.time ? ' at ' + esc(S.prior.time) : '') + ', ' + esc(nm(S.prior.agent)) + '.<br><button type="button" class="adB" style="margin-top:8px" data-ad="day:' + S.prior.day + '">See ' + esc(nice(S.prior.day)) + '</button>' : '') + '</div>';
    else {
      var rows = S.filter === 'all' ? D.list : D.list.filter(function (x) { return x.kind === S.filter; }), show = S.all ? rows : rows.slice(0, 12);
      body = '<div class="adSum"><b>' + D.list.length + ' logged</b> · ' + D.talked + ' talked · ' + D.attempt + ' voicemail or text · ' + D.update + ' update' + (D.update === 1 ? '' : 's') + (D.first ? '<br>First entry ' + D.first + ', latest ' + D.last : '') + '</div>' +
        '<div class="adQual">' + [D.conv ? ['<b>' + D.noted + ' of ' + D.conv + '</b> conversation' + (D.conv === 1 ? '' : 's') + ' ha' + (D.conv === 1 ? 's' : 've') + ' a real note', D.noted < D.conv] : 0, D.list.length ? [D.burst ? '<b>' + D.burst + ' of ' + D.list.length + '</b> logged in bursts: ' + D.bursts.map(function (b) { return b.n + ' from ' + b.from + ' to ' + b.to; }).join(', ') : 'Logged as she went, no bursts', D.burst > 0] : 0].filter(Boolean).map(function (q) { return '<span class="' + (q[1] ? 'bad' : 'good') + '">' + q[0] + '</span>'; }).join('') + '</div>' +
        '<div class="adChips">' + [['all', 'All']].concat(Object.keys(LABEL).map(function (k) { return [k, LABEL[k]]; })).map(function (c) { return '<button type="button" class="adB" data-ad="filter:' + c[0] + '" aria-pressed="' + (S.filter === c[0]) + '">' + c[1] + '</button>'; }).join('') + '</div>' +
        '<ol>' + show.map(function (x) {
          return '<li><time>' + (x.time || '—') + '</time><div><button type="button" class="adWho" data-view-agent="' + esc(x.agent) + '">' + esc(nm(x.agent)) + '</button><div class="adMeta">' + esc(x.type) + (x.newBuild ? ' · <b>New build</b>' : '') + (x.outcome && x.outcome !== 'Updated' ? ' · <b class="' + x.kind + '">' + esc(x.outcome) + '</b>' : '') + (x.flag ? ' · ' + esc(flagText(x.flag)) : '') + (x.edited ? ' · edited ' + clock(x.edited) : '') + (x.follow ? ' · follow up ' + esc(nice(String(x.follow).slice(0, 10), { weekday: undefined })) : '') + '</div>' +
            (x.file ? '<div class="adMeta">' + esc(x.file) + '</div>' : '') +
            (x.note ? '<div class="adNote">' + esc(x.note.length > 600 ? x.note.slice(0, 597) + '…' : x.note) + '</div>' : '') + '</div></li>';
        }).join('') + '</ol>' + (rows.length ? '' : '<div class="adEmpty">None of these on this day.</div>') + (rows.length > show.length ? '<button type="button" class="adB" data-ad="all">Show all ' + rows.length + '</button>' : '');
    }
    host.innerHTML = '<div class="adHead"><h3>Amanda’s log · ' + (isToday ? 'Today' : esc(nice(S.day))) + '</h3><div class="adNav"><button type="button" class="adB" data-ad="day:' + add(S.day, -1) + '" aria-label="Previous day">‹</button><input type="date" aria-label="Choose a day" max="' + t + '" value="' + S.day + '"><button type="button" class="adB" data-ad="day:' + add(S.day, 1) + '" aria-label="Next day"' + (isToday ? ' disabled' : '') + '>›</button>' + (isToday ? '' : '<button type="button" class="adB" data-ad="day:' + t + '">Today</button>') + '</div></div>' + recap + body +
      (S.at && isToday ? '<div class="adMeta" style="margin-top:8px">Checked ' + clock(S.at) + '. Updates every minute. Times are when she saved each entry.</div>' : '');
  }
  function load(quiet) {
    var seq = ++S.seq, day = S.day; if (!quiet) { S.data = null; S.recap = null; S.recapErr = false; S.error = ''; render(); }
    dSb('rm_daily_recaps?owner=eq.Amanda&work_date=eq.' + day + '&select=did,needs,created_at,updated_at&limit=1').then(function (r) { if (seq !== S.seq) return; S.recap = (r || [])[0] || null; S.recapErr = false; render(); }, function () { if (seq !== S.seq) return; S.recapErr = !S.recap; render(); });
    var t = today();
    if (global.RM27Availability) Promise.all([dSb('rm_daily_recaps?owner=eq.Amanda&work_date=gte.' + add(t, -7) + '&select=work_date'), dSb('rm_day_blocks?owner=eq.Amanda&work_date=gte.' + add(t, -7) + '&select=owner,work_date,title,block_type,start_time,end_time,updated_at'), dSb('rm_retention_config?key=in.(holidays,amanda_availability)&select=key,value')])
      .then(function (r) { if (seq !== S.seq) return; var c = {}; (r[2] || []).forEach(function (x) { c[x.key] = x.value; }); var A = global.RM27Availability, dates = A.map(c.amanda_availability || {}, r[1] || []); S.late = missing(r[0], t, function (d) { return A.available(d, dates, c.holidays || []) === 0; }); render(); }, function () {});
    return dSb(query(day)).then(function (rows) {
      var d = build(rows, day); if (d.list.length) return [d, null];
      return dSb('amanda_activities?select=id,agent_name,act_type,act_date,outcome,notes,created_at&act_date=lt.' + day + '&order=act_date.desc,created_at.desc&limit=200').then(function (r) {
        var a = (r || []).filter(hers)[0], at = a && utc(a.created_at); return [d, a ? { day: a.act_date, agent: a.agent_name, time: dayOf(at) === a.act_date ? clock(at) : '' } : null];
      });
    }).then(function (r) { if (seq !== S.seq) return; S.data = r[0]; S.prior = r[1]; S.error = ''; S.at = new Date(); render(); })
      .catch(function () { if (seq !== S.seq) return; if (!quiet || !S.data) { S.error = '1'; render(); } });
  }
  function go(day) { if (!/^\d{4}-\d\d-\d\d$/.test(day) || day > today()) return; S.day = day; S.all = false; S.filter = 'all'; load(); }
  function mount() {
    var at = doc.getElementById('homeAmandaToday'); if (!at || doc.getElementById('amandaDay')) return !!at;
    var st = doc.createElement('style'); st.textContent = CSS; doc.head.appendChild(st);
    at.insertAdjacentHTML('afterend', '<section id="amandaDay" aria-label="Amanda’s activity log"></section>');
    var host = doc.getElementById('amandaDay');
    host.addEventListener('click', function (e) { var b = e.target.closest('[data-ad]'); if (!b) return; var v = b.getAttribute('data-ad').split(':'); if (v[0] === 'day') go(v[1]); else if (v[0] === 'filter') { S.filter = v[1]; S.all = false; render(); } else if (v[0] === 'all') { S.all = true; render(); } else load(); });
    host.addEventListener('change', function (e) { if (e.target.type === 'date') go(e.target.value); });
    host.insertAdjacentHTML('beforebegin','<section id="directorDailyRecaps" style="margin-top:14px;border:1px solid var(--line);border-radius:14px;background:white;padding:14px"><h3>Daily Recaps · Amanda</h3><p>Review submissions for coaching, recurring blockers and follow-through.</p><label>From <input type="date" id="drFrom" value="'+add(today(),-30)+'"></label> <label>To <input type="date" id="drTo" value="'+today()+'"></label> <button type="button" id="drRefresh">Refresh</button><div id="drRows" aria-live="polite"></div></section>');
    var drSeq=0;
    async function refreshRecaps(){
      var seq=++drSeq, box=doc.getElementById('drRows'), from=doc.getElementById('drFrom').value,to=doc.getElementById('drTo').value;
      if(!/^\d{4}-\d\d-\d\d$/.test(from)||!/^\d{4}-\d\d-\d\d$/.test(to)||from>to){box.textContent='Choose a valid date range.';return;}
      box.textContent='Loading submissions…';
      try{
        var rows=await dSb('rm_daily_recaps?owner=eq.Amanda&work_date=gte.'+from+'&work_date=lte.'+to+'&select=work_date,did,needs,created_at,updated_at&order=work_date.desc&limit=1000');
        if(seq!==drSeq)return;
        if(!Array.isArray(rows))throw Error('Invalid response');
        box.innerHTML='<p><b>'+rows.length+' submitted</b></p>'+rows.map(function(r){
          var raw=String(r.did||''),prefix='Submitted to Daniel · Outstanding at closeout\n',divider='\n\nWhy still open\n',i=raw.indexOf(divider),modern=raw.startsWith(prefix)&&i>=0,snap=modern?raw.slice(prefix.length,i):'',reason=modern?raw.slice(i+divider.length):raw,complete=snap==='No outstanding items.';
          return '<details style="border-top:1px solid var(--line);padding:12px 0"><summary style="cursor:pointer;font-weight:600">'+esc(nice(r.work_date))+' · '+(complete?'All work complete':modern?'Review outstanding work':'Recap')+'</summary><div style="white-space:pre-wrap;overflow-wrap:anywhere;padding:10px 0">'+(modern?'<b>Outstanding at closeout</b><p>'+esc(snap)+'</p>':'')+(complete?'':'<b>'+(modern?'Why still open':'Recap')+'</b><p>'+esc(reason)+'</p><b>Next steps / timing</b><p>'+esc(r.needs||'Not provided')+'</p>')+'<small>Sent '+esc(nice(dayOf(utc(r.created_at||r.updated_at))))+' '+esc(clock(utc(r.created_at||r.updated_at)))+' ET'+(r.created_at&&clock(utc(r.created_at))!==clock(utc(r.updated_at))?' · edited '+esc(nice(dayOf(utc(r.updated_at))))+' '+esc(clock(utc(r.updated_at))):'')+'</small></div></details>';
        }).join('')+(rows.length?'':'<p>No submissions in this date range.</p>');
      }catch(e){if(seq===drSeq)box.textContent='Unable to load recaps. Refresh to retry.';}
    }
    doc.getElementById('drRefresh').addEventListener('click',refreshRecaps);
    ['drFrom','drTo'].forEach(function(id){doc.getElementById(id).addEventListener('change',refreshRecaps);});
    refreshRecaps();
    S.day = today(); load(); var shown = S.day;
    setInterval(function () { if (doc.hidden) return; var t = today(); if (S.day === shown && t !== shown) { shown = t; go(t); return; } shown = t; if (S.day === t && !(host.contains(doc.activeElement) && doc.activeElement.type === 'date')) load(true); }, 60000);
    return true;
  }
  function start() { if (mount()) return; var n = 0, i = setInterval(function () { if (mount() || ++n > 60) clearInterval(i); }, 250); }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : globalThis);
