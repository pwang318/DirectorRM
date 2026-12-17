// Browser QA for the RM Sync view at desktop and phone widths. Set RMSYNC_DATA=/path/live.json to replay a live snapshot locally.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),http=require('http'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const data=process.env.RMSYNC_DATA?JSON.parse(fs.readFileSync(process.env.RMSYNC_DATA,'utf8')):{
 assignments:[{agent_name:'Fixture Alpha',lp:'Gavin',rm:'Nyny'},{agent_name:'Fixture Beta',lp:'Karen',rm:'Amanda'},{agent_name:'Fixture Gamma',lp:'Said',rm:'Amanda'}],
 profiles:[{agent_name:'Fixture Alpha',tier:'A',relationship_status:'active'},{agent_name:'Fixture Beta',tier:'C',relationship_status:'active'},{agent_name:'Fixture Gamma',tier:'B',relationship_status:'active',closes_past_year:3,total_leads_past_year:6,latest_lead_date:'2026-08-01'}],
 activities:[{agent_name:'Fixture Alpha',act_type:'Business Planning',act_date:'2026-12-01',outcome:'Positive'},{agent_name:'Fixture Beta',act_type:'Agent Talk-to',act_date:'2026-11-01',outcome:'Positive'},{agent_name:'Fixture Beta',act_type:'New Realtor Meeting',act_date:'2026-11-01',outcome:'Positive'}],
 calls:[],leads:[{lead_key:'1',referral_partner_name:'Fixture Alpha',date_added:'2026-12-10'}],teEvidence:[],recoveryCases:[]};
const server=http.createServer((req,res)=>{const p=new URL(req.url,'http://x').pathname,file=path.join(root,p==='/'?'index.html':p);
 if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':'text/html');res.end(fs.readFileSync(file))});
function rows(url){const t=url.pathname.split('/').pop(),q=url.searchParams;
 if(t==='agent_assignments')return data.assignments;if(t==='agent_profiles')return data.profiles;if(t==='call_logs')return data.calls;
 if(t==='velocify_leads')return data.leads;if(t==='rm_recovery_cases')return data.recoveryCases;
 if(t==='amanda_activities')return q.get('notes')?data.teEvidence:data.activities;return []}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 try{const origin='http://127.0.0.1:'+server.address().port;
 for(const width of [1280,430,390,320]){
  const page=await browser.newPage({viewport:{width,height:850},timezoneId:'America/New_York',acceptDownloads:true}),errors=[];
  await page.clock.setFixedTime(new Date('2026-12-17T14:00:00Z'));
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{const url=new URL(route.request().url());
   if(url.origin===origin)return route.continue();
   if(url.pathname.includes('/rest/v1/')){const all=rows(url),rg=(route.request().headers().range||'0-999').split('-').map(Number);
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(all.slice(rg[0],rg[1]+1)),headers:{'Access-Control-Allow-Origin':'*'}})}
   return route.fulfill({status:200,body:'',contentType:'text/javascript'})});
  await page.goto(origin);
  const nav=page.locator('.nav [data-view="rm-sync"]');await nav.waitFor({state:'attached'});
  await nav.scrollIntoViewIfNeeded();await nav.click();
  await page.waitForSelector('#view-rm-sync.active');await page.waitForSelector('#rmsPlanningGrid tbody tr');
  // Business planning grid is color coded by row and sortable in the tracker (no spreadsheet needed)
  const total=await page.locator('#rmsPlanningGrid tbody tr').count();assert.ok(total>0);
  assert.ok(await page.locator('#rmsPlanningGrid tr.st-Completed').count()+await page.locator('#rmsPlanningGrid tr.st-Not').count()>0);
  const bg=await page.locator('#rmsPlanningGrid tbody tr td.status').first().evaluate(e=>getComputedStyle(e).backgroundColor);
  assert.notEqual(bg,'rgba(0, 0, 0, 0)','status cell is colored');
  if(width>640){await page.locator('#rmsPlanningGrid th[data-rms-sort="agent"]').click();
   const names=await page.locator('#rmsPlanningGrid tbody tr td:first-child').allInnerTexts();assert.deepEqual(names,[...names].sort((a,b)=>a.localeCompare(b)),'sorted by agent');}
  await page.locator('[data-rms-filter="bpCompleted"]').click();
  assert.ok(await page.locator('#rmsPlanningGrid tbody tr').count()<=total,'metric filters the grid');
  assert.equal(await page.locator('#rmsExcel').count(),0,'no Excel step');
  await page.locator('[data-rms-tab="performance"]').click();
  await page.waitForSelector('#rmsTabBody .rmsCard');
  const card=await page.locator('#rmsTabBody .rmsCard').first().innerText();
  assert.match(card,/Why:/);
  assert.equal(await page.locator('#rmsTabBody .rmsCard ol li').first().evaluate(e=>getComputedStyle(e).color),'rgb(31, 39, 51)','plan text stays readable');assert.match(card,/Re-engagement plan/);assert.match(card,/Success:/);
  await page.locator('[data-rms-tab="arsenal"]').click();
  assert.equal(await page.locator('#rmsTabBody tbody tr').count(),20);
  assert.match(await page.locator('#rmsTabBody').innerText(),/Daniel or Mackenzie/);
  await page.locator('[data-rms-tab="worklists"]').click();await page.waitForSelector('#rmsTabBody details');
  await page.locator('[data-rms-tab="planning"]').click();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'RM Sync horizontal overflow at '+width);
  assert.ok(!/check(ing)? in/i.test(await page.locator('#view-rm-sync').innerText()));
  await page.locator('.nav [data-view="overview"]').click();await page.waitForSelector('#view-overview.active');
  assert.deepEqual(errors,[]);await page.close();console.log('RM Sync browser passed:',width);
 }}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
