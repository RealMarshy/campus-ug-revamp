async (page,baseline=false)=>{
  const openDeveloper=async()=>{
    const section=page.locator('[data-developer]');
    if(await section.count() && await section.getAttribute('open')===null)await section.locator(':scope > summary').click();
  };
  const origin='http://127.0.0.1:8765', context=page.context();
  const titles=[
    ['Tarea --> Investigación','Tarea --> Investigación'],
    ['Tarea --&gt; Investigación','Tarea --> Investigación'],
    ['Programación &amp; Testing','Programación & Testing'],
    ['A &#x1F4DA; &#233; &#39; &quot;','A 📚 é \' "'],
    ['&amp;lt;img src=x onerror=alert(1)&gt;','&lt;img src=x onerror=alert(1)>'],
    ['<script>alert(1)</script><img src=x onerror=alert(1)>','<script>alert(1)</script><img src=x onerror=alert(1)>'],
    ['&lt;svg onload=alert(1)&gt; javascript:alert(1)','<svg onload=alert(1)> javascript:alert(1)'],
  ];
  const quizzes=[
    '<p>No attempts have been made.</p>',
    '<div class="quizattempt"><p>This quiz is currently not available.</p></div>',
    '<div class="quizattempt"><div class="alert">El cuestionario no está disponible en este momento.</div></div>',
    '<div class="quizattempt"><p>This quiz is closed</p></div>',
    '<table class="quizreviewsummary"><tr><th>Estado</th><td>En curso</td></tr></table>',
    '<table class="quizreviewsummary"><tr><th>Estado</th><td>Finalizado</td></tr></table>',
    '<p>No attempts have been made.</p><a href="/mod/quiz/review.php?attempt=5">Revisar</a>',
    '<p>Diseño desconocido</p>',
    '<div class="quizattempt"><p hidden>This quiz is currently not available.</p></div>',
    '<p>No attempts have been made.</p><table class="quizreviewsummary"><tr><th>Estado</th><td>Finalizado</td></tr></table>',
  ];
  const grades=['9,50 / 10,00','',null,'Pending','82.5 / 100','9 / 10 o 8 / 10','<span hidden>10</span>'];
  const feedback=(grade,date='miércoles, 28 de octubre de 2026, 10:39')=>'<div class="feedback"><h3>Comentario</h3>'+
    '<div class="feedbacktable"><table><tr><th>Calificación</th><td>'+grade+'</td></tr>'+
    '<tr><th>Calificado sobre</th><td>'+date+'</td></tr></table></div></div>';
  const formattedVerification=time=>{
    const date=new Date(time), pair=n=>String(n).padStart(2,'0');
    return `Verificado el ${pair(date.getDate())}/${pair(date.getMonth()+1)}/${date.getFullYear()} a las ${pair(date.getHours())}:${pair(date.getMinutes())}`;
  };
  const noSubmission='<div class="submissionstatustable"><table>'+
    '<tr><th>Estado de la entrega</th><td class="submissionstatus">Todavía no se han realizado envíos</td></tr>'+
    '<tr><th>Estado de la calificación</th><td>Sin calificar</td></tr></table></div>';
  const mooveStatus=noSubmission.replace('<table>','<div class="submissionsummarytable"><table class="generaltable">'+
    '<tr><th>Grupo</th><td>Grupo ficticio</td></tr><tr><th>Número del intento</th><td>1</td></tr>')
    .replace('Todavía no se han realizado envíos','No se ha enviado nada en esta tarea')
    .replace('</table>','<tr><th>Tiempo restante</th><td>2 días</td></tr>'+
      '<tr><th>Comentarios de la entrega</th><td><button type="button">Comentarios (0)</button>'+
      '<form action="/comment/comment_ajax.php" method="post"><input name="action" value="add">'+
      '<textarea name="content"></textarea><button type="submit">Guardar comentario</button></form></td></tr></table></div>');
  const returnToCourse='<form method="get" action="/course/view.php"><input type="hidden" name="id" value="7">'+
    '<button type="submit">Volver al curso</button></form>';
  const pageFooter='<footer id="page-footer">Pie del sitio de prueba</footer>';
  const addSubmission='<form action="/mod/assign/view.php" method="get"><input type="hidden" name="id" value="3">'+
    '<input type="hidden" name="action" value="editsubmission"><button type="submit">Agregar entrega</button></form>';
  const submitted=mooveStatus.replace('No se ha enviado nada en esta tarea','Enviado para calificar');
  const editSubmission=addSubmission.replace('Agregar entrega','Editar entrega');
  const disabledEdit=editSubmission.replace('type="submit"','type="submit" disabled');
  const lockedSubmission=submitted.replace('</table>','<tr><th></th><td class="submissionlocked">'+
    'Esta tarea no acepta entregas</td></tr></table>');
  const groupNotice='<div class="alert alert-danger" role="alert">No perteneces a ningún grupo.</div>';
  const groupBlocked=noSubmission.replace('<table>','<table><tr><th>Grupo</th><td>'+groupNotice+'</td></tr>');
  let evaluation=null, evaluationOffline=false, assignBody=null, assignComplete=false;
  const calls=[], other=new Set();
  let passed=0;
  const check=(ok,label)=>{if(!ok)throw Error(label);passed++;};
  const identity=p=>'<script>window.M={cfg:{"userid":'+(other.has(p)?99:42)+'}};</script>';
  const fixtureUser=p=>other.has(p)?99:42;
  await context.route(origin+'/',async route=>{
    if(!other.has(route.request().frame().page()))return route.fallback();
    const response=await route.fetch();
    return route.fulfill({response,body:(await response.text()).replace('"userId":42','"userId":99')});
  });
  await context.route(origin+'/my/',route=>{
    calls.push('session');
    return route.fulfill({body:identity(route.request().frame().page())});
  });
  await context.route(origin+'/lib/ajax/service.php?*',route=>{
    const req=route.request(), [query]=req.postDataJSON();
    if(req.method()!=='POST'||query.methodname!=='core_calendar_get_calendar_monthly_view')throw Error('Operación de calendario inesperada');
    calls.push('calendar');
    const now=new Date(), events=query.args.month===now.getMonth()+1?[...titles.map(t=>t[0]),...quizzes.map((_,i)=>'Quiz '+(i+1))].map((name,i)=>{
      const id=i+1, mod=i<titles.length?'assign':'quiz';
      return {id,name,modulename:mod,eventtype:'due',timesort:Math.floor(now/1000)+86400+id,
        url:origin+'/mod/'+mod+'/view.php?id='+id,course:{id:1,fullname:'Curso ficticio'}};
    }):[];
    return route.fulfill({json:[{data:buildMoodleMonth(query.args.year,query.args.month,events)}]});
  });
  await context.route(origin+'/mod/*/view.php?*',route=>{
    const req=route.request(), p=req.frame().page(), id=Number(req.url().split('id=')[1]);
    if(req.method()!=='GET'||!Number.isInteger(id))throw Error('Operación académica inesperada');
    calls.push(id);
    const mod=id<=titles.length?'assign':'quiz';
    const grade=fixtureUser(p)===99&&id===1?'6 / 10':grades[id-1];
    if(id===3&&evaluationOffline)return route.abort('failed');
    const html=id===3&&assignBody!==null?fixtureUser(p)===99?noSubmission+addSubmission:assignBody:id===3&&evaluation!==null?noSubmission+(fixtureUser(p)===99?'':evaluation):mod==='quiz'?quizzes[id-titles.length-1]:
      '<div class="submissionstatus'+(id===3?'new':'submitted')+'"></div>'+
      (grade?'<div class="feedbacktable"><table><tr><td>Calificación</td><td>'+grade+'</td></tr></table></div>':'');
    return route.fulfill({body:'<body id="page-mod-'+mod+'-view" class="cmid-'+id+'">'+identity(p)+'<main>'+html+'</main>'+
      (id===3&&assignComplete?pageFooter:'')+'</body>'});
  });
  const diag=async(p=page)=>JSON.parse(await p.evaluate(()=>window.fixtureDiagnostic()));
  const idle=(p=page)=>p.waitForFunction(()=>!document.querySelector('[data-refresh]')?.disabled&&
    document.querySelector('.ugr-note')?.textContent.startsWith('Actualización finalizada'));
  const tab=(name,p=page)=>p.getByRole('tab',{name:new RegExp('^'+name)}).click();
  const row=(id,p=page)=>p.locator('.ugr-item').filter({has:p.locator('.ugr-main a[href$="?id='+id+'"]')});
  const grade=(id,p=page)=>row(id,p).locator('.ugr-grade');
  const reread=async id=>{await row(id).locator('[data-reverify]').click();await idle();};
  const cdp=await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  const scriptTime=async()=>((await cdp.send('Performance.getMetrics')).metrics.find(x=>x.name==='ScriptDuration')?.value??0)*1000;
  const first=await scriptTime();
  await page.goto(origin);await idle();
  const d=await diag(), m=JSON.parse(await page.locator('#ugr-panel').getAttribute('data-metrics'));
  const measured={requests:calls.length,checks:d.lastRun.checked,firstContentMs:m.firstContentMs,syncMs:d.lastRun.durationMs,
    loadMs:await page.evaluate(()=>Math.round(performance.now())),scriptMs:Math.round((await scriptTime()-first)*100)/100};
  check(measured.requests===24&&measured.checks===17,'Una sola consulta de cada actividad');
  const beforeWarm=calls.length;
  await page.reload();await idle();
  measured.warmRequests=calls.length-beforeWarm;
  measured.warmChecks=(await diag()).lastRun.checked;
  check(measured.warmRequests===1&&measured.warmChecks===0,'Caché vigente reutilizada');
  if(baseline)return {passed,measured};

  const personalize=page.locator('[data-personalize]'), position=page.locator('[data-position]');
  await tab('Entregadas');
  check(await position.inputValue()==='hidden'&&!(await row(1).locator('.ugr-source').textContent()).includes('Verificado el')&&
    await grade(1).isVisible(),'Una instalación nueva oculta fechas y conserva la calificación');
  await personalize.click();
  await openDeveloper();
    await position.selectOption('top');
  await personalize.click();
  await tab('Sin verificar');
  for(const [id,label] of [[8,'No iniciado'],[9,'Participación sin confirmar · El cuestionario todavía no está disponible'],[10,'Participación sin confirmar · El cuestionario todavía no está disponible'],[11,'Participación sin confirmar · El cuestionario todavía no está disponible'],
    [14,'Sin verificar'],[15,'Sin verificar'],[16,'Sin verificar']]){
    check((await row(id).locator('.ugr-source').textContent()).startsWith(label),'Clasificación de quiz '+id);
  }
  check(d.lastRun.recognizedAbsences.quiz_unavailable===3&&d.lastRun.recognizedAbsences.quiz_no_attempts===1&&
    d.activeFailures.length===3&&d.activeFailures.every(f=>f.code==='SELECTOR_MISSING'),'Solo las estructuras ambiguas conservan errores');
  quizzes[1]='<table class="quizreviewsummary"><tr><th>Estado</th><td>Finalizado</td></tr></table>';
  const priorQuiz=calls.length;
  await reread(9);await tab('Entregadas');
  check(calls.length-priorQuiz===1&&await row(9).count()===1,'Reverificar un quiz bloqueado descubre un intento finalizado');
  check(await row(13).count()===1&&await row(17).count()===1&&await row(12).count()===0,'Finalizados prevalecen y en curso no se entrega');
  for(let id=1;id<=titles.length;id++){
    if(id===3)await tab('Próximas');
    else if(id===4)await tab('Entregadas');
    const link=row(id).locator('.ugr-main a');
    check(await link.textContent()===titles[id-1][1]&&await link.locator('*').count()===0&&
      await link.getAttribute('href')===origin+'/mod/assign/view.php?id='+id,'Título de texto plano '+id);
  }
  check(await grade(1).textContent()==='Calificación: 9,50 / 10,00'&&await grade(5).textContent()==='Calificación: 82.5 / 100','Escalas con coma y punto preservadas');
  check(await grade(2).count()===0&&await grade(4).count()===0&&await grade(6).count()===0&&await grade(7).count()===0,'Sin nota, pendiente, ambigua u oculta');
  await tab('Próximas');
  await row(3).locator('[data-toggle]').click();
  await tab('Entregadas');
  check(await row(3).count()===1&&await grade(3).count()===0,'Marca manual no crea una nota');
  grades[0]='8 / 10';
  const priorGrade=calls.length;
  await reread(1);
  check(await grade(1).textContent()==='Calificación: 8 / 10'&&calls.length===priorGrade+1,'La nota modificada se actualiza en la misma consulta');
  const second=await context.newPage();
  other.add(second);await second.goto(origin);await idle(second);await tab('Entregadas',second);
  check(await grade(1,second).textContent()==='Calificación: 6 / 10'&&await grade(1).textContent()==='Calificación: 8 / 10','Notas separadas por cuenta');
  await second.close();
  grades[0]='<script type="text/plain">10</script>';
  await reread(1);
  check(await grade(1).count()===0&&!JSON.stringify(await diag()).includes('8 / 10'),'Una nota retirada desaparece aunque quede texto invisible');
  const assignmentAvailability=await page.evaluate(({origin,groupBlocked,groupNotice,noSubmission,mooveStatus,returnToCourse})=>{
    const read=(html,cmid='3')=>UGCore.recognize(new DOMParser().parseFromString(
      '<body id="page-mod-assign-view" class="cmid-3"><script>M.cfg={"userid":42};</script><main>'+html+'</main></body>',
      'text/html'),'assign','42',origin,cmid,null,true);
    const status='<tr><th>Submission status</th><td>Nothing has been submitted for this assignment</td></tr>';
    const table=(group='')=>'<div class="submissionstatustable"><table>'+group+status+'</table></div>';
    const blocked=table('<tr><th>Group</th><td><div class="alert alert-danger">Not a member of any group</div></td></tr>');
    const add='<form action="/mod/assign/view.php" method="get"><input type="hidden" name="id" value="3">'+
      '<input type="hidden" name="action" value="editsubmission"><button type="submit">Add submission</button></form>';
    const cases=[
      [blocked,'group_blocked'],[table()+add,'add_submission'],[table(),'no_submission_option'],
      [table()+add.replace('type="submit"','type="submit" disabled'),undefined],
      [table()+add.replace('value="3"','value="4"'),undefined],
      [blocked+add,'group_blocked'],
      [table()+'<div class="intro">'+add+'</div>','no_submission_option'],
      [groupBlocked,'group_blocked'],
      [noSubmission.replace('</table></div>','</table><div class="alert alert-danger" role="alert">'+
        'Esta tarea requiere entrega por grupos. Usted no es miempro de ningún grupo, así que no puede realizar entregas. '+
        'Por favor, contacte con su profesor para que le agregue a un grupo.<button type="button" data-bs-dismiss="alert" aria-label="Cerrar">×</button></div></div>'),'group_blocked'],
      [noSubmission.replace('</table></div>','</table><div class="alert alert-danger" role="alert">'+
        'Esta tarea requiere envío en grupos. Usted no es miembro de ningún grupo, por lo que no puede crear un envío '+
        'Por favor, póngase en contacto con su profesor para ser añadido a un grupo.</div></div>'),'group_blocked'],
      [noSubmission+groupNotice,undefined],
      [groupBlocked.replace('role="alert"','role="alert" hidden'),'no_submission_option'],
      [groupBlocked.replace('No perteneces a ningún grupo.','Se requiere un grupo.'),undefined],
      [groupBlocked,undefined,'4'],
      [noSubmission.replace('Todavía no se han realizado envíos','No se ha enviado nada en esta tarea'),'no_submission_option'],
      [mooveStatus,'no_submission_option'],
      [mooveStatus+returnToCourse,'no_submission_option'],
      [mooveStatus.replace('<td>Grupo ficticio','<td class="teamname">Grupo ficticio')+returnToCourse,'no_submission_option'],
      [mooveStatus+add,'add_submission'],
      [mooveStatus+add.replace('value="3"','value="4"'),undefined],
      [mooveStatus.replace('<table class="generaltable">','<table class="generaltable" aria-busy="true">'),undefined]
    ];
    return cases.map(([html,expected,cmid])=>{
      const value=read(html,cmid);
      return {ok:value.done===false&&value.assignAvailability===expected,diagnostic:value.assignGroup};
    });
  },{origin,groupBlocked,groupNotice,noSubmission,mooveStatus,returnToCourse});
  for(const [i,{ok,diagnostic}] of assignmentAvailability.entries())check(ok,'Disponibilidad de tareas '+(i+1)+' '+JSON.stringify(diagnostic));
  const editLink='<a class="btn" href="/mod/assign/view.php?action=editsubmission&amp;id=3">Edit submission</a>';
  const editCases=[
    ['formulario GET',submitted+editSubmission,'edit_submission'],
    ['enlace a la misma tarea',submitted+editLink,'edit_submission'],
    ['control deshabilitado',submitted+disabledEdit,'no_edit_submission'],
    ['enlace deshabilitado',submitted+editLink.replace('class="btn"','class="btn" aria-disabled="true"'),'no_edit_submission'],
    ['bloqueo oficial de Moodle',lockedSubmission,'no_edit_submission'],
    ['bloqueo y control contradictorios',lockedSubmission+editSubmission],
    ['acciones contradictorias',submitted+editSubmission+disabledEdit],
    ['control ausente y vencimiento pasado',submitted.replace('2 días','La tarea está retrasada por 2 días')+returnToCourse],
    ['control oculto',submitted+'<div hidden>'+editSubmission+'</div>'],
    ['control de otra tarea',submitted+editSubmission.replace('value="3"','value="4"')],
    ['identidad de módulo distinta',submitted+editSubmission,undefined,'4'],
    ['enlace a otro módulo',submitted+editLink.replace('/mod/assign/','/mod/quiz/')],
    ['enlace con parámetro duplicado',submitted+editLink.replace('id=3','id=3&amp;id=3')],
    ['ruta de edición de otra persona',submitted+editLink.replace('id=3','id=3&amp;userid=99')],
    ['formulario POST',submitted+editSubmission.replace('method="get"','method="post"')],
    ['control con destino sobrescrito',submitted+editSubmission.replace('type="submit"','type="submit" formaction="/course/view.php"')],
    ['control en comentarios',submitted.replace('Comentarios (0)','Editar entrega')],
    ['control en instrucciones',submitted+'<div class="activity-description">'+editSubmission+'</div>'],
    ['aviso fuera del resumen',submitted+'<div class="submissionlocked">Esta tarea no acepta entregas</div>'],
    ['aviso oculto',lockedSubmission.replace('class="submissionlocked"','class="submissionlocked" hidden')],
    ['estado oficial fuera del resumen','<span class="submissionstatussubmitted">Enviado para calificar</span>'+editSubmission],
    ['cuenta distinta',submitted+editSubmission,undefined,'3','99','ACCOUNT_CHANGED'],
    ['vista completa sin control',submitted+returnToCourse,'no_edit_option','3','42',null,pageFooter],
    ['vista completa con plazo pasado',submitted.replace('2 días','La tarea está retrasada por 2 días'),'no_edit_option','3','42',null,pageFooter],
    ['marcador de carga pendiente',submitted+'<div aria-busy="true"></div>',undefined,'3','42',null,pageFooter],
    ['botón de edición oculto',submitted+editSubmission.replace('<form','<form hidden'),undefined,'3','42',null,pageFooter],
    ['acción de edición con etiqueta ambigua',submitted+editLink.replace('Edit submission','Modificar'),undefined,'3','42',null,pageFooter],
    ['control contradictorio en vista completa',submitted+addSubmission,undefined,'3','42',null,pageFooter],
    ['clase de envío sin texto oficial',submitted.replace('Enviado para calificar','Estado de prueba').replace('class="submissionstatus"','class="submissionstatussubmitted"'),undefined,'3','42',null,pageFooter],
  ];
  const editResults=await page.evaluate(({origin,editCases})=>editCases.map(([name,html,expected,cmid='3',user='42',error,footer=''])=>{
    const dom=new DOMParser().parseFromString(
      '<body id="page-mod-assign-view" class="cmid-3"><script>M.cfg={"userid":42};</script><main>'+html+'</main>'+footer+'</body>','text/html');
    try{
      const actual=UGCore.recognize(dom,'assign',user,origin,cmid);
      return [name,!error&&actual.done===true&&actual.assignAvailability===expected,actual.assignAvailability];
    }catch(e){return [name,e.code===error,e.code];}
  }),{origin,editCases});
  for(const [name,ok,result] of editResults)check(ok,'Edición de tareas: '+name+' ('+result+')');
  const gradeCases={
    zero:{body:feedback('0,00/10,00'),grade:'0,00/10,00'},
    maxOnly:{body:feedback('10',''),error:'STATE_UNKNOWN'},
    noGrade:{body:feedback('—')},
    instructions:{body:'<div class="intro">'+feedback('9/10')+'</div>'},
    hidden:{body:'<div hidden>'+feedback('9/10')+'</div>'},
    ambiguous:{body:feedback('9/10')+feedback('8/10'),error:'STATE_UNKNOWN'},
    wrongModule:{body:feedback('9/10'),cmid:'4',error:'VIEW_MISMATCH'},
    wrongAccount:{body:feedback('9/10'),user:'99',error:'ACCOUNT_CHANGED'},
    contradictory:{body:feedback('9/10')+'<div class="submissionstatussubmitted"></div>',error:'STATE_UNKNOWN'},
  };
  const parsed=await page.evaluate(({gradeCases,origin,noSubmission})=>Object.entries(gradeCases).map(([name,test])=>{
    const html='<body id="page-mod-assign-view" class="cmid-3"><script>M.cfg={"userid":42};</script>'+
      '<main>'+noSubmission+test.body+'</main></body>';
    try{
      const state=UGCore.recognize(new DOMParser().parseFromString(html,'text/html'),'assign',test.user||'42',origin,test.cmid||'3');
      return [name,!test.error&&state.done===false&&state.evaluationGrade===test.grade];
    }catch(e){return [name,e.code===test.error];}
  }),{gradeCases,origin,noSubmission});
  for(const [name,ok] of parsed)check(ok,'Evidencia estructural: '+name);

  await row(3).locator('[data-manual-choice]').selectOption('');
  await tab('Próximas');
  await row(3).waitFor();
  evaluation=feedback('9,00 / 10,00');
  const priorEvaluation=calls.length;
  await reread(3);
  await tab('Entregadas');
  check(await row(3).count()===0,'La calificación sin envío no atribuye entrega en Entregadas');
  await tab('Próximas');
  check((await row(3).locator('.ugr-source').textContent()).startsWith('Calificada por Moodle · No se registra una entrega · Verificado el ')&&
    await grade(3).textContent()==='Calificación: 9,00 / 10,00'&&calls.length===priorEvaluation+1,'Evaluación sin envío en Próximas con una sola lectura');
  const evalDiag=await diag();
  check(evalDiag.effective.gradedWithoutSubmission===1&&evalDiag.effective.completed.gradedWithoutSubmission===0,
    'Contador independiente de evaluadas sin envío y campo obsoleto en 0');
  const evalSelect=row(3).locator('[data-manual-choice]');
  check(await evalSelect.count()===1&&await evalSelect.inputValue()===''&&
    await evalSelect.locator('option:disabled').count()===0,'Evaluación sin envío muestra selector Realización completo y desbloqueado');
  await page.waitForFunction(()=>{
    const history=JSON.parse(localStorage.fixture)['ugr2:'+location.origin+':42:history'];
    const state=history?.changes.filter(change=>change.type==='auto'&&change.key==='assign:3').at(-1)?.value;
    return state?.done===false&&state?.evaluationGrade==='9,00 / 10,00';
  });
  await page.reload();await idle();await tab('Próximas');
  check(await grade(3).textContent()==='Calificación: 9,00 / 10,00'&&await evalSelect.count()===1,'Evaluación y selector persistentes al recargar');
  const realClock=await page.evaluateHandle(()=>Date.now);
  await page.evaluate(now=>{Date.now=()=>now()+14*86400000;},realClock);
  await tab('Atrasadas');
  check((await grade(3).textContent()).startsWith('Última calificación confirmada')&&(await grade(3).textContent()).endsWith('9,00 / 10,00'),'El TTL conserva y etiqueta la nota histórica');
  await page.evaluate(now=>{Date.now=now;},realClock);
  await tab('Próximas');
  check(await evalSelect.count()===1&&await grade(3).count()===1,'La evaluación verificada conserva su nota y habilita la declaración manual');
  await page.waitForFunction(()=>[...document.querySelectorAll('.ugr-source')].some(el=>el.textContent.startsWith('Calificada por Moodle · No se registra una entrega · Verificado el ')));
  await idle();
  const evaluationAccount=await context.newPage();
  other.add(evaluationAccount);await evaluationAccount.goto(origin);await idle(evaluationAccount);await tab('Próximas',evaluationAccount);
  const isolatedStorage=await evaluationAccount.evaluate(()=>JSON.parse(localStorage.fixture||'{}'));
  const account99Changes=isolatedStorage['ugr2:'+origin+':99:history']?.changes??[];
  const account42Changes=isolatedStorage['ugr2:'+origin+':42:history']?.changes??[];
  check(await row(3,evaluationAccount).count()===1&&await grade(3,evaluationAccount).count()===0&&
    !account99Changes.some(c=>c.type==='auto'&&c.key==='assign:3'&&c.value?.evaluationGrade)&&
    account42Changes.some(c=>c.type==='auto'&&c.key==='assign:3'&&c.value?.evaluationGrade==='9,00 / 10,00'),
    'La evaluación no cruza cuentas y la actividad sí existe en la cuenta 99');
  await evaluationAccount.close();
  evaluationOffline=true;
  await reread(3);await tab('Sin verificar');
  check(await grade(3).count()===1&&(await grade(3).textContent()).startsWith('Última calificación confirmada')&&
    (await row(3).locator('.ugr-source').textContent()).startsWith('Sin verificar · Comprobación pendiente · Última comprobación: calificada por Moodle sin entrega registrada · Verificado el ')&&
    (await diag()).activeFailures.some(f=>f.code==='NETWORK'),'El error de red conserva la evaluación y distingue la última comprobación');
  evaluationOffline=false;
  evaluation=feedback('0,00/10,00');
  await reread(3);await tab('Próximas');
  check(await grade(3).textContent()==='Calificación: 0,00/10,00','Una consulta válida sustituye la nota en Próximas');
  const beforeEvalManual=calls.length;
  await evalSelect.selectOption('no');
  await tab('Pendientes');
  check(await row(3).count()===1&&await grade(3).textContent()==='Calificación: 0,00/10,00'&&
    (await row(3).locator('.ugr-source').textContent()).startsWith('Declarada como no realizada · Declaración del estudiante · Calificada por Moodle sin entrega registrada · Verificado el ')&&
    !(await row(3).locator('.ugr-source').textContent()).includes('contrario'),'Declaración negativa con calificación 0/10 sin contradicción');
  await tab('Entregadas');
  check(await row(3).count()===0,'Declaración negativa con calificación no entra en Entregadas');
  await tab('Próximas');
  await evalSelect.selectOption('yes');
  await tab('Entregadas');
  const manualEvalDiag=await diag();
  check(await row(3).count()===1&&await grade(3).textContent()==='Calificación: 0,00/10,00'&&
    (await row(3).locator('.ugr-source').textContent()).startsWith('Declarada como realizada · Declaración del estudiante · Calificada por Moodle sin entrega registrada · Verificado el ')&&
    manualEvalDiag.effective.gradedWithoutSubmission===1&&manualEvalDiag.effective.completed.manual===1&&
    manualEvalDiag.effective.completed.gradedWithoutSubmission===0,'Declaración positiva con calificación cuenta solo como manual y conserva la nota');
  check(calls.length===beforeEvalManual,'Alternar declaraciones con evaluación no genera peticiones HTTP');
  await evalSelect.selectOption('');
  await tab('Próximas');
  await row(3).waitFor();
  evaluation='';
  await reread(3);await tab('Próximas');
  check(await row(3).count()===1&&await grade(3).count()===0,'Una ausencia válida de evaluación retira la nota');
  const label=()=>row(3).locator('.ugr-source').textContent();
  const due=await row(3).locator('.ugr-when > div').first().textContent();
  assignBody='<header id="page-header"><div data-region="activity-dates">'+
    '<div><span class="date-item-label">Apertura:</span> 12/02/2099 10:00</div>'+
    '<div><span class="date-item-label">Cierre:</span> 13/02/2099 10:00</div></div></header>'+mooveStatus+returnToCourse;
  const beforeNoOption=calls.length;
  await reread(3);
  const assignmentStamp=()=>page.evaluate(()=>JSON.parse(localStorage.fixture)['ugr2:'+location.origin+':42:verification'].records['assign:3'].t);
  const verifiedAt=formattedVerification(await assignmentStamp());
  const noOptionLabel='No entregada según Moodle · No aparece la opción para entregar · '+verifiedAt;
  check(await label()===noOptionLabel&&calls.length===beforeNoOption+1,'Apertura futura sin botón y sello exacto en una sola lectura');
  await page.reload();await idle();await tab('Próximas');
  check(await label()===noOptionLabel&&await row(3).locator('.ugr-when > div').first().textContent()===due,
    'La etiqueta, el sello y el vencimiento se conservan al recargar');
  const availabilityAccount=await context.newPage();
  other.add(availabilityAccount);await availabilityAccount.goto(origin);await idle(availabilityAccount);
  await tab('Próximas',availabilityAccount);
  await row(3,availabilityAccount).locator('[data-reverify]').click();await idle(availabilityAccount);
  check((await row(3,availabilityAccount).locator('.ugr-source').textContent()).startsWith('No entregada según Moodle · Puedes agregar una entrega')&&
    await label()===noOptionLabel,'La disponibilidad de la misma tarea se aísla por cuenta');
  await availabilityAccount.close();
  const futureTask=assignBody;
  assignBody=futureTask+addSubmission;
  await reread(3);
  check((await label()).startsWith('No entregada según Moodle · Puedes agregar una entrega'),
    'Un control válido prevalece aunque la apertura del encabezado sea futura');
  assignBody=futureTask;
  await reread(3);
  evaluationOffline=true;
  await reread(3);await tab('Sin verificar');
  check(await label()==='Sin verificar · Comprobación pendiente'&&
    (await diag()).activeFailures.some(f=>f.code==='NETWORK'&&f.recovery==='deferred')&&
    (await page.locator('.ugr-note[role="status"]').textContent()).includes('Hay comprobaciones pendientes.'),
    'Un error de lectura conserva el tratamiento conservador');
  evaluationOffline=false;
  assignBody=groupBlocked+addSubmission;
  const beforeBlocked=calls.length;
  await reread(3);await tab('Próximas');
  check((await label()).startsWith('No entregada según Moodle · Necesitas pertenecer a un grupo')&&calls.length===beforeBlocked+1,
    'El aviso oficial en español prevalece y llega a la etiqueta con una sola lectura');
  const blockedRun=(await diag()).lastRun;
  check(JSON.stringify(blockedRun.assignGroup)===JSON.stringify({view:'view',hasMain:true,moduleMatches:true,eligible:true,hasStatusTable:true,
    groupNotice:'short',state:'no_submission',result:'group_blocked'})&&blockedRun.mode==='one',
    'Diagnóstico individual limitado a señales enumeradas y booleanos');
  check(!await page.evaluate(()=>localStorage.fixture.includes('"assignGroup"')),'El diagnóstico individual no se guarda');
  await page.reload();await idle();await tab('Pendientes');
  check((await label()).startsWith('No entregada según Moodle · Necesitas pertenecer a un grupo')&&(await diag()).lastRun.checked===0&&!(await diag()).lastRun.assignGroup,
    'La tarea sigue pendiente y el indicador sobrevive a la recarga desde caché');
  assignBody=noSubmission+addSubmission;
  await reread(3);
  check((await label()).startsWith('No entregada según Moodle · Puedes agregar una entrega'),
    'La lectura válida reemplaza el bloqueo por disponibilidad de la misma tarea');
  const taskManual=row(3).locator('[data-manual-choice]');
  check(await taskManual.count()===0&&await row(3).locator('[data-toggle]').count()===1,
    'Una tarea que admite entrega conserva el acceso manual existente');
  const manualReads=calls.length;
  await row(3).getByRole('button',{name:'Declarar que entregué la tarea'}).press('Enter');await tab('Entregadas');
  check(await taskManual.getByRole('option',{name:'La entregué',exact:true}).count()===1,'Opciones apropiadas para tarea');
  check((await label()).startsWith('Declarada como realizada · Declaración del estudiante · Moodle no registra entrega · Verificado el '),
    'Una declaración positiva con evidencia negativa explícita muestra discrepancia y fecha de comprobación');
  await personalize.click();await openDeveloper();await position.selectOption('hidden');await personalize.click();
  check(await label()==='Declarada como realizada · Declaración del estudiante · Moodle no registra entrega',
    'Ocultar estado omite la fecha de verificación pero conserva la discrepancia');
  await personalize.click();await openDeveloper();await position.selectOption('top');await personalize.click();
  evaluationOffline=true;
  await reread(3);
  check((await label()).startsWith('Declarada como realizada · Declaración del estudiante · Última comprobación: Moodle no registró entrega · Pendiente de volver a comprobar · Verificado el '),
    'Un fallo posterior distingue la última evidencia negativa conservada');
  evaluationOffline=false;
  await reread(3);
  await taskManual.selectOption('no');await tab('Pendientes');
  check(await label()==='Declarada como no realizada · Declaración del estudiante','Declaración negativa de tarea');
  await taskManual.selectOption('');
  // La declaración se guarda bajo Web Lock antes de volver a renderizar la fila.
  await row(3).locator('.ugr-source').filter({hasText:'No entregada según Moodle · Puedes agregar una entrega'}).waitFor();
  check((await label()).startsWith('No entregada según Moodle · Puedes agregar una entrega')&&calls.length===manualReads+2,
    'Retirar una declaración restaura disponibilidad sin lecturas nuevas');
  assignBody=groupBlocked+feedback('8 / 10');
  await reread(3);await tab('Próximas');
  check((await label()).startsWith('Calificada por Moodle · No se registra una entrega · Necesitas pertenecer a un grupo · Verificado el ')&&await grade(3).textContent()==='Calificación: 8 / 10',
    'La evaluación sin envío conserva nota, clasificación en Próximas y aviso de bloqueo');
  assignBody=groupBlocked.replace('Todavía no se han realizado envíos','Enviado para calificar')+addSubmission;
  await reread(3);await tab('Entregadas');
  check((await label()).startsWith('Entregada según Moodle · ')&&!(await label()).includes('Bloqueada'),
    'La entrega confirmada conserva prioridad sin deducir edición a partir de un control de alta');
  const gradeReport=feedback('8 / 10');
  const verifyEditing=async(body,expected)=>{
    const before=calls.length;
    assignBody=body+gradeReport;
    await reread(3);
    const actual=await label(), stamp=formattedVerification(await assignmentStamp());
    const gradeLabel=await grade(3).textContent();
    check(actual===expected+' · '+stamp&&calls.length===before+1&&calls.at(-1)===3&&
      gradeLabel==='Calificación: 8 / 10','Nota, sello y lectura única: '+JSON.stringify({actual,stamp,gradeLabel,reads:calls.slice(before)}));
    return actual;
  };
  const editable=await verifyEditing(submitted+editSubmission,'Entregada según Moodle · Puedes editar tu entrega');
  const editStamp=await assignmentStamp();
  await page.reload();await idle();await tab('Entregadas');
  check(await label()===editable&&await assignmentStamp()===editStamp&&(await diag()).lastRun.checked===0&&
    await grade(3).textContent()==='Calificación: 8 / 10','Edición, calificación y fecha sobreviven a la recarga desde almacenamiento');
  await verifyEditing(lockedSubmission,'Entregada según Moodle · No puedes editar tu entrega');
  await verifyEditing(submitted+returnToCourse,'Entregada según Moodle');
  assignComplete=true;
  const noEdit=await verifyEditing(submitted+returnToCourse,'Entregada según Moodle · No aparece la opción para editar');
  await page.reload();await idle();await tab('Entregadas');
  check(await label()===noEdit,'La ausencia de opción se conserva al recargar');
  const lastLabel=await verifyEditing(submitted+editSubmission,'Entregada según Moodle · Puedes editar tu entrega');
  const readsBeforeLayout=calls.length;
  await page.locator('[data-personalize]').click();
  for(const mode of ['tabs','custom']){
    await page.locator('[data-mode]').selectOption(mode);
    if(mode==='tabs')await tab('Entregadas');
    else {
      const categories=page.locator('[data-quick-filter="categories"]');
      await categories.click();
      await page.locator('[data-category][value="entregadas"]').check();
      await page.locator('[data-category][value="proximas"]').uncheck();
      await categories.click();
    }
    for(const [width,theme] of [[320,'light'],[360,'dark'],[960,'auto']]){
      await page.setViewportSize({width,height:800});
      await page.locator('[data-appearance]').selectOption(theme);
      check(await label()===lastLabel&&await row(3).evaluate(el=>{
        const source=el.querySelector('.ugr-source');
        const relation=el.querySelector('.ugr-rel');
        return el.scrollWidth<=el.clientWidth&&source.scrollWidth<=source.clientWidth&&
          el.getBoundingClientRect().right<=innerWidth+1&&relation.textContent==='Calificación: 8 / 10';
      }),`Estado, fecha y nota sin duplicación ni desbordamiento a ${width} px · ${mode} · ${theme}`);
    }
    const beforePosition=calls.length;
    const dateInRow=lastLabel.split(' · ').at(-1);
    for(const value of ['hidden','bottom','top']){
      await openDeveloper();
    await position.selectOption(value);
      check(await label()===(value==='hidden'?lastLabel.slice(0,-dateInRow.length-3):lastLabel)&&
        await grade(3).textContent()==='Calificación: 8 / 10'&&
        (await row(3).locator('.ugr-when > div').first().textContent())===due,
        'La posición cambia solo la fecha de comprobación · '+mode+' · '+value);
    }
    check(calls.length===beforePosition,'Cambiar ubicación no hace consultas · '+mode);
  }
  await openDeveloper();
    await position.selectOption('hidden');
  await page.locator('[data-open-diagnostic]').click();
  await page.locator('[data-diagnostic-dates] > summary').click();
  await page.waitForFunction(name=>document.querySelector('[data-dates-list]').textContent.includes(name),titles[2][1]);
  check(await position.inputValue()==='hidden'&&
    (await page.locator('[data-dates-list]').textContent()).includes(lastLabel.split(' · ').at(-1))&&
    !(await label()).includes('Verificado el'),'Diagnóstico conserva la fecha con el estado oculto');
  await page.locator('[data-diagnostic-dates] > summary').click();
  await page.waitForFunction(()=>!document.querySelector('[data-dates-list]').textContent,{},{timeout:3000});
  check(await page.locator('[data-dates-list]').textContent()==='','Al cerrar las fechas no quedan nombres ni fechas en el contenido oculto');
  check(calls.length===readsBeforeLayout,'Cambiar vistas, anchos y temas no añade solicitudes');
  await page.waitForFunction(()=>JSON.parse(localStorage.fixture)['ugr2:'+location.origin+':42:presentation']?.position==='hidden');
  await page.reload();await idle();
  check(await position.inputValue()==='hidden'&&!(await label()).includes('Verificado el'),'Oculto se conserva después de recargar');

  // P1e-B: matriz de discrepancias en quiz, exclusiones conservadoras, retiradas, fechas y marcas heredadas.
  await page.locator('[data-personalize]').click();
  await page.locator('[data-mode]').selectOption('tabs');
  await page.locator('[data-personalize]').click();
  await tab('Sin verificar');
  const beforeQuizManual=calls.length;
  for(const qid of [8,10,14]){
    await row(qid).locator('[data-toggle]').click();
    await row(qid).waitFor({state:'detached'});
  }
  await tab('Próximas');
  await row(12).locator('[data-toggle]').click();
  await row(12).waitFor({state:'detached'});
  await tab('Entregadas');
  check(await row(8).locator('.ugr-source').textContent()==='Declarada como realizada · Declaración del estudiante · Moodle no registra intentos',
    'Quiz sin intentos muestra discrepancia ante declaración positiva');
  check(await row(12).locator('.ugr-source').textContent()==='Declarada como realizada · Declaración del estudiante · Moodle no registra un intento finalizado',
    'Quiz en curso muestra discrepancia sin afirmar intento finalizado');
  check(await row(10).locator('.ugr-source').textContent()==='Declarada como realizada · Declaración del estudiante',
    'Quiz no disponible no genera falsa discrepancia');
  check(await row(14).locator('.ugr-source').textContent()==='Declarada como realizada · Declaración del estudiante · No se pudo comprobar. Puedes volver a intentarlo',
    'Fallo estructural sin evidencia negativa previa no genera falsa discrepancia');
  check(calls.length===beforeQuizManual,'Declaraciones manuales sobre quiz no generan peticiones HTTP');
  quizzes[4]='<table class="quizreviewsummary"><tr><th>Estado</th><td>Finalizado</td></tr></table>';
  await reread(12);
  check(await row(12).locator('.ugr-source').textContent()==='Cuestionario finalizado según Moodle',
    'Reverificar resuelve la discrepancia cuando Moodle confirma finalización');

  // Escenario sintético en almacenamiento local: retiradas, vencidas, próximas, sin fecha, heredadas, exclusiones y P1d-A.
  // A fresh verification stamp must be backed by the same acquisition in the stored month.
  const matrixNow=Date.now();
  await page.evaluate(({origin,matrixNow})=>{
    const prefix='ugr2:'+origin+':42:', dueSec=d=>Math.floor((matrixNow+d*86400000)/1000), syncedAt=matrixNow-120000;
    const make=(id,mod,name,due)=>({id:String(id),cmid:String(id),mod,name,due,courseId:1,course:'Curso P1e-B',
      url:origin+'/mod/'+mod+'/view.php?id='+id,synced:syncedAt});
    const items=[
      make(101,'assign','Retirada calificada sin marca',dueSec(-5)),
      make(102,'assign','Retirada calificada positiva',dueSec(-5)),
      make(103,'assign','Retirada calificada negativa',dueSec(-5)),
      make(104,'assign','Vencida calificada 0/10',dueSec(-3)),
      make(105,'assign','Sin fecha calificada 9/10',null),
      make(106,'assign','Calificada con marca heredada false',dueSec(2)),
      make(107,'assign','No entregada con marca heredada true',dueSec(2)),
      make(108,'quiz','Quiz no abierto aun',dueSec(4)),
      make(109,'quiz','Quiz programado',dueSec(4)),
      make(110,'quiz','Quiz cerrado opaco',dueSec(-2)),
      {id:'111',cmid:'111',mod:'feedback',name:'Encuesta cerrada',courseId:1,course:'Curso P1e-B',
        url:origin+'/mod/feedback/view.php?id=111',due:dueSec(-2),openAt:null,closeAt:dueSec(-2)*1000,synced:syncedAt},
      make(112,'forum','Foro manual positivo',dueSec(2)),
      make(113,'forum','Foro historico marca false',dueSec(-2)),
      make(114,'assign','Proxima del segundo parcial',dueSec(10))
    ];
    const activeIds=['104','105','106','107','108','109','110','111','112','113','114'];
    const auto={
      'assign:101':{done:false,source:'moodle',t:matrixNow-60000,evaluationGrade:'8,50 / 10,00'},
      'assign:102':{done:false,source:'moodle',t:matrixNow-60000,evaluationGrade:'9,00 / 10,00'},
      'assign:103':{done:false,source:'moodle',t:matrixNow-60000,evaluationGrade:'0,00 / 10,00'},
      'assign:104':{done:false,source:'moodle',t:matrixNow-60000,evaluationGrade:'0 / 10'},
      'assign:105':{done:false,source:'moodle',t:matrixNow-60000,evaluationGrade:'9 / 10'},
      'assign:106':{done:false,source:'moodle',t:matrixNow-60000,evaluationGrade:'7 / 10'},
      'assign:107':{done:false,source:'moodle',t:matrixNow-60000},
      'assign:114':{done:false,source:'moodle',t:matrixNow-60000},
      'quiz:108':{done:false,source:'moodle',t:matrixNow-60000,absence:'quiz_not_yet_open',quizOpenAt:matrixNow+3600000},
      'quiz:109':{done:false,source:'moodle',t:matrixNow-60000,absence:'quiz_scheduled',quizOpenAt:matrixNow+3600000},
      'quiz:110':{done:false,source:'moodle',t:matrixNow-60000,absence:'quiz_closed_unknown'},
      'feedback:111':{done:false,source:'moodle',t:matrixNow-60000,feedbackState:'closed'},
      'forum:113':{done:true,source:'heuristic',t:matrixNow-60000}
    };
    const records=Object.fromEntries(Object.entries(auto).filter(([k])=>!k.startsWith('forum:')).map(([k,v])=>[k,{t:v.t,stateAt:v.t,closedAt:null}]));
    const windowMonths=UGCore.calendarMonths(matrixNow), currentKey=windowMonths[3].key;
    const months={}, calendar={};
    for(const m of windowMonths){
      months[m.key]={t:syncedAt,items:[]};
      calendar[m.key]=syncedAt;
    }
    const store={
      [prefix+'cache']:{schema:2,updated:syncedAt,months,auto},
      [prefix+'manual:assign:106']:{done:false,t:matrixNow-60000},
      [prefix+'manual:assign:107']:{done:true,t:matrixNow-60000},
      [prefix+'manual:forum:113']:{done:false,t:matrixNow-60000},
      [prefix+'history']:{schema:1,changes:[
        {type:'month',key:currentKey,value:{t:syncedAt,items,activeIds}},
        {type:'manual',key:'assign:102',value:{participation:'yes',done:true,t:matrixNow-30000}},
        {type:'manual',key:'assign:103',value:{participation:'no',done:false,t:matrixNow-30000}},
        {type:'manual',key:'quiz:108',value:{participation:'yes',done:true,t:matrixNow-30000}},
        {type:'manual',key:'quiz:109',value:{participation:'yes',done:true,t:matrixNow-30000}},
        {type:'manual',key:'quiz:110',value:{participation:'yes',done:true,t:matrixNow-30000}},
        {type:'manual',key:'feedback:111',value:{participation:'yes',done:true,t:matrixNow-30000}},
        {type:'manual',key:'forum:112',value:{participation:'yes',done:true,t:matrixNow-30000}}
      ]},
      [prefix+'verification']:{schema:1,records,calendar,exhaustiveAt:0},
      [prefix+'presentation']:{schema:1,position:'hidden',mode:'tabs',autoRefreshMinutes:0,
        secondTermStart:new Date(matrixNow-86400000).toISOString().slice(0,10),termFocus:'p2'}
    };
    localStorage.fixture=JSON.stringify(store);
  },{origin,matrixNow});
  await page.route(origin+'/lib/ajax/service.php?*',route=>{
    const [query]=route.request().postDataJSON();
    calls.push('calendar-matrix');
    return route.fulfill({json:[{data:buildMoodleMonth(query.args.year,query.args.month,[])}]});
  });
  // Negative control: only the current month has an unbacked stamp.
  const aligned=await page.evaluate(()=>{
    const saved=localStorage.fixture, data=JSON.parse(saved), prefix='ugr2:'+location.origin+':42:';
    const month=data[prefix+'history'].changes[0].key;
    data[prefix+'verification'].calendar[month]+=120000;
    localStorage.fixture=JSON.stringify(data);
    return saved;
  });
  const matrixReads=()=>calls.filter(x=>x==='calendar-matrix').length;
  await page.reload();await idle();
  check(matrixReads()===1&&await page.evaluate(()=>{
    const prefix='ugr2:'+location.origin+':42:',data=JSON.parse(localStorage.fixture);
    const changes=data[prefix+'history'].changes,month=changes[0].key;
    const latest=changes.findLast(c=>c.type==='month'&&c.key===month);
    return latest.value.activeIds?.length===0&&latest.value.t===data[prefix+'verification'].calendar[month];
  }),'Un sello adelantado fuerza la relectura del mes y admite la retirada del simulador');
  await page.evaluate(saved=>{localStorage.fixture=saved;},aligned);
  await page.reload();await idle();
  check(matrixReads()===1,'Con los sellos respaldados no se vuelve a consultar el calendario');
  const matrixDiag=await diag();
  check(matrixDiag.effective.gradedWithoutSubmission===6&&matrixDiag.effective.completed.gradedWithoutSubmission===0&&
    matrixDiag.effective.completed.manual===7,'Contadores diagnósticos exactos en matriz P1e-B');
  await tab('Sin verificar');
  check(await row(101).count()===1&&await grade(101).textContent()==='Calificación: 8,50 / 10,00'&&
    await row(101).locator('[data-manual-choice]').count()===1&&
    (await row(101).innerText()).includes('Ya no aparece en el calendario conocido'),
    'Retirada con evaluationGrade sin declaración queda en Sin verificar con nota y selector');
  await tab('Atrasadas');
  check(await row(103).count()===1&&await grade(103).textContent()==='Calificación: 0,00 / 10,00'&&
    await row(104).count()===1&&await grade(104).textContent()==='Calificación: 0 / 10'&&
    await row(101).count()===0&&await row(105).count()===0,
    'Vencida 0/10 y retirada con declaración negativa en Atrasadas; retirada sin marca y sin fecha excluidas');
  check(await row(113).locator('.ugr-source').textContent()==='Participación sin confirmar · Hay una finalización anterior registrada',
    'P1e-05 conserva la rama histórica alcanzable para manual === false');
  await tab('Próximas');
  check(await row(106).count()===1&&await grade(106).textContent()==='Calificación: 7 / 10'&&
    await row(106).locator('.ugr-source').textContent()==='Participación sin confirmar · Hay una marca anterior · Calificada por Moodle sin entrega registrada'&&
    await row(106).locator('[data-manual-choice] option[value="yes"]:not(:disabled)').count()===1,
    'Marca heredada false con evaluationGrade conserva nota, etiqueta sin falsa finalización y selector desbloqueado');
  await tab('Pendientes');
  const pendingIds=await page.locator('.ugr-item').evaluateAll(els=>els.map(el=>el.dataset.id));
  const pendingInfo=await page.locator('[data-list-info]').textContent();
  check(await row(105).count()===1&&await grade(105).textContent()==='Calificación: 9 / 10'&&
    await row(101).count()===0,'Sin fecha con evaluationGrade aparece en Pendientes y retirada sin marca no crea obligación');
  check(pendingIds.indexOf('assign:104')!==-1&&pendingIds.indexOf('assign:104')<pendingIds.indexOf('assign:114')&&
    pendingInfo.includes('Enfoque · 2.º parcial')&&pendingInfo.includes('Del otro tramo: 3')&&
    pendingInfo.includes('Atrasadas del otro tramo: 3'),
    'P1d-A mantiene visible y prioriza en urgent la vencida calificada sin envío del otro parcial y contabiliza overdueOutside');
  await row(104).locator('[data-manual-choice]').selectOption('yes');
  await row(104).waitFor({state:'detached'});
  const pendingInfoAfter=await page.locator('[data-list-info]').textContent();
  check(pendingInfoAfter.includes('Del otro tramo: 2')&&pendingInfoAfter.includes('Atrasadas del otro tramo: 2'),
    'Declaración manual positiva retira la tarea de overdueOutside y Pendientes');
  await tab('Entregadas');
  check(await row(104).count()===1&&await grade(104).textContent()==='Calificación: 0 / 10'&&
    await row(104).locator('.ugr-source').textContent()==='Declarada como realizada · Declaración del estudiante · Calificada por Moodle sin entrega registrada'&&
    (await diag()).effective.completed.manual===8&&(await diag()).effective.completed.gradedWithoutSubmission===0,
    'Declaración positiva en P1d-A reclasifica la tarea a Entregadas conservando nota y contadores');
  check(await row(102).count()===1&&await grade(102).textContent()==='Calificación: 9,00 / 10,00'&&
    await row(102).locator('.ugr-source').textContent()==='Declarada como realizada · Declaración del estudiante · Calificada por Moodle sin entrega registrada',
    'Retirada con evaluationGrade y declaración positiva en Entregadas con nota');
  check(await row(107).locator('.ugr-source').textContent()==='Declarada como realizada · Declaración del estudiante · Moodle no registra entrega',
    'Marca heredada true con evidencia negativa explícita muestra discrepancia');
  for(const [id,desc] of [[108,'quiz_not_yet_open'],[109,'quiz_scheduled'],[110,'quiz_closed_unknown'],[111,'feedback'],[112,'forum']]){
    check(await row(id).locator('.ugr-source').textContent()==='Declarada como realizada · Declaración del estudiante',
      'Sin falsa discrepancia en '+desc);
  }
  for(const width of [320,360,960]){
    await page.setViewportSize({width,height:800});
    check(await row(107).evaluate(el=>{
      const source=el.querySelector('.ugr-source');
      return el.scrollWidth<=el.clientWidth&&source.scrollWidth<=source.clientWidth&&el.getBoundingClientRect().right<=innerWidth+1;
    }),'Fila con discrepancia sin desbordamiento a '+width+' px');
  }
  // P2.1-A (A1) en DOM real de Chrome: classList deduplica tokens, extractCourseCatalog valida tokens crudos y visibilidad/estado estructural.
  const p21aDomCases=await page.evaluate(({origin})=>{
    const ctx={origin,expectedMod:'assign',expectedCmid:'201',expectedCourseId:101};
    const parse=html=>new DOMParser().parseFromString(html,'text/html');
    const validSelect='<select id="jump-to-activity"><option value="/mod/assign/view.php?id=202&amp;forceview=1">Tarea válida</option></select>';
    const dupCmidDoc=parse('<body id="page-mod-assign-view" class="course-101 cmid-201 cmid-201 cm-type-assign">'+validSelect+'</body>');
    const dupClassListLen=[...dupCmidDoc.body.classList].filter(c=>c.startsWith('cmid-')).length;
    const cases=[
      ['DOM real deduplica classList pero extractCourseCatalog rechaza cmid repetido',
        dupClassListLen===1&&UGCore.extractCourseCatalog(dupCmidDoc,ctx).status==='invalid_page_identity'],
      ['R2-01 DOM real acepta separadores ASCII HTML válidos (tab, LF, FF, CR, espacio)',
        UGCore.extractCourseCatalog(parse('<body id="page-mod-assign-view" class="\tcourse-101\n\fcmid-201\r cm-type-assign ">'+validSelect+'</body>'),ctx).status==='ok'],
      ['R2-01 DOM real rechaza U+00A0 NBSP que el DOM no separa en classList',(()=>{
        const doc=parse('<body id="page-mod-assign-view" class="course-101 cmid-201\u00A0cm-type-assign">'+validSelect+'</body>');
        return doc.body.classList.length===2&&!doc.body.classList.contains('cmid-201')&&
          UGCore.extractCourseCatalog(doc,ctx).status==='invalid_page_identity';
      })()],
      ['R2-01 DOM real rechaza otros separadores Unicode (U+2003, U+3000) no HTML',
        UGCore.extractCourseCatalog(parse('<body id="page-mod-assign-view" class="course-101 cmid-201\u2003cm-type-assign">'+validSelect+'</body>'),ctx).status==='invalid_page_identity'&&
        UGCore.extractCourseCatalog(parse('<body id="page-mod-assign-view" class="course-101\u3000cmid-201 cm-type-assign">'+validSelect+'</body>'),ctx).status==='invalid_page_identity'],
      ['DOM real rechaza course repetido',
        UGCore.extractCourseCatalog(parse('<body id="page-mod-assign-view" class="course-101 course-101 cmid-201">'+validSelect+'</body>'),ctx).status==='invalid_page_identity'],
      ['DOM real rechaza cm-type repetido',
        UGCore.extractCourseCatalog(parse('<body id="page-mod-assign-view" class="course-101 cmid-201 cm-type-assign cm-type-assign">'+validSelect+'</body>'),ctx).status==='invalid_page_identity'],
      ['DOM real rechaza select bajo ancestro hidden',
        UGCore.extractCourseCatalog(parse('<body id="page-mod-assign-view" class="course-101 cmid-201"><div hidden>'+validSelect+'</div></body>'),ctx).status==='invalid_selector_context'],
      ['DOM real rechaza select con display:none',
        UGCore.extractCourseCatalog(parse('<body id="page-mod-assign-view" class="course-101 cmid-201"><div style="display:none">'+validSelect+'</div></body>'),ctx).status==='invalid_selector_context'],
      ['DOM real rechaza select disabled y fieldset disabled',
        UGCore.extractCourseCatalog(parse('<body id="page-mod-assign-view" class="course-101 cmid-201"><fieldset disabled>'+validSelect+'</fieldset></body>'),ctx).status==='invalid_selector_context'&&
        UGCore.extractCourseCatalog(parse('<body id="page-mod-assign-view" class="course-101 cmid-201"><select id="jump-to-activity" disabled><option value="/mod/assign/view.php?id=202">X</option></select></body>'),ctx).status==='invalid_selector_context'],
      ['DOM real omite option disabled, optgroup disabled y option hidden pero extrae opción válida',(()=>{
        const doc=parse('<body id="page-mod-assign-view" class="course-101 cmid-201 cm-type-assign"><select id="jump-to-activity">'+
          '<option disabled value="/mod/assign/view.php?id=202">Deshabilitada</option>'+
          '<optgroup disabled label="Bloque"><option value="/mod/quiz/view.php?id=203">En grupo deshabilitado</option></optgroup>'+
          '<option hidden value="/mod/feedback/view.php?id=204">Oculta</option>'+
          '<optgroup hidden label="Oculto"><option value="/mod/assign/view.php?id=205">En grupo oculto</option></optgroup>'+
          '<option value="/mod/assign/view.php?id=206&amp;forceview=1">Activa</option></select></body>');
        const r=UGCore.extractCourseCatalog(doc,ctx);
        return r.ok&&r.status==='ok'&&r.items.length===1&&r.items[0].cmid==='206';
      })()]
    ];
    return cases;
  },{origin});
  for(const [name,ok] of p21aDomCases)check(ok,'P2.1-A DOM: '+name);

  // P2.1-B: reconocimiento conservador de tareas sin obligación de entrega online (incluye B1, B2 y B4).
  const noOnlineCases=await page.evaluate(({origin,noSubmission,submitted,addSubmission,gradeHtml,ambiguousGradeHtml})=>{
    const read=(html,cmid='3',user='42',bodyAttrs='id="page-mod-assign-view" class="cmid-3"')=>{
      const dom=new DOMParser().parseFromString(
        '<body '+bodyAttrs+'><script>M.cfg={"userid":42};</script><main>'+html+'</main></body>',
        'text/html');
      try{return {state:UGCore.recognize(dom,'assign',user,origin,cmid)};}
      catch(e){return {error:e.code};}
    };
    const statusTable=(cell,extraRow='',cellClass='cell c1 lastcol',header='Estado de la entrega')=>
      '<div class="submissionstatustable"><table>'+
      '<tr><th class="cell c0">'+header+'</th><td class="'+cellClass+'">'+cell+'</td></tr>'+
      extraRow+'</table></div>';
    const msgEs='Esta tarea no requiere que usted envíe nada de forma online';
    const msgEn='This assignment does not require you to submit anything online';
    const validNoOnline=statusTable(msgEs,'<tr><th>Estado de la calificación</th><td>Sin calificar</td></tr>');
    const emptyFeedback='<div class="feedback"><h3>Comentario</h3><div class="feedbacktable"><table>'+
      '<tr><th>Calificación</th><td>—</td></tr><tr><th>Calificado sobre</th><td>miércoles, 28 de octubre de 2026, 10:39</td></tr></table></div></div>';
    const missingGradeFeedback='<div class="feedback"><div class="feedbacktable"><table>'+
      '<tr><th>Calificado por</th><td>Docente ficticio</td></tr></table></div></div>';
    const r4Quote=statusTable(msgEs);
    const excludedQuotes=[
      ['fila',r4Quote.replace('<tr>','<tr class="description">')],
      ['encabezado',r4Quote.replace('<th ','<th aria-busy="true" ')],
      ['encabezado de descripción',r4Quote.replace('cell c0','cell c0 activity-description')],
      ['celda de valor',statusTable(msgEs,'','cell c1 lastcol activity-description submissionstatussubmitted')],
      ['celda de valor ocupada',r4Quote.replace('<td ','<td aria-busy="true" ')],
      ['ancestro aside',`<aside>${r4Quote}</aside>`],
      ['ancestro de introducción',`<div id="intro">${r4Quote}</div>`],
      ['ancestro oculto',`<div hidden>${r4Quote}</div>`],
      ['descendiente',statusTable(`<span class="activity-description submissionstatussubmitted">${msgEs}</span>`)]
    ];
    const cases=[
      ['sin entrega online y sin calificación',validNoOnline,r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade===undefined&&r.state.assignAvailability===undefined],
      ['sin entrega online con calificación válida',validNoOnline+gradeHtml,r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade==='9,00 / 10,00'&&r.state.assignAvailability===undefined],
      ['sin entrega online con feedbacktable sin nota válida (guion)',validNoOnline+emptyFeedback,r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade===undefined],
      ['sin entrega online con feedbacktable sin fila de calificación',validNoOnline+missingGradeFeedback,r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade===undefined],
      ['B4: sin entrega online con nota ambigua "En revisión" conserva noOnlineSubmission sin fabricar nota',validNoOnline+ambiguousGradeHtml,r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade===undefined],
      ['B4 control P1e-B: tarea ordinaria con nota ambigua "En revisión" sigue lanzando STATE_UNKNOWN',noSubmission+ambiguousGradeHtml,r=>r.error==='STATE_UNKNOWN'],
      ['clases genéricas cell c1 lastcol',statusTable(msgEs,'','cell c1 lastcol'),r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true],
      ['espacios, mayúsculas y punto final',statusTable('  ESTA   TAREA  NO REQUIERE QUE USTED ENVÍE NADA DE FORMA ONLINE.  '),r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true],
      ['variante sin tilde en envie',statusTable('Esta tarea no requiere que usted envie nada de forma online'),r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true],
      ['variante oficial en inglés',statusTable(msgEn,'','cell c1 lastcol','Submission status'),r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true],
      ['mensaje fuera de tabla estructural',`<p>${msgEs}</p>`,r=>r.error==='SELECTOR_MISSING'],
      ['mensaje en fila que no es de estado',statusTable(msgEs,'','cell c1 lastcol','Comentarios de la entrega'),r=>r.error==='SELECTOR_MISSING'],
      ['mensaje en texto dentro de activity-description',`<div class="activity-description"><p>${msgEs}</p></div>`,r=>r.error==='SELECTOR_MISSING'],
      ['tabla de estado incrustada dentro de activity-description',`<div class="activity-description">${validNoOnline}</div>`,r=>r.error==='STATE_UNKNOWN'],
      ['mensaje en intro junto a estado normal sin entrega',`<div id="intro">${validNoOnline}</div>`+noSubmission,r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===undefined],
      ['contradicción con enviado para calificar',validNoOnline+'<div class="submissionstatussubmitted">Enviado para calificar</div>',r=>r.error==='STATE_UNKNOWN'],
      ['contradicción con estado normal sin entrega',validNoOnline+noSubmission,r=>r.error==='STATE_UNKNOWN'],
      // B2 / R2-02: ambigüedad, contradicciones y filas informativas en zonas excluidas
      ['R2-02: fila válida con tabla informativa en activity-description es aceptada (sin nota)',
        `<div class="activity-description">${statusTable('Texto informativo')}</div>`+validNoOnline,
        r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade===undefined],
      ['R2-02: fila válida con tabla informativa en activity-description conserva calificación independiente',
        `<div class="activity-description">${validNoOnline}</div>`+validNoOnline+gradeHtml,
        r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade==='9,00 / 10,00'],
      ['R2-02: fila válida con tabla informativa en aside es aceptada conservando calificación',
        `<aside>${statusTable('Referencia lateral')}</aside>`+validNoOnline+gradeHtml,
        r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade==='9,00 / 10,00'],
      // R3-01 / B2: matriz comparativa de señales dentro y fuera de la zona elegible
      ['R3-01: fila válida con "Sin entrega" en tabla de activity-description conserva noOnlineSubmission y nota',
        `<div class="activity-description">${statusTable('Sin entrega')}</div>`+validNoOnline+gradeHtml,
        r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade==='9,00 / 10,00'],
      ['R3-01: fila válida con "Enviado para calificar" en tabla de aside conserva noOnlineSubmission y nota',
        `<aside>${statusTable('Enviado para calificar')}</aside>`+validNoOnline+gradeHtml,
        r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade==='9,00 / 10,00'],
      ['R3-01: tablas con "Sin entrega" en activity-description y "Enviado para calificar" en aside juntas conservan nota',
        `<div class="activity-description">${statusTable('Sin entrega')}</div><aside>${statusTable('Enviado para calificar')}</aside>`+validNoOnline+gradeHtml,
        r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade==='9,00 / 10,00'],
      ['R3-01: clases CSS de estado ordinario y conflicto clase/texto en zonas excluidas no invalidan fila válida',
        `<div class="activity-description"><div class="submissionstatussubmitted">Enviado para calificar</div><span class="submissionstatusnew">Sin entrega</span></div>`+
        `<aside><span class="submissionstatusdraft">Borrador</span><span class="submissionstatusreopened">Reabierto</span><div class="submissionstatussubmitted">Sin entrega</div></aside>`+
        validNoOnline+gradeHtml,
        r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade==='9,00 / 10,00'],
      ['R3-01: control de entrega en zona excluida (activity-description) no invalida fila válida',
        `<div class="activity-description">${addSubmission}</div>`+validNoOnline+gradeHtml,
        r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade==='9,00 / 10,00'],
      ['R3-01: misma tabla "Sin entrega" dentro de zona elegible es rechazada',
        statusTable('Sin entrega')+validNoOnline+gradeHtml,r=>r.error==='STATE_UNKNOWN'],
      ['R3-01: misma tabla "Enviado para calificar" dentro de zona elegible es rechazada',
        statusTable('Enviado para calificar')+validNoOnline+gradeHtml,r=>r.error==='STATE_UNKNOWN'],
      ['R3-01: clases CSS de estado ordinario dentro de zona elegible son rechazadas',
        validNoOnline+'<div class="submissionstatusdraft">Borrador</div>',r=>r.error==='STATE_UNKNOWN'],
      ['R3-01: clase submissionstatusreopened dentro de zona elegible es rechazada',
        validNoOnline+'<div class="submissionstatusreopened">Reabierto</div>',r=>r.error==='STATE_UNKNOWN'],
      ['R3-01: clase de estado anidada dentro de la celda de estado es rechazada',
        statusTable(`<span class="submissionstatussubmitted">${msgEs}</span>`),r=>r.error==='STATE_UNKNOWN'],
      ...excludedQuotes.flatMap(([zone,quote])=>[
        ['R4-01: cita aislada en '+zone+' no aporta evidencia oficial',quote+gradeHtml,r=>r.error==='STATE_UNKNOWN'],
        ['R4-01: cita en '+zone+' conserva la tarea ordinaria y su nota',noSubmission+quote+gradeHtml,
          r=>r.state?.source==='moodle'&&r.state.done===false&&r.state.noOnlineSubmission===undefined&&r.state.evaluationGrade==='9,00 / 10,00'],
        ['R4-01: cita en '+zone+' conserva la fila elegible y su nota',validNoOnline+quote+gradeHtml,
          r=>r.state?.source==='moodle'&&r.state.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade==='9,00 / 10,00']
      ]),
      ['R4-01: valor ordinario con encabezado excluido no contradice fila sin entrega online',
        validNoOnline+statusTable('Enviado para calificar','','submissionstatussubmitted').replace('<th ','<th aria-busy="true" '),
        r=>r.state?.done===false&&r.state.noOnlineSubmission===true],
      ['R4-01: tabla anidada en una fila excluida no aporta una fila competidora',
        validNoOnline+statusTable(r4Quote).replace('<th ','<th aria-busy="true" ')+gradeHtml,
        r=>r.state?.done===false&&r.state.noOnlineSubmission===true&&r.state.evaluationGrade==='9,00 / 10,00'],
      ['R4-01: cita excluida conserva la disponibilidad ordinaria sin calificación',
        noSubmission+excludedQuotes[3][1],
        r=>r.state?.done===false&&r.state.noOnlineSubmission===undefined&&r.state.assignAvailability==='no_submission_option'],
      ['R4-01: clase contradictoria sobre cita excluida fuera de tabla no altera tarea ordinaria',
        noSubmission+`<aside><div class="submissionstatussubmitted">${msgEs}</div></aside>`+gradeHtml,
        r=>r.state?.done===false&&r.state.noOnlineSubmission===undefined&&r.state.evaluationGrade==='9,00 / 10,00'],
      ['B2: dos filas idénticas sin entrega online',validNoOnline+validNoOnline,r=>r.error==='STATE_UNKNOWN'],
      ['B2: una fila válida y otra desconocida',statusTable(msgEs,'<tr><th>Estado de la entrega</th><td class="cell c1 lastcol">Otro estado</td></tr>'),r=>r.error==='STATE_UNKNOWN'],
      ['B2: texto dentro de form en la celda',statusTable(`<form>${msgEs}</form>`),r=>r.error==='STATE_UNKNOWN'],
      ['B2: texto dentro de nav en la celda',statusTable(`<nav>${msgEs}</nav>`),r=>r.error==='STATE_UNKNOWN'],
      ['B2: mensaje sin entrega online junto a botón Agregar entrega',validNoOnline+addSubmission,r=>r.error==='STATE_UNKNOWN'],
      ['B2: clase submissionstatusnew contradictoria con mensaje sin entrega online',statusTable(msgEs,'','submissionstatusnew'),r=>r.error==='STATE_UNKNOWN'],
      ['B2: clase submissionstatussubmitted contradictoria con mensaje sin entrega online',statusTable(msgEs,'','submissionstatussubmitted'),r=>r.error==='STATE_UNKNOWN'],
      // B1 / R2-01: identidad estricta con separadores ASCII HTML y rechazo de separadores Unicode
      ['R2-01: separadores ASCII HTML válidos en body class aceptados',validNoOnline,r=>!r.error&&r.state.noOnlineSubmission===true,'3','42','id="page-mod-assign-view" class="\tcmid-3\n\fcm-type-assign\r "'],
      ['R2-01: U+00A0 NBSP entre cmid y cm-type rechazado SIN nota',validNoOnline,r=>r.error==='VIEW_MISMATCH','3','42','id="page-mod-assign-view" class="cmid-3\u00A0cm-type-assign"'],
      ['R2-01: U+00A0 NBSP entre cmid y cm-type rechazado CON nota',validNoOnline+gradeHtml,r=>r.error==='VIEW_MISMATCH','3','42','id="page-mod-assign-view" class="cmid-3\u00A0cm-type-assign"'],
      ['R2-01: otros separadores Unicode (U+2003, U+3000) rechazados',validNoOnline,r=>r.error==='VIEW_MISMATCH','3','42','id="page-mod-assign-view" class="cmid-3\u2003cm-type-assign"'],
      ['B1: cmid incorrecto SIN calificación',validNoOnline,r=>r.error==='VIEW_MISMATCH','4','42','id="page-mod-assign-view" class="cmid-3"'],
      ['B1: cmid incorrecto CON calificación',validNoOnline+gradeHtml,r=>r.error==='VIEW_MISMATCH','4','42','id="page-mod-assign-view" class="cmid-3"'],
      ['B1: identidad de cmid ausente',validNoOnline,r=>r.error==='VIEW_MISMATCH','3','42','id="page-mod-assign-view" class=""'],
      ['B1: cmid repetido en body class',validNoOnline,r=>r.error==='VIEW_MISMATCH','3','42','id="page-mod-assign-view" class="cmid-3 cmid-3"'],
      ['B1: cmid conflictivo en body class',validNoOnline,r=>r.error==='VIEW_MISMATCH','3','42','id="page-mod-assign-view" class="cmid-3 cmid-4"'],
      ['B1: body sin id de vista assign',validNoOnline,r=>r.error==='VIEW_MISMATCH','3','42','class="cmid-3"'],
      ['B1: cm-type contradictorio',validNoOnline,r=>r.error==='VIEW_MISMATCH','3','42','id="page-mod-assign-view" class="cmid-3 cm-type-quiz"'],
      ['cuenta distinta',validNoOnline,r=>r.error==='ACCOUNT_CHANGED','3','99'],
      ['tarea normal entregada intacta',submitted,r=>!r.error&&r.state.done===true&&r.state.noOnlineSubmission===undefined],
      ['tarea normal sin entrega intacta',noSubmission,r=>!r.error&&r.state.done===false&&r.state.noOnlineSubmission===undefined],
      ['tarea sin botón y sin evidencia suficiente','<div class="submissionstatustable"><table><tr><th>Estado de la entrega</th><td class="cell c1 lastcol">Estado ambiguo</td></tr></table></div>',r=>r.error==='STATE_UNKNOWN']
    ];
    return cases.map(([name,html,fn,cmid,user,bodyAttrs])=>{
      const res=read(html,cmid,user,bodyAttrs);
      return [name,Boolean(fn(res)),res];
    });
  },{origin,noSubmission,submitted,addSubmission,gradeHtml:feedback('9,00 / 10,00'),ambiguousGradeHtml:feedback('En revisión')});
  for(const [name,ok,res] of noOnlineCases)check(ok,'P2.1-B DOM: '+name+' '+JSON.stringify(res));

  // Transición HTTP real extremo a extremo (B1, B4 y aislamiento entre cuentas): normal -> sin entrega online con nota ambigua -> nota válida -> vista inválida.
  const e2eNow=Date.now();
  let e2eHtml='<body id="page-mod-assign-view" class="cmid-301"><script>window.M={cfg:{"userid":42}};</script><main>'+
    submitted.replace('value="3"','value="301"')+feedback('8,50 / 10,00')+'</main></body>';
  await context.route(origin+'/mod/assign/view.php?id=301',route=>{
    const p=route.request().frame().page();
    const uid=fixtureUser(p);
    if(uid===99){
      return route.fulfill({body:'<body id="page-mod-assign-view" class="cmid-301"><script>window.M={cfg:{"userid":99}};</script><main>'+noSubmission+'</main></body>'});
    }
    return route.fulfill({body:e2eHtml});
  });
  await page.evaluate(({origin,e2eNow})=>{
    const prefix='ugr2:'+origin+':42:', dueSec=Math.floor((e2eNow+2*86400000)/1000), syncedAt=e2eNow-120000;
    const it={id:'301',cmid:'301',mod:'assign',name:'Transición E2E P2.1-B',due:dueSec,courseId:1,course:'Curso E2E',
      url:origin+'/mod/assign/view.php?id=301',synced:syncedAt};
    const windowMonths=UGCore.calendarMonths(e2eNow), currentKey=windowMonths[3].key;
    const months={}, calendar={};
    for(const m of windowMonths){months[m.key]={t:syncedAt,items:[]};calendar[m.key]=syncedAt;}
    localStorage.fixture=JSON.stringify({
      [prefix+'cache']:{schema:2,updated:syncedAt,months,auto:{}},
      [prefix+'history']:{schema:1,changes:[{type:'month',key:currentKey,value:{t:syncedAt,items:[it],activeIds:['301']}}]},
      [prefix+'verification']:{schema:1,records:{},calendar,exhaustiveAt:0},
      [prefix+'presentation']:{schema:1,position:'hidden',mode:'tabs',autoRefreshMinutes:0}
    });
  },{origin,e2eNow});
  const e2eReads=matrixReads();
  await page.reload();await idle();
  check(matrixReads()===e2eReads,'La matriz e2e conserva los meses vigentes');
  await tab('Entregadas');
  check(await row(301).count()===1&&await grade(301).textContent()==='Calificación: 8,50 / 10,00',
    'E2E P2.1-B paso 1: entrega normal inicial confirmada en Entregadas');

  // Paso 2 (B4): transición HTTP a sin entrega online con calificación ambigua "En revisión".
  const noOnlineTable='<div class="submissionstatustable"><table><tr><th class="cell c0">Estado de la entrega</th><td class="cell c1 lastcol">Esta tarea no requiere que usted envíe nada de forma online</td></tr></table></div>';
  e2eHtml='<body id="page-mod-assign-view" class="cmid-301"><script>window.M={cfg:{"userid":42}};</script><main>'+
    noOnlineTable+feedback('En revisión')+'</main></body>';
  await reread(301);
  await tab('Sin verificar');
  check(await row(301).count()===1&&await grade(301).count()===0&&
    await row(301).locator('.ugr-source').textContent()==='Sin entrega online requerida según Moodle · Realización sin confirmar',
    'E2E B4 paso 2: transición a sin entrega online con nota ambigua conserva noOnlineSubmission sin fabricar nota');
  const histAfterAmbiguous=await page.evaluate(()=>JSON.parse(localStorage.fixture)['ugr2:'+location.origin+':42:history'].changes.filter(c=>c.type==='auto'&&c.key==='assign:301').at(-1)?.value);
  check(histAfterAmbiguous?.done===false&&histAfterAmbiguous?.noOnlineSubmission===true&&histAfterAmbiguous?.evaluationGrade===undefined,
    'E2E B4 paso 2: history.changes registra noOnlineSubmission sin evaluationGrade');

  // Paso 3 (B4): publicación posterior de nota válida en Moodle.
  e2eHtml='<body id="page-mod-assign-view" class="cmid-301"><script>window.M={cfg:{"userid":42}};</script><main>'+
    noOnlineTable+feedback('9,25 / 10,00')+'</main></body>';
  await reread(301);
  check(await row(301).count()===1&&await grade(301).textContent()==='Calificación: 9,25 / 10,00'&&
    await row(301).locator('.ugr-source').textContent()==='Sin entrega online requerida según Moodle · Calificada por Moodle · Realización sin confirmar',
    'E2E B4 paso 3: nota válida posterior aparece en UI conservando Sin verificar');
  const histBeforeMismatch=await page.evaluate(()=>JSON.parse(localStorage.fixture)['ugr2:'+location.origin+':42:history'].changes.filter(c=>c.type==='auto'&&c.key==='assign:301'));
  check(histBeforeMismatch.at(-1)?.value?.evaluationGrade==='9,25 / 10,00'&&histBeforeMismatch.at(-1)?.value?.noOnlineSubmission===true,
    'E2E B4 paso 3: history.changes registra evaluationGrade junto a noOnlineSubmission');

  // Paso 4 (B1): respuesta HTTP con cmid erróneo y sin nota NO sobrescribe la evidencia previa en caché ni en history.changes.
  e2eHtml='<body id="page-mod-assign-view" class="cmid-999"><script>window.M={cfg:{"userid":42}};</script><main>'+noOnlineTable+'</main></body>';
  await reread(301);
  const stored301=()=>page.evaluate(({origin})=>{
    const store=JSON.parse(localStorage.fixture);
    const p='ugr2:'+origin+':42:';
    const effective=UGCore.readState(store,p,origin);
    return {
      effectiveAuto:effective.cache.auto['assign:301'],
      failure:effective.failures['assign:301'],
      autoChanges:(store[p+'history']?.changes??[]).filter(c=>c.type==='auto'&&c.key==='assign:301')
    };
  },{origin});
  const afterMismatch=await stored301();
  check((await diag()).activeFailures.some(f=>f.code==='VIEW_MISMATCH')&&
    afterMismatch.effectiveAuto?.done===false&&
    afterMismatch.effectiveAuto?.source==='moodle'&&
    afterMismatch.effectiveAuto?.noOnlineSubmission===true&&
    afterMismatch.effectiveAuto?.evaluationGrade==='9,25 / 10,00'&&
    afterMismatch.autoChanges.length===histBeforeMismatch.length&&
    afterMismatch.autoChanges.at(-1)?.value?.evaluationGrade==='9,25 / 10,00'&&
    afterMismatch.autoChanges.at(-1)?.value?.noOnlineSubmission===true,
    'E2E B1/R2-01 paso 4: vista con cmid incorrecto lanza VIEW_MISMATCH y preserva evidencia previa en caché efectiva e historial');
  check(afterMismatch.failure?.code==='VIEW_MISMATCH',
    'E2E R4-02: el control negativo detecta el fallo persistido de assign:301');

  // Paso 4b: reverificación HTTP con zonas informativas y una exclusión aplicada a la propia celda.
  const excludedNoOnlineCell=noOnlineTable.replace('cell c1 lastcol','cell c1 lastcol activity-description submissionstatussubmitted');
  e2eHtml='<body id="page-mod-assign-view" class="cmid-301"><script>window.M={cfg:{"userid":42}};</script><main>'+
    '<div class="activity-description"><div class="submissionstatustable"><table><tr><th class="cell c0">Estado de la entrega</th><td class="cell c1 lastcol">Sin entrega</td></tr></table></div><div class="submissionstatussubmitted">Enviado para calificar</div></div>'+
    '<aside><div class="submissionstatustable"><table><tr><th class="cell c0">Estado de la entrega</th><td class="cell c1 lastcol">Enviado para calificar</td></tr></table></div><span class="submissionstatusnew">Sin entrega</span></aside>'+
    excludedNoOnlineCell+noOnlineTable+feedback('8 / 10')+'</main></body>';
  await reread(301);
  const afterR3Http=await stored301();
  const r3Diag=await diag();
  check(await row(301).count()===1&&await grade(301).textContent()==='Calificación: 8 / 10'&&
    await row(301).locator('.ugr-source').textContent()==='Sin entrega online requerida según Moodle · Calificada por Moodle · Realización sin confirmar',
    'E2E R3-01/B2 paso 4b: reverificación HTTP con contenido excluido actualiza UI conservando Sin verificar y nota 8 / 10');
  check(afterR3Http.effectiveAuto?.done===false&&
    afterR3Http.effectiveAuto?.source==='moodle'&&
    afterR3Http.effectiveAuto?.noOnlineSubmission===true&&
    afterR3Http.effectiveAuto?.evaluationGrade==='8 / 10'&&
    afterR3Http.autoChanges.length===histBeforeMismatch.length+1&&
    afterR3Http.autoChanges.at(-1)?.value?.noOnlineSubmission===true&&
    afterR3Http.autoChanges.at(-1)?.value?.evaluationGrade==='8 / 10'&&
    afterR3Http.failure===undefined&&
    r3Diag.lastRun?.activityErrors===0&&
    r3Diag.lastRun?.observation?.transport?.activity?.success===1&&
    r3Diag.lastRun?.observation?.validViews===1&&
    r3Diag.lastRun?.observation?.ambiguousViews===0&&
    r3Diag.lastRun?.observation?.failedAttempts===0,
    'E2E R3-01/B2 paso 4b: caché efectiva, history.changes y diagnóstico confirman éxito limpio sin STATE_UNKNOWN');

  // Paso 4c: vuelve el estado ordinario mientras permanece la cita en la celda excluida.
  e2eHtml='<body id="page-mod-assign-view" class="cmid-301"><script>window.M={cfg:{"userid":42}};</script><main>'+
    excludedNoOnlineCell+noSubmission+feedback('7 / 10')+'</main></body>';
  await reread(301);
  await tab('Próximas');
  const ordinary301=await stored301(), ordinaryDiag=await diag();
  const lastOrdinary=ordinary301.autoChanges.at(-1)?.value;
  check(await row(301).count()===1&&await grade(301).textContent()==='Calificación: 7 / 10'&&
    (await row(301).locator('.ugr-source').textContent()).includes('No se registra una entrega')&&
    ordinary301.effectiveAuto?.done===false&&ordinary301.effectiveAuto?.source==='moodle'&&
    ordinary301.effectiveAuto?.noOnlineSubmission===undefined&&ordinary301.effectiveAuto?.evaluationGrade==='7 / 10'&&
    ordinary301.failure===undefined&&ordinary301.autoChanges.length===afterR3Http.autoChanges.length+1&&
    lastOrdinary?.done===false&&lastOrdinary?.source==='moodle'&&lastOrdinary?.noOnlineSubmission===undefined&&
    lastOrdinary?.evaluationGrade==='7 / 10'&&lastOrdinary?.t===ordinary301.effectiveAuto.t&&
    ordinaryDiag.lastRun?.activityErrors===0&&ordinaryDiag.lastRun?.observation?.validViews===1&&
    ordinaryDiag.lastRun?.observation?.ambiguousViews===0&&ordinaryDiag.lastRun?.observation?.failedAttempts===0,
    'E2E R4-01: la cita excluida no impide volver a la categoría, nota y evidencia ordinarias');

  // Paso 5 (Aislamiento entre cuentas P2.1-B): cuenta 99 con el mismo cmid=301 no hereda noOnlineSubmission ni nota de cuenta 42.
  const p21bAccount=await context.newPage();
  other.add(p21bAccount);
  await p21bAccount.route(origin+'/lib/ajax/service.php?*',route=>{
    const [query]=route.request().postDataJSON();
    const nowD=new Date();
    const events=query.args.month===nowD.getMonth()+1?[{id:301,name:'Transición E2E P2.1-B',modulename:'assign',eventtype:'due',
      timesort:Math.floor(e2eNow/1000)+2*86400,url:origin+'/mod/assign/view.php?id=301',course:{id:1,fullname:'Curso E2E'}}]:[];
    return route.fulfill({json:[{data:buildMoodleMonth(query.args.year,query.args.month,events)}]});
  });
  await p21bAccount.goto(origin);await idle(p21bAccount);
  await tab('Próximas',p21bAccount);
  const acct99State=await p21bAccount.evaluate(()=>{
    const store=JSON.parse(localStorage.fixture||'{}');
    const p99='ugr2:'+location.origin+':99:';
    return (store[p99+'history']?.changes??[]).filter(c=>c.type==='auto'&&c.key==='assign:301').at(-1)?.value;
  });
  check(await row(301,p21bAccount).count()===1&&await grade(301,p21bAccount).count()===0&&
    acct99State?.done===false&&acct99State?.noOnlineSubmission===undefined&&acct99State?.evaluationGrade===undefined,
    'E2E P2.1-B paso 5: noOnlineSubmission y evaluationGrade quedan estrictamente aislados por cuenta');
  await p21bAccount.close();

  // Matriz UI en vivo para P2.1-B: clasificación conservadora, notas, B3 (heredada false), B5 (corruptos en storage) y P1d-A.
  await context.route(origin+'/mod/assign/view.php?id=208',route=>route.abort('failed'));
  await context.route(origin+'/mod/assign/view.php?id=209',route=>route.abort('failed'));
  const p21bNow=Date.now();
  await page.evaluate(({origin,p21bNow})=>{
    const prefix='ugr2:'+origin+':42:', dueSec=d=>Math.floor((p21bNow+d*86400000)/1000), syncedAt=p21bNow-120000;
    const make=(id,name,due)=>({id:String(id),cmid:String(id),mod:'assign',name,due,courseId:1,course:'Curso P2.1-B',
      url:origin+'/mod/assign/view.php?id='+id,synced:syncedAt});
    const items=[
      make(201,'No online sin nota vencida',dueSec(-3)),
      make(202,'No online con nota vencida',dueSec(-2)),
      make(203,'No online calificada manual yes',dueSec(2)),
      make(204,'No online sin nota manual no',dueSec(2)),
      make(205,'No online 0/10 manual no vencida',dueSec(-2)),
      make(206,'No online heredada true',dueSec(2)),
      make(207,'No online calificada heredada false vencida',dueSec(-3)),
      make(208,'Corrupta done+noOnline con nota vencida',dueSec(-4)),
      make(209,'Corrupta noOnline null vencida',dueSec(-4))
    ];
    const activeIds=items.map(i=>i.id);
    const auto={
      'assign:201':{done:false,source:'moodle',t:p21bNow-60000,noOnlineSubmission:true},
      'assign:202':{done:false,source:'moodle',t:p21bNow-60000,noOnlineSubmission:true,evaluationGrade:'9,50 / 10,00'},
      'assign:203':{done:false,source:'moodle',t:p21bNow-60000,noOnlineSubmission:true,evaluationGrade:'8,00 / 10,00'},
      'assign:204':{done:false,source:'moodle',t:p21bNow-60000,noOnlineSubmission:true},
      'assign:205':{done:false,source:'moodle',t:p21bNow-60000,noOnlineSubmission:true,evaluationGrade:'0,00 / 10,00'},
      'assign:206':{done:false,source:'moodle',t:p21bNow-60000,noOnlineSubmission:true},
      'assign:207':{done:false,source:'moodle',t:p21bNow-60000,noOnlineSubmission:true,evaluationGrade:'7,00 / 10,00'},
      'assign:208':{done:true,source:'moodle',t:p21bNow-60000,noOnlineSubmission:true,evaluationGrade:'6,00 / 10,00'},
      'assign:209':{done:false,source:'moodle',t:p21bNow-60000,noOnlineSubmission:null}
    };
    const records=Object.fromEntries(Object.entries(auto).map(([k,v])=>[k,{t:v.t,stateAt:v.t,closedAt:null}]));
    const windowMonths=UGCore.calendarMonths(p21bNow), currentKey=windowMonths[3].key;
    const months={}, calendar={};
    for(const m of windowMonths){months[m.key]={t:syncedAt,items:[]};calendar[m.key]=syncedAt;}
    const store={
      [prefix+'cache']:{schema:2,updated:syncedAt,months,auto},
      [prefix+'manual:assign:206']:{done:true,t:p21bNow-60000},
      [prefix+'manual:assign:207']:{done:false,t:p21bNow-60000},
      [prefix+'history']:{schema:1,changes:[
        {type:'month',key:currentKey,value:{t:syncedAt,items,activeIds}},
        {type:'manual',key:'assign:203',value:{participation:'yes',done:true,t:p21bNow-30000}},
        {type:'manual',key:'assign:204',value:{participation:'no',done:false,t:p21bNow-30000}},
        {type:'manual',key:'assign:205',value:{participation:'no',done:false,t:p21bNow-30000}}
      ]},
      [prefix+'verification']:{schema:1,records,calendar,exhaustiveAt:0},
      [prefix+'presentation']:{schema:1,position:'hidden',mode:'tabs',autoRefreshMinutes:0,
        secondTermStart:new Date(p21bNow-86400000).toISOString().slice(0,10),termFocus:'p2'}
    };
    localStorage.fixture=JSON.stringify(store);
  },{origin,p21bNow});
  const p21bReads=matrixReads();
  await page.reload();await idle();
  check(matrixReads()===p21bReads,'La matriz p21b conserva los meses vigentes');
  const p21bDiag=await diag();
  check(p21bDiag.effective.gradedWithoutSubmission===0&&p21bDiag.effective.completed.manual===2&&p21bDiag.effective.unknown===5,
    'P2.1-B: tareas sin entrega online, heredada false y corruptas en Sin verificar sin contaminar gradedWithoutSubmission ni completed');
  await tab('Sin verificar');
  check(await row(201).count()===1&&await row(202).count()===1&&await row(207).count()===1&&
    await row(208).count()===1&&await row(209).count()===1&&
    await row(201).locator('.ugr-source').textContent()==='Sin entrega online requerida según Moodle · Realización sin confirmar'&&
    await row(202).locator('.ugr-source').textContent()==='Sin entrega online requerida según Moodle · Calificada por Moodle · Realización sin confirmar'&&
    await grade(201).count()===0&&await grade(202).textContent()==='Calificación: 9,50 / 10,00'&&
    await row(201).locator('[data-manual-choice]').count()===1&&await row(202).locator('[data-manual-choice]').count()===1,
    'P2.1-B: tareas sin entrega online, B3 (207) y B5 (208, 209) quedan en Sin verificar');
  // B3: verificación exacta de marca heredada false preservada en Sin verificar.
  check(await grade(207).textContent()==='Calificación: 7,00 / 10,00'&&
    await row(207).locator('.ugr-source').textContent()==='Participación sin confirmar · Hay una marca anterior · Sin entrega online requerida según Moodle · Calificada por Moodle'&&
    await row(207).locator('[data-manual-choice]').inputValue()==='legacy',
    'B3: marca heredada false sobre tarea sin entrega online vencida se preserva en Sin verificar sin generar atraso');
  // B5: registros corruptos degradados sin entrega oficial ni discrepancia; 208 conserva última calificación confirmada.
  const src208=await row(208).locator('.ugr-source').textContent();
  const src209=await row(209).locator('.ugr-source').textContent();
  check(await grade(208).textContent()==='Última calificación confirmada: 6,00 / 10,00'&&
    src208.startsWith('Sin verificar')&&!src208.includes('Calificada por Moodle')&&!src208.includes('Entregada')&&
    src209.startsWith('Sin verificar')&&!src209.includes('No entregada'),
    'B5: registros corruptos degradan a Sin verificar conservando calificación independiente sin afirmar estado oficial');
  await tab('Entregadas');
  check(await row(201).count()===0&&await row(202).count()===0&&await row(207).count()===0&&await row(208).count()===0&&
    await row(203).count()===1&&await row(206).count()===1&&
    await grade(203).textContent()==='Calificación: 8,00 / 10,00'&&
    await row(203).locator('.ugr-source').textContent()==='Declarada como realizada · Declaración del estudiante · Sin entrega online requerida según Moodle · Calificada por Moodle'&&
    await row(206).locator('.ugr-source').textContent()==='Declarada como realizada · Declaración del estudiante · Sin entrega online requerida según Moodle',
    'P2.1-B: declaración positiva (actual y heredada) en Entregadas sin falsa discrepancia; B5 208 excluida de Entregadas');
  await tab('Próximas');
  check(await row(201).count()===0&&await row(202).count()===0&&await row(207).count()===0&&await row(204).count()===1&&
    await row(204).locator('.ugr-source').textContent()==='Declarada como no realizada · Declaración del estudiante · Sin entrega online requerida según Moodle',
    'P2.1-B: declaración moderna negativa preservada en Próximas; B3 207 excluida');
  await tab('Atrasadas');
  check(await row(201).count()===0&&await row(202).count()===0&&await row(207).count()===0&&
    await row(208).count()===0&&await row(209).count()===0&&await row(205).count()===1&&
    await grade(205).textContent()==='Calificación: 0,00 / 10,00'&&
    await row(205).locator('.ugr-source').textContent()==='Declarada como no realizada · Declaración del estudiante · Sin entrega online requerida según Moodle · Calificada por Moodle',
    'P2.1-B: vencidas sin declaración, B3 (207) y B5 (208, 209) no entran en Atrasadas; declaración moderna negativa 0/10 sí');
  await tab('Pendientes');
  const p21bInfo=await page.locator('[data-list-info]').textContent();
  check(await row(201).count()===0&&await row(202).count()===0&&await row(207).count()===0&&
    await row(208).count()===0&&await row(209).count()===0&&await row(204).count()===1&&await row(205).count()===1&&
    p21bInfo.includes('Atrasadas del otro tramo: 1'),
    'P2.1-B: solo la declarada negativa moderna (205) cuenta en overdueOutside; 201, 202, 207, 208 y 209 no generan urgencias');
  const beforeP21bToggle=calls.length;
  await tab('Sin verificar');
  // B3: limpiar marca heredada false en 207 mantiene la fila en Sin verificar sin peticiones HTTP.
  await row(207).locator('[data-manual-choice]').selectOption('');
  await row(207).locator('.ugr-source').filter({hasText:'Sin entrega online requerida según Moodle · Calificada por Moodle · Realización sin confirmar'}).waitFor();
  check(await row(207).count()===1&&calls.length===beforeP21bToggle,
    'B3: limpiar marca heredada false mantiene 207 en Sin verificar sin peticiones HTTP');
  await row(202).locator('[data-manual-choice]').selectOption('yes');
  await row(202).waitFor({state:'detached'});
  await tab('Entregadas');
  check(await row(202).count()===1&&await grade(202).textContent()==='Calificación: 9,50 / 10,00'&&
    !(await row(202).locator('.ugr-source').textContent()).includes('no registra entrega'),
    'P2.1-B: alternar a yes reclasifica a Entregadas sin discrepancia y conserva nota');
  await row(202).locator('[data-manual-choice]').selectOption('no');
  await row(202).waitFor({state:'detached'});
  await tab('Atrasadas');
  check(await row(202).count()===1&&await grade(202).textContent()==='Calificación: 9,50 / 10,00',
    'P2.1-B: alternar a no reclasifica a Atrasadas y conserva nota');
  await row(202).locator('[data-manual-choice]').selectOption('');
  await row(202).waitFor({state:'detached'});
  await tab('Sin verificar');
  check(await row(202).count()===1&&calls.length===beforeP21bToggle,
    'P2.1-B: limpiar declaración devuelve 202 a Sin verificar sin peticiones HTTP');
  return {passed,measured};
}
