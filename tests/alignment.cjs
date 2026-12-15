const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const PLAN=require('../operating-plan-2027.js');
for(const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))new vm.Script(script[1]);
const scope={Date,Intl,CoreOperatingPlan:PLAN};
vm.createContext(scope);
for(const [begin,end] of [['function dLocalDate','function dBounds'],['function directorMonthlyLeads','function directorPeriodActivity']]){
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
const p=PLAN.portfolio([{agent_name:'A',closes_past_year:10,latest_lead_date:'2027-01-15'},{agent_name:'B',closes_past_year:2,latest_lead_date:'2026-10-18'},{agent_name:'Future',closes_past_year:0,latest_lead_date:'2027-01-16'},{agent_name:'Builder',relationship_type:'builder',closes_past_year:20,latest_lead_date:'2027-01-15'},{agent_name:'Archived',relationship_status:'archived',closes_past_year:8,latest_lead_date:'2027-01-15'}],'2027-01-15');
assert.equal(p.active,2);assert.equal(p.A,1);assert.equal(p.Channel,1);assert.equal(p.B,1);assert.equal(p.AplusB,2);
console.log('Director alignment: syntax, source filtering, date boundaries, tier milestones and operational portfolio passed.');
