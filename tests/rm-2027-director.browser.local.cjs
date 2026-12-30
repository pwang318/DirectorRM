const {chromium}=require('/opt/npm-tools/node_modules/playwright');const path=require('path'),fs=require('fs');const {handle,pool}=require('../../amanda-tracker/tests/rm-2027-integration/postgrest-emulator');
const ROOT='/home/claude/repos/DirectorRM';const R=[];const check=(n,ok,d)=>{R.push(ok);console.log((ok?'PASS ':'FAIL ')+n+(d?' — '+d:''));};
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const p=await (await b.newContext({viewport:{width:1366,height:900}})).newPage();
const errs=[];p.on('pageerror',e=>errs.push(e.message));let n=0;global.DLG=null;p.on('dialog',d=>{if(global.DLG&&global.DLG.length)return d.accept(global.DLG.shift());d.accept(++n===1?'Director call plus LP joint meeting in January':'Reviewed; outreach underway');});
const TOK=require('crypto').randomBytes(32).toString('hex');await pool.query("update director_device_private.access_config set session_hash=encode(digest($1,'sha256'),'hex'),session_expires=now()+interval '30 min',session_max=now()+interval '8 hours'",[TOK]);
await p.addInitScript(()=>{try{localStorage.setItem('rm-director-authorized-device-v1','test-device');}catch(e){}});
await p.route('**/*',async route=>{const req=route.request(),u=req.url();if(u.includes('/functions/v1/director-device-access')){const b=JSON.parse(req.postData()||'{}');return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(b.op==='unlock'&&b.pin==='1234'&&b.device==='test-device'?{ok:true,session:TOK}:{ok:false,error:'PIN is incorrect.'})});}if(u.includes('.supabase.co/rest/v1/')){const r=await handle(req.method(),u,req.postData(),req.headers());return route.fulfill({status:r.status,contentType:'application/json',body:r.body});}
if(u.startsWith('http://dh.test/')){const f=path.join(ROOT,new URL(u).pathname);if(fs.existsSync(f))return route.fulfill({status:200,body:fs.readFileSync(f),contentType:{'.html':'text/html','.js':'application/javascript','.css':'text/css'}[path.extname(f)]||'text/plain'});}
if(u.includes('cdn.jsdelivr'))return route.fulfill({status:200,contentType:'application/javascript',body:'window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:()=>({select:()=>Promise.resolve({data:[],error:null})})})};'});
return route.fulfill({status:200,body:''});});
await p.goto('http://dh.test/index.html#rm-2027');await p.waitForSelector('#view-rm-2027',{state:'attached',timeout:20000});
await p.evaluate(()=>{if(typeof showView==='function')showView('rm-2027');document.querySelector('[data-view="rm-2027"]').click();});
await p.waitForFunction(()=>window.RM2027Director&&window.RM2027Director.state.data,null,{timeout:60000});await p.waitForTimeout(500);
const em=(await pool.query("select count(*) from rm_recovery_cases where severity='emergency' and closed_at is null")).rows[0].count;
const tiles=await p.$$eval('#rm27dBody .r27tile b',x=>x.map(y=>y.textContent));check('Director Hub shows same critical recovery cases as RM Tracker',tiles[1]===em,tiles[1]+' vs '+em);
const dir=(await pool.query("select count(*) from rm_next_actions where owner='Nyny' and status in ('open','in_progress')")).rows[0].count;check('Director-owned actions appear automatically',tiles[5]===dir,tiles[5]+' vs '+dir);
const btn=await p.$('[data-r27approve]');const id=await btn.getAttribute('data-r27approve');await btn.click();await p.waitForSelector('input[aria-label="Director PIN"]',{timeout:10000});check('approval asks for the Director PIN',true);await p.fill('input[aria-label="Director PIN"]','1234');await p.keyboard.press('Enter');await p.waitForTimeout(3000);
const c=(await pool.query('select director_approved_at,strategy,last_review_note from rm_recovery_cases where id=$1',[id])).rows[0];
check('Director approval persists to the shared case',!!c.director_approved_at&&/LP joint/.test(c.strategy));
const da=(await pool.query("select status from rm_next_actions where idempotency_key=$1",['case:'+id+':director'])).rows[0];check('approval closes the Director request',da.status==='done');
await p.waitForFunction(()=>window.RM2027Director.state.data.cases.some(c=>c.director_approved_at),null,{timeout:30000}).catch(()=>{});const st=await p.evaluate(()=>window.RM2027Director.state.data.cases.filter(c=>c.director_approved_at).length);console.log('DBG',await p.evaluate(()=>[window.RM2027Director.state.err,String(window.RM2027Director.state.loadedAt)]));check('UI reloads approval state',st===1,String(st));await p.click('[data-r27tab="planning"]');check('planning tab renders',await p.$eval('#rm27dBody',e=>/2027 business planning/.test(e.innerText)));
await p.evaluate(()=>{window.RM2027Director.state.tab='oneonone';});await p.click('[data-r27tab="oneonone"]');await p.waitForFunction(()=>/Weekly 1:1/.test(document.querySelector('#rm27dBody').innerText)&&document.querySelector('form[data-r27oo]'),null,{timeout:30000});
const ootext=await p.$eval('#rm27dBody',e=>e.innerText);check('1:1 shows measures vs targets, slipped and wins',/Prospecting calls/.test(ootext)&&/Target so far/i.test(ootext)&&/Slipped/.test(ootext)&&/Wins/.test(ootext));
await p.fill('form[data-r27oo] [name="focus"]','Book three planning meetings with B agents');await p.fill('form[data-r27oo] [name="commitments"]','Clear overdue recovery first steps by Wednesday');await p.click('form[data-r27oo] button[type=submit]');await p.waitForTimeout(2500);
const oo=(await pool.query("select focus,commitments,snapshot is not null s from rm_one_on_ones where rm='Amanda' order by updated_at desc limit 1")).rows[0];check('1:1 notes save privately with a snapshot',oo&&/planning meetings/.test(oo.focus)&&oo.s,JSON.stringify(oo));

await p.evaluate(()=>{window.RM2027Director.state.gMonth='2027-03-01';});await p.click('[data-r27tab="goals"]');await p.waitForSelector('[data-r27goals]',{timeout:20000});
const tp=(await pool.query("select count(*) filter (where tier='Channel')::int ch,count(*) filter (where tier='A')::int a,count(*) filter (where tier='B')::int b from rm2027_tier_portfolio")).rows[0];
const gcells=await p.$$eval('[data-r27goals] tbody tr',r=>r.map(x=>[...x.children].slice(1,3).map(c=>c.textContent)));
check('Director goals view shows the same tier counts as the RM Tracker',gcells[0][0]==String(tp.ch)&&gcells[1][0]==String(tp.a)&&gcells[2][0]==String(tp.ch+tp.a)&&gcells[3][0]==String(tp.b),JSON.stringify(gcells));
check('March goals = CORE plan 2 · 19 · 21 · 24',gcells.map(x=>x[1]).join(',')==='2,19,21,24',gcells.map(x=>x[1]).join(','));
global.DLG=['3/18/23','Leadership revision for test'];await p.click('[data-r27gedit="2027-02-01"]');await p.waitForTimeout(2500);
const gr=(await pool.query("select g.channel,g.a_ex_channel,g.b,g.source,(select count(*) from rm_tier_goal_revisions r where r.month='2027-02-01')::int n from rm_tier_goals g where month='2027-02-01'")).rows[0];
check('Director goal change saves with a recorded revision',gr.channel===3&&gr.a_ex_channel===18&&gr.b===23&&gr.n>=1,JSON.stringify(gr));
check('revision shows in the Director view',await p.$eval('#rm27dBody',e=>/Leadership revision for test/.test(e.textContent)));
await pool.query("update rm_tier_goals set channel=2,a_ex_channel=17,b=22,source='Proposed' where month='2027-02-01'");

check('no manual CORE entry form (numbers come from the LP Tracker)',!(await p.$('form[data-r27core]')));
await p.fill('form[data-r27std] [name="reactivations"]','4');await p.click('form[data-r27std] button[type=submit]');await p.waitForTimeout(2500);
const sg=(await pool.query("select value from rm_retention_config where key='standards_goals'")).rows[0].value;
check('Director sets the reactivation goal',sg.reactivations===4,JSON.stringify(sg));
await pool.query("update rm_retention_config set value='{\"reactivations\":null}' where key='standards_goals'");
check('no page errors from module',!errs.some(e=>/r27|rm-2027/i.test(e)),errs.join('|').slice(0,300));
await p.screenshot({path:'director.png'});await b.close();await pool.end();console.log(R.filter(Boolean).length+'/'+R.length+' passed');process.exit(R.every(Boolean)?0:1);})().catch(e=>{console.error(e);process.exit(2)});
