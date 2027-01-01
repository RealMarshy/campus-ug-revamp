async (page, baseline=false)=>{
  const origin='http://127.0.0.1:8765', context=page.context();
  const valid='<script>M={cfg:{"userId":42}}</script>';
  const responses={
    ok:{body:valid}, redirect:{status:302,headers:{location:'/login/index.php'},body:''},
    expired:{body:'<body id="page-login-index"><form id="login"><input type="password"></form></body>'},
    other:{body:valid.replace('42','99')}, conflict:{body:valid+'<script>const data={"userid":99};</script>'},
    missing:{body:'<body id="page-my-index"><main>Sin identidad</main></body>'},
    http:{status:503,body:'Fixture 503'},
    http502:{status:502,body:'Fixture 502'},
    http504:{status:504,body:'Fixture 504'},
    http503ra:{status:503,headers:{'Retry-After':'90'},body:'Fixture 503 RA 90'},
    http503raLong:{status:503,headers:{'Retry-After':'300'},body:'Fixture 503 RA 300'},
    http503raBad:{status:503,headers:{'Retry-After':'invalid'},body:'Fixture 503 RA bad'},
    http429:{status:429,headers:{'Retry-After':'10'},body:'Fixture 429'}
  };
  let mode='ok', probes=0, gate, entered, hangGate, passed=0;
  const check=(ok,label)=>{if(!ok)throw Error(label);passed++;};
  await context.route(origin+'/my/',async route=>{
    probes++;
    if(gate){entered?.();await gate;}
    if(mode==='hang'){await hangGate;return route.abort('timedout').catch(()=>{});}
    if(mode==='network')return route.abort('failed').catch(()=>{});
    return route.fulfill(responses[mode]).catch(()=>{});
  });
  await page.addInitScript(()=>{
    window.fixturePaint={};
    const observer=new MutationObserver(()=>{
      const panel=document.querySelector('#ugr-panel');
      if(panel&&!fixturePaint.panelMs)fixturePaint.panelMs=performance.now();
      const row=panel?.querySelector('.ugr-list .ugr-item');
      if(row&&row.getClientRects().length&&!fixturePaint.firstRowMs){
        fixturePaint.firstRowMs=performance.now();
        observer.disconnect();
      }
    });
    observer.observe(document,{childList:true,subtree:true});
  });
  const cdp=await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  const diag=(p=page)=>p.evaluate(()=>window.fixtureDiagnostic()).then(JSON.parse);
  const idle=(p=page)=>p.waitForFunction(()=>{
    const text=document.querySelector('.ugr-note').textContent;
    return /finalizada|en espera|detenida|redirección sigue bloqueada/i.test(text)&&!document.querySelector('#ugr-panel[hidden]');
  });
  const button=(p=page)=>p.locator('[data-refresh]');
  const clickAll=async()=>{
    await page.evaluate(()=>{window.confirm=()=>true;});
    await page.getByRole('button',{name:baseline?'Reverificar todo':'Comprobar todo',exact:true}).click();await idle();
  };
  const sessionCode=async(p=page)=>(await diag(p)).activeFailures.find(f=>f.stage==='session')?.code;
  const stats=()=>page.request.get(origin+'/stats').then(r=>r.json());
  const visible=()=>page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await page.goto(origin);await idle();
  await page.evaluate(()=>{
    const items=JSON.parse(localStorage.fixture);
    const prefix='ugr2:'+location.origin+':42:';
    items[prefix+'presentation']={schema:1,autoRefreshMinutes:0,position:'below'};
    items[prefix+'manual:assign:4']={done:true,t:Date.now()-100};
    localStorage.fixture=JSON.stringify(items);
  });
  const original=await page.evaluate(()=>JSON.parse(localStorage.fixture));
  const benchmark={};
  async function sample(label){
    const before=(await cdp.send('Performance.getMetrics')).metrics.find(x=>x.name==='ScriptDuration').value;
    await page.reload();await idle();
    const after=(await cdp.send('Performance.getMetrics')).metrics.find(x=>x.name==='ScriptDuration').value;
    const values=await page.evaluate(()=>{
      const {panelMs,firstRowMs}=fixturePaint;
      return {panelMs,firstRowMs,
        ...JSON.parse(document.querySelector('#ugr-panel').dataset.metrics)};
    });
    (benchmark[label]??=[]).push({...values,scriptMs:(after>=before?after-before:after)*1000});
  }
  for(let i=0;i<3;i++)await sample('warm');
  mode='redirect';
  await button().click();await idle();
  check(await sessionCode()==='REDIRECT','La redirección de sesión no se sigue');
  for(let i=0;i<3;i++)await sample('blocked');
  const beforeAuto=probes;
  await visible();await idle();
  check(probes===beforeAuto,'La sincronización automática respeta el backoff');
  mode='ok';
  // The next calendar read includes a newly published synthetic assignment.
  await page.request.get(origin+'/mode?value=new');
  const beforeRecover=probes, beforeRecoveryStats=await stats();
  await button().click();await idle();
  const afterRecoveryStats=await stats();
  benchmark.manualRecovery={session:probes-beforeRecover,calendar:afterRecoveryStats.months-beforeRecoveryStats.months,
    activities:afterRecoveryStats.checks-beforeRecoveryStats.checks};
  if(baseline){
    check(probes===beforeRecover&&await sessionCode()==='REDIRECT'&&(await diag()).lastRun.calendarRequested===0,'2.5.0 reproduce el bloqueo manual');
    await clickAll();
    check(await sessionCode()===undefined,'2.5.0 se recupera con Reverificar todo');
  }else{
    check(probes===beforeRecover+1&&await sessionCode()===undefined,'Actualizar vuelve a confirmar la sesión y limpia REDIRECT');
    check(await page.locator('[data-show-diagnostic]').isHidden(),'La recuperación de sesión retira el aviso');
    check(benchmark.manualRecovery.calendar===3&&(await diag()).lastRun.mode==='refresh','La recuperación actualiza los tres meses recientes');
    check(benchmark.manualRecovery.activities===1&&(await diag()).lastRun.newActivities===1,'Se verifica la actividad nueva sin revisar las demás');
  }
  for(let i=0;i<3;i++)await sample('recovered');
  if(baseline)return {passed,benchmark};

  mode='redirect';
  await button().click();await idle();
  const first=probes;
  await button().click();await idle();
  check(probes===first+1&&await sessionCode()==='REDIRECT','Una recuperación rápida puede fallar otra vez');
  const blockedCalendar=(await stats()).months;
  await button().click();await idle();await button().click();await idle();
  check(probes===first+1&&(await stats()).months===blockedCalendar,'Las pulsaciones rápidas durante el bloqueo no duplican consultas');
  await page.evaluate(()=>{const now=Date.now;Date.now=()=>now()+31000;});
  await button().click();await idle();
  check(probes===first+2,'Una nueva comprobación manual se permite tras 30 segundos');
  mode='ok';
  await clickAll();
  check(await sessionCode()===undefined&&(await diag()).lastRun.mode==='all'&&(await diag()).lastRun.calendarRequested===6,'Comprobar todo conserva su alcance y recuperación');
  const beforeVisible=probes;
  await visible();await idle();
  check(probes===beforeVisible+1&&(await diag()).lastRun.mode==='normal','La sincronización automática vuelve a funcionar');

  mode='redirect';await button().click();await idle();
  const second=await context.newPage();
  // Both tabs share the simulated wall clock advanced above for the REDIRECT cooldown.
  await second.addInitScript(()=>{const now=Date.now;Date.now=()=>now()+31000;});
  await second.goto(origin);await idle(second);
  mode='ok';
  let release;
  gate=new Promise(resolve=>{release=resolve;});
  const pending=new Promise(resolve=>{entered=resolve;});
  const beforePair=probes, pairMonths=(await stats()).months;
  await button().click();
  try{
    await pending;
    await button(second).click();
    await second.waitForFunction(()=>document.querySelector('.ugr-note').textContent.includes('Esperando turno'));
  }finally{gate=undefined;release();}
  await Promise.all([idle(page),idle(second)]);
  check(probes===beforePair+1&&(await stats()).months===pairMonths+3,'Las dos pestañas comparten la comprobación y los meses');
  check((await diag(second)).lastRun.sessionProbe==='shared'&&await sessionCode(second)===undefined,'La segunda pestaña reutiliza una identidad validada');
  check((await diag(second)).lastRun.observation.session==='shared_valid','Identidad compartida válida');
  mode='redirect';
  gate=new Promise(resolve=>{release=resolve;});
  const redirectStarted=new Promise(resolve=>{entered=resolve;});
  await button().click();
  try{
    await redirectStarted;await button(second).click();
    await second.waitForFunction(()=>document.querySelector('.ugr-note').textContent.includes('Esperando turno'));
  }finally{gate=undefined;release();}
  await Promise.all([idle(page),idle(second)]);
  const waitRun=(await diag(second)).lastRun.observation;
  check(waitRun.session==='shared_wait'&&waitRun.transport.session.sent===0,'Espera compartida tras REDIRECT: '+JSON.stringify([waitRun.session,waitRun.transport.session,await sessionCode(second)]));
  mode='ok';await clickAll();
  await second.close();

  const saved=await page.evaluate(()=>JSON.parse(localStorage.fixture));
  const prefix='ugr2:'+origin+':42:';
  const preservation=await page.evaluate(verifyJournal,{before:original,after:saved,prefix,origin});
  check(Object.hasOwn(original,prefix+'presentation')&&Object.hasOwn(original,prefix+'manual:assign:4')&&
    JSON.stringify(saved[prefix+'presentation'])===JSON.stringify(original[prefix+'presentation'])&&
    JSON.stringify(saved[prefix+'manual:assign:4'])===JSON.stringify(original[prefix+'manual:assign:4'])&&
    preservation.conservadas>0&&preservation.retiradas>0,
  'La recuperación conserva preferencias, marca anterior e historial al compactar');
  benchmark.preservation=preservation;

  await page.evaluate(key=>{
    const data=JSON.parse(localStorage.fixture);
    data[key].autoRefreshMinutes=10;
    localStorage.fixture=JSON.stringify(data);
  },prefix+'presentation');
  await page.reload();await idle();
  mode='redirect';await button().click();await idle();
  const beforePeriodic=probes;
  check(await page.locator('[data-show-diagnostic]').isHidden()&&
    (await diag()).activeFailures.some(f=>f.code==='REDIRECT'&&f.recovery==='deferred'),
    'Redirección con una comprobación periódica prevista queda solo en Diagnóstico');
  await page.evaluate(()=>{
    const now=Date.now;
    window.fixtureRealNow=now;
    Date.now=()=>now()+11*60_000;
  });
  await visible();
  await page.waitForFunction(()=>JSON.parse(window.fixtureDiagnostic()).lastPeriodicResult?.mode==='periodic');
  check(probes===beforePeriodic&&(await diag()).lastPeriodicResult.sessionProbe==='waiting','El temporizador conserva el backoff de sesión');
  check(await page.locator('[data-show-diagnostic]').isHidden(),'La espera sin un GET de sesión conserva el aviso oculto');
  await page.evaluate(()=>{Date.now=window.fixtureRealNow;});
  const beforeRetry=await stats(), beforeRetryProbes=probes;
  await button().click();await idle();
  check(probes===beforeRetryProbes+1&&(await stats()).months===beforeRetry.months,
    'La recuperación fallida usa un GET y no consulta el calendario');
  check(await page.locator('[data-show-diagnostic]').isVisible()&&
    (await diag()).activeFailures.some(f=>f.code==='REDIRECT'&&f.recovery==='exhausted'),
    'Una nueva redirección tras una recuperación ejecutada permite consultar el error');
  await page.reload();await idle();
  check(await page.locator('[data-show-diagnostic]').isVisible()&&probes===beforeRetryProbes+1,
    'La recarga conserva el aviso definitivo y respeta el backoff');
  mode='ok';await clickAll();
  check(await page.locator('[data-show-diagnostic]').isHidden()&&await sessionCode()===undefined,
    'Una lectura válida posterior retira el aviso definitivo de sesión');

  // P1e-01: partial recovery, non-REDIRECT failure, cancellation and account isolation.
  let failActivityId=null, activityGets=0, extraActivity=false;
  const otherTabs=new Set();
  const waitEntered=(promise,label)=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Timeout esperando /my/: '+label)),10000);
    promise.then(()=>{clearTimeout(timer);resolve();},err=>{clearTimeout(timer);reject(err);});
  });
  await context.route(origin+'/',async route=>{
    const p=route.request().frame().page();
    if(!otherTabs.has(p))return route.fallback();
    const res=await route.fetch();
    return route.fulfill({response:res,body:(await res.text()).replace('"userId":42','"userId":99')});
  });
  await context.route(origin+'/lib/ajax/service.php?*',async route=>{
    if(!extraActivity)return route.fallback();
    const res=await route.fetch(), json=await res.json();
    const [call]=route.request().postDataJSON();
    const now=new Date();
    if(call?.args?.year===now.getFullYear()&&call?.args?.month===now.getMonth()+1){
      json[0].data.weeks[0].days[0].events.push({id:8,name:'Actividad P1e',modulename:'assign',eventtype:'due',
        url:origin+'/mod/assign/view.php?id=8',timesort:Math.floor(Date.now()/1000)+86400,course:{id:1,fullname:'Redes'}});
    }
    return route.fulfill({response:res,json});
  });
  await context.route(origin+'/mod/*/view.php?*',async route=>{
    const req=route.request(), p=req.frame().page(), id=new URL(req.url()).searchParams.get('id');
    activityGets++;
    if(failActivityId&&id===failActivityId)return route.fulfill({status:403,body:'Forbidden'});
    if(!otherTabs.has(p))return route.fallback();
    const res=await route.fetch();
    return route.fulfill({response:res,body:(await res.text()).replace('"userId":42','"userId":99')});
  });
  const peer=await context.newPage();
  await peer.goto(origin);await idle(peer);
  const runConcurrent=async label=>{
    let release;
    gate=new Promise(resolve=>{release=resolve;});
    const enteredPromise=new Promise(resolve=>{entered=resolve;});
    try{
      await button().click();
      await waitEntered(enteredPromise,label);
      await button(peer).click();
      await peer.waitForFunction(()=>document.querySelector('.ugr-note').textContent.includes('Esperando turno'));
    }finally{gate=undefined;entered=undefined;release();}
    await Promise.all([idle(page),idle(peer)]);
    return [await diag(page),await diag(peer)];
  };

  mode='redirect';await button().click();await idle();
  mode='ok';await page.request.get(origin+'/mode?value=partial');
  let [d1,d2]=await runConcurrent('calendar-partial');
  check(d1.lastRun.calendarErrors===1&&d2.lastRun.observation.session!=='shared_valid'&&!d2.lastRun.shared&&
    d2.lastRun.calendarWaiting===1&&d2.lastRun.calendarShared===2,
    'Recuperación tras REDIRECT con fallo de calendario no comparte shared_valid');
  await page.request.get(origin+'/mode?value=normal');await clickAll();

  mode='redirect';await button().click();await idle();
  mode='ok';extraActivity=true;failActivityId='8';
  const beforePartialAct=activityGets;
  [d1,d2]=await runConcurrent('activity-partial');
  failActivityId=null;extraActivity=false;
  check(d1.lastRun.activityErrors===1&&d2.lastRun.observation.session!=='shared_valid'&&!d2.lastRun.shared&&
    d2.lastRun.calendarShared===3&&d2.lastRun.calendarRequested===0&&d2.lastRun.skipped>=1&&
    activityGets-beforePartialAct===1&&d1.lastRun.observation.transport.activity.sent===1&&
    d2.lastRun.observation.transport.activity.sent===0,
    'Recuperación tras REDIRECT con fallo parcial de actividad no comparte shared_valid');
  await clickAll();

  const beforeCleanProbes=probes, beforeCleanMonths=(await stats()).months;
  [d1,d2]=await runConcurrent('clean-refresh');
  check(d1.lastRun.observation.session==='validated'&&d2.lastRun.observation.session==='shared_valid'&&d2.lastRun.shared&&
    probes===beforeCleanProbes+1&&(await stats()).months===beforeCleanMonths+3,
    'Sincronización exitosa normal conserva shared_valid sin solicitudes redundantes');

  mode='redirect';await button().click();await idle();
  mode='network';
  const beforeNetProbes=probes;
  [d1,d2]=await runConcurrent('network-after-redirect');
  check(d1.lastRun.observation.session==='failed'&&d2.lastRun.observation.session==='deferred'&&!d2.lastRun.shared&&
    probes===beforeNetProbes+1,
    'Recuperación tras REDIRECT fallida por NETWORK no escribe refreshSessionAt');
  mode='ok';await clickAll();

  mode='redirect';await button().click();await idle();
  mode='ok';
  const cancelTab=await context.newPage();
  await cancelTab.goto(origin);await idle(cancelTab);
  let releaseCancel;
  gate=new Promise(resolve=>{releaseCancel=resolve;});
  const enteredCancel=new Promise(resolve=>{entered=resolve;});
  try{
    await button(cancelTab).click();
    await waitEntered(enteredCancel,'cancel-recovery');
    await button(peer).click();
    await peer.waitForFunction(()=>document.querySelector('.ugr-note').textContent.includes('Esperando turno'));
    await cancelTab.close();
  }finally{gate=undefined;entered=undefined;releaseCancel();}
  await idle(peer);
  const dCancel=await diag(peer);
  check(dCancel.lastRun.observation.session==='validated'&&!dCancel.lastRun.shared&&await sessionCode(peer)===undefined,
    'Interrupción durante recuperación no comparte shared_valid y permite completar en otra pestaña');

  let otherProbes=0;
  const otherTab=await context.newPage();
  otherTabs.add(otherTab);
  await otherTab.route(origin+'/my/',route=>{otherProbes++;return route.fulfill({body:valid.replace('42','99')});});
  await otherTab.goto(origin);await idle(otherTab);
  let releaseIso;
  gate=new Promise(resolve=>{releaseIso=resolve;});
  const enteredIso=new Promise(resolve=>{entered=resolve;});
  const beforeIsoProbes=probes, beforeOtherProbes=otherProbes;
  try{
    await button().click();
    await waitEntered(enteredIso,'account-isolation');
    await button(otherTab).click();
    await idle(otherTab);
  }finally{gate=undefined;entered=undefined;releaseIso();}
  await idle(page);
  const [d42,dOther]=await Promise.all([diag(page),diag(otherTab)]);
  const isoStore=await page.evaluate(()=>JSON.parse(localStorage.fixture));
  check(probes===beforeIsoProbes+1&&otherProbes===beforeOtherProbes+1&&
    d42.lastRun.observation.session==='validated'&&d42.lastRun.observation.transport.session.sent===1&&
    dOther.lastRun.observation.session==='validated'&&dOther.lastRun.observation.transport.session.sent===1&&
    !dOther.lastRun.shared&&
    isoStore['ugr2:'+origin+':42:verification']?.refreshSessionAt>0&&
    isoStore['ugr2:'+origin+':99:verification']?.refreshSessionAt>0,
    'refreshSessionAt y sondas de sesión quedan aislados entre cuentas 42 y 99');
  await otherTab.close();
  await peer.close();
  mode='ok';await clickAll();

  for(const [kind,code] of [['network','NETWORK'],['http','HTTP'],['conflict','IDENTITY_CONFLICT'],['other','ACCOUNT_CHANGED'],['expired','SESSION_EXPIRED']]){
    mode='ok';
    await page.reload();await idle();
    if(await sessionCode())await clickAll();
    mode=kind;
    const months=(await stats()).months;
    await button().click();await idle();
    check(await sessionCode()===code&&(await stats()).months===months,code+' no permite continuar al calendario');
    check((await diag()).lastRun.observation.session==='failed',code+' se distingue de validación de identidad');
    if(kind==='network'){
      const previous=probes;await button().click();await idle();
      check(probes===previous+1,'NETWORK permite un primer reintento manual inmediato');
      await button().click();await idle();
      check(probes===previous+1,'NETWORK bloquea reintentos posteriores dentro de los 30 s');
    }else if(kind==='http'){
      const previous=probes;await button().click();await idle();
      check(probes===previous,code+' mantiene su enfriamiento inicial');
    }
  }

  // P1e-02: controlled manual session recovery for transient errors, Retry-After, alternation, legacy storage and concurrency.
  mode='ok';
  await page.reload();await idle();
  if(await sessionCode())await clickAll();
  await context.addInitScript(()=>{
    const realNow=Date.now.bind(Date);
    Date.now=()=>realNow()+Number(localStorage.getItem('__ugrClockOffset')||0);
  });
  let clockOffset=0;
  const setClock=async ms=>{
    clockOffset=ms;
    await page.evaluate(v=>{localStorage.setItem('__ugrClockOffset',String(v));},ms);
  };
  const advanceClock=async ms=>setClock(clockOffset+ms);
  await page.evaluate(()=>{
    const data=JSON.parse(localStorage.fixture);
    const key='ugr2:'+location.origin+':42:presentation';
    data[key]={...(data[key]||{schema:1}),autoRefreshMinutes:10};
    localStorage.fixture=JSON.stringify(data);
  });
  await setClock(0);
  await page.reload();await idle();

  const noteText=(p=page)=>p.locator('.ugr-note[role="status"]').textContent();
  const sessionFailure=async(p=page)=>(await diag(p)).activeFailures.find(f=>f.stage==='session');

  // 1) NETWORK: immediate recovery success + failed recovery -> recoveryFailed ('exhausted') -> 30 s cooldown.
  mode='network';await button().click();await idle();
  check((await sessionFailure())?.code==='NETWORK'&&(await sessionFailure())?.recovery==='deferred'&&
    await page.locator('[data-show-diagnostic]').isHidden(),'NETWORK inicial queda diferido sin recoveryFailed');
  mode='ok';
  const netRecProbes=probes, netRecMonths=(await stats()).months;
  await button().click();await idle();
  check(probes===netRecProbes+1&&(await stats()).months===netRecMonths+3&&await sessionCode()===undefined,
    'NETWORK se recupera inmediatamente con Actualizar (1 GET sesión + 3 meses)');

  mode='network';await button().click();await idle();
  const netFailProbes=probes;
  await button().click();await idle();
  check(probes===netFailProbes+1&&(await sessionFailure())?.recovery==='exhausted'&&
    await page.locator('[data-show-diagnostic]').isVisible(),'Reintento manual fallido de NETWORK marca recoveryFailed');
  await advanceClock(29_000);
  await button().click();await idle();
  check(probes===netFailProbes+1&&(await noteText()).includes('30 segundos'),'NETWORK bloquea antes de los 30 s');
  await advanceClock(2_000);
  mode='ok';await button().click();await idle();
  check(probes===netFailProbes+2&&await sessionCode()===undefined&&await page.locator('[data-show-diagnostic]').isHidden(),
    'NETWORK se recupera tras 30 s y limpia aviso');

  // 2) TIMEOUT: 30 s cooldown from 1st failure; blocked clicks do not set recoveryFailed.
  await page.evaluate(()=>{
    const realST=window.setTimeout.bind(window);
    window.__realST=realST;
    window.setTimeout=(fn,ms,...args)=>realST(fn,ms===15000?40:ms,...args);
  });
  let releaseHang;
  hangGate=new Promise(resolve=>{releaseHang=resolve;});
  mode='hang';
  try{await button().click();await idle();}
  finally{
    releaseHang();hangGate=undefined;
    await page.evaluate(()=>{if(window.__realST){window.setTimeout=window.__realST;delete window.__realST;}});
  }
  const timeoutProbes=probes;
  check((await sessionFailure())?.code==='TIMEOUT'&&(await sessionFailure())?.recovery==='deferred',
    'TIMEOUT inicial queda diferido sin recoveryFailed');
  await button().click();await idle();
  await advanceClock(29_000);
  await button().click();await idle();
  check(probes===timeoutProbes&&(await sessionFailure())?.recovery==='deferred'&&(await noteText()).includes('30 segundos'),
    'TIMEOUT exige 30 s desde el primer fallo sin marcar recoveryFailed en clics bloqueados');
  await advanceClock(2_000);
  mode='ok';await button().click();await idle();
  check(probes===timeoutProbes+1&&await sessionCode()===undefined,'TIMEOUT se recupera tras 30 s');

  // 3) HTTP 502/503/504: 30 s on 1st failure, 60 s from 2nd consecutive failure.
  mode='http';await button().click();await idle();
  const httpProbes=probes;
  await advanceClock(29_000);
  await button().click();await idle();
  check(probes===httpProbes&&(await sessionFailure())?.recovery==='deferred'&&(await noteText()).includes('30 segundos'),
    'HTTP 503 exige 30 s en el primer fallo sin marcar recoveryFailed');
  await advanceClock(2_000);
  mode='http502';await button().click();await idle();
  check(probes===httpProbes+1&&(await sessionFailure())?.details?.http===502&&(await sessionFailure())?.recovery==='exhausted',
    'Segundo fallo HTTP transitorio (502) marca recoveryFailed');
  await advanceClock(59_000);
  await button().click();await idle();
  check(probes===httpProbes+1&&(await noteText()).includes('60 segundos'),'HTTP 502/503/504 exige 60 s desde el segundo fallo');
  await advanceClock(2_000);
  mode='http504';await button().click();await idle();
  check(probes===httpProbes+2&&(await sessionFailure())?.details?.http===504,'HTTP 504 permitido tras 60 s');
  await advanceClock(61_000);
  mode='ok';await button().click();await idle();
  check(probes===httpProbes+3&&await sessionCode()===undefined,'HTTP transitorio se recupera tras 60 s');

  // 4) Alternation across transient error codes cannot bypass cooldowns.
  mode='http';await button().click();await idle();
  await advanceClock(31_000);
  mode='network';await button().click();await idle();
  const altProbes=probes;
  await button().click();await idle();
  check(probes===altProbes&&(await noteText()).includes('30 segundos'),
    'Alternar HTTP 503 -> NETWORK no concede reintento inmediato');
  await advanceClock(31_000);
  mode='http';await button().click();await idle();
  const altHttpProbes=probes;
  await advanceClock(59_000);
  await button().click();await idle();
  check(probes===altHttpProbes&&(await noteText()).includes('60 segundos'),
    'Alternar HTTP 503 -> NETWORK -> HTTP 503 exige 60 s y no reinicia a 30 s');
  await advanceClock(61_000);
  mode='ok';await button().click();await idle();
  check(probes===altHttpProbes+1&&await sessionCode()===undefined,'Recuperación limpia reinicia la racha de alternancia');

  // 5) Retry-After > cooldown (90 s), Retry-After > retryAt (300 s across F5/periodic/refresh), invalid Retry-After (no permanent lock).
  mode='http503ra';await button().click();await idle();
  const ra90Probes=probes;
  await advanceClock(89_000);
  await button().click();await idle();
  check(probes===ra90Probes&&(await noteText()).includes('indicación del servidor'),
    'Retry-After de 90 s prevalece sobre el enfriamiento manual de 30 s');
  await advanceClock(2_000);
  mode='ok';await button().click();await idle();
  check(probes===ra90Probes+1&&await sessionCode()===undefined,'Tras vencer Retry-After de 90 s Actualizar se recupera');

  mode='http503raLong';await button().click();await idle();
  const ra300Probes=probes;
  await advanceClock(150_000);
  await page.reload();await idle();
  check(probes===ra300Probes,'F5 respeta Retry-After de 300 s incluso tras vencer retryAt de 2 min');
  await button().click();await idle();
  check(probes===ra300Probes,'Actualizar respeta Retry-After de 300 s tras vencer retryAt');
  await advanceClock(155_000);
  mode='ok';await button().click();await idle();
  check(probes===ra300Probes+1&&await sessionCode()===undefined,'Tras vencer Retry-After de 300 s la recuperación vuelve a permitirse');

  mode='http503raBad';await button().click();await idle();
  const raBadProbes=probes;
  await advanceClock(65_000);
  await button().click();await idle();
  check(probes===raBadProbes,'Retry-After inválido impide el bypass manual');
  await advanceClock(60_000);
  mode='ok';await button().click();await idle();
  check(probes===raBadProbes+1&&await sessionCode()===undefined,'Retry-After inválido no genera bloqueo permanente tras vencer retryAt');

  // 6) HTTP 429 & IDENTITY_MISSING have no manual bypass; F5 & periodic preserve backoff; Reverificar todo untouched.
  mode='http429';await button().click();await idle();
  const p429=probes;
  await advanceClock(65_000);
  await button().click();await idle();
  check(probes===p429&&(await sessionFailure())?.details?.http===429&&(await sessionFailure())?.recovery==='deferred',
    'HTTP 429 nunca permite bypass manual ni marca recoveryFailed');
  mode='ok';await clickAll();
  check(await sessionCode()===undefined&&(await diag()).lastRun.mode==='all','Comprobar todo conserva su recuperación ante 429');

  mode='missing';await button().click();await idle();
  const pMissing=probes;
  await advanceClock(65_000);
  await button().click();await idle();
  check(probes===pMissing&&(await sessionFailure())?.code==='IDENTITY_MISSING','IDENTITY_MISSING no permite bypass manual');
  mode='ok';await clickAll();

  mode='network';await button().click();await idle();
  const pAutoNet=probes;
  await page.reload();await idle();
  check(probes===pAutoNet,'F5 conserva el backoff automático ante NETWORK');
  mode='ok';await clickAll();
  await page.reload();await idle();
  await advanceClock(11*60_000);
  mode='network';await button().click();await idle();
  const pPeriodicNet=probes;
  await visible();
  await page.waitForFunction(()=>JSON.parse(window.fixtureDiagnostic()).lastPeriodicResult?.mode==='periodic');
  check(probes===pPeriodicNet&&(await diag()).lastPeriodicResult.sessionProbe==='waiting',
    'La sincronización periódica conserva el backoff automático ante NETWORK');
  mode='ok';await button().click();await idle();
  check(probes===pPeriodicNet+1&&await sessionCode()===undefined,'Actualizar sigue pudiendo recuperar NETWORK mientras F5/periódica esperan');

  // 7) Backward compatibility with stored verification data lacking sessionFailedAt/sessionFailureStreak.
  await page.evaluate(()=>{
    const data=JSON.parse(localStorage.fixture);
    const pfx='ugr2:'+location.origin+':42:';
    const now=Date.now();
    if(data[pfx+'verification']){
      delete data[pfx+'verification'].sessionFailedAt;
      delete data[pfx+'verification'].sessionFailureStreak;
    }
    data[pfx+'failures']={session:{code:'NETWORK',t:now-1000,retryAt:now+120_000,attempts:1,details:{}}};
    data[pfx+'history']={schema:1,changes:(data[pfx+'history']?.changes||[]).filter(c=>!(c.type==='failure'&&c.key==='session'))};
    localStorage.fixture=JSON.stringify(data);
  });
  const legacyProbes=probes;
  await page.reload();await idle();
  check(probes===legacyProbes,'Datos heredados sin sessionFailedAt respetan backoff en F5');
  mode='ok';await button().click();await idle();
  const legacySaved=await page.evaluate(()=>JSON.parse(localStorage.fixture));
  check(probes===legacyProbes+1&&await sessionCode()===undefined&&
    legacySaved['ugr2:'+origin+':42:manual:assign:4']?.done===true,
    'Datos heredados sin sessionFailedAt permiten recuperación manual y preservan declaraciones');

  // 8) Concurrent tabs: zero burst on NETWORK failure, shared_valid on NETWORK recovery, P1e-01 partial sync intact, account isolation.
  const peer2=await context.newPage();
  await peer2.goto(origin);await idle(peer2);
  const runPair=async label=>{
    let release;
    gate=new Promise(resolve=>{release=resolve;});
    const enteredP=new Promise(resolve=>{entered=resolve;});
    try{
      await button().click();
      await waitEntered(enteredP,label);
      await button(peer2).click();
      await peer2.waitForFunction(()=>document.querySelector('.ugr-note').textContent.includes('Esperando turno'));
    }finally{gate=undefined;entered=undefined;release();}
    await Promise.all([idle(page),idle(peer2)]);
    return [await diag(page),await diag(peer2)];
  };

  const beforeBurstProbes=probes;
  const beforeBurstStamp=await page.evaluate(()=>JSON.parse(localStorage.fixture)['ugr2:'+location.origin+':42:verification']?.refreshSessionAt||0);
  mode='network';
  let [p1,p2]=await runPair('p1e02-network-burst');
  const afterBurstStamp=await page.evaluate(()=>JSON.parse(localStorage.fixture)['ugr2:'+location.origin+':42:verification']);
  check(probes===beforeBurstProbes+1&&p1.lastRun.observation.session==='failed'&&
    p2.lastRun.observation.session==='deferred'&&!p2.lastRun.shared&&
    (afterBurstStamp?.refreshSessionAt||0)===beforeBurstStamp&&afterBurstStamp?.sessionFailedAt>0,
    'Dos pestañas simultáneas ante NETWORK no generan ráfaga ni escriben refreshSessionAt');

  mode='ok';
  const beforeShareProbes=probes, beforeShareMonths=(await stats()).months;
  [p1,p2]=await runPair('p1e02-network-shared-recovery');
  check(probes===beforeShareProbes+1&&(await stats()).months===beforeShareMonths+3&&
    p1.lastRun.observation.session==='validated'&&p2.lastRun.observation.session==='shared_valid'&&p2.lastRun.shared,
    'Recuperación concurrente exitosa tras NETWORK comparte shared_valid con 1 GET y 3 meses');

  mode='network';await button().click();await idle();
  mode='ok';await page.request.get(origin+'/mode?value=partial');
  [p1,p2]=await runPair('p1e02-network-partial-p1e01');
  check(p1.lastRun.calendarErrors===1&&p2.lastRun.observation.session!=='shared_valid'&&!p2.lastRun.shared,
    'Recuperación tras NETWORK con fallo parcial de calendario preserva P1e-01 (sin shared_valid)');
  await page.request.get(origin+'/mode?value=normal');await clickAll();

  mode='network';await button().click();await idle();
  const isoTab=await context.newPage();
  otherTabs.add(isoTab);
  let isoProbes=0;
  await isoTab.route(origin+'/my/',route=>{isoProbes++;return route.fulfill({body:valid.replace('42','99')});});
  await isoTab.goto(origin);await idle(isoTab);
  const beforeIso99=isoProbes;
  await button(isoTab).click();await idle(isoTab);
  const isoData=await page.evaluate(()=>JSON.parse(localStorage.fixture));
  check(isoProbes===beforeIso99+1&&(await diag(isoTab)).lastRun.observation.session==='validated'&&
    isoData['ugr2:'+origin+':42:verification']?.sessionFailedAt>0&&
    !isoData['ugr2:'+origin+':99:verification']?.sessionFailedAt,
    'sessionFailedAt y enfriamiento de cuenta 42 no afectan a la cuenta 99');
  await isoTab.close();
  await peer2.close();
  await page.evaluate(()=>localStorage.removeItem('__ugrClockOffset'));
  mode='ok';await clickAll();

  check((await stats()).forums===0,'No se consultan foros');
  return {passed,benchmark};
}
