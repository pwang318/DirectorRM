const assert=require('node:assert/strict'),{open,history}=require('../amanda-followups.js');
const f=(agent_name,follow_up_date,act_type='Agent Talk-to')=>({agent_name,follow_up_date,act_type,notes:''}),a=(agent_name,act_date,act_type='Agent Talk-to')=>({agent_name,act_date,act_type});
const due=[f('Open','2026-12-14'),f('Open','2026-12-10'),f('Worked','2026-12-01'),f('Import Only','2026-12-01'),f('Old','2026-08-01'),f('Cold','2026-12-01','Cold Calls'),f('Later','2026-12-30')];
const r=open(due,[a('WORKED','2026-12-05'),a('Import Only','2026-12-05','Transaction Snapshot'),a('Open','2026-12-01')],'2026-12-24');
assert.deepEqual(r.map(x=>x.agent_name+x.follow_up_date),['Import Only2026-12-01','Open2026-12-10']);
(async()=>{let n=0;const out=await history(async q=>{n++;return Array(q.endsWith('=0')?1000:3).fill({})});assert.equal(out.length,1003);assert.equal(n,2,'reads every page');console.log('Amanda follow-ups: same rule as her tracker passed.')})();
