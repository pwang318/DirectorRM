const assert=require('node:assert/strict'),{build,query,midnight,clean}=require('../amanda-day.js');
assert.equal(midnight('2026-12-24').toISOString(),'2026-12-24T05:00:00.000Z');assert.equal(midnight('2026-07-01').toISOString(),'2026-07-01T04:00:00.000Z','daylight saving');
assert.match(query('2026-12-24'),/act_date\.eq\.2026-12-24,and\(created_at\.gte\.2026-12-24T05:00:00,created_at\.lt\.2026-12-25T05:00:00\)/);
const r=(id,o)=>({id,agent_name:'A'+id,act_type:'Agent Talk-to',act_date:'2026-12-23',outcome:'Left voicemail',created_at:'2026-12-23T17:21:36',...o});
const d=build([r(1),r(2,{outcome:'Connected / meaningful conversation',created_at:'2026-12-23T20:41:54'}),r(3,{act_type:'Transaction Snapshot'}),r(4,{notes:'[TXN_TRIGGER] x'}),r(5,{act_type:'Transaction Contact Override',outcome:'Updated'}),r(6,{created_at:'2026-12-24T14:00:00'}),r(7,{act_date:'2026-12-22'}),r(8,{outcome:'Left voicemail + text sent'})],'2026-12-23');
assert.deepEqual(d.list.map(x=>x.id).sort(),[1,2,5,6,7,8],'imports are not her work');assert.equal(d.last,'3:41 PM','UTC shown as Eastern');assert.equal(d.first,'12:21 PM');assert.equal(d.talked,1);assert.equal(d.update,1);
const late=d.list.find(x=>x.id===6);assert.equal(late.time,'');assert.equal(late.flag,'logged 2026-12-24');assert.equal(d.list.find(x=>x.id===7).flag,'for 2026-12-22');
assert.equal(clean('[2027 guided outreach] Outcome: Talked\u2063\u2063\u2063\u200b\u200c'),'Outcome: Talked');
console.log('Amanda log: Eastern times, late entries, imports and outcomes passed.');
