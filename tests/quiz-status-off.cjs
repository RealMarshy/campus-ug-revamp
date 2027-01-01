'use strict';
// H-SM-01 OFF. Vistas sintéticas, una respuesta local por lectura. Sin carga de la extensión.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const C=require('../core.js');
const source=name=>fs.readFileSync(require.resolve(name),'utf8').replace(/\r\n/g,'\n');
const src=source('../content.js'), fixtures=source('./assignment-status-off.cjs');
function section(text,start,end){
  const i=text.indexOf(start),j=text.indexOf(end,i+1);
  assert.ok(i>=0&&j>i,start);return text.slice(i,j);
}
const block=(start,end)=>section(src,start,end);
assert.match(src,/const CHOICE_ACADEMIC_RELEASE_ENABLED=false;/);
const origin='https://evidence.invalid', now=1795800000000, first=now-25*86400000;
const item={mod:'quiz',cmid:'3',url:origin+'/mod/quiz/view.php?id=3',courseId:7};
const id='quiz:3', score='0,00/10,00';
const scope={assert,C,src,origin,item,now,first,mark:score,performance,vm,structuredClone};
// Se comparte el DOM mínimo de tareas y su proyección real del catálogo, sin ejecutar esa batería aquí.
const {el,div,row,catalog}=vm.runInNewContext(section(fixtures,'function matchPart(', 'const sent=')+
  section(fixtures,'function block(', "test('OFF conserva")+section(fixtures,'function catalog(', 'for(const [mod,facts,label]')+
  '({el,div,row,catalog})',scope);
const p=text=>el('p',{},text),info=n=>div('quizinfo',p('Intentos permitidos: '+n));
const notice=text=>div('quizattempt',div('alert',text));
const restricted=()=>notice('Este cuestionario no está disponible en este momento');
const none=()=>p('No se han realizado intentos.');
const grade=()=>div('generalbox feedback',el('h3',{},'Su calificación final en este cuestionario es '+score+'.'));
const summary=(...values)=>el('table',{class:'quizreviewsummary'},...values.map(v=>row('Estado',v)));
const table=(...values)=>el('table',{class:'quizattemptsummary'},el('thead',{},el('tr',{},el('th',{},'Estado'))),
  el('tbody',{},...values.map(value=>el('tr',{},Object.assign(el('td',{},value),{innerHTML:value})))));
function control(label='Intento de cuestionario',cmid='3',props={}){
  const button=el('button',{type:'submit',...props},label);
  const field=Object.assign(el('input',{type:'hidden',name:'cmid'}),{value:cmid});
  const form=el('form',{method:'post',action:'/mod/quiz/startattempt.php'},field,button);
  button.form=form;form.method='post';form.elements=Object.assign([field,button],{namedItem:()=>null});
  return div('quizstartbuttondiv',form);
}
function card(i,state){
  const field=div('moove-infobox',el('h5',{class:'moove-infobox-title'},'Estado'),div('moove-infobox-content--small',state));
  const title=el('h4',{class:'card-title'},'Intento '+i);
  const inner=div('rounded border',title,div('moove-summary-table quizreviewsummary',div('moove-quizreviewsummary',field)));
  const wrapper=div('w-100',inner);
  for(const value of [wrapper,inner]){
    const query=value.querySelectorAll.bind(value);
    value.querySelectorAll=q=>q.startsWith(':scope > ')?q.slice(9).split(' > ').reduce(
      (list,sel)=>list.flatMap(n=>n.children.filter(c=>c.matches(sel))),[value]):query(q);
  }
  return wrapper;
}
const cards=(...list)=>div('moove-attempts-list',...list);
function page(parts,{user=42,cls='cmid-3 course-7 cm-type-quiz',attrs={},header}={}){
  const main=el('main',{id:'region-main',...attrs},...parts);
  const body=el('body',{id:'page-mod-quiz-view',class:cls},...(header?[header]:[]),main);
  const doc=Object.assign(el('doc',{},el('script',{},JSON.stringify({userId:user})),body),{body});
  const m=main.querySelectorAll.bind(main),d=doc.querySelectorAll.bind(doc);
  main.querySelectorAll=q=>q==='.generalbox.feedback > :is(h2,h3,h4,h5,h6)'?
    m('.generalbox.feedback').flatMap(box=>box.children.filter(n=>/^H[2-6]$/.test(n.tagName))):m(q);
  doc.querySelectorAll=q=>q.includes('header#page-header ')?
    (header?header.querySelectorAll('[data-region="activity-dates"]'):[]):d(q);
  doc.createElement=()=>({set innerHTML(v){this.textContent=v;}});
  return doc;
}
function closed(){
  function date(label,time){
    const span=el('span',{class:'date-item-label'},label);
    return Object.assign(div('date-item',span),{firstElementChild:span,childNodes:[span,{nodeType:3,textContent:time}]});
  }
  const box=el('div',{'data-region':'activity-dates'},date('Abrió:','lunes, 3 de marzo de 2025, 09:00'),
    date('Cerró:','lunes, 3 de marzo de 2025, 10:00'));
  const matches=box.matches.bind(box),query=box.querySelectorAll.bind(box);
  box.matches=q=>q.startsWith('header#page-header ')||matches(q);
  box.querySelectorAll=q=>q.startsWith(':scope > ')?query('span.date-item-label'):query(q);
  const header=el('header',{id:'page-header'},div('page-header-headings',el('h1',{},'Prueba')),
    el('div',{'data-region':'header-extras-container'},div('header-extra',el('div',{'data-activityname':'Prueba'},box))));
  const btn=el('button',{type:'submit'},'Volver al curso');
  const form=Object.assign(el('form',{method:'get',action:'/course/view.php'},btn),{elements:[btn]});
  return page([info(1),div('quizattempt',form)],{header});
}
const getter=block('  async function checkDone(','  function rememberDiscoveredPause(');
const line=start=>block(start,'\n')+'\n';
const paint=line('  const key=it=>')+line('  const completion=it=>')+line('  const actionable=phase=>')+
  block('  const evaluationGrade=it=>','  const manualLabels=')+
  block('  const verificationDay=','  function manualChoice(')+
  block('  const confirmedLabels=','  const panel=document.createElement(');
const verify=block('          const readHint=visitHints.find','        }finally{');
const failureCode=block('  function recordFailure(','  function candidates(');
function session(){
  const calls=[],state={store:{manual:{},auto:{}}},failures={},stamps={},changes=[],clock={time:now};
  let doc;
  const ctx={C,CFG:C.CONFIG,ORIGIN:origin,session:{userId:'42'},performance,URL,Date:class extends Date{static now(){return clock.time;}},
    id,it:item,state,cache:state.store,failures,stamps,changes,observation:{outcomes:new Map(),failedAttempts:0,validViews:0},
    incidents:[],gradesSeenInResponse:new WeakSet(),recognizedAbsences:{},metrics:{checks:0},recovered:{quiz:0},
    timeoutMs:15000,elapsed(){},assertSession(){},visitHints:[],candidate:{},refreshPlan:null,closeAt:null,observeDiscovery:undefined,
    mode:'one',round:'initial',cancelled:false,stopped:false,force:false,periodic:false,errors:0,initialErrors:0,timeoutPhase:{},
    changed:0,saveStamps:false,quizOpening:null,assignGroup:null,gradesUpdated:0,reactivated:0,remoteValidated:true,preferences:{position:'top'},retiredModules:new Set(),
    rowCoverage:new Map(),MODS:C.mods,esc:String,fmtDate:String,rel:()=>'',bucket:()=>C.completion(item,null,state.store.auto[id]).done?
      'entregadas':'pendientes',showManualChoice:()=>false,connectionMessages:{},stop(){ctx.stopped=true;},
    request:async(url,opts)=>{calls.push([opts.method||'GET',url]);if(typeof doc==='string')throw C.problem(doc);return '<main>';},
    DOMParser:class{parseFromString(){return doc;}}};
  const api=vm.runInNewContext(getter+failureCode+paint+
    '\nasync function read(){const previous=cache.auto[id],stamp=stamps[id];try{\n'+verify+
    '}}\n({read,checkDone,label:()=>sourceLabel(it,"pending"),row:()=>itemHtml(it,"pending")})',ctx);
  async function withView(view,read){
    doc=view;
    try{return await read();}finally{assert.deepEqual(calls.splice(0),[['GET',item.url]]);}
  }
  return {...api,ctx,clock,failures,stamps,changes,store:state.store,calls,
    read:view=>withView(view,api.read),
    get:(view,individual)=>withView(view,()=>api.checkDone(item,15000,null,true,false,undefined,individual))};
}
const get=view=>session().get(view);
async function discovered(view,facts={}){
  const binding=C.discoveredBinding({...item,discoveredAt:first-1000},origin,now);
  const status=await session().get(view,{binding,facts,validate(doc){
    if(!C.discoveredDestination(doc,binding,'42'))throw C.problem('VIEW_MISMATCH');
    facts.dates=C.discoveredViewDates(doc,'quiz');
  }});
  return C.discoveredFacts('quiz',status,facts,now);
}
const finished=()=>page([summary('Finalizado'),grade()]);
const previous=()=>({source:'moodle',done:true,t:first});
function withGrade(){
  const s=session();s.store.auto[id]=previous();
  s.stamps[id]={stateAt:first,t:first+50,grade:score,gradeAt:first-50,closedAt:null};
  s.store.manual[id]='no';
  return s;
}

test('primer control localizado con límite único, sin enviar el formulario',async()=>{
  const read=await get(page([control(),info(1)],{cls:''}));
  assert.equal(read.available,true);assert.equal(read.done,false);
  assert.equal(read.absence,'quiz_no_attempts');
  const facts=await discovered(page([control(),info(1)]));
  assert.equal(facts.availability,'available');assert.equal(facts.participation,undefined);
});
for(const [name,make,kind,reason] of [
  ['varios',()=>[control(),info(2)],'other','single_attempt_not_confirmed'],
  ['sin límite comprobado',()=>[control()],'other','single_attempt_not_confirmed'],
  ['otro módulo en formulario',()=>[control(undefined,'5'),info(1)],'other','module_not_confirmed'],
  ['deshabilitado',()=>[control(undefined,'3',{disabled:''}),info(1)],'other','form_not_confirmed'],
  ['historial enlazado',()=>[control(),info(1),el('a',{href:'/mod/quiz/review.php'})],'other','existing_attempt_evidence'],
  ['continuar',()=>[control('Continuar el intento')],'resume'],
  ['reintentar',()=>[control('Reintentar el cuestionario')],'reattempt'],
  ['nota sola',()=>[grade()],'missing'],
  ['página parcial',()=>[],'missing']
])test('selector conservador · '+name,async()=>{
  await assert.rejects(get(page(make())),e=>e.code==='SELECTOR_MISSING'&&
    e.details.quizStart===kind&&e.details.quizStartReason===reason);
});
for(const msg of ['Acceso mediante clave','Se requiere SEB','Complete antes otra actividad'])
  test('aviso con control, diagnóstico mínimo · '+msg,async()=>{
    const s=session();await s.read(page([info(1),control(),notice(msg)]));
    assert.equal(s.failures[id].code,'SELECTOR_MISSING');
    const d=C.cleanFailures(s.failures)[id].details;
    assert.equal(d.quizStart,'first');assert.equal(d.quizNotice,'ambiguous');
    assert.ok(!JSON.stringify(d).includes(msg));
  });
test('diagnóstico descarta texto libre y marcas de procedencia arbitrarias',()=>{
  assert.deepEqual(C.safeDetails({quizNotice:'texto',quizIssue:'texto',grade:score,title:'texto'}),{});
});
test('cierre UG sin historial conserva la incertidumbre',async()=>{
  const result=await get(closed());
  assert.equal(result.done,false);assert.equal(result.absence,'quiz_closed_unknown');
  assert.equal(result.available,undefined);
  const facts=await discovered(closed());assert.equal(facts.availability,'closed');
  assert.equal(facts.participation,undefined);
});
test('restricción temporal sin fecha acreditada',async()=>{
  const r=await get(page([restricted()]));assert.equal(r.absence,'quiz_unavailable');
  assert.equal(r.quizOpenAt,undefined);assert.equal(r.quizOpening.calendarClose,undefined);
});
test('disponible pasa a restricción y se recupera sin duplicar lecturas',async()=>{
  const s=session();await s.read(page([info(1),control()]));
  assert.equal(s.failures[id],undefined);assert.equal(s.store.auto[id].available,true);
  await s.read(page([restricted()]));assert.equal(s.store.auto[id].available,undefined);
  assert.equal(s.store.auto[id].absence,'quiz_unavailable');
  await s.read(page([control(),info(1)]));assert.equal(s.store.auto[id].available,true);
  assert.equal(s.changes.filter(c=>c.type==='auto').length,3);
});
for(const state of ['En curso','Nunca enviado','Vencido','Overdue','Never submitted'])
  test('sin finalización · '+state,async()=>{
    const r=await get(page([table(state),grade()]));assert.equal(r.done,false);
    assert.equal(r.grade,undefined);assert.equal(r.available,undefined);
    const facts=await discovered(page([summary(state)]));
    assert.equal(facts?.participation,state==='En curso'?'in_progress':undefined);
  });
test('dos intentos reales diferentes y reintento no anulan la finalización',async()=>{
  for(const node of [cards(card(1,'Finalizado'),card(2,'En curso')),table('Finished','In progress'),
    div('history',summary('Finalizado'),summary('En curso'))]){
    const r=await get(page([node,grade(),control('Re-attempt quiz')]));
    assert.equal(r.done,true);assert.equal(r.available,undefined);assert.equal(r.grade,score);
  }
});
test('Moove con número repetido permanece indeterminado',async()=>{
  await assert.rejects(get(page([cards(card(1,'Finalizado'),card(1,'En curso'))])),{code:'STATE_UNKNOWN'});
});
for(const [name,view] of [
  ['módulo distinto',()=>page([summary('Finalizado')],{cls:'cmid-4 course-7'})],
  ['marcadores duplicados',()=>page([summary('Finalizado')],{cls:'cmid-3 cmid-3 course-7'})],
  ['tipo incompatible',()=>page([summary('Finalizado')],{cls:'cmid-3 cm-type-assign course-7'})],
  ['carga incompleta',()=>page([table('Finished')],{attrs:{'aria-busy':'true'}})]
])test('veto de identidad y vista · '+name,async()=>{
  for(const read of [get,discovered])await assert.rejects(read(view()),{code:'VIEW_MISMATCH'});
});
test('la cuenta prevalece sobre cualquier señal de módulo o estado',async()=>{
  for(const read of [get,discovered])await assert.rejects(read(page([summary('Finalizado')],
    {user:11,cls:'cmid-4'})),{code:'ACCOUNT_CHANGED'});
  await assert.rejects(discovered(page([summary('Finalizado')],{cls:'cmid-3 course-8'})),{code:'VIEW_MISMATCH'});
});
for(const [name,make] of [
  ['ejemplo',()=>div('activity-description',summary('Finalizado'))],
  ['instrucciones',()=>div('intro',table('Finished'))],
  ['comentario',()=>div('comment-area',summary('Finalizado'))],
  ['navegación',()=>el('nav',{},summary('Finalizado'))],
  ['formulario',()=>el('form',{},table('Finished'))],
  ['oculto',()=>el('div',{hidden:''},summary('Finalizado'))],
  ['celda oculta',()=>{const t=summary('Finalizado');t.querySelector('td').setAttribute('aria-hidden','true');return t;}],
  ['estado doble en el mismo resumen',()=>summary('Finalizado','En curso')],
  ['falsa ausencia',()=>div('description',none())],
  ['falso límite',()=>div('example',el('div',{hidden:''},info(1)),control())],
  ['control citado',()=>div('intro',info(1),control())],
  ['dos estados en una celda',()=>table('Finalizado<br>En curso')]
])test('sin publicar evidencia incoherente · '+name,async()=>{
  const facts={};
  await assert.rejects(get(page([make()])),{code:'STATE_UNKNOWN'});
  await assert.rejects(discovered(page([make()]),facts),{code:'STATE_UNKNOWN'});
  assert.equal(facts.participation,undefined);
});
test('cuenta cambiada detiene la lectura conservando los datos anteriores',async()=>{
  const s=withGrade();await s.read(page([summary('Finalizado')],{user:11}));
  assert.equal(s.ctx.stopped,true);assert.equal(s.failures[id].code,'ACCOUNT_CHANGED');
  assert.equal(s.stamps[id].gradeAt,first-50);assert.equal(s.store.manual[id],'no');
});
for(const code of ['REDIRECT','NETWORK','TIMEOUT'])test('histórico tras '+code+' y recuperación',async()=>{
  const s=withGrade();await s.read(code);
  assert.equal(s.failures[id].code,code);assert.equal(s.stamps[id].grade,score);
  assert.equal(s.stamps[id].gradeAt,first-50);assert.equal(s.store.auto[id].t,first);
  assert.match(s.label(),/Pendiente de volver a comprobar/);
  assert.doesNotMatch(s.label(),/eliminad|ocultad|Puedes realizar/);
  await s.read(finished());assert.equal(s.failures[id],undefined);
  assert.equal(s.store.manual[id],'no');assert.equal(s.store.auto[id].t,first);
  assert.match(s.label(),/Tu declaración indica lo contrario/);
  assert.ok(s.changes.some(c=>c.type==='failure'&&c.value===null));
});
for(const mode of ['one','normal','all','periodic','refresh'])
  test('nota de finalización previa sin nota nueva · '+mode,async()=>{
    const s=withGrade();s.ctx.mode=mode;
    if(mode==='refresh')s.ctx.refreshPlan={selected:new Set([id])};
    await s.read(page([summary('Finalizado'),control('Reintentar el cuestionario')]));
    assert.equal(s.failures[id],undefined);assert.equal(s.stamps[id].grade,score);
    assert.equal(s.stamps[id].gradeAt,first-50);
    assert.equal(s.store.auto[id].t,first);assert.equal(s.store.manual[id],'no');
    assert.match(s.row(),/Última calificación confirmada/);
  });
test('nota reconfirmada tiene fecha propia incluso después de releer sellos',async()=>{
  const s=withGrade();await s.read(finished());
  const current=s.stamps[id].t;assert.ok(current>first);
  assert.equal(s.stamps[id].gradeAt,current);
  s.clock.time=current;s.stamps[id]=structuredClone(s.stamps[id]);
  assert.match(s.row(),/Calificación: 0,00/);assert.doesNotMatch(s.row(),/Última calificación/);
  await s.read(page([restricted()]));assert.equal(s.stamps[id].gradeAt,current);
});
test('una nota del sello equivocado no se asocia a otro estado',async()=>{
  const s=withGrade();s.stamps[id].stateAt=first-1;
  await s.read(page([summary('Finalizado')]));assert.equal(s.stamps[id].grade,undefined);
});
for(const [name,next] of [['cerrado',closed],['restringido',()=>page([restricted()])],
  ['intento posterior',()=>page([summary('En curso'),control('Continuar el intento')])],
  ['ausencia contradictoria',()=>page([none()])],
  ['inicio contradictorio',()=>page([control(),info(1)])]])
  test('la finalización anterior sobrevive a '+name,async()=>{
    const s=withGrade();await s.read(next());
    assert.equal(s.store.auto[id].done,true);assert.equal(s.store.auto[id].t,first);
    assert.equal(s.stamps[id].gradeAt,first-50);assert.equal(s.store.manual[id],'no');
    assert.doesNotMatch(s.label(),/Puedes realizar|No iniciado/);
    if(name.includes('contradictori'))assert.equal(s.failures[id]?.code,'STATE_UNKNOWN');
    else assert.equal(s.failures[id],undefined);
  });
function available(){
  const s=session();s.store.auto[id]={...previous(),done:false,absence:'quiz_no_attempts',available:true};
  s.stamps[id]={stateAt:first,t:now,closedAt:null};s.ctx.it={...item,quizCalendarCloseAt:now+86400000};
  return s;
}
test('conserva la lectura reciente hasta la frontera de caché',()=>{
  const s=available();s.clock.time+=C.CONFIG.pending-1;
  assert.match(s.label(),/^No iniciado según Moodle · Puedes realizar el cuestionario · Verificado el/);
});
for(const [name,change] of [
  ['TTL',s=>{s.clock.time+=C.CONFIG.pending;}],
  ['cerró',s=>{s.ctx.it.quizCalendarCloseAt=now;}],
  ['fecha en conflicto',s=>{s.ctx.it.quizCalendarConflict=true;}],
  ['reloj regresivo',s=>{s.clock.time--;}],
  ['retirada',s=>{s.ctx.retiredModules.add(id);}]
])test('no ofrece un inicio sin respaldo vigente · '+name,()=>{
  const s=available();change(s);const before=structuredClone(s.store);
  assert.doesNotMatch(s.row(),/Puedes realizar|Cuestionario cerrado|No iniciado según Moodle/);
  assert.match(s.label(),/Disponibilidad actual sin confirmar/);
  s.ctx.preferences.position='hidden';assert.doesNotMatch(s.label(),/Verificado el/);
  assert.deepEqual(s.store,before);assert.equal(s.calls.length,0);
});
test('una declaración permanece diferenciada tras caducar la disponibilidad',()=>{
  const s=available();s.store.manual[id]='yes';s.clock.time+=C.CONFIG.pending;
  assert.match(s.label(),/Declaración del estudiante/);assert.doesNotMatch(s.label(),/Moodle no registra intentos|Puedes realizar/);
});
test('catálogo fechado conserva la finalización cuando solo cambia la disponibilidad',()=>{
  const c=catalog('quiz',{participation:'finished',grade:{value:score,at:first-1}});
  const next=c.merge(c.state,'confirmed',now-1,{availability:'available'});
  const r=c.project(next);assert.equal(r.evidence.factAt.participation,first);
  assert.match(c.show(next).textContent,/En esa fecha se registró/);
  const failure=c.merge(next,'failure',now,undefined,{code:'REDIRECT'});
  assert.match(c.show(failure).textContent,/Disponibilidad actual sin confirmar/);
});
test('catálogo mantiene intento previo y fecha al leer otro en curso',async()=>{
  const c=catalog('quiz',{participation:'finished',grade:{value:score,at:first-1}});
  const facts=await discovered(page([summary('En curso')]));
  const next=c.merge(c.state,'confirmed',now-5,facts);
  const data=c.project(JSON.parse(JSON.stringify(next)));
  assert.equal(data.evidence.facts.participation,'in_progress');
  assert.equal(data.evidence.facts.grade.at,first-1);
  const line=c.show(next).textContent;assert.match(line,/en curso según Moodle/);
  assert.match(line,/finalizad[oa]/i);assert.ok(line.includes(c.date(first)),line);
  const again=c.merge(next,'confirmed',now-2,{availability:'unavailable'});
  assert.equal(c.project(again).evidence.previousFinishedAt,first);
  assert.equal(c.project(again).evidence.facts.participation,undefined);
  const latest=c.merge(again,'confirmed',now-1,{participation:'finished'});
  assert.equal(c.project(latest).evidence.factAt,undefined);
  assert.equal(c.project(latest).evidence.previousFinishedAt,undefined);
});
test('catálogo separa la ausencia explícita vigente de la finalización histórica (R1-M2)',async()=>{
  const c=catalog('quiz',{participation:'finished',grade:{value:score,at:first-1}});
  const next=c.merge(c.state,'confirmed',now,await discovered(page([none()])));
  const r=c.project(next);assert.equal(r.attempt.result,'confirmed');
  assert.equal(r.evidence.at,now);assert.equal(r.evidence.facts.participation,'no_attempts');
  assert.equal(r.evidence.factAt,undefined);assert.equal(r.evidence.previousFinishedAt,first);
  assert.equal(r.evidence.facts.grade.at,first-1);assert.equal(r.historical,false);
  const line=c.show(next).textContent;
  assert.match(line,/no registra intentos/);assert.match(line,/anterior finalizado/);
  assert.doesNotMatch(line,/Cuestionario no iniciado/);assert.ok(line.includes(c.date(first)));
});
test('un curso explícito diferente se rechaza también en calendario',async()=>{
  await assert.rejects(get(page([summary('Finalizado')],{cls:'cmid-3 course-8'})),{code:'VIEW_MISMATCH'});
});
test('un formulario remoto al control no acredita inicio',async()=>{
  const b=control(),f=b.querySelector('form'),btn=f.querySelector('button');
  f.children.pop();b.append(btn);
  await assert.rejects(get(page([b,info(1)])),{code:'STATE_UNKNOWN'});
});
test('el límite único y otro límite explícito no acreditan inicio',async()=>{
  await assert.rejects(get(page([control(),info(1),info(2)])),{code:'STATE_UNKNOWN'});
});
test('un aviso citado no confirma la restricción',async()=>{
  await assert.rejects(get(page([div('comments',restricted())])),{code:'STATE_UNKNOWN'});
});
test('no vincula una nota de comentarios a un resumen auténtico',async()=>{
  await assert.rejects(get(page([div('comments',grade()),summary('Finalizado')])),{code:'STATE_UNKNOWN'});
});
test('al vencer una restricción en caché se conserva su fecha',()=>{
  const s=available();delete s.store.auto[id].available;s.store.auto[id].absence='quiz_unavailable';
  s.clock.time+=C.CONFIG.pending;assert.match(s.label(),/Disponibilidad actual sin confirmar/);
  assert.match(s.label(),/Verificado el/);assert.doesNotMatch(s.label(),/todavía no está disponible/);
});
test('si una lectura retrocede respecto al sello, conserva fechas y nota',async()=>{
  const s=withGrade(),later=Date.now()+60000;
  s.stamps[id].t=later;s.stamps[id].gradeAt=later;
  await s.read(finished());assert.equal(s.stamps[id].gradeAt,later);
  assert.equal(s.stamps[id].t,later);assert.equal(s.failures[id]?.code,'STATE_UNKNOWN');
});
test('la vigencia de una nota arrastrada no se renueva por un cambio de disponibilidad',()=>{
  const s=withGrade();s.stamps[id].t=now;s.stamps[id].gradeAt=now-1000;
  assert.match(s.row(),/Última calificación confirmada/);
});
test('finalización anterior y actividad en curso sobreviven a un fallo del catálogo',()=>{
  const c=catalog('quiz',{participation:'finished'}),ongoing=c.merge(c.state,'confirmed',now-4,{participation:'in_progress'});
  const again=c.merge(ongoing,'confirmed',now-3,{participation:'in_progress'});
  const failed=c.merge(again,'failure',now-2,undefined,{code:'NETWORK'});
  const line=c.show(failed).textContent;assert.match(line,/histórica/);
  assert.match(line,/finalizad[oa]/i);assert.ok(line.includes(c.date(first)));
  const denial=c.merge(failed,'confirmed',now,{participation:'no_attempts'});
  const record=c.project(denial);
  assert.equal(record.attempt.result,'confirmed');assert.equal(record.evidence.previousFinishedAt,first);
  assert.equal(record.evidence.facts.participation,'no_attempts');
});
test('el catálogo no admite una fecha de finalización futura ni ajena a su vínculo',()=>{
  const c=catalog('quiz',{participation:'in_progress'}),key=c.binding.key;
  for(const at of [first-1001,first+1,-1,'ayer']){
    const state=structuredClone(c.state);state.items[key].evidence.previousFinishedAt=at;
    assert.equal(c.project(state).evidence.previousFinishedAt,undefined);
  }
});
test('un aviso legítimo domina la disponibilidad, sin inferir entrega',async()=>{
  const result=await get(page([info(1),control(),restricted()]));
  assert.equal(result.done,false);assert.equal(result.available,undefined);
  assert.equal(result.absence,'quiz_unavailable');
});
test('fallo con límite previo conserva espera y permite reverificación voluntaria',()=>{
  const f=C.failureRecord(C.problem('NETWORK'),undefined,now);
  const options={item,failure:f,now:now+1};
  assert.equal(C.verificationDecision(options),'backoff');
  assert.equal(C.verificationDecision({...options,mode:'one'}),'check');
});
test('la fila de estado válida prevalece sobre un texto genérico como exige evidence-check',async()=>{
  const view=()=>page([p('No attempts have been made.'),summary('Finalizado')]);
  assert.equal((await get(view())).done,true);
  assert.equal((await discovered(view())).participation,'finished');
});
test('el intento previo no se transfiere a otro curso',()=>{
  const c=catalog('quiz',{participation:'finished'});
  const binding=C.discoveredBinding({...item,discoveredAt:first-1000,courseId:8},origin,now);
  assert.equal(C.projectDiscoveredEvidence(c.state,binding,new Set(),now),null);
});

// Recorrido de persistencia de producción: construye el lote y reconstruye historia y sellos desde JSON.
function reload(s){
  const prefix='ugr2:'+origin+':42:',historyKey=prefix+'history',stampKey=prefix+'verification';
  const history={schema:1,changes:[{type:'auto',key:id,value:previous()},
    {type:'manual',key:id,value:{participation:'no',done:false,t:first}}]};
  const ctx={C,historyKey,stampKey,stamps:s.stamps,history,changes:s.changes,
    calendarTimes:{},calendarRefreshes:{},exhaustiveAt:0,refreshSessionAt:0,lastPeriodicRun:0,
    sessionFailedAt:0,sessionFailureStreak:0,lastRefreshBatchAt:0};
  const data=JSON.parse(JSON.stringify(vm.runInNewContext(
    block('  function prepareAppend(','  // Both callers')+'\nprepareAppend(changes,true).values',ctx)));
  data[historyKey]??=history;
  assert.equal(history.changes.length,2);
  const saved=C.readState(data,prefix,origin);
  const stamps={};vm.runInNewContext(block('    for(const [id,v] of Object.entries(stored?.records','    // A local reread'),
    {C,stored:data[stampKey],stamps});
  assert.equal(saved.manual[id],'no');assert.equal(saved.cache.auto[id].t,first);
  assert.equal(C.readState(data,prefix.replace(':42:',':81:'),origin).cache.auto[id],undefined);
  assert.equal(C.readState(data,prefix.replace('evidence','different'),origin).manual[id],undefined);
  const copy=session();
  Object.assign(copy.store,{auto:saved.cache.auto,manual:saved.manual});
  Object.assign(copy.stamps,stamps);Object.assign(copy.failures,saved.failures);
  copy.clock.time=Date.now();return copy;
}
test('tras recargar distingue la finalización previa de una lectura sin intento terminado',async()=>{
  const s=withGrade();await s.read(page([summary('En curso')]));
  const copy=reload(s);assert.equal(copy.stamps[id].gradeAt,first-50);
  for(const position of ['hidden','top','bottom']){
    copy.ctx.preferences.position=position;
    assert.match(copy.label(),/Intento anterior finalizado según Moodle/);
    assert.match(copy.label(),/Finalización actual sin confirmar/);
    assert.equal(copy.label().includes('Verificado el'),position!=='hidden');
  }
  await copy.read(finished());assert.match(copy.label(),/^Cuestionario finalizado según Moodle/);
  assert.doesNotMatch(copy.label(),/anterior finalizado/);
});
test('redirección no refresca el sello ni contamina cuentas al recargar',async()=>{
  const s=withGrade();await s.read('REDIRECT');const copy=reload(s);
  assert.equal(copy.failures[id].code,'REDIRECT');assert.equal(copy.stamps[id].t,first+50);
  assert.equal(copy.stamps[id].gradeAt,first-50);
  assert.match(copy.row(),/Pendiente de volver a comprobar/);assert.equal(copy.calls.length,0);
});
test('prueba de origen sobre el catálogo sin fuga de hechos provisionales',async()=>{
  const facts={};
  await assert.rejects(discovered(page([div('comment-list',summary('En curso'))]),facts),{code:'STATE_UNKNOWN'});
  assert.equal(facts.participation,undefined);
});
test('una restricción formada solo por texto oculto no acredita disponibilidad',async()=>{
  const node=el('span',{hidden:''},'Este cuestionario no está disponible en este momento');
  await assert.rejects(get(page([div('quizattempt',div('alert',node))])),{code:'STATE_UNKNOWN'});
});
test('sello sin fecha de nota en caché antigua conserva el origen más prudente',async()=>{
  const s=withGrade();delete s.stamps[id].gradeAt;
  await s.read(page([summary('Finalizado')]));const copy=reload(s);
  assert.equal(copy.stamps[id].gradeAt,first);assert.equal(copy.stamps[id].grade,score);
});
test('fecha ya cumplida no mantiene una promesa de apertura',()=>{
  const s=available();delete s.store.auto[id].available;
  Object.assign(s.store.auto[id],{absence:'quiz_scheduled',quizOpenAt:now+1});
  assert.match(s.label(),/Abre el/);s.clock.time+=1;
  assert.doesNotMatch(s.label(),/Abre el|Puedes realizar/);
  assert.match(s.label(),/Disponibilidad sin confirmar/);
});
test('una actividad sin fecha confirmada no se cierra por un vencimiento supuesto',()=>{
  const s=available();s.ctx.it={...item,due:(now-1000)/1000};
  assert.match(s.label(),/Puedes realizar el cuestionario/);
});
test('etiquetas de cierre ajenas al contrato conservan la incertidumbre',async()=>{
  const view=closed();view.querySelector('span.date-item-label').textContent='Opened:';
  await assert.rejects(get(view),{code:'SELECTOR_MISSING'});
});
test('el reloj y el límite de curso no filtran el historial a otra procedencia',()=>{
  const c=catalog('quiz',{participation:'finished'}),nowhere=new Set([c.binding.key]);
  assert.equal(C.projectDiscoveredEvidence(c.state,c.binding,nowhere,now),null);
  assert.equal(C.projectDiscoveredEvidence(c.state,c.binding,new Set(),first-1),null);
});
test('no cambia el aviso oficial de encuesta ni la declaración del foro',()=>{
  const msg='Usted ya ha entregado esta retroalimentación.';
  const node=Object.assign(div('alert alert-block',msg),{childNodes:[{textContent:msg}]});
  const doc=page([div('generalbox boxaligncenter',node)],{cls:'cmid-3'});
  doc.body.id='page-mod-feedback-view';for(let n=node;n;n=n.parentElement)n.style={};
  assert.equal(C.recognizeFeedback(doc,{origin,userId:'42',cmid:'3'}).done,true);
  assert.deepEqual(C.completion({mod:'forum'},'yes'),{done:true,source:'manual'});
  assert.equal(C.verificationDecision({item:{mod:'forum'},mode:'all'}),'manual');
});
test('la opción de inicio caducada no se cita como ausencia explícita',()=>{
  const s=available();s.clock.time+=C.CONFIG.pending;
  assert.doesNotMatch(s.label(),/no registró intentos/);
  assert.match(s.label(),/opción de inicio/);
  s.store.manual[id]='yes';assert.match(s.label(),/Declaración del estudiante/);
  assert.doesNotMatch(s.label(),/no registró intentos/);
});
test('una ausencia explícita y reciente sí respalda la discrepancia manual',()=>{
  const s=available();delete s.store.auto[id].available;s.store.manual[id]='yes';
  s.ctx.preferences.position='hidden';
  assert.equal(s.label(),'Declarada como realizada · Declaración del estudiante · Moodle no registra intentos');
});
test('el índice de la participación anterior no se acepta en otra clase de actividad',()=>{
  const c=catalog('assign',{delivery:'submitted'});
  const other=structuredClone(c.state);other.items[c.binding.key].evidence.previousFinishedAt=first-1;
  assert.equal(c.project(other).evidence.previousFinishedAt,undefined);
});

// periodic-check y fixture-server conservan la lectura heredada de una tabla directa sin <main>.
const bare=node=>{
  const body=el('body',{},node);
  return Object.assign(el('doc',{},el('script',{},JSON.stringify({userId:42})),body),
    {body,createElement:()=>({set innerHTML(v){this.textContent=v;}})});
};
test('compatibilidad · tabla directa en calendario y exigencia estricta del catálogo',async()=>{
  const read=await get(bare(table('Finalizado')));
  assert.equal(read.done,true);assert.equal(read.grade,undefined);
  await assert.rejects(discovered(bare(table('Finalizado'))),{code:'VIEW_MISMATCH'});
});
test('sin vista principal una cita no se convierte en tabla válida',async()=>{
  await assert.rejects(get(bare(div('intro',table('Finalizado')))),{code:'VIEW_MISMATCH'});
});
test('una tabla ajena no aporta estado cuando hay otra región principal',async()=>{
  const doc=page([]);doc.body.append(summary('Finalizado'));
  await assert.rejects(get(doc),{code:'STATE_UNKNOWN'});
});
test('cronología de apertura con fecha UG y coincidencia del cierre al minuto',async()=>{
  const doc=closed();
  const labels=doc.querySelectorAll('span.date-item-label');
  for(const [i,label] of labels.entries()){
    label.textContent=i?'Cierra:':'Abre:';
    label.parentElement.childNodes[1].textContent='jueves, 1 de enero de 2099, '+(i?'10:00':'09:00');
  }
  const main=doc.querySelector('main');main.textContent='';main.append(restricted());
  const s=session();s.ctx.closeAt=Date.UTC(2099,0,1,15,0,45);
  await s.read(doc);
  assert.equal(s.store.auto[id].quizOpenAt,Date.UTC(2099,0,1,14));
  assert.equal(s.store.auto[id].absence,'quiz_scheduled');
  assert.equal(s.ctx.quizOpening.calendarClose,'match');
  s.ctx.closeAt+=60000;await s.read(doc);assert.equal(s.store.auto[id].quizOpenAt,undefined);
  assert.equal(s.ctx.quizOpening.calendarClose,'mismatch');
  assert.equal(s.store.auto[id].absence,'quiz_unavailable');
});

// H-SM-01. Una lectura de acceso no sustituye a la observación del intento.
for(const [name,view] of [['restricción',()=>page([restricted()])],['cierre sin historial',closed]]){
  for(const mode of ['one','normal','all','periodic','refresh']){
    test('intento sin finalizar y posterior '+name+' · '+mode,async()=>{
      const s=withGrade();
      await s.read(page([summary('En curso')]));
      assert.equal(s.stamps[id].quizUnfinished,true);
      const x=reload(s);
      x.ctx.mode=mode;
      if(mode==='refresh')x.ctx.refreshPlan={selected:new Set([id])};
      const start=Date.now();
      await x.read(view());
      assert.equal(x.failures[id],undefined);
      assert.ok(x.stamps[id].t>=start&&x.stamps[id].t<=Date.now());
      assert.equal(x.stamps[id].quizUnfinished,true,'Una lectura de acceso no confirma la finalización');
      assert.equal(x.changes.filter(c=>c.type==='auto').length,0);
      const copy=reload(x);
      assert.match(copy.label(),/^Intento anterior finalizado según Moodle · Finalización actual sin confirmar/);
      assert.match(copy.label(),/Tu declaración indica lo contrario/);
      assert.equal(copy.stamps[id].grade,score);
      assert.equal(copy.stamps[id].gradeAt,first-50);
      assert.match(copy.row(),/Última calificación confirmada/);
      const finish=Date.now();
      await copy.read(finished());
      assert.equal(copy.stamps[id].quizUnfinished,undefined);
      assert.ok(copy.stamps[id].t>=finish&&copy.stamps[id].t<=Date.now());
      assert.equal(copy.stamps[id].gradeAt,copy.stamps[id].t);
      const restored=reload(copy);
      assert.match(restored.label(),/^Cuestionario finalizado según Moodle/);
      assert.doesNotMatch(restored.label(),/Finalización actual sin confirmar/);
    });
  }
}
test('un aviso por sí solo no inventa un intento posterior',async()=>{
  const s=withGrade();
  for(const view of [page([restricted()]),closed()]){
    await s.read(view);
    assert.equal(s.stamps[id].quizUnfinished,undefined);
    assert.match(s.label(),/^Cuestionario finalizado según Moodle/);
  }
});
test('una marca que pertenece a otro estado no se hereda con una restricción',async()=>{
  const s=withGrade();
  Object.assign(s.stamps[id],{quizUnfinished:true,stateAt:first-1});
  await s.read(page([restricted()]));
  assert.equal(s.stamps[id].quizUnfinished,undefined);
  assert.equal(s.stamps[id].grade,undefined);
  assert.doesNotMatch(s.label(),/Intento anterior/);
});
test('sin marca local, otra cuenta conserva su propia información',async()=>{
  const a=withGrade(),b=withGrade();
  await a.read(page([summary('En curso')]));
  b.ctx.session.userId='81';
  await b.read(page([restricted()],{user:81}));
  assert.equal(b.failures[id],undefined);
  assert.equal(b.stamps[id].quizUnfinished,undefined);
  assert.equal(a.stamps[id].quizUnfinished,true);
});
test('la redirección y la contradicción no borran el último estado observado',async()=>{
  const s=withGrade();
  await s.read(page([summary('En curso')]));
  const before=structuredClone(s.stamps[id]);
  for(const [input,code] of [['REDIRECT','REDIRECT'],[page([none()]),'STATE_UNKNOWN']]){
    await s.read(input);
    assert.equal(s.failures[id]?.code,code);
    const {observedAt}=s.stamps[id];
    assert.ok(observedAt>=before.observedAt);
    assert.deepEqual(structuredClone(s.stamps[id]),{...before,observedAt});
    assert.match(s.label(),/Finalización actual sin confirmar/);
    assert.match(s.label(),/Pendiente de volver a comprobar/);
  }
  await s.read(page([restricted()]));
  assert.equal(s.failures[id],undefined);
  assert.match(s.label(),/Finalización actual sin confirmar/);
});
