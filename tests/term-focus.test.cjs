'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../core');
const {execFileSync}=require('node:child_process');
const start='2030-10-20', boundary=Date.UTC(2030,9,20,5)/1000;
const day=86400, now=(boundary-14*day)*1000;
const prefs=(mode,limit=null)=>C.presentation({schema:1,termFocus:mode,secondTermStart:start,limit});
function row(id,b,due,extra={}){
  return {it:{cmid:String(id),mod:'assign',due,name:'P2 U1 S6',...extra},b};
}
const tasks=[row(1,'atrasadas',now/1000-day),row(2,'proximas',now/1000+7*day),
  row(3,'proximas',boundary-1),row(4,'proximas',boundary,{name:'Proyecto final P1',synced:now-day*1000}),
  row(5,'pendientes',null)];
const ids=view=>view.list.map(it=>it.cmid);
test('Fecha académica civil estricta e independiente de la zona de Windows',()=>{
  for(const invalid of [null,'','0000-01-01','2030-02-29','2030-02-30','2030-13-01','2030-1-06','2030-10-20T00:00:00Z']){
    assert.equal(C.termBoundary(invalid),null);
    const pref=C.presentation({schema:1,termFocus:'p2',secondTermStart:invalid});
    assert.equal(pref.termFocus,'all');assert.equal(pref.secondTermStart,null);
  }
  assert.ok(C.termBoundary('2032-02-29'));
  for(const TZ of ['America/Guayaquil','Pacific/Honolulu','Asia/Tokyo']){
    const result=execFileSync(process.execPath,['-e',"console.log(require('./core').termBoundary('2030-10-20'))"],
      {cwd:require('node:path').join(__dirname,'..'),env:{...process.env,TZ}});
    assert.equal(Number(result),boundary);
  }
});
test('General conserva la unión, los empates y el corte de P1c para todas las combinaciones',()=>{
  const rows=[...tasks,row(6,'entregadas',boundary),row(7,'desconocidas',null),tasks[1]];
  for(let mask=0;mask<32;mask++){
    const selected=C.categories.filter((_,i)=>mask&(1<<i));
    const base=C.presentationList(rows,selected);
    for(const limit of [null,5,10,30]){
      const view=C.termPresentation(rows,selected,prefs('all',limit),now);
      assert.deepEqual(view.list,base.slice(0,limit??base.length));assert.equal(view.total,base.length);
    }
  }
});
test('Urgencia inclusiva a siete días, medianoche UTC−05 y proyectos entre parciales',()=>{
  const ordered=mode=>C.termPresentation(tasks,['pendientes'],prefs(mode),now);
  assert.deepEqual(ids(ordered('p1')),['1','2','3','4','5']);
  assert.deepEqual(ids(ordered('p2')),['1','2','4','3','5']);
  assert.equal(ordered('p1').outside,1);assert.equal(ordered('p2').outside,3);
  assert.equal(ordered('p2').overdueOutside,1);
  const after=now+8*day*1000;
  assert.deepEqual(ids(C.termPresentation(tasks,['proximas'],prefs('p2'),after)),['2','3','4']);
});
test('Atrasadas conserva cronología, Entregadas y Sin verificar favorecen el tramo',()=>{
  const dates=[boundary-20*day,boundary+day,boundary-2*day];
  for(const b of ['atrasadas','entregadas','desconocidas']){
    const rows=dates.map((due,i)=>row(i,b,due));
    const view=C.termPresentation(rows,[b],prefs('p1'),(boundary+30*day)*1000);
    assert.deepEqual(ids(view),b==='atrasadas'?['1','2','0']:['2','0','1']);
    assert.equal(view.overdueOutside,b==='atrasadas'?1:0);
  }
});
test('Filtros, unión y límites respetan las obligaciones que quedan fuera de pantalla',()=>{
  const rows=Array.from({length:46},(_,i)=>row(i,'proximas',boundary+i,{mod:i===45?'quiz':'assign',courseId:i===44?2:1}));
  rows.push(row(50,'pendientes',null),rows[0],row(51,'entregadas',boundary));
  const filtered=C.filterPresentationRows(rows.filter(r=>r.it.courseId===1),['assign'],{start:boundary+2,end:boundary+44});
  for(const limit of [5,10,30]){
    const view=C.termPresentation(filtered,['pendientes','proximas','entregadas'],prefs('p1',limit),now);
    assert.equal(view.total,42);assert.equal(view.hiddenPending,42-limit);
    assert.equal(view.outside,42);assert.equal(view.list.length,limit);
    assert.equal(new Set(ids(view)).size,limit);
  }
  const mix=[row(1,'entregadas',now/1000),row(2,'proximas',now/1000+day),
    {...row(3,'desconocidas',null),awaitingConfirmation:true}];
  assert.deepEqual(ids(C.termPresentation(mix,C.categories,prefs('p2'),now)),['2','1','3']);
});
test('La presentación de 50, 150 y 300 actividades conserva el plan y las evidencias',t=>{
  for(const count of [50,150,300]){
    const rows=Array.from({length:count},(_,i)=>row(i,'proximas',boundary+(i*67%count-count/2)*day/9));
    const inputs=rows.map(({it})=>({it,closeAt:null}));
    const data={auto:{},manual:{},stamps:{},failures:{},now,lastBatchAt:0};
    for(const {it} of rows)data.auto['assign:'+it.cmid]={source:'moodle',done:false,t:now-360000};
    const plan=C.planRefresh(inputs,data),before=JSON.stringify({rows,data});
    for(const mode of ['all','p1','p2']){
      const p=prefs(mode),ms=[];
      for(let i=0;i<250;i++){
        const begin=performance.now();
        const view=C.termPresentation(rows,['pendientes'],p,now);
        if(i>=50)ms.push(performance.now()-begin);
        assert.equal(view.total,count);
      }
      ms.sort((a,b)=>a-b);
      t.diagnostic(count+' / '+mode+' · ordenación p95 '+ms[Math.ceil(.95*ms.length)-1].toFixed(3)+' ms');
      assert.deepEqual(C.planRefresh(inputs,{...data,...p}),plan);
    }
    assert.ok(plan.selected.size>0);assert.equal(JSON.stringify({rows,data}),before);
  }
});
