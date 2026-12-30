const assert=require('node:assert/strict'),{rows,campaigns,check}=require('../amanda-workload.js');
const w={ready:true,total:8,tuesday:3,contract:1,ctc:0,reasons:1,recaps:0,assignments:3,objectives:6,overdue:1,groups:[],list:[
 {name:'A',agent:'A',label:'Critical relationship recovery',due:'2026-12-24',late:true,objectives:['Set a recovery plan','Reconnect outreach','Another outreach attempt'],next:'Talk with A once and cover all 3.'},
 {name:'B',agent:'B',label:'4-week campaign touches',due:'2026-12-29',late:false,objectives:['Week 2 relationship touch','Another outreach attempt'],next:'n'},
 {name:'C',agent:'C',label:'Reconnect outreach',due:'2026-12-29',late:false,objectives:['Reconnect outreach'],next:'n'}]};
assert.equal(check(w),true);assert.equal(rows(w).length,3,'three reasons for one agent are one row');assert.match(rows(w)[0].notes,/recovery plan; Reconnect/);
assert.deepEqual(campaigns(w).map(x=>x.slice(0,2)),[['B','Week 2']]);
assert.equal(check({...w,total:9}),false,'totals that do not add up are never shown');assert.equal(check({...w,ready:false}),false);assert.equal(check(null),false);assert.equal(check({...w,tuesday:null}),false,'missing source is not zero');
assert.deepEqual(rows(null),[]);console.log('Amanda workload: one shared count passed.');
