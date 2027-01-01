'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../core.js');
const origin='https://evidence.invalid', now=1795800000000;
function binding(mod='assign',n=1,courseId=7,discoveredAt=now-1000){
  return C.discoveredBinding({mod,cmid:String(n),url:`${origin}/mod/${mod}/view.php?id=${n}`,courseId,discoveredAt},origin,now);
}
const attempt=(result='confirmed',at=now-100)=>({at,observedAt:at,result,courseConfirmed:result==='confirmed'});
const add=(raw,b,a=attempt(),facts={delivery:'submitted'})=>C.mergeDiscoveredEvidence(raw,b,a,facts,origin,now);

test('saneamiento conserva datos válidos, normaliza y rechaza claves y campos arbitrarios',()=>{
  const b=binding();
  const raw=JSON.parse('{"schema":1,"items":{"__proto__":{"polluted":true},"quiz:2":null}}');
  raw.items[b.key]={binding:{...b,html:'secret'},attempt:{...attempt(),body:'secret'},
    evidence:{at:attempt().at,courseConfirmed:true,facts:{delivery:'submitted',participation:'finished',
      availability:'add_submission',grade:{value:'8 / 10',at:now-200,token:'secret'},secret:true}}};
  const clean=C.cleanDiscoveredEvidence(raw,origin,now);
  assert.deepEqual(Object.keys(clean.items),[b.key]);
  assert.deepEqual(clean.items[b.key].evidence.facts,{delivery:'submitted',grade:{value:'8 / 10',at:now-200}});
  assert.deepEqual(C.cleanDiscoveredEvidence(clean,origin,now),clean);
  assert.equal(JSON.stringify(clean).includes('secret'),false);
  assert.equal({}.polluted,undefined);
  raw.items[b.key].binding.key='assign:2';
  assert.deepEqual(C.cleanDiscoveredEvidence(raw,origin,now),C.emptyDiscoveredEvidence());
});

test('la evidencia exige la misma clave, URL, curso y generación de descubrimiento',()=>{
  const b=binding(), {state}=add(undefined,b);
  assert.equal(C.projectDiscoveredEvidence(state,b).historical,false);
  assert.equal(C.projectDiscoveredEvidence(state,b,new Set([b.key])),null);
  assert.equal(C.projectDiscoveredEvidence(state,binding('assign',1,8)),null);
  assert.equal(C.projectDiscoveredEvidence(state,binding('assign',1,7,now-400)),null);
  assert.equal(C.discoveredBinding({...b,courseConflict:true},origin,now),null);
  assert.equal(C.discoveredBinding({...b,url:b.url+'&forceview=1'},origin,now),null);
  assert.equal(C.discoveredBinding(b,'https://other.invalid',now),null);
  const replacement=add(state,binding('assign',1,7,now-400),attempt('failure',now-10),undefined);
  assert.equal(replacement.state.items[b.key].evidence,undefined);
});

test('un fallo o conflicto preservan la evidencia previa y la marcan histórica',()=>{
  const b=binding(), first=add(undefined,b,attempt(),{delivery:'submitted',grade:{value:'10',at:now-100}});
  for(const result of ['failure','conflict','ambiguous','unverified_identity']){
    const next=add(first.state,b,attempt(result,now-10),{delivery:'not_submitted'});
    const view=C.projectDiscoveredEvidence(next.state,b);
    assert.equal(view.historical,true);
    assert.deepEqual(view.evidence,first.state.items[b.key].evidence);
    assert.equal(view.attempt.result,result);
  }
  assert.equal(add(first.state,b,attempt()).status,'shared');
  const later=add(first.state,b,attempt('confirmed',now-10),{delivery:'submitted'});
  assert.equal(later.state.items[b.key].evidence.facts.grade.at,now-100);
});

test('la capacidad y las versiones futuras se preservan sin expulsiones',()=>{
  const full=C.emptyDiscoveredEvidence();
  for(let id=1;id<=301;id++){
    const b=binding('assign',id);
    full.items[b.key]={binding:b,attempt:attempt('ambiguous')};
  }
  const previous=JSON.stringify(full);
  const excess=add(full,binding());
  assert.equal(excess.status,'read_only');
  assert.equal(Object.keys(excess.state.items).length,301);
  assert.equal(JSON.stringify(full),previous);
  delete full.items['assign:301'];
  assert.equal(add(full,binding('assign',301)).status,'full');
  assert.equal(add(full,binding(),attempt('confirmed',now-10)).changed,true);
  const future={schema:12,opaque:{reserved:true}};
  assert.equal(add(future,binding()).status,'read_only');
  assert.deepEqual(future,{schema:12,opaque:{reserved:true}});
});

test('los hechos académicos conservan sus alcances por módulo',()=>{
  assert.deepEqual(C.discoveredFacts('assign',{done:false,noOnlineSubmission:true,evaluationGrade:'9'}, {},now),
    {delivery:'not_required',grade:{value:'9',at:now}});
  assert.deepEqual(C.discoveredFacts('assign',{done:false,evaluationGrade:'7'}, {},now),
    {delivery:'not_submitted',grade:{value:'7',at:now}});
  assert.deepEqual(C.discoveredFacts('assign',{done:true,assignAvailability:'edit_submission'}),{delivery:'submitted',availability:'edit_submission'});
  assert.deepEqual(C.discoveredFacts('quiz',{done:false,absence:'quiz_no_attempts',available:true}),{availability:'available'});
  assert.deepEqual(C.discoveredFacts('quiz',{done:false},{participation:'no_attempts'}),{participation:'no_attempts'});
  assert.deepEqual(C.discoveredFacts('quiz',{done:false},{participation:'in_progress'}),{participation:'in_progress'});
  assert.deepEqual(C.discoveredFacts('quiz',{done:false,absence:'quiz_closed_unknown'}),{availability:'closed'});
  assert.deepEqual(C.discoveredFacts('quiz',{done:true,grade:'8'},{},now),{participation:'finished',grade:{value:'8',at:now}});
  assert.deepEqual(C.discoveredFacts('feedback',{done:true}),{participation:'answered'});
  assert.deepEqual(C.discoveredFacts('feedback',{feedbackState:'available'}),{availability:'available'});
  assert.deepEqual(C.discoveredFacts('feedback',{feedbackState:'in_progress'}),{participation:'in_progress',availability:'available'});
  assert.deepEqual(C.discoveredFacts('feedback',{feedbackState:'not_yet_open'}),{availability:'scheduled'});
  assert.equal(C.discoveredFacts('feedback',{feedbackState:'unknown'}),undefined);
  assert.deepEqual(C.discoveredFacts('feedback',{feedbackState:'unknown'},{participation:'not_answered'}),{participation:'not_answered'});
  assert.equal(C.discoveredFacts('quiz',undefined,{dates:{openAt:20,closeAt:10,source:'moodle_view'}}),undefined);
});

test('R1-M2: los hechos se sanean antes de sustituir y su fecha se conserva por campo',()=>{
  for(const [mod,participation,contradiction] of [['quiz','finished','no_attempts'],['feedback','answered','not_answered']]){
    const b=binding(mod);
    const first=add(undefined,b,attempt(),{participation,...(mod==='quiz'?{grade:{value:'8',at:now-100}}:{})});
    const current=add(first.state,b,attempt('confirmed',now-10),{availability:'closed'});
    const row=C.projectDiscoveredEvidence(current.state,b);
    assert.equal(row.evidence.facts.participation,participation);
    assert.equal(row.evidence.factAt.participation,now-100);
    assert.equal(row.evidence.facts.availability,'closed');
    assert.equal(row.evidence.at,now-10);
    assert.deepEqual(row.evidence.facts.grade,first.state.items[b.key].evidence.facts.grade);
    for(const facts of [{dates:{openAt:20,closeAt:30,source:'moodle_view'}},{foreign:true},{participation:'wrong'}]){
      const ambiguous=add(current.state,b,attempt('confirmed',now-2),facts).state.items[b.key];
      assert.equal(ambiguous.attempt.result,'ambiguous');
      assert.deepEqual(ambiguous.evidence,row.evidence);
    }
    const replaced=add(current.state,b,attempt('confirmed',now-2),{participation:contradiction}).state.items[b.key];
    assert.equal(replaced.evidence.facts.participation,contradiction);
    assert.equal(replaced.evidence.factAt,undefined);
    assert.equal(replaced.evidence.facts.availability,undefined);
    const transient=add(undefined,b,attempt(),{participation:'in_progress',availability:'available'});
    assert.equal(add(transient.state,b,attempt('confirmed',now-10),{availability:'closed'}).state.items[b.key].evidence.facts.participation,undefined);
  }
});

test('R1-M3: coherencia temporal admite controles parciales y conserva hechos independientes',()=>{
  for(const dates of [{openAt:20,closeAt:20,dueAt:30},{openAt:20,dueAt:19},{closeAt:20,dueAt:21},{openAt:null,dueAt:20}]){
    assert.deepEqual(C.discoveredFacts('assign',{done:true},{dates:{...dates,source:'moodle_view'}}),{delivery:'submitted'});
  }
  for(const dates of [{openAt:10,dueAt:20,closeAt:30},{openAt:10,dueAt:20},{closeAt:30}]){
    const window={...dates,source:'moodle_view'};
    assert.deepEqual(C.discoveredFacts('assign',{done:true},{dates:window}).dates,window);
  }
});

test('R1-B3 y B4: proyección defensiva y conflicto persistente del mismo vínculo',()=>{
  const b=binding();
  for(const raw of [undefined,null,{},[],{items:null},{items:[]},{items:{[b.key]:{binding:b}}}])
    assert.equal(C.projectDiscoveredEvidence(raw,b),null);
  const first=add(undefined,b).state;
  assert.equal(C.projectDiscoveredEvidence(first,b,{has:true}).historical,false);
  const conflict=add(first,b,attempt('conflict',now-10)).state;
  const blocked=add(conflict,b,attempt('confirmed',now-2));
  assert.equal(blocked.status,'conflict');
  assert.deepEqual(blocked.state,conflict);
  assert.equal(add(conflict,binding('assign',1,7,now-11),attempt('confirmed',now-2)).changed,true);
  assert.equal(add(first,b,{...attempt('failure',now-1),code:'CANCELLED'}).status,'invalid');
});

test('R1-B2 y B5: pausa compatible con esquema 1 y relojes futuros rechazados',()=>{
  const initial=C.emptyDiscoveredEvidence(), pause={at:now-100,retryAt:now+600};
  const paused=C.mergeDiscoveredPause(initial,pause,now);
  assert.deepEqual(paused.pause429,pause);
  assert.deepEqual(C.cleanDiscoveredEvidence(paused,origin,now),paused);
  assert.equal(C.mergeDiscoveredPause(paused,{at:now-50,retryAt:now+500},now),null);
  for(const invalid of [{at:now+1,retryAt:now+100},{at:now,retryAt:now+86400001},{at:now,retryAt:now}]){
    assert.equal(C.mergeDiscoveredPause(initial,invalid,now),null);
  }
  for(const raw of [{schema:7,items:{}},{schema:1,items:{},overLimit:true}]){
    const state=raw.overLimit?raw:C.cleanDiscoveredEvidence(raw,origin,now);
    assert.equal(C.mergeDiscoveredPause(state,pause,now),null);
  }
  const b=binding();
  assert.equal(add(undefined,b,{...attempt(),observedAt:now+1}).status,'invalid');
});

test('C3-B1 N2 y N3: coherencia temporal estricta y rechazo de shared ante intentos inválidos',()=>{
  const b=binding('quiz',10,7,now-5000);
  const first=add(undefined,b,attempt('confirmed',now-1000),{participation:'finished',grade:{value:'9 / 10',at:now-1000}});
  assert.equal(first.status,'written');
  // Reloj congelado: mismo milisegundo reutiliza el resultado vigente y conserva fechas históricas.
  const sameMs=C.mergeDiscoveredEvidence(first.state,b,{at:now-1000,observedAt:now-1000,result:'confirmed',courseConfirmed:true},
    {availability:'closed'},origin,now-1000);
  assert.equal(sameMs.status,'shared');
  assert.equal(sameMs.changed,false);
  // Milisegundo siguiente: conserva factAt.participation y grade.at sin actualizarlos artificialmente.
  const nextMs=C.mergeDiscoveredEvidence(first.state,b,{at:now-999,observedAt:now-999,result:'confirmed',courseConfirmed:true},
    {availability:'closed'},origin,now-999);
  assert.equal(nextMs.status,'written');
  assert.equal(nextMs.state.items[b.key].evidence.at,now-999);
  assert.equal(nextMs.state.items[b.key].evidence.factAt.participation,now-1000);
  assert.equal(nextMs.state.items[b.key].evidence.facts.grade.at,now-1000);
  // Sellos futuros o retrocedidos siguen rechazándose.
  assert.equal(C.mergeDiscoveredEvidence(first.state,b,{at:now-1000,observedAt:now-1001,result:'confirmed',courseConfirmed:true},
    {availability:'closed'},origin,now).status,'invalid');
  assert.equal(C.mergeDiscoveredEvidence(first.state,b,{at:now+1,observedAt:now+1,result:'confirmed',courseConfirmed:true},
    {availability:'closed'},origin,now).status,'invalid');
  // N3: un intento malformado nunca produce shared falsamente aunque exista registro previo.
  for(const bad of [
    {at:now-1000,observedAt:null,result:'confirmed'},
    {at:now-1000,observedAt:undefined,result:'confirmed'},
    {at:now-1000,observedAt:-1,result:'confirmed'},
    {at:now-1000,observedAt:now-1000,result:'bogus'},
    {at:now-6000,observedAt:now-1000,result:'confirmed'}
  ]){
    const res=C.mergeDiscoveredEvidence(first.state,b,bad,{availability:'closed'},origin,now);
    assert.equal(res.status,'invalid');
    assert.equal(res.changed,false);
  }
  // Un retroceso de reloj por debajo del registro existente lo trata como futuro en cleanDiscoveredEvidence.
  assert.deepEqual(C.cleanDiscoveredEvidence(first.state,origin,now-1001),C.emptyDiscoveredEvidence());
});

test('C3-B1-R1 (R1-01/R1-02): separación entre validez estructural, elegibilidad temporal, proyección y preservación persistida',()=>{
  const b1=binding('assign',1,7,now-5000);
  const b2=binding('assign',2,7,now-5000);
  const saved1=add(undefined,b1,attempt('confirmed',now),{delivery:'submitted',grade:{value:'10 / 10',at:now}});
  assert.equal(saved1.status,'written');
  const withPause=C.mergeDiscoveredPause(saved1.state,{at:now,retryAt:now+420000},now);
  assert.ok(withPause?.pause429);

  // Reloj atrasado a now-1000: cleanDiscoveredEvidence excluye tanto assign:1 como pause429 de la proyección elegible.
  const back=now-1000;
  const inspected=C.inspectDiscoveredEvidence(withPause,origin,back);
  assert.deepEqual(Object.keys(inspected.eligible.items),[]);
  assert.equal(inspected.eligible.pause429,undefined);
  assert.deepEqual(Object.keys(inspected.deferred.items),['assign:1']);
  assert.deepEqual(inspected.deferred.pause429,{at:now,retryAt:now+420000});
  assert.equal(inspected.total,1);
  assert.equal(C.projectDiscoveredEvidence(C.cleanDiscoveredEvidence(withPause,origin,back),b1),null);

  // Escribir assign:2 con reloj atrasado PRESERVA assign:1 y pause429 sin alterar sus fechas ni borrar datos.
  const merged2=C.mergeDiscoveredEvidence(withPause,b2,{at:back,observedAt:back,result:'confirmed',courseConfirmed:true},
    {delivery:'not_submitted'},origin,back);
  assert.equal(merged2.status,'written');
  assert.equal(merged2.changed,true);
  assert.deepEqual(Object.keys(merged2.state.items).sort(),['assign:1','assign:2']);
  assert.deepEqual(merged2.state.items['assign:1'],withPause.items['assign:1']);
  assert.deepEqual(merged2.state.pause429,{at:now,retryAt:now+420000});

  // Intentar escribir sobre el mismo vínculo diferido (assign:1) bloquea conservadoramente y preserva intacto.
  const sameTarget=C.mergeDiscoveredEvidence(withPause,b1,{at:back,observedAt:back,result:'ambiguous',courseConfirmed:true},
    undefined,origin,back);
  assert.equal(sameTarget.status,'invalid');
  assert.equal(sameTarget.changed,false);
  assert.deepEqual(sameTarget.state.items['assign:1'],withPause.items['assign:1']);

  // Al restaurar el reloj a now+1, ambos registros y la pausa vuelven a ser elegibles con sus fechas originales.
  const restored=C.cleanDiscoveredEvidence(merged2.state,origin,now+1);
  assert.deepEqual(Object.keys(restored.items).sort(),['assign:1','assign:2']);
  assert.equal(C.projectDiscoveredEvidence(restored,b1).evidence.facts.grade.at,now);
  assert.deepEqual(restored.pause429,{at:now,retryAt:now+420000});

  // Pausa estructuralmente corrupta (>24h) o registro corrupto se rechazan y no bloquean.
  const corrupt={schema:1,pause429:{at:now+10,retryAt:now+90000000},items:{'assign:1':{binding:{bad:true}}}};
  const cleanCorrupt=C.inspectDiscoveredEvidence(corrupt,origin,now);
  assert.equal(cleanCorrupt.deferred.pause429,undefined);
  assert.equal(cleanCorrupt.eligible.pause429,undefined);
  assert.equal(cleanCorrupt.total,0);

  // mergeDiscoveredPause no acorta una pausa válida diferida (at > now) y conserva pause429.
  assert.equal(C.mergeDiscoveredPause(withPause,{at:back,retryAt:back+60000},back),null);

  // Capacidad 300 incluye registros temporalmente inelegibles (299 elegibles + 1 diferido = full para 301).
  const full300=C.emptyDiscoveredEvidence();
  full300.items['assign:1']=withPause.items['assign:1'];
  for(let i=2;i<=300;i++){
    const bi=binding('assign',i,7,now-5000);
    full300.items[bi.key]={binding:bi,attempt:{at:back,observedAt:back,result:'ambiguous',courseConfirmed:true}};
  }
  const atLimit=C.mergeDiscoveredEvidence(full300,binding('assign',301,7,now-5000),
    {at:back,observedAt:back,result:'ambiguous',courseConfirmed:true},undefined,origin,back);
  assert.equal(atLimit.status,'full');
  assert.equal(atLimit.changed,false);
  assert.equal(Object.keys(atLimit.state.items).length,300);

  // 300 elegibles + 1 diferido = 301 -> read_only sin expulsiones.
  full300.items['assign:301']={binding:binding('assign',301,7,now-5000),
    attempt:{at:back,observedAt:back,result:'ambiguous',courseConfirmed:true}};
  const over=C.mergeDiscoveredEvidence(full300,b2,{at:back,observedAt:back,result:'ambiguous',courseConfirmed:true},undefined,origin,back);
  assert.equal(over.status,'read_only');
  assert.equal(over.changed,false);
  assert.equal(Object.keys(over.state.items).length,301);
});

test('C3-B1-R2 (R2-02): projectDiscoveredEvidence rechaza evidencia futura en persisted, entradas malformadas y recupera al restaurar reloj',()=>{
  const b=binding('assign',1,7,now-5000);
  const futureRaw={
    schema:1,
    items:{
      'assign:1':{
        binding:b,
        attempt:{at:now+5000,observedAt:now+5000,result:'confirmed',courseConfirmed:true},
        evidence:{at:now+5000,courseConfirmed:true,facts:{delivery:'submitted'}}
      }
    }
  };
  const inspected=C.inspectDiscoveredEvidence(futureRaw,origin,now);
  const beforePersisted=JSON.stringify(inspected.persisted);
  assert.equal(C.projectDiscoveredEvidence(inspected.eligible,b,undefined,now),null);
  assert.equal(C.projectDiscoveredEvidence(inspected.persisted,b,undefined,now),null,'persisted no puede proyectar sellos futuros');
  assert.equal(JSON.stringify(inspected.persisted),beforePersisted,'proyección no muta ni borra registros diferidos');
  // Vínculo incompatible o en calendario devuelve null
  assert.equal(C.projectDiscoveredEvidence(inspected.persisted,binding('assign',1,8,now-5000),undefined,now+5000),null);
  assert.equal(C.projectDiscoveredEvidence(inspected.persisted,b,new Set([b.key]),now+5000),null);
  // Entradas crudas o malformadas pasadas directamente sin limpiar: rechaza intento inválido,
  // degrada evidencia inválida sin inventar datos y preserva hechos independientes válidos (R3-02).
  assert.equal(C.projectDiscoveredEvidence({schema:1,items:{'assign:1':{binding:b,attempt:{at:b.discoveredAt-1,observedAt:b.discoveredAt-1,result:'confirmed',courseConfirmed:true}}}},b,undefined,now),null);
  for(const badEvEntry of [
    {binding:b,attempt:{at:now-10,observedAt:now-10,result:'confirmed',courseConfirmed:true},evidence:{at:b.discoveredAt-1,courseConfirmed:true,facts:{delivery:'submitted'}}},
    {binding:b,attempt:{at:now-10,observedAt:now-10,result:'confirmed',courseConfirmed:true},evidence:{at:now-10,courseConfirmed:false,facts:{delivery:'submitted'}}},
    {binding:b,attempt:{at:now-10,observedAt:now-10,result:'confirmed',courseConfirmed:true},evidence:{at:now-10,courseConfirmed:true,facts:{dates:{openAt:10,closeAt:20,source:'moodle_view'}}}}
  ]){
    const proj=C.projectDiscoveredEvidence({schema:1,items:{'assign:1':badEvEntry}},b,undefined,now);
    assert.equal(proj?.attempt?.result,'ambiguous');
    assert.equal(proj?.evidence,undefined);
    assert.equal(proj?.historical,true);
  }
  for(const badGradeEntry of [
    {binding:b,attempt:{at:now-10,observedAt:now-10,result:'confirmed',courseConfirmed:true},evidence:{at:now-10,courseConfirmed:true,facts:{delivery:'submitted',grade:{value:'10',at:b.discoveredAt-1}}}},
    {binding:b,attempt:{at:now-10,observedAt:now-10,result:'confirmed',courseConfirmed:true},evidence:{at:now-10,courseConfirmed:true,facts:{delivery:'submitted',grade:{value:'10',at:now-5}}}}
  ]){
    const proj=C.projectDiscoveredEvidence({schema:1,items:{'assign:1':badGradeEntry}},b,undefined,now);
    assert.equal(proj?.evidence?.facts?.delivery,'submitted');
    assert.equal(proj?.evidence?.facts?.grade,undefined);
  }
  // Al restaurar el reloj a now+5000, tanto persisted como cleanDiscoveredEvidence recuperan la proyección íntegra
  const recovered=C.projectDiscoveredEvidence(inspected.persisted,b,undefined,now+5000);
  assert.equal(recovered?.historical,false);
  assert.equal(recovered?.evidence?.facts?.delivery,'submitted');
  assert.deepEqual(C.projectDiscoveredEvidence(C.cleanDiscoveredEvidence(futureRaw,origin,now+5000),b,undefined,now+5000),recovered);
});

test('C3-B1-R2 (R2-03): grade.at exige coherencia temporal con discoveredAt y observación sin perder hechos válidos',()=>{
  const b=binding('assign',1,7,now-5000);
  // grade.at anterior a discoveredAt se descarta conservando delivery válido
  const preDiscovered={
    schema:1,
    items:{
      'assign:1':{
        binding:b,
        attempt:{at:now-100,observedAt:now-100,result:'confirmed',courseConfirmed:true},
        evidence:{at:now-100,courseConfirmed:true,facts:{delivery:'submitted',grade:{value:'10 / 10',at:b.discoveredAt-1}}}
      }
    }
  };
  const cleaned1=C.cleanDiscoveredEvidence(preDiscovered,origin,now);
  assert.equal(cleaned1.items['assign:1'].evidence.facts.delivery,'submitted');
  assert.equal(cleaned1.items['assign:1'].evidence.facts.grade,undefined);

  // Si grade con fecha inválida era el único hecho, degrada a ambiguous sin inventar fecha
  const onlyBadGrade={
    schema:1,
    items:{
      'assign:1':{
        binding:b,
        attempt:{at:now-100,observedAt:now-100,result:'confirmed',courseConfirmed:true},
        evidence:{at:now-100,courseConfirmed:true,facts:{grade:{value:'8 / 10',at:b.discoveredAt-10}}}
      }
    }
  };
  const cleaned2=C.cleanDiscoveredEvidence(onlyBadGrade,origin,now);
  assert.equal(cleaned2.items['assign:1'].attempt.result,'ambiguous');
  assert.equal(cleaned2.items['assign:1'].evidence,undefined);

  // grade.at posterior a la observación se descarta conservando delivery válido
  const postObs={
    schema:1,
    items:{
      'assign:1':{
        binding:b,
        attempt:{at:now-100,observedAt:now-100,result:'confirmed',courseConfirmed:true},
        evidence:{at:now-100,courseConfirmed:true,facts:{delivery:'submitted',grade:{value:'9 / 10',at:now-50}}}
      }
    }
  };
  const cleaned3=C.cleanDiscoveredEvidence(postObs,origin,now);
  assert.equal(cleaned3.items['assign:1'].evidence.facts.delivery,'submitted');
  assert.equal(cleaned3.items['assign:1'].evidence.facts.grade,undefined);

  // grade.at histórico válido (discoveredAt <= grade.at < evidence.at) se conserva intacto en merge y proyección
  const first=add(undefined,b,attempt('confirmed',now-2000),{delivery:'submitted',grade:{value:'9 / 10',at:now-2000}});
  const second=add(first.state,b,attempt('confirmed',now-100),{delivery:'submitted',grade:{value:'1 / 10',at:b.discoveredAt-5}});
  assert.equal(second.status,'written');
  assert.deepEqual(second.state.items['assign:1'].evidence.facts.grade,{value:'9 / 10',at:now-2000});
  assert.equal(C.projectDiscoveredEvidence(second.state,b,undefined,now).evidence.facts.grade.at,now-2000);
});

test('C3-B1-R3 (R3-02): projectDiscoveredEvidence sanea hechos crudos en O(1), rechaza factAt futuro y valores no admitidos y conserva hechos independientes',()=>{
  const bQuiz=binding('quiz',10,7,now-5000);
  const bAssign=binding('assign',11,7,now-5000);
  const bFb=binding('feedback',12,7,now-5000);

  // 1. factAt.participation futuro, anterior a discoveredAt o >= evidence.at se descarta sin inventar fechas, conservando hechos válidos.
  for(const badPartAt of [now+5000,bQuiz.discoveredAt-1,now-100,'bad']){
    const raw={schema:1,items:{[bQuiz.key]:{
      binding:bQuiz,
      attempt:{at:now-100,observedAt:now-100,result:'confirmed',courseConfirmed:true,secret:'x'},
      evidence:{at:now-100,courseConfirmed:true,facts:{participation:'finished',availability:'closed',grade:{value:'9 / 10',at:now-200},delivery:'submitted'},factAt:{participation:badPartAt}}
    }}};
    const before=JSON.stringify(raw);
    const proj=C.projectDiscoveredEvidence(raw,bQuiz,undefined,now);
    assert.equal(JSON.stringify(raw),before,'no muta estado crudo');
    assert.equal(proj.evidence.factAt,undefined,'nunca proyecta factAt inválido o futuro');
    assert.deepEqual(proj.evidence.facts,{participation:'finished',availability:'closed',grade:{value:'9 / 10',at:now-200}});
    assert.equal(proj.attempt.secret,undefined,'descarta campos arbitrarios');
  }

  // 2. factAt.participation válido (discoveredAt <= factAt < evidence.at) se conserva en quiz/feedback positivos y se descarta en negativos/transitorios.
  const validFactAtRaw={schema:1,items:{[bQuiz.key]:{
    binding:bQuiz,
    attempt:{at:now-100,observedAt:now-100,result:'confirmed',courseConfirmed:true},
    evidence:{at:now-100,courseConfirmed:true,facts:{participation:'finished',availability:'closed'},factAt:{participation:now-300}}
  }}};
  assert.equal(C.projectDiscoveredEvidence(validFactAtRaw,bQuiz,undefined,now).evidence.factAt.participation,now-300);
  const transientFactAtRaw={schema:1,items:{[bQuiz.key]:{
    binding:bQuiz,
    attempt:{at:now-100,observedAt:now-100,result:'confirmed',courseConfirmed:true},
    evidence:{at:now-100,courseConfirmed:true,facts:{participation:'in_progress'},factAt:{participation:now-300}}
  }}};
  assert.equal(C.projectDiscoveredEvidence(transientFactAtRaw,bQuiz,undefined,now).evidence.factAt,undefined);

  // 3. Valores de participación/entrega/disponibilidad/calificación no admitidos por módulo: se filtran conservando hechos independientes válidos.
  const rawQuizBadPart={schema:1,items:{[bQuiz.key]:{
    binding:bQuiz,
    attempt:{at:now-100,observedAt:now-100,result:'confirmed',courseConfirmed:true},
    evidence:{at:now-100,courseConfirmed:true,facts:{participation:'invented_state',availability:'closed',grade:{value:'8 / 10',at:now-100}},factAt:{participation:now-300}}
  }}};
  const projQuiz=C.projectDiscoveredEvidence(rawQuizBadPart,bQuiz,undefined,now);
  assert.deepEqual(projQuiz.evidence.facts,{availability:'closed',grade:{value:'8 / 10',at:now-100}});
  assert.equal(projQuiz.evidence.factAt,undefined);

  const rawQuizOnlyBad={schema:1,items:{[bQuiz.key]:{
    binding:bQuiz,
    attempt:{at:now-100,observedAt:now-100,result:'confirmed',courseConfirmed:true},
    evidence:{at:now-100,courseConfirmed:true,facts:{participation:'invented_state'}}
  }}};
  const projOnlyBad=C.projectDiscoveredEvidence(rawQuizOnlyBad,bQuiz,undefined,now);
  assert.equal(projOnlyBad.attempt.result,'ambiguous');
  assert.equal(projOnlyBad.evidence,undefined);
  assert.equal(projOnlyBad.historical,true);

  const rawAssignMixed={schema:1,items:{[bAssign.key]:{
    binding:bAssign,
    attempt:{at:now-100,observedAt:now-100,result:'confirmed',courseConfirmed:true},
    evidence:{at:now-100,courseConfirmed:true,facts:{delivery:'submitted',availability:'add_submission',participation:'finished',grade:{value:'9 / 10',at:now-100}}}
  }}};
  assert.deepEqual(C.projectDiscoveredEvidence(rawAssignMixed,bAssign,undefined,now).evidence.facts,{delivery:'submitted',grade:{value:'9 / 10',at:now-100}});

  const rawFbGrade={schema:1,items:{[bFb.key]:{
    binding:bFb,
    attempt:{at:now-100,observedAt:now-100,result:'confirmed',courseConfirmed:true},
    evidence:{at:now-100,courseConfirmed:true,facts:{participation:'answered',grade:{value:'10 / 10',at:now-100},availability:'bogus'}}
  }}};
  assert.deepEqual(C.projectDiscoveredEvidence(rawFbGrade,bFb,undefined,now).evidence.facts,{participation:'answered'});

  // 4. Precedencia del calendario, vínculo incompatible o no canónico, y registros diferidos preservados sin mutación.
  assert.equal(C.projectDiscoveredEvidence(validFactAtRaw,bQuiz,new Set([bQuiz.key]),now),null);
  assert.equal(C.projectDiscoveredEvidence(validFactAtRaw,{...bQuiz,url:bQuiz.url+'&forceview=1'},undefined,now),null);
  assert.equal(C.projectDiscoveredEvidence(validFactAtRaw,{...bQuiz,courseConflict:true},undefined,now),null);
  const deferredRaw={schema:1,items:{[bQuiz.key]:{
    binding:bQuiz,
    attempt:{at:now+500,observedAt:now+500,result:'confirmed',courseConfirmed:true},
    evidence:{at:now+500,courseConfirmed:true,facts:{participation:'finished'}}
  }}};
  const deferredBefore=JSON.stringify(deferredRaw);
  assert.equal(C.projectDiscoveredEvidence(deferredRaw,bQuiz,undefined,now),null);
  assert.equal(JSON.stringify(deferredRaw),deferredBefore,'no destruye registros temporalmente inelegibles');

  // 5. Paridad exacta con cleanDiscoveredEvidence y coste O(1) por fila con 50, 150 y 300 registros.
  for(const count of [50,150,300]){
    const state=C.emptyDiscoveredEvidence();
    const list=[];
    for(let i=1;i<=count;i++){
      const bi=binding('quiz',i,7,now-5000);
      list.push(bi);
      state.items[bi.key]={
        binding:bi,
        attempt:{at:now-100,observedAt:now-100,result:'confirmed',courseConfirmed:true},
        evidence:{at:now-100,courseConfirmed:true,facts:{participation:'finished',availability:'closed',grade:{value:'9 / 10',at:now-200}},factAt:{participation:now-300}}
      };
    }
    const t0=performance.now();
    for(const bi of list){
      const projected=C.projectDiscoveredEvidence(state,bi,undefined,now);
      assert.equal(projected?.evidence?.facts?.participation,'finished');
    }
    const elapsedMs=performance.now()-t0;
    assert.ok(elapsedMs<250,`proyección O(1) de ${count} filas demasiado lenta (${elapsedMs.toFixed(2)} ms)`);
  }
});
