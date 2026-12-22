const {chromium}=require('playwright');
const assert=require('node:assert/strict'),http=require('http'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const server=http.createServer((req,res)=>{
 const file=path.join(root,new URL(req.url,'http://localhost').pathname==='/'?'index.html':new URL(req.url,'http://localhost').pathname);
 if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':'text/html');res.end(fs.readFileSync(file))
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true});
 try{
 const origin='http://127.0.0.1:'+server.address().port,stamp='2027-01-15T14:00:00Z',today='2027-01-15';
 const agent={agent_name:'Fixture, Partner',display_name:'Fixture, Partner',powerbi_level:'A',powerbi_last_seen_at:stamp,closes_past_year:10,latest_lead_date:today,relationship_type:'realtor',relationship_status:'active',updated_at:stamp};
 const receipt={imported_at:stamp,source_app:'core-team-tracker;raw=1;Channel=1;A=1;B=0;C=0',rows_processed:1,errors:0};
 for(const width of [1280,430,390,320]){
  const page=await browser.newPage({viewport:{width,height:850},timezoneId:'America/New_York'}),errors=[];
  await page.clock.setFixedTime(new Date(stamp));
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin===origin)return route.continue();
   if(url.pathname.includes('/rest/v1/')){
    const table=url.pathname.split('/').pop(),data=table==='agent_profiles'?[agent]:table==='powerbi_import_log'?[receipt]:table==='agent_assignments'?[{agent_name:agent.agent_name,rm:'Nyny',lp:'Fixture LP',level:'A'}]:table==='velocify_leads'?[{lead_key:'1',lead_source:'Realtor Referral',date_added:today,referral_partner_name:agent.agent_name},{lead_key:'2',lead_source:'Builder Referral',date_added:today}]:[];
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data),headers:{'Access-Control-Allow-Origin':'*'}})
   }
   return route.fulfill({status:200,body:'',contentType:'text/javascript'})
  });
  await page.goto(origin);await page.waitForSelector('#directorFocusHome',{state:'attached'});
  await page.waitForFunction(()=>document.querySelector('#directorHomeSnapshot .snapshotScore')!==null);
  assert.equal(await page.locator('#directorHomeSnapshot .snapshotLeads').count(),0,'lead tile retired Dec 2026');
  for(const id of ['core2027Portfolio','directorCore2027','coreTeamSync','directorCoreExecution','directorFundingForecast','directorCompPace'])assert.equal(await page.locator('#'+id).count(),1,id);
  await page.locator('.nav [data-view="growth"]').click();
  await page.waitForSelector('#directorOperatingPlan',{state:'visible'});
  assert.match(await page.locator('#directorOperatingPlan').innerText(),/1,?800/);
  assert.match(await page.locator('#directorWeightedScore').innerText(),/80%/);
  await page.locator('#directorCore2027 summary').click();
  assert.equal(await page.locator('#core2027Huddle').isVisible(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'Growth horizontal overflow '+width);
  await page.locator('.nav [data-view="overview"]').click();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'Today horizontal overflow '+width);
  assert.deepEqual(errors,[]);await page.close();console.log('Director browser passed:',width);
 }
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
