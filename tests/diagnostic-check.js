async page=>{
 let passed=0;const check=(ok,msg)=>{if(!ok)throw new Error(msg);passed++;};
 const wait=()=>page.waitForFunction(()=>!document.querySelector('[data-refresh]').disabled && document.querySelector('.ugr-note').textContent.includes('Actualización finalizada'),null,{timeout:50000});
 const diag=()=>page.evaluate(()=>window.fixtureDiagnostic()).then(JSON.parse);
 const fresh=async mode=>{await page.evaluate(async m=>{await fetch('/mode?value='+m);localStorage.clear();},mode);await page.reload();await wait();};
 await fresh('normal');
 const parser=await page.evaluate(()=>{
  const results=[],id='<script>window.M={cfg:{"userId":42,"sesskey":"fake"}}</script>';
  const run=(html,mod,expected)=>{try{const s=UGCore.recognize(new DOMParser().parseFromString(id+html,'text/html'),mod,'42',location.origin);results.push(s.done===expected);}catch(e){results.push(e.code===expected);}};
  run('<div class="submissionstatussubmitted">Submitted for grading</div>','assign',true);
  run('<div class="submissionstatusdraft">Draft</div>','assign',false);
  run('<div class="submissionstatustable"><table><tr><td>Submission status</td><td>No submissions have been made yet</td></tr></table></div>','assign',false);
  run('<div class="submissionstatus">Unrecognized</div>','assign','STATE_UNKNOWN');
  run('<main><p>Submitted for grading</p></main>','assign','SELECTOR_MISSING');
  run('<table class="quizattemptsummary"><thead><tr><th>State</th><th>Feedback</th></tr></thead><tbody><tr><td>Finished<br>Completed on a date</td><td>Other</td></tr></tbody></table>','quiz',true);
  run('<table class="quizattemptsummary"><thead><tr><th>State</th><th>Feedback</th></tr></thead><tbody><tr><td>In progress</td><td>Finished</td></tr></tbody></table>','quiz',false);
  run('<table class="quizreviewsummary"><tr><th>Status</th><td>Finished</td></tr></table>','quiz',true);
  run('<table class="quizattemptsummary"><tbody></tbody></table>','quiz','STATE_UNKNOWN');
  run('<main><p>No attempts have been made</p></main>','quiz',false);
  return results;
 });parser.forEach((ok,i)=>check(ok,'HTML fixture '+i));
 const focused=await page.evaluate(()=>{
  const quizStart=label=>`<div class="quizstartbuttondiv"><form method="post" action="/mod/quiz/startattempt.php?cmid=2"><button type="submit">${label}</button></form></div>`;
  const verify=(module,view,html,busy=false)=>{
   const doc=new DOMParser().parseFromString(`<body id="page-mod-${module}-${view}"><script>window.M={cfg:{"userId":42}};</script><main aria-busy="${busy}">${html}</main><footer id="page-footer"></footer></body>`,'text/html');
   try{return UGCore.recognize(doc,module,'42',location.origin,'2');}catch(error){return error;}
  };
  const emptyQuiz=verify('quiz','view',quizStart('Intentar resolver el cuestionario'));
  const unknownQuiz=verify('quiz','view','<table class="quizreviewsummary"><tr><th>Unknown</th><td>Unknown</td></tr></table>');
  return {
   emptyQuiz:emptyQuiz.done===false&&emptyQuiz.absence==='quiz_no_attempts',
   wrongQuizView:verify('quiz','review','<table class="quizreviewsummary"><tr><th>Status</th><td>Finished</td></tr></table>').code==='VIEW_MISMATCH',
   reattempt:verify('quiz','view',quizStart('Re-attempt quiz')).details?.quizStart==='reattempt',
   resume:verify('quiz','view',quizStart('Continue your attempt')).details?.quizStart==='resume',
   restricted:verify('quiz','view','<div class="quizattempt"><div class="alert">No disponible</div></div>').details?.quizStart==='restricted',
   externalAction:verify('quiz','view',quizStart('Attempt quiz').replace('/mod/quiz/startattempt.php','https://example.test/mod/quiz/startattempt.php')).code==='SELECTOR_MISSING',
   unknownQuiz:unknownQuiz.code==='STATE_UNKNOWN'&&unknownQuiz.details.attemptSummaries===1
  };
 });
 for(const [name,ok] of Object.entries(focused))check(ok,name);
 for(const [mode,code] of [['http','HTTP'],['redirect','REDIRECT'],['noidentity','IDENTITY_MISSING'],['unknownhtml','SELECTOR_MISSING'],['incompatible','HTML_INCOMPATIBLE']]){
  await fresh(mode);const d=await diag();check(d.activeFailures.some(f=>f.code===code&&f.stage==='activity'),mode+' classification');
  check(d.lastRun.activityErrors===1,'One failing activity '+mode);
  check(await page.getByRole('tab',{name:'Sin verificar 1',exact:true}).count()===1,'Unknown isolated '+mode);
 }
 await fresh('timeout');
 const headerRun=await diag(), headerTimeout=headerRun.recentIncidents.find(f=>f.code==='TIMEOUT'&&f.round==='initial');
 check(headerTimeout?.details.phase==='headers'&&headerTimeout.details.elapsedMs>=14900&&headerTimeout.details.http===undefined,'Timeout before response headers');
 check(headerRun.lastRun.recoveredAfterRetry===1&&headerRun.activeFailures.length===0,'Se recupera el timeout de cabeceras');
 await fresh('slow-body');
 const bodyRun=await diag(), bodyTimeout=bodyRun.recentIncidents.find(f=>f.code==='TIMEOUT'&&f.round==='initial');
 check(bodyTimeout?.details.phase==='body' && bodyTimeout.details.http===200 && bodyTimeout.details.headersMs<bodyTimeout.details.elapsedMs,'Timeout after HTTP 200 headers');
 check(bodyRun.lastRun.recoveredAfterRetry===1&&bodyRun.activeFailures.length===0,'Se recupera el timeout del cuerpo');
 await fresh('empty-activities');
 const empty=await diag();
 check(empty.lastRun.activityErrors===0 && empty.activeFailures.length===0,'Explicit absences are not errors');
 check(empty.lastRun.recognizedAbsences.quiz_no_attempts===1 && empty.effective.manualPending===2,'Quiz absence and manual forums counted separately');
 check(await page.getByRole('tab',{name:'Pendientes 5',exact:true}).count()===1,'Quiz disponible y foros sin confirmar quedan pendientes');
 // H-UC-01. Una entrega con vencimiento y una encuesta sin cierre cuentan, un cuestionario con cierre no.
 // La declaración de la encuesta evita consultar Feedback fuera de su suite.
 const calendar='http://127.0.0.1:8765/lib/ajax/service.php?*';
 const closeFixture=async route=>{
  const request=route.request(), calls=request.postDataJSON();
  if(request.method()!=='POST'||calls.length!==1||calls[0].methodname!=='core_calendar_get_calendar_monthly_view')throw Error('Calendario inesperado');
  const {year,month}=calls[0].args, now=new Date(), due=Math.floor(now.getTime()/1000)+86400;
  const events=year===now.getFullYear()&&month===now.getMonth()+1?[
   {id:1,modulename:'assign',eventtype:'due',timesort:due,url:'/mod/assign/view.php?id=1'},
   {id:2,modulename:'quiz',eventtype:'close',timesort:due,timestart:due,url:'/mod/quiz/view.php?id=2'},
   {id:3,modulename:'feedback',eventtype:'open',instance:3,timestart:due-172800}
  ]:[];
  await route.fulfill({json:[{data:buildMoodleMonth(year,month,events)}]});
 };
 await page.route(calendar,closeFixture);
 await page.evaluate(async()=>{
  await fetch('/mode?value=normal');
  localStorage.fixture=JSON.stringify({['ugr2:'+location.origin+':42:history']:{schema:1,changes:[
   {type:'manual',key:'feedback:3',value:{participation:'yes',done:true,t:Date.now()}}
  ]}});
 });
 await page.reload();await wait();
 await page.unroute(calendar,closeFixture);
 const summary=page.locator('[data-diagnostic-summary]');
 const mixed=await diag(), before=await page.evaluate(()=>{
  window.closeWrites=0;window.fixtureAuditWrites=()=>window.closeWrites++;
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.closeCopy=text;}}});
  return localStorage.fixture;
 });
 check(mixed.lastRun.detected===3&&mixed.lastRun.unknownClose===2&&mixed.effective.completed.manual===1,'H-UC-01 conserva las fechas y la declaración');
 const requests=[], record=req=>requests.push(req.method());
 page.on('request',record);
 await page.locator('[data-personalize]').click();
 await page.locator('[data-developer] > summary').click();
 await page.locator('[data-open-diagnostic]').click();
 const explanation=await summary.textContent();
 if(mixed.lastRun.calendarRequested!==6||mixed.lastRun.calendarErrors!==0||
    (explanation.match(/\(actualizado\)/g)||[]).length!==6)
  throw new Error('El desglose local debe confirmar los seis meses consultados');
 check(await summary.isVisible()&&explanation.startsWith('Sin fallos activos.')&&explanation.includes('unknownClose')&&
  explanation.includes('tareas con fecha de entrega')&&explanation.includes('No indica cuántas actividades están pendientes'),'H-UC-01 aclara el contador junto al resumen');
 await page.locator('[data-copy-diagnostic]').click();
 check(await page.evaluate(data=>window.closeCopy===JSON.stringify(data,null,2),mixed),'H-UC-01 conserva el JSON copiado');
 if(await page.evaluate(()=>/Por mes · |\(actualizado\)/.test(window.closeCopy)))
  throw new Error('El detalle mensual debe permanecer fuera del diagnóstico copiado');
 await page.locator('#ugr-diagnostic > summary').click();
 await page.waitForFunction(()=>!document.querySelector('#ugr-diagnostics').textContent);
 check(!requests.length&&await page.evaluate(saved=>window.closeWrites===0&&localStorage.fixture===saved,before),'Abrir, copiar y cerrar sin solicitudes ni escrituras');
 page.off('request',record);
 await page.locator('[data-mode]').selectOption('custom');
 await page.locator('[data-open-diagnostic]').click();
 const viewport=page.viewportSize()||{width:1280,height:900};
 await page.setViewportSize({width:360,height:800});
 check(await page.locator('.ugr-tabs').isHidden()&&await summary.isVisible()&&await summary.textContent()===explanation&&await summary.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.getBoundingClientRect().right<=innerWidth),'Aclaración única y legible en lista simple móvil');
 await page.setViewportSize(viewport);
 await page.locator('[data-mode]').selectOption('tabs');
 await page.getByRole('tab',{name:/^Entregadas/}).click();
 for(const [id,count] of [['quiz:2',0],['assign:1',1]]){
  await page.locator('[data-reverify="'+id+'"]').click();
  await wait();
  const run=(await diag()).lastRun;
  if((await summary.textContent()).includes(' Por mes · '))
   throw new Error('Una comprobación individual debe retirar el desglose anterior');
  check(run.mode==='one'&&run.detected===1&&run.unknownClose===count&&(await summary.textContent()).includes('unknownClose')===(count>0),'Renueva el resumen al reverificar '+id);
 }
 await page.evaluate(()=>{
  [...document.scripts].find(s=>s.textContent.includes('"userId":42')).textContent='window.M={cfg:{"userId":99}};';
  document.dispatchEvent(new Event('visibilitychange'));
 });
 check((await diag()).lastRun.unknownClose===undefined&&!(await summary.textContent()).includes('unknownClose')&&await page.locator('.ugr-item').count()===0,'Cambio de cuenta sin arrastrar el recuento');
 // Previously confirmed status must survive a failed revalidation.
 await fresh('normal');
 await page.locator('[data-toggle="assign:5"]').click();
 await page.evaluate(async()=>{await fetch('/mode?value=http');const d=JSON.parse(localStorage.fixture);const k=Object.keys(d).find(k=>k.endsWith(':history'));d[k].changes.find(c=>c.type==='auto'&&c.key==='assign:1').value.t=Date.now()-2*86400e3;localStorage.fixture=JSON.stringify(d);});
 await page.reload();await wait();
 check(await page.evaluate(()=>{const d=JSON.parse(localStorage.fixture);return Object.values(d).some(v=>v.changes?.some(c=>c.type==='auto'&&c.key==='assign:1'&&c.value.done===true));}), 'Prior confirmation retained');
 check(await page.evaluate(()=>Object.values(JSON.parse(localStorage.fixture)).some(v=>v.changes?.some(c=>c.type==='manual'&&c.value.done===true))), 'Manual retained');
 const first=await diag();check(first.activeFailures[0].attempts===2,'Fallo inicial más recuperación persistente');
 await page.reload();await wait();const warm=await diag();check(warm.lastRun.activityErrors===0&&warm.lastRun.skipped===1,'Cooldown after reload');
 const retainedNotice=(d,minimal,full,visible)=>{
  const expected='No pudimos volver a comprobar 1 tarea. Conservamos la última entrega registrada. Busca «Pendiente de volver a comprobar» en Entregadas.';
  return minimal===expected&&full===expected&&visible===1&&d.effective.unknown===0&&
   d.effective.completed.staleAutomatic===1&&d.effective.completed.manual===1&&
   d.activeFailures.length===1&&d.activeFailures[0].code==='HTTP'&&d.activeFailures[0].details?.http===503;
 };
 const minimal=page.locator('[data-minimal-warning]'),full=page.locator('.ugr-error');
 const visible=Number(await minimal.isVisible())+Number(await full.isVisible());
 check(retainedNotice(warm,await minimal.textContent(),await full.textContent(),visible)&&
  await page.getByRole('tab',{name:'Sin verificar 0',exact:true}).count()===1,
  'Tras el 503 se distingue la entrega pendiente de renovación de una actividad sin verificar');
 await page.getByRole('tab',{name:'Entregadas 3',exact:true}).click();
 const retainedRow=page.locator('[data-id="assign:1"]'), retry=retainedRow.locator('[data-reverify="assign:1"]');
 check(warm.activeFailures.length===1&&await retainedRow.locator('.ugr-source').isVisible()&&
  (await retainedRow.locator('.ugr-source').textContent()).includes('Entregada según Moodle · Pendiente de volver a comprobar')&&
  await retry.isVisible()&&await retry.isEnabled()&&/^Comprobar esta actividad · .+ · fila \d+$/.test(await retry.getAttribute('aria-label')),
  'Se conserva la incidencia y la fila permite reverificar la entrega concreta');
 await page.evaluate(()=>{window.confirm=()=>true;});await page.getByRole('button',{name:'Comprobar todo',exact:true}).click();await wait();check((await diag()).activeFailures[0].attempts===4,'Ronda explícita más un reintento para el HTTP 503 persistente');
 await page.evaluate(()=>fetch('/mode?value=normal'));await page.evaluate(()=>{window.confirm=()=>true;});await page.getByRole('button',{name:'Comprobar todo',exact:true}).click();await wait();check((await diag()).activeFailures.length===0,'Recovery removes failure');
 check((await diag()).lastRun.recovered.assign===1,'Recovery counted without activity identifiers');
 check(await page.getByRole('tab',{name:'Entregadas 3',exact:true}).count()===1,'Recovery plus manual');
 // Unexpected JS is classified, and private exception text is not exposed.
 await page.evaluate(()=>{UGCore.recognize=()=>{throw new TypeError('PRIVATE sesskey=secret')};});
 await page.evaluate(()=>{window.confirm=()=>true;});await page.getByRole('button',{name:'Comprobar todo',exact:true}).click();await wait();const internal=await diag();check(internal.activeFailures.some(f=>f.code==='INTERNAL'),'Internal error category');check(!JSON.stringify(internal).includes('PRIVATE')&&!JSON.stringify(internal).includes('secret'),'Sanitized diagnosis');
 await page.evaluate(async()=>{await fetch('/mode?value=login');localStorage.clear();});await page.reload();await page.waitForFunction(()=>window.fixtureDiagnostic().includes('SESSION_EXPIRED'));check(await page.locator('.ugr-item').count()===0,'Session expiry hides data');
 await fresh('unknownhtml');await page.getByRole('tab',{name:'Sin verificar 1',exact:true}).click();await page.locator('[data-show-diagnostic]').click();await page.setViewportSize({width:1280,height:900});await page.screenshot({path:'output/playwright/diagnostic-desktop-2.0.3.png',fullPage:true});await page.setViewportSize({width:390,height:844});await page.screenshot({path:'output/playwright/diagnostic-mobile-2.0.3.png',fullPage:true});check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile width');
 check((await summary.textContent()).includes('unknownClose')&&!(await summary.textContent()).startsWith('Sin fallos activos.'),'El aviso de error conserva su resumen y la aclaración');
 // 2.6.3: las capturas anteriores siguen correspondiendo a unknownhtml.
 // Este escenario adicional no sustituye ninguna de las aserciones originales.
 const insist=(ok,msg)=>{if(!ok)throw new Error('diagnóstico 263: '+msg);};
 await page.setViewportSize({width:1280,height:900});
 await page.evaluate(async()=>{
  await fetch('/mode?value=normal');
  const C=UGCore,now=Date.now(),p='ugr2:'+location.origin+':42:',changes=[],stamps={};
  const months=C.calendarMonths(now);
  const event={id:7,modulename:'assign',eventtype:'due',name:'Práctica de laboratorio',timesort:Math.floor(now/1000)+86400,
   url:location.origin+'/mod/assign/view.php?id=7',course:{id:7,fullname:'Curso de prueba'}};
  const failure=key=>changes.push({type:'failure',key,value:{code:'HTTP',attempts:1,t:now-60000,
   retryAt:now+240000,details:{http:429,retryAfterMs:300000}}});
  months.forEach(({key},i)=>{
   if(i){
    const t=now-(i===1?3*86400e3:90000);
    const items=i===3?[{...C.item(event,location.origin),synced:t}]:[];
    changes.push({type:'month',key,value:{t,items,activeIds:items.map(x=>x.id)}});
    stamps[key]=i===2?now-1000:t;
   }
   if(i<4)failure('calendar:'+key);
  });
  changes.push({type:'auto',key:'assign:7',value:{done:true,t:now-120000,source:'moodle'}});
  failure('assign:7');
  localStorage.fixture=JSON.stringify({[p+'history']:{schema:1,changes},[p+'verification']:{schema:1,records:{},calendar:stamps},
   [p+'presentation']:{schema:1,position:'top',autoRefreshMinutes:0}});
 });
 await page.reload();await wait();
 const tab=page.locator('[data-tab="entregadas"]'),item=page.locator('li[data-id="assign:7"]');
 const toggle=page.locator('#ugr-diagnostic > summary'),pre=page.locator('#ugr-diagnostics');
 const stored=await page.evaluate(()=>{
  window.w263=0;window.fixtureAuditWrites=()=>window.w263++;
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{window.copy263=value;}}});
  return localStorage.fixture;
 });
 const traffic=[],observe=r=>traffic.push(r.method());
 page.on('request',observe);
 const cd263=await page.context().newCDPSession(page);
 const evidence={layout:[],zones:[]};
 try{
  const active=page.locator('[data-tab][aria-selected="true"]');
  await active.focus();
  for(let i=0;i<5&&(await tab.getAttribute('aria-selected'))!=='true';i++)await page.keyboard.press('ArrowRight');
  insist(await tab.evaluate(el=>document.activeElement===el&&el.matches(':focus-visible')),'teclado de categorías');
  await item.waitFor({state:'visible',timeout:3500});
  const text=await item.textContent();
  insist(text.includes('Último intento fallido')&&text.includes('Verificado el')&&text.includes('Espera activa'),'fila y espera');
  const focusVisible263=async sel=>page.evaluate(q=>{
   const el=document.activeElement,b=el.getBoundingClientRect();
   return el.matches(q)&&el.matches(':focus-visible')&&b.width>0&&b.height>0&&b.left>=0&&b.right<=innerWidth+1&&
    el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2));
  },sel);
  await toggle.focus();await page.keyboard.press('Enter');
  await pre.waitFor({state:'visible',timeout:2500});
  const description=await summary.textContent();
  for(const label of ['sin copia','copia vencida','copia vigente','sin sello válido','última comprobación válida','último intento fallido','aprox.','No se consultaron meses','comprobación pendiente no significa'])
   insist(description.includes(label),'falta '+label+' en '+description);
  const report=JSON.parse(await pre.textContent());
  insist(report.activeFailures.length===5&&report.lastRun.calendarRequested===0&&report.lastRun.checked===0&&!report.recentIncidents.length,'poblaciones');
  const copyTypes=report.activeFailures.filter(x=>x.stage==='calendar').map(x=>x.calendarCopy).sort();
  insist(copyTypes.join('/')==='expired/fresh/missing/unconfirmed','tipos de copia');
  const tree=await cd263.send('Accessibility.getFullAXTree');
  const ax=tree.nodes.filter(n=>!n.ignored);
  insist(ax.some(n=>n.role.value==='StaticText'&&n.name?.value.includes('sin sello válido')),'detalle accesible');
  insist(ax.filter(n=>n.role.value==='button'&&n.name?.value==='Copiar diagnóstico').length===1,'control accesible único');
  evidence.ax=true;
  for(const width of [1280,390,360]){
   await page.setViewportSize({width,height:844});
   const layout=await page.evaluate(()=>{
    const get=s=>document.querySelector(s);
    const list=['[data-diagnostic-summary]','#ugr-diagnostics','[data-copy-diagnostic]','[data-id="assign:7"] .ugr-calendar-note'];
    const boxes=list.map(s=>{
     const el=get(s),b=el.getBoundingClientRect();
     return {ok:b.left>=-1&&b.right<=innerWidth+1&&b.width>0&&b.height>0&&el.scrollWidth<=el.clientWidth+1,
      top:b.top,bottom:b.bottom,delta:el.scrollHeight-el.clientHeight,flow:getComputedStyle(el).overflowY};
    });
    return {width:innerWidth,extra:document.documentElement.scrollWidth-innerWidth,boxes,
     overlap:boxes.slice(1).some((b,i)=>b.top<boxes[i].bottom-1)};
   });
   evidence.layout.push(layout);
   insist(layout.width===width&&!layout.overlap&&layout.extra<=0&&layout.boxes.every((b,i)=>b.ok&&(i===1?b.delta>0&&b.flow==='auto':b.delta<=1)),JSON.stringify(layout));
   if(width===390)await page.screenshot({path:'output/playwright/diagnostico-263-varios-meses-390.png',fullPage:true});
   await toggle.focus();await page.keyboard.press('Tab');await pre.scrollIntoViewIfNeeded();
   insist(await focusVisible263('#ugr-diagnostics'),'foco del texto '+width);
   await page.keyboard.press('End');await page.waitForFunction(()=>document.querySelector('#ugr-diagnostics').scrollTop>0,null,{timeout:2000});
   await page.keyboard.press('Home');await page.waitForFunction(()=>document.querySelector('#ugr-diagnostics').scrollTop===0,null,{timeout:2000});
   await page.keyboard.press('Tab');await page.locator('[data-copy-diagnostic]').scrollIntoViewIfNeeded();
   insist(await focusVisible263('[data-copy-diagnostic]'),'foco de copia '+width);
  }
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>window.copy263&&window.copy263===document.querySelector('#ugr-diagnostics').textContent);
  insist(await focusVisible263('[data-copy-diagnostic]'),'foco al repintar');
  insist(await page.evaluate(()=>!/Práctica|Curso de prueba|assign:|calendar:|ugr2:|sesskey|userid|127\.0\.0\.1|\d{4}-\d+-\d+/.test(window.copy263)),'privacidad');
  await toggle.focus();await page.keyboard.press('Enter');await pre.waitFor({state:'hidden'});
  // El cambio se limita al documento desechable de la simulación.
  for(const timezoneId of ['Asia/Tokyo','America/New_York','Asia/Tokyo']){
   await cd263.send('Emulation.setTimezoneOverride',{timezoneId});
   await tab.focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowLeft');
   const same=await page.evaluate(z=>{
    const d=JSON.parse(localStorage.fixture),h=d[Object.keys(d).find(k=>k.endsWith(':history'))].changes;
    const e=h.find(c=>c.type==='month'&&c.value.items.length).value.items[0];
    const clock=t=>new Intl.DateTimeFormat('es-EC',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:z}).format(t);
    const due=new Intl.DateTimeFormat('es-EC',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:z}).format(e.due*1000);
    const row=document.querySelector('li[data-id="assign:7"]');
    return row.textContent.includes(due)&&row.querySelector('.ugr-source').textContent.includes(clock(h.find(c=>c.type==='auto').value.t))&&
     row.querySelector('.ugr-calendar-note').textContent.includes(clock(h.find(c=>c.key==='assign:7'&&c.type==='failure').value.t));
   },timezoneId);
   insist(same,'cambio de zona en documento de prueba '+timezoneId);
   evidence.zones.push(timezoneId);
  }
  insist(!traffic.length&&await page.evaluate(before=>!window.w263&&localStorage.fixture===before,stored),'operaciones adicionales');
  evidence.traffic=traffic.length;evidence.writes=await page.evaluate(()=>window.w263);
 }finally{
  page.off('request',observe);
  await cd263.send('Emulation.setTimezoneOverride',{timezoneId:''});await cd263.detach();
 }
 return {passed, evidence, note:'login handled separately because refresh is intentionally disabled'};
}

