'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../core.js');
const origin='https://campus.example.test';
const prefix='ugr2:'+origin+':42:';
const now=Date.UTC(2026,10,11);
const old=now-220*86400e3;
const item=(id,mod='forum')=>({id:String(id),mod,cmid:String(id),name:'Ejemplo '+id,courseId:2,course:'Curso',due:Math.floor(old/1000),url:origin+'/mod/'+mod+'/view.php?id='+id,synced:old});
const failure={code:'SELECTOR_MISSING',t:old,retryAt:old+1800000,attempts:5,details:{forumContainers:1,forumAuthors:0}};

test('Las declaraciones explícitas se aíslan por cuenta y actividad y se retiran sin borrar evidencia',()=>{
  const history={schema:1,changes:[
    {type:'manual',key:'quiz:1',value:{participation:'yes',done:true}},
    {type:'manual',key:'quiz:1',value:{participation:'no',done:false}},
    {type:'auto',key:'quiz:1',value:{done:true,source:'moodle',t:old}},
    {type:'manual',key:'assign:1',value:{participation:'yes',done:true}},
    {type:'manual',key:'assign:1',value:null}
  ]};
  const raw={[prefix+'history']:history,[prefix+'manual:forum:1']:{done:false}};
  const saved=C.readState(raw,prefix,origin,now);
  assert.deepEqual(saved.manual,{'forum:1':false,'quiz:1':'no'});
  assert.deepEqual(C.readState(raw,'otra:',origin,now).manual,{});
  assert.deepEqual(C.completion(item(1,'quiz'),saved.manual['quiz:1'],saved.cache.auto['quiz:1']),{done:true,source:'moodle'});
  assert.deepEqual(C.completion(item(1,'quiz'),'no',{done:true,source:'unknown'}),{done:true,source:'historical_unknown'});
  assert.deepEqual(C.completion(item(1,'quiz'),'no',null),{done:false,source:'manual'});
  assert.equal(C.verificationDecision({item:item(1,'quiz'),manual:'no'}),'manual');
});

test('lectura aditiva determinista de claves 2.0.2, incluso datos antiguos y huérfanos',()=>{
  const raw={
    [prefix+'cache']:{schema:2,updated:old,months:{'2026-3':{t:old,items:[item(1),item(2),item(3)]}},auto:{'forum:1':{done:true,source:'heuristic',t:old},'forum:2':{done:true,t:old},'assign:9':{done:true,t:old,source:'moodle'}}},
    [prefix+'manual:forum:1']:{done:false,t:old},
    [prefix+'manual:forum:3']:{done:true},
    [prefix+'failures']:{'forum:1':failure},
    [prefix+'preferences']:{example:42},
    ['ugr2:'+origin+':99:manual:forum:2']:{done:false,t:old}
  };
  const original=structuredClone(raw);
  const saved=C.readState(raw,prefix,origin,now);
  assert.deepEqual(C.readState(raw,prefix,origin,now),saved);
  assert.deepEqual(raw,original);
  assert.deepEqual(saved.cache.months['2026-3'].items.map(i=>[i.id,i.due]),['1','2','3'].map(id=>[id,Math.floor(old/1000)]));
  assert.deepEqual(saved.failures['forum:1'],failure);
  assert.equal(saved.cache.auto['assign:9'].done,true);
  assert.deepEqual(C.completion(item(1),saved.manual['forum:1'],saved.cache.auto['forum:1']),{done:false,source:'manual'});
  assert.deepEqual(C.completion(item(2),saved.manual['forum:2'],saved.cache.auto['forum:2']),{done:true,source:'historical_unknown'});
  assert.deepEqual(C.completion(item(3),saved.manual['forum:3']),{done:true,source:'manual'});
  assert.deepEqual(C.completion(item(4)),{done:false,source:'manual_pending'});
});

test('un cambio de calendario y una verificación nueva mantienen la evidencia anterior',()=>{
  const oldEvent=item(1,'assign'), newEvent={...oldEvent,due:oldEvent.due+3600,synced:now};
  const before={schema:2,months:{'2026-11':{t:old,items:[oldEvent,item(2)]}},auto:{'assign:1':{done:true,t:old,source:'moodle'}}};
  const changes=[
    {type:'month',key:'2026-11',value:{t:now,items:[newEvent],activeIds:['1']}},
    {type:'auto',key:'assign:1',value:{done:false,t:now,source:'moodle'}},
    {type:'failure',key:'assign:1',value:failure},
    {type:'failure',key:'assign:1',value:null},
    {type:'manual',key:'forum:2',value:{done:true,t:now}},
    {type:'manual',key:'forum:2',value:{done:false,t:now}}
  ];
  const data={[prefix+'cache']:before,[prefix+'history']:{schema:1,changes}};
  const original=structuredClone(data);
  const saved=C.readState(data,prefix,origin,now);
  assert.deepEqual(saved.cache.months['2026-11'].items.map(i=>i.id),['1','2']);
  assert.deepEqual(saved.cache.months['2026-11'].activeIds,['1']);
  assert.equal(saved.cache.months['2026-11'].items[0].due,newEvent.due);
  assert.equal(saved.cache.auto['assign:1'].done,false);
  assert.equal(saved.failures['assign:1'],undefined);
  assert.equal(saved.manual['forum:2'],false);
  assert.deepEqual(data,original);
});

test('formato futuro de historial bloquea la escritura sin alterar la entrada',()=>{
  const data={[prefix+'history']:{schema:9,changes:[{unknown:'mantener'}]}};
  const copy=structuredClone(data);
  assert.throws(()=>C.readState(data,prefix,origin,now),/formato no compatible/);
  assert.deepEqual(data,copy);
});

test('explicitNegativeEvidence distingue evidencia negativa explícita de estados opacos, ausentes o no soportados',()=>{
  const assign=item(1,'assign'), quiz=item(2,'quiz'), feedback=item(3,'feedback'), forum=item(4,'forum');
  // Evidencia negativa explícita admitida
  assert.equal(C.explicitNegativeEvidence(assign,{done:false,source:'moodle',t:now}),true);
  assert.equal(C.explicitNegativeEvidence(assign,{done:false,source:'moodle',t:now,evaluationGrade:'0,00 / 10,00'}),true);
  assert.equal(C.explicitNegativeEvidence(assign,{done:false,source:'moodle',t:now,assignAvailability:'add_submission'}),true);
  assert.equal(C.explicitNegativeEvidence(assign,{done:false,source:'moodle',t:now,assignAvailability:'group_blocked'}),true);
  assert.equal(C.explicitNegativeEvidence(assign,{done:false,source:'moodle',t:now,assignAvailability:'no_submission_option'}),true);
  assert.equal(C.explicitNegativeEvidence(quiz,{done:false,source:'moodle',t:now}),true);
  assert.equal(C.explicitNegativeEvidence(quiz,{done:false,source:'moodle',t:now,absence:'quiz_no_attempts'}),true);
  assert.equal(C.explicitNegativeEvidence(quiz,{done:false,source:'moodle',t:now,absence:'quiz_no_attempts',available:true}),true);

  // Evidencia positiva explícita nunca es negativa
  assert.equal(C.explicitNegativeEvidence(assign,{done:true,source:'moodle',t:now}),false);
  assert.equal(C.explicitNegativeEvidence(quiz,{done:true,source:'moodle',t:now}),false);
  assert.equal(C.explicitNegativeEvidence(feedback,{done:true,source:'moodle',t:now}),false);

  // Restricciones temporales, indisponibilidad, cierres opacos y estados no reconocidos se excluyen
  for(const status of [
    null,undefined,{},{done:false,source:'unknown',t:now},{done:false,source:'heuristic',t:now},
    {done:false,source:'moodle',t:now,absence:'quiz_not_yet_open',quizOpenAt:now+60000},
    {done:false,source:'moodle',t:now,absence:'quiz_scheduled',quizOpenAt:now+60000},
    {done:false,source:'moodle',t:now,absence:'quiz_unavailable'},
    {done:false,source:'moodle',t:now,absence:'quiz_closed_unknown'},
    {done:false,source:'moodle',t:now,absence:'estado_desconocido'},
    {done:false,source:'moodle',t:now,quizOpenAt:now+60000}
  ])assert.equal(C.explicitNegativeEvidence(quiz,status),false);

  // assign rechaza estados anómalos o fuentes no Moodle
  for(const status of [
    null,undefined,{done:false,source:'unknown',t:now},{done:false,source:'heuristic',t:now},
    {done:false,source:'moodle',t:now,absence:'quiz_no_attempts'},
    {done:false,source:'moodle',t:now,feedbackState:'closed'}
  ])assert.equal(C.explicitNegativeEvidence(assign,status),false);

  // feedback (todos los estados), forum y módulos desconocidos nunca aportan evidencia negativa explícita
  for(const feedbackState of ['available','in_progress','not_yet_open','closed','restricted','unknown',undefined]){
    assert.equal(C.explicitNegativeEvidence(feedback,{done:false,source:'moodle',t:now,...(feedbackState?{feedbackState}:{})}),false);
  }
  assert.equal(C.explicitNegativeEvidence(forum,{done:false,source:'moodle',t:now}),false);
  assert.equal(C.explicitNegativeEvidence(forum,{done:false,source:'heuristic',t:now}),false);
  assert.equal(C.explicitNegativeEvidence({mod:'choice',cmid:'9'},{done:false,source:'moodle',t:now}),false);
  assert.equal(C.explicitNegativeEvidence(null,{done:false,source:'moodle',t:now}),false);
});

test('evaluationGrade conserva done=false en completion y preserva la política de verificación y refresh',()=>{
  const assign=item(5,'assign');
  const graded={done:false,source:'moodle',t:now-60000,evaluationGrade:'9,00 / 10,00'};
  assert.deepEqual(C.completion(assign,undefined,graded),{done:false,source:'moodle'});
  assert.deepEqual(C.completion(assign,'no',graded),{done:false,source:'manual'});
  assert.deepEqual(C.completion(assign,false,graded),{done:false,source:'manual'});
  assert.deepEqual(C.completion(assign,'yes',graded),{done:true,source:'manual'});
  assert.deepEqual(C.completion(assign,true,graded),{done:true,source:'manual'});
  for(const manual of ['yes','no',true,false]){
    assert.equal(C.verificationDecision({item:assign,status:graded,manual,now}),'manual');
  }
  const plan=C.planRefresh([{it:{...assign,due:now/1000},closeAt:null}],{
    auto:{'assign:5':graded},manual:{},failures:{},stamps:{'assign:5':{t:graded.t,stateAt:graded.t}},lastBatchAt:0,now
  });
  assert.equal(plan.eligible.size,0);
  assert.equal(plan.selected.size,0);
});

test('clean() y readState() degradan estados negativos desconocidos o inconsistentes a unknown de forma idempotente',()=>{
  const quiz=item(2,'quiz'), assign=item(1,'assign');
  const rawAuto={
    'quiz:2':{done:false,source:'moodle',t:now,absence:'estado_desconocido'},
    'quiz:3':{done:false,source:'moodle',t:now,quizOpenAt:now+60000},
    'quiz:4':{done:false,source:'moodle',t:now},
    'quiz:5':{done:false,source:'moodle',t:now,absence:'quiz_no_attempts',available:true},
    'quiz:6':{done:false,source:'moodle',t:now,absence:'quiz_not_yet_open',quizOpenAt:now+60000},
    'assign:1':{done:false,source:'moodle',t:now,absence:'quiz_no_attempts'},
    'assign:2':{done:false,source:'moodle',t:now,feedbackState:'closed'},
    'assign:3':{done:false,source:'moodle',t:now,evaluationGrade:'0 / 10'}
  };
  const once=C.clean({schema:2,months:{},auto:rawAuto,updated:now},origin,now);
  const twice=C.clean(once,origin,now);
  assert.deepEqual(twice,once);

  // Estados desconocidos o inconsistentes se degradan a unknown sin retener cadenas arbitrarias ni activar evidencia negativa
  for(const [k,it] of [['quiz:2',quiz],['quiz:3',item(3,'quiz')],['assign:1',assign],['assign:2',item(2,'assign')]]){
    assert.deepEqual(once.auto[k],{done:false,t:now,source:'unknown'});
    assert.equal(C.explicitNegativeEvidence(it,once.auto[k]),false);
    assert.equal(C.explicitNegativeEvidence(it,twice.auto[k]),false);
  }
  // Estados válidos conservan su comportamiento exacto tras clean() repetido
  assert.equal(C.explicitNegativeEvidence(item(4,'quiz'),once.auto['quiz:4']),true);
  assert.equal(C.explicitNegativeEvidence(item(5,'quiz'),once.auto['quiz:5']),true);
  assert.equal(C.explicitNegativeEvidence(item(6,'quiz'),once.auto['quiz:6']),false);
  assert.equal(C.explicitNegativeEvidence(item(3,'assign'),once.auto['assign:3']),true);

  // Persistencia y reproducción mediante readState() (caché base e historial)
  const persisted=C.readState({
    [prefix+'cache']:{schema:2,months:{},auto:{'quiz:2':{done:false,source:'moodle',t:now,absence:'otro_valor'}}},
    [prefix+'history']:{schema:1,changes:[
      {type:'auto',key:'quiz:3',value:{done:false,source:'moodle',t:now,absence:'futuro_invalido'}}
    ]}
  },prefix,origin,now);
  assert.deepEqual(persisted.cache.auto['quiz:2'],{done:false,t:now,source:'unknown'});
  assert.deepEqual(persisted.cache.auto['quiz:3'],{done:false,t:now,source:'unknown'});
  assert.equal(C.explicitNegativeEvidence(quiz,persisted.cache.auto['quiz:2']),false);
  assert.equal(C.explicitNegativeEvidence(item(3,'quiz'),persisted.cache.auto['quiz:3']),false);
});

test('P1d-A prioriza en urgent una tarea vencida calificada sin envío del otro parcial y actualiza contadores al declararla',()=>{
  const boundaryDay='2026-11-10';
  const overdueOther={...item(10,'assign'),due:Math.floor((now-3*86400e3)/1000)}; // p1 (otro tramo), vencida
  const focused=Array.from({length:5},(_,i)=>({...item(11+i,'assign'),due:Math.floor((now+(10+i)*86400e3)/1000)})); // p2 (enfocado), >7d
  const prefs=C.presentation({schema:1,secondTermStart:boundaryDay,termFocus:'p2',limit:5});

  const before=C.termPresentation([
    ...focused.map(it=>({it,b:'proximas',awaitingConfirmation:false})),
    {it:overdueOther,b:'atrasadas',awaitingConfirmation:false}
  ],['pendientes'],prefs,now);
  assert.deepEqual(before.list.map(it=>it.cmid),['10','11','12','13','14']);
  assert.equal(before.total,6);
  assert.equal(before.outside,1);
  assert.equal(before.overdueOutside,1);
  assert.equal(before.hiddenPending,1);

  // Tras declaración manual positiva, pasa a entregadas y deja de contar como atrasada del otro tramo
  const afterPending=C.termPresentation([
    ...focused.map(it=>({it,b:'proximas',awaitingConfirmation:false})),
    {it:overdueOther,b:'entregadas',awaitingConfirmation:false}
  ],['pendientes'],prefs,now);
  assert.deepEqual(afterPending.list.map(it=>it.cmid),['11','12','13','14','15']);
  assert.equal(afterPending.outside,0);
  assert.equal(afterPending.overdueOutside,0);
  assert.equal(afterPending.hiddenPending,0);
  const afterDelivered=C.termPresentation([
    ...focused.map(it=>({it,b:'proximas',awaitingConfirmation:false})),
    {it:overdueOther,b:'entregadas',awaitingConfirmation:false}
  ],['entregadas'],prefs,now);
  assert.deepEqual(afterDelivered.list.map(it=>it.cmid),['10']);
  assert.equal(afterDelivered.outside,1);
  assert.equal(afterDelivered.overdueOutside,0);
});
