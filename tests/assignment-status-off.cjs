'use strict';
// Node OFF. Fixtures de nodos, reloj y transporte sintéticos. No arranca la extensión.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const C=require('../core.js');
const previousNode=globalThis.Node;
globalThis.Node={DOCUMENT_POSITION_FOLLOWING:4};
test.after(()=>{if(previousNode===undefined)delete globalThis.Node;else globalThis.Node=previousNode;});
const src=fs.readFileSync(require.resolve('../content.js'),'utf8').replace(/\r\n/g,'\n');
const origin='https://evidence.invalid', now=1795800000000, first=now-25*86400000;
const item={mod:'assign',cmid:'3',url:origin+'/mod/assign/view.php?id=3'};
assert.match(src,/const CHOICE_ACADEMIC_RELEASE_ENABLED=false;/);

// Subconjunto de CSS y DOM limitado a estas vistas. Una sintaxis desconocida falla la prueba.
function matchPart(el,s){
  if(!el)return false;
  if(s==='*')return true;
  while(s){
    const part=/^:not\(([^)]+)\)|^\[([\w-]+)(?:(\*?=)"([^"]*)")?\]|^([.#:]?[\w-]+)/.exec(s);
    assert.ok(part,'selector no modelado '+s);
    const [token,not,attr,op,value,name]=part;
    if(not){if(matchPart(el,not))return false;}
    else if(attr){
      const val=el.getAttribute(attr);
      if(val==null||(op==='='&&val!==value)||(op==='*='&&!val.includes(value)))return false;
    }else if(name[0]==='.') {if(!el.classList.contains(name.slice(1)))return false;}
    else if(name[0]==='#'){if(el.id!==name.slice(1))return false;}
    else if(name===':disabled'){if(!el.hasAttribute('disabled'))return false;}
    else if(el.tagName!==name.toUpperCase())return false;
    s=s.slice(token.length);
  }
  return true;
}
function el(tag,a={},...items){
  const children=[];
  let content='';
  const node={
    tagName:tag.toUpperCase(),id:a.id||'',className:a.class||'',dataset:{},children,
    get classList(){const s=new Set(this.className.split(/\s+/).filter(Boolean));s.contains=s.has;return s;},
    get ownerDocument(){return this.parentElement?.ownerDocument??this;},
    get rows(){return this.querySelectorAll('tr');},
    get cells(){return children.filter(c=>/^(TD|TH)$/.test(c.tagName));},
    get textContent(){return content+children.map(c=>c.textContent).join('');},
    set textContent(s){content=s;children.length=0;},
    append(...parts){
      for(const v of parts){
        if(typeof v==='string')content+=v;
        else{v.parentElement=this;children.push(v);}
      }
    },
    hasAttribute:k=>Object.hasOwn(a,k),getAttribute:k=>a[k]??null,setAttribute(k,v){a[k]=v;},
    matches(q){return q.split(',').some(sel=>{
      const p=sel.trim().split(/\s+/);
      let n=this;
      if(!matchPart(n,p.pop()))return false;
      while(p.length){
        const prev=p.pop();
        do{n=n.parentElement;}while(n&&!matchPart(n,prev));
        if(!n)return false;
      }
      return true;
    });},
    closest(q){for(let p=this;p;p=p.parentElement)if(p.matches(q))return p;return null;},
    contains(n){return n===this||children.some(c=>c.contains(n));},
    querySelectorAll(q){return children.flatMap(c=>[...(c.matches(q)?[c]:[]),...c.querySelectorAll(q)]);},
    querySelector(q){return this.querySelectorAll(q)[0]??null;},
    compareDocumentPosition(n){const all=this.ownerDocument.querySelectorAll('*');return all.indexOf(n)>all.indexOf(this)?4:2;},
    cloneNode(){assert.equal(children.length,0);return el(tag,{...a},content);}
  };
  node.append(...items);
  return node;
}
const div=(cls,...parts)=>el('div',{class:cls},...parts);
const row=(label,value,cls='')=>el('tr',{},el('th',{},label),el('td',{class:cls},value));
const sent='Enviado para calificar', none='Sin entrega';
const offline='Esta tarea no requiere que usted envíe nada de forma online';
const summary=(status,cls='',...extra)=>div('submissionstatustable',
  el('table',{},row('Estado de la entrega',status,cls)),...extra);
const mark='8,00 / 10,00';
const feedback=()=>div('feedback',el('table',{class:'feedbacktable'},
  row('Calificación',mark),row('Calificado sobre','1 de mayo de 2026')));
function page(parts,{user=42,id='page-mod-assign-view',cls='cmid-3 cm-type-assign',footer=true,main={}}={}){
  const body=el('body',{id,class:cls},el('main',main,...parts),...(footer?[el('footer',{id:'page-footer'})]:[]));
  return Object.assign(el('doc',{},el('script',{},JSON.stringify({userId:user})),body),{body});
}
const read=(parts,options)=>C.recognize(page(parts,options),'assign','42',origin,'3');
function block(start,end){
  const i=src.indexOf(start),j=src.indexOf(end,i+1);
  assert.ok(i>=0&&j>i,start);
  return src.slice(i,j);
}
const getter=block('  async function checkDone(','  function rememberDiscoveredPause(');
const catcher=block('          observation.failedAttempts++;\n          if([\'REDIRECT\'','        }finally{');
const recorder=block('  function recordFailure(','  function resolveFailure(');
const renderer=block('  const verificationDay=','  const joinStatus=')+
  block('  const joinStatus=', '\n\n')+block('  const assignmentOptions=','  const feedbackOptions=')+
  block('  const discoveredQuizAvailability=', '  function updateDiscoveredActions(');
function runtime(doc,problem){
  const calls=[], changes=[],id='assign:3';
  const stamp={t:first,stateAt:first,grade:mark,gradeAt:first-1,closedAt:null};
  const data={stamps:{[id]:stamp},cache:{auto:{[id]:{t:first,done:true,source:'moodle'}},manual:{[id]:'yes'}}};
  const scope={...data,C,id,it:item,stamp,ORIGIN:origin,performance,session:{userId:'42'},metrics:{checks:0},
    request:async(url,options)=>{calls.push([url,options.method||'GET']);if(problem)throw C.problem(problem);return '<main>';},
    DOMParser:class{parseFromString(){return doc;}},elapsed(){},document:{createElement:tag=>el(tag)},
    DISCOVERED_MODS:{},fmtDate:String,changes,failures:{},incidents:[],cancelled:false,stopped:false,
    mode:'one',round:'initial',observation:{failedAttempts:0},errors:0,initialErrors:0,pauseAdvances:false};
  const api=vm.runInNewContext(getter+recorder+renderer+
    '\n({checkDone,buildDiscoveredRow,fmtDiscoveredMoment,failed(e){'+catcher+'}})',scope);
  return {...api,calls,data,changes};
}
test('OFF conserva su compuerta y la interfaz de lectura',()=>{
  assert.match(src,/const CHOICE_ACADEMIC_RELEASE_ENABLED=false;/);
  assert.equal(typeof C.recognize,'function');
});
test('entrega y calificación explícitas',()=>{
  const v=read([summary(sent),feedback()]);
  assert.equal(v.done,true);assert.equal(v.grade,mark);
});
test('pendiente y bloqueo de grupo son distintos',()=>{
  assert.equal(read([summary(none)]).assignAvailability,'no_submission_option');
  assert.equal(read([summary(none,'',div('alert','No perteneces a ningún grupo.'))]).assignAvailability,'group_blocked');
});
test('edición permitida, bloqueada, ausente o incierta',()=>{
  const edit=()=>el('a',{href:item.url+'&action=editsubmission'},'Editar entrega');
  const lock=()=>div('submissionlocked','No se permiten cambios en las entregas');
  assert.equal(read([summary(sent),edit()]).assignAvailability,'edit_submission');
  assert.equal(read([summary(sent,'',lock())]).assignAvailability,'no_edit_submission');
  assert.equal(read([summary(sent)]).assignAvailability,'no_edit_option');
  assert.equal(read([summary(sent)],{footer:false}).assignAvailability,undefined);
  assert.equal(read([summary(sent,'',lock()),edit()]).assignAvailability,undefined);
});
test('sin entrega online, con y sin evaluación',()=>{
  for(const graded of [false,true]){
    const v=read([summary(offline),...(graded?[feedback()]:[])]);
    assert.equal(v.done,false);assert.equal(v.noOnlineSubmission,true);
    assert.equal(v.evaluationGrade,graded?mark:undefined);
    assert.equal(v.assignAvailability,undefined);
  }
  const v=read([summary(none),feedback()]);
  assert.equal(v.evaluationGrade,mark);assert.equal(v.done,false);
});
test('tabla alternativa y clase oficial fuera de tabla',()=>{
  assert.equal(read([el('table',{class:'submissionstatustable'},row('Submission status','Submitted for grading'))]).done,true);
  assert.equal(read([div('submissionstatussubmitted','')]).done,true);
  assert.equal(read([div('submissionstatusnew','')]).done,false);
});
test('sin tabla, solo nota, fila ajena, restricción o posible ocultación no prueban envío',()=>{
  for(const n of [[],[feedback()],[div('submissionstatustable',row('Nota',sent))],
    [div('availabilityinfo','Disponible mañana')],[div('alert','Actividad no disponible')]]){
    assert.throws(()=>read(n),{code:'SELECTOR_MISSING'});
  }
});
test('estado indeterminado o señales contradictorias',()=>{
  for(const n of [[summary('Desconocido')],[summary(none,'submissionstatussubmitted')],[summary(sent),summary(none)]]){
    assert.throws(()=>read(n),{code:'STATE_UNKNOWN'});
  }
});
test('dos clases incompatibles en el mismo nodo',()=>{
  assert.throws(()=>read([summary(sent,'submissionstatussubmitted submissionstatusnew')]),{code:'STATE_UNKNOWN'});
});
for(const [name,fixture,opts] of [
  ['descripción',()=>[div('description',summary(sent))]],
  ['navegación',()=>[el('nav',{},div('submissionstatussubmitted',sent))]],
  ['oculto',()=>[el('div',{hidden:''},summary(sent))]],
  ['encabezado oculto',()=>[div('submissionstatustable',row(el('span',{'aria-hidden':'true'},'Estado de la entrega'),sent))]],
  ['comentario',()=>[div('feedback',summary(none))]],
  ['vista en carga',()=>[summary(none)],{main:{'aria-busy':'true'}}]
])test('descarta señal en '+name,()=>assert.throws(()=>read(fixture(),opts),{code:'STATE_UNKNOWN'}));
test('una cita ajena no compite con evidencia visible',()=>{
  assert.equal(read([div('intro',summary(sent)),summary(none)]).done,false);
  assert.equal(read([div('intro',summary(none)),summary(sent)]).done,true);
});
test('no extrae nota del texto de ejemplo',()=>{
  assert.equal(read([summary(sent),div('intro',feedback())]).grade,undefined);
});
test('no asigna evaluación citada al estado sin entrega online',()=>{
  assert.equal(read([summary(offline),div('description',feedback())]).evaluationGrade,undefined);
});
test('solo la vista propia puede acreditar entrega',()=>{
  const doc=page([]);doc.body.append(summary(sent));
  assert.throws(()=>C.recognize(doc,'assign','42',origin,'3'),{code:'STATE_UNKNOWN'});
});
test('instrucciones dentro del valor y datos marcados como ocultos',()=>{
  for(const value of [div('description',sent),el('span',{'aria-hidden':'true'},none)]){
    assert.throws(()=>read([summary(value)]),{code:'STATE_UNKNOWN'});
  }
});
test('sin permiso deducido de una tabla ocupada',()=>{
  const s=summary(none);s.querySelector('table').setAttribute('aria-busy','true');
  const v=read([s]);assert.equal(v.done,false);assert.equal(v.assignAvailability,undefined);
});
test('vista de curso, otra cuenta y sesión caducada',()=>{
  for(const [opts,code] of [[{id:'page-course-view'},'VIEW_MISMATCH'],[{user:43},'ACCOUNT_CHANGED'],
    [{id:'page-login-index'},'SESSION_EXPIRED']])assert.throws(()=>read([summary(sent)],opts),{code});
});
for(const cls of ['cmid-4','cmid-3 cmid-5','cmid-3 cm-type-quiz'])test('GET ordinario rechaza '+cls,async()=>{
  const api=runtime(page([summary(sent)],{cls}));
  await assert.rejects(api.checkDone(item,15000),{code:'VIEW_MISMATCH'});
  assert.deepEqual(api.calls,[[item.url,'GET']]);
});
test('GET válido y cuenta cambiada',async()=>{
  const ok=runtime(page([summary(sent)]));
  assert.equal((await ok.checkDone(item,15000)).done,true);
  assert.deepEqual(ok.calls,[[item.url,'GET']]);
  const other=runtime(page([summary(sent)],{user:44,cls:'cmid-4'}));
  await assert.rejects(other.checkDone(item,15000),{code:'ACCOUNT_CHANGED'});
});
for(const code of ['REDIRECT','NETWORK','SELECTOR_MISSING','STATE_UNKNOWN'])test('historial ordinario ante '+code,async()=>{
  const api=runtime(page(code==='STATE_UNKNOWN'?[summary('Dudoso')]:[]),['REDIRECT','NETWORK'].includes(code)?code:null);
  const before=structuredClone(api.data);
  await assert.rejects(api.checkDone(item,15000),e=>{
    assert.equal(e.code,code);api.failed(e);return true;
  });
  assert.deepEqual(api.calls,[[item.url,'GET']]);
  assert.deepEqual(api.data.cache,before.cache);
  const {observedAt,...rest}=api.data.stamps['assign:3'];
  assert.ok(observedAt>0);assert.deepEqual(rest,before.stamps['assign:3']);
  assert.equal(api.changes.length,1);assert.equal(api.changes[0].type,'failure');
  assert.equal(C.completion(item,'yes',null).source,'manual');
});

function catalog(mod='quiz',facts={availability:'available'}){
  const binding=C.discoveredBinding({...item,mod,url:origin+'/mod/'+mod+'/view.php?id=3',
    courseId:7,discoveredAt:first-1000},origin,now);
  const api=runtime();
  const merge=(raw,result,at,observations,extra={})=>{
    const saved=C.mergeDiscoveredEvidence(raw,binding,{result,at,observedAt:at,
      courseConfirmed:result==='confirmed',...extra},observations,origin,now);
    assert.ok(saved.changed,saved.status);return saved.state;
  };
  const state=merge(undefined,'confirmed',first,facts);
  const project=s=>C.projectDiscoveredEvidence(s,binding,new Set(),now);
  function show(s,opts={},entry={}){
    const record=entry.courseConflict?null:project(s);
    const original=structuredClone(record);
    const line=api.buildDiscoveredRow({...binding,actionable:true,name:'Actividad',...entry},{record,binding,now,...opts});
    assert.deepEqual(record,original);assert.deepEqual(api.calls,[]);
    return line;
  }
  return {state,binding,merge,show,project,date:api.fmtDiscoveredMoment};
}
for(const [mod,facts,label] of [
  ['quiz',{availability:'available'},'Disponible para realizar'],
  ['assign',{delivery:'submitted',availability:'edit_submission'},'Puedes editar tu entrega'],
  ['feedback',{availability:'available'},'Disponible para responder']
])test('catálogo fecha la disponibilidad de '+mod,()=>{
  const {show,state,date}=catalog(mod,facts);
  const text=show(state).textContent;
  assert.ok(text.includes('Última comprobación: '+date(first)),text);
  assert.ok(text.includes('En esa fecha se registró «'+label+'»'),text);
  assert.equal(text.split(date(first)).length,2);
  assert.doesNotMatch(show(state,{uncertain:true}).textContent,/En esa fecha se registró/);
});
for(const [result,code] of [['failure','REDIRECT'],['failure','NETWORK'],['failure','HTTP'],
  ['ambiguous'],['unverified_identity'],['conflict']])test('catálogo preserva evidencia ante '+(code||result),()=>{
  const {show,state,merge,project,date}=catalog('quiz',{availability:'available',grade:{at:first-1,value:mark}});
  const later=merge(state,result,now-100,undefined,{code});
  const record=project(later);
  assert.equal(record.historical,true);assert.deepEqual(record.evidence,project(state).evidence);
  const text=show(later).textContent;
  assert.ok(text.includes('Evidencia histórica ('+date(first)+')'),text);
  assert.ok(text.includes('Calificación histórica: '+mark),text);
  if(code==='REDIRECT')assert.match(text,/Moodle redirigió/);
  assert.doesNotMatch(text,/Disponible para realizar|eliminad|ocultad|Cuestionario cerrado|Cuestionario finalizado/i);
  assert.match(text,/Disponibilidad actual sin confirmar/);
  assert.ok(text.includes('Último intento: '+date(now-100)),text);
});
for(const status of ['waiting','shared'])test('catálogo conserva la causa de redirección con '+status,()=>{
  const {show,state,merge}=catalog();
  const later=merge(state,'failure',now-1,undefined,{code:'REDIRECT',attempts:1,retryAt:now+30000});
  const text=show(later,{uiState:{status}}).textContent;
  assert.match(text,/Moodle redirigió/);assert.match(text,status==='waiting'?/Espera activa/:/compartido/);
});
test('el catálogo separa curso, calendario y estado no revalidado',()=>{
  const {show,state,binding}=catalog();
  assert.equal(C.projectDiscoveredEvidence(state,{...binding,courseId:8},new Set(),now),null);
  assert.equal(C.projectDiscoveredEvidence(state,binding,new Set([binding.key]),now),null);
  const input={...binding,source:'jump',name:'Actividad'};
  const a=C.mergeDiscovered(null,[input],{origin,now:first});
  const b=C.mergeDiscovered(a.state,[{...input,courseId:8}],{origin,now});
  const [entry]=C.projectDiscovered(b.state,{origin,now}).items;
  assert.equal(entry.courseConflict,true);assert.equal(entry.actionable,false);
  assert.equal(C.discoveredBinding(b.state.items[binding.key],origin,now),null);
  assert.equal(show(state,{},entry).querySelector('a'),null);
  assert.doesNotMatch(show(state,{uncertain:true}).textContent,/Disponible para realizar/);
});
test('intento sin evidencia previa nunca aparece como comprobación válida',()=>{
  const {merge,show}=catalog();
  const text=show(merge(undefined,'failure',now-1,undefined,{code:'REDIRECT'})).textContent;
  assert.match(text,/Último intento:/);assert.doesNotMatch(text,/Última comprobación:|Disponible para realizar/);
});
test('recuperación y nueva evidencia reemplazan el aviso',()=>{
  const {show,state,merge}=catalog();
  const failed=merge(state,'failure',now-200,undefined,{code:'REDIRECT'});
  const healed=merge(failed,'confirmed',now-1,{availability:'closed'});
  const text=show(healed).textContent;
  assert.match(text,/Cuestionario cerrado/);assert.doesNotMatch(text,/redirigió|Disponible para realizar|histórica|Último intento/);
});

test('fila sin entrega online requiere resumen inequívoco y carecer de acciones de envío',()=>{
  for(const other of [summary(sent),div('submissionstatusdraft','Borrador'),
    el('a',{href:item.url+'&action=editsubmission'},'Editar entrega')]){
    assert.throws(()=>read([summary(offline),other]),{code:'STATE_UNKNOWN'});
  }
  assert.throws(()=>read([div('submissionstatus',offline)]),{code:'STATE_UNKNOWN'});
  assert.equal(read([summary(offline),div('intro',summary(sent))]).noOnlineSubmission,true);
});
test('una referencia excluida no altera el botón ausente ni la nota oficial',()=>{
  assert.equal(read([summary(none),div('intro',summary(offline))]).assignAvailability,'no_submission_option');
  assert.equal(read([summary(sent),div('intro',feedback()),feedback()]).grade,mark);
  assert.equal(read([summary(none),div('description',feedback()),feedback()]).evaluationGrade,mark);
});
test('marcas de cuerpo ausentes y vista retirada con identidad obligatoria',async()=>{
  const legacy=runtime(page([summary(sent)],{cls:''}));
  const seen=await legacy.checkDone(item,15000);
  assert.equal(seen.done,true);assert.equal(seen.assignAvailability,undefined);
  await assert.rejects(legacy.checkDone(item,15000,null,false,true),{code:'VIEW_MISMATCH'});
  assert.deepEqual(legacy.calls,[[item.url,'GET'],[item.url,'GET']]);
});
test('validación complementaria exige cuenta, curso y módulo',()=>{
  const {binding}=catalog('assign',{delivery:'submitted'});
  const view=(cls,user=42)=>page([summary(sent)],{cls,user});
  assert.equal(C.discoveredDestination(view('cmid-3 course-7'),binding,'42'),true);
  assert.equal(C.discoveredDestination(view('cmid-3 course-8'),binding,'42'),false);
  assert.throws(()=>C.discoveredDestination(view('cmid-4 course-7'),binding,'42'),{code:'VIEW_MISMATCH'});
  assert.throws(()=>C.discoveredDestination(view('cmid-3 course-7',41),binding,'42'),{code:'ACCOUNT_CHANGED'});
});
test('mismo intento y reloj anterior no actualizan fechas',()=>{
  const {binding,state}=catalog();
  const attempt=at=>({result:'confirmed',at,observedAt:at,courseConfirmed:true});
  for(const [t,status] of [[first,'shared'],[first-1,'invalid']]){
    const result=C.mergeDiscoveredEvidence(state,binding,attempt(t),{availability:'closed'},origin,now);
    assert.equal(result.status,status);assert.equal(result.changed,false);
    assert.deepEqual(result.state,state);
  }
});
test('participación y nota conservan su fecha si solo se renueva la disponibilidad',()=>{
  const {state,project,show,merge,date}=catalog('quiz',{participation:'finished',grade:{value:mark,at:first}});
  const fresh=merge(state,'confirmed',now-1,{availability:'closed'});
  assert.equal(project(fresh).evidence.factAt.participation,first);
  assert.equal(project(fresh).evidence.facts.grade.at,first);
  const text=show(fresh).textContent;
  assert.ok(text.includes('evidencia histórica del '+date(first)));
  assert.ok(text.includes('Calificación histórica: '+mark+' ('+date(first)+')'));
  assert.ok(text.includes('Última comprobación: '+date(now-1)));
});
test('una redirección compartida no tapa avisos prioritarios',()=>{
  const {state,show,merge}=catalog();
  const failed=merge(state,'failure',now-1,undefined,{code:'REDIRECT'});
  assert.match(show(failed,{checking:true}).textContent,/Comprobando en Moodle/);
  for(const [status,re] of [['invalid_session',/sesión cambió/],['storage_failed',/no se pudo guardar/i],
    ['cancelled',/cancelada/]]){
    const text=show(failed,{uiState:{status}}).textContent;
    assert.match(text,re);assert.doesNotMatch(text,/Disponible para realizar/);
  }
});
function label(auto,manual,failure,position='top'){
  const id='assign:3',store={auto:{[id]:auto},manual:{[id]:manual}};
  const line=start=>block(start,'\n')+'\n';
  const render=line('  const key=it=>')+line('  const completion=it=>')+line('  const actionable=phase=>')+
    block('  const evaluationGrade=it=>','  const manualLabels=')+block('  const verificationDay=','\n\n')+
    block('  const confirmedLabels=','  const panel=document.createElement(');
  return vm.runInNewContext(render+'\nsourceLabel(it,"pending")',{C,it:item,state:{store},failures:{[id]:failure},
    preferences:{position},retiredModules:new Set(),stamps:{[id]:{stateAt:auto.t,t:first}}});
}
test('fila ordinaria conserva confirmación y oculta edición tras fallo',()=>{
  const auto={source:'moodle',done:true,t:first-1,assignAvailability:'edit_submission'};
  assert.match(label(auto,null,null),/Puedes editar tu entrega/);
  const text=label(auto,'no',{code:'NETWORK'});
  assert.match(text,/Entregada según Moodle/);assert.match(text,/Tu declaración indica lo contrario/);
  assert.match(text,/Pendiente de volver a comprobar/);assert.match(text,/Verificado el/);
  assert.doesNotMatch(text,/Puedes editar/);
  assert.doesNotMatch(label(auto,null,null,'hidden'),/Verificado el/);
});
test('declaración estudiantil y calificación sin entrega se distinguen',()=>{
  const auto={source:'moodle',done:false,t:first,noOnlineSubmission:true,evaluationGrade:mark};
  assert.match(label(auto,null,null),/Sin entrega online requerida según Moodle.*Calificada por Moodle.*Realización sin confirmar/);
  assert.match(label(auto,'yes',{code:'REDIRECT'}),/Declarada como realizada.*Declaración del estudiante.*sin entrega online requerida/);
  assert.doesNotMatch(label(auto,'yes',null),/Entregada según Moodle/);
});
for(const scope of ['activity','complementary'])test('catálogo retira la espera de '+scope+' exactamente al vencer',()=>{
  const {show,state,merge,project,date}=catalog('quiz',{availability:'available',grade:{at:first-1,value:mark}});
  const retryAt=now+30000;
  const later=merge(state,'failure',now-100,undefined,{code:'REDIRECT',attempts:1,retryAt});
  const snapshot=structuredClone(later);
  const record=project(later);
  const states=scope==='complementary'?[{status:'waiting',scope,retryAt}]:
    [{status:'waiting',record},{status:'waiting'}]; // También tras conciliar y soltar la copia de la fila.
  for(const uiState of states){
    for(const offset of [-1,0,1]){
      const text=show(later,{uiState,now:retryAt+offset}).textContent;
      assert.ok(text.includes('Evidencia histórica ('+date(first)+')'),text);
      assert.ok(text.includes('Último intento: '+date(now-100)),text);
      assert.ok(text.includes('Calificación histórica: '+mark),text);
      assert.match(text,/Moodle redirigió/);
      assert.doesNotMatch(text,/Disponible para realizar|eliminad|ocultad/i);
      if(offset<0)assert.match(text,scope==='complementary'?/Disponible desde las/:/Espera activa/);
      else assert.equal(text,show(later,{now:retryAt+offset}).textContent,'La espera vencida debe ceder al aviso persistido');
    }
  }
  assert.deepEqual(later,snapshot);
});
test('el vencimiento global respeta otra espera local más larga y un resultado recuperado',()=>{
  const {show,state,merge}=catalog();
  const later=merge(state,'failure',now-200,undefined,{code:'REDIRECT',attempts:1,retryAt:now+30000});
  const uiState={status:'waiting',scope:'complementary',retryAt:now};
  const text=show(later,{uiState}).textContent;
  assert.match(text,/Moodle redirigió/);assert.match(text,/Espera activa/);
  assert.doesNotMatch(text,/Moodle pidió esperar/);
  const healed=merge(later,'confirmed',now-1,{availability:'closed'});
  assert.equal(show(healed,{uiState}).textContent,show(healed).textContent);
  assert.doesNotMatch(show(undefined,{uiState}).textContent,/espera|tarde/i);
});
test('una pausa sin hora fiable mantiene la advertencia y no inventa un plazo',()=>{
  const {show,state}=catalog();
  const uiState={status:'waiting',scope:'complementary'};
  const text=show(state,{uiState}).textContent;
  assert.match(text,/Moodle pidió esperar/);assert.doesNotMatch(text,/Disponible desde las/);
  assert.match(show(state,{uiState,checking:true}).textContent,/Comprobando en Moodle/);
  assert.match(show(state,{uiState,uncertain:true}).textContent,/pendiente de revalidación/);
  assert.match(show(state,{uiState:{status:'session_waiting'}}).textContent,/pausa temporal/);
});
