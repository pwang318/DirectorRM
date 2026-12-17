const assert=require('node:assert/strict');
const R=require('../rm-sync.js'),A=require('../rm-arsenal.js');
const today='2026-12-17';
assert.equal(A.ARSENAL.length,20);assert.deepEqual(A.ARSENAL.map(s=>s.id),[...Array(20)].map((_,i)=>i+1));
const all=JSON.stringify(A.ARSENAL);
for(const need of ['Daniel','Mackenzie','gift','Social media'])assert.ok(all.includes(need),'arsenal includes '+need);
assert.ok(!/check in|checking in/i.test(all+require('fs').readFileSync(__dirname+'/../rm-sync.js','utf8')));
const assignments=[
 {agent_name:'ALPHA ONE',lp:'Gavin',rm:'Nyny'},{agent_name:'Beta Two',lp:'Unassigned',rm:'Amanda'},
 {agent_name:'Gamma Three',lp:'Karen',rm:'Amanda'},{agent_name:'Delta Four',lp:'__REMOVED__',rm:'Amanda'},
 {agent_name:'Eps Five',lp:'Said',rm:'Amanda'},{agent_name:'Zeta Six',lp:'Jordan',rm:'Nyny'},{agent_name:'Eta Seven',lp:'Osgood',rm:'Amanda'}];
const profiles=[
 {agent_name:'ALPHA ONE',tier:'A',relationship_status:'active',next_meeting_date:'2027-01-05',closes_past_year:6,total_leads_past_year:12,latest_lead_date:'2026-12-10'},
 {agent_name:'Beta Two',tier:'C',relationship_status:'active'},
 {agent_name:'Gamma Three',tier:'B',relationship_status:'active',last_meaningful_contact_date:'2026-11-01',closes_past_year:3,total_leads_past_year:5,latest_lead_date:'2026-09-01',latest_close_date:'2026-10-15'},
 {agent_name:'Delta Four',tier:'C',relationship_status:'active'},
 {agent_name:'Eps Five',tier:'C',relationship_status:'inactive'},
 {agent_name:'Zeta Six',tier:'C',relationship_status:'active'},
 {agent_name:'Eta Seven',tier:'C',relationship_status:'active',closes_past_year:1,total_leads_past_year:3,latest_lead_date:'2026-12-01',competitor_risk_flag:true}];
const activities=[
 {agent_name:'Alpha One',act_type:'Agent Talk-to',act_date:'2026-12-10',outcome:'Positive'},
 {agent_name:'Beta Two',act_type:'Funded Unit Snapshot',act_date:'2026-12-15',outcome:'x'},
 {agent_name:'Beta Two',act_type:'Agent Talk-to',act_date:'2026-12-14',outcome:''},
 {agent_name:'Beta Two',act_type:'Business Planning',act_date:'2026-11-03',outcome:'Positive'},
 {agent_name:'Beta Two',act_type:'New Realtor Meeting',act_date:'2026-12-01',outcome:'Positive'},
 {agent_name:'Gamma Three',act_type:'New Realtor Meeting',act_date:'2026-10-20',outcome:'Positive'},
 {agent_name:'Gamma Three',act_type:'Business Planning',act_date:'2026-06-17',outcome:'Positive'},
 {agent_name:'Eta Seven',act_type:'Agent Talk-to',act_date:'2026-12-12',outcome:'Positive'}];
const leads=[
 {lead_key:'1',referral_partner_name:'Alpha One',date_added:'2026-12-10'},{lead_key:'1',referral_partner_name:'Alpha One',date_added:'2026-12-10'},
 {lead_key:'2',referral_partner_name:'Gamma Three',date_added:'2026-09-01'},{lead_key:'3',referral_partner_name:'Gamma Three',date_added:'2026-12-01',status:'Duplicate'},
 {lead_key:'4',referral_partner_name:'Eta Seven',date_added:'2026-09-20'},{lead_key:'5',referral_partner_name:'Eta Seven',date_added:'2026-09-25'},{lead_key:'6',referral_partner_name:'Eta Seven',date_added:'2026-12-01'}];
const m=R.build({today,assignments,profiles,activities,calls:[],leads,teEvidence:[{agent_name:'Gamma Three',act_date:'2026-10-21'}]});
const by=Object.fromEntries(m.rows.map(r=>[r.agent,r]));
assert.deepEqual(Object.keys(by).sort(),['Alpha One','Beta Two','Eta Seven','Gamma Three','Zeta Six'],'removed, inactive excluded; names normalized');
assert.equal(by['Alpha One'].bucket,'current');assert.equal(by['Alpha One'].planning,'Scheduled');assert.equal(by['Alpha One'].refs.r30,1,'duplicate lead keys once');
assert.equal(by['Beta Two'].lastTouch,'2026-12-01','held meeting counts; blank outcome and snapshot do not');assert.equal(by['Beta Two'].planning,'Completed');
assert.equal(by['Gamma Three'].bucket,'30');assert.equal(by['Gamma Three'].planning,'Not scheduled','pre-season planning is not 2027 planning');
assert.equal(by['Gamma Three'].teEvidence,'2026-10-21');assert.equal(by['Gamma Three'].trend,'Down');
// Performance: Gamma slowed and out of contact -> At risk; Eta slowed but contacted -> Slowed (not a risk)
assert.equal(by['Gamma Three'].perf.status,'At risk');assert.match(by['Gamma Three'].perf.reasons.join(' '),/Referrals 0 in the last 60 days vs 1/);
assert.match(by['Gamma Three'].perf.reasons.join(' '),/No new lead in 107 days/);
assert.equal(by['Eta Seven'].perf.status,'Slowed');assert.equal(by['Alpha One'].perf.status,'Growing');
assert.deepEqual(R.slowedAgents(m).map(r=>r.agent),['Gamma Three','Eta Seven'],'risk first, named');
// Plans: three strategies, owner, staggered due dates; Director tiers owned by Nyny
const g=by['Gamma Three'].plan;assert.equal(g.length,3);assert.ok(g.every(p=>p.owner==='Nyny'));
assert.deepEqual(g.map(p=>p.due),['2026-12-24','2026-12-31','2027-01-16']);assert.ok(g.every(p=>p.name&&p.steps&&p.measure));
assert.ok(by['Eta Seven'].plan.some(p=>p.id===6),'competitor flag triggers service recovery');assert.equal(by['Eta Seven'].plan[0].owner,'Amanda');
assert.ok(by['Zeta Six'].plan.some(p=>p.id===1)&&by['Zeta Six'].plan.some(p=>p.id===19),'cold C partner: personal call + social media');
const cold={...by['Gamma Three'],bucket:'60'};
assert.deepEqual(m.jordanActive,['Zeta Six']);assert.deepEqual(m.amandaDirectorExceptions.map(e=>e.agent),['Gamma Three']);
const s=R.summary(m);
assert.deepEqual([s.total,s.current,s.d30,s.d60,s.none,s.bpCompleted,s.bpScheduled,s.bpNot,s.teOpen,s.atRisk,s.slowed,s.growing],[5,3,1,0,1,1,1,3,1,1,1,1]);
const plans=R.recoveryPlans(m);assert.deepEqual(plans.map(p=>p.agent).sort(),['Gamma Three','Zeta Six'],'only inactivity creates recovery plans');
assert.equal(plans.find(p=>p.agent==='Zeta Six').deadline,'2026-12-24');assert.equal(plans.find(p=>p.agent==='Gamma Three').owner,'Nyny');
console.log('RM Sync logic passed: arsenal (20, incl. Daniel/Mackenzie, gifts, social), slowed agents, plans, planning, 30/60 inactivity, ownership guards.');
