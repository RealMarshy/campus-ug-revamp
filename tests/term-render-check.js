async page=>{
  const origin='http://127.0.0.1:8765',reference='2030-10-20',daily=86400;
  const now=Date.UTC(2030,9,6,17), timings=[], requests=[];
  let passed=0;
  const check=(condition,msg)=>{if(!condition)throw Error(msg);passed++;};
  await page.route(origin+'/**',async route=>{
    const req=route.request();
    if(/^\/(?:my\/|mod\/|lib\/ajax\/)/.test(req.url().slice(origin.length)))requests.push(req.method());
    await route.fallback();
  });
  await page.clock.setFixedTime(now);
  await page.addInitScript(({now,daily,reference})=>{
    const prefix='ugr2:'+location.origin+':42:',months={};
    for(let i=-3;i<=2;i++){
      const date=new Date(now);
      date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+i);
      months[date.getUTCFullYear()+'-'+(date.getUTCMonth()+1)]={t:now-1000,items:[]};
    }
    const count=Number(sessionStorage.termCount)||50;
    for(let i=0;i<count;i++){
      const id=String(i+1000);
      months['2030-10'].items.push({id,cmid:id,mod:'forum',courseId:i%2+1,course:'Sintético '+(i%2+1),name:'Actividad '+i,
        due:now/1000+(i%32-3)*daily,url:location.origin+'/mod/forum/view.php?id='+id,synced:now-1000});
    }
    localStorage.fixture=JSON.stringify({[prefix+'cache']:{schema:2,updated:now-1000,months,auto:{}},
      [prefix+'presentation']:{schema:1,mode:'custom',categories:['pendientes','atrasadas','proximas'],
        autoRefreshMinutes:0,termFocus:'all',secondTermStart:reference}});
  },{now,daily,reference});
  const visible=page.locator('.ugr-list li');
  for(const count of [50,150,300]){
    if(count===50)await page.goto(origin);
    else{await page.evaluate(n=>{sessionStorage.termCount=n;},count);await page.reload();}
    await page.waitForFunction(()=>document.querySelector('.ugr-note')?.textContent.includes('finalizada'));
    check(await visible.count()===count,'Catálogo completo de '+count);
    const before=requests.length;
    const sample=await page.evaluate(async()=>{
      const el=s=>document.querySelector(s),samples=[];
      for(let i=0;i<25;i++){
        el('[data-quick-filter="term"]').click();
        el('[data-term-mode]').value=i%2?'p1':'p2';
        const begin=performance.now();
        el('[data-apply-term]').click();
        el('.ugr-list').getBoundingClientRect();
        const elapsed=performance.now()-begin;
        if(i>=5)samples.push(elapsed);
        await new Promise(requestAnimationFrame);
      }
      samples.sort((a,b)=>a-b);
      return {medianMs:samples[9],p95Ms:samples[18]};
    });
    timings.push({count,...sample});
    check(await visible.count()===count&&await visible.evaluateAll(items=>new Set(items.map(i=>i.dataset.id)).size)===count,
      'Unión sin duplicados tras alternar el enfoque');
    const keys=()=>visible.evaluateAll(items=>items.map(i=>i.dataset.id));
    const ordered=await keys(), toggle=page.locator('[data-list-toggle]');
    if(!await toggle.isHidden())throw Error('Control innecesario sin límite');
    if(count===300)await page.setViewportSize({width:360,height:800});
    await page.locator('[data-personalize]').click();
    for(const limit of [5,10,30]){
      await page.locator('[data-limit]').selectOption(String(limit));
      const info=await page.locator('[data-list-info]').textContent();
      check(await visible.count()===limit&&info.includes('de '+count+' actividades')&&info.includes('filas visibles: '+(count-limit)),
        'Límite y pendientes fuera de pantalla '+limit+'/'+count);
      await page.waitForFunction(n=>JSON.parse(localStorage.fixture)['ugr2:'+location.origin+':42:presentation'].limit===n,limit);
      const saved=await page.evaluate(()=>{
        window.listWrites=0;window.fixtureAuditWrites=()=>window.listWrites++;
        return localStorage.fixture;
      });
      if(!await toggle.isVisible()||!await toggle.evaluate(b=>{
        const r=b.getBoundingClientRect();
        return r.left>=0&&r.right<=innerWidth&&document.getElementById(b.getAttribute('aria-controls'))===document.querySelector('.ugr-list');
      }))throw Error('Control de lista inaccesible');
      await toggle.press('Enter');
      if((await keys()).join()!==ordered.join()||await toggle.getAttribute('aria-expanded')!=='true'||
        await toggle.textContent()!=='Volver a '+limit||(await page.locator('[data-list-info]').textContent()).includes('filas visibles'))
        throw Error('Ampliar alteró la selección o el aviso');
      await toggle.press('Space');
      if((await keys()).join()!==ordered.slice(0,limit).join()||await toggle.getAttribute('aria-expanded')!=='false'||
        !await toggle.evaluate(b=>b===document.activeElement)||await page.locator('[data-list-info]').textContent()!==info||
        !await page.evaluate(before=>window.listWrites===0&&before===localStorage.fixture,saved))
        throw Error('El límite, el foco o la personalización cambiaron al volver');
    }
    await page.locator('[data-limit]').selectOption('');
    if(!await toggle.isHidden())throw Error('El control de lista se mantuvo sin límite');
    check(await visible.count()===count&&requests.length===before,'Sin límite recupera todas con cero tráfico académico');
  }
  return {passed,timings,focusRequests:0};
}
