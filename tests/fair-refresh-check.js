async page=>{
  const origin='http://127.0.0.1:8765', start=Date.UTC(2030,5,15,12), day=86400e3;
  const prefix='ugr2:'+origin+':42:', reads=[], identity='<script>M.cfg={"userid":42};</script>';
  let passed=0,restored=false,wrongModule=false,denied=false,calendarBusy=false,accessCase=null;
  const check=(ok,label)=>{if(!ok)throw Error(label);passed++;};
  const idle=()=>page.waitForFunction(()=>!document.querySelector('[data-refresh]')?.disabled&&document.querySelector('.ugr-note')?.textContent.includes('finalizada'));
  const report=()=>page.evaluate(()=>JSON.parse(window.fixtureDiagnostic()).lastRun);
  const refresh=async()=>{await page.getByRole('button',{name:'Actualizar',exact:true}).click();await idle();return report();};
  const record=async id=>page.evaluate(({prefix,id})=>JSON.parse(localStorage.fixture)[prefix+'verification'].records['assign:'+id],{prefix,id});
  await page.clock.setFixedTime(start);
  await page.addInitScript(({prefix,start,day})=>{
    if(localStorage.fixture)return;
    const history=[],records={};
    const ages=[2,2,2,2,30,90,181];
    for(let i=0;i<ages.length;i++){
      const cmid=String(i+1), due=start-ages[i]*day, t=start-(i<4?2*day:239*60000);
      const it={mod:'assign',cmid,id:cmid,name:'Actividad de prueba '+cmid,course:'Curso sintético',courseId:1,
        due:due/1000,synced:t,url:location.origin+'/mod/assign/view.php?id='+cmid};
      const month=new Date(due),key=month.getUTCFullYear()+'-'+(month.getUTCMonth()+1);
      history.push({type:'month',key,value:{t:start,items:[it],activeIds:i<4?[]:[cmid]}},
        {type:'auto',key:'assign:'+cmid,value:{source:'moodle',done:i!==0,t}});
      records['assign:'+cmid]={t,stateAt:t,closedAt:null,...(i?{grade:'7 / 10'}:{})};
    }
    history.push({type:'manual',key:'assign:4',value:{participation:'yes'}});
    localStorage.fixture=JSON.stringify({[prefix+'history']:{schema:1,changes:history},
      [prefix+'verification']:{schema:1,records},[prefix+'presentation']:{schema:1,autoRefreshMinutes:0}});
  },{prefix,start,day});
  await page.route(origin+'/my/',route=>route.fulfill({body:identity}));
  await page.route(origin+'/lib/ajax/service.php?*',route=>{
    const {args}=route.request().postDataJSON()[0];
    if(calendarBusy)return route.fulfill({status:503,body:''});
    if(accessCase)return route.fulfill({json:[{data:buildMoodleMonth(args.year,args.month,[])}]});
    const dates=[[5,-30],[6,-90],[7,-181],...(restored?[[1,30]]:[])];
    const events=dates.flatMap(([id,offset])=>{
      const due=start+offset*day, d=new Date(due);
      return d.getUTCFullYear()===args.year&&d.getUTCMonth()+1===args.month?[{id:id===1?201:id,modulename:'assign',
        eventtype:'due',name:'Actividad de prueba '+id,timesort:due/1000,url:origin+'/mod/assign/view.php?id='+id,
        course:{id:1,fullname:'Curso sintético'}}]:[];
    });
    return route.fulfill({json:[{data:buildMoodleMonth(args.year,args.month,events)}]});
  });
  await page.route(origin+'/mod/assign/view.php?*',route=>{
    const id=Number(route.request().url().split('id=')[1]);
    reads.push(id);
    if(accessCase){
      if(accessCase.response===302)return route.fulfill({status:302,headers:{Location:'/login/index.php'}});
      if([403,404].includes(accessCase.response))return route.fulfill({status:accessCase.response,body:''});
      const cmid=accessCase.response==='wrong'?999:id;
      return route.fulfill({body:'<body id="page-mod-assign-view" class="cmid-'+cmid+'">'+identity+
        '<main><div class="submissionstatusnew"></div></main></body>'});
    }
    if(id===1&&!restored)return route.fulfill({status:404,body:''});
    if(id===3&&denied)return route.fulfill({status:403,body:''});
    if(id===2&&!restored&&!wrongModule)return route.fulfill({status:302,headers:{Location:'/login/index.php'}});
    const grade=id!==3?'<div class="feedbacktable"><table><tr><th>Calificación</th><td>9 / 10</td></tr></table></div>':'';
    const bodyId=wrongModule&&id===2?999:id;
    return route.fulfill({body:'<body id="page-mod-assign-view" class="cmid-'+bodyId+'">'+identity+'<main><div class="submissionstatussubmitted">Submitted</div>'+grade+'</main></body>'});
  });
  await page.goto(origin);await idle();
  check(!reads.length,'La lectura ordinaria excluye las retiradas incluso con TTL vencido');
  const first=await refresh(), g=first.observation.coverage;
  check(first.refreshChecked===0&&reads.length===0&&first.observation.outsideAdvanceWindow>=6,
    'No se buscan notas antiguas ni retiradas sin interacción');
  const signal=async id=>page.evaluate(({id,prefix})=>chrome.storage.local.set({
    [prefix+'visits']:[{id:'assign:'+id,t:Date.now()}]}),{id,prefix});
  await signal(3);await page.clock.setFixedTime(start+60000);
  const second=await refresh();
  check(second.refreshChecked===1&&second.observation.visitedConsumed===1&&reads.join()==='3','Sólo se adelanta la retirada visitada');
  const held=await record(3);
  check(held.grade==='7 / 10'&&held.gradeAt===start-2*day,'Una vista sin nota conserva valor y fecha originales');
  await page.reload();await idle();check((await record(3)).gradeAt===held.gradeAt&&reads.length===1,'Persistencia y F5');
  await page.clock.setFixedTime(start+2*60000);await signal(2);wrongModule=true;
  await refresh();check((await record(2)).grade==='7 / 10','VIEW_MISMATCH preserva la nota');
  wrongModule=false;
  await page.clock.setFixedTime(start+3*60000);calendarBusy=true;await signal(1);
  const busy=await refresh();
  check(!busy.refreshChecked&&busy.observation.courtesyDeferred>0,'El calendario degradado pospone la visita');
  calendarBusy=false;restored=true;
  await page.clock.setFixedTime(start+day);
  const restoredRun=await refresh();
  check(restoredRun.observation.retired===3&&(await record(1)).grade==='9 / 10','Reaparición mediante el calendario y lectura ordinaria');
  check(!reads.includes(4),'La declaración manual se conserva');
  const beforeDirected=reads.length;
  await page.getByRole('tab',{name:/^Entregadas/}).click();
  const oldRow=page.locator('li[data-id="assign:7"]');
  await oldRow.locator('[data-reverify]').click();await idle();
  check(reads.length===beforeDirected+1&&reads.at(-1)===7&&(await record(7)).grade==='9 / 10','La verificación individual corrige una nota fuera del horizonte ordinario');
  const beforeDeep=reads.length;
  await page.evaluate(()=>{window.confirm=()=>true;document.querySelector('[data-reverify-all]').click();});await idle();
  check(reads.slice(beforeDeep).includes(6)&&!reads.slice(beforeDeep).includes(7),'La exhaustiva conserva el límite a sus meses conocidos');
  check((await report()).calendarRequested===6,'La exhaustiva conserva su calendario');
  const traffic=[], lifecycleReads=reads.length;
  calendarBusy=false;
  for(const [response,code,http] of [[403,'HTTP',403],[404,'HTTP',404],[302,'REDIRECT'],['wrong','VIEW_MISMATCH']]){
    accessCase={response};
    const from=reads.length;
    await page.clock.setFixedTime(start);
    await page.evaluate(({prefix,start,day})=>{
      const t=start-3*day;
      const item={mod:'assign',cmid:'51',id:'51',name:'Retirada sintética',course:'Curso sintético',courseId:1,
        due:t/1000,synced:t,url:location.origin+'/mod/assign/view.php?id=51'};
      localStorage.fixture=JSON.stringify({[prefix+'history']:{schema:1,changes:[{type:'month',key:'2030-6',
        value:{t:start,items:[item],activeIds:[]}}]},[prefix+'presentation']:{schema:1,autoRefreshMinutes:0}});
    },{prefix,start,day});
    await page.reload();await idle();
    for(const days of [0,1,2,3,4,6,7]){
      await page.clock.setFixedTime(start+days*day);
      await signal(51);
      const run=await refresh();
      const {coverage,planGroups,totalKnown}=run.observation;
      const diagnostic=await page.evaluate(()=>JSON.parse(window.fixtureDiagnostic()));
      const failure=diagnostic.activeFailures.find(f=>f.code===code&&f.details.http===http);
      check(Boolean(failure)&&await page.locator('[data-minimal-warning]').isHidden(),'El fallo queda en Diagnóstico sin alerta global '+code);
      const opens=[0,1,3,7].includes(days);
      check(run.refreshChecked===Number(opens)&&planGroups.retired===Number(opens)&&planGroups.pending===0,
        'Cadencia y perfil explícito de retirada '+code+' día '+days);
      check(totalKnown===1&&Object.values(coverage).length===7&&Object.values(coverage).reduce((a,b)=>a+b)===1&&
        (opens?coverage.attemptedFailed:coverage.waitingBackoff)===1,'Partición exclusiva en reapertura o backoff '+code);
      if(opens)check(failure.retryInMinutes===[1440,2880,5760,10080][[0,1,3,7].indexOf(days)],'Diagnóstico expone el plazo efectivo '+code);
    }
    check(reads.length-from===4,'Cuatro GET excepcionales en ocho días '+code);
    accessCase.response=200;
    await page.getByRole('tab',{name:/^Sin verificar/}).click();
    const row=page.locator('.ugr-item').filter({hasText:'Retirada sintética'});
    await row.getByRole('button',{name:'Comprobar esta actividad'}).click();
    await idle();
    const live=await row.innerText();
    check(live.includes('No entregada según Moodle')&&live.includes('Ya no aparece en el calendario conocido')&&
      live.includes('Vista comprobada ahora')&&!live.includes('Sin verificar')&&(await report()).observation.coverage.verifiedLive===1&&
      reads.length-from===5,'La lectura directa recupera y distingue estado académico y calendario '+code);
    await page.getByRole('tab',{name:/^Pendientes/}).click();
    check(await row.count()===0,'La retirada sin entrega no vuelve a Pendientes '+code);
    traffic.push({code,http: http??null,currentBatchGETs:4,individualGETs:1});
  }
  return {passed,first:first.observation.coverage,second:second.observation.coverage,reads:lifecycleReads,traffic};
}
