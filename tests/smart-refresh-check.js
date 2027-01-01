async (page,baseline=false,alternative,reference,p0=false)=>{
  const ctx=page.context(), origin='http://127.0.0.1:8765', start=Date.UTC(2026,10,11,15);
  const minute=60000, wire=[], samples={};
  const physical=[], traffic={}, requestedMonths=[], renewals={};
  let writeCount=0,example;
  const record=route=>{const req=route.request();physical.push([req.method(),req.url(),req.postData()||''].join(' '));};
  let passed=0, size=3, missing=0, submitted=false, published=false, offline=0, expired=false;
  const check=(ok,label)=>{if(!ok)throw Error(label);passed++;};
  const checkTime=(minutes,...tabs)=>Promise.all([page,...tabs].map(p=>p.evaluate(t=>{
    window.fixtureClock=t;localStorage.setItem('fixtureNow',String(t));
  },start+minutes*minute)));
  const identity='<script>M.cfg={"userid":42};</script>';
  await ctx.addInitScript(initialTime=>{
    if(location.origin!=='http://127.0.0.1:8765')return;
    // Change only the academic clock. Chrome's performance clock stays native across navigations.
    window.fixtureAuditWrites=(method,keys)=>{
      const prefix='ugr2:'+location.origin+':42:';
      const names=keys.map(k=>k.startsWith(prefix)?k.slice(prefix.length):'<fuera de cuenta>').sort();
      const entry=(method==='set'?'':'remove:')+names.join(',');
      localStorage.fixtureWrites=JSON.stringify([...JSON.parse(localStorage.fixtureWrites||'[]'),entry]);
    };
    const NativeDate=Date;
    window.fixtureClock=Number(localStorage.getItem('fixtureNow'))||initialTime;
    window.Date=class extends NativeDate{
      constructor(...values){super(...(values.length?values:[Date.now()]));}
      static now(){return window.fixtureClock;}
    };
    if(!localStorage.fixture)localStorage.fixture=JSON.stringify({
      ['ugr2:'+location.origin+':42:presentation']:{schema:1,autoRefreshMinutes:0,position:'below'}
    });
    const navigationStart=performance.now();
    const observer=new MutationObserver(()=>{
      const row=document.querySelector('.ugr-item');
      if(row?.getClientRects().length){window.fixtureFirstRow=Math.round(performance.now()-navigationStart);observer.disconnect();}
    });
    observer.observe(document,{subtree:true,childList:true});
  },start);
  let release, entered, newActivityGate;
  await ctx.route(origin+'/my/',async route=>{
    record(route);wire.push('session');
    if(entered){
      const signal=entered;entered=null;
      await new Promise(resolve=>{release=resolve;signal();});
    }
    await route.fulfill({body:expired?'<body id="page-login-index"><form id="login"><input type="password"></form></body>':identity});
  });
  await ctx.route(origin+'/lib/ajax/service.php?*',route=>{
    record(route);const {args,methodname}=route.request().postDataJSON()[0];
    if(methodname!=='core_calendar_get_calendar_monthly_view')throw Error('Consulta inesperada');
    wire.push('calendar');requestedMonths.push(args.year+'-'+args.month);
    const events=[];
    if(args.month===11)for(let id=1;id<=size;id++){
      if(id===missing)continue;
      events.push({id,name:'Actividad ficticia '+id,modulename:'assign',eventtype:'due',
        timesort:start/1000+86400+(id>240?1000+id:id),url:origin+'/mod/assign/view.php?id='+id,course:{id:1,fullname:'Curso ficticio'}});
    }
    return route.fulfill({json:[{data:buildMoodleMonth(args.year,args.month,events)}]});
  });
  await ctx.route(origin+'/mod/assign/view.php?*',async route=>{
    record(route);const id=Number(route.request().url().split('id=')[1]);
    wire.push(id);
    if(newActivityGate&&id>240){
      if(++newActivityGate.count===3)newActivityGate.ready();
      await newActivityGate.wait;
    }
    if(id===offline)return route.abort('failed');
    const done=id===1?submitted:id%3!==1;
    const grade=id===3?(published?'9':'7'):id===2&&published?'8':id>3&&id%3===0?'6':null;
    const status='<div class="submissionstatus'+(done?'submitted':'new')+'"></div>';
    const points=grade?'<div class="feedbacktable"><table><tr><th>Calificación</th><td>'+grade+' / 10</td></tr></table></div>':'';
    return route.fulfill({body:'<body id="page-mod-assign-view" class="cmid-'+id+'">'+identity+'<main>'+status+points+'</main></body>'});
  });
  const idle=(p=page)=>p.waitForFunction(()=>{
    const note=document.querySelector('.ugr-note')?.textContent??'';
    return note.includes('detenida')||(!document.querySelector('[data-refresh]')?.disabled&&note.includes('finalizada'));
  });
  const click=p=>p.evaluate(()=>document.querySelector('[data-refresh]').click());
  const reading=(p=page)=>p.evaluate(()=>{
    const prefix='ugr2:'+location.origin+':42:', data=JSON.parse(localStorage.fixture);
    const {cache}=UGCore.readState(data,prefix,location.origin);
    const records=data[prefix+'verification'].records;
    return {done:cache.auto['assign:1']?.done,grade2:records['assign:2']?.grade,grade3:records['assign:3']?.grade,
      known:new Set(Object.values(cache.months).flatMap(m=>m.items.map(it=>it.cmid))).size,
      metrics:JSON.parse(document.querySelector('#ugr-panel').dataset.metrics),
      run:JSON.parse(window.fixtureDiagnostic()).lastRun,firstRowMs:window.fixtureFirstRow};
  });
  const cdp=await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  const scriptTime=async()=>(await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='ScriptDuration').value;
  async function measure(label,action,navigation=false){
    const verifyRenewal=p0&&Object.hasOwn(renewalCounts,label);
    const prior=verifyRenewal?await page.evaluate(()=>localStorage.fixture):null;
    const offset=requestedMonths.length;
    const beforeHttp=physical.length;
    const before=wire.length, renders=navigation?0:(await reading()).metrics.renders;
    const scriptStart=navigation?null:await scriptTime();
    await action();await idle();
    const scriptMs=navigation?null:Math.round((await scriptTime()-scriptStart)*1000);
    const state=await reading(), log=wire.slice(before);
    const fingerprint=await page.evaluate(async rows=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(rows))))).map(v=>v.toString(16).padStart(2,'0')).join(''),physical.slice(beforeHttp).sort());
    const writes=await page.evaluate(()=>JSON.parse(localStorage.fixtureWrites||'[]'));
    traffic[label]={fingerprint,physical:physical.length-beforeHttp,writes:writes.slice(writeCount).sort(),retries:state.run.retriesAttempted};
    writeCount=writes.length;
    if(verifyRenewal){
      const months=requestedMonths.slice(offset);
      check(months.length===renewalCounts[label]&&traffic[label].writes.length===1&&
        traffic[label].writes[0]==='history,verification',label+' · una escritura de renovación en la cuenta activa');
      const after=await page.evaluate(()=>localStorage.fixture);
      renewals[label]=await page.evaluate(verifyJournal,{
        before:JSON.parse(prior),after:JSON.parse(after),prefix:'ugr2:'+origin+':42:',origin,months
      });
    }
    if(p0){
      const o=state.run.observation;
      check(Object.values(o.coverage).reduce((a,b)=>a+b,0)===o.totalKnown,label+' cobertura excluyente');
      check(!JSON.stringify(o).match(/https?:|sesskey|fixture123|assign:|Actividad ficticia|userid/i),label+' diagnóstico agregado');
      if(label!=='twoTabs')check(Object.values(o.transport).reduce((n,g)=>n+g.sent,0)===log.length,label+' HTTP físico');
    }
    samples[label]={http:log.length,session:log.filter(x=>x==='session').length,calendar:log.filter(x=>x==='calendar').length,
      get:log.filter(Number.isInteger).length,syncMs:state.run.durationMs,renders:state.metrics.renders-renders,
      ...(state.run.observation?{calendarMs:Math.round(state.run.observation.stageMs.calendarWall),
        activityMs:Math.round(state.run.observation.stageMs.activityWall)}:{}),
      ...(navigation?{}:{scriptMs}),
      ...(navigation?{firstRowMs:state.firstRowMs}:{})};
    return state;
  }
  await measure('cold',()=>page.goto(origin),true);
  check(samples.cold.http===10,'Arranque frío');
  await checkTime(6);
  await measure('warm',()=>page.reload(),true);
  check(samples.warm.http===1&&samples.warm.get===0,'F5 vigente');
  for(const label of ['warm2','warm3']){
    await measure(label,()=>page.reload(),true);
    check(samples[label].http===1&&samples[label].get===0,'Repetición de F5 vigente');
  }
  await page.getByRole('tab',{name:/^Entregadas/}).click();
  await page.evaluate(()=>{
    let start;
    document.querySelector('[data-refresh]').addEventListener('click',()=>{start=performance.now();},{once:true});
    const observer=new MutationObserver(()=>{
      const row=id=>document.querySelector('.ugr-item[data-id="assign:'+id+'"]');
      if(start!==undefined&&row(1)&&row(2)?.querySelector('.ugr-grade')?.textContent.includes('8 / 10')&&
        row(3)?.querySelector('.ugr-grade')?.textContent.includes('9 / 10')){
        window.fixtureChangeMs=Math.round(performance.now()-start);observer.disconnect();
      }
    });
    observer.observe(document.querySelector('.ugr-list'),{childList:true,subtree:true});
  });
  submitted=published=true;
  const updated=await measure('changed',()=>click(page));
  samples.changed.visibleMs=await page.evaluate(()=>window.fixtureChangeMs??null);
  check(samples.changed.get===(baseline?0:3),'Actualizar · lecturas de actividades');
  check(updated.done===!baseline,'Entrega recién realizada');
  check(updated.grade2===(baseline?undefined:'8 / 10'),'Nota nueva');
  check(updated.grade3===(baseline?'7 / 10':'9 / 10'),'Cambio de nota');
  if(!baseline)check(updated.run.gradesUpdated===2,'El diagnóstico cuenta las dos calificaciones recibidas');
  check(baseline?samples.changed.visibleMs===null:samples.changed.visibleMs!==null,'Cambios visibles en las filas entregadas');
  await measure('repeat',()=>click(page));
  check(samples.repeat.http===4,'Segundo clic conserva resultados');
  size=4;missing=2;
  const discovered=await measure('calendarChange',()=>click(page));
  check(discovered.known===4&&discovered.run.newActivities===1&&samples.calendarChange.get===1,'Alta y conservación de actividad ausente');
  await checkTime(22);
  const expiredCache=await measure('expired',()=>page.reload(),true);
  check(samples.expired.calendar===3&&samples.expired.get===(baseline?2:1),'F5 con caché vencida');
  check(expiredCache.done===true,'La entrega se refleja también al vencer el TTL ordinario');
  const other=await ctx.newPage();await other.goto(origin);await idle(other);
  await checkTime(29,other);
  const reached=new Promise(resolve=>{entered=resolve;});
  const pairStart=wire.length;
  await measure('twoTabs',async()=>{
    await click(page);await reached;
    try{
      await click(other);
      await other.waitForFunction(()=>document.querySelector('.ugr-note').textContent.includes('Esperando turno'));
      // El aviso se pinta antes de solicitar el bloqueo de la cuenta ficticia.
      // Retener la primera respuesta hasta comprobar la cola real de la segunda pestaña.
      await other.waitForFunction(async()=>{
        const {held,pending}=await navigator.locks.query();
        const account=lock=>lock.name==='campus-ug-revamp:42'&&lock.mode==='exclusive';
        const owner=held.filter(account), queue=pending.filter(account);
        return owner.length===1&&queue.length===1&&!!owner[0].clientId&&!!queue[0].clientId&&
          owner[0].clientId!==queue[0].clientId;
      },undefined,{timeout:1500});
    }
    finally{release();}
    await Promise.all([idle(page),idle(other)]);
  });
  const pairIds=wire.slice(pairStart).filter(Number.isInteger);
  check(new Set(pairIds).size===pairIds.length&&samples.twoTabs.calendar===3,
    'Dos pestañas comparten calendario y actividades · meses '+samples.twoTabs.calendar+
    ' · lecturas '+pairIds.length+' · distintas '+new Set(pairIds).size+' · sesiones '+samples.twoTabs.session);
  check(samples.twoTabs.session===(baseline?2:1),'El segundo clic solapado consume el resultado completo');
  await other.close();
  offline=3;await checkTime(36);
  const failed=await measure('network',()=>click(page));
  check(failed.grade3===(baseline?'7 / 10':'9 / 10')&&failed.run.activityErrors===(baseline?0:1),'Fallo conserva la calificación');
  offline=0;expired=true;
  const denied=await measure('sessionExpired',()=>click(page));
  check(samples.sessionExpired.get===0&&samples.sessionExpired.calendar===0&&denied.run.checked===0,'Sesión caducada detiene el calendario');
  expired=false;await checkTime(75);
  await measure('sessionRecovered',()=>page.reload(),true);
  check(samples.sessionRecovered.session===1&&samples.sessionRecovered.calendar===3,'Sesión válida recuperada');
  size=240;missing=0;
  await measure('largeDiscovery',()=>click(page));
  await checkTime(81);
  const large=await measure('largeRefresh',()=>click(page));
  check(large.known===240&&samples.largeRefresh.get===(baseline?0:3),'240 actividades mixtas · coste acotado');
  if(!baseline)check(large.run.refreshDeferred>0&&large.run.refreshChecked===3,'Diagnóstico del presupuesto');
  await measure('largeRepeat',()=>click(page));
  check(samples.largeRepeat.get===0,'El segundo clic tampoco vacía la cola grande');
  await checkTime(24*60+82);
  const later=await measure('nextDay',()=>page.reload(),true);
  check(later.grade2==='8 / 10'&&later.grade3==='9 / 10','También se observan ambas notas al vencer la caché normal');
  // Next day, the three new deadlines are closer than the 240 old deadlines.
  // All old results are eligible at planning time. Pending TTLs expire while the first three GETs wait.
  const nextDay=24*60+82, beforeEdge=wire.length;
  size=243;await checkTime(nextDay+9+59/60);
  let notify,unblock;
  const ready=new Promise(resolve=>{notify=resolve;});
  newActivityGate={count:0,ready:notify,wait:new Promise(resolve=>{unblock=resolve;})};
  const edge=await measure('ttlDuringRefresh',async()=>{
    await click(page);await ready;
    try{await checkTime(nextDay+10+1/60);}finally{unblock();}
  });
  const oldGets=wire.slice(beforeEdge).filter(id=>Number.isInteger(id)&&id<=240);
  check(oldGets.length>70&&oldGets.length===new Set(oldGets).size,'El TTL puede vencer durante una lectura de calendario y actividades');
  if(!baseline)check(edge.run.refreshDeferred===240-oldGets.length,'Las comprobaciones ordinarias realizadas quedan fuera del contador pendiente');
  if(p0){
    check(updated.run.observation.coverage.verifiedLive===3&&samples.warm.http===1,'Cambios y F5');
    check(discovered.run.observation.retired===1,'Evento retirado');
    check(failed.run.observation.coverage.attemptedFailed===1&&failed.run.observation.failedAttempts===2,'Fallo persistente con evidencia anterior');
    check(large.run.observation.coverage.cachedDeferred>0,'Cupo aplazado');
    // Seven outcomes in one run. Seed only the loopback fixture, then use the normal refresh button.
    await checkTime(nextDay+16);
    missing=4;offline=3;newActivityGate=null;
    await page.evaluate(()=>{
      const p='ugr2:'+location.origin+':42:', db=JSON.parse(localStorage.fixture);
      const h=db[p+'history'].changes, v=db[p+'verification'].records, now=Date.now();
      const close=now-30*86400e3;
      const items=['quiz','feedback','forum'].map((mod,i)=>({id:String(701+i),cmid:String(701+i),
        mod,url:location.origin+'/mod/'+mod+'/view.php?id='+(701+i),due:close/1000,closeAt:close,
        name:'Ejemplo',course:'Curso',courseId:1,synced:close}));
      h.push({type:'month',key:'2026-10',value:{t:now,items,activeIds:items.map(it=>it.id)}},
        {type:'manual',key:'feedback:702',value:{participation:'yes'}},
        {type:'manual',key:'forum:703',value:{participation:'no'}},
        {type:'auto',key:'quiz:701',value:{done:true,source:'moodle',t:now-60000}});
      v['quiz:701']={t:now-60000,stateAt:now-60000,closedAt:close};
      for(const [id,delay] of [[3,-1],[7,60000]]){
        h.push({type:'failure',key:'assign:'+id,value:{code:'NETWORK',attempts:1,t:now-120000,retryAt:now+delay,details:{}}});
      }
      localStorage.fixture=JSON.stringify(db);
    });
    await click(page);await idle();
    const mixedRun=(await reading()).run;
    const mixed=mixedRun.observation;
    example={checked:mixedRun.checked,coverage:mixed.coverage,totalKnown:mixed.totalKnown,activityAttempts:mixed.activityAttempts,failedAttempts:mixed.failedAttempts,validViews:mixed.validViews};
    check(Object.values(mixed.coverage).every(n=>n>0)&&Object.values(mixed.coverage).reduce((a,b)=>a+b,0)===mixed.totalKnown,'Las siete disposiciones en un mismo lote');
    check(mixed.archived>0&&mixed.oldUngraded>0&&mixed.coverage.manualOnly===2,'Archivo y declaraciones de encuesta y foro');
    check((await page.locator('#ugr-status').textContent()).includes(mixedRun.checked+' comprobaciones iniciales')&&
      (await page.locator('[data-coverage-summary]').textContent()).includes(mixed.coverage.verifiedLive+' comprobadas ahora'),
      'Una lectura fallida cuenta como intento inicial sin presentarse como vista comprobada');
    const viewChecks=physical.length;
    await page.getByRole('tab',{name:/^Entregadas/}).click();
    for(const position of ['top','bottom','hidden']){
      for(const fontSize of ['small','normal','large']){
        await page.evaluate(({position,fontSize})=>chrome.storage.local.set({
          ['ugr2:'+location.origin+':42:presentation']:{schema:1,position,fontSize,autoRefreshMinutes:0}
        }),{position,fontSize});
        check(await page.locator('[data-coverage-summary]').isVisible()&&
          await page.locator('#ugr-status').isHidden()===(position==='hidden'),position+' / '+fontSize);
      }
      if(position==='top')await page.screenshot({path:'output/p0-siete-estados.png'});
    }
    check(physical.length===viewChecks,'Filtros, tamaños y posición sin tráfico');
    await page.getByRole('tab',{name:/^Sin verificar/}).click();
    const details=page.locator('#ugr-diagnostic');
    await details.evaluate(el=>{el.open=false;el.dispatchEvent(new Event('toggle'));});
    check(await page.locator('#ugr-diagnostics').textContent()==='','Diagnóstico cerrado vacío');
    await page.evaluate(()=>{const k='ugr2:'+location.origin+':42:presentation';return chrome.storage.local.set({[k]:{schema:1,position:'hidden',autoRefreshMinutes:0}});});
    check(await page.locator('[data-coverage-summary]').isVisible(),'Resumen visible en Oculto');
    await page.screenshot({path:'output/p0-cobertura.png'});
    await page.evaluate(()=>document.querySelector('[data-open-diagnostic]').click());
    check(await details.evaluate(el=>el.open),'Apertura explícita');
    await page.evaluate(()=>{document.querySelector('#ugr-diagnostics').textContent='obsoleto';document.querySelector('[data-copy-diagnostic]').click();});
    check(JSON.parse(await page.locator('#ugr-diagnostics').textContent()).lastRun.observation.totalKnown===mixed.totalKnown,'Copiar genera el informe actual');
  }
  return {passed,samples,traffic,...(p0?{renewals}:{}),...(example?{example}:{})};
}
