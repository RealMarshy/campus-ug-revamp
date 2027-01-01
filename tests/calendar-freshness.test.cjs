'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {calendarMonths,mergeMonth}=require('../core');

// Test-only comparison. The synthetic source certifies full successful months.
// Production does not cache a "complete" flag and does not enable policy B.
const changes=[
  {name:'publicación en M0',month:0,before:null,after:10},
  {name:'publicación en M+1',month:1,before:null,after:20},
  {name:'fecha modificada',month:0,before:28,after:29},
  {name:'evento retirado',month:1,before:15,after:null},
  {name:'evento restaurado',month:1,before:null,after:17,retired:true},
  {name:'proyecto final en M+2',month:2,before:null,after:25}
];
function reuseB(age,month,complete,failure){
  return complete&&!failure&&age>=0&&age<(month===0?60:300);
}
function simulate(policy,clicks){
  const cache={months:{}},last=[],seen={},perClick=[];
  function loadMonth(month,t){
    const key='2031-'+(month+1), items=[];
    for(const [i,c] of changes.entries()){
      if(c.month!==month)continue;
      const due=t>=1?c.after:c.before;
      if(due!==null)items.push({id:String(i+1),due});
    }
    mergeMonth(cache,key,{t,items,activeIds:items.map(it=>it.id)});
    last[month]=t;
  }
  // Pre-existing retired record preserves its original metadata in history.
  mergeMonth(cache,'2031-2',{t:-1,items:[{id:'5',due:17}],activeIds:[]});
  for(let month=0;month<3;month++)loadMonth(month,0);
  for(const t of clicks){
    let requested=0;
    for(let month=0;month<3;month++){
      if(policy==='B'&&reuseB(t-last[month],month,true,false))continue;
      loadMonth(month,t);requested++;
    }
    perClick.push(requested);
    for(const [i,c] of changes.entries()){
      const snapshot=cache.months['2031-'+(c.month+1)],id=String(i+1);
      const due=snapshot.activeIds.includes(id)?snapshot.items.find(it=>it.id===id).due:null;
      if(due===c.after&&seen[c.name]===undefined)seen[c.name]=t;
    }
  }
  return {perClick,seen};
}
test('Experimento A/B de calendario con altas, cambio, baja y restauración',t=>{
  for(const cadence of [[1,120,360],Array.from({length:300},(_,i)=>i+1)]){
    const a=simulate('A',cadence),b=simulate('B',cadence);
    for(const c of changes){
      assert.equal(a.seen[c.name],1);
      assert.equal(b.seen[c.name],cadence.length===3?(c.month===0?120:360):(c.month===0?60:300));
    }
    if(cadence.length===3){
      assert.deepEqual(a.perClick,[3,3,3]);assert.deepEqual(b.perClick,[0,1,3]);
      t.diagnostic(JSON.stringify({clickSeconds:cadence,calendarRequestsA:a.perClick,calendarRequestsB:b.perClick,firstSeenA:a.seen,firstSeenB:b.seen}));
    }
  }
  for(const month of [0,1,2]){
    const limit=month===0?60:300;
    assert.ok(reuseB(limit-1,month,true,false));
    for(const args of [[limit,month,true,false],[-1,month,true,false],[5,month,false,false],[5,month,true,true]])
      assert.equal(reuseB(...args),false);
  }
});
test('El mes académico cambia a las 05:00Z en diciembre y enero en tres zonas del proceso',()=>{
  const instants=['2030-12-01T04:59:59.999Z','2030-12-01T05:00:00Z','2031-01-01T04:59:59.999Z','2031-01-01T05:00:00Z'];
  for(const tz of ['America/Guayaquil','Pacific/Honolulu','Asia/Tokyo']){
    const source="const c=require('./core');console.log(JSON.stringify({hour:new Date('2031-01-01T05:00:00Z').getHours(),months:"+JSON.stringify(instants)+".map(t=>c.calendarMonths(Date.parse(t)).map(m=>m.key))}))";
    const result=spawnSync(process.execPath,['-e',source],{encoding:'utf8',env:{...process.env,TZ:tz}});
    assert.equal(result.status,0,result.stderr);
    const {hour,months}=JSON.parse(result.stdout);
    assert.equal(hour,{'America/Guayaquil':0,'Pacific/Honolulu':19,'Asia/Tokyo':14}[tz]);
    assert.deepEqual(months.map(keys=>keys.slice(3)),[['2030-11','2030-12','2031-1'],['2030-12','2031-1','2031-2'],['2030-12','2031-1','2031-2'],['2031-1','2031-2','2031-3']]);
    assert.ok(months.every(keys=>new Set(keys).size===6));
  }
  assert.deepEqual(calendarMonths(Date.parse(instants[3])).map(m=>m.historical),[true,true,true,false,false,false]);
});
