'use strict';
// POST-G31 R2. Suite explícita OFF con reloj, DOM, transporte y almacenamiento sintéticos.
// Conserva el arranque de la lógica, los detectores, el ciclo bajo bloqueo y el render de W.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {createHash}=require('node:crypto');
const {buildMoodleMonth}=require('./moodle-month-helper.cjs');
const C=require('../core.js');
const input=file=>fs.readFileSync(__dirname+'/../'+file,'utf8');
const source=input('content.js'), core=input('core.js');
function cut(start,end){
  const i=source.indexOf(start), j=source.indexOf(end,i+start.length);
  assert(i>=0&&i===source.lastIndexOf(start)&&j>i,start);
  return source.slice(i,j);
}
const logic=cut('(() => {','  const panel=document.createElement(');
assert.match(logic,/const CHOICE_ACADEMIC_RELEASE_ENABLED=false;/);
const program=new vm.Script([
  logic,
  'const {panel,ul,courseSelect,cancelButton,listBody,statusButton,warning,statusBlock,settings}=elements;',
  'const titleInput={},nil=()=>{},displayDateRange=nil,displayTerm=nil,updateAppearance=nil,displayPreferences=nil;',
  cut('  const ui=selector=>panel.querySelector(selector);','  const creditsLink='),
  cut("  let courseSignature='';",'  function displayTitle('),
  cut('  const fmtDiscoveredMoment=','\n'),
  cut('  const fmtDiscoveredClock=','\n'),
  cut('  const termLabel=','\n'),
  cut('  function renderDiscovered(activeCourse',"  panel.addEventListener('click',captureVisit)"),
  'function click(e){',
  cut("    if(e.target.closest('[data-cancel]')){","    if(e.target.closest('[data-discovered-toggle]')){"),
  cut("    const openDiagnostic=e.target.closest('[data-open-diagnostic]", "    if(e.target.closest('[data-reset-title]'))"),
  cut("    const control=e.target.closest('[data-reverify]');","    const toggle=e.target.closest('[data-toggle]')"),
  '}',

  'if(globalThis.watchVisibility){',
  cut("  document.addEventListener('visibilitychange',()=>{","\n  (async()=>{\n    render();"),
  'globalThis.ready='+cut("  (async()=>{\n    render();\n    if(!session.userId){","\n})();"),
  '}',
  'globalThis.api={readCache,render,runPeriodic,schedulePeriodic,anchor:v=>{periodicAnchor=v;},changeManual,assertSession,load,click,stop,request,pending:()=>running,',
  'view(p,tab){preferences=C.presentation({schema:1,autoRefreshMinutes:0,position:"top",...p});state.tab=tab;render();},',
  'dates:{fmtDate,verificationDate,attemptDate,fmtDiscoveredMoment,fmtDiscoveredClock},',
  'resources:()=>[controllers.size,inflight.size,queued.size,Number(!!running),Number(!!discoveredPause)],',
  'snapshot:()=>({metrics,lastRun,lastPeriodicRun,nextPeriodicRun,failures,stamps,diagnosticData,incidents,store:state.store,stopped,error:state.error,preferences,calendarTimes,off:!isAcademicChoiceEnabled()})};',
  '})();'
].join('\n'),{filename:'panel-off.js'});

const origin='https://ficticio.ug.edu.ec', start=Date.UTC(2026,11,12,16), day=86400000;
const account=id=>'ugr2:'+origin+':'+id+':', H=account(42)+'history', V=account(42)+'verification';
const current='2026-12', older='2026-10', pair=[older,current];
const clone=structuredClone;
const hash=obj=>createHash('sha256').update(JSON.stringify(obj)).digest('hex');
const failure=(key,t=start,ext={})=>({type:'failure',key,value:{
  ...C.failureRecord(C.problem('TIMEOUT',{phase:'headers',timeoutMs:15000}),null,t),...ext}});
function event(id,mod='assign',course=id===8?8:7){
  const t=start/1000+86400+id;
  return {id,modulename:mod,component:'mod_'+mod,eventtype:mod==='quiz'?'close':'due',visible:1,
    name:'Trabajo "común" <grupo>',timesort:t,timestart:t,instance:id,url:origin+'/mod/'+mod+'/view.php?id='+id,
    course:{id:course,fullnamedisplay:'Curso ficticio '+course}};
}
function fixture({events=[],old=[],missing=[],changes=[]}={}){
  const h={schema:1,changes:[]}, v={schema:1,calendar:{},records:{}};
  for(const m of C.calendarMonths(start)){
    if(missing.includes(m.key))continue;
    const t=v.calendar[m.key]=start-(old.includes(m.key)?2*day:30000);
    const items=m.key===current?events.map(e=>({...C.item(e,origin),synced:t})):[];
    h.changes.push({type:'month',key:m.key,value:{t,items,activeIds:items.map(it=>it.id)}});
  }
  h.changes.push(...changes);
  return {[H]:h,[V]:v,[account(43)+'history']:{schema:1,changes:[]}};
}
const result=(id,t=start-day*3,done=true)=>({type:'auto',key:'assign:'+id,value:{done,t,source:'moodle'}});
const manual=(id,mod='forum')=>({type:'manual',key:mod+':'+id,value:{participation:'yes',done:true,t:start-1000}});

function page(user,mod='',id=0){
  const node=textContent=>({textContent,closest:()=>null,hasAttribute:()=>false,matches:()=>false,getAttribute:()=>null,querySelector:()=>null,querySelectorAll:()=>[]});
  const main={...node(''),contains:()=>true};
  const review={querySelectorAll:s=>s==='tr'?[{querySelector:q=>node(q==='th'?'Estado':'Finalizado')}]:[]};
  const submitted=id<=70||id>80;
  const signal=submitted?'submissionstatussubmitted':'submissionstatusnew';
  return {hidden:false,referrer:'',body:{id:mod?'page-mod-'+mod+'-view':'page-my-index',classList:mod?['cmid-'+id]:[]},
    getElementById:()=>null,querySelector:s=>mod==='quiz'&&s.includes('#region-main')?main:null,
    querySelectorAll(s){
      if(s==='script:not([src])')return [{textContent:JSON.stringify({userid:user(),sesskey:'ficticia'})}];
      if(mod==='quiz'&&s==='#region-main')return [main];
      if(mod==='quiz'&&s==='table.quizreviewsummary')return [review];
      if(mod==='assign'&&s.startsWith('.submissionstatussubmitted,'))return [{...node(submitted?'Enviado para calificar':'Sin entrega'),classList:{contains:v=>v===signal}}];
      return [];
    }};
}
function panelDOM(document){
  const bySelector=new Map();
  const element=()=>({textContent:'',dataset:{},classList:{toggle(){}},attributes:new Map(),
    setAttribute(k,v){this.attributes.set(k,String(v));},removeAttribute(k){this.attributes.delete(k);},
    getAttribute(k){return this.attributes.get(k)??null;},addEventListener(type,cb){this[type]=cb;},
    querySelector(s){return s==='span'?(this.label??={}):ui(s);},querySelectorAll:()=>[],before(){},after(){},append(child){child.parentElement=this;},contains:()=>false,
    focus(){document.activeElement=this;}});
  function ui(s){if(!bySelector.has(s))bySelector.set(s,element());return bySelector.get(s);}
  const elements=Object.fromEntries('panel ul courseSelect cancelButton listBody statusButton warning statusBlock settings'.split(' ').map(k=>[k,element()]));
  bySelector.set('[data-list-body]',elements.listBody);
  const tabs=C.categories.map(id=>{
    const button=ui(`[data-tab="${id}"]`);
    button.dataset.tab=id;button.id='ugr-tab-'+id;
    button.closest=s=>s==='[data-tab]'?button:null;
    return button;
  });
  ui('.ugr-tabs').contains=el=>tabs.includes(el);
  const list=elements.ul.children=[];
  elements.ul.insertBefore=(n,b)=>{
    if(list.includes(n))n.remove();
    list.splice(b?list.indexOf(b):list.length,0,n);
  };
  document.createElement=tag=>tag!=='template'?element():{set innerHTML(html){
    const button=element(),id=html.match(/data-reverify="([^"]+)"/)?.[1];
    button.dataset.reverify=id;
    const row={...element(),html,button,querySelector:s=>s==='[data-reverify]'&&id?button:null,
      contains:el=>el===button,remove(){if(document.activeElement===button)document.activeElement=null;list.splice(list.indexOf(row),1);},
      replaceWith(n){const i=list.indexOf(row);row.remove();list.splice(i,0,n);}};
    this.content={firstElementChild:row};
  }};
  return {elements,ui,list};
}
function tab(db,{user=42,at=start,events=[],timeout=()=>false,afterPlanMs=0,failWrite=false,reply,monotonic,clock,lockPool,zone,controller=AbortController}={}){
  let now=at,identity=user,nextRead,copy,alarm;
  const log={requests:[],storage:[],timers:[],violations:[],active:new Set(),formats:0,rebuilds:0},seen=new Map();
  const doc=page(()=>identity),document=clock?Object.assign(new EventTarget(),doc):doc;
  const {elements,ui,list}=panelDOM(document);
  const guard=(ok,why)=>{if(!ok){log.violations.push(why);throw Error(why);}};
  const local={
    async getKeys(){log.storage.push('keys');return Object.keys(db);},
    async get(keys){
      if(clock&&typeof keys==='string')keys=[keys];
      guard(keys.every(k=>k.startsWith(account(user))),'lectura ajena');
      log.storage.push('get');
      const data=clone(Object.fromEntries(keys.filter(k=>Object.hasOwn(db,k)).map(k=>[k,db[k]])));
      if(nextRead){const pause=nextRead;nextRead=null;await pause();}
      return data;
    },
    async set(data){
      guard(Object.keys(data).every(k=>k===account(user)+'history'||k===account(user)+'verification'),'escritura ajena');
      if(failWrite)throw Error('almacenamiento no disponible');
      if(clock&&Object.hasOwn(data,V))clock.writes.push(data[V].lastPeriodicRun??null);
      log.storage.push('set');Object.assign(db,clone(data));
    }
  };
  const locks={query:async()=>lockPool?lockPool.query():({held:[]}),async request(name,options,fn){
    guard([account(user),'campus-ug-revamp:'+user,'campus-ug-revamp:'+user+':manual'].includes(name),'lock ajeno');
    return lockPool?lockPool.request(name,options,fn):(fn||options)({name});
  }};
  class Clock extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
  class DOMParser{parseFromString(body){
    const [,mod,id]=body.split(' ');
    return page(()=>user,mod,Number(id));
  }}
  const env=vm.createContext({elements,document,DOMParser,Date:Clock,location:{origin},chrome:{storage:{local}},
    navigator:{onLine:true,locks,clipboard:{async writeText(data){copy=data;}}},
    performance:{timeOrigin:at,now:()=>monotonic?monotonic():now-at,getEntriesByType:()=>[]},AbortController:controller,URL,URLSearchParams,TextEncoder,structuredClone,
    sessionStorage:{getItem:()=>null},clearInterval(){},clearTimeout(k){log.active.delete(k);},setTimeout(fn,ms){log.timers.push(ms);alarm=fn;log.active.add(log.timers.length);return log.timers.length;},
    async fetch(url,opts){
      guard(C.allowsRequest(url,opts,origin)&&opts.credentials==='same-origin'&&opts.redirect==='manual','ruta');
      let id,body;
      const {pathname,searchParams}=new URL(url);
      if(opts.method==='POST'){
        const {year,month}=JSON.parse(opts.body)[0].args;
        id=year+'-'+month;
        body=JSON.stringify([{data:buildMoodleMonth(year,month,id===current?events:[],{defaultDay:13})}]);
      }else if(pathname==='/my/'){id='session';body='<main>';}
      else{
        const mod=pathname.split('/')[2],cmid=Number(searchParams.get('id'));
        guard(['assign','quiz'].includes(mod)&&cmid>0,'módulo inesperado');
        id=mod+':'+cmid;body='<main> '+mod+' '+cmid;
      }
      log.requests.push(id);
      seen.set(id,(seen.get(id)||0)+1);
      if(reply){
        const fire=alarm;
        const action=reply({network:()=>vm.runInContext("new TypeError('transporte local interrumpido')",env),id,n:seen.get(id),body,fire,signal:opts.signal,move:v=>{now=v;}});
        if(action)return action;
      }
      if(timeout(id,seen.get(id))){alarm();guard(opts.signal.aborted,'alarma ajena');throw Error('cabeceras');}
      return {status:200,ok:true,redirected:false,headers:{get:()=>null},async text(){return body;}};
    }
  },{codeGeneration:{strings:false,wasm:false}});
  // Solo el contexto sintético cambia de zona. No se toca la configuración del host.
  if(zone)env.Intl={DateTimeFormat:class extends Intl.DateTimeFormat{
    constructor(locale,opt){super(locale,{...opt,timeZone:opt?.timeZone??zone.value});log.formats++;}
  }};
  if(clock)clock.install(env,document);
  vm.runInContext(core,env,{timeout:2000});
  if(afterPlanMs){
    // Solo avanza el reloj simulado una vez tomada la decisión real.
    const plan=env.UGCore.planRefresh;
    env.UGCore.planRefresh=(...args)=>{const value=plan(...args);now+=afterPlanMs;return value;};
  }
  program.runInContext(env,{timeout:2000});
  const a=env.api;
  const view=(p={},category='entregadas')=>a.view(p,category);
  const click=(s,control={})=>a.click({target:{closest:q=>s===q?control:null}});
  const data=()=>{
    assert.deepEqual(log.violations,[]);
    const d=clone(a.snapshot());
    assert(d.off);assert(!d.error||d.stopped,d.error);return d;
  };
  return {log,document,ui,data,view,list,click,api:a,ready:env.ready,row:id=>list.find(r=>r.dataset.id===id),now:t=>{now=t;},
    switchUser(){identity=43;assert.throws(a.assertSession);},
    replaceIdentity(){identity=43;},
    async init(){await a.readCache();view();},
    async run(trigger='visible'){await a.load('normal',undefined,now,trigger);return data().lastRun;},
    async one(row){click('[data-reverify]',row.button);await a.pending();return data().lastRun;},
    async oldRead(){
      const entered=Promise.withResolvers(),release=Promise.withResolvers();
      nextRead=()=>{entered.resolve();return release.promise;};
      const pending=a.readCache();await entered.promise;
      return async()=>{release.resolve();await pending;a.render();};
    },
    diagnostic(){
      const detail=ui('#ugr-diagnostic');
      click('[data-open-diagnostic], [data-show-diagnostic]');detail.toggle();
      const text=ui('#ugr-diagnostics').textContent;
      click('[data-copy-diagnostic]');assert.equal(copy,text);
      detail.open=false;detail.toggle();assert.equal(ui('#ugr-diagnostics').textContent,'');
      return JSON.parse(copy);
    },
    get notice(){return ui('.ugr-error').textContent;},get summary(){return ui('[data-diagnostic-summary]').textContent;}
  };
}

const activity='assign:7',other='assign:8';
function previous(count=2,unknown=false,more=[]){
  const events=[event(7),event(8),event(90,'forum')];
  const changes=[result(7),result(8,start-5000),manual(90),failure('forum:90')];
  if(count)changes.push(failure(activity));
  if(count===2)changes.push(failure(other));
  if(unknown){events.push(event(9));changes.push(failure('assign:9'));}
  return fixture({events,changes:[...changes,...more]});
}
function proof(name,t,db){
  const {requests,storage,timers}=t.log;
  console.log('OFF',name,requests.length,storage.length,timers.length,hash([t.log,db,t.data().store,t.data().diagnosticData]));
}
test('80 iniciales, 8 TIMEOUT, 6 recuperaciones y 2 diferidas. Cuatro fallos independientes',async()=>{
  const events=Array.from({length:110},(_,i)=>event(i+1,i===0||i>=8&&i<26?'quiz':i>=96?'forum':'assign'));
  const old=C.calendarMonths(start).map(m=>m.key);
  const changes=[result(7),result(8),...[81,82,83].map(i=>result(i,start-5000)),
    ...Array.from({length:25},(_,i)=>manual(84+i,i<13?'assign':'forum'))];
  const db=fixture({events,old,changes});
  const t=tab(db,{events,timeout:(k,n)=>n===1&&(pair.includes(k)||k==='quiz:1'||/^assign:[2-8]$/.test(k))});
  await t.init();
  const a=await t.run('startup');
  const counts=r=>[r.calendarRequested,r.calendarErrors,r.calendarWaiting,r.calendarReused,r.initialChecked,r.initialErrors,
    r.retriesAttempted,r.recoveredAfterRetry,r.recoveryDeferred,r.observation.activityAttempts,r.observation.validViews];
  assert.deepEqual(counts(a),[6,2,0,0,80,8,6,6,2,86,78]);
  assert.equal(a.retryConcurrency,1);
  assert.equal(a.detected,96);assert.equal(a.unknownClose,77);
  assert.equal(a.observation.transport.calendar.success,4);
  assert.equal(a.observation.transport.activity.sent,86);
  assert.equal(a.observation.transport.activity.failed,8);
  assert.equal(a.observation.transport.activity.success,78);
  const firstSummary=t.summary;
  assert.deepEqual(a.observation.coverage,{verifiedLive:78,attemptedFailed:2,cachedFresh:3,cachedDeferred:0,waitingBackoff:0,manualOnly:27,outOfCoverage:0});
  const diag=t.data().diagnosticData;
  assert.equal(diag.activeFailures.length,4);
  assert(diag.activeFailures.every(f=>f.code==='TIMEOUT'&&f.details.phase==='headers'&&f.attempts===1));
  assert.equal(diag.recentIncidents.length,10);
  assert.equal(diag.effective.completed.staleAutomatic,2);
  assert.equal(diag.effective.completed.manual,25);
  assert.equal(diag.effective.manualPending,2);
  assert.equal(diag.effective.completed.automatic,71);
  assert.equal(diag.effective.unknown,0);
  assert.equal(t.log.requests.filter(k=>k==='quiz:1').length,2);
  assert.equal(new Set(t.log.requests.filter(k=>k.includes(':'))).size,80);
  t.now(start+10000);
  await t.api.changeManual('forum:109','yes',true);
  assert.equal(t.data().diagnosticData.effective.completed.manual,26);
  assert.equal(Object.keys(t.data().failures).length,4);
  const b=await t.run();
  assert.deepEqual(counts(b),[0,0,2,4,0,0,0,0,0,0,0]);
  assert.equal(b.observation.coverage.waitingBackoff,2);
  assert.equal(b.observation.coverage.cachedFresh,81);
  assert.equal(t.data().diagnosticData.activeFailures.length,4);
  assert.equal(t.data().incidents.length,10);
  proof('110',t,db);
  assert.equal(t.data().diagnosticData.effective.manualPending,1);
  assert.match(firstSummary,/80 iniciales.*6 reintentos.*6 recuperaciones/);
  assert.match(firstSummary,/unknownClose/);
  assert.match(t.summary,/0 iniciales.*2 meses en espera/);
});

test('sin fallos de actividad y sin resultado previo. El foro histórico no entra en el aviso',async()=>{
  const t=tab(previous(0));await t.init();
  assert.equal(t.notice,'');
  const u=tab(previous(0,true));await u.init();u.view({},'desconocidas');
  assert.equal(u.data().diagnosticData.effective.unknown,1);
  assert.equal(u.notice,'1 actividad sigue sin comprobarse.');
  assert.doesNotMatch(u.row('assign:9').html,/Verificado el|Entregada según Moodle/);
});
test('singular y mezcla. Contadores de entrega independientes de Sin verificar',async()=>{
  const t=tab(previous(1));await t.init();
  assert.equal(t.data().diagnosticData.effective.unknown,0);
  assert.equal(t.data().diagnosticData.effective.completed.staleAutomatic,1);
  assert.match(t.notice,/volver a comprobar 1 tarea\./);
  assert.match(t.notice,/Entregadas/);
  const u=tab(previous(1,true));await u.init();
  assert.match(u.notice,/volver a comprobar 1 tarea\./);
  assert.match(u.notice,/1 actividad sigue sin comprobarse\./);
  assert.equal(u.data().diagnosticData.effective.unknown,1);
  assert.equal(u.data().diagnosticData.effective.completed.staleAutomatic,1);
});
test('plural, homónimas y orientación solo hacia una vista alcanzable',async()=>{
  const t=tab(previous());await t.init();t.view({},'proximas');
  assert.equal(t.ui('[data-tab="desconocidas"]').querySelector('span').textContent,0);
  assert.match(t.notice,/volver a comprobar 2 tareas\./);
  assert.match(t.notice,/Conservamos.*Entregadas/);
  for(const p of [{course:'7'},{activityTypes:['forum']},{dateRange:{from:'2027-01-01'}},
    {visibleTabs:['proximas']},{mode:'custom',categories:['proximas']}]){
    t.view(p);
    assert.doesNotMatch(t.notice,/en Entregadas/);
    assert.match(t.notice,/Todos los cursos|Personalizar|filtros/);
    if(p.course){assert.equal(t.list.length,2);assert.equal(t.data().diagnosticData.effective.completed.staleAutomatic,1);}
    assert.equal(t.data().preferences.course,p.course||'all');
  }
  t.view({mode:'custom',categories:['entregadas']});
  assert.match(t.notice,/en la lista/);
  assert.doesNotMatch(t.notice,/en Entregadas/);
});
test('teclado, marca válida, ocultación de fechas y reverificación individual sin confundir homónimas',async()=>{
  const db=previous();db[V].records[activity]={t:start-day,stateAt:start-day*3,observedAt:start};
  const t=tab(db,{at:start+1});await t.init();
  const row=t.row(activity);
  assert.match(row.html,/Entregada según Moodle · Pendiente de volver a comprobar · Verificado el 11\/12\/2026/);
  assert.match(row.html,/aria-label="Comprobar esta actividad[^"]*Curso ficticio 7[^"]*fila \d+/);
  assert.match(t.row(other).html,/aria-label="Comprobar esta actividad[^"]*Curso ficticio 8/);
  assert.match(row.html,/title="Comprobar esta actividad"/);
  assert.match(row.html,/Usa «Comprobar esta actividad» \(⟳\)/);
  assert.doesNotMatch(row.html,/<grupo>/);
  row.button.focus();t.view({position:'hidden'});
  assert.equal(t.document.activeElement,t.row(activity).button);
  assert.doesNotMatch(t.row(activity).html,/Verificado el/);
  assert.match(t.row(activity).html,/Mostrar estado/);
  assert.equal(t.ui('[data-minimal-warning]').textContent,t.notice);
  const run=await t.one(t.row(activity));
  assert.equal(run.mode,'one');assert.equal(run.checked,1);
  assert.deepEqual(t.log.requests.filter(k=>k!=='session'),[activity]);
  assert(!t.data().failures[activity]);assert(t.data().failures[other]);
  assert.match(t.notice,/volver a comprobar 1 tarea\./);
  assert.equal(t.document.activeElement,t.row(activity).button);
});
test('apertura, reapertura y copia conservan el informe y no producen efectos adicionales',async()=>{
  const db=previous(2,true,pair.map(m=>failure('calendar:'+m)));
  const t=tab(db);await t.init();
  const baseline=clone([t.log,db,t.data().store]);
  const a=t.diagnostic();t.view({position:'hidden'});const b=t.diagnostic();
  assert.deepEqual(a,b);
  assert.equal(a.activeFailures.length,5);
  assert.equal(a.historicalForumFailures.length,1);
  assert.equal(a.effective.manualPending,0);
  assert.equal(a.effective.completed.manual,1);
  assert.doesNotMatch(JSON.stringify(a),/Trabajo|Curso ficticio|ficticio\.ug|assign:|2026-10|2026-12|calendar:|sesskey|userid|Verificado el/);
  assert.deepEqual([t.log,db,t.data().store],baseline);
  proof('copia',t,db);
});
test('antes, igualdad y después del plazo. El cero del diagnóstico no es un envío',async()=>{
  for(const dt of [-1,0,1]){
    const db=previous(1),t=tab(db,{at:start+120000+dt});await t.init();
    assert.equal(t.data().diagnosticData.activeFailures[0].retryInMinutes,dt<0?1:0);
    assert.equal(t.log.requests.length,0);
    const run=await t.run();
    assert.equal(run.initialChecked,dt<0?0:1);
    assert.equal(t.log.requests.filter(k=>k===activity).length,dt<0?0:1);
    assert.equal(Boolean(t.data().failures[activity]),dt<0);
    proof('plazo'+dt,t,db);
  }
});
test('aplazamiento, elegibilidad y recuperación agotada conservan la entrega confirmada',async()=>{
  const db=previous(1),t=tab(db,{timeout:k=>k===activity});await t.init();
  t.view({autoRefreshMinutes:10});assert.equal(t.notice,'');
  assert.match(t.row(activity).html,/Espera activa/);
  t.now(start+120000);t.api.render();
  assert.match(t.row(activity).html,/Espera cumplida/);
  const run=await t.run();
  assert.equal(run.persistentErrors,1);
  assert(t.data().failures[activity].recoveryFailed);
  assert.equal(t.data().store.auto[activity].t,start-day*3);
  assert.match(t.row(activity).html,/Recuperación agotada/);
  assert.match(t.row(activity).html,/Pendiente de volver a comprobar/);
  assert.match(t.notice,/volver a comprobar 1 tarea/);
});
test('dos meses reutilizados conservan el fallo. Un mes fuera de ventana no entra en el aviso',async()=>{
  const db=fixture({changes:[...pair,'2025-12'].map(m=>failure('calendar:'+m,start-130000))});
  const t=tab(db);await t.init();const r=await t.run();
  assert.equal(r.calendarRequested,0);assert.equal(r.calendarReused,6);
  assert.equal(t.data().diagnosticData.activeFailures.length,3);
  assert.deepEqual(t.log.requests,['session']);
  proof('reutilizar',t,db);
  assert.match(t.notice,/octubre de 2026/i);assert.match(t.notice,/diciembre de 2026/i);
  assert.match(t.summary,/copia vigente/);assert.doesNotMatch(t.notice,/2025/);
  assert.match(t.summary,/fuera de la ventana/);
  assert.doesNotMatch(t.notice,/tareas|Entregadas/);
});
test('mes anterior vencido, reciente sin copia, silencio por política y sello sin respaldo',async()=>{
  const db=fixture({old:[older],missing:[current],changes:pair.map(m=>failure('calendar:'+m))});
  const t=tab(db);await t.init();t.view({autoRefreshMinutes:10});
  const r=await t.run();
  assert.equal(r.calendarWaiting,2);assert.equal(r.calendarReused,4);
  assert.match(t.notice,/octubre de 2026/i);
  assert.doesNotMatch(t.notice,/diciembre de 2026/i);
  assert.match(t.summary,/octubre de 2026.*copia vencida/i);
  assert.match(t.summary,/diciembre de 2026.*sin copia/i);
  assert.match(t.summary,/espera activa/i);
  db[V].calendar[older]=start-1;
  await t.api.readCache();t.api.render();
  assert.equal(t.data().calendarTimes[older],0);
  assert.match(t.summary,/sin sello válido/);
});
test('lectura antigua y renovación de dos meses en otra pestaña. Se conservan solo los dos fallos de tareas',async()=>{
  const db=fixture({old:pair,changes:[...pair.map(m=>failure('calendar:'+m,start-130000)),failure(activity),failure(other)],
    events:[event(7),event(8)]});
  const t=tab(db);await t.init();
  const finishOld=await t.oldRead();
  const fresh=tab(db,{at:start+1,events:[event(7),event(8)]});await fresh.init();
  const a=await fresh.run('startup');
  assert.equal(a.calendarRequested,2);assert.equal(a.calendarErrors,0);
  assert.equal(a.initialChecked,0);
  t.now(start+2);await t.api.readCache();await finishOld();
  assert.deepEqual(Object.keys(t.data().failures),[activity,other]);
  const b=await t.run();
  assert.equal(b.calendarReused,6);assert.equal(b.calendarRequested,0);
  assert.equal(b.observation.coverage.waitingBackoff,2);
  assert.deepEqual(t.log.requests,['session']);
  assert.doesNotMatch(t.notice,/calendario/i);
  assert(!t.data().incidents.length);
  proof('otra-pestana',t,db);
});
test('éxito parcial al vencer, sin resurrección por incidentes ni fugas al cambiar de cuenta',async()=>{
  const db=fixture({old:pair});
  const t=tab(db,{timeout:(k,n)=>pair.includes(k)&&(n===1||k===older)});
  await t.init();await t.run('startup');t.now(start+120000);
  const b=await t.run();
  assert.equal(b.calendarRequested,2);assert.equal(b.calendarErrors,1);
  assert.equal(t.data().incidents.length,3);
  assert.deepEqual(Object.keys(t.data().failures),['calendar:'+older]);
  t.switchUser();
  assert(t.data().stopped);assert.deepEqual(t.data().incidents,[]);
  assert.doesNotMatch(t.notice+t.summary,/octubre|diciembre|2026/);
  const next=tab(db,{user:43,at:start+120001});await next.init();
  assert.deepEqual(next.diagnostic().activeFailures,[]);
  assert.equal(next.notice,'');
});
test('copia tras expirar un plazo, sin envío ni renovación del sello al reabrir',async()=>{
  const db=previous(1),t=tab(db,{at:start+119999});await t.init();
  assert.equal(t.diagnostic().activeFailures[0].retryInMinutes,1);
  const before=clone([t.log,db]);
  t.now(start+120000);
  assert.equal(t.diagnostic().activeFailures[0].retryInMinutes,0);
  assert.deepEqual([t.log,db],before);
  assert.match(t.row(activity).html,/Espera cumplida/);
});
test('la lista limitada oculta la entrega y el foco sigue a la misma fila, sin robarlo al filtro',async()=>{
  const events=Array.from({length:8},(_,i)=>event(i+1,'assign',7));
  const db=fixture({events,changes:[...events.map(e=>result(e.id)),failure('assign:1'),failure('assign:2')]});
  const t=tab(db);await t.init();t.view({limit:5});
  assert(!t.row('assign:1'));assert.doesNotMatch(t.notice,/en Entregadas/);assert.match(t.notice,/Sin límite/);
  t.view({limit:null});assert.match(t.notice,/en Entregadas/);
  assert.match(t.row('assign:1').html,/fila 8/);assert.match(t.row('assign:2').html,/fila 7/);
  const filter=t.ui('[data-course]');filter.focus();t.view({course:'7',position:'hidden'});
  assert.equal(t.document.activeElement,filter);
});
test('solo aviso neutro para datos aplazados. La decisión manual y el foro no son envíos de Moodle',async()=>{
  const t=tab(previous(1,false,[failure('calendar:'+current)]));await t.init();
  t.view({position:'hidden',autoRefreshMinutes:10},'proximas');
  assert.equal(t.notice,'');
  const text=t.ui('[data-coverage-summary]').textContent;
  assert.match(text,/Pendiente de volver a comprobar.*Entregadas/);
  assert.match(text,/diciembre de 2026/);
  const m=tab(fixture({events:[event(7),event(90,'forum')],changes:[manual(7,'assign'),failure(activity),manual(90),failure('forum:90')]}));
  await m.init();
  assert.equal(m.data().diagnosticData.effective.completed.manual,2);
  assert.doesNotMatch(m.notice,/entrega registrada|confirmación anterior/);
  assert.doesNotMatch(m.row('forum:90').html,/data-reverify|Espera activa/);
});
test('un fallo con fecha futura se descarta al leer sin borrar su registro ni inventar recuperación',async()=>{
  const db=fixture({changes:[failure('calendar:'+older,start+10),failure('calendar:'+current)]});
  const t=tab(db);await t.init();
  assert.deepEqual(Object.keys(t.data().failures),['calendar:'+current]);
  t.now(start+11);await t.api.readCache();t.api.render();
  assert.equal(Object.keys(t.data().failures).length,2);
  assert.deepEqual(t.log.requests,[]);assert(!t.log.storage.includes('set'));
  proof('reloj',t,db);
});
test('una sola acción falla y conserva la fecha y la nota. Un éxito posterior solo resuelve su actividad',async()=>{
  const db=previous();db[V].records[activity]={t:start-day,stateAt:start-day*3,grade:'0,00/10,00',gradeAt:start-2*day};
  const t=tab(db,{at:start+100,timeout:(k,n)=>k===activity&&n===1});await t.init();
  const first=await t.one(t.row(activity));
  assert.equal(first.activityErrors,1);assert.equal(first.retriesAttempted,0);
  assert.equal(t.data().stamps[activity].gradeAt,start-2*day);
  assert.match(t.row(activity).html,/Verificado el 11\/12\/2026/);
  assert.match(t.row(activity).html,/Última calificación confirmada/);
  t.now(start+200);
  const next=await t.one(t.row(activity));
  assert.equal(next.activityErrors,0);assert(!t.data().failures[activity]);assert(t.data().failures[other]);
  assert.deepEqual(t.log.requests.filter(k=>k!=='session'),[activity,activity]);
  assert.equal(t.data().incidents.length,1);
  proof('accion',t,db);
});

// P1b/P1c. El calendario ya era conocido cuando se leyó el resultado académico.
async function recentPanel({count=5,age=120000,since=0,timeout,more=[],afterPlanMs=0}={}){
  const events=Array.from({length:count},(_,i)=>event(i+1));
  const db=fixture({events,old:[current],changes:[...events.map(e=>result(e.id,start-age)),...more]});
  if(since)db[V].lastRefreshBatchAt=start-since;
  const t=tab(db,{events,timeout,afterPlanMs});
  await t.init();
  const refresh=async()=>{await t.api.load('refresh',undefined,start);return t.data().lastRun;};
  return {t,db,refresh,text:()=>t.ui('[data-coverage-summary]').textContent,
    reads:()=>t.log.requests.filter(k=>k.startsWith('assign:'))};
}
test('Actualizar explica el cupo y mantiene las lecturas y el diagnóstico al cambiar de vista',async()=>{
  const {t,refresh,text,reads}=await recentPanel({count:4});
  const a=await refresh();
  assert.deepEqual(reads(),['assign:1','assign:2','assign:3']);
  assert.equal(a.refreshDeferred,1);
  const before=clone(t.log), prior=text();
  for(const position of ['hidden','top','bottom']){
    t.view({position});
    assert.equal(text(),prior);
    assert.match(text(),/1 aplazada por el límite de esta actualización/);
    assert.doesNotMatch(text(),/intervalo|incidencia/);
  }
  assert.match(t.ui('.ugr-note').textContent,/1 verificación anticipada pendiente\b/);
  assert.equal(t.diagnostic().lastRun.observation.batchDeferred,1);
  assert.deepEqual(t.log.requests,before.requests);
  assert.deepEqual(t.log.storage,before.storage);
});
test('Actualizar a los 15 s conserva el motivo del intervalo y no promete una hora de reintento',async()=>{
  const {refresh,text,reads}=await recentPanel({since:15000});
  const a=await refresh();
  assert.deepEqual(reads(),[]);
  assert.equal(a.observation.cooldownDeferred,5);
  assert.match(text(),/5 aplazadas por el intervalo de 60 s entre revisiones anticipadas/);
  assert.doesNotMatch(text(),/límite|incidencia|faltan|reintentar/i);
});
test('El reloj cruza el minuto después de decidir el cupo. El diagnóstico usa el instante del plan',async()=>{
  const {refresh,text,reads}=await recentPanel({since:59999,afterPlanMs:2});
  const a=await refresh();
  assert.deepEqual(reads(),[]);
  assert.deepEqual([a.observation.cooldownDeferred,a.observation.batchDeferred],[5,0]);
  assert.match(text(),/5 aplazadas por el intervalo/);
});
test('Al minuto exacto se recuperan tres plazas y se muestra solo el límite aplicable',async()=>{
  const {refresh,text,reads}=await recentPanel({since:60000});
  const a=await refresh();
  assert.equal(reads().length,3);
  assert.deepEqual([a.observation.cooldownDeferred,a.observation.batchDeferred],[0,2]);
  assert.match(text(),/2 aplazadas por el límite de esta actualización/);
  assert.doesNotMatch(text(),/intervalo/);
});
test('Una incidencia de calendario puede coexistir con el límite sin duplicar actividades',async()=>{
  const {refresh,text,reads}=await recentPanel({count:4,timeout:k=>k===current});
  const a=await refresh();
  assert.deepEqual(reads(),[]);
  assert.equal(a.refreshDeferred,4);
  assert.equal(a.observation.courtesyDeferred,3);
  assert.match(text(),/1 aplazada por el límite de esta actualización · 3 aplazadas por una incidencia al consultar Moodle/);
  assert.doesNotMatch(text(),/4 aplazadas|intervalo/);
});
test('Separa el error en espera del cupo y respeta declaraciones y cuentas',async()=>{
  const {db,t,refresh,text,reads}=await recentPanel({count:6,more:[failure('assign:5'),manual(6,'assign')]});
  const otherKey=account(43)+'history', original=clone(db[otherKey]);
  const a=await refresh(), g=a.observation.coverage;
  assert.deepEqual([g.cachedDeferred,g.waitingBackoff,g.manualOnly],[1,1,1]);
  assert.equal(reads().length,3);
  assert.deepEqual(db[otherKey],original);
  assert.match(text(),/1 aplazada por el límite de esta actualización · 1 en espera de recuperación/);
  assert.doesNotMatch(text(),/2 aplazadas/);
  t.switchUser();
  assert.doesNotMatch(text(),/aplazada|intervalo|límite/);
});
test('Sin adelantos elegibles no se muestra un motivo. Una nueva revisión retira el anterior',async()=>{
  const fresh=await recentPanel({age:30000});
  await fresh.refresh();
  assert.deepEqual(fresh.reads(),[]);
  assert.doesNotMatch(fresh.text(),/aplazada|intervalo|límite/);
  const {t,refresh,text}=await recentPanel();
  await refresh();assert.match(text(),/2 aplazadas/);
  await t.run();assert.doesNotMatch(text(),/aplazada|intervalo|límite/);
});

// El desglose del último ciclo es local. El estado actual de los fallos se comprueba aparte.
const detail=t=>t.summary.split(' Por mes · ')[1]?.split('. ')[0]||'';
test('F5 y Actualizar distinguen las copias de cada mes, en orden incluso al cambiar de año',async()=>{
  const t=tab(fixture());await t.init();
  const a=await t.run('startup');
  assert.equal(a.calendarReused,6);
  assert.equal(detail(t).match(/copia guardada/g)?.length,6);
  await t.api.load('refresh',undefined,start);
  const b=t.data().lastRun;
  assert.deepEqual([b.calendarReused,b.calendarRequested,b.calendarShared],[3,3,0]);
  assert.deepEqual(t.log.requests,['session','session','2026-12','2027-1','2027-2']);
  assert.equal(detail(t).split(' · ').length,6);
  assert.match(detail(t),/septiembre de 2026 .*noviembre de 2026 \(copia guardada\).*diciembre de 2026 \(actualizado\).*enero de 2027 .*febrero de 2027 \(actualizado\)/);
});

test('Una copia reutilizada tras la espera conserva el fallo y nunca acredita recuperación',async()=>{
  const t=tab(fixture({changes:pair.map(m=>failure('calendar:'+m,start-130000))}));
  await t.init();await t.run();
  assert.match(detail(t),/octubre de 2026 \(copia guardada\).*diciembre de 2026 \(copia guardada\)/);
  assert.doesNotMatch(detail(t),/recuperado|actualizado/);
  assert.equal(t.diagnostic().activeFailures.length,2);
  assert.deepEqual(t.log.requests,['session']);
});

test('El ciclo separa espera, fallo y recuperación parcial confirmada sin trasladarlos a otra cuenta',async()=>{
  const t=tab(fixture({old:pair}),{timeout:(id,n)=>pair.includes(id)&&(n===1||id===older)});
  await t.init();await t.run('startup');
  assert.equal(detail(t).match(/consulta fallida/g)?.length,2);
  t.now(start+119999);await t.run();
  assert.equal(detail(t).match(/en espera/g)?.length,2);
  assert.equal(t.log.requests.length,4);
  t.now(start+120000);await t.run();
  assert.match(detail(t),/octubre de 2026 \(consulta fallida\).*diciembre de 2026 \(recuperado\)/);
  assert.deepEqual(Object.keys(t.data().failures),['calendar:'+older]);
  t.switchUser();
  assert.doesNotMatch(t.summary,/Por mes|octubre|diciembre|recuperado/);
});

test('Actualizar distingue meses compartidos de la reutilización completa del resultado',async()=>{
  const db=fixture();
  db[V].calendarRefreshes={[current]:start};
  const t=tab(db);await t.init();
  await t.api.load('refresh',undefined,start-1);
  assert.equal(t.data().lastRun.calendarShared,1);
  assert.match(detail(t),/diciembre de 2026 \(copia compartida\).*enero de 2027 \(actualizado\)/);
  const otherTab=tab(db,{at:start+1});await otherTab.init();
  await otherTab.api.load('refresh',undefined,start-1);
  assert.equal(otherTab.data().lastRun.observation.session,'shared_valid');
  assert.deepEqual(otherTab.log.requests,[]);
  assert.equal(detail(otherTab),'');
  assert.match(otherTab.summary,/Resultado compartido.*sin consultas de calendario en esta pestaña/);
});

test('La copia del diagnóstico queda agregada y los filtros no originan lecturas ni escrituras',async()=>{
  const db=fixture(),t=tab(db);await t.init();await t.run();
  const text=detail(t),prev=clone({db,log:t.log});assert.ok(text);
  const a=t.diagnostic();t.view({mode:'custom',position:'hidden'});const b=t.diagnostic();
  assert.equal(detail(t),text);
  assert.deepEqual(a.lastRun,b.lastRun);
  assert.doesNotMatch(JSON.stringify(b),/Por mes|2026-12|2027-1|septiembre|copia guardada|actualizado|calendar:/i);
  assert.deepEqual({db,log:t.log},prev);
});

test('Una respuesta válida con fallo de guardado deja la recuperación sin confirmar',async()=>{
  const db=fixture({old:[older],changes:[failure('calendar:'+older,start-130000)]});
  const t=tab(db,{failWrite:true});await t.init();
  const prev=clone(db);
  await t.api.load('normal',undefined,start,'startup');
  const currentState=t.api.snapshot();
  assert.ok(currentState.lastRun.persistFailed);
  assert.ok(currentState.failures['calendar:'+older]);
  assert.match(detail(t),/octubre de 2026 \(sin confirmar\)/);
  assert.doesNotMatch(detail(t),/recuperado|actualizado/);
  assert.deepEqual(db,prev);
  assert.deepEqual(t.log.violations,[]);
});

test('La verificación de una sola fila sustituye el detalle mensual anterior',async()=>{
  const t=tab(previous(0));await t.init();await t.run();
  assert.ok(detail(t));
  const r=await t.one(t.row(activity));
  assert.equal(r.mode,'one');
  assert.equal(detail(t),'');
});

const listToggle='[data-list-toggle]';
function toggleList(t){
  t.api.click({target:{closest:s=>s===listToggle?t.ui(s):null}});
}
const rowKeys=t=>t.list.map(row=>row.dataset.id);
function completedForums(count){
  const events=Array.from({length:count},(_,i)=>event(i+1,'forum',i%2+7));
  return fixture({events,changes:events.map(e=>manual(e.id))});
}

test('P1d · 5 de 86, todas y vuelta a 5, sin tráfico, temporizadores ni cambios guardados',async()=>{
  const db=completedForums(86),t=tab(db);await t.init();
  const all=rowKeys(t);assert.equal(all.length,86);
  t.view({limit:5});
  const button=t.ui(listToggle),before=clone([db,t.log]);
  assert.equal(button.hidden,false);assert.equal(button.textContent,'Mostrar todas');
  assert.deepEqual(rowKeys(t),all.slice(0,5));
  button.focus();toggleList(t);t.api.render();
  assert.deepEqual(rowKeys(t),all);assert.equal(t.data().preferences.limit,5);
  assert.equal(button.textContent,'Volver a 5');
  assert.equal(t.ui('[data-list-info]').textContent,'Mostrando 86 de 86 actividades');
  toggleList(t);assert.deepEqual(rowKeys(t),all.slice(0,5));
  assert.equal(t.document.activeElement,button);
  assert.deepEqual([db,t.log],before);
});

test('P1d · la ampliación respeta el curso, la fecha, el tipo, las categorías y el parcial',async()=>{
  const db=completedForums(28),t=tab(db);await t.init();
  const p={limit:5,course:'7',mode:'custom',categories:['entregadas'],activityTypes:['forum'],
    termFocus:'p1',secondTermStart:'2026-12-14',dateRange:{from:'2026-12-12',to:'2026-12-14'}};
  t.view({...p,limit:null});const expected=rowKeys(t);
  assert.equal(expected.length,14);
  for(const change of [{course:'8'},{dateRange:null},{activityTypes:['forum','assign']},
    {categories:['entregadas','proximas']},{termFocus:'p2'},{secondTermStart:'2026-12-15'},{limit:10},{mode:'tabs'}]){
    t.view(p);toggleList(t);assert.deepEqual(rowKeys(t),expected);
    t.view({...p,...change});assert.equal(t.list.length,change.limit??5);
    t.view(p);assert.deepEqual(rowKeys(t),expected.slice(0,5));
  }
  t.view({...p,activityTypes:[]});toggleList(t);assert.equal(t.list.length,0);
  assert.equal(t.ui(listToggle).hidden,true);
});

test('P1d · el límite se restablece entre pestañas, al reducirse el catálogo y al salir de la cuenta',async()=>{
  const db=completedForums(11),a=tab(db),b=tab(db);await a.init();await b.init();
  const p={limit:10};
  a.view(p);b.view(p);toggleList(a);b.api.render();
  assert.equal(a.list.length,11);assert.equal(b.list.length,10);
  a.view(p,'proximas');assert.equal(a.ui(listToggle).hidden,true);
  a.view(p);assert.equal(a.list.length,10);toggleList(a);
  Object.assign(db,completedForums(10));await a.api.readCache();a.api.render();
  assert.equal(a.ui(listToggle).hidden,true);assert.equal(a.list.length,10);
  Object.assign(db,completedForums(11));await a.api.readCache();a.api.render();
  assert.equal(a.list.length,10);assert.equal(a.ui(listToggle).hidden,false);
  a.view({limit:null});assert.equal(a.ui(listToggle).hidden,true);
  a.view(p);toggleList(a);a.switchUser();toggleList(a);
  assert(a.data().stopped);assert.equal(a.ui(listToggle).hidden,true);assert.equal(a.list.length,0);
});

test('P1d · el aviso de entrega pendiente de revisión sigue las filas realmente visibles',async()=>{
  const events=Array.from({length:8},(_,i)=>event(i+1,'assign',7));
  const t=tab(fixture({events,changes:[...events.map(e=>result(e.id)),failure('assign:1')]}));
  await t.init();t.view({limit:5});assert.match(t.notice,/Sin límite/);
  toggleList(t);assert.match(t.notice,/en Entregadas/);assert.match(t.row('assign:1').html,/fila 8/);
  toggleList(t);assert.match(t.notice,/Sin límite/);assert(!t.row('assign:1'));
});

const categoryButton=(t,id)=>t.ui(`[data-tab="${id}"]`);
function categoryKey(t,key,options={}){
  const e={key,target:t.document.activeElement,preventDefault(){this.defaultPrevented=true;},
    stopPropagation(){this.stopped=true;},...options};
  t.ui('.ugr-tabs').keydown?.(e);
  return !!e.defaultPrevented;
}
function checkCategory(t,id){
  const buttons=C.categories.map(k=>categoryButton(t,k));
  const active=buttons.filter(b=>b.getAttribute('aria-selected')==='true');
  assert.deepEqual(active.map(b=>b.dataset.tab),id?[id]:[]);
  assert.deepEqual(buttons.filter(b=>b.tabIndex===0),active);
  for(const b of buttons)if(!active.includes(b))assert.equal(b.tabIndex,-1);
  const body=t.ui('[data-list-body]');
  assert.equal(body.getAttribute('role'),id?'tabpanel':null);
  assert.equal(body.getAttribute('aria-labelledby'),id?'ugr-tab-'+id:null);
}

test('Categorías · las flechas recorren las visibles, cierran el ciclo y conservan los datos',async()=>{
  const db=completedForums(8),t=tab(db);await t.init();
  t.view({limit:5,visibleTabs:['proximas','entregadas','desconocidas']});
  const before=clone([db,t.log]),ids=rowKeys(t);
  categoryButton(t,'entregadas').focus();checkCategory(t,'entregadas');
  for(const [key,id] of [['ArrowRight','desconocidas'],['ArrowRight','proximas'],['ArrowLeft','desconocidas'],
    ['Home','proximas'],['End','desconocidas'],['ArrowLeft','entregadas']]){
    assert(categoryKey(t,key));checkCategory(t,id);
    assert.equal(t.document.activeElement,categoryButton(t,id));
    assert.deepEqual(rowKeys(t),id==='entregadas'?ids:[]);
  }
  assert.deepEqual([db,t.log],before);
});

test('Categorías · al desaparecer la activa el foco se recupera solo si estaba en las pestañas',async()=>{
  const t=tab(completedForums(8));await t.init();
  categoryButton(t,'entregadas').focus();
  t.view({visibleTabs:['pendientes']});
  assert.equal(t.document.activeElement,categoryButton(t,'pendientes'));checkCategory(t,'pendientes');
  assert(categoryKey(t,'ArrowLeft'));checkCategory(t,'pendientes');
  t.view({visibleTabs:[]});
  assert.equal(t.document.activeElement,t.ui('[data-quick-filter="categories"]'));checkCategory(t,null);
  const filter=t.ui('[data-course]');filter.focus();
  t.view({});checkCategory(t,'entregadas');assert.equal(t.document.activeElement,filter);
  t.view({mode:'custom',categories:['entregadas']});checkCategory(t,null);
  assert.equal(t.document.activeElement,filter);assert.equal(t.list.length,8);
});

test('Categorías · los atajos ajenos, las flechas verticales y la lista simple quedan libres',async()=>{
  const t=tab(completedForums(8));await t.init();t.view({limit:5});toggleList(t);
  categoryButton(t,'entregadas').focus();
  for(const key of ['Tab','ArrowUp','ArrowDown','Escape','a'])assert(!categoryKey(t,key));
  for(const flag of ['shiftKey','altKey','metaKey','ctrlKey','isComposing'])assert(!categoryKey(t,'ArrowRight',{[flag]:true}));
  checkCategory(t,'entregadas');assert.equal(t.list.length,8);
  categoryKey(t,'ArrowLeft');categoryKey(t,'ArrowRight');assert.equal(t.list.length,5);
  t.view({mode:'custom',categories:['entregadas']});checkCategory(t,null);
  assert(!categoryKey(t,'End',{target:categoryButton(t,'entregadas')}));assert.equal(t.list.length,8);
});

test('Categorías · cambiar de cuenta antes de pulsar la flecha retira la vista anterior',async()=>{
  const t=tab(completedForums(8));await t.init();
  categoryButton(t,'entregadas').focus();const before=clone(t.log);
  t.replaceIdentity();categoryKey(t,'ArrowRight');
  assert(t.data().stopped);assert.equal(t.list.length,0);
  assert.deepEqual(t.log.requests,before.requests);assert.deepEqual(t.log.storage,before.storage);
});

const emptyMessage=t=>t.ui('[data-empty-message]').textContent;
test('Filtros · la fecha explica el vacío con el total de la categoría antes del límite',async()=>{
  const db=completedForums(86),t=tab(db);await t.init();
  const before=clone([db,t.log]),prefs={limit:5,dateRange:{from:'2027-01-01'}};
  t.view(prefs);
  assert.equal(t.list.length,0);
  assert.match(emptyMessage(t),/rango de fechas seleccionado.*Al limpiar Fecha hay 86 coincidencias\./);
  assert.equal(t.ui('[data-list-body]').getAttribute('aria-describedby'),'ugr-empty-message');
  assert.equal(t.ui(listToggle).hidden,true);
  t.view({limit:5});
  assert.equal(t.list.length,5);assert.equal(emptyMessage(t),'');
  assert.equal(t.ui('[data-list-body]').getAttribute('aria-describedby'),null);
  assert.deepEqual([db,t.log],before);
});

test('Filtros · al cambiar solo curso o solo tipo se mantiene el resto y las alternativas no se suman',async()=>{
  const db=fixture({events:[event(1),event(2),event(3,'forum',8),event(4,'forum',8),event(5,'forum',8)],
    changes:[result(1),result(2),manual(3),manual(4),manual(5)]});
  const t=tab(db);await t.init();
  const before=clone([db,t.log]),p={course:'7',activityTypes:['forum'],dateRange:{from:'2026-12-13',to:'2026-12-13'}};
  t.view(p);
  assert.equal(emptyMessage(t),'Con «Todos los cursos» hay 3 coincidencias. Con todos los tipos hay 2 coincidencias.');
  t.view({...p,course:'all'});assert.equal(t.list.length,3);
  t.view({...p,activityTypes:undefined});assert.equal(t.list.length,2);
  assert.deepEqual([db,t.log],before);
});

test('Filtros · si un solo cambio no basta, se distingue la combinación de una categoría vacía',async()=>{
  const t=tab(completedForums(6));await t.init();
  const p={activityTypes:['assign'],dateRange:{to:'2026-12-12'}};
  t.view(p);
  assert.equal(emptyMessage(t),'Hay 6 actividades antes de filtrar. Revisa en conjunto Tipos de actividad y Fecha.');
  t.view(p,'atrasadas');assert.equal(emptyMessage(t),'Nada por aquí.');
  t.view({activityTypes:[]});assert.match(emptyMessage(t),/al menos un tipo/);
  t.view({visibleTabs:[]});assert.match(emptyMessage(t),/al menos una categoría/);
});

test('Filtros · la lista simple cuenta una vez cada coincidencia y retira el aviso al cambiar de cuenta',async()=>{
  const db=fixture({events:[event(1,'forum',8),event(2,'forum',7)],changes:[manual(2)]});
  const t=tab(db);await t.init();
  const before=clone([db,t.log]);
  t.view({mode:'custom',categories:['proximas','pendientes'],course:'7'});
  assert.equal(emptyMessage(t),'Con «Todos los cursos» hay 1 coincidencia.');
  assert.deepEqual([db,t.log],before);
  t.switchUser();t.api.render();
  assert(t.data().stopped);assert.doesNotMatch(emptyMessage(t),/coincidencia|antes de filtrar/);
  assert.equal(t.ui('[data-list-body]').getAttribute('aria-describedby'),null);
});

test('Filtros · dos alternativas con fecha se describen por separado, sin atribuir el vacío solo al rango',async()=>{
  const later=event(10,'forum',7);later.timesort+=86400;later.timestart+=86400;
  const t=tab(fixture({events:[later,event(11,'forum',8)],changes:[manual(10),manual(11)]}));await t.init();
  t.view({course:'7',dateRange:{to:'2026-12-13'}});
  assert.equal(emptyMessage(t),'Con «Todos los cursos» hay 1 coincidencia. Al limpiar Fecha hay 1 coincidencia.');
  t.view({course:'7',dateRange:{to:'2026-12-14'}});assert.deepEqual(rowKeys(t),['forum:10']);
});

// 2.6.1. El reloj del documento es independiente de la espera real del equipo.
const minute261=60000;
function stampMonth(db,id,at){
  db[V].calendar[id]=at;
  db[H].changes.find(x=>x.type==='month'&&x.key===id).value.t=at;
}
for(const [id,ttl] of [[current,15*minute261],[older,day]]){
  test('261 reloj en memoria y relectura, frontera de '+id,async()=>{
    const db=fixture({changes:[failure('calendar:'+id,start-180000)]});
    stampMonth(db,id,start);
    const t=tab(db);await t.init();
    for(const age of [-1,0,1,ttl-1,ttl,ttl+1]){
      t.now(start+age);t.api.render();
      const u=tab(db,{at:start+age});await u.init();
      const expected=age<0?'sin sello válido':age<ttl?'copia vigente':'copia vencida';
      for(const v of [t,u]){
        assert.ok(v.summary.includes(expected),age+' '+v.summary);
        assert.equal(v.diagnostic().activeFailures.length,1);
        assert.equal(v.log.requests.length,0);
      }
    }
  });
  test('261 elegibilidad si el reloj cambia durante la consulta de sesión, '+id,async()=>{
    for(const age of [-1,0,1,ttl-1,ttl,ttl+1]){
      const db=fixture();stampMonth(db,id,start);
      const t=tab(db,{reply({id,move}){if(id==='session')move(start+age);},monotonic:()=>0});
      await t.init();
      const result=await t.run();
      const wanted=age<0||age>=ttl;
      assert.equal(t.log.requests.filter(x=>x===id).length,+wanted,'edad '+age);
      if(age<=1)assert.equal(result.calendarRequested,+wanted);
      if(age<0){
        const d=fixture();stampMonth(d,id,start);
        const reader=tab(d,{at:start+age});await reader.init();await reader.run();
        assert.deepEqual(reader.log.requests,t.log.requests);
      }
    }
  });
}
test('261 una marca futura no borra las fechas ni invalida los otros cinco meses',async()=>{
  const events=[event(7)],db=fixture({events,changes:[result(7,start-10000)]});
  stampMonth(db,current,start);
  const t=tab(db,{events});await t.init();t.now(start-1);t.api.render();
  assert.match(t.summary,/sin sello válido/);
  assert.equal(t.data().store.auto[activity].done,true);
  const out=await t.run();
  assert.deepEqual([out.calendarRequested,out.calendarReused],[1,5]);
  assert.deepEqual(t.log.requests,['session',current]);assert.doesNotMatch(t.summary,/sin sello válido/);
  assert.equal(t.data().calendarTimes[current],start-1);
});
const response261=(text,status=200)=>({status,ok:status===200,redirected:false,headers:{get:()=>null},text});
for(const phase of ['headers','body']){
  test('261 ignora el éxito entregado tras vencer el plazo de '+phase,async()=>{
    const events=[event(7)],db=fixture({old:pair,events,changes:[result(7)]});
    const before=db[V].calendar[current];
    const t=tab(db,{events,reply({id,n,body,fire,signal}){
      if(id!==current||n>1)return;
      const expire=()=>{fire();assert.equal(signal.aborted,true);};
      if(phase==='headers')expire();
      return response261(async()=>{if(phase==='body')expire();return body;});
    }});
    await t.init();const a=await t.run('startup');
    assert.equal(a.calendarErrors,1);assert.equal(a.calendarRequested,2);
    assert.equal(a.observation.transport.calendar.success,1);
    assert.equal(db[V].calendar[current],before);assert.equal(db[V].calendar[older],start);
    assert.equal(t.data().failures['calendar:'+current].details.phase,phase);
    assert.equal(t.row(activity).dataset.id,activity);
    t.now(start+119999);const b=await t.run();
    assert.equal(b.calendarWaiting,1);assert.equal(b.calendarRequested,0);
    t.now(start+120000);const c=await t.run();
    assert.equal(c.calendarRequested,1);assert.match(detail(t),/recuperado/);
    assert.equal(t.diagnostic().activeFailures.length,0);
    assert.equal(t.diagnostic().recentIncidents.filter(x=>x.stage==='calendar').length,1);
  });
}
test('261 fallo de cuerpo sin copia y renovación posterior, cambio de identidad en vuelo',async()=>{
  const db=fixture({missing:[current]});
  const t=tab(db,{reply({id,n,fire}){if(id===current&&n===1)return response261(async()=>{fire();throw Error('body');});}});
  await t.init();assert.equal((await t.run()).calendarErrors,1);
  assert.match(t.summary,/sin copia/);assert.equal(t.diagnostic().activeFailures[0].details.phase,'body');
  t.now(start+120000);await t.run();assert.equal(db[V].calendar[current],start+120000);
  const pending=Promise.withResolvers(),arrived=Promise.withResolvers();
  const old=fixture({old:[current]}),before=clone(old);
  const u=tab(old,{reply({id,body}){if(id===current)return response261(async()=>{arrived.resolve();await pending.promise;return body;});}});
  await u.init();const loading=u.api.load('normal');
  await arrived.promise;u.replaceIdentity();pending.resolve();await loading;
  assert.equal(u.data().stopped,true);assert.deepEqual(old,before);
  assert.deepEqual(Object.keys(u.data().failures),['session']);
  assert.equal(u.data().failures.session.code,'ACCOUNT_CHANGED');
});
test('261 el tiempo restante tiene en cuenta la espera indicada por el servidor',async()=>{
  const db=fixture({old:[current],changes:[failure('calendar:'+current,start,{code:'HTTP',details:{http:429,retryAfterMs:300000}})]});
  const t=tab(db,{at:start+120000});await t.init();
  assert.equal((await t.run('startup')).calendarWaiting,1);
  assert.equal(t.diagnostic().activeFailures[0].retryInMinutes,3);
  assert.equal((await t.run()).calendarRequested,0);
  assert.match(t.summary,/espera activa/);
  t.now(start+300000);assert.equal((await t.run()).calendarRequested,1);
});
test('261 fallos activos y ciclo sin intentos, ámbitos y confirmaciones que se solapan',async()=>{
  const t=tab(previous(2,true));await t.init();const r=await t.run();
  assert.equal(r.initialChecked,0);
  assert.equal(t.diagnostic().activeFailures.length,3);
  assert.match(t.summary,/0 iniciales/);assert.match(t.summary,/intentos.*ciclo|en este ciclo/i);
  assert.match(t.ui('[data-state-summary]').textContent,/pueden coincidir/);
  t.view({course:'7',limit:5,activityTypes:['forum']});
  const d=t.diagnostic();
  assert.equal(d.effective.completed.staleAutomatic,1);
  assert.equal(d.activeFailures.length,3);
  assert.match(t.summary,/todos los cursos/i);
  assert.equal(d.effective.unknown,1);
  assert.equal(d.lastRun.unknownClose,r.unknownClose);
});
test('261 volver a la vista tras retroceder la hora no pospone la revisión durante días',async()=>{
  const t=tab(fixture());await t.init();t.view({autoRefreshMinutes:10});
  t.api.anchor(start);t.now(start-day);t.document.hidden=true;t.api.schedulePeriodic();
  assert.equal(t.data().nextPeriodicRun,null);
  t.document.hidden=false;t.api.runPeriodic('visible');
  assert.equal(t.data().nextPeriodicRun,start-day+600000);
  assert.equal(t.log.requests.length,0);
  t.now(start-day+600000);t.api.runPeriodic('timer');await t.api.pending();
  assert.equal(t.data().lastRun.trigger,'timer');
  assert.equal(t.data().lastRun.manual,false);
});
test('261 la ayuda local describe el límite temporal sin cambiar el filtro ni el parcial',async()=>{
  const t=tab(completedForums(16));await t.init();
  t.view({limit:5,termFocus:'p2',secondTermStart:'2026-12-10',course:'7'});
  const before=clone([t.log,t.data().preferences]);
  assert.match(t.ui('[data-list-toggle]').title,/filtros.*parcial/i);
  toggleList(t);assert.equal(t.list.length,8);
  assert.match(t.ui('[data-list-toggle]').title,/límite/i);
  toggleList(t);assert.equal(t.list.length,5);
  assert.deepEqual([t.log,t.data().preferences],before);
});

test('261 recarga parcial con nueva tarea, fecha modificada y entrega confirmada',async()=>{
  const old=event(7),updated={...old,timesort:old.timesort+86400,timestart:old.timestart+86400};
  const db=fixture({events:[old],old:[current],changes:[result(7,start-30000,false)]});
  const t=tab(db,{events:[updated,event(9)]});await t.init();
  const a=await t.run('visible');
  assert.equal(a.calendarRequested,1);
  assert.equal(a.newActivities,1);
  assert.deepEqual(t.log.requests.filter(x=>x.startsWith('assign:')).sort(),['assign:7','assign:9']);
  const saved=C.readState(db,account(42),origin,start).cache;
  assert.equal(saved.months[current].items.find(x=>x.cmid==='7').due,updated.timesort);
  assert.equal(saved.auto[activity].done,true);
  assert.equal(saved.auto['assign:9'].source,'moodle');
  const other=tab(db);await other.init();await other.run();
  assert.deepEqual(other.log.requests,['session']);assert.equal(other.data().lastRun.newActivities,0);
  assert.deepEqual(other.data().store.auto,t.data().store.auto);
});
test('261 claves heredadas y señales de visita no sustituyen la identidad de la tarea',()=>{
  const url=origin+'/mod/assign/view.php?id=',alias=url+'007';
  const old={...event(7),url:alias};
  assert.equal(C.item(old,origin).cmid,'007');
  const db=fixture({changes:[result(7),{...result(7,start-1000,false),key:'assign:007'}]});
  const a=C.readState(db,account(42),origin,start).cache.auto;
  assert.equal(a['assign:007'].done,false);assert.equal(a[activity].done,true);
  assert.equal(C.visitTarget(alias,origin),null);
  const view=buildMoodleMonth(2026,12,[old],{defaultDay:13});
  const analyzed=C.analyzeOrdinaryCalendarMonthResponse(view,origin,{year:2026,month:12});
  assert.equal(analyzed.canRenewStamp,false);assert.equal(analyzed.items.length,0);
  assert.equal(C.analyzeOrdinaryCalendarMonthResponse(buildMoodleMonth(2026,12,[event(7)],{defaultDay:13}),origin,{year:2026,month:12}).items.length,1);
  assert.equal(C.allowsRequest(url+'7&id=8',{method:'GET'},origin),false);
  const ids=new Set([activity,'assign:007']);
  const signals=[{id:activity,t:start+1},{id:'assign:007',t:start},{id:'assign:9',t:start}];
  assert.deepEqual(C.liveVisits(signals,ids,start),[]);
  assert.deepEqual(C.liveVisits([...signals,{id:activity,t:start}],ids,start),[{id:activity,t:start}]);
});


// El reloj monotónico gobierna la cola. Solo cambia la fecha de la pestaña simulada.
function visibilityClock(blockReturn){
  let elapsed=0,id=0;
  const queue=new Map(),seen=[],writes=[];
  const add=repeat=>(fn,ms)=>{
    queue.set(++id,{fn,ms,repeat,at:elapsed+ms});
    return id;
  };
  const cancel=key=>queue.delete(key);
  return {
    seen,writes,now:()=>elapsed,
    install(env,doc){
      Object.assign(env,{watchVisibility:true,setTimeout:add(false),setInterval:add(true),clearTimeout:cancel,clearInterval:cancel});
      Object.defineProperty(doc,'visibilityState',{get:()=>doc.hidden?'hidden':'visible'});
      doc.addEventListener('visibilitychange',e=>{
        seen.push(e.target.visibilityState);
        if(blockReturn&&!doc.hidden)e.stopImmediatePropagation();
      });
    },
    remaining:()=>[...queue.values()].filter(x=>!x.repeat).map(x=>x.at-elapsed).sort((a,b)=>a-b),
    async advance(ms,tab,base){
      const until=elapsed+ms,fired=[];
      for(;;){
        const due=[...queue].filter(([,x])=>x.at<=until).sort((a,b)=>a[1].at-b[1].at)[0];
        if(!due)break;
        const [key,x]=due;
        elapsed=x.at;tab.now(base+elapsed);
        if(x.repeat)x.at+=x.ms;
        else{queue.delete(key);fired.push(x.ms);}
        x.fn();await tab.api.pending();
      }
      elapsed=until;tab.now(base+elapsed);
      return fired;
    }
  };
}

test('261 visibilitychange real del documento simulado tras un día de retroceso',async ctx=>{
  const interval=600000,prior=start-60000,events=[event(90,'forum')];
  async function journey(blockReturn){
    const clock=visibilityClock(blockReturn),decision=manual(90);
    decision.value.t=start-2*day;
    const db=fixture({events,changes:[decision]});
    db[V].lastPeriodicRun=prior;
    db[account(42)+'presentation']={schema:1,autoRefreshMinutes:10};
    const otherAccount=clone(db[account(43)+'history']);
    const t=tab(db,{clock,events,monotonic:clock.now});
    const visible=async show=>{
      t.document.hidden=!show;
      t.document.dispatchEvent(new Event('visibilitychange'));
      await t.api.pending();
      assert.equal(t.document.visibilityState,show?'visible':'hidden');
    };
    const check=(mode,trigger,months)=>{
      const {lastRun:r,store}=t.data();
      assert.equal(r.trigger,trigger,'disparo observado');
      assert.equal(r.mode,mode);assert.equal(r.manual,false);
      assert.equal(r.observation.session,'validated');
      assert.deepEqual([r.calendarRequested,r.checked,r.calendarErrors,r.activityErrors],[months.length,0,0,0]);
      const traffic=t.log.requests.splice(0);
      assert.equal(traffic.shift(),'session');assert.deepEqual(traffic.sort(),[...months].sort());
      assert.equal(store.manual['forum:90'],'yes');
      assert.deepEqual(db[H].changes.filter(c=>c.type==='manual'),[decision]);
      assert.deepEqual(db[account(43)+'history'],otherAccount);
    };
    await t.ready;
    const all=['2026-9','2026-10','2026-11','2026-12','2027-1','2027-2'];
    check('normal','startup',[]);
    assert.equal(t.document.visibilityState,'visible');
    assert.equal(t.data().lastPeriodicRun,prior);
    assert.equal(t.data().nextPeriodicRun,start+interval);
    assert.deepEqual(clock.remaining(),[interval]);
    const before=clone(db);
    await visible(false);
    assert.equal(t.data().nextPeriodicRun,null);
    assert(!clock.remaining().includes(interval));
    await clock.advance(1000,t,start);
    const base=start-day;
    t.now(base+clock.now());
    const hidden=await clock.advance(interval,t,base);
    assert.deepEqual(clock.remaining(),[]);
    assert(!hidden.includes(interval));assert.deepEqual(t.log.requests,[]);
    assert.deepEqual(db,before);assert.equal(t.data().lastPeriodicRun,prior);
    const back=base+clock.now();
    assert(all.every(m=>db[V].calendar[m]>back));
    await visible(true);
    assert.deepEqual(clock.seen,['hidden','visible']);
    check('normal','visible',all);
    assert.equal(t.data().lastPeriodicRun,0);
    assert.equal(db[V].lastPeriodicRun,undefined);
    assert.deepEqual(clock.writes,[null]);
    assert(all.every(m=>db[V].calendar[m]===back));
    assert.equal(t.data().nextPeriodicRun,back+interval);
    // El render de cierre absorbe el repintado. Solo debe quedar el vencimiento periódico.
    assert.deepEqual(clock.remaining(),[interval]);
    ctx.diagnostic('Regreso '+back+' · validación 1 · meses 6 · actividades 0 · sin marca periódica · plazo periódico '+clock.remaining());
    for(let n=1;n<=2;n++){
      const due=back+n*interval;
      const early=await clock.advance(interval-1,t,base);
      assert(early.every(ms=>ms===100));assert.deepEqual(t.log.requests,[]);
      assert.equal(clock.writes.length,n);assert.deepEqual(clock.remaining(),[1]);
      assert.deepEqual(await clock.advance(1,t,base),[interval]);
      check('periodic','timer',all.slice(3));
      assert.equal(t.data().lastPeriodicRun,due);assert.equal(db[V].lastPeriodicRun,due);
      assert.equal(clock.writes.length,n+1);assert.equal(clock.writes.at(-1),due);
      assert.equal(t.data().nextPeriodicRun,due+interval);
      // Tampoco se deja un repintado duplicado al terminar el turno periódico.
      assert.deepEqual(clock.remaining(),[interval]);
      ctx.diagnostic('Ciclo '+n+' · vencimiento '+due+' · validación 1 · meses 3 · actividades 0 · próximo '+t.data().nextPeriodicRun);
    }
  }
  await assert.rejects(journey(true),{name:'AssertionError',actual:'startup',expected:'visible'});
  ctx.diagnostic('Control negativo · se detuvo la propagación al volver · permaneció startup en vez de visible');
  await journey(false);
});

// 2.6.2. Tráfico simulado sin acceso a la red. El diagnóstico copiado nunca contiene meses ni claves.
test('262 un mes con fechas y otro sin copia pasan por esperas, relectura y recuperación independiente',async ctx=>{
  const events=[event(7)], db=fixture({events,old:[current],missing:[older],changes:[result(7,start-60000)]});
  const baseline=clone(db[V].calendar), prior=clone(db[H].changes.find(x=>x.key===current));
  const t=tab(db,{events,reply({id,n,fire}){
    if(id===current&&n===1){fire();throw Error('cabeceras');}
    if(id===older&&n<=2)return {ok:false,status:429,headers:{get:()=>n===1?'120':'300'}};
  }});
  await t.init();
  const steps=[];
  const cycle=async(dt,expected)=>{
    t.now(start+dt);
    const pos=t.log.requests.length;
    const r=await t.run(dt?'visible':'startup');
    await t.api.readCache();t.api.render();
    const {activeFailures,recentIncidents,lastRun}=t.diagnostic();
    const got=[r.calendarRequested,r.calendarErrors,r.calendarWaiting,activeFailures.length,recentIncidents.length];
    assert.deepEqual(got,expected);
    assert.equal(lastRun.calendarErrors,r.calendarErrors);
    assert.equal(t.log.requests.slice(pos).filter(x=>pair.includes(x)).length,expected[0]);
    assert.equal(t.row(activity).dataset.id,activity);
    assert.equal(t.data().store.auto[activity].t,start-60000);
    assert.equal(activeFailures.some(x=>x.stage!=='calendar'),false);
    steps.push([dt,...got]);
  };
  await cycle(0,[2,2,0,2,2]);
  assert.match(t.summary,/copia vencida/);assert.match(t.summary,/sin copia/);
  assert.deepEqual(db[V].calendar,baseline);assert.deepEqual(db[H].changes.find(x=>x.key===current),prior);
  for(const dt of [100,1000,119999])await cycle(dt,[0,0,2,2,2]);
  assert.match(t.notice,/octubre/);assert.match(t.notice,/diciembre/);
  assert.doesNotMatch(detail(t),/recuperado/);
  await cycle(120000,[2,1,0,1,3]);
  assert.equal(db[V].calendar[current],start+120000);assert.equal(db[V].calendar[older],undefined);
  assert.match(t.notice,/octubre/);assert.doesNotMatch(t.notice,/diciembre/);
  assert.match(detail(t),/diciembre de 2026 \(recuperado\)/);
  await cycle(419999,[0,0,1,1,3]);
  assert.equal(t.diagnostic().activeFailures[0].retryInMinutes,1);
  await cycle(420000,[1,0,0,0,3]);
  assert.equal(db[V].calendar[older],start+420000);
  assert.match(detail(t),/octubre de 2026 \(recuperado\)/);
  assert.doesNotMatch(t.summary,/Calendario pendiente/);
  await cycle(420100,[0,0,0,0,3]);
  assert.deepEqual(t.log.requests.filter(x=>pair.includes(x)).sort(),[older,older,older,current,current]);
  ctx.diagnostic('ms, consultas, fallos nuevos, esperas, activos, incidentes '+JSON.stringify(steps));
});
test('262 sin intentos nuevos, una copia válida y un mes ausente se distinguen sin divulgar identificadores',async()=>{
  const failed=[current,older].map(m=>failure('calendar:'+m,start,{code:'HTTP',details:{http:429,retryAfterMs:300000}}));
  const db=fixture({missing:[older],events:[event(7)],changes:[result(7,start-60000),failure(activity),...failed]});
  const t=tab(db,{at:start+60000});await t.init();await t.run();
  const before=clone([db,t.log.requests,t.log.storage]);
  const d=t.diagnostic(),row=t.row(activity).html,summary=t.summary;
  assert.equal(d.lastRun.calendarErrors,0);
  assert.equal(d.lastRun.calendarRequested,0);
  assert.equal(d.activeFailures.length,3);assert.equal(d.recentIncidents.length,0);
  assert.match(row,/Verificado el [\s\S]*Último intento fallido/);
  assert.match(row,/Espera activa.*1 min/);
  assert.match(summary,/sin copia.*4 min/i);
  assert.match(summary,/copia vigente.*última comprobación válida.*último intento fallido/i);
  assert.match(summary,/no se consultaron meses/i);
  const c=d.activeFailures.filter(f=>f.stage==='calendar');
  assert.deepEqual(c.map(f=>f.calendarCopy).sort(),['fresh','missing']);
  assert.deepEqual(c.map(f=>[f.failedAgeMinutes,f.retryInMinutes]),[[1,4],[1,4]]);
  assert.equal(c.find(f=>f.calendarCopy==='fresh').lastValidAgeMinutes,1);
  assert(!Object.hasOwn(c.find(f=>f.calendarCopy==='missing'),'lastValidAgeMinutes'));
  t.view({course:'8',limit:5,activityTypes:['forum']});
  assert.deepEqual(t.diagnostic().activeFailures,d.activeFailures);
  assert.doesNotMatch(JSON.stringify(d),/2026-12|octubre|diciembre|assign:|calendar:|ficticio|sesskey|userid|Curso |Trabajo /i);
  assert.deepEqual([db,t.log.requests,t.log.storage],before);
});
for(const phase of ['headers','body']){
  for(const kind of ['normal','absent','null','nocode']){
    test('262 TIMEOUT en '+phase+' con signal.reason '+kind+' y cabeceras fraccionarias',async()=>{
      let tick=0;
      class Controller extends AbortController{
        abort(){
          super.abort();
          if(kind!=='normal')Object.defineProperty(this.signal,'reason',{value:kind==='null'?null:kind==='nocode'?{}:undefined});
        }
      }
      const db=fixture({old:[current]}),before=db[V].calendar[current];
      const t=tab(db,{controller:Controller,monotonic:()=>tick,reply({id,fire,body}){
        if(id!==current)return;
        tick=phase==='headers'?15000.75:45.625;
        if(phase==='headers')fire();
        return response261(async()=>{tick=15001.25;fire();return body;});
      }});
      await t.init();const run=await t.run(),f=t.data().failures['calendar:'+current];
      assert.equal(f.code,'TIMEOUT');assert.equal(f.details.phase,phase);
      assert.equal(f.details.headersMs,phase==='headers'?15001:46);
      assert.equal(db[V].calendar[current],before);
      assert.deepEqual([run.calendarErrors,run.observation.transport.calendar.success],[1,0]);
    });
  }
}
test('262 sin cabeceras no se inventa duración, prevalecen cancelación, cuenta y espera del servidor',async()=>{
  for(const state of ['timeout','cancel','account','429']){
    const external=new AbortController();
    const t=tab(fixture(),{reply({fire,body}){
      if(state==='timeout'){fire();throw Error('timeout');}
      if(state==='429'){fire();return {ok:false,status:429,headers:{get:()=> '250'}};}
      return response261(async()=>{
        if(state==='cancel')external.abort();
        else {fire();t.replaceIdentity();}
        return body;
      });
    }});
    await t.init();
    await assert.rejects(t.api.request(origin+'/my/',{},15000,external.signal),e=>{
      assert.equal(e.code,({timeout:'TIMEOUT',cancel:'CANCELLED',account:'ACCOUNT_CHANGED','429':'HTTP'})[state]);
      if(state==='timeout')assert.equal(C.failureRecord(e,null,start).details.headersMs,undefined);
      if(state==='429')assert.equal(e.details.retryAfterMs,250000);
      return true;
    });
  }
});

for(const arrivals of [false,true]){
  test('262 turnos de Actualizar con población '+(arrivals?'creciente':'estable'),async ctx=>{
    const ids=Array.from({length:12},(_,i)=>i+11);
    const events=[...ids.map(i=>event(i)),event(31),event(32,'forum')];
    const changes=[...ids.map(i=>result(i,start-(i>=19?360000:120000),i>12)),manual(31,'assign'),manual(32)];
    const db=fixture({events,old:[current],changes});
    for(const i of ids.slice(-4)){
      const t=start-360000;
      db[V].records['assign:'+i]={stateAt:t,t,grade:'9,00 / 10,00',gradeAt:t};
    }
    const tab1=tab(db,{events});await tab1.init();
    const firstVisit=new Map(),trace=[];
    for(let n=0;n<6;n++){
      const now=start+n*60000;
      if(arrivals)events.push(event(500+n));
      tab1.now(now);
      const pos=tab1.log.requests.length;
      await tab1.api.load('refresh',undefined,now);
      const r=tab1.data().lastRun, sent=tab1.log.requests.slice(pos).filter(x=>x.startsWith('assign:'));
      assert.equal(new Set(sent).size,sent.length);
      assert(!sent.includes('assign:31')&&!sent.includes('forum:32'));
      assert.equal(r.ordinaryChecked,arrivals?1:0);
      assert.equal(r.refreshChecked,3);
      if(arrivals)assert(sent.includes('assign:'+(500+n)));
      if(!n){
        assert.deepEqual(r.observation.planGroups,{pending:2,awaitingGrade:6,graded:4,retired:0});
        assert(sent.includes('assign:11'));assert.equal(r.refreshDeferred,9);
      }
      assert.equal(r.refreshDeferred,r.observation.batchDeferred);
      for(const k of sent)if(!firstVisit.has(k))firstVisit.set(k,n+1);
      trace.push(sent);
      if(!n){
        tab1.now(now+59999);
        await tab1.api.load('refresh',undefined,now+59999);
        const paused=tab1.data().lastRun;
        assert.equal(paused.checked,0);assert(paused.observation.cooldownDeferred>=9);
      }
    }
    const turns=ids.map(i=>firstVisit.get('assign:'+i));
    assert(turns.every(Number.isInteger));
    ctx.diagnostic('turnos hasta la primera lectura '+JSON.stringify({turns,trace}));
  });
}
test('262 misma entrega tras un solo Actualizar elegible o conservada en el intervalo',async()=>{
  for(const elapsed of [59999,60000]){
    const events=[event(7)],before=result(7,start-120000,false);
    const db=fixture({events,old:[current],changes:[before]});
    db[V].lastRefreshBatchAt=start-elapsed;
    const t=tab(db,{events});await t.init();
    t.view({},'pendientes');assert(t.row(activity));assert.equal(t.data().store.auto[activity].done,false);
    await t.api.load('refresh',undefined,start);
    const d=t.data(),live=elapsed===60000;
    assert.equal(d.store.auto[activity].done,live);
    assert.equal(t.log.requests.filter(k=>k===activity).length,Number(live));
    assert.equal(d.lastRun.refreshChecked,Number(live));assert.equal(d.lastRun.refreshDeferred,Number(!live));
    assert.equal(d.lastRun.observation.coverage[live?'verifiedLive':'cachedDeferred'],1);
    t.view({},live?'entregadas':'pendientes');
    assert.match(t.row(activity).html,live?/Entregada según Moodle/:/Verificación aplazada/);
    if(!live)assert.equal(d.store.auto[activity].t,before.value.t);
  }
});

// Reusar exclusivamente el coordinador sintético FIFO de S2. No ejecutar otras suites ni variantes.
function pairedTabs(db,opts={}){
  const fragment=input('tests/s2-concurrency.test.cjs').match(/function createLockManager\(\) \{[\s\S]+?\n\}/);
  assert(fragment);
  const pool=vm.runInNewContext('('+fragment[0]+')()',{}, {timeout:1000}).forOrigin(origin);
  const pair=[1,2].map(i=>tab(db,{...opts,reply:i===1?opts.reply:undefined,lockPool:pool.apiForOwner(i)}));
  return {a:pair[0],b:pair[1],idle:()=>assert.equal(pool.held.size+pool.queues.size,0),
    waiting:()=>assert(pool.queues.size>0)};
}
test('262 dos pestañas coinciden y una lectura antigua termina al final de una decisión manual',async()=>{
  const events=[event(7),event(90,'forum')], db=fixture({events,old:[current],changes:[result(7,start-120000,false)]});
  events.push(event(9));
  const {a,b,idle}=pairedTabs(db,{events});
  await Promise.all([a.init(),b.init()]);
  const late=await b.oldRead();
  await Promise.all([a.api.load('refresh',undefined,start),b.api.load('refresh',undefined,start)]);
  const runs=[a.data().lastRun,b.data().lastRun];
  assert.deepEqual(runs.map(r=>r.newActivities).sort(),[0,1]);
  assert.equal(runs.filter(r=>r.shared).length,1);
  const traffic=[...a.log.requests,...b.log.requests];
  assert.equal(traffic.filter(k=>k==='session').length,1);
  assert.equal(traffic.filter(k=>k===current).length,1);
  for(const k of [activity,'assign:9'])assert.equal(traffic.filter(v=>v===k).length,1);
  await b.api.changeManual('forum:90','yes',true);
  await late();await a.api.readCache();a.api.render();
  assert.equal(b.data().store.manual['forum:90'],'yes');
  assert.equal(b.data().store.auto[activity].done,true);
  assert.deepEqual(b.data().store,a.data().store);
  assert.equal(db[H].changes.filter(x=>x.type==='manual').length,1);
  idle();
});
for(const state of ['cierre','cambio de cuenta']){
  test('262 pestaña oculta detenida, espera y continuidad con '+state,async()=>{
    const events=[event(7),event(90,'forum')];
    const db=fixture({events,old:[current],changes:[result(7,start-day,false),manual(90)]});
    const before=clone(db);
    const arrival=Promise.withResolvers(),release=Promise.withResolvers();
    const {a,b,idle,waiting}=pairedTabs(db,{events,reply({id,body}){
      if(id===current)return response261(async()=>{arrival.resolve();await release.promise;return body;});
    }});
    await Promise.all([a.init(),b.init()]);
    const first=a.run('startup');
    await arrival.promise;
    a.document.hidden=true;
    const waitingRun=b.run('startup');
    waiting();assert.deepEqual(b.log.requests,[]);
    if(state==='cambio de cuenta')b.replaceIdentity();
    a.api.stop(); // Primera acción de pagehide. El servidor simulado ignora el aborto.
    release.resolve();
    await Promise.all([first,waitingRun]);idle();
    assert.equal(a.data().stopped,true);
    assert.equal(a.log.storage.filter(k=>k==='set').length,0);
    assert.equal(a.log.requests.filter(k=>k===current).length,1);
    if(state==='cambio de cuenta'){
      assert.equal(b.data().stopped,true);assert.deepEqual(b.log.requests,[]);assert.deepEqual(db,before);
    }else{
      assert.deepEqual(b.log.requests,['session',current,activity]);
      assert.equal(b.data().store.auto[activity].done,true);
      assert.equal(b.data().store.manual['forum:90'],'yes');
      assert.deepEqual(db[account(43)+'history'],before[account(43)+'history']);
    }
  });
}

test('262 al iniciar simultáneamente las dos pestañas leen la misma novedad sin duplicarla',async ctx=>{
  const events=[event(7)],db=fixture({events,old:[current],changes:[result(7,start-day,false)]});
  events.push(event(9));
  const {a,b,idle}=pairedTabs(db,{events});
  await Promise.all([a.init(),b.init()]);
  const runs=await Promise.all([a.run('startup'),b.run('startup')]);
  idle();
  const requests=[...a.log.requests,...b.log.requests];
  ctx.diagnostic('Inicio simultáneo '+JSON.stringify([a.log.requests,b.log.requests]));
  assert.deepEqual(runs.map(v=>v.newActivities).sort(),[0,1]);
  assert.equal(requests.filter(x=>x==='session').length,2);
  for(const k of [activity,'assign:9',current])assert.equal(requests.filter(x=>x===k).length,1,k);
  for(const t of [a,b]){
    assert.equal(t.data().store.auto[activity].done,true);
    assert.equal(t.data().store.auto['assign:9'].done,true);
    assert.equal(t.list.filter(v=>v.dataset.id==='assign:9').length,1);
  }
  assert.deepEqual(a.data().store,b.data().store);
});

// 2.6.3: el transporte simulado se retiene aun si la señal fue abortada.
for(const phase of ['headers','body'])for(const first of ['cancel','timeout'])for(const end of ['ok','reject']){
  test('263 orden '+first+' primero en '+phase+' y final '+end,async()=>{
    for(const change of [false,true]){
      let tick=0;
      const external=new AbortController(),arrive=Promise.withResolvers(),release=Promise.withResolvers();
      const db=fixture(),original=clone(db);
      const t=tab(db,{monotonic:()=>tick,reply({body,fire,signal}){
        const wait=async()=>{
          arrive.resolve({fire,signal});await release.promise;
          if(end==='reject')throw new Error('desconexión ficticia');
          return body;
        };
        tick=43.75;
        return phase==='headers'?wait().then(()=>response261(async()=>body)):response261(wait);
      }});
      await t.init();
      const r=t.api.request(origin+'/my/',{},15000,external.signal);
      const {fire,signal}=await arrive.promise;
      tick=15000.5;
      // Mismo instante. El orden de entrega, no el reloj, distingue las causas.
      if(first==='cancel'){external.abort();fire();}else{fire();external.abort();}
      assert.equal(signal.aborted,true);
      if(change)t.replaceIdentity();
      release.resolve();
      await assert.rejects(r,e=>{
        assert.equal(e.code,change?'ACCOUNT_CHANGED':first==='cancel'?'CANCELLED':'TIMEOUT');
        if(e.code==='TIMEOUT'){
          assert.equal(e.details.phase,phase);
          assert.equal(e.details.elapsedMs,15001);
          const f=C.failureRecord(e,null,start);
          assert.equal(f.details.headersMs,phase==='body'?44:end==='reject'?undefined:15001);
        }
        return true;
      });
      assert.deepEqual(db,original);
      assert.deepEqual(t.log.requests,['session']);
      if(!change)assert.equal(t.log.active.size,0);
      assert.deepEqual([...t.api.resources()],[0,0,0,0,0]);
    }
  });
}
test('263 respuestas tardías conservan redirecciones, HTTP y Retry-After solo para la cuenta vigente',async()=>{
  for(const status of [302,503,429])for(const first of ['timeout','cancel'])for(const change of [true,false]){
    const ext=new AbortController(),db=fixture(),before=clone(db);
    const t=tab(db,{reply({fire}){
      if(first==='cancel')ext.abort();
      fire();
      if(first==='timeout')ext.abort();
      if(change)t.replaceIdentity();
      return {ok:false,status,headers:{get:()=>status===429?'250':null}};
    }});
    await t.init();
    await assert.rejects(t.api.request(origin+'/my/',{},15000,ext.signal),e=>{
      assert.equal(e.code,change?'ACCOUNT_CHANGED':status===302?'REDIRECT':'HTTP');
      if(status===429&&!change){
        assert.equal(e.details.retryAfterMs,250000);assert.equal(e.pause429.retryAt,start+250000);
      }
      return true;
    });
    assert.equal(t.api.resources()[4],Number(status===429&&!change));assert.deepEqual(db,before);
  }
});
test('263 recursos de solicitudes consecutivas, cancelación y liberación',async()=>{
  const events=require('node:events'),db=fixture(),ctrl=new AbortController();
  const t=tab(db,{reply({fire,n}){if(n%2===0){fire();throw Error('corte');}}});
  await t.init();
  for(let i=0;i<32;i++){
    const signal=i%4<2?ctrl.signal:undefined;
    const r=t.api.request(origin+'/my/',{},15000,signal);
    if(i%2)await assert.rejects(r,{code:'TIMEOUT'});else assert.equal(await r,'<main>');
    assert.equal(events.getEventListeners(ctrl.signal,'abort').length,0);
    assert.deepEqual([...t.api.resources()],[0,0,0,0,0]);assert.equal(t.log.active.size,0);
  }
  assert.equal(t.log.requests.length,32);
  ctrl.abort();await assert.rejects(t.api.request(origin+'/my/',{},15000,ctrl.signal),{code:'CANCELLED'});
  assert.equal(t.log.requests.length,32);
});
test('263 botón Cancelar antes de la alarma conserva entrega, sello y ausencia de fallo',async()=>{
  const events=[event(7)],db=fixture({events,changes:[result(7,start-day)]});
  const arrival=Promise.withResolvers(),release=Promise.withResolvers();
  const t=tab(db,{events,reply({id,body,fire}){
    if(id===activity){arrival.resolve(fire);return release.promise.then(()=>response261(async()=>body));}
  }});
  await t.init();const run=t.api.load('all');
  const alarm=await arrival.promise;t.click('[data-cancel]');alarm();release.resolve();await run;
  assert.equal(t.data().lastRun.cancelled,true);
  assert.equal(t.data().store.auto[activity].t,start-day);
  assert.equal(t.data().failures[activity],undefined);
  assert.equal(t.log.requests.filter(id=>id===activity).length,1);
  assert.deepEqual([...t.api.resources()],[0,0,0,0,0]);
});

const dateRef=(ms,zone,opt)=>new Intl.DateTimeFormat('es-EC',{...opt,timeZone:zone}).format(new Date(ms));
const dueRef=(ms,zone)=>dateRef(ms,zone,{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const dayRef=(ms,zone)=>dateRef(ms,zone,{day:'2-digit',month:'2-digit',year:'numeric'});
const timeRef=(ms,zone)=>dateRef(ms,zone,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
test('263 cambio local en la misma pestaña, medianoche y frontera de verano sin modificar sellos',async()=>{
  const zone={value:'Asia/Tokyo'},events=[event(7)],stamp=start-60000;
  const db=fixture({events,changes:[result(7,stamp),failure(activity)]});
  const t=tab(db,{zone});await t.init();
  const before=clone([db,t.log.requests,t.log.storage]),f=t.api.dates;
  for(const z of ['Asia/Tokyo','America/New_York','Europe/Madrid','Asia/Tokyo']){
    zone.value=z;
    t.ui('[data-diagnostic-dates]').open=true;t.api.render();
    const row=t.row(activity).html;
    assert(row.includes(dueRef(events[0].timesort*1000,z)),z+' vencimiento');
    assert(row.includes('Verificado el '+dayRef(stamp,z)+' a las '+timeRef(stamp,z)),z+' verificación');
    assert(row.includes('Último intento fallido el '+dayRef(start,z)+' a las '+timeRef(start,z)),z+' intento');
    assert(t.ui('[data-dates-list]').textContent.includes(timeRef(stamp,z)));
    for(const ms of [Date.UTC(2026,2,8,6,59),Date.UTC(2026,2,8,7),Date.UTC(2026,11,12,15,1)]){
      assert.equal(f.fmtDate(ms/1000),dueRef(ms,z));
      assert.equal(f.fmtDate(ms/1000,'America/Guayaquil'),dueRef(ms,'America/Guayaquil'));
      assert.equal(f.fmtDiscoveredMoment(ms),dayRef(ms,z)+' '+timeRef(ms,z));
      assert.equal(f.fmtDiscoveredClock(ms),timeRef(ms,z));
    }
  }
  assert.deepEqual([db,t.log.requests,t.log.storage],before);
});
test('263 regreso visible actualiza fecha con la misma carga ordinaria',async()=>{
  const clock=visibilityClock(false),events=[event(7)],zone={value:'Europe/Madrid'};
  const db=fixture({events,changes:[result(7,start-60000)]});
  const t=tab(db,{zone,clock,events,monotonic:clock.now});await t.ready;t.view();
  const before=clone(db),i=t.log.requests.length;
  t.document.hidden=true;t.document.dispatchEvent(new Event('visibilitychange'));
  zone.value='Asia/Tokyo';t.document.hidden=false;t.document.dispatchEvent(new Event('visibilitychange'));await t.api.pending();
  assert(t.row(activity).html.includes(dueRef(events[0].timesort*1000,zone.value)));
  assert.deepEqual(t.log.requests.slice(i),['session']);assert.deepEqual(db,before);
});
test('263 momentos inválidos no generan fechas ni rompen el renderizado',async()=>{
  const t=tab(fixture());await t.init();const f=t.api.dates;
  for(const x of [null,undefined,NaN,Infinity,-Infinity,1e18,'123',{},false]){
    assert.equal(f.fmtDate(x),'');
    assert.equal(f.verificationDate(x),'');
    assert.equal(f.attemptDate('fallo',x,start),'');
    assert.equal(f.fmtDiscoveredClock(x),'');assert.equal(f.fmtDiscoveredMoment(x),'');
  }
  assert.equal(f.fmtDate(start/1000,'Asia/Tokyo'),'');
});

test('263 desconexión y vuelta escalonada de mes y actividad, sin rejuvenecer la copia',async ctx=>{
  const events=[event(7),event(90,'forum')];
  const db=fixture({old:[older],events,changes:[result(7,start-3*day),manual(90)]});
  const prior=db[V].calendar[older],another=clone(db[account(43)+'history']);
  let monthOK=false,online=false;
  const t=tab(db,{events,reply({id,network}){
    if((id===older&&!monthOK)||(id===activity&&!online))throw network();
  }});
  await t.init();
  const step=async at=>{
    const p=t.log.requests.length;t.now(at);const r=await t.run();
    assert.equal(r.observation.session,'validated');assert(!t.data().stopped);
    assert.equal(t.data().store.manual['forum:90'],'yes');assert.deepEqual(db[account(43)+'history'],another);
    const sent=t.log.requests.slice(p);ctx.diagnostic(JSON.stringify({dt:at-start,sent,active:t.diagnostic().activeFailures.length}));
    return sent;
  };
  const first=await step(start),cal='calendar:'+older;
  const {failures:f,store}=t.data();
  assert.equal(f[activity].code,'NETWORK');assert.equal(f[cal].code,'NETWORK');
  assert.equal(store.auto[activity].t,start-3*day);assert.equal(db[V].calendar[older],prior);
  assert.equal(first.filter(k=>k===older).length,1);
  assert.equal(first.filter(k=>k===activity).length,1+t.data().lastRun.retriesAttempted);
  monthOK=true;
  assert.deepEqual(await step(start+1000),['session']);
  assert.equal(t.diagnostic().activeFailures.length,2);
  const at=f[cal].retryAt;assert(at>start+1000);
  assert.deepEqual(await step(at-1),['session']);
  const partial=await step(at);
  assert.equal(partial.filter(k=>k===older).length,1);assert.equal(db[V].calendar[older],at);
  assert.equal(t.diagnostic().activeFailures.length,1);
  assert.equal(t.data().store.auto[activity].t,start-3*day);
  assert(t.diagnostic().recentIncidents.length>0);
  online=true;
  const due=t.data().failures[activity].retryAt;assert(due>at);
  assert.deepEqual(await step(due-1),['session']);
  assert.deepEqual(await step(due),['session',activity]);
  assert.equal(t.data().store.auto[activity].t,start-3*day);
  assert.equal(t.data().stamps[activity].stateAt,start-3*day);
  assert.equal(t.data().stamps[activity].t,due);
  assert.equal(t.diagnostic().activeFailures.length,0);
  assert.deepEqual(await step(due+1),['session']);
});
test('263 transporte de sesión interrumpido no equivale a perder la cuenta',async()=>{
  const events=[event(7)],db=fixture({events,changes:[result(7,start-50000)]});
  const t=tab(db,{events,reply({id,n,network}){if(id==='session'&&n===1)throw network();}});
  await t.init();const r=await t.run();
  assert.equal(t.data().stopped,false);
  assert.equal(t.data().failures.session.code,'NETWORK');
  assert.notEqual(r.observation.session,'validated');
  assert.deepEqual(t.log.requests,['session']);assert.equal(t.data().store.auto[activity].t,start-50000);
  t.now(start+600000);
  assert.equal((await t.run()).observation.session,'validated');
  assert.equal(t.data().failures.session,undefined);
});
test('263 diagnóstico abierto, ocultar y reactivar la fila con cuatro estados mensuales',async()=>{
  const months=C.calendarMonths(start),missing=older,expired=current;
  const [fresh,bad]=months.map(m=>m.key).filter(k=>!pair.includes(k));
  const failed=[missing,expired,fresh,bad].map(m=>failure('calendar:'+m,start,{code:'HTTP',details:{http:429,retryAfterMs:300000}}));
  const db=fixture({old:[expired],missing:[missing],events:[event(7)],changes:[result(7,start-60000),failure(activity),...failed]});
  db[V].calendar[bad]=start-1;
  const t=tab(db,{at:start+60000});await t.init();const r=await t.run();
  assert.equal(r.calendarRequested,0);assert.equal(r.checked,0);
  const before=clone([db,t.log.requests,t.log.storage]);
  const d=t.diagnostic();assert.equal(d.activeFailures.length,5);
  assert.equal(d.recentIncidents.length,0);
  t.click('[data-open-diagnostic], [data-show-diagnostic]');t.ui('#ugr-diagnostic').toggle();
  for(const position of ['top','hidden','bottom','top']){
    t.view({position});const row=t.row(activity);
    assert.equal(row.dataset.id,activity);
    assert.equal(row.html.includes('Último intento fallido'),position!=='hidden');
    assert.equal(row.html.includes('Verificado el'),position!=='hidden');
    assert.match(row.html,/Espera activa.*1 min/);
    assert.match(t.summary,/copia vigente/);assert.match(t.summary,/copia vencida/);
    assert.match(t.summary,/sin sello válido/);assert.match(t.summary,/sin copia/);assert.match(t.summary,/4 min/);
    assert(t.ui('#ugr-diagnostic').open);
    assert.deepEqual(JSON.parse(t.ui('#ugr-diagnostics').textContent).activeFailures,d.activeFailures);
  }
  for(let i=0;i<8;i++){
    t.view({course:'8',activityTypes:['forum']});assert.equal(t.list.length,0);
    assert.deepEqual(t.diagnostic().activeFailures,d.activeFailures);
    t.view({});assert.equal(t.list.length,1);assert.equal(t.diagnostic().activeFailures.length,5);
  }
  assert.doesNotMatch(JSON.stringify(d),/2026-1|assign:|calendar:|ficticio|sesskey|userid|Curso |Trabajo /i);
  assert.deepEqual([db,t.log.requests,t.log.storage],before);
});
test('263 dos pestañas, la escritura manual sobrevive a la lectura anterior y al cierre',async()=>{
  const events=[event(7),event(90,'forum')],db=fixture({events,changes:[result(7,start-3*day),manual(90)]});
  const {a,b,idle}=pairedTabs(db,{events});
  await Promise.all([a.init(),b.init()]);
  const late=await a.oldRead();
  await b.api.changeManual('forum:90','no',true);
  await b.one(b.row(activity));await a.api.readCache();
  const fresh=clone(db);
  b.api.stop();await late();idle();
  assert.deepEqual(db,fresh);assert.equal(a.data().store.manual['forum:90'],'no');
  assert.equal(a.data().store.auto[activity].t,start-3*day);
  assert.equal(a.data().stamps[activity].stateAt,start-3*day);
  assert.equal(a.data().stamps[activity].t,start);
  assert.equal(a.log.requests.length,0);assert.equal(b.log.requests.filter(k=>k===activity).length,1);
});
test('263 sin confundir la actividad homónima de otra cuenta',async()=>{
  const events=[event(7),event(90,'forum')],p=account(43),db=fixture({events,changes:[result(7),manual(90)]});
  const alt=fixture({events,changes:[result(7,start-1500,false),{type:'manual',key:'forum:90',value:{participation:'no'}}]});
  db[p+'history']=alt[H];db[p+'verification']=alt[V];
  const second=clone([db[p+'history'],db[p+'verification']]);
  const a=tab(db,{events}),b=tab(db,{events,user:43});
  await Promise.all([a.init(),b.init()]);
  await a.one(a.row(activity));await b.api.readCache();
  assert.equal(a.data().store.manual['forum:90'],'yes');assert.equal(b.data().store.manual['forum:90'],'no');
  assert.equal(b.data().store.auto[activity].done,false);
  assert.deepEqual([db[p+'history'],db[p+'verification']],second);
});
test('263 datos incompletos no inventan entregas ni calificaciones',async()=>{
  const events=[event(7),event(8),event(90,'forum')];
  const db=fixture({events,changes:[result(7,start-60000),manual(90),null,{}, {type:'auto',key:other,value:{source:'moodle',t:'ayer'}},
    {type:'manual',key:'forum:90',value:{}},{type:'failure',key:activity,value:{t:'ayer'}}]});
  db[H].changes.find(v=>v?.key===current).value.items.push(null,{mod:'assign',id:'x'});
  db[V].records[other]={t:start+60000,stateAt:start,grade:'99'};
  db[V].records[activity]=null;
  const t=tab(db,{events});await t.init();
  assert.equal(t.data().store.manual['forum:90'],'yes');assert.equal(t.data().store.auto[activity].done,true);
  assert.equal(t.data().store.auto[other],undefined);
  assert(t.row(activity).html.includes('Verificado el'));
  t.view({},'desconocidas');assert.doesNotMatch(t.row(other).html,/Calificación|Verificado el|Entregada según/);
  assert.equal(t.log.storage.includes('set'),false);
});
for(const [key,schema] of [['history',2],['cache',3],['verification',2]]){
  test('263 preserva formato futuro de '+key+' sin escrituras',async()=>{
    const db=fixture();db[account(42)+key]={schema,future:{v:123}};
    const before=clone(db),t=tab(db);
    await assert.rejects(t.api.readCache());await t.api.load('refresh');
    assert.deepEqual(db,before);assert.deepEqual(t.log.requests,[]);assert(!t.log.storage.includes('set'));
  });
}

test('263 el render final absorbe el repintado pendiente, sin perder el foco',async()=>{
  const clock=visibilityClock(false),events=[event(7)],db=fixture({events,changes:[result(7,start-60000)]});
  const t=tab(db,{clock,events,monotonic:clock.now});await t.ready;t.view();
  await clock.advance(150,t,start);
  t.row(activity).button.focus();
  await t.api.load('refresh');
  const renders=t.data().metrics.renders,before=clone([db,t.log.requests]),html=t.row(activity).html;
  assert.equal(t.document.activeElement,t.row(activity).button);
  await clock.advance(150,t,start);
  assert.equal(t.row(activity).html,html);assert.deepEqual([db,t.log.requests],before);
  assert.equal(t.data().metrics.renders,renders);
  t.api.stop();assert.deepEqual(clock.remaining(),[]);
});

test('263 repintar el mismo estado no reescribe el aviso accesible ni confunde entregas',async()=>{
  const db=fixture({events:[event(7)],changes:[result(7,start-60000),failure(activity)]});
  const t=tab(db,{at:start+30000});await t.init();await t.run();
  const status=t.ui('.ugr-note');
  let updates=0,note=status.textContent;
  Object.defineProperty(status,'textContent',{get:()=>note,set:value=>{updates++;note=value;}});
  const before=clone([db,t.log.requests,t.log.storage]);
  t.row(activity).button.focus();
  for(let i=0;i<3;i++)t.api.render();
  assert.equal(t.document.activeElement,t.row(activity).button);
  assert.deepEqual([db,t.log.requests,t.log.storage],before);
  assert.equal(updates,0);
  assert.match(t.summary,/comprobación pendiente no significa que falte entregar/i);
  assert.match(t.row(activity).html,/Entregada según Moodle/);
});
