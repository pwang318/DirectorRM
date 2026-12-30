/* "Why did they go quiet?" — shared by the RM Tracker and the Director Tracker (keep both copies identical).
 * Lists agents someone talked with who have had no lead or closing in 60+ days and nothing in process, until a reason is picked.
 * The rule lives in the database (rm2027_reasons_needed); saving goes through rm2027_save_reason. */
(function(root){
'use strict';
const doc=root.document,esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// No "don't know" choice: after a conversation she is expected to have the answer (Nyny, Dec 30 2026).
const CHOICES=[['Market slowdown','Fewer buyers right now'],['Working with another lender','Using another lender'],['Service concerns','A problem with us'],['Reduced production or part-time status','Part-time or slowing down'],['Team or ownership transition','Changed teams or brokerages'],['Retirement or career change','Leaving the business'],['Personal circumstances','Personal circumstances'],['Something else','Something else']];
// "Something else" is saved with her own words. full() returns what to save; missing() returns what still has to be fixed.
const OTHER='Something else',DUNNO=/^\W*(i )?(don.?t|do not|dont) know|^\W*(unknown|unsure|not sure|no idea|dunno|idk|n\/?a|none|nothing|other|something else|tbd|\?+)\W*$/i;
const tidy=t=>String(t||'').replace(/\s+/g,' ').trim().slice(0,300);
const full=(r,t)=>r===OTHER?OTHER+': '+tidy(t):r||'';
const missing=(r,t)=>!r?'Pick why they went quiet. If you’re not sure, ask them.':r===OTHER&&(tidy(t).length<3||DUNNO.test(tidy(t)))?'Type the reason they went quiet. If you’re not sure, ask them.':'';
const label=r=>(CHOICES.find(c=>c[0]===r)||[r,r])[1];
const nice=d=>new Date(String(d).slice(0,10)+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const nm=n=>{n=String(n||'');return n===n.toUpperCase()?n.toLowerCase().replace(/(^|[\s'\-])([a-z])/g,(m,a,b)=>a+b.toUpperCase()):n;};
const R={o:null,rows:null,err:false,at:0,draft:{},msg:'',busy:''};
const due=()=>(R.rows||[]).length;
async function load(){try{const ask=()=>R.o.call('rm2027_reasons_needed',{}),r=await ask().catch(()=>new Promise(ok=>setTimeout(ok,2500)).then(ask));R.rows=(r||[]).filter(x=>x.talked_by===R.o.who);R.err=false;}catch(e){R.err=true;}R.at=Date.now();paint();if(R.o.changed)R.o.changed();}
function paint(){
  const h=doc.getElementById('rm27Reasons');if(!h)return;const a=doc.activeElement;if(!R.force&&h.contains(a)&&/SELECT|INPUT/.test(a.tagName))return;R.force=false;
  const rows=R.rows||[];h.hidden=!rows.length&&!R.msg&&!R.err;if(h.hidden){h.innerHTML='';return;}
  h.innerHTML='<div class="cardhead"><h3>Why did they go quiet?</h3>'+(rows.length?'<span class="muted">'+rows.length+' to answer</span>':'')+'</div>'+(R.err?'<p class="warn">This list could not load. <button type="button" class="lnk btn" data-rq="load">Retry</button></p>':'')+
    rows.map((x,i)=>{const d=R.draft[x.agent_name]||{};return '<div class="rqRow"><b>'+esc(nm(x.display_name||x.agent_name))+'</b><small>Talked '+esc(nice(x.talked_on))+' · no lead or closing in '+esc(x.days)+' days</small><select data-rq-r="'+i+'" aria-label="Reason for '+esc(nm(x.display_name||x.agent_name))+'"><option value="">Pick a reason</option>'+CHOICES.map(c=>'<option value="'+esc(c[0])+'"'+(d.reason===c[0]?' selected':'')+'>'+esc(c[1])+'</option>').join('')+'</select><input data-rq-n="'+i+'" maxlength="500" placeholder="'+(d.reason===OTHER?'What is the reason? (required)':'Anything to add? (optional)')+'" aria-label="Note" value="'+esc(d.note||'')+'"><button type="button" class="btn sm" data-rq="'+i+'"'+(R.busy?' disabled':'')+'>Save</button></div>';}).join('')+
    '<p role="status" class="muted">'+esc(R.msg)+'</p>';
}
async function save(i){
  const x=R.rows[i],d=x&&R.draft[x.agent_name]||{};if(!x||R.busy)return;R.force=true;if(!d.reason){R.msg='Pick a reason for '+nm(x.display_name||x.agent_name)+' first.';return paint();}
  if(missing(d.reason,d.note)){R.msg=missing(d.reason,d.note);return paint();}const why=full(d.reason,d.note);
  R.busy=x.agent_name;R.msg='Saving…';paint();
  try{const r=await R.o.call('rm2027_save_reason',{p:{agent_name:x.agent_name,reason:why,note:d.reason===OTHER?'':d.note||'',by:R.o.who}});if(!r||r.reason!==why)throw Error('the save was not confirmed');delete R.draft[x.agent_name];R.msg='Saved for '+nm(x.display_name||x.agent_name)+'.';R.rows=R.rows.filter(y=>y!==x);}
  catch(e){R.msg='Not saved: '+String(e&&e.message||e);}
  R.busy='';R.force=true;paint();if(R.o.changed)R.o.changed();if(R.o.saved)R.o.saved();
}
let wired=false;
function attach(o){
  if(o)R.o=o;if(!R.o||!doc.getElementById('rm27Reasons'))return;
  if(!wired){wired=true;
    const put=e=>{const t=e.target,i=t.dataset&&(t.dataset.rqR??t.dataset.rqN);if(i==null||!R.rows[i])return;const k=R.rows[i].agent_name,d=R.draft[k]||(R.draft[k]={});if(t.dataset.rqR!=null){d.reason=t.value;const n=t.parentNode.querySelector('[data-rq-n]');if(n)n.placeholder=t.value===OTHER?'What is the reason? (required)':'Anything to add? (optional)';}else d.note=t.value;};
    doc.addEventListener('input',put);doc.addEventListener('change',put);
    doc.addEventListener('click',e=>{const b=e.target.closest('#rm27Reasons [data-rq]');if(b)b.dataset.rq==='load'?load():save(+b.dataset.rq);});}
  paint();if(!R.rows||Date.now()-R.at>30000)load();
}
root.RM27Reasons={html:()=>'<div class="card" id="rm27Reasons" hidden></div>',attach,due,load,label,CHOICES,OTHER,full,missing};
})(window);
