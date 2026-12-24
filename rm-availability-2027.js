/* Availability for the existing Amanda calendar and original due dates.
   This module is pure: no task/owner changes, no database side effects. */
(function(root,factory){const m=factory();if(typeof module==='object'&&module.exports)module.exports=m;else root.RM27Availability=m;})(typeof window==='undefined'?globalThis:window,function(){
'use strict';
const managed='Amanda availability';
const types=['pto','out of office','vacation','time off','partial workday','availability cancelled'];
const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
const add=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const weekday=d=>valid(d)&&![0,6].includes(new Date(d+'T12:00:00Z').getUTCDay());
const clamp=n=>Math.max(0,Math.min(1,Number(n)));
const minutes=s=>{const a=String(s||'').split(':').map(Number);return a.length>=2?a[0]*60+a[1]:NaN;};
function fraction(block){const k=String(block.block_type).toLowerCase();if(k==='availability cancelled')return 1;if(k==='partial workday'){const start=minutes(block.start_time),end=minutes(block.end_time);return Number.isFinite(start+end)?clamp(1-(Math.max(0,Math.min(1020,end)-Math.max(540,start)))/480):1;}return 0;}
function map(legacy,blocks){const out={...(legacy||{})};const groups={};for(const b of blocks||[]){const k=String(b.block_type||'').toLowerCase();if(b.owner!=='Amanda'||!valid(b.work_date)||!types.includes(k))continue;(groups[b.work_date]||=[]).push(b);}
 for(const [d,rows] of Object.entries(groups)){const own=rows.filter(b=>String(b.title||'').startsWith(managed)).sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')));out[d]=own.length?fraction(own[0]):Math.min(...rows.map(fraction));}return out;}
function available(day,dates,holidays){if(!weekday(day)||(holidays||[]).includes(day))return 0;const n=Number(dates?.[day]??1);return Number.isFinite(n)?clamp(n):1;}
function range(from,to,holidays){if(!valid(from)||!valid(to)||from>to||Date.parse(to)-Date.parse(from)>366*86400000)throw Error('Choose a valid date range of at most 366 days.');const out=[];for(let d=from;d<=to;d=add(d,1))if(weekday(d)&&!(holidays||[]).includes(d))out.push(d);if(!out.length)throw Error('This range has no working days.');return out;}
function flexible(i){if(!i||i.owner!=='Amanda'||i.birthday||i.action?.due_locked||['transaction','campaign','weekly','followup','meeting','promotion','operational'].includes(i.g))return false;
 if(i.action&&['commitment','director_request','meeting','introduction'].includes(i.action.kind))return false;
 if(i.related?.some(x=>!flexible(x)))return false;
 return !!(i.action&&['review','planning','post_recovery','outreach','development','personal_touch'].includes(i.action.kind)||i.react||['emergency','critical','development','planning','personal'].includes(i.g)&&(!i.action||!i.action.kind||i.action.kind==='review'));}
const priority=i=>({emergency:0,critical:1,overdue:2,planning:3,development:4,personal:5}[i.g]??6);
function schedule(items,dates,holidays,capacity=8){const n=Math.max(1,Math.floor(Number(capacity)||8)),groups=new Map(),result=new Map(),load=new Map(),moved=[];
 const cap=d=>Math.floor(n*available(d,dates,holidays));
 for(const i of items){if(!valid(i.due)||!flexible(i))continue;const a=groups.get(i.due)||[];a.push(i);groups.set(i.due,a);}
 for(const [d,list] of groups){list.sort((a,b)=>priority(a)-priority(b)||String(a.key||a.agent).localeCompare(String(b.key||b.agent)));const adjusted=available(d,dates,holidays)<1;const keep=adjusted?Math.min(list.length,cap(d)):list.length;load.set(d,keep);list.slice(keep).forEach(i=>moved.push(i));}
 moved.sort((a,b)=>String(a.due).localeCompare(String(b.due))||priority(a)-priority(b)||String(a.key||a.agent).localeCompare(String(b.key||b.agent)));
 for(const i of moved){let d=add(i.due,1),attempt=0;while(attempt++<730&&((load.get(d)||0)>=cap(d)))d=add(d,1);if(attempt>=730){result.set(i,{...i,availabilityUnscheduled:true});continue;}load.set(d,(load.get(d)||0)+1);result.set(i,{...i,originalDue:i.originalDue||i.due,due:d,availabilityDeferred:true});}
 return items.map(i=>result.get(i)||i);}
function blockId(day){return 'a6210000-0000-4000-8000-0000'+day.replace(/-/g,'');}
function row(day,mode,from,to,old,now){const k=mode==='working'?'Availability cancelled':mode==='pto'?'PTO':'Partial workday';let history=[];try{history=JSON.parse(old?.notes||'{}').history||[];}catch(_){}if(!Array.isArray(history))history=[];
 if(old)history=history.concat({at:old.updated_at||now,type:old.block_type,start:old.start_time,end:old.end_time});
 return {id:blockId(day),work_date:day,owner:'Amanda',title:managed,block_type:k,start_time:mode==='partial'?from:'09:00',end_time:mode==='partial'?to:'17:00',notes:JSON.stringify({history}),updated_at:now};}
return {managed,valid,add,weekday,minutes,fraction,map,available,range,flexible,schedule,blockId,row};
});
