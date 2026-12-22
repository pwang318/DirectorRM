const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const PLAN=require('../operating-plan-2027.js');
for(const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))new vm.Script(script[1]);
const scope={Date,Intl,CoreOperatingPlan:PLAN,DirectorActivity:{normalizeAgent:v=>String(v||"").trim().toLowerCase().replace(/\s+/g," ")}};
vm.createContext(scope);
for(const [begin,end] of [['function dLocalDate','function dBounds'],['function directorLeadWindow','function directorPeriodActivity']]){
 vm.runInContext(html.slice(html.indexOf(begin),html.indexOf(end)),scope)
}
const stamp=new Date('2027-01-15T17:00:00Z');
const row=(lead_key,lead_source,date_added)=>({lead_key,lead_source,date_added});
const leads=[row('1','Realtor Referral','2027-01-01'),row('1','Realtor Referral','2027-01-01'),row('2','Builder Referral','2027-01-02'),row('3','Realtor Referral','2027-01-16'),row('4','Realtor Referral','2026-12-31'),row('5',' realtor referral ','2027-01-14')];
assert.equal(scope.directorMonthlyLeads({monthLeads:leads},stamp),2);
assert.equal(scope.directorMonthlyLeads({monthLeads:null},stamp),null);
assert.equal(scope.directorMilestone(stamp).A,21);
assert.equal(scope.directorMilestone(new Date('2027-04-01T16:00Z')).B,35);
assert.equal(scope.directorMilestone(new Date('2026-12-15T16:00Z')).A,20);
scope.RM27Tiers=require('../rm-tier-goals-2027.js');
assert.deepEqual([scope.directorMilestone(stamp).Channel,scope.directorMilestone(stamp).A,scope.directorMilestone(stamp).B],[1,18,21]);
assert.deepEqual([scope.directorMilestone(new Date('2027-03-20T16:00Z')).A,scope.directorMilestone(new Date('2027-03-20T16:00Z')).B],[21,24]);
assert.equal(scope.directorMilestone(new Date('2027-12-10T16:00Z')).B,35);
assert.equal(scope.directorMilestone(new Date('2026-12-15T16:00Z')).A,20);
delete scope.RM27Tiers;
const p=PLAN.portfolio([{agent_name:'A',closes_past_year:10,latest_lead_date:'2027-01-15'},{agent_name:'B',closes_past_year:2,latest_lead_date:'2026-10-18'},{agent_name:'Future',closes_past_year:0,latest_lead_date:'2027-01-16'},{agent_name:'Builder',relationship_type:'builder',closes_past_year:20,latest_lead_date:'2027-01-15'},{agent_name:'Archived',relationship_status:'archived',closes_past_year:8,latest_lead_date:'2027-01-15'}],'2027-01-15');
assert.equal(p.active,2);assert.equal(p.A,1);assert.equal(p.Channel,1);assert.equal(p.B,1);assert.equal(p.AplusB,2);
const profile={agent_name:'Fixture',powerbi_level:'A',powerbi_last_seen_at:'2027-01-15T17:00:00Z',closes_past_year:10};
const receipt={source_app:'core-team-tracker;raw=1;Channel=1;A=1;B=0;C=0',imported_at:profile.powerbi_last_seen_at,errors:0};
const roster=scope.directorVerifiedScoreRoster({profiles:[profile],receipt});
assert.equal(roster.counts.total,1);
assert.throws(()=>scope.directorVerifiedScoreRoster({profiles:[profile],receipt:{...receipt,source_app:receipt.source_app.replace('A=1','A=2')}}),/not reconciled/);
assert.equal(scope.directorScoredMonthLeads({monthLeads:[{lead_key:'1',referral_partner_name:'Fixture',date_added:'2027-01-15'},{lead_key:'1',referral_partner_name:'Fixture',date_added:'2027-01-15'},{lead_key:'2',referral_partner_name:'other',date_added:'2027-01-15'}]},stamp,roster.keys),1);
const win=scope.directorLeadWindow({leadMonth:'2026-12-01'},stamp);
assert.deepEqual([win.start,win.end,win.days,win.elapsed,win.label],['2026-12-01','2026-12-31',31,31,'December']);
assert.equal(scope.directorMonthlyLeads({monthLeads:leads,leadMonth:'2026-12-01'},stamp),1);
console.log('Director alignment: syntax, source filtering, date boundaries, tier milestones and operational portfolio passed.');
