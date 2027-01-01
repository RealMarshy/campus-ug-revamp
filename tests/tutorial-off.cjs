'use strict';
// P5-01. Ejecuta content.js completo con un documento sintético y el arranque
// académico en espera. El doble de dialog no certifica la accesibilidad nativa.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const C=require('../core.js');
const read=name=>fs.readFileSync(__dirname+'/../'+name,'utf8');
const source=read('content.js'), css=read('styles.css');
assert.match(source,/const CHOICE_ACADEMIC_RELEASE_ENABLED=false;/);
const program=new vm.Script(source,{filename:'content.js'});
const origin='https://panel.invalid', prefix='ugr2:'+origin+':42:', key=prefix+'tutorial';
const saved=(resumeStep=0,outcome='none')=>({schema:1,outcome,resumeStep});
const settle=()=>new Promise(resolve=>setImmediate(resolve));

function store(data={},start=false){
  const queue=new Map(), observers=[];
  const effects={writes:[],reads:[],locks:[],http:0};
  const locks={request(name,options,fn){
    effects.locks.push(name);
    if(!name.endsWith(':tutorial'))return start?fn({name}):new Promise(()=>{});
    const done=(queue.get(name)||Promise.resolve()).then(()=>(fn||options)({name}));
    queue.set(name,done.catch(()=>{}));
    return done;
  }};
  const local={
    async getKeys(){return Object.keys(data);},
    async get(keys){
      effects.reads.push(keys);
      const list=Array.isArray(keys)?keys:[keys];
      return structuredClone(Object.fromEntries(list.filter(k=>Object.hasOwn(data,k)).map(k=>[k,data[k]])));
    },
    async set(changes){
      effects.writes.push(structuredClone(changes));
      Object.assign(data,structuredClone(changes));
      for(const fn of observers)fn(Object.fromEntries(Object.entries(changes).map(([k,newValue])=>[k,{newValue}])),'local');
    }
  };
  return {data,local,observers,locks,effects};
}

async function mount(db=store(),user='42',site=origin){
  const nodes=new Map();
  let panel;
  function element(){
    const handlers={};
    return {
      style:{setProperty(){},removeProperty(){}},dataset:{},classList:{toggle(){},contains:()=>false},
      hidden:false,disabled:false,open:false,textContent:'',children:[],scrollTop:0,
      addEventListener(name,fn){(handlers[name]??=[]).push(fn);},removeEventListener(){},
      emit(type,options={}){
        const ev={type,target:this,...options,preventDefault(){this.defaultPrevented=true;},stopPropagation(){}};
        for(const fn of handlers[type]||[])fn(ev);
        if(type==='click'&&this!==panel)panel.bubble(ev);
        return ev;
      },
      bubble(ev){for(const fn of handlers.click||[])fn(ev);},
      click(){if(!this.disabled)this.emit('click');},
      focus(){document.activeElement=this;document.onFocus?.(this);},
      cloneNode(deep){assert.equal(deep,false);return element();},
      replaceWith(node){
        assert.equal(nodes.get('#ugr-guide-title'),this);
        nodes.set('#ugr-guide-title',node);
      },
      scrollIntoView(){},
      showModal(){assert.equal(this.open,false);this.open=true;},
      close(){this.open=false;this.emit('close');},
      append(child){child.parentElement=this;},prepend(){},before(){},after(){},
      setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];},toggleAttribute(k,v){this[k]=v;},
      querySelectorAll:()=>[],querySelector:ui,contains:()=>false,closest:()=>null
    };
  }
  function ui(sel){
    if(!nodes.has(sel)){
      if(/^(#ugr-guide|\[data-(open-)?guide)/.test(sel)){
        const attr=sel[0]==='#'?'id="'+sel.slice(1)+'"':sel.slice(1,-1);
        assert.equal(panel.innerHTML.split(attr).length,2,sel);
      }
      nodes.set(sel,element());
    }
    return nodes.get(sel);
  }
  const document={...element(),documentElement:element(),body:element(),user,
    getElementById:id=>id==='ugr-panel'&&panel||null,
    querySelector:()=>null,querySelectorAll:sel=>sel==='script:not([src])'?[{textContent:JSON.stringify({userId:document.user,sesskey:'demo'})}]:[],
    createElement:tag=>tag==='section'?(panel=element()):element()};
  const window=element();
  const context=vm.createContext({document,window,location:{origin:site},UGCore:C,performance,AbortController,
    URL,URLSearchParams,TextEncoder,structuredClone,matchMedia:element,getComputedStyle:()=>({colorScheme:'light'}),
    MutationObserver:class{observe(){} disconnect(){}},requestAnimationFrame(){},cancelAnimationFrame(){},
    navigator:{locks:db.locks,onLine:true},chrome:{storage:{local:db.local,onChanged:{addListener:fn=>db.observers.push(fn)}}},
    setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},
    fetch(url){db.effects.http++;db.lastRequest=url;return new Promise(()=>{});}});
  program.runInContext(context);
  await settle();
  const guide=ui('#ugr-guide'), opener=ui('[data-open-guide]');
  const control=which=>ui('[data-guide-'+which+']');
  const click=async which=>{(which==='open'?opener:control(which)).click();await settle();};
  return {db,guide,document,window,panel,ui,opener,get title(){return ui('#ugr-guide-title');},control,click,context};
}

test('Bienvenida voluntaria, una sola instancia y sin lectura inicial exclusiva',async()=>{
  const t=await mount();
  assert.equal(t.guide.open,false);
  assert.equal(t.opener.disabled,false);
  assert.deepEqual(t.db.effects.locks,['campus-ug-revamp:42']);
  assert.ok(!t.db.effects.reads.includes(key));
  program.runInContext(t.context);
  await t.click('open');
  assert.equal(t.guide.open,true);
  assert.equal(t.document.activeElement,t.title);
  assert.equal(t.control('back').disabled,true);
  assert.match(t.title.textContent,/Campus UG/);
  assert.deepEqual(t.db.effects.writes,[]);
  assert.equal(t.db.effects.http,0);
});

test('Cerrar en un paso intermedio, reanudar y finalizar. El recorrido sigue disponible',async()=>{
  const t=await mount();
  await t.click('open');
  await t.click('next');
  assert.equal(t.control('progress').value,2);
  await t.click('close');
  assert.equal(t.guide.open,false);
  assert.equal(t.document.activeElement,t.opener);
  assert.deepEqual(t.db.data[key],saved(1));
  await t.click('open');
  assert.equal(t.control('progress').value,2);
  assert.equal(t.control('next').disabled,false);
  await t.click('back');
  assert.equal(t.control('progress').value,1);
  for(let i=2;i<=5;i++){
    await t.click('next');
    assert.equal(t.control('progress').value,i);
    assert.equal(t.document.activeElement,t.title);
  }
  assert.equal(t.control('next').textContent,'Finalizar');
  await t.click('next');
  assert.deepEqual(t.db.data[key],saved(0,'completed'));
  assert.equal(t.guide.open,false);
  await t.click('open');
  assert.equal(t.control('progress').value,1);
  await t.click('next');
  await t.click('close');
  assert.deepEqual(t.db.data[key],saved(0,'completed'));
  assert.equal(t.db.effects.writes.length,2);
});

test('Escape guarda solo el paso, omitir lo descarta y no hay bienvenida forzada al recargar',async()=>{
  const t=await mount();
  await t.click('open');
  await t.click('next');
  const event=t.guide.emit('cancel');
  assert.ok(event.defaultPrevented);
  await settle();
  assert.equal(t.guide.open,false);
  assert.equal(t.document.activeElement,t.opener);
  const reopened=await mount(t.db);
  assert.equal(reopened.guide.open,false);
  await reopened.click('open');
  assert.equal(reopened.control('progress').value,2);
  await reopened.click('skip');
  assert.deepEqual(t.db.data[key],saved(0,'dismissed'));
  const fresh=await mount(t.db);
  assert.equal(fresh.guide.open,false);
  await fresh.click('open');
  assert.equal(fresh.control('progress').value,1);
  await fresh.click('next');
  await fresh.click('close');
  assert.deepEqual(t.db.data[key],saved(0,'dismissed'));
});

test('Las cinco pantallas orientan sobre estados reales y no prometen una verificación de foros',async()=>{
  const t=await mount();
  await t.click('open');
  const expected=[/Moodle.*Actividades adicionales del curso/,/Próximas.*Atrasadas.*Pendientes.*Sin verificar/,
    /Entregadas.*Moodle.*Declaración del estudiante.*foros.*nota.*no demuestra/,
    /«Actualizar».*mes actual.*dos siguientes.*reutilizar.*«Comprobar todo».*seis meses.*tres anteriores.*tareas, cuestionarios y encuestas.*tardar más.*⟳.*última entrega.*fecha de comprobación/,/Enfoque.*Personalizar.*Guía rápida/];
  for(const [i,re] of expected.entries()){
    const text=[t.title,t.control('text'),t.control('tip')].map(n=>n.textContent).join(' ');
    assert.match(text,re);
    // A speech engine can omit the circular arrow entirely.
    if(i===3){
      assert.match(text.replaceAll('⟳',''),/botón «Comprobar esta actividad».*fila/);
      assert.match(source,/<button [^>]*data-refresh>Actualizar<\/button>/);
      assert.match(source,/<button [^>]*data-reverify-all>Comprobar todo<\/button>/);
      assert.match(source,/data-cancel hidden>Cancelar comprobación<\/button>/);
      assert.doesNotMatch(text,/reverific/i);
      assert.match(text,/Comprobar esta actividad.*cuando esté disponible/);
    }
    if(i===4){
      assert.match(text,/Mostrar todas.*temporalmente.*filtros.*parcial.*Volver a.*Personalizar/);
    }
    assert.doesNotMatch(text,/choice|automáticamente confirma|https?:/i);
    assert.equal(t.ui('#ugr-guide-step').textContent,'Paso '+(i+1)+' de 5');
    await t.click('next');
  }
  assert.equal(t.guide.open,false);
});

test('Sin HTTP ni escrituras académicas durante la consulta inicial pendiente',async()=>{
  const t=await mount(store({},true));
  assert.equal(t.db.effects.http,1);
  assert.equal(new URL(t.db.lastRequest).pathname,'/my/');
  const metrics=t.panel.dataset.metrics;
  const before=t.db.effects.reads.length;
  await t.click('open');
  await t.click('next');
  await t.click('close');
  assert.equal(t.db.effects.http,1);
  assert.deepEqual(t.db.effects.writes,[{[key]:saved(1)}]);
  assert.deepEqual(t.db.effects.reads.slice(before),[key,key]);
  assert.deepEqual(t.db.effects.locks,['campus-ug-revamp:42',key,key]);
  assert.equal(t.panel.dataset.metrics,metrics);
});

test('El estado previo, la personalización y los datos de otras cuentas permanecen idénticos',async()=>{
  const db=store({
    [prefix+'presentation']:{schema:1,appearance:'dark',fontSize:'large',mode:'custom',extra:[null,1]},
    [prefix+'cache']:{schema:2,months:{}},
    [prefix+'history']:{schema:1,changes:[{type:'manual',key:'forum:15',value:{participation:'yes'}}]},
    [prefix+'manual:assign:7']:{participation:'no'},
    [prefix+'verification']:{schema:1,records:{'assign:7':{t:12345,grade:'8',gradeAt:12000}}},
    [prefix+'visits']:[{id:'quiz:2',t:12345}],
    [prefix+'discovered']:{schema:1,items:{}},
    [prefix+'choiceState']:{sentinel:true},
    [key.replace(':42:',':84:')]:saved(4)
  });
  const before=structuredClone(db.data), academic=C.readState(before,prefix,origin);
  assert.equal(academic.manual['forum:15'],'yes');
  const t=await mount(db);
  await t.click('open');
  assert.equal(t.guide.dataset.ugrPalette,'dark');
  assert.equal(t.panel.dataset.fontSize,'large');
  assert.equal(t.control('progress').value,1);
  await t.click('skip');
  assert.deepEqual(db.data,{...before,[key]:saved(0,'dismissed')});
  assert.deepEqual(C.readState(db.data,prefix,origin),academic);
  assert.deepEqual(db.effects.writes,[{[key]:saved(0,'dismissed')}]);
  assert.equal(db.effects.http,0);
});

test('Identidad separada por sede y usuario, incluso sin preferencias previas',async()=>{
  const db=store({[key]:saved(3)});
  for(const [user,site] of [['84',origin],['42','https://otra.invalid']]){
    const t=await mount(db,user,site);
    await t.click('open');
    assert.equal(t.control('progress').value,1);
    await t.click('skip');
    const own='ugr2:'+site+':'+user+':tutorial';
    assert.deepEqual(db.effects.writes.at(-1),{[own]:saved(0,'dismissed')});
    assert.deepEqual(db.data[key],saved(3));
  }
  const anon=await mount(db,null);
  assert.equal(anon.opener.disabled,true);
  anon.opener.emit('click');
  assert.equal(anon.guide.open,false);
  assert.equal(db.effects.writes.length,2);
});

test('D01 y D02. El cierre usa el registro fresco y conserva propiedades propias',async()=>{
  const db=store({[key]:saved()}),t=await mount(db);
  await t.click('open');
  await t.click('next');
  const extra=JSON.parse('{"__proto__":{"own":true},"extra":[null,{"a":false}]}');
  db.data[key]={...saved(),...extra};
  await t.click('close');
  assert.deepEqual(db.data[key],{...saved(1),...extra});
  assert.equal(Object.getPrototypeOf(db.data[key]),Object.prototype);
  assert.equal(db.data[key].own,undefined);
});

test('Registros dañados o futuros se conservan y la guía funciona sin escritura',async()=>{
  for(const value of [null,[],false,0,{...saved(),schema:2},saved(-1),saved(5),saved('1'),saved(.5),saved(0,'other')]){
    const t=await mount(store({[key]:value}));
    await t.click('open');
    assert.match(t.control('error').textContent,/sin guardar/);
    await t.click('next');
    assert.equal(t.control('progress').value,2);
    await t.click('close');
    assert.equal(t.guide.open,false);
    assert.equal(t.db.effects.writes.length,0);
    assert.deepEqual(t.db.data[key],value);
  }
});

test('Un fallo al abrir o la ausencia de Web Locks no provoca escritura',async()=>{
  for(const mode of ['get','lock','invalid']){
    const t=await mount();
    if(mode==='lock')t.db.locks.request=async()=>{throw Error('lock');};
    else t.db.local.get=async()=>{if(mode==='invalid')return null;throw Error('get');};
    await t.click('open');
    assert.match(t.control('error').textContent,/sin guardar/);
    await t.click('skip');
    assert.equal(t.guide.open,false);
    assert.deepEqual(t.db.effects.writes,[]);
  }
});

test('El segundo get rechazado conserva la sesión y permite salir sin guardar',async()=>{
  const t=await mount();
  await t.click('open');
  await t.click('next');
  t.db.local.get=async()=>{throw Error('privado');};
  await t.click('close');
  assert.equal(t.guide.open,true);
  assert.equal(t.control('retry').hidden,false);
  assert.equal(t.document.activeElement,t.control('retry'));
  assert.doesNotMatch(t.control('error').textContent,/privado/);
  t.guide.emit('cancel');
  assert.equal(t.guide.open,false);
  assert.deepEqual(t.db.effects.writes,[]);
});

test('Reintento tras fallo de guardado para cerrar, omitir y finalizar',async()=>{
  for(const [action,i,expected] of [['close',1,saved(1)],['skip',0,saved(0,'dismissed')],['next',4,saved(0,'completed')]]){
    const t=await mount(),set=t.db.local.set;
    await t.click('open');
    for(let j=0;j<i;j++)await t.click('next');
    t.db.local.set=async()=>{throw Error('privado');};
    await t.click(action);
    assert.equal(t.guide.open,true);
    assert.equal(t.control('progress').value,i+1);
    assert.equal(t.control('retry').hidden,false);
    assert.match(t.control('error').textContent,/No se pudo guardar/);
    assert.deepEqual(t.db.data,{});
    t.db.local.set=set;
    await t.click('retry');
    assert.equal(t.guide.open,false);
    assert.deepEqual(t.db.effects.writes,[{[key]:expected}]);
  }
});

test('Dos pestañas. Una finalización o un paso más reciente prevalece sobre un cierre antiguo',async()=>{
  for(const outcome of ['completed','dismissed','none']){
    const db=store(),a=await mount(db),b=await mount(db);
    await Promise.all([a.click('open'),b.click('open')]);
    await a.click('next');
    if(outcome==='completed')for(let i=0;i<5;i++)await b.click('next');
    if(outcome==='dismissed')await b.click('skip');
    if(outcome==='none'){await b.click('next');await b.click('next');await b.click('close');}
    await a.click('close');
    assert.deepEqual(db.data[key],saved(outcome==='none'?2:0,outcome));
    assert.equal(db.effects.writes.length,1);
    assert.equal(db.effects.http,0);
  }
});

test('Identidad perdida durante la lectura. Ninguna escritura tardía',async()=>{
  for(const event of ['cuenta','pagehide']){
    const t=await mount();
    await t.click('open');
    await t.click('next');
    const hold=Promise.withResolvers();
    t.db.local.get=()=>hold.promise;
    await t.click('close');
    if(event==='cuenta')t.document.user='84';
    else t.window.emit('pagehide');
    hold.resolve({});
    await settle();
    assert.equal(t.guide.open,false);
    assert.equal(t.opener.disabled,true);
    assert.deepEqual(t.db.effects.writes,[]);
  }
});

test('Cerrar durante la primera lectura y reabrir no aplica el resultado anterior',async()=>{
  const t=await mount(),get=t.db.local.get,hold=Promise.withResolvers();
  t.db.local.get=()=>hold.promise;
  await t.click('open');
  await t.click('close');
  assert.equal(t.guide.open,false);
  t.db.local.get=get;
  await t.click('open');
  hold.resolve({[key]:saved(4)});
  await settle();
  assert.equal(t.guide.open,true);
  assert.equal(t.control('progress').value,1);
  assert.equal(t.db.effects.writes.length,0);
});

test('Cambio de apariencia en otra pestaña conserva el paso y el foco',async()=>{
  const t=await mount();
  await t.click('open');
  await t.click('next');
  t.control('back').focus();
  for(const appearance of ['dark','light','auto']){
    const change={[prefix+'presentation']:{newValue:{schema:1,appearance}}};
    for(const notify of t.db.observers)notify(change,'local');
    assert.equal(t.guide.dataset.ugrPalette,appearance==='dark'?'dark':'light');
    assert.equal(t.control('progress').value,2);
    assert.equal(t.document.activeElement,t.control('back'));
  }
});

test('Contrato estático de diálogo, controles, foco, tamaños y recursos',()=>{
  const html=source.match(/<dialog id="ugr-guide"[^]*?<\/dialog>/)[0];
  assert.match(source,/data-open-guide aria-haspopup="dialog" aria-controls="ugr-guide"/);
  assert.match(html,/aria-labelledby="ugr-guide-title"/);
  assert.match(html,/data-guide-close autofocus>/);
  assert.match(html,/id="ugr-guide-title" tabindex="-1" aria-describedby="ugr-guide-step ugr-guide-text ugr-guide-tip">/);
  assert.equal(html.match(/\bautofocus\b/g)?.length,1);
  assert.match(html,/data-guide-error role="alert"/);
  assert.equal((html.match(/<button type="button"/g)||[]).length,5);
  assert.doesNotMatch(html,/\b(src|href|action|onclick|style)=/i);
  assert.match(css,/\.ugr-panel .+focus-visible/);
  assert.match(css,/\.ugr-guide[^{}]*\{[^}]+max-height: calc\(100dvh - 2rem\)/);
  assert.match(css,/\.ugr-panel \.ugr-guide \{[^}]*overflow-wrap: anywhere/);
  assert.match(css,/\.ugr-guide-actions \{[^}]*flex-wrap: wrap/);
  const code=source.slice(source.indexOf('  function setupGuide()'),source.indexOf('  closeGuide=setupGuide()'));
  assert.ok(code.length>0);
  assert.doesNotMatch(code,/\b(fetch|requestAnimationFrame|synchronize|load|updatePresentation|changeManual|XMLHttpRequest|innerHTML|sendBeacon|localStorage)\b/);
});

test('Sin avanzar, cerrar al inicio no requiere otra lectura ni otra escritura',async()=>{
  const t=await mount();
  await t.click('open');
  await t.click('close');
  assert.equal(t.guide.open,false);
  assert.equal(t.db.effects.reads.filter(k=>k===key).length,1);
  assert.deepEqual(t.db.effects.writes,[]);
});

test('Una finalización explícita prevalece sobre un paso provisional de otra pestaña',async()=>{
  const db=store(),a=await mount(db),b=await mount(db);
  await a.click('open');
  await b.click('open');
  await a.click('next');
  await a.click('close');
  for(let i=0;i<5;i++)await b.click('next');
  assert.equal(b.guide.open,false);
  assert.deepEqual(db.data[key],saved(0,'completed'));
});

test('Una escritura ya enviada solo alcanza la clave original al cambiar la cuenta',async()=>{
  const t=await mount(),hold=Promise.withResolvers();
  const original=t.db.local.set;
  let sent=0;
  t.db.local.set=async changes=>{sent++;await hold.promise;await original(changes);};
  await t.click('open');
  await t.click('skip');
  assert.equal(sent,1);
  assert.equal(t.control('next').disabled,true);
  t.document.user='84';
  hold.resolve();
  await settle();
  assert.equal(t.guide.open,false);
  assert.equal(t.opener.disabled,true);
  assert.deepEqual(t.db.effects.writes,[{[key]:saved(0,'dismissed')}]);
  assert.deepEqual(t.db.data,{[key]:saved(0,'dismissed')});
});

test('Una lectura corrupta al cerrar impide sobrescribir la versión nueva',async()=>{
  const t=await mount();
  await t.click('open');
  await t.click('next');
  const newer={schema:2,unknown:true};
  t.db.data[key]=newer;
  await t.click('close');
  assert.equal(t.guide.open,true);
  assert.equal(t.control('retry').hidden,false);
  assert.deepEqual(t.db.effects.writes,[]);
  assert.deepEqual(t.db.data[key],newer);
  await t.click('close');
  assert.equal(t.guide.open,false);
});

test('Sin pérdida del foco al actualizar el panel mientras la guía está abierta',async()=>{
  const t=await mount();
  await t.click('open');
  await t.click('next');
  t.control('next').focus();
  const body=t.ui('[data-list-body]');
  body.setAttribute('role','tabpanel');
  body.setAttribute('aria-labelledby','ugr-tab-proximas');
  for(const notify of t.db.observers)notify({[prefix+'presentation']:{newValue:{schema:1,mode:'custom',fontSize:'small'}}},'local');
  assert.equal(body.role,undefined);
  assert.equal(body['aria-labelledby'],undefined);
  assert.equal(t.panel.dataset.fontSize,'small');
  assert.equal(t.guide.open,true);
  assert.equal(t.document.activeElement,t.control('next'));
  assert.equal(t.control('progress').value,2);
  assert.deepEqual(t.db.effects.writes,[]);
});

test('Contraste de texto en las dos paletas estáticas',()=>{
  const lum=hex=>(hex.length===3?hex.replace(/./g,'$&$&'):hex).match(/\w\w/g).map(s=>parseInt(s,16)/255)
    .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
    .reduce((v,x,i)=>v+x*[.2126,.7152,.0722][i],0);
  for(const mode of ['light','dark']){
    const block=css.split('[data-ugr-palette="'+mode+'"] {')[1].split('}')[0];
    assert.ok(block);
    const values=Object.fromEntries([...block.matchAll(/--ugr-([\w-]+): #([\da-f]{3}|[\da-f]{6});/gi)].map(m=>[m[1],lum(m[2])]));
    for(const [fg,bg] of [['text','surface'],['muted','surface'],['base-blue','surface'],['base-red','surface'],['base-blue','blue-bg']]){
      const a=values[fg],b=values[bg];
      assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,mode+' '+fg+' '+bg);
    }
  }
});

function pressTab(t,target,options={}){
  target.focus();
  const event=t.guide.emit('keydown',{target,key:'Tab',...options});
  return Boolean(event.defaultPrevented);
}

test('La descripción accesible del diálogo incluye la explicación y el consejo del paso',()=>{
  const html=source.match(/<dialog id="ugr-guide"[^]*?<\/dialog>/)[0];
  const ids=html.match(/^<dialog [^>]*aria-describedby="([^"]+)"/)?.[1];
  assert.equal(ids,'ugr-guide-text ugr-guide-tip');
  for(const id of ids.split(' ')){
    assert.equal(html.split('id="'+id+'"').length,2);
    assert.ok(html.includes('<p id="'+id+'" data-'+id.slice(4)+'>'));
  }
});

test('El foco llega al título con el paso completo al abrir, avanzar, volver y reabrir',async()=>{
  const t=await mount(),focos=[],titulos=[];
  t.document.onFocus=element=>{
    if(element!==t.title)return;
    titulos.push(element);
    focos.push([t.control('progress').value,t.title.textContent,t.ui('#ugr-guide-step').textContent,
      t.control('text').textContent,t.control('tip').textContent]);
  };
  await t.click('open');
  for(let i=1;i<5;i++)await t.click('next');
  for(let i=5;i>1;i--)await t.click('back');
  await t.click('close');
  await t.click('open');
  assert.deepEqual(focos.map(f=>f[0]),[1,2,3,4,5,4,3,2,1,1]);
  // Un clic puede cambiar de paso sin que el lector observe el foco intermedio en el botón.
  for(let i=1;i<9;i++)assert.notEqual(titulos[i],titulos[i-1]);
  for(const [n,titulo,paso,texto,consejo] of focos){
    assert.equal(paso,'Paso '+n+' de 5');
    assert.ok(titulo&&texto&&consejo);
    assert.deepEqual([n,titulo,paso,texto,consejo],focos[n-1]);
  }
  for(const i of [1,3,4])assert.equal(new Set(focos.map(f=>f[i])).size,5);
  assert.deepEqual(t.db.effects.writes,[]);
  assert.equal(t.db.effects.http,0);
});

test('Tab y Mayús+Tab cierran el recorrido entre los extremos en los cinco pasos',async()=>{
  const t=await mount();
  await t.click('open');
  for(let n=1;n<=5;n++){
    assert.equal(t.control('progress').value,n);
    assert.ok(pressTab(t,t.control('close'),{shiftKey:true}));
    assert.equal(t.document.activeElement,t.control('next'));
    assert.ok(pressTab(t,t.control('next')));
    assert.equal(t.document.activeElement,t.control('close'));
    if(n<5)await t.click('next');
  }
  assert.deepEqual(t.db.effects.writes,[]);
});

test('Se respetan la navegación interior, los atajos y los eventos ya atendidos',async()=>{
  const t=await mount();
  await t.click('open');
  for(const options of [{ctrlKey:true},{altKey:true},{metaKey:true},{key:'Enter'},{key:'Escape'}])
    assert.equal(pressTab(t,t.control('next'),options),false);
  pressTab(t,t.control('next'),{defaultPrevented:true});
  assert.equal(t.document.activeElement,t.control('next'));
  for(const target of [t.title,t.control('skip')]){
    assert.equal(pressTab(t,target),false);
    assert.equal(pressTab(t,target,{shiftKey:true}),false);
  }
  assert.equal(pressTab(t,t.control('close')),false);
  assert.equal(pressTab(t,t.control('next'),{shiftKey:true}),false);
  t.guide.emit('cancel');
  assert.equal(t.document.activeElement,t.opener);
  assert.equal(pressTab(t,t.control('next')),false);
});

test('Mientras se lee el progreso, Tab llega a Cerrar y Escape permite salir sin guardar',async()=>{
  const t=await mount(),hold=Promise.withResolvers();
  t.db.local.get=()=>hold.promise;
  await t.click('open');
  assert.ok(pressTab(t,t.title));
  assert.equal(t.document.activeElement,t.control('close'));
  assert.ok(pressTab(t,t.control('close'),{shiftKey:true}));
  assert.equal(t.document.activeElement,t.control('close'));
  t.guide.emit('cancel');
  hold.resolve({});
  await settle();
  assert.equal(t.guide.open,false);
  assert.equal(t.document.activeElement,t.opener);
  assert.deepEqual(t.db.effects.writes,[]);
});

test('Guardar mantiene un foco disponible y un error dirige a Reintentar',async()=>{
  const t=await mount(),hold=Promise.withResolvers();
  await t.click('open');
  t.db.local.set=()=>hold.promise;
  t.control('skip').focus();
  await t.click('skip');
  assert.equal(t.control('skip').disabled,true);
  assert.equal(t.document.activeElement,t.control('close'));
  assert.ok(pressTab(t,t.control('close')));
  assert.equal(t.document.activeElement,t.control('close'));
  hold.reject(Error('guardado'));
  await settle();
  assert.equal(t.document.activeElement,t.control('retry'));
  assert.equal(pressTab(t,t.control('retry')),false);
  assert.ok(pressTab(t,t.control('close'),{shiftKey:true}));
  assert.equal(t.document.activeElement,t.control('next'));
  t.guide.emit('cancel');
  assert.equal(t.document.activeElement,t.opener);
  assert.deepEqual(t.db.effects.writes,[]);
});

test('Escape revela el botón aun si el diálogo ya le devolvió el foco',async()=>{
  const t=await mount(), moves=[];
  await t.click('open');
  t.guide.addEventListener('close',()=>t.opener.focus());
  t.opener.scrollIntoView=({block,inline,behavior})=>{
    assert.equal(t.guide.open,false);
    assert.equal(t.document.activeElement,t.opener);
    moves.push([block,inline,behavior]);
  };
  t.guide.emit('cancel');
  await settle();
  assert.deepEqual(moves,[['nearest','nearest','instant']]);
  assert.deepEqual(t.db.effects.writes,[]);
  assert.equal(t.db.effects.http,0);
});

test('Cerrar después de avanzar revela el botón y conserva el paso guardado',async()=>{
  const t=await mount();
  let visible=false;
  t.opener.scrollIntoView=()=>{visible=t.document.activeElement===t.opener;};
  await t.click('open');
  await t.click('next');
  await t.click('close');
  assert.ok(visible);
  assert.deepEqual(t.db.data[key],saved(1));
  assert.equal(t.db.effects.writes.length,1);
  assert.equal(t.db.effects.http,0);
});

test('Sin retorno del foco o al salir de la página, la guía no desplaza el panel',async()=>{
  for(const action of ['sin-foco','pagehide']){
    const t=await mount();
    let moves=0;
    await t.click('open');
    t.opener.scrollIntoView=()=>{moves++;};
    if(action==='pagehide')t.window.emit('pagehide');
    else{
      t.opener.focus=()=>{};
      t.guide.emit('cancel');
    }
    await settle();
    assert.equal(t.guide.open,false);
    assert.equal(moves,0);
    assert.deepEqual(t.db.effects.writes,[]);
  }
});
