const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('http'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const server=http.createServer((q,r)=>{const u=new URL(q.url,'http://x').pathname,f=path.join(root,u==='/'?'index.html':u);if(!fs.existsSync(f)||!fs.statSync(f).isFile()){r.writeHead(404);return r.end()}r.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':'text/html');r.end(fs.readFileSync(f))});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const o='http://127.0.0.1:'+server.address().port,stamp='2027-01-15T14:00:00Z';
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
 try{for(const width of [1280,390]){
  const p=await browser.newPage({viewport:{width,height:850},timezoneId:'America/New_York'}),errors=[],calls=[];let failNext=true;p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date(stamp));
  const agent={agent_name:'PAT FIXTURE',display_name:'Pat Fixture',powerbi_level:'A',tier:'A',powerbi_last_seen_at:stamp,closes_past_year:10,latest_lead_date:'2027-01-15',relationship_type:'realtor',relationship_status:'active',updated_at:stamp};
  await p.route('**/*',async rt=>{const u=new URL(rt.request().url());if(u.origin===o)return rt.continue();const h={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'};if(rt.request().method()==='OPTIONS')return rt.fulfill({status:200,headers:h});
   const json=b=>rt.fulfill({status:200,headers:h,contentType:'application/json',body:JSON.stringify(b)});
   if(u.pathname.endsWith('director-device-access')){const b=JSON.parse(rt.request().postData());calls.push(b);if(b.op==='unlock')return json({ok:true,session:'a'.repeat(64)});if(b.op==='list')return json({ok:true,items:[{id:'saved-1',details:{clientId:calls.find(c=>c.op==='save').values.details.clientId}}]});if(failNext){failNext=false;return rt.fulfill({status:500,headers:h,contentType:'application/json',body:'{}'})}return json({ok:true,id:'new-'+calls.length})}
   if(u.pathname.includes('/rest/v1/')){const t=u.pathname.split('/').pop();return json(t==='agent_profiles'?[agent]:t==='agent_assignments'?[{agent_name:'PAT FIXTURE',rm:'Nyny',lp:'Said',level:'A'}]:t==='powerbi_import_log'?[{imported_at:stamp,source_app:'core-team-tracker;raw=1;Channel=0;A=1;B=0;C=0',rows_processed:1,errors:0}]:[])}
   return rt.fulfill({status:200,body:'',contentType:'text/javascript'})});
  const log=async who=>{await p.evaluate(()=>openModal('workModal'));await p.fill('#workForm [name=agent]',who);await p.selectOption('#workForm [name=type]','Strategic Meeting');await p.selectOption('#workForm [name=contact]','spoke');await p.fill('#workForm [name=notes]','Spring plans with '+who);await p.click('#workForm button[type=submit]')};
  const items=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('director_work_v2')||'[]'));
  await p.goto(o);await p.waitForFunction(()=>window.__directorDashboard&&window.DirectorWorkShare&&document.querySelector('#workForm [name=contact]'));
  await log('Pat Fixture');assert.equal((await items()).length,1);assert.equal(calls.length,0,'no sign-in prompt on a device that is not set up');assert.match((await items())[0].shareError,/not set up/);
  await p.evaluate(()=>localStorage.setItem('rm-director-authorized-device-v1','b'.repeat(64)));
  await p.evaluate(()=>openMyActivity());assert.match(await p.innerText('#drawerResults'),/This device only/);
  await p.click('[data-share-work]');await p.fill('[aria-label="Director PIN"]','0000');await p.click('[aria-label="Director sign-in"] button[type=submit]');
  await p.waitForFunction(()=>/not confirmed/.test(document.getElementById('drawerResults').innerText));assert.ok(!(await items())[0].sharedId,'a failed save is never shown as shared');
  await p.click('[data-share-work]');await p.waitForFunction(()=>/In shared records/.test(document.getElementById('drawerResults').innerText));
  assert.equal(calls.filter(c=>c.op==='save').length,1,'retry finds the first copy instead of making a second');assert.equal((await items())[0].sharedId,'saved-1');
  await log('Nobody Known');await p.waitForFunction(()=>JSON.parse(localStorage.getItem('director_work_v2'))[1].shareError);assert.match((await items())[1].shareError,/does not match/);
  await log('Pat Fixture');await p.waitForFunction(()=>JSON.parse(localStorage.getItem('director_work_v2'))[2].sharedId);
  const v=calls.filter(c=>c.op==='save').at(-1).values;assert.equal(v.agent_name,'PAT FIXTURE');assert.equal(v.details.meetingType,'Relationship conversation');
  await p.evaluate(()=>openModal('workModal'));assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'no sideways scroll '+width);if(process.env.SHOT)await p.screenshot({path:process.env.SHOT+width+'.png'});
  assert.deepEqual(errors,[]);await p.close();console.log('Log my work browser passed:',width);
 }}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
