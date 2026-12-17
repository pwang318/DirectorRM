const assert=require('node:assert/strict');
const R=require('../rm-sync.js');
const today='2026-12-17';
const assignments=[
 {agent_name:'ALPHA ONE',lp:'Gavin',rm:'Nyny'},{agent_name:'Beta Two',lp:'Unassigned',rm:'Amanda'},
 {agent_name:'Gamma Three',lp:'Karen',rm:'Amanda'},{agent_name:'Delta Four',lp:'__REMOVED__',rm:'Amanda'},
 {agent_name:'Eps Five',lp:'Said',rm:'Amanda'},{agent_name:'Zeta Six',lp:'Jordan',rm:'Nyny'}];
const profiles=[
 {agent_name:'ALPHA ONE',tier:'A',relationship_status:'active',next_meeting_date:'2027-01-05'},
 {agent_name:'Beta Two',tier:'C',relationship_status:'active'},
 {agent_name:'Gamma Three',tier:'B',relationship_status:'active',last_meaningful_contact_date:'2026-11-01'},
 {agent_name:'Delta Four',tier:'C',relationship_status:'active'},
 {agent_name:'Eps Five',tier:'C',relationship_status:'inactive'},
 {agent_name:'Zeta Six',tier:'C',relationship_status:'active',do_not_contact:false}];
const activities=[
 {agent_name:'Alpha One',act_type:'Agent Talk-to',act_date:'2026-12-10',outcome:'Positive'},
 {agent_name:'Beta Two',act_type:'Funded Unit Snapshot',act_date:'2026-12-15',outcome:'x'},
 {agent_name:'Beta Two',act_type:'Agent Talk-to',act_date:'2026-12-14',outcome:''},
 {agent_name:'Beta Two',act_type:'Business Planning',act_date:'2026-11-03',outcome:'Positive'},
 {agent_name:'Beta Two',act_type:'New Realtor Meeting',act_date:'2026-12-01',outcome:'Positive'},
 {agent_name:'Gamma Three',act_type:'New Realtor Meeting',act_date:'2026-10-20',outcome:'Positive'},
 {agent_name:'Gamma Three',act_type:'Business Planning',act_date:'2026-06-17',outcome:'Positive'}];
const leads=[
 {lead_key:'1',referral_partner_name:'Alpha One',date_added:'2026-12-10'},{lead_key:'1',referral_partner_name:'Alpha One',date_added:'2026-12-10'},
 {lead_key:'2',referral_partner_name:'Gamma Three',date_added:'2026-09-01'},{lead_key:'3',referral_partner_name:'Gamma Three',date_added:'2026-12-01',status:'Duplicate'}];
const m=R.build({today,assignments,profiles,activities,calls:[{agent_name:'Beta Two',call_date:'2026-10-30',outcome:'Talked'}],leads,teEvidence:[{agent_name:'Gamma Three',act_date:'2026-10-21'}]});
const by=Object.fromEntries(m.rows.map(r=>[r.agent,r]));
assert.deepEqual(Object.keys(by).sort(),['Alpha One','Beta Two','Gamma Three','Zeta Six'],'removed, inactive excluded; names normalized');
assert.equal(by['Alpha One'].bucket,'current');assert.equal(by['Alpha One'].planning,'Scheduled');
assert.equal(by['Alpha One'].refs.r30,1,'duplicate lead keys counted once');
assert.equal(by['Beta Two'].lastTouch,'2026-12-01','held meeting counts; blank outcome and snapshot after it do not');
assert.equal(by['Beta Two'].bucket,'current');assert.equal(by['Beta Two'].planning,'Completed');
assert.equal(by['Gamma Three'].bucket,'30');assert.equal(by['Gamma Three'].planning,'Not scheduled','pre-season planning is not 2027 planning');
assert.equal(by['Gamma Three'].teEvidence,'2026-10-21');assert.equal(by['Gamma Three'].refs.p60,1);assert.equal(by['Gamma Three'].trend,'Down');
assert.equal(by['Zeta Six'].bucket,'none');
assert.deepEqual(m.jordanActive,['Zeta Six']);
assert.deepEqual(m.amandaDirectorExceptions.map(e=>e.agent),['Gamma Three']);
const m2=R.build({today,assignments:[{agent_name:'Solo',lp:'Karen',rm:'Amanda'}],profiles:[{agent_name:'Solo',tier:'C',relationship_status:'active'}],activities:[{agent_name:'Solo',act_type:'Agent Talk-to',act_date:'2026-12-16',outcome:''}],calls:[{agent_name:'SOLO',call_date:'2026-11-10',outcome:'Talked'},{agent_name:'Solo',call_date:'2026-12-12',outcome:''}],leads:[]});
assert.equal(m2.rows[0].lastTouch,'2026-11-10','LP call with outcome counts; blank outcomes do not');assert.equal(m2.rows[0].bucket,'30');
const s=R.summary(m);
assert.deepEqual([s.total,s.current,s.d30,s.d60,s.none,s.bpCompleted,s.bpScheduled,s.bpNot,s.teOpen],[4,2,1,0,1,1,1,2,1]);
const plans=R.recoveryPlans(m);
assert.equal(plans.length,2,'only inactivity creates recovery plans');
const g=plans.find(p=>p.agent==='Gamma Three');
assert.equal(g.owner,'Nyny','Director-tier never routed to Amanda');assert.equal(g.deadline,'2026-12-31');assert.match(g.watch,/watch only/);
assert.equal(plans.find(p=>p.agent==='Zeta Six').deadline,'2026-12-24');
assert.ok(plans.every(p=>!/check in|checking in/i.test(JSON.stringify(p))));
assert.ok(!/check in|checking in/i.test(require('fs').readFileSync(__dirname+'/../rm-sync.js','utf8')));
console.log('RM Sync logic passed: inactivity 30/60, planning status, referral comparisons, ownership guards, recovery plans.');
