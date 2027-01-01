async page=>{
  const origin='http://127.0.0.1:8765',prefix='ugr2:'+origin+':42:',start=Date.UTC(2031,0,10,16);
  const identity='<script>M.cfg={"userid":42};</script>';
  let passed=0,version=0,failMonth=false,sessions=0,months=0,reads=0,first=true,grade=null;
  const check=(ok,label)=>{if(!ok)throw Error(label);passed++;};
  const gate=()=>{let open;const wait=new Promise(r=>{open=r;});return {open,wait};};
  let sessionGate=gate(),monthGate=gate(),firstGate=gate(),otherGate=gate(),sessionStarted=gate();
  const threeMonthsStarted=gate();
  const summary=page.locator('[data-coverage-summary]');
  const shows=text=>page.waitForFunction(text=>document.querySelector('[data-coverage-summary]')?.textContent.includes(text),text);
  const idle=()=>page.waitForFunction(()=>document.querySelector('[data-refresh]')?.disabled===false);
  const run=()=>page.evaluate(()=>JSON.parse(window.fixtureDiagnostic()).lastRun);
  await page.clock.setFixedTime(start);
  await page.addInitScript(p=>{
    if(location.origin!=='http://127.0.0.1:8765')return;
    window.visibleStages=[];
    new MutationObserver(records=>{
      for(const r of records)if(r.target.matches?.('[data-coverage-summary]')){
        for(const n of r.addedNodes)window.visibleStages.push(n.textContent);
      }
    }).observe(document,{childList:true,subtree:true});
    if(!localStorage.fixture)localStorage.fixture=JSON.stringify({
      [p+'manual:assign:5']:{done:true},[p+'presentation']:{schema:1,position:'hidden',autoRefreshMinutes:0},
      [p.replace(':42:',':99:')+'manual:assign:1']:{done:true}
    });
  },prefix);
  await page.route(origin+'/my/',async route=>{sessions++;sessionStarted.open();await sessionGate.wait;await route.fulfill({body:identity});});
  await page.route(origin+'/lib/ajax/service.php?*',async route=>{
    months++;if(months===3)threeMonthsStarted.open();await monthGate.wait;
    const {year,month}=route.request().postDataJSON()[0].args;
    const events=year===2031&&month===1?Array.from({length:5},(_,i)=>({id:i+1,name:'Actividad sintética '+(i+1),
      modulename:'assign',eventtype:'due',timesort:start/1000+86400+i,url:origin+'/mod/assign/view.php?id='+(i+1)})):[];
    if(version&&year===2031&&month>=1&&month<=3){
      if(failMonth&&month===2)return route.fulfill({status:503,body:'Fixture'});
      if(version!==2||month!==2)events.push({id:10+month,name:'Proyecto sintético '+month,
        modulename:'assign',eventtype:'due',timesort:Date.UTC(2031,month-1,version===1?24:27)/1000,
        url:origin+'/mod/assign/view.php?id='+(10+month)});
    }
    await route.fulfill({json:[{data:buildMoodleMonth(year,month,events)}]});
  });
  await page.route(origin+'/mod/assign/view.php?*',async route=>{
    const id=Number(route.request().url().split('=')[1]);reads++;
    if(first){first=false;await firstGate.wait;}else await otherGate.wait;
    const status=id===1&&grade?'<div class="submissionstatussubmitted">Enviado para calificar</div>'+
      '<div class="feedbacktable"><table><tr><th>Calificación</th><td>'+grade+' / 10</td></tr></table></div>':
      '<div class="submissionstatusnew">Sin entrega</div>';
    await route.fulfill({body:'<body id="page-mod-assign-view" class="cmid-'+id+'">'+identity+'<main>'+status+'</main></body>'});
  });
  await page.goto(origin);await shows('Comprobando sesión');
  check(await summary.isVisible()&&await page.locator('#ugr-status').isHidden()&&months===0,'Sesión visible en Oculto y antes del calendario');
  sessionGate.open();await shows('3 meses solicitados');
  await threeMonthsStarted.wait;
  check(months===3&&reads===0,'Cuenta meses realmente iniciados bajo concurrencia tres');
  monthGate.open();await shows('0/4');
  check(months===6,'Seis meses en carga fría y cuatro lecturas para cinco actividades');
  firstGate.open();await shows('1/4');
  await page.locator('.ugr-item').filter({hasText:'Vista comprobada ahora'}).first().waitFor();
  check(await page.locator('.ugr-item').filter({hasText:'Vista comprobada ahora'}).count()===1,'Una fila válida antes de liberar las demás');
  otherGate.open();await idle();
  const cold=await run();
  check(cold.checked===4&&cold.observation.totalKnown===5&&cold.observation.coverage.manualOnly===1,'Declaración heredada y aislamiento por cuenta');

  await page.reload();await idle();
  check((await run()).checked===0&&months===6&&reads===4&&await page.evaluate(()=>window.visibleStages.some(s=>s.includes('Reutilizando resultados'))),
    'F5 con caché vigente comunica reutilización con cero lecturas académicas de calendario o actividad');
  await page.evaluate(()=>{
    const area=chrome.storage.local,original=area.get.bind(area);window.readArgs=[];
    area.get=async k=>{window.readArgs.push(k);return original(k);};
  });
  sessionGate=gate();sessionStarted=gate();
  await page.clock.setFixedTime(start+120000);
  await page.locator('[data-refresh]').click();await shows('Comprobando sesión');
  await sessionStarted.wait;
  const beforeFocus=[sessions,months,reads].join();
  await page.locator('[data-quick-filter="term"]').click();
  await page.locator('[data-term-mode]').selectOption('p2');
  await page.locator('[data-term-start]').fill('2031-01-15');
  await page.locator('[data-apply-term]').click();
  check(beforeFocus===[sessions,months,reads].join()&&(await page.locator('[data-term-label]').textContent()).includes('2.º')&&
    await page.locator('[data-refresh]').isDisabled(),'Cambiar el enfoque con Actualizar pendiente conserva el lote sin otra lectura');
  check(!await page.locator('.ugr-item').filter({hasText:'Vista comprobada ahora'}).count(),'Sin frescura anterior al iniciar otro lote');
  const args=await page.evaluate(()=>window.readArgs);
  check(args.some(k=>Array.isArray(k)&&k.includes(prefix+'manual:assign:5'))&&args.every(k=>k!==null&&[].concat(k).every(n=>n.startsWith(prefix))),'Solo se leen valores de la cuenta actual');
  await page.evaluate(()=>{const a=chrome.storage.local,set=a.set.bind(a);a.set=async v=>{
    if(!window.releaseStorage&&Object.keys(v).some(k=>k.endsWith(':verification')))await new Promise(r=>{window.releaseStorage=r;});
    return set(v);
  };});
  sessionGate.open();
  await page.waitForFunction(()=>typeof window.releaseStorage==='function');
  await shows('Guardando');
  check((await summary.textContent()).includes('Guardando')&&await page.locator('[data-refresh]').isDisabled(),'No se anuncia fin durante la persistencia');
  await page.evaluate(()=>window.releaseStorage());await idle();
  const valid=await run();
  check(valid.changed===0&&valid.checked===3&&valid.observation.coverage.verifiedLive===3,'Lectura válida sin cambios');
  check(Object.values(valid.observation.coverage).reduce((a,b)=>a+b,0)===valid.observation.totalKnown,'Cobertura final excluyente');

  const event=month=>page.evaluate(({prefix,month})=>{
    const {cache}=UGCore.readState(JSON.parse(localStorage.fixture),prefix,location.origin);
    const snapshot=cache.months['2031-'+month],id=String(10+month);
    return {listed:snapshot.activeIds.includes(id),due:snapshot.items.find(it=>it.id===id)?.due};
  },{prefix,month});
  for(const [generation,seconds] of [[1,121],[2,241],[3,601]]){
    version=generation;
    await page.clock.setFixedTime(start+seconds*1000);
    await page.locator('[data-refresh]').click();await idle();
    const result=await run();
    check(result.calendarRequested===3&&result.calendarReused===3,'Política A consulta los tres meses después de '+seconds+' segundos');
    const m0=await event(1),m1=await event(2),m2=await event(3);
    check(m0.listed&&m0.due===Date.UTC(2031,0,generation===1?24:27)/1000&&m2.listed&&m1.listed===(generation!==2),
      'Altas, nueva fecha, retirada, restauración y proyecto lejano, versión '+generation);
  }
  failMonth=true;
  await page.locator('[data-refresh]').click();await idle();
  check((await run()).calendarErrors===1&&(await event(2)).listed,'Un fallo de calendario conserva el mes anterior');
  const recheck=async()=>{await page.locator('[data-reverify="assign:1"]').click();await idle();};
  const storedGrade=()=>page.evaluate(p=>JSON.parse(localStorage.fixture)[p+'verification'].records['assign:1'].grade,prefix);
  grade='7';await recheck();
  check(await storedGrade()==='7 / 10','Entrega calificada confirmada antes de la prueba de cuota');
  await page.getByRole('tab',{name:/^Entregadas/}).click();
  const beforeQuota=await page.evaluate(()=>localStorage.fixture);
  await page.evaluate(()=>{const area=chrome.storage.local,set=area.set.bind(area);
    area.getKeys=async()=>{throw Error('API no disponible');};area.set=async v=>{
      if(Object.keys(v).some(k=>k.endsWith(':verification')))throw Error('Fallo sintético de persistencia');
      return set(v);
    };
  });
  grade='9';await recheck();const failed=await run();
  check((await page.evaluate(()=>window.readArgs)).includes(null)&&failed.observation.coverage.manualOnly===1,'Recuperación de lectura compatible con declaraciones heredadas');
  check(failed.persistFailed===true&&(await summary.textContent()).includes('No se guardaron')&&!(await page.locator('.ugr-note').first().textContent()).includes('finalizada'),'Fallo de escritura visible sin anunciar éxito');
  check((await page.evaluate(()=>localStorage.fixture))===beforeQuota&&await storedGrade()==='7 / 10','Cuota conserva todo el almacenamiento previo incluso tras recibir una nota nueva');
  await page.reload();await idle();await page.getByRole('tab',{name:/^Entregadas/}).click();
  check(await storedGrade()==='7 / 10'&&(await page.locator('[data-id="assign:1"]').innerText()).includes('7 / 10'),'Tras recargar se recupera la nota confirmada anterior');
  await recheck();
  check(!(await run()).persistFailed&&await storedGrade()==='9 / 10'&&(await page.locator('[data-id="assign:1"]').innerText()).includes('9 / 10'),
    'Restablecida la escritura, la reverificación individual guarda y presenta la nueva nota');
  const beforeSwap=await page.evaluate(()=>localStorage.fixture),beforeRequests=months+reads;
  await page.evaluate(()=>{delete chrome.storage.local.getKeys;});
  sessionGate=gate();await page.locator('[data-refresh]').click();await shows('Comprobando sesión');
  await page.evaluate(()=>{const config=[...document.scripts].find(s=>s.textContent.includes('"userId":42'));
    config.textContent=config.textContent.replace('"userId":42','"userId":99');});
  sessionGate.open();await page.waitForFunction(()=>document.querySelector('.ugr-note').textContent==='Sincronización detenida.');
  check((await page.evaluate(()=>localStorage.fixture))===beforeSwap&&months+reads===beforeRequests&&await page.locator('.ugr-item').count()===0,
    'Cambio de identidad durante la lectura de sesión detiene consultas y escrituras');
  return {passed,sessions,months,reads,stages:cold.observation.stageMs};
}
