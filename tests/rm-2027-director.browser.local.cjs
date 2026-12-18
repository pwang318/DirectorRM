const {chromium}=require('/opt/npm-tools/node_modules/playwright');const path=require('path'),fs=require('fs');const {handle,pool}=require('../../amanda-tracker/tests/rm-2027-integration/postgrest-emulator');
const ROOT='/home/claude/repos/DirectorRM';const R=[];const check=(n,ok,d)=>{R.push(ok);console.log((ok?'PASS ':'FAIL ')+n+(d?' — '+d:''));};
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const p=await (await b.newContext({viewport:{width:1366,height:900}})).newPage();
const errs=[];p.on('pageerror',e=>errs.push(e.message));let n=0;p.on('dialog',d=>d.accept(++n===1?'Director call plus LP joint meeting in January':'Reviewed; outreach underway'));
await p.route('**/*',async route=>{const req=route.request(),u=req.url();if(u.includes('.supabase.co/rest/v1/')){const r=await handle(req.method(),u,req.postData(),req.headers());return route.fulfill({status:r.status,contentType:'application/json',body:r.body});}
if(u.startsWith('http://dh.test/')){const f=path.join(ROOT,new URL(u).pathname);if(fs.existsSync(f))return route.fulfill({status:200,body:fs.readFileSync(f),contentType:{'.html':'text/html','.js':'application/javascript','.css':'text/css'}[path.extname(f)]||'text/plain'});}
if(u.includes('cdn.jsdelivr'))return route.fulfill({status:200,contentType:'application/javascript',body:'window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:()=>({select:()=>Promise.resolve({data:[],error:null})})})};'});
return route.fulfill({status:200,body:''});});
await p.goto('http://dh.test/index.html#rm-2027');await p.waitForSelector('#view-rm-2027',{state:'attached',timeout:20000});
await p.evaluate(()=>{if(typeof showView==='function')showView('rm-2027');document.querySelector('[data-view="rm-2027"]').click();});
await p.waitForFunction(()=>window.RM2027Director&&window.RM2027Director.state.data,null,{timeout:60000});await p.waitForTimeout(500);
const em=(await pool.query("select count(*) from rm_recovery_cases where severity='emergency' and closed_at is null")).rows[0].count;
const tiles=await p.$$eval('#rm27dBody .r27tile b',x=>x.map(y=>y.textContent));check('Director Hub shows same emergency cases as RM Tracker',tiles[0]===em,tiles[0]+' vs '+em);
const dir=(await pool.query("select count(*) from rm_next_actions where owner='Nyny' and status in ('open','in_progress')")).rows[0].count;check('Director-owned actions appear automatically',tiles[4]===dir,tiles[4]+' vs '+dir);
const btn=await p.$('[data-r27approve]');const id=await btn.getAttribute('data-r27approve');await btn.click();await p.waitForTimeout(2500);
const c=(await pool.query('select director_approved_at,strategy,last_review_note from rm_recovery_cases where id=$1',[id])).rows[0];
check('Director approval persists to the shared case',!!c.director_approved_at&&/LP joint/.test(c.strategy));
const da=(await pool.query("select status from rm_next_actions where idempotency_key=$1",['case:'+id+':director'])).rows[0];check('approval closes the Director request',da.status==='done');
await p.waitForFunction(()=>window.RM2027Director.state.data.cases.some(c=>c.director_approved_at),null,{timeout:30000}).catch(()=>{});const st=await p.evaluate(()=>window.RM2027Director.state.data.cases.filter(c=>c.director_approved_at).length);console.log('DBG',await p.evaluate(()=>[window.RM2027Director.state.err,String(window.RM2027Director.state.loadedAt)]));check('UI reloads approval state',st===1,String(st));await p.click('[data-r27tab="planning"]');check('planning tab renders',await p.$eval('#rm27dBody',e=>/2027 business planning/.test(e.innerText)));
check('no page errors from module',!errs.some(e=>/r27|rm-2027/i.test(e)),errs.join('|').slice(0,300));
await p.screenshot({path:'director.png'});await b.close();await pool.end();console.log(R.filter(Boolean).length+'/'+R.length+' passed');process.exit(R.every(Boolean)?0:1);})().catch(e=>{console.error(e);process.exit(2)});
