const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {lists}=require('../director-relationships.js');
const task=(id,o)=>({id,agent:id,lane:'realtor',bucket:'overdue',status:'Action Required',due:'2026-12-14',...o});
const person=(agent,o)=>({agent,lane:'realtor',group:'healthy',signals:[],...o});
const data={tasks:[task('a'),task('b',{status:'Scheduled',due:'2026-12-11'}),task('c',{status:'Awaiting Response'}),{lane:'realtor',bucket:'overdue',due:'2026-12-16',locked:true},task('builder',{lane:'partner'}),
 task('d',{bucket:'awaiting',due:null}),task('d2',{bucket:'awaiting',due:null,folded:true}),task('e',{bucket:'upcoming',due:'2027-01-04'})],
 people:[person('x',{group:'attention',grade:'C'}),person('y',{group:'attention',grade:'A'}),person('z'),person('p',{lane:'partner'})]};
const r=lists(data,'realtor'),p=lists(data,'partner');
assert.equal(r.overdue.length,4,'all three open statuses plus private items count');assert.equal(r.overdue[0].id,'b','oldest first');
assert.equal(r.awaiting.length,1,'a second open item for the same person is not counted twice');assert.equal(r.upcoming.length,1);
assert.deepEqual(r.attention.map(x=>x.agent),['y','x'],'highest tier first');assert.equal(r.all.length,3);assert.equal(p.overdue.length,1);assert.equal(p.all.length,1);
const sql=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261223170000_director_relationship_board.sql'),'utf8');
assert.match(sql,/America\/New_York/);assert.match(sql,/h\.status in \('Action Required','Scheduled','Awaiting Response'\)/);assert.match(sql,/revoke all on function public\.director_reconcile_outreach\(\) from public,anon,authenticated/);
// Follow-up dates roll over at midnight Eastern, and a later confirmed contact settles an older one.
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),at=html.indexOf("(function (root, factory)",html.indexOf('const SYSTEM_ACTIVITY')-400),mod={exports:{}};
new Function('module','globalThis',html.slice(at,html.indexOf('</script>',at)))(mod,undefined);
const build=(now,contact)=>mod.exports.buildDashboard({now,profiles:[{agent_name:'Pat',tier:'A',relationship_status:'active',next_rm_followup:'2026-12-22',last_meaningful_contact_date:contact}],assignments:[{agent_name:'Pat',rm:'Nyny'}],activities:[]}).metrics.atRisk;
assert.equal(build('2026-12-23T01:00:00Z','2026-12-01'),0,'8 PM Eastern on the due date is not late');
assert.equal(build('2026-12-23T16:00:00Z','2026-12-01'),1);assert.equal(build('2026-12-23T16:00:00Z','2026-12-22'),0);
console.log('Director relationships: counts, lanes, Eastern dates and reconciliation rules passed.');
