const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('http'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const server=http.createServer((q,r)=>{const u=new URL(q.url,'http://x').pathname,f=path.join(root,u==='/'?'index.html':u);if(!fs.existsSync(f)||!fs.statSync(f).isFile()){r.writeHead(404);return r.end()}r.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':'text/html');r.end(fs.readFileSync(f))});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const o='http://127.0.0.1:'+server.address().port,stamp='2027-01-15T14:00:00Z';
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
 try{for(const width of [1280,390]){
  const p=await browser.newPage({viewport:{width,height:850},timezoneId:'America/New_York'}),errors=[],sent=[];let refuse=true,moved=false,down=true;p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());await p.clock.setFixedTime(new Date(stamp));
  const up={agent_key:'pat fixture',agent_name:'PAT FIXTURE',owner:'Amanda',closes:2,total_leads_past_year:6,latest_close_date:'2027-01-10',lp:'Said',relationship_status:'active',relationship_type:'realtor'};
  const quiet={agent_key:'quinn fixture',agent_name:'QUINN FIXTURE',owner:'Nyny',eligible:true,last_referral:'2026-09-01',latest_close:'2026-08-01',lp:'Gavin'};
  await p.route('**/*',async rt=>{const u=new URL(rt.request().url());if(u.origin===o)return rt.continue();const h={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'};if(rt.request().method()==='OPTIONS')return rt.fulfill({status:200,headers:h});
   const json=(b,s=200)=>rt.fulfill({status:s,headers:h,contentType:'application/json',body:JSON.stringify(b)}),t=u.pathname.split('/').pop();
   if(u.pathname.endsWith('director-device-access'))return json({ok:true,session:'a'.repeat(64)});
   if(t==='rm2027_owner_decision'){sent.push(JSON.parse(rt.request().postData()).p);if(refuse){refuse=false;return json({message:'The owner changed since this list loaded.'},400)}moved=true;return json({op:'to_director'})}
   if(u.pathname.includes('/rest/v1/')){if(t==='rm2027_tier_portfolio'&&u.search.includes('*')&&down)return json({message:'x'},500);
    return json(t==='rm2027_tier_portfolio'?(moved?[]:[up]):t==='rm2027_agent_signals'?[quiet]:t==='rm2027_agent_pipeline'?{agents:[]}:t==='rm_weekly_growth'?[{agent_names:['PAT FIXTURE']}]:t==='amanda_activities'?[{id:1,agent_name:'PAT FIXTURE',act_type:'Agent Talk-to',act_date:'2027-01-13',outcome:'Talked',notes:'',created_at:'2027-01-13T15:00:00'}]:[])}
   return rt.fulfill({status:200,body:'',contentType:'text/javascript'})});
  await p.goto(o);const box=p.locator('#directorLanes');await box.getByText('could not load').waitFor();assert(!/Nothing to move/.test(await box.innerText()),'a failed load never reads as nothing to do');
  down=false;await box.getByRole('button',{name:'Try again'}).click();await box.getByRole('button',{name:'Move to me'}).waitFor();
  const text=await box.innerText();assert.match(text,/Accounts to move · 2/);assert.match(text,/136 days/);assert.match(text,/1 of 1 talked with/);
  await p.evaluate(()=>localStorage.setItem('rm-director-authorized-device-v1','b'.repeat(64)));
  await box.getByRole('button',{name:'Move to me'}).click();await p.fill('[aria-label="Director PIN"]','0000');await p.click('[aria-label="Director sign-in"] button[type=submit]');
  await box.getByText('Not changed: The owner changed').waitFor();assert.equal(await box.getByRole('button',{name:'Move to me'}).count(),1,'a refused move stays on the list');
  await box.getByRole('button',{name:'Move to me'}).click();await box.getByText('is yours now').waitFor();assert.equal(await box.getByRole('button',{name:'Move to me'}).count(),0);
  assert.deepEqual(sent.map(x=>[x.op,x.agent_name,x.session.length]),[['to_director','PAT FIXTURE',64],['to_director','PAT FIXTURE',64]]);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'no sideways scroll '+width);if(process.env.SHOT)await box.screenshot({path:process.env.SHOT+width+'.png'});
  assert.deepEqual(errors,[]);await p.close();console.log('Accounts to move browser passed:',width);
 }}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
