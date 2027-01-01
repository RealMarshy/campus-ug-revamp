'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {feedbackSchedule,feedbackCategory}=require('./feedback-prototype.cjs');
const origin='https://example.test';
const feedbackWindow=(events,origin,cmid)=>feedbackSchedule(events,origin).get(cmid)??{openAt:null,closeAt:null};
const event={modulename:'feedback',eventtype:'close',timestart:2000,timesort:2000,url:'/mod/feedback/view.php?id=1'};
const C=require('../core.js');

test('Las marcas antiguas positivas se conservan y las negativas requieren una declaración explícita',()=>{
  const data={'p:manual:feedback:1':{done:true},'p:manual:feedback:2':{done:false},
    'p:manual:assign:1':{done:false},'p:history':{schema:1,changes:[
      {type:'manual',key:'feedback:1',value:{done:false}},
      {type:'manual',key:'feedback:3',value:{participation:'not_completed',done:false}},
      {type:'manual',key:'feedback:4',value:{participation:'completed',done:true}},
      {type:'manual',key:'feedback:4',value:null}
    ]}};
  assert.deepEqual(C.readState(data,'p:',origin).manual,{'assign:1':false,'feedback:3':'no'});
  assert.equal(data['p:manual:feedback:1'].done,true);
});

test('El motor valida destino e identidad del módulo y conserva apertura sin vencimiento al recargar',()=>{
  const open={...event,id:909,instance:1,eventtype:'open'};
  const item=C.item(open,origin);
  assert.equal(item.cmid,'1');assert.equal(item.id,'909');assert.equal(item.due,null);
  assert.deepEqual(C.clean({schema:2,months:{'2026-11':{t:2,items:[item]}}},origin,3)
    .months['2026-11'].items[0],{...item,synced:2});
  assert.equal(C.item({...open,instance:2},origin),null);
  assert.equal(C.item({...open,visible:0},origin),null);
  assert.equal(C.allowsRequest(origin+'/mod/feedback/view.php?id=1',{},origin),true);
  for(const path of ['complete.php?id=1','view.php?id=1&id=2','view.php?id=1&courseid=2'])
    assert.equal(C.allowsRequest(origin+'/mod/feedback/'+path,{},origin),false);
  assert.equal(C.allowsRequest(origin+'/mod/feedback/view.php?id=1',{method:'POST'},origin),false);
});

test('Feedback requiere cierre explícito y deduplica eventos idénticos',()=>{
  const open={...event,eventtype:'open',timestart:1000,timesort:1000};
  assert.deepEqual(feedbackWindow([open],origin,'1'),{openAt:1000000,closeAt:null});
  assert.deepEqual(feedbackWindow([open,event,event],origin,'1'),{openAt:1000000,closeAt:2000000});
  assert.deepEqual(feedbackWindow([event,{...event,timestart:3000,timesort:3000}],origin,'1'),{conflict:true});
  assert.deepEqual(feedbackWindow([event,{...event,eventtype:'open'}],origin,'1'),{conflict:true});
  const exported={...event,url:undefined,instance:1,viewurl:origin+'/calendar/view.php?view=day'};
  assert.deepEqual(feedbackWindow([exported],origin,'1'),{openAt:null,closeAt:2000000});
});
test('Feedback rechaza eventos con fechas o destinos no confirmados',()=>{
  const events=[{...event,eventtype:'due'},{...event,timesort:42},{...event,url:'/mod/feedback/view.php?id=1&id=2'},
    {...event,url:'/mod/feedback/complete.php?id=1'},{...event,url:'https://elsewhere.test/mod/feedback/view.php?id=1'},
    {...event,url:'/mod/feedback/view.php?id=2'},{...event,visible:0},
    {...event,url:undefined,instance:2},{...event,instance:1,action:{url:'https://elsewhere.test/mod/feedback/view.php?id=1'}}];
  assert.deepEqual(feedbackWindow(events,origin,'1'),{openAt:null,closeAt:null});
});
test('Feedback distingue disponibilidad, participación y marcas manuales',()=>{
  assert.equal(feedbackCategory('available',1000,999),'proximas');
  assert.equal(feedbackCategory('available',1000,1001),'atrasadas');
  assert.equal(feedbackCategory('available',null,1001),'pendientes');
  assert.equal(feedbackCategory('closed',1000,1001),'sin_verificar');
  assert.equal(feedbackCategory('unknown',null,1001,true),'entregadas');
  assert.equal(feedbackCategory('completed',1000,1001,false),'pendientes');
});

// Solo se reutiliza el soporte sintético, antes de la primera prueba de S2.
// La compuerta queda en OFF incluso si se lee la fuente sin proyectar.
function feedbackFixture(){
  const {readFileSync}=require('node:fs'),{join}=require('node:path');
  const src=readFileSync(join(__dirname,'s2-concurrency.test.cjs'),'utf8');
  const start=src.indexOf('  let contentSrc = releaseEnabled');
  const off=src.indexOf('  assert.equal(releaseEnabled, false);\n  let contentSrc = RAW_CONTENT;');
  const hook=src.indexOf('  if (mutateContent) contentSrc = mutateContent(contentSrc);');
  const end=src.indexOf('function seedAccountStorage(');
  const cut=start>=0?start:off;
  assert.ok(cut>0&&cut<hook&&hook<end);
  const support=src.slice(0,cut)+'  assert.equal(releaseEnabled,false);\n  let contentSrc=RAW_CONTENT;\n'+src.slice(hook,end);
  assert.doesNotMatch(support,/^test\(|releaseEnabled\s*[:=]\s*true\b/m);
  const factory=require('node:vm').compileFunction(support+
    '\nconst parse=parseSyntheticHtml; parseSyntheticHtml=html=>decorate(parse(html),html);'+
    '\nreturn {createClock,createSharedStorage,createLockManager,createTabContext,DEFAULT_ORIGIN};',['require','__dirname','decorate']);
  return factory(require,__dirname,(doc,html)=>{
    const notice=/<div class="alert alert-block">([^<]+)<\/div>/.exec(html);
    if(!notice)return doc;
    const main=doc.querySelector('#region-main'),query=main.querySelectorAll;
    const box={style:{},parentElement:main,matches:s=>s==='.generalbox.boxaligncenter'};
    const alert={style:{},parentElement:box,closest:()=>null,childNodes:[{textContent:notice[1]}]};
    main.querySelectorAll=s=>s==='.alert.alert-block'?[alert]:query(s);
    return doc;
  });
}

test('H-FB-02 OFF distingue acceso recuperado de encuesta comprobada',async()=>{
  const {createClock,createSharedStorage,createLockManager,createTabContext,DEFAULT_ORIGIN}=feedbackFixture();
  const clock=createClock(),id='feedback:55',due=clock.wallMs/1000+86400;
  const monthKey=C.calendarMonths(clock.wallMs).find(m=>!m.historical).key;
  const sharedStorage=createSharedStorage({['ugr2:'+DEFAULT_ORIGIN+':42:presentation']:{schema:1,autoRefreshMinutes:0}});
  const event={id:55,modulename:'feedback',eventtype:'close',name:'Encuesta',instance:55,timestart:due,timesort:due,
    url:DEFAULT_ORIGIN+'/mod/feedback/view.php?id=55',course:{id:7,fullname:'Curso sintético'}};
  let replies=['unknown'];
  const tab=createTabContext({clock,sharedStorage,lockManager:createLockManager(),releaseEnabled:false,
    onCalendar:({year,month})=>({events:year+'-'+month===monthKey?[event]:[]}),
    onActivity:({currentUserId})=>{
      const reply=replies.shift();
      if(reply==='503')return {status:503};
      const notice=reply==='done'?'<div class="generalbox boxaligncenter"><div class="alert alert-block">Usted ya ha entregado esta retroalimentación.</div></div>':'';
      return {body:'<body id="page-mod-feedback-view" class="cmid-55 course-7"><script>{"userId":'+currentUserId+'}</script><main id="region-main">'+notice+'</main></body>'};
    }});
  const hooks=tab.hooks();
  async function read(mode,...next){
    const from=tab.httpLog.length;
    if(mode!=='normal'){
      clock.advance(720000);
      replies=next.slice();
      await hooks.load(mode,mode==='one'?id:undefined);
    }
    await tab.waitIdle();
    assert.equal(replies.length,0);
    if(next.length)assert.equal(tab.httpLog.slice(from).filter(r=>r.path.startsWith('/mod/')).length,next.length);
    const {lastRun:r,activeFailures}=JSON.parse(hooks.ui('#ugr-diagnostics').textContent);
    assert.equal(r.mode,mode);
    const state=hooks.getState(),note=hooks.ui('.ugr-note').textContent;
    return {r,auto:state.auto[id],active:activeFailures.length,note,warning:hooks.manualNotices()[0]};
  }
  function ambiguous({r,active,note,warning}){
    assert.equal(r.observation.ambiguousViews,1);
    assert.equal(r.observation.coverage.attemptedFailed,1);
    assert.equal(r.observation.coverage.verifiedLive,0);
    assert.equal(r.activityErrors,0);
    assert.equal(active,0);
    assert.equal(warning,'');
    assert.equal(r.recovered.feedback,0);
    assert.equal(r.recoveredAfterRetry,0);
    assert.doesNotMatch(note,/Actividad verificada|comprobadas al volver a intentar/);
    assert.match(note,/sin confirmar/i);
  }
  try{
    hooks.ui('#ugr-diagnostic').open=true;
    const first=await read('normal');
    assert.equal(first.auto.feedbackState,'unknown');
    assert.equal(first.auto.done,false);
    const failed=await read('all','503','503');
    assert.equal(failed.active,1);
    assert.equal(failed.r.persistentErrors,1);
    assert.ok(failed.warning);
    const next=await read('one','unknown');
    ambiguous(next);
    ambiguous(first);
    assert.equal(next.auto.t,first.auto.t);
    ambiguous(await read('one','unknown'));
    const retry=await read('all','503','unknown');
    assert.equal(retry.r.retriesAttempted,1);
    ambiguous(retry);
    const done=await read('one','done');
    assert.equal(done.auto.done,true);
    assert.equal(done.r.observation.coverage.verifiedLive,1);
    assert.equal(done.r.recovered.feedback,0);
    const kept=await read('all','503','unknown');
    ambiguous(kept);
    assert.equal(kept.auto.done,true);
    assert.equal(kept.auto.t,done.auto.t);
    const recovered=await read('all','503','done');
    assert.equal(recovered.r.recoveredAfterRetry,1);
    assert.equal(recovered.r.recovered.feedback,1);
    assert.equal(recovered.active,0);
    const repeated=await read('one','done');
    assert.equal(repeated.r.changed,0);
    assert.equal(repeated.r.recovered.feedback,0);
  }finally{tab.cleanup();}
});
