(() => {
  'use strict';
  if (document.getElementById('ugr-panel')) return;
  const C = UGCore, CFG = C.CONFIG, MODS = C.mods, ORIGIN = location.origin;
  const VERSION = chrome.runtime?.getManifest?.()?.version ?? '2.6.3';
  const session = C.identity(document);
  const prefix = `ugr2:${ORIGIN}:${session.userId}:`;
  const historyKey=prefix+'history', lockName='campus-ug-revamp:'+session.userId;
  const discoveredKey=prefix+'discovered';
  const discoveredEvidenceKey=prefix+'discoveredEvidence';
  const choiceStateKey=prefix+'choiceState';
  // Explicit production release gate (P3-B3-I1): stays false in production until P3-B3-I2 and activation authorization.
  const CHOICE_ACADEMIC_RELEASE_ENABLED=false;
  const manualLockName=lockName+':manual';
  const stampKey=prefix+'verification', queued=new Map();
  const presentationKey=prefix+'presentation', visitKey=prefix+'visits', visitLock=lockName+':visits';
  const handoffKey='ugr2:pending-panel-navigation';
  let visitHints=[], remoteValidated=false, checkArrival=true, visitCleanup=false;
  const arrivedAt=Date.now();
  let stamps={}, calendarTimes={}, calendarRefreshes={}, exhaustiveAt=0, refreshSessionAt=0, sessionFailedAt=0, sessionFailureStreak=0, history={schema:1,changes:[]};
  let failures={}, incidents=[], lastRun={};
  // Detalle local ligado al ciclo. Ni el historial ni el JSON copiado incluyen los meses.
  const calendarViews=new WeakMap();
  let lastRefreshBatchAt=0;
  const failurePhases=new Map();
  const TABS = C.categories.map((id,index)=>({id,label:['Próximas','Atrasadas','Entregadas','Pendientes','Sin verificar'][index]}));
  const TYPES = Object.entries({assign:'Tareas',quiz:'Cuestionarios',forum:'Foros',feedback:'Encuestas'});
  const DISCOVERED_MODS = { ...MODS, choice: 'Consulta' };
  const DISCOVERED_TYPE_FILTERS = [['all','Todas'],['assign','Tareas'],['quiz','Cuestionarios'],['feedback','Encuestas'],['choice','Consultas']];
  const categoryPreference=()=>preferences.mode==='custom'?'categories':'visibleTabs';
  const DATE_LABELS=['Dentro de 1 semana','Dentro de 1 mes','Hace 1 semana','Hace 1 mes'];
  const state = {items:[],tab:'proximas',loading:false,progress:'',error:'',store:{auto:{},manual:{}}};
  let preferences=C.presentation(), savedPreferences=preferences, pendingPreferences={};
  let presentationReady=false, savingPreferences=false, preferenceTimer;
  let closeGuide;
  let persistedHistoryJSON, persistedVerificationJSON;
  let persistedChoiceJSON, persistedDiscoveredEvidenceJSON;
  function canonicalStorageValue(value){
    if(value===null||typeof value!=='object')return value;
    if(Array.isArray(value))return value.map(item=>item===undefined?null:canonicalStorageValue(item));
    const out=Object.create(null);
    for(const k of Object.keys(value).sort()){
      const v=value[k];
      if(v!==undefined)out[k]=canonicalStorageValue(v);
    }
    return out;
  }
  const canonicalStorageJSON=value=>value===undefined?undefined:JSON.stringify(canonicalStorageValue(value));
  function createOwnStorageWriteTracker(canonicalJson,now=()=>performance.now()){
    const lifetimeMs=10_000;
    let active;
    function openScope(){
      const entries=[], pending=new Set();
      let closed=false, revision=0;
      const discardPending=()=>{
        const keys=new Set([...pending].map(token=>token.key));
        pending.clear();
        return keys;
      };
      const scope={
        get revision(){return revision;},
        get hasPending(){return pending.size>0;},
        expect(key,oldJson,newJson){
          if(closed||oldJson===newJson)return null;
          const token={key,oldJson,newJson,state:'open',expiresAt:now()+lifetimeMs,written:false};
          entries.push(token);
          return token;
        },
        written(token){
          if(!closed&&token)token.written=true;
        },
        cancel(token){
          if(!closed&&token)token.state='cancelled';
        },
        observe(key,change){
          const oldJson=canonicalJson(change.oldValue), newJson=canonicalJson(change.newValue);
          const matching=entries.filter(token=>token.key===key&&token.oldJson===oldJson&&token.newJson===newJson);
          const token=matching[0], at=now();
          if(matching.length!==1||token.state!=='open')return false;
          if(at>=token.expiresAt){
            token.state='expired';
            return false;
          }
          if(entries.slice(entries.indexOf(token)+1).some(later=>later.key===key&&later.state==='consumed'))return false;
          token.state='consumed';
          pending.add(token);
          revision++;
          return true;
        },
        confirm(data,expected){
          if(!pending.size)return true;
          const at=now(), latest=new Map();
          for(const token of pending){
            if(token.state!=='consumed'||!token.written||at>=token.expiresAt)return false;
            latest.set(token.key,token.newJson);
          }
          if([...latest].some(([key,value])=>expected[key]!==value)||
            !Object.keys(expected).every(key=>canonicalJson(data[key])===expected[key]))return false;
          pending.clear();
          return true;
        },
        discardPending,
        close(){
          if(closed)return new Set();
          closed=true;
          for(const token of entries)if(token.state==='open')token.state='expired';
          entries.length=0;
          if(active===scope)active=undefined;
          return discardPending();
        }
      };
      active=scope;
      return scope;
    }
    function classify(changes,allowedKeys){
      const candidates=new Set();
      if(!active)return candidates;
      for(const key of allowedKeys){
        const change=Object.hasOwn(changes,key)&&changes[key];
        if(change&&typeof change==='object'&&active.observe(key,change))candidates.add(key);
      }
      return candidates;
    }
    return {openScope,classify,clear:()=>active?.close()};
  }
  const ownStorageWrites=createOwnStorageWriteTracker(canonicalStorageJSON);
  let cache=C.empty(), stopped=false, running=null, runningTarget, renderTimer, timer;
  let runningMode, waitingLock, cancelled=false, cancelSerial=0;
  let periodicTimer, periodicAnchor=null, nextPeriodicRun=null, lastPeriodicRun=0, lastPeriodicResult=null;
  let periodicInterrupted=false;
  const controllers=new Set(), inflight=new Map();
  const discoveredChecks=new Map();
  const academicChoiceChecks=new Map();
  let discoveredEvidenceInvalidated=0, discoveredEvidenceViewInvalidated=0, discoveredEvidenceApplied=0;
  let discoveredPause, choiceAcademicPause;
  let discoveredEvidence=C.inspectDiscoveredEvidence(undefined,ORIGIN);
  let choiceAcademicState=C.inspectChoiceAcademicState(undefined,ORIGIN,session.userId);
  let choiceAcademicCalendar=C.consolidateChoiceCalendar({},ORIGIN);
  let choiceAcademicInvalidated=0, choiceAcademicApplied=0;
  const isAcademicChoiceEnabled=(inspected=choiceAcademicState)=>Boolean(
    CHOICE_ACADEMIC_RELEASE_ENABLED===true&&session.userId&&!inspected?.unsupportedFutureSchema&&
    inspected?.persisted?.policy?.academicEnabled===true
  );
  const isAcademicChoiceAutoVerifyEnabled=(inspected=choiceAcademicState)=>Boolean(
    isAcademicChoiceEnabled(inspected)&&inspected?.persisted?.policy?.autoVerifyEnabled===true
  );
  const discoveredUiChecks=new Map(), discoveredUiState=new Map();
  const metrics={requests:0,cacheHits:0,checks:0,renders:0,firstContentMs:null,syncMs:null};
  const started=performance.now();
  let observation=null, rowCoverage=new WeakMap(), diagnosticData;
  let discoveredSummary=null, discoveredCatalog=C.emptyDiscovered(), discoveredExpanded=false, discoveredTypeFilter='all';
  // An event advances its invalidation mark. Only a successful, current read advances the corresponding snapshot.
  let storageSeq=0, academicInvalidated=0, academicApplied=0, discoveredInvalidated=0, discoveredApplied=0;
  let storageReconciler=null, reconcileAttempts=0;
  const academicPending=()=>academicInvalidated>academicApplied;
  const storagePending=()=>academicPending()||discoveredInvalidated>discoveredApplied;
  const discoveredEvidencePending=()=>discoveredEvidenceViewInvalidated>discoveredEvidenceApplied;
  const choiceAcademicNeedsRead=()=>CHOICE_ACADEMIC_RELEASE_ENABLED===true&&choiceAcademicInvalidated>choiceAcademicApplied;
  const choiceAcademicPending=()=>choiceAcademicNeedsRead()&&!academicChoiceChecks.size;
  const canReconcileEvidence=()=>discoveredEvidencePending()&&!discoveredChecks.size;
  const evidenceVisuallyUncertain=discoveredEvidencePending;
  const anyStoragePending=()=>storagePending()||canReconcileEvidence()||choiceAcademicPending();
  let discoveredSection, discoveredToggle, discoveredCount, discoveredBody, discoveredFilters, discoveredList, discoveredAvailability, discoveredPauseBanner;
  const discoveredNodes=new Map();
  const gradesSeenInResponse=new WeakSet();
  const startupRead={storage:0,rebuild:0};
  function newObservation(){
    return {started:performance.now(), outcomes:new WeakMap(), session:'not_requested',
      timing:{lock:0,storage:0,rebuild:0,identityValidation:0,calendarParse:0,calendarMerge:0,
        activityQueue:0,detector:0,recoveryWall:0,persist:0,rows:0,calendarWall:0,activityWall:0},
      transport:Object.fromEntries(['session','calendar','activity'].map(stage=>[stage,
        {sent:0,inflight:0,success:0,failed:0,headersMs:0,bodyMs:0}])),
      attempts:0,failedAttempts:0,validViews:0,ambiguousViews:0,participationEvidence:0,availabilityEvidence:0,completionEvidence:0,gradeEvidence:0,
      visitedEligible:0,visitedSelected:0,visitedConsumed:0,outsideAdvanceWindow:0,
      planGroups:{pending:0,awaitingGrade:0,graded:0,retired:0},batchDeferred:0,cooldownDeferred:0,courtesyDeferred:0};
  }
  function elapsed(stage,since){
    if(observation)observation.timing[stage]+=performance.now()-since;
  }
  const coverageLabels={verifiedLive:'Vista comprobada ahora',attemptedFailed:'Comprobación incompleta',
    cachedFresh:'Resultado guardado',cachedDeferred:'Verificación aplazada',waitingBackoff:'En espera de recuperación',
    manualOnly:'Seguimiento manual',outOfCoverage:'Fuera de esta revisión'};
  function finishObservation(run,shared,individual=false){
    const groups=Object.fromEntries(Object.keys(coverageLabels).map(k=>[k,0]));
    const ages=[], active=new Set(), closes=new Map();
    for(const month of months()){
      const snapshot=cache.months[month.key];
      if(!snapshot)continue;
      const ids=new Set(snapshot.activeIds??snapshot.items.map(it=>it.id));
      for(const it of snapshot.items){
        const id=key(it);
        if(!ids.has(it.id))continue;
        active.add(id);
        if(!stamps[id]?.closedAt)continue;
        const close=it.closeAt??null;
        if(!closes.has(id))closes.set(id,close);
        else if(closes.get(id)!==close)closes.set(id,null);
      }
    }
    let missingDue=0,oldUngraded=0,archived=0;
    const now=Date.now();
    rowCoverage=new WeakMap();
    for(const it of state.items){
      const id=key(it), auto=state.store.auto[id], stamp=stamps[id], failure=failures[id];
      const waitingRetired=retiredModules.has(id)&&failure&&now<C.retiredRetryAt(failure);
      const group=run.outcomes.get(it)??(it.mod==='forum'||state.store.manual[id]!==undefined?'manualOnly':
        waitingRetired?'waitingBackoff':shared&&!individual&&active.has(id)&&auto&&!failure?'cachedFresh':'outOfCoverage');
      groups[group]++;
      rowCoverage.set(it,group);
      if(!it.due)missingDue++;
      if(stamp?.closedAt&&active.has(id)&&C.verificationDecision({item:it,status:auto,manual:state.store.manual[id],
        failure:failures[id],stamp,closeAt:it.mod==='feedback'?it.closeAt:closes.get(id),now})==='archive')archived++;
      if(it.due&&now-it.due*1000>CFG.refreshDueWindow&&['assign','quiz'].includes(it.mod)&&
          auto?.done&&auto.source==='moodle'&&!(stamp?.stateAt===auto.t&&stamp.grade))oldUngraded++;
      const t=verifiedAt(it,auto,stamp);
      const oldest=stamp?.gradeAt&&stamp.stateAt===auto?.t?Math.min(t,stamp.gradeAt):t;
      if(oldest>0&&oldest<=now)ages.push(now-oldest);
    }
    ages.sort((a,b)=>a-b);
    const mid=Math.floor(ages.length/2);
    return {totalKnown:state.items.length,coverage:groups,session:run.session,transport:run.transport,
      wallMs:performance.now()-run.started,stageMs:run.timing,activityAttempts:run.attempts,
      failedAttempts:run.failedAttempts,validViews:run.validViews,completionEvidence:run.completionEvidence,ambiguousViews:run.ambiguousViews,
      participationEvidence:run.participationEvidence,availabilityEvidence:run.availabilityEvidence,
      visitedEligible:run.visitedEligible,visitedSelected:run.visitedSelected,visitedConsumed:run.visitedConsumed,
      outsideAdvanceWindow:run.outsideAdvanceWindow,
      gradeEvidence:run.gradeEvidence,sharedResult:shared,planGroups:run.planGroups,
      oldestVerifiedAgeMs:ages.at(-1)??null,medianVerifiedAgeMs:ages.length?(ages[mid]+ages[(ages.length-1)>>1])/2:null,
      retired:retiredModules.size,missingDue,oldUngraded,archived,batchDeferred:run.batchDeferred,cooldownDeferred:run.cooldownDeferred,courtesyDeferred:run.courtesyDeferred};
  }
  function coverageSummary(){
    const r=lastRun.observation;
    if(state.loading&&!stopped)return preferences.position==='hidden'?state.progress:'Revisión en curso · Se muestran los resultados disponibles';
    if(stopped||!session.userId||r&&['failed','deferred','shared_wait'].includes(r.session))return 'Revisión incompleta · No se pudo confirmar la sesión';
    if(lastRun.persistFailed)return 'Sincronización incompleta · No se guardaron los resultados';
    const extraordinary=lastRun.academicChoice?.extraordinaryOrdinary;
    if(!lastRun.cancelled&&extraordinary!==undefined&&extraordinary!==null&&extraordinary!=='committed'){
      if(extraordinary==='not_committed')return 'Sincronización incompleta · No se confirmaron los cambios del calendario';
      if(extraordinary==='committed_with_calendar_pending')return 'Sincronización incompleta · Cambios parciales confirmados · Hay meses del calendario pendientes';
      return 'Sincronización incompleta · No se pudo confirmar el estado del calendario';
    }
    if(!r)return 'Mostrando los resultados disponibles';
    const g=r.coverage;
    const postponed=n=>n&&n+(n===1?' aplazada':' aplazadas');
    let deferred=postponed(g.cachedDeferred+g.waitingBackoff);
    // Explicar solo los adelantos del último clic con un desglose completo.
    // Los errores pendientes de recuperación tienen su propia espera.
    const {batchDeferred,cooldownDeferred,courtesyDeferred}=r;
    if(!CHOICE_ACADEMIC_RELEASE_ENABLED&&lastRun.mode==='refresh'&&!lastRun.cancelled&&
        g.cachedDeferred>0&&g.cachedDeferred===lastRun.refreshDeferred&&
        g.cachedDeferred===batchDeferred+cooldownDeferred+courtesyDeferred){
      deferred=joinStatus(
        batchDeferred&&postponed(batchDeferred)+' por el límite de esta actualización',
        cooldownDeferred&&postponed(cooldownDeferred)+' por el intervalo de '+CFG.refreshInterval/1000+' s entre revisiones anticipadas',
        courtesyDeferred&&postponed(courtesyDeferred)+' por una incidencia al consultar Moodle',
        g.waitingBackoff&&g.waitingBackoff+' en espera de recuperación');
    }
    return [lastRun.cancelled?'Revisión interrumpida':'Actividades conocidas',g.verifiedLive+(g.verifiedLive===1?' comprobada ahora':' comprobadas ahora'),g.cachedFresh&&g.cachedFresh+' con datos guardados',
      deferred,
      g.attemptedFailed&&g.attemptedFailed+' sin resultado nuevo',g.manualOnly&&g.manualOnly+(g.manualOnly===1?' manual':' manuales'),
      g.outOfCoverage&&g.outOfCoverage+' fuera de esta revisión',
      lastRun.calendarRequested&&lastRun.calendarRequested+(lastRun.calendarRequested===1?' mes consultado':' meses consultados'),
      lastRun.calendarReused&&lastRun.calendarReused+(lastRun.calendarReused===1?' mes con datos guardados':' meses con datos guardados')].filter(Boolean).join(' · ');
  }
  // A stage can finish before the next batched row render.
  function showProgress(message){
    if(stopped||state.progress===message)return;
    state.progress=message;
    ui('.ugr-note').textContent=message;
    if(preferences.position==='hidden')ui('[data-coverage-summary]').textContent=message;
  }
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const key=it=>it.mod+':'+it.cmid;
  const connectionMessages={
    ACCOUNT_CHANGED:'Cuenta distinta en Moodle. Vuelve a abrir el Área personal.',
    SESSION_EXPIRED:'Sesión caducada. Inicia sesión en Moodle y recarga el Área personal.',
    IDENTITY_MISSING:'No se pudo confirmar tu cuenta de Moodle. Recarga el Área personal.',
    IDENTITY_CONFLICT:'No se pudo confirmar tu cuenta de Moodle. Recarga el Área personal.',
    REDIRECT:'No se pudo comprobar tu sesión. Vuelve al Área personal y pulsa Actualizar.',
    NETWORK:'No se pudo conectar con Moodle. Puedes volver a intentar.',
    TIMEOUT:'Moodle tardó demasiado en responder. Puedes volver a intentar.',
    HTTP:'Moodle no pudo responder a la solicitud. Puedes volver a intentar.'
  };
  const sessionWaiting='La sesión está en espera tras un problema con Moodle.';
  function localDataMessage(error){
    if(error.message?.includes('versión más reciente'))return 'Tus datos se guardaron con una versión más reciente. Actualiza la extensión.';
    return 'No se pudo leer la información guardada. Recarga el Área personal.';
  }
  function fail(message){state.error=message; schedule();}
  function sessionIsCurrent(){
    if(stopped)return false;
    if(C.identity(document).userId===session.userId)return true;
    stop(undefined,'ACCOUNT_CHANGED');
    return false;
  }
  function assertSession(){
    if(!sessionIsCurrent())throw C.problem('ACCOUNT_CHANGED');
  }
  async function sessionStorageOperation(operation){
    assertSession();
    try{return await operation();}
    finally{assertSession();}
  }
  function stop(message='La sesión cambió o caducó. Recarga el Área personal.',code){
    if(stopped)return;
    stopped=true;
    closeGuide?.();
    ownStorageWrites.clear();
    const activeUiChecks=[...discoveredUiChecks.values()];
    discoveredUiChecks.clear();
    for(const check of activeUiChecks)check.controller.abort();
    discoveredUiState.clear();
    const activeChecks=[...discoveredChecks.values()];
    discoveredChecks.clear();
    for(const check of activeChecks)check.controller.abort();
    const activeAcademicChecks=[...academicChoiceChecks.values()];
    academicChoiceChecks.clear();
    for(const check of activeAcademicChecks)check.controller.abort();
    discoveredPause=undefined;
    choiceAcademicPause=undefined;
    waitingLock?.abort();storageReconciler?.abort();controllers.forEach(controller=>controller.abort());
    clearInterval(timer);clearTimeout(renderTimer);clearTimeout(preferenceTimer);
    renderTimer=null;preferenceTimer=null;reconcileAttempts=0;
    academicApplied=academicInvalidated;discoveredApplied=discoveredInvalidated;
    discoveredEvidenceApplied=discoveredEvidenceViewInvalidated;
    choiceAcademicApplied=choiceAcademicInvalidated;
    discoveredEvidence=C.inspectDiscoveredEvidence(undefined,ORIGIN);
    choiceAcademicState=C.inspectChoiceAcademicState(undefined,ORIGIN,session.userId);
    choiceAcademicCalendar=C.consolidateChoiceCalendar({},ORIGIN);
    remoteValidated=false;visitHints=[];visitCleanup=false;checkArrival=false;
    discoveredSummary=null;discoveredCatalog=C.emptyDiscovered();discoveredExpanded=false;discoveredTypeFilter='all';
    clearDiscoveredView();
    cache=C.empty();history={schema:1,changes:[]};stamps={};calendarTimes={};calendarRefreshes={};
    persistedHistoryJSON=undefined;
    persistedVerificationJSON=undefined;
    persistedChoiceJSON=undefined;
    persistedDiscoveredEvidenceJSON=undefined;
    exhaustiveAt=0;refreshSessionAt=0;sessionFailedAt=0;sessionFailureStreak=0;lastRefreshBatchAt=0;
    state.items=[];retiredModules.clear();plainTitles.clear();state.store={auto:{},manual:{}};
    failures=code?{session:C.failureRecord(C.problem(code))}:{};
    incidents=[];failurePhases.clear();rowCoverage=new WeakMap();
    // Retain only the generic disposition of an interrupted operation for diagnostics.
    lastRun=state.loading?{
      checked:0,retriesAttempted:code==='SESSION_EXPIRED'?(observation?.retriesAttempted??0):0,
      durationMs:observation?Math.round(performance.now()-observation.started):0,
      observation:{session:code?'failed':'not_requested',totalKnown:0,coverage:{},
        stageMs:{calendarWall:0,activityWall:0},
        transport:{session:{sent:observation?.transport.session.sent??0},calendar:{sent:0},activity:{sent:0}}},
      discovery:{write:'discarded',...(observation?.validViews===0?{attempted:0}:{})}
    }:{};
    lastPeriodicRun=0;lastPeriodicResult=null;
    state.loading=false;state.progress='Sincronización detenida.';state.error=message;
    preferences=C.presentation({schema:1,position:preferences.position});
    savedPreferences=preferences;pendingPreferences={};
    titleInput.value=preferences.title;
    displayDateRange(true);displayTerm(true);
    ui('[data-presentation-error]').textContent='';
    ui('[data-copy-result]').textContent='';
    schedulePeriodic();updateAppearance();
    render();
    invalidateRenderedDiagnostic();
  }
  async function request(url, options={}, timeoutMs=CFG.timeout, signal, withMeta=false, pauseScope=null, control=null) {
    assertSession();
    const wasCancelled=()=>signal?signal.aborted:cancelled;
    if(wasCancelled())throw C.problem('CANCELLED');
    if(!C.allowsRequest(url,options,ORIGIN))throw C.problem('DESTINATION');
    const effPauseScope=pauseScope??(signal?'complementary':null);
    const id=url+(options.body||'');
    const stage=options.body?'calendar':url===ORIGIN+'/my/'?'session':'activity';
    const net=signal?undefined:observation?.transport[stage];
    if(!signal&&!withMeta&&inflight.has(id)){if(net)net.inflight++;return inflight.get(id);}
    const job=(async()=>{
      const controller=new AbortController();
      if(!signal)controllers.add(controller);
      const abort=()=>controller.abort();
      signal?.addEventListener('abort',abort,{once:true});
      const requestStart=performance.now();
      let phase='headers', headersMs, http;
      // Gana el primer aborto observable, incluso si el transporte termina tarde.
      let timedOut=false;
      const timeout=setTimeout(()=>{
        if(controller.signal.aborted)return;
        timedOut=true;
        controller.abort();
      },timeoutMs);
      const concurrency=controllers.size;
      const timeoutError=()=>C.problem('TIMEOUT',{phase,elapsedMs:Math.round(performance.now()-requestStart),
        headersMs:headersMs===undefined?undefined:Math.round(headersMs),http,timeoutMs,concurrency});
      const checkAbort=()=>{
        if(timedOut)throw timeoutError();
        if(controller.signal.aborted||wasCancelled())throw C.problem('CANCELLED');
      };
      try{
        checkAbort();
        if(control?.dispatch && !control.dispatch())return null;
        metrics.requests++;if(net)net.sent++;
        const response=await fetch(url,{...options,credentials:'same-origin',redirect:'manual',signal:controller.signal});
        control?.observe?.();
        headersMs=performance.now()-requestStart;
        assertSession();
        // Conservar redirecciones y errores HTTP, en particular la espera de un 429.
        if(response.type==='opaqueredirect' || response.redirected===true || (response.status>=300 && response.status<400))throw C.problem('REDIRECT');
        if(!response.ok){
          const receivedAt=response.status===429&&effPauseScope==='choice_academic'&&control?.pauseTime
            ?control.pauseTime():Date.now();
          const error=C.problem('HTTP',{http:response.status,...C.retryAfter(response.headers.get('Retry-After'),receivedAt)});
          if((effPauseScope==='complementary'||effPauseScope==='choice_academic')&&response.status===429&&error.details.retryAfterMs>0){
            assertSession();
            const candidatePause={at:receivedAt,retryAt:receivedAt+error.details.retryAfterMs};
            if(C.mergeDiscoveredPause(C.emptyDiscoveredEvidence(),candidatePause,receivedAt)){
              error.pause429=candidatePause;
              if(effPauseScope==='choice_academic')rememberChoiceAcademicPause(error.pause429);
              else rememberDiscoveredPause(error.pause429);
            }
          }
          throw error;
        }
        checkAbort();
        let responseUrl, responseRedirected;
        if(withMeta){
          if(typeof response.url!=='string'||response.redirected!==false||(response.type!=='basic'&&response.type!=='default'))
            throw C.problem('VIEW_MISMATCH');
          responseUrl=response.url;
          responseRedirected=response.redirected;
        }
        phase='body';
        headersMs=Math.round(headersMs);
        http=response.status;
        const text=await response.text();
        control?.observe?.();
        assertSession();
        checkAbort();
        if(net)net.success++;
        return withMeta
          ? Object.freeze({html:text,transport:Object.freeze({url:responseUrl,redirected:responseRedirected,origin:ORIGIN})})
          : text;
      }catch(e){
        if(net)net.failed++;
        assertSession();
        if(Object.hasOwn(C.ERROR_LABELS,e?.code))throw e;
        checkAbort();
        if(e instanceof TypeError)throw C.problem('NETWORK');
        throw e;
      }finally{if(net){const total=performance.now()-requestStart;net.headersMs+=headersMs??total;net.bodyMs+=Math.max(0,total-(headersMs??total));}clearTimeout(timeout);controllers.delete(controller);signal?.removeEventListener('abort',abort);}
    })();
    if(signal||withMeta)return job;
    inflight.set(id,job);
    try{return await job;}finally{inflight.delete(id);}
  }
  function knownVisitIds(){
    const ids=new Set(state.items.filter(it=>C.visitTarget(it.url,ORIGIN)===key(it)).map(key));
    if(isAcademicChoiceEnabled()){
      for(const calItem of choiceAcademicCalendar.items){
        if(C.visitTarget(calItem.url,ORIGIN,true)===calItem.key)ids.add(calItem.key);
      }
    }
    return ids;
  }
  // A short independent lock lets a click complete during a long synchronization.
  async function updateVisits({add=[],reads,prune=false}={}){
    return navigator.locks.request(visitLock,async()=>{
      assertSession();
      const raw=(await sessionStorageOperation(()=>chrome.storage.local.get(visitKey)))[visitKey];
      assertSession();
      const known=knownVisitIds(), now=Date.now(), allowChoice=isAcademicChoiceEnabled();
      // A click can originate in a tab with an older catalogue. Prune membership
      // only after reading the account under its synchronization lock.
      const retain=prune?known:new Set([...(Array.isArray(raw)?raw:[]),...add].map(v=>v?.id));
      const live=C.liveVisits(raw,retain,now,allowChoice);
      const keep=live.filter(v=>!(reads?.get(v.id)>=v.t));
      if(remoteValidated)keep.push(...add.filter(v=>known.has(v.id)));
      const next=C.liveVisits(keep,retain,now,allowChoice);
      if(next.length){
        if(JSON.stringify(next)!==JSON.stringify(raw))await sessionStorageOperation(()=>chrome.storage.local.set({[visitKey]:next}));
      }else if(raw!==undefined)await sessionStorageOperation(()=>chrome.storage.local.remove(visitKey));
      assertSession();
      visitHints=C.liveVisits(next,known,now,allowChoice);
      return reads?live.filter(v=>reads.get(v.id)>=v.t).length:0;
    });
  }
  function arrivalHints(){
    if(!checkArrival)return [];
    checkArrival=false;
    let bridge;
    try{
      const raw=sessionStorage.getItem(handoffKey);
      if(raw){sessionStorage.removeItem(handoffKey);bridge=JSON.parse(raw);}
    }catch{}
    const known=knownVisitIds();
    if(bridge&&bridge.account!==session.userId)return [];
    const arrivals=C.liveVisits([bridge],known,Date.now()).filter(v=>!(stamps[v.id]?.t>=v.t));
    if(performance.getEntriesByType('navigation')[0]?.type==='navigate'){
      const id=C.visitTarget(document.referrer,ORIGIN);
      if(known.has(id)&&id!==bridge?.id)arrivals.push({id,t:arrivedAt});
    }
    return arrivals;
  }
  function captureVisit(event){
    if(!event.isTrusted||event.defaultPrevented||!remoteValidated||stopped||
        event.button!==(event.type==='auxclick'?1:0))return;
    const link=event.target.closest?.('.ugr-main > a'), row=link?.closest('li.ugr-item');
    const id=link&&C.visitTarget(link.href,ORIGIN);
    if(!id||row?.dataset.id!==id||nodes.get(id)!==row||!knownVisitIds().has(id))return;
    try{assertSession();}catch{return;}
    const hint={id,t:Date.now()};
    // A native same-tab navigation may discard a queued lock. Revalidate the
    // one-use tab handoff on return, including its owner and known activity.
    const sameTab=event.type==='click'&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&(!link.target||link.target==='_self');
    const bridge=JSON.stringify({...hint,account:session.userId});
    if(sameTab){try{sessionStorage.setItem(handoffKey,bridge);}catch{}}
    updateVisits({add:[hint]}).then(schedule).catch(()=>{});
  }
  async function readCache(timing=observation?.timing, preserveRows=false){
    const begin=performance.now();
    const storage=chrome.storage.local;
    const cacheInvalidatedSeq=()=>Math.max(
      academicInvalidated,discoveredInvalidated,discoveredEvidenceViewInvalidated,
      CHOICE_ACADEMIC_RELEASE_ENABLED===true?choiceAcademicInvalidated:0
    );
    let readSeq, data;
    for(let attempt=0;attempt<2;attempt++){
      readSeq=++storageSeq;
      data=await sessionStorageOperation(async()=>{
        let keys;
        if(typeof storage.getKeys==='function'){
          try{keys=await storage.getKeys();}catch{/* Fall back to the legacy read if enumeration is unavailable. */}
        }
        assertSession();
        const accountKey=key=>key.startsWith(prefix);
        if(Array.isArray(keys))return storage.get(keys.filter(accountKey));
        return Object.fromEntries(Object.entries(await storage.get(null)).filter(([key])=>accountKey(key)));
      });
      if(attempt===0&&cacheInvalidatedSeq()>readSeq)continue;
      break;
    }
    if(timing)timing.storage+=performance.now()-begin;
    const rebuilt=performance.now();
    assertSession();
    if(cacheInvalidatedSeq()>readSeq)throw C.problem('STORAGE');
    if(readSeq<academicApplied)return;
    const saved=C.readState(data,prefix,ORIGIN);
    const stored=data[stampKey];
    if(stored!==undefined && (stored?.schema!==1||!stored.records||typeof stored.records!=='object'||Array.isArray(stored.records)))throw new Error('Formato de verificaciones no compatible.');
    persistedHistoryJSON=canonicalStorageJSON(data[historyKey]);
    persistedVerificationJSON=canonicalStorageJSON(stored);
    ({cache,failures,history}=saved);
    stamps={};
    lastRefreshBatchAt=Number.isSafeInteger(stored?.lastRefreshBatchAt)&&stored.lastRefreshBatchAt>0&&stored.lastRefreshBatchAt<=Date.now()
      ? stored.lastRefreshBatchAt:0;
    lastPeriodicRun=Number.isFinite(stored?.lastPeriodicRun)&&stored.lastPeriodicRun>0&&stored.lastPeriodicRun<=Date.now()
      ? stored.lastPeriodicRun:0;
    exhaustiveAt=Number.isFinite(stored?.exhaustiveAt)&&stored.exhaustiveAt<=performance.timeOrigin+performance.now()
      ? stored.exhaustiveAt:0;
    calendarRefreshes={};
    const observedNow=performance.timeOrigin+performance.now();
    refreshSessionAt=Number.isFinite(stored?.refreshSessionAt)&&stored.refreshSessionAt>0&&stored.refreshSessionAt<=observedNow
      ? stored.refreshSessionAt:0;
    sessionFailedAt=failures.session&&Number.isFinite(stored?.sessionFailedAt)&&stored.sessionFailedAt>0&&stored.sessionFailedAt<=observedNow
      ? stored.sessionFailedAt:0;
    sessionFailureStreak=failures.session&&Number.isSafeInteger(stored?.sessionFailureStreak)&&stored.sessionFailureStreak>0
      ? Math.min(stored.sessionFailureStreak,10):0;
    calendarTimes={};
    let unbackedCalendarStamp=false;
    for(const [month,t] of Object.entries(stored?.calendar??{})){
      if(!Number.isFinite(t)||t>Date.now())continue;
      const acquiredAt=cache.months[month]?.t??0;
      // A verification stamp alone cannot certify the membership stored in history.
      if(t>acquiredAt){
        unbackedCalendarStamp=true;
        calendarTimes[month]=0;
      }else if(cache.months[month]){
        calendarTimes[month]=acquiredAt;
      }
    }
    if(unbackedCalendarStamp)exhaustiveAt=refreshSessionAt=0;
    for(const {key,historical} of months()){
      const t=stored?.calendarRefreshes?.[key];
      const acquiredAt=calendarTimes[key];
      if(!historical && acquiredAt>0 && stored?.calendar?.[key]===acquiredAt &&
        Number.isFinite(t) && t>0 && t<=observedNow)calendarRefreshes[key]=t;
    }
    for(const [id,v] of Object.entries(stored?.records??{})){
      if(!/^(assign|quiz|feedback):\d+$/.test(id)||!Number.isFinite(v?.t)||v.t>Date.now()||!Number.isFinite(v.stateAt)||v.stateAt>v.t)continue;
      const grade=/^(assign|quiz):/.test(id)&&C.gradeText(v.grade);
      stamps[id]={t:v.t,stateAt:v.stateAt,closedAt:Number.isSafeInteger(v.closedAt)&&v.closedAt>0?v.closedAt:null,
        observedAt:Number.isFinite(v.observedAt)?v.observedAt:0,...(grade?{grade}:{}),
        ...(grade&&Number.isFinite(v.gradeAt)&&v.gradeAt>0&&v.gradeAt<=v.t?{gradeAt:v.gradeAt}:{}),
        ...(id.startsWith('quiz:')&&v.quizUnfinished===true?{quizUnfinished:true}:{}),
        ...(v.quizSelectorRevision===1?{quizSelectorRevision:1}:{})};
    }
    // A local reread of the same rows must preserve the in-memory coverage of the current verification.
    const previousRows=preserveRows?new Map(state.items.map(it=>[key(it),it])):null;
    state.store={auto:cache.auto,manual:saved.manual};
    collect();
    if(previousRows)state.items=state.items.map(it=>{
      const previous=previousRows.get(key(it)), entries=Object.entries(it);
      return previous&&Object.keys(previous).length===entries.length&&entries.every(([field,value])=>previous[field]===value)?previous:it;
    });
    academicApplied=readSeq;
    if(CHOICE_ACADEMIC_RELEASE_ENABLED===true&&applyChoiceAcademicRaw(data[choiceStateKey],readSeq)){
      persistedChoiceJSON=canonicalStorageJSON(data[choiceStateKey]);
    }
    applyDiscoveredRaw(data[discoveredKey],readSeq);
    if(applyDiscoveredEvidenceRaw(data[discoveredEvidenceKey],readSeq)&&CHOICE_ACADEMIC_RELEASE_ENABLED===true&&!discoveredChecks.size){
      persistedDiscoveredEvidenceJSON=canonicalStorageJSON(data[discoveredEvidenceKey]);
    }
    const rawVisits=data[visitKey];
    visitHints=rawVisits===undefined?[]:C.liveVisits(rawVisits,knownVisitIds(),Date.now(),isAcademicChoiceEnabled());
    visitCleanup=rawVisits!==undefined&&(!visitHints.length||JSON.stringify(rawVisits)!==JSON.stringify(visitHints));
    if(timing)timing.rebuild+=performance.now()-rebuilt;
  }
  const months=C.calendarMonths;
  const titleEntity=document.createElement('textarea');
  let plainTitles=new Map(), retiredModules=new Set();
  function collect(){
    const map=new Map(), windows=new Map(), quizCloses=new Map();
    const listed=new Map();
    for(const month of Object.values(cache.months)){
      const active=month.activeIds?new Set(month.activeIds):null;
      for(const it of month.items){
        const id=key(it);
        if(!map.has(id)||map.get(id).synced<=it.synced)map.set(id,it);
        if((!active||active.has(it.id))&&(!listed.has(id)||listed.get(id).synced<=it.synced))listed.set(id,it);
        if(it.mod==='quiz'&&it.closeAt!=null&&(!active||active.has(it.id))){
          if(!quizCloses.has(id))quizCloses.set(id,new Map());
          const closes=quizCloses.get(id);
          closes.set(it.closeAt,Math.max(closes.get(it.closeAt)??0,it.synced));
        }
        if(it.mod!=='feedback'||(active&&!active.has(it.id)))continue;
        if(!windows.has(id))windows.set(id,{open:new Set(),close:new Set()});
        if(it.openAt!=null)windows.get(id).open.add(it.openAt);
        if(it.closeAt!=null)windows.get(id).close.add(it.closeAt);
      }
    }
    retiredModules=new Set([...map.keys()].filter(id=>!listed.has(id)));
    // Prefer the current event even when another month retains an obsolete deadline.
    for(const [id,it] of listed)map.set(id,it);
    const nextTitles=new Map();
    state.items=[...map.values()].map(it=>{
      const closes=quizCloses.get(key(it));
      if(closes){
        const [[closeAt,synced]]=closes;
        it={...it,quizCalendarCloseAt:closeAt,quizCalendarCloseSynced:synced,quizCalendarConflict:closes.size>1};
      }
      if(it.mod==='feedback'){
        const dates=windows.get(key(it));
        const [openAt=null]=dates?.open??[], [closeAt=null]=dates?.close??[];
        const conflict=dates?.open.size>1||dates?.close.size>1||(openAt!=null&&closeAt!=null&&openAt>=closeAt);
        it={...it,openAt:conflict?null:openAt,closeAt:conflict?null:closeAt,due:conflict||closeAt==null?null:closeAt/1000,conflict};
      }
      const name=nextTitles.get(it.name)??plainTitles.get(it.name)??it.name.replace(
        /&(?:#[0-9]{1,10}|#x[0-9a-f]{1,8}|[a-z][a-z0-9]{1,31});/gi,entity=>{
          titleEntity.innerHTML=entity;
          return titleEntity.textContent;
        });
      nextTitles.set(it.name,name);
      return name===it.name?it:{...it,name};
    });
    plainTitles=nextTitles;
    if(state.items.length && metrics.firstContentMs===null) metrics.firstContentMs=Math.round(performance.now()-started);
  }
  function invalidateRenderedDiagnostic(){
    const diag=ui('#ugr-diagnostic'), pre=ui('#ugr-diagnostics');
    if(diag?.open)writeDiagnostic();
    else if(pre?.textContent)pre.textContent='';
    if(ui('[data-diagnostic-dates]'))displayDiagnosticDates();
  }
  function computeDiscoveredChoiceSummary(now){
    if(stopped||!session.userId)return null;
    let catalogCount=0, checkedCount=0, confirmedCurrent=0, historicalOnly=0, unconfirmedReopened=0, unknown=0, failures=0;
    for(const entry of Object.values(discoveredCatalog?.items||{})){
      if(entry?.mod==='choice')catalogCount++;
    }
    // La lectura pudo ocurrir durante un retroceso del reloj. En las entradas
    // validadas por el núcleo, discoveredAt <= at <= observedAt.
    for(const entry of Object.values(discoveredEvidence.persisted.items)){
      if(entry.binding.mod!=='choice'||entry.attempt.observedAt>now)continue;
      checkedCount++;
      const res=entry.attempt?.result;
      if(res==='failure'||res==='unverified_identity'||res==='conflict')failures++;
      const ch=entry.choice;
      if(!ch)continue;
      const isHist=res!=='confirmed'||entry.evidence?.at!==entry.attempt?.at||
        ch.lastObservedAt!==entry.attempt?.observedAt||
        (ch.status==='confirmed_current'&&!['confirmed','partial'].includes(ch.provenance?.quality));
      if(ch.status==='confirmed_current'&&!isHist)confirmedCurrent++;
      else if(ch.status==='unconfirmed_reopened'&&!isHist)unconfirmedReopened++;
      else if(ch.lastConfirmedParticipation==='answered')historicalOnly++;
      else unknown++;
    }
    if(!catalogCount&&!checkedCount)return null;
    return {catalogCount,checkedCount,confirmedCurrent,historicalOnly,unconfirmedReopened,unknown,failures};
  }
  function clearDiscoveredView(){
    if(!discoveredSection)return;
    discoveredSection.hidden=true;
    discoveredAvailability.hidden=true;
    if(discoveredPauseBanner){discoveredPauseBanner.hidden=true;discoveredPauseBanner.textContent='';}
    if(discoveredFilters){discoveredFilters.hidden=true;discoveredFilters.textContent='';discoveredFilters.dataset.signature='';}
    discoveredBody.hidden=true;
    discoveredToggle.setAttribute('aria-expanded','false');
    if(discoveredCount.textContent!=='0')discoveredCount.textContent='0';
    if(discoveredNodes.size||discoveredList.childElementCount){
      discoveredList.textContent='';
      discoveredNodes.clear();
    }
  }
  function applyDiscoveredState(catalog,seq){
    if(stopped||academicPending()||seq<discoveredInvalidated||seq<=discoveredApplied)return false;
    discoveredApplied=seq;
    discoveredCatalog=catalog;
    discoveredSummary={count:Object.keys(catalog.items).length,
      status:catalog.unsupportedFutureSchema?'future_schema':catalog.overLimit?'over_limit':'ready'};
    return true;
  }
  function applyDiscoveredRaw(raw,seq){
    if(stopped||academicPending()||seq<discoveredInvalidated||seq<=discoveredApplied)return false;
    try{
      return applyDiscoveredState(C.cleanDiscovered(raw,ORIGIN),seq);
    }catch{
      discoveredApplied=seq;
      discoveredCatalog=C.emptyDiscovered();
      discoveredSummary={status:'unavailable'};
      return true;
    }
  }
  function applyDiscoveredEvidenceRaw(raw,seq){
    if(stopped||academicPending()||seq<discoveredEvidenceViewInvalidated||seq<=discoveredEvidenceApplied)return false;
    const now=Date.now();
    try{
      const inspected=C.inspectDiscoveredEvidence(raw,ORIGIN,now);
      if(discoveredChecks.size){
        const nextPersisted={...inspected.persisted,items:{...inspected.persisted.items}};
        const nextEligible={...inspected.eligible,items:{...inspected.eligible.items}};
        for(const activeId of discoveredChecks.keys()){
          if(Object.hasOwn(discoveredEvidence.persisted.items,activeId))
            nextPersisted.items[activeId]=discoveredEvidence.persisted.items[activeId];
          else delete nextPersisted.items[activeId];
          if(Object.hasOwn(discoveredEvidence.eligible.items,activeId))
            nextEligible.items[activeId]=discoveredEvidence.eligible.items[activeId];
          else delete nextEligible.items[activeId];
        }
        discoveredEvidence={...inspected,persisted:nextPersisted,eligible:nextEligible};
        discoveredEvidenceViewInvalidated=Math.max(discoveredEvidenceViewInvalidated,++storageSeq);
      }else{
        discoveredEvidenceApplied=seq;
        discoveredEvidence=inspected;
      }
      if(inspected.eligible.pause429)rememberDiscoveredPause(inspected.eligible.pause429);
      for(const [id,uiSt] of discoveredUiState){
        if(discoveredChecks.has(id))continue;
        const persisted=inspected.persisted.items[id];
        if(uiSt.record){
          if(!persisted||!C.sameDiscoveredBinding(persisted.binding,uiSt.record.binding)||persisted.attempt.observedAt!==uiSt.record.attempt.observedAt){
            discoveredUiState.delete(id);
          }else if(seq>=(uiSt.seq??0)){
            if(uiSt.status==='shared'||uiSt.status==='waiting'){
              const {record:_,...rest}=uiSt;
              discoveredUiState.set(id,rest);
            }else{
              discoveredUiState.delete(id);
            }
          }
        }else if(persisted&&persisted.attempt.observedAt>=uiSt.at){
          discoveredUiState.delete(id);
        }
      }
      return true;
    }catch{
      discoveredEvidenceApplied=seq;
      discoveredEvidence=C.inspectDiscoveredEvidence(undefined,ORIGIN,now);
      return true;
    }
  }
  function consolidateEligibleChoice(inspected,now=Date.now()){
    if(!isAcademicChoiceEnabled(inspected))return C.consolidateChoiceCalendar({},ORIGIN);
    return C.consolidateChoiceCalendar(inspected.eligible.months,ORIGIN,{
      now,
      activeMonthKeys:months(now).map(m=>m.key)
    });
  }
  function applyChoiceAcademicRaw(raw,seq,forceUnderLock=false){
    if(CHOICE_ACADEMIC_RELEASE_ENABLED!==true||stopped||(!forceUnderLock&&academicPending())||seq<choiceAcademicInvalidated||seq<=choiceAcademicApplied)return false;
    const now=Date.now();
    try{
      const inspected=C.inspectChoiceAcademicState(raw,ORIGIN,session.userId,now);
      choiceAcademicApplied=seq;
      choiceAcademicState=inspected;
      choiceAcademicCalendar=consolidateEligibleChoice(inspected,now);
      if(inspected.eligible.pause429)rememberChoiceAcademicPause(inspected.eligible.pause429);
      return true;
    }catch{
      choiceAcademicApplied=seq;
      choiceAcademicState=C.inspectChoiceAcademicState(undefined,ORIGIN,session.userId,now);
      choiceAcademicCalendar=C.consolidateChoiceCalendar({},ORIGIN);
      return true;
    }
  }
  function reconcileStorage(newOpportunity=false){
    if(stopped||!session.userId||!anyStoragePending())return;
    // One retry per notification or explicit opportunity. A failed read leaves both invalidation marks intact.
    if(newOpportunity)reconcileAttempts=2;
    if(running||storageReconciler||!reconcileAttempts)return;
    const controller=new AbortController();
    storageReconciler=controller;
    void (async()=>{
      try{
        while(!stopped&&!running&&anyStoragePending()&&reconcileAttempts>0){
          reconcileAttempts--;
          try{
            if(academicPending()){
              if(!navigator.locks)return;
              await navigator.locks.request(lockName,{signal:controller.signal},async()=>{
                if(!academicPending())return;
                await readCache(undefined,true);
                schedulePeriodic();
                schedule();
              });
            }else{
              const seq=++storageSeq;
              const keys=[];
              if(discoveredInvalidated>discoveredApplied)keys.push(discoveredKey);
              if(canReconcileEvidence())keys.push(discoveredEvidenceKey);
              if(choiceAcademicPending())keys.push(choiceStateKey);
              if(!keys.length)break;
              const data=await sessionStorageOperation(()=>chrome.storage.local.get(keys.length===1?keys[0]:keys));
              assertSession();
              let updated=false;
              if(keys.includes(choiceStateKey)&&applyChoiceAcademicRaw(data[choiceStateKey],seq))updated=true;
              if(keys.includes(discoveredKey)&&applyDiscoveredRaw(data[discoveredKey],seq))updated=true;
              if(keys.includes(discoveredEvidenceKey)&&applyDiscoveredEvidenceRaw(data[discoveredEvidenceKey],seq))updated=true;
              if(updated)renderDiscovered();
            }
          }catch{
            if(!sessionIsCurrent())return;
          }
        }
      }finally{
        storageReconciler=null;
        if(!stopped&&sessionIsCurrent()&&evidenceVisuallyUncertain())renderDiscovered();
      }
    })();
  }
  function calendarSnapshotMeta(){
    const known=new Set(), courseNames=new Map(), seenRank=new Map();
    for(const month of Object.values(cache.months)){
      const active=month.activeIds?new Set(month.activeIds):null;
      for(const it of month.items){
        known.add(key(it));
        if(!Number.isSafeInteger(it.courseId)||it.courseId<=0)continue;
        const name=typeof it.course==='string'?it.course.trim():'';
        if(!name||name==='Sin curso')continue;
        const isActive=!active||active.has(it.id);
        const rank=(isActive?1e16:0)+(Number.isFinite(it.synced)?it.synced:0);
        if(!seenRank.has(it.courseId)||seenRank.get(it.courseId)<=rank){
          seenRank.set(it.courseId,rank);
          courseNames.set(it.courseId,name);
        }
      }
    }
    for(const it of state.items){
      known.add(key(it));
      if(Number.isSafeInteger(it.courseId)&&it.courseId>0&&typeof it.course==='string'){
        const name=it.course.trim();
        if(name&&name!=='Sin curso'&&!courseNames.has(it.courseId))courseNames.set(it.courseId,name);
      }
    }
    if(isAcademicChoiceEnabled()){
      for(const k of choiceAcademicCalendar.knownKeys)known.add(k);
      for(const calItem of choiceAcademicCalendar.items){
        if(Number.isSafeInteger(calItem.courseId)&&calItem.courseId>0&&typeof calItem.course==='string'){
          const name=calItem.course.trim();
          if(name&&name!=='Sin curso'&&!courseNames.has(calItem.courseId))courseNames.set(calItem.courseId,name);
        }
      }
    }
    return {known,courseNames};
  }
  function calendarSourceCourses(){
    const courses=new Map();
    for(const {items} of Object.values(cache.months))for(const it of items){
      if(!Number.isSafeInteger(it.courseId)||it.courseId<=0)continue;
      const id=key(it);
      if(!courses.has(id))courses.set(id,it.courseId);
      else if(courses.get(id)!==it.courseId)courses.set(id,null);
    }
    return courses;
  }
  // Called with the account lock held. Read the current value before merging.
  async function saveDiscovered(candidates,run,current){
    try{
      if(!current()||stopped){run.write='discarded';return;}
      assertSession();
      const readSeq=++storageSeq;
      const raw=(await sessionStorageOperation(()=>chrome.storage.local.get(discoveredKey)))[discoveredKey];
      if(!current()||stopped){run.write='discarded';return;}
      assertSession();
      const result=C.mergeDiscovered(raw,[...candidates.values()],{origin:ORIGIN,knownCalendarKeys:calendarSnapshotMeta().known});
      run.duplicates=result.skippedKnown;
      run.conflicts=result.conflicts;
      run.limitSkipped=result.skippedByLimit;
      if(result.preservedFutureSchema){applyDiscoveredState(result.state,readSeq);run.write='future_schema';return;}
      if(result.overLimit){applyDiscoveredState(result.state,readSeq);run.write='over_limit';return;}
      if(!result.changed){applyDiscoveredState(result.state,readSeq);run.write='unchanged';return;}
      assertSession();
      const writeSeq=++storageSeq;
      const saving=performance.now();
      try{await sessionStorageOperation(()=>chrome.storage.local.set({[discoveredKey]:result.state}));}
      finally{run.writeMs=performance.now()-saving;}
      if(stopped){run.write='discarded';return;}
      assertSession();
      applyDiscoveredState(result.state,writeSeq);
      run.added=result.added;
      run.write='written';
    }catch(e){
      if(e.code==='ACCOUNT_CHANGED'){run.write='discarded';if(!stopped)stop();}
      else run.write='failed';
    }
  }
  function prepareAppend(changes,saveStamps,calendar=calendarTimes,refreshes=calendarRefreshes,
    completedRefreshAt=refreshSessionAt){
    if(!changes.length&&!saveStamps)return {values:{},next:history};
    const combined=[...history.changes,...changes];
    const next={...history,changes:changes.some(change=>change.type==='month')
      ? C.compactOrdinaryCalendarHistory(combined) : combined};
    const values={};
    if(changes.length)values[historyKey]=next;
    if(saveStamps)values[stampKey]={schema:1,records:stamps,calendar,exhaustiveAt,
      ...(Object.keys(refreshes).length?{calendarRefreshes:refreshes}:{}),...(lastPeriodicRun?{lastPeriodicRun}:{}),
      ...(completedRefreshAt?{refreshSessionAt:completedRefreshAt}:{}),...(sessionFailedAt?{sessionFailedAt}:{}),
      ...(sessionFailureStreak?{sessionFailureStreak}:{}),...(lastRefreshBatchAt?{lastRefreshBatchAt}:{})};
    return {values,next};
  }
  // Both callers hold the account lock and read the history before appending.
  async function append(changes,saveStamps=false,ownWriteScope=null){
    if(!changes.length&&!saveStamps)return;
    assertSession();
    const {values,next}=prepareAppend(changes,saveStamps);
    const tokens=ownWriteScope?Object.keys(values).map(k=>ownWriteScope.expect(
      k,k===historyKey?persistedHistoryJSON:persistedVerificationJSON,canonicalStorageJSON(values[k])
    )):[];
    try{
      await sessionStorageOperation(()=>chrome.storage.local.set(values));
      for(const token of tokens)ownWriteScope?.written(token);
    }catch(e){
      for(const token of tokens)ownWriteScope?.cancel(token);
      if(stopped)throw e;
      throw C.problem('STORAGE');
    }
    assertSession();
    history=next;
    if(Object.hasOwn(values,historyKey))persistedHistoryJSON=canonicalStorageJSON(values[historyKey]);
    if(saveStamps)persistedVerificationJSON=canonicalStorageJSON(values[stampKey]);
  }
  async function pool(list,fn,proceed=()=>true,checkPriority){
    let next=0;
    await Promise.all(Array.from({length:Math.min(CFG.concurrency,list.length)},async()=>{
      while(next<list.length&&!stopped&&!cancelled&&proceed()){
        if(checkPriority)await checkPriority();
        if(next>=list.length||stopped||cancelled||!proceed())break;
        await fn(list[next++]);
      }
    }));
  }
  async function fetchMonth(m,control,extraordinary=false){
    const methodname='core_calendar_get_calendar_monthly_view';
    const reqArgs={year:m.year,month:m.month,courseid:1,categoryid:0,includenavigation:false,mini:false,day:1};
    const text=await request(`${ORIGIN}/lib/ajax/service.php?sesskey=${encodeURIComponent(session.sesskey)}&info=${methodname}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify([{index:0,methodname,args:reqArgs}])},CFG.timeout,undefined,false,extraordinary?'choice_academic':null,control);
    if(text===null)return null;
    const parsing=performance.now();try{
    let result;try{result=JSON.parse(text);}catch{throw C.problem('HTML_INCOMPATIBLE');}
    const r=result?.[0];
    if(r?.error){if(/session|sesskey|login/i.test(r.exception?.errorcode||''))throw C.problem('SESSION_EXPIRED');throw C.problem('API_ERROR');}
    const scopeOpts={expectedCourseId:reqArgs.courseid,expectedCategoryId:reqArgs.categoryid,expectedView:'month'};
    const ordinary=C.analyzeOrdinaryCalendarMonthResponse(r?.data,ORIGIN,m,scopeOpts);
    if(!ordinary.ok)throw C.problem('HTML_INCOMPATIBLE');
    const t=Date.now();
    control?.observe?.(t);
    const items=ordinary.items.map(i=>({...i,synced:t}));
    if(control?.choiceAdmitted()&&isAcademicChoiceEnabled()){
      const report=C.analyzeChoiceCalendarMonthResponse(r.data,ORIGIN,m,scopeOpts);
      const choiceReport={...report,events:report.events.map(i=>({...i,synced:t}))};
      return {t,items,ordinaryReport:{...ordinary,items},classification:ordinary.classification,complete:ordinary.complete,canRetire:ordinary.canRetire,canRenewStamp:ordinary.canRenewStamp,choiceReport};
    }
    return {t,items,ordinaryReport:{...ordinary,items},classification:ordinary.classification,complete:ordinary.complete,canRetire:ordinary.canRetire,canRenewStamp:ordinary.canRenewStamp};
    }finally{elapsed('calendarParse',parsing);}
  }
  // Shared secure transport + fresh DOMParser + identity/course/detector route for Choice (P3-B1-R4-AUDIT 10 guarantees).
  async function fetchAndRecognizeChoice({it,courseId,calendarWindow,timeoutMs=CFG.timeout,signal,validate,onConflict,pauseScope='choice_academic',control}){
    if(it?.mod!=='choice'||typeof it.url!=='string'||!C.allowsRequest(it.url,{},ORIGIN))throw C.problem('DESTINATION');
    // Canonical GET for Choice. Note: Moodle's view.php invokes choice_view() and may log a visit.
    const envelope=await request(it.url,{},timeoutMs,signal,true,pauseScope,control);
    if(envelope===null)return null;
    if(!C.validateChoiceTransport(envelope.transport,ORIGIN,it.cmid))throw C.problem('VIEW_MISMATCH');
    const html=envelope.html;
    if(!/<(?:html|body|main|div|table|script|form)\b/i.test(html))throw C.problem('HTML_INCOMPATIBLE');
    const doc=new DOMParser().parseFromString(html,'text/html');
    if(validate){
      validate(doc);
    }else{
      const destBinding={mod:'choice',cmid:it.cmid,courseId};
      if(!C.discoveredDestination(doc,destBinding,session.userId)){
        onConflict?.();
        throw C.problem('VIEW_MISMATCH');
      }
    }
    return C.recognizeChoice(doc,{
      origin:ORIGIN,userId:session.userId,cmid:it.cmid,
      courseId,window:calendarWindow,now:Date.now(),
      transport:envelope.transport
    });
  }
  async function checkDone(it,timeoutMs=CFG.timeout,closeAt=it.closeAt,traceActivity=false,offCalendar=false,onVerifiedDocument,individual){
    if(it.mod==='forum')throw C.problem('DESTINATION');
    if(it.mod==='choice'){
      if(!individual)throw C.problem('DESTINATION');
      const choiceObs=await fetchAndRecognizeChoice({
        it,courseId:individual.binding.courseId,timeoutMs,signal:individual.signal,validate:individual.validate,pauseScope:'complementary'
      });
      individual.choiceObservation=choiceObs;
      individual.facts.dates=choiceObs.dates;
      return choiceObs;
    }
    if(!individual)metrics.checks++;
    const html=await request(it.url,{},timeoutMs,individual?.signal);
    const parsing=performance.now();
    let doc,status;
    try{
      if(!/<(?:html|body|main|div|table|script|form)\b/i.test(html))throw C.problem('HTML_INCOMPATIBLE');
      doc=new DOMParser().parseFromString(html,'text/html');
      if(individual)individual.validate(doc);
      if(offCalendar){
        C.checkIdentity(doc,session.userId);
        const modules=C.bodyClassTokens(doc.body).filter(name=>name.startsWith('cmid-'));
        if(doc.body?.id!=='page-mod-'+it.mod+'-view'||modules.length!==1||modules[0]!=='cmid-'+it.cmid)
          throw C.problem('VIEW_MISMATCH');
      }
      // Unmarked legacy pages still use the original detector. Reject contradictory module markers.
      if((it.mod==='assign'||it.mod==='quiz')&&!individual){
        const tokens=C.bodyClassTokens(doc.body);
        const ids=tokens.filter(t=>t.startsWith('cmid-'));
        const types=tokens.filter(t=>t.startsWith('cm-type-'));
        const courses=it.mod==='quiz'&&it.courseId>0?tokens.filter(t=>t.startsWith('course-')):[];
        if((ids.length&&(ids.length!==1||ids[0]!=='cmid-'+it.cmid))||
           (types.length&&(types.length!==1||types[0]!=='cm-type-'+it.mod))||
           (courses.length&&(courses.length!==1||courses[0]!=='course-'+it.courseId))){
          C.checkIdentity(doc,session.userId);
          throw C.problem('VIEW_MISMATCH');
        }
      }
      if(it.mod==='feedback'){
        const feedback=C.recognizeFeedback(doc,{origin:ORIGIN,userId:session.userId,cmid:it.cmid,
          window:individual?.facts.dates??it,facts:individual?.facts});
        status={done:feedback.done,source:'moodle',t:Date.now(),closed:feedback.state==='closed',...(feedback.done?{}:{feedbackState:feedback.state})};
      }else{
        // Publish facts only after the source passes validation, including the catalogue path.
        const quizFacts=it.mod==='quiz'&&individual?{}:null;
        status={...C.recognize(doc,it.mod,session.userId,ORIGIN,it.cmid,closeAt,traceActivity,quizFacts??individual?.facts),closed:C.closeEvidence(doc,it.mod)};
        if(it.mod==='quiz')C.assertQuizSource(doc,status);
        if(quizFacts)Object.assign(individual.facts,quizFacts);
      }
    }finally{if(!individual)elapsed('detector',parsing);}
    // Both recognizers already checked the remote account. Never let catalogue work reject their result.
    if(status.feedbackState!=='unknown')onVerifiedDocument?.(doc,it);
    return status;
  }
  function rememberDiscoveredPause(pause){
    if(!pause||stopped||!sessionIsCurrent())return;
    if(!discoveredPause||discoveredPause.retryAt<pause.retryAt)discoveredPause=pause;
  }
  function rememberChoiceAcademicPause(pause){
    if(!pause||stopped||!sessionIsCurrent())return;
    if(!choiceAcademicPause||choiceAcademicPause.retryAt<pause.retryAt)choiceAcademicPause=pause;
  }
  function activeChoicePause(now=Date.now(),academicInspected=choiceAcademicState,compInspected=discoveredEvidence){
    const deferred=Boolean(
      (discoveredPause&&discoveredPause.at>now)||
      (choiceAcademicPause&&choiceAcademicPause.at>now)||
      compInspected?.deferred?.pause429||
      academicInspected?.deferred?.pause429
    );
    if(deferred)return {active:true,deferred:true,retryAt:null};
    const retryAt=Math.max(
      discoveredPause?.retryAt??0,
      choiceAcademicPause?.retryAt??0,
      compInspected?.eligible?.pause429?.retryAt??0,
      academicInspected?.eligible?.pause429?.retryAt??0
    );
    return retryAt>now?{active:true,deferred:false,retryAt}:{active:false,deferred:false,retryAt:0};
  }
  const choiceContextVersion=()=>Math.max(academicInvalidated,choiceAcademicInvalidated,discoveredEvidenceInvalidated);
  // Storage records may omit optional properties, but non-data values must not collapse to the same JSON.
  function isComparableChoiceValue(value,ancestors){
    if(value===null||value===undefined||typeof value==='string'||typeof value==='boolean')return true;
    if(typeof value==='number')return Number.isFinite(value);
    if(typeof value!=='object'||ancestors.has(value))return false;
    const array=Array.isArray(value), prototype=Object.getPrototypeOf(value);
    const expectedConstructor=array?Array:Object;
    if(prototype!==expectedConstructor.prototype&&(array||prototype!==null)){
      // The fixture and Storage may supply otherwise plain objects from a different realm.
      const constructor=prototype&&Object.getOwnPropertyDescriptor(prototype,'constructor')?.value;
      if(typeof constructor!=='function'||constructor.prototype!==prototype||
         Function.prototype.toString.call(constructor)!==Function.prototype.toString.call(expectedConstructor))return false;
    }
    const fields=Reflect.ownKeys(value);
    if(array&&fields.length!==value.length+1)return false;
    ancestors.add(value);
    const comparable=fields.every((field,index)=>{
      if(array&&field==='length')return true;
      if(typeof field!=='string'||(array&&field!==String(index)))return false;
      const prop=Object.getOwnPropertyDescriptor(value,field);
      return prop?.enumerable&&Object.hasOwn(prop,'value')&&(!array||prop.value!==undefined)&&
        isComparableChoiceValue(prop.value,ancestors);
    });
    ancestors.delete(value);
    return comparable;
  }
  function sameChoiceState(left,right){
    try{
      const ancestors=new Set();
      return isComparableChoiceValue(left,ancestors)&&isComparableChoiceValue(right,ancestors)&&
        canonicalStorageJSON(left)===canonicalStorageJSON(right);
    }catch{return false;}
  }
  function choiceOperationClock(start=Date.now()){
    let highWater=start, invalid=false;
    return {
      observe(now=Date.now()){
        if(invalid||now<highWater){invalid=true;return false;}
        highWater=now;
        return true;
      },
      get highWater(){return highWater;},
      get invalid(){return invalid;}
    };
  }
  const sameChoiceBinding=(left,right)=>Boolean(left&&right&&!right.retired&&!right.outOfWindow&&
    !right.courseConflict&&!right.dateConflict&&left.key===right.key&&left.courseId===right.courseId&&
    left.url===right.url&&left.openAt===right.openAt&&left.closeAt===right.closeAt);
  function selectRefreshChoiceInput({ordinaryState,workingCalendar,workingInspected,hasExtraordinaryStaging,now}){
    if(!hasExtraordinaryStaging||!ordinaryState)return {choiceCandidates:workingCalendar.items,choiceState:workingInspected};
    let state=ordinaryState;
    let inspected=C.inspectChoiceAcademicState(state,ORIGIN,session.userId,now);
    let calendar=consolidateEligibleChoice(inspected,now);
    for(const calItem of calendar.items){
      if(calItem.retired||calItem.courseConflict||calItem.outOfWindow)continue;
      const promo=C.promoteComplementaryChoice(state,calItem,discoveredEvidence.persisted,{
        origin:ORIGIN,userId:session.userId,now
      });
      if(promo.changed){
        state=promo.state;
        inspected=C.inspectChoiceAcademicState(state,ORIGIN,session.userId,now);
      }
    }
    calendar=consolidateEligibleChoice(inspected,now);
    const choiceCandidates=calendar.items.filter(ordItem=>{
      if(ordItem.retired||ordItem.outOfWindow||ordItem.courseConflict||ordItem.dateConflict)return false;
      const workingItem=workingCalendar.map.get(ordItem.key);
      if(!sameChoiceBinding(ordItem,workingItem))return false;
      return sameChoiceState(inspected.eligible.bindingEpochs[ordItem.key]??null,workingInspected.eligible.bindingEpochs[ordItem.key]??null)&&
        sameChoiceState(inspected.persisted.items[ordItem.key]??null,workingInspected.persisted.items[ordItem.key]??null);
    });
    return {choiceCandidates,choiceState:inspected};
  }

  function invalidateUnconfirmedOwnWrites(keys){
    if(!keys.size||stopped)return;
    if(keys.has(choiceStateKey))choiceAcademicInvalidated=++storageSeq;
    if(keys.has(historyKey)||keys.has(stampKey)){
      academicInvalidated=++storageSeq;
      updateDiscoveredActions();
    }
    reconcileStorage(true);
  }
  async function readFreshChoicePause(now,fallbackAcademic,fallbackComp,observeClock,includeOrdinary,ownWriteScope,expectedStorage){
    if(CHOICE_ACADEMIC_RELEASE_ENABLED!==true)return {active:false,deferred:false,retryAt:0,readFailed:false};
    assertSession();
    try{
      const version=choiceContextVersion();
      const read=()=>sessionStorageOperation(()=>chrome.storage.local.get(includeOrdinary||ownWriteScope?.hasPending
        ?[choiceStateKey,discoveredEvidenceKey,historyKey,stampKey]:[choiceStateKey,discoveredEvidenceKey]));
      let revision=ownWriteScope?.revision;
      let data=await read();
      if(version===choiceContextVersion()&&revision!==ownWriteScope?.revision){
        // A notification during the read requires another snapshot. Never confirm it from the older data.
        revision=ownWriteScope.revision;
        data=await read();
      }
      assertSession();
      if(version!==choiceContextVersion()||revision!==ownWriteScope?.revision||
         (ownWriteScope?.hasPending&&!ownWriteScope.confirm(data,expectedStorage()))){
        if(ownWriteScope)invalidateUnconfirmedOwnWrites(ownWriteScope.discardPending());
        return {active:true,readFailed:true,invalidated:true};
      }
      const checkNow=Date.now();
      observeClock?.(checkNow);
      const freshAcad=C.inspectChoiceAcademicState(data[choiceStateKey],ORIGIN,session.userId,checkNow);
      const freshComp=C.inspectDiscoveredEvidence(data[discoveredEvidenceKey],ORIGIN,checkNow);
      if(freshAcad.eligible.pause429)rememberChoiceAcademicPause(freshAcad.eligible.pause429);
      if(freshComp.eligible.pause429)rememberDiscoveredPause(freshComp.eligible.pause429);
      const info=activeChoicePause(checkNow,freshAcad,freshComp);
      return {...info,readFailed:false,freshAcad,freshComp,version,revision,
        ...(includeOrdinary?{ordinaryHistory:data[historyKey],ordinaryVerification:canonicalStorageJSON(data[stampKey])}:{})};
    }catch(e){
      if(e?.code==='ACCOUNT_CHANGED'||!sessionIsCurrent())throw e;
      if(ownWriteScope)invalidateUnconfirmedOwnWrites(ownWriteScope.discardPending());
      // Conservative policy on shared storage read failure (R1-03): never bypass an unreadable shared pause.
      const memInfo=activeChoicePause(now,fallbackAcademic,fallbackComp);
      return {...memInfo,active:true,readFailed:true};
    }
  }
  async function persistAcademicChoicePause(pause,ownWriteScope=null,onWritten=null){
    if(!pause||CHOICE_ACADEMIC_RELEASE_ENABLED!==true)return false;
    assertSession();
    rememberChoiceAcademicPause(pause);
    const version=()=>choiceAcademicInvalidated;
    for(let i=0;i<2;i++){
      assertSession();
      const seq=version();
      let raw;
      try{raw=(await sessionStorageOperation(()=>chrome.storage.local.get([choiceStateKey])))[choiceStateKey];}
      catch{assertSession();continue;}
      assertSession();
      if(seq!==version())continue;
      const now=Date.now();
      const inspected=C.inspectChoiceAcademicState(raw,ORIGIN,session.userId,now);
      if(!isAcademicChoiceEnabled(inspected)||inspected.overLimit)return false;
      const pauseState=C.mergeChoiceAcademicPause(inspected.persisted,pause,Math.max(now,pause.at));
      if(!pauseState)return true;
      assertSession();
      const token=ownWriteScope?ownWriteScope.expect(choiceStateKey,canonicalStorageJSON(raw),canonicalStorageJSON(pauseState)):null;
      try{
        await sessionStorageOperation(()=>chrome.storage.local.set({[choiceStateKey]:pauseState}));
        ownWriteScope?.written(token);
      }catch{
        ownWriteScope?.cancel(token);
        assertSession();
        return false;
      }
      onWritten?.(pauseState);
      return true;
    }
    return false;
  }
  async function persistDiscoveredPause(pause,snapshot){
    if(!pause)return;
    assertSession();
    rememberDiscoveredPause(pause);
    if(snapshot){
      const pauseState=C.mergeDiscoveredPause(snapshot.persisted,pause,Math.max(snapshot.now,pause.at));
      if(!pauseState)return;
      assertSession();
      try{await sessionStorageOperation(()=>chrome.storage.local.set({[discoveredEvidenceKey]:pauseState}));}
      catch{assertSession();}
      return;
    }
    const version=()=>discoveredEvidenceInvalidated;
    for(let i=0;i<2;i++){
      assertSession();
      const seq=version();
      let raw;
      try{raw=(await sessionStorageOperation(()=>chrome.storage.local.get([discoveredEvidenceKey])))[discoveredEvidenceKey];}
      catch{assertSession();continue;}
      assertSession();
      if(seq!==version())continue;
      const now=Date.now();
      const inspected=C.inspectDiscoveredEvidence(raw,ORIGIN,now);
      const pauseState=C.mergeDiscoveredPause(inspected.persisted,pause,Math.max(now,pause.at));
      if(!pauseState)return;
      assertSession();
      try{await sessionStorageOperation(()=>chrome.storage.local.set({[discoveredEvidenceKey]:pauseState}));}
      catch{assertSession();}
      return;
    }
  }
  async function discoveredCheckSnapshot(id,current) {
    const checkAcademicChoice=CHOICE_ACADEMIC_RELEASE_ENABLED===true&&id.startsWith('choice:');
    const version=()=>Math.max(academicInvalidated,discoveredInvalidated,discoveredEvidenceInvalidated,checkAcademicChoice?choiceAcademicInvalidated:0);
    for(let i=0;i<2;i++){
      current();
      const seq=version();
      let data;
      try{
        const keys=[prefix+'cache',prefix+'failures',historyKey,discoveredKey,discoveredEvidenceKey];
        if(checkAcademicChoice)keys.push(choiceStateKey);
        data=await sessionStorageOperation(()=>chrome.storage.local.get(keys));
      }catch{current();continue;}
      current();
      if(seq!==version())continue;
      const now=Date.now();
      const catalog=C.cleanDiscovered(data[discoveredKey],ORIGIN,now);
      const raw=data[discoveredEvidenceKey], inspected=C.inspectDiscoveredEvidence(raw,ORIGIN,now);
      const evidence=inspected.eligible;
      const stored=C.readState(data,prefix,ORIGIN);
      let known=Object.values(stored.cache.months).some(month=>month.items.some(it=>key(it)===id));
      let choicePauseEligible=null, choicePauseDeferred=null;
      if(checkAcademicChoice){
        const choiceInspected=C.inspectChoiceAcademicState(data[choiceStateKey],ORIGIN,session.userId,now);
        if(isAcademicChoiceEnabled(choiceInspected)){
          const cal=consolidateEligibleChoice(choiceInspected,now);
          if(cal.knownKeys.has(id))known=true;
          choicePauseEligible=choiceInspected.eligible.pause429??null;
          choicePauseDeferred=choiceInspected.deferred.pause429??null;
        }
      }
      const candidate=catalog.items[id];
      const binding=C.discoveredBinding(candidate,ORIGIN,now);
      const prior=C.projectDiscoveredEvidence(evidence,binding,undefined,now);
      const deferredTarget=Object.hasOwn(inspected.deferred.items,id)?inspected.deferred.items[id]:null;
      const deferredPause=inspected.deferred.pause429??choicePauseDeferred??null;
      const readOnly=catalog.overLimit||catalog.unsupportedFutureSchema||inspected.overLimit||inspected.unsupportedFutureSchema;
      const full=!Object.hasOwn(inspected.persisted.items,id)&&inspected.total>=C.DISCOVERED_LIMITS.maxTotal;
      const unavailable=known?'calendar':candidate?.courseConflict||prior?.attempt.result==='conflict'?'conflict':
        !binding&&!catalog.unsupportedFutureSchema?'ineligible':readOnly?'read_only':full?'full':null;
      return {binding,prior,raw,evidence,persisted:inspected.persisted,deferredTarget,deferredPause,choicePauseEligible,unavailable,
        sessionFailure:stored.failures.session,now};
    }
    throw C.problem('STORAGE');
  }
  function awaitDiscoveredCheck(check,signal){
    check.waiters++;
    if(!signal)return check.promise;
    return new Promise(resolve=>{
      let waiting=true;
      function settle(result){
        if(!waiting)return;
        waiting=false;
        signal.removeEventListener('abort',abort);
        check.waiters--;
        resolve(result);
      }
      function abort(){
        if(!waiting)return;
        settle({status:'cancelled'});
        if(!check.waiters){
          if(discoveredChecks.get(check.id)===check)discoveredChecks.delete(check.id);
          check.controller.abort();
        }
      }
      signal.addEventListener('abort',abort,{once:true});
      check.promise.then(settle);
    });
  }
  // C3-B will call this lexical entry point. Nothing in C3-A dispatches it from the page.
  function verifyDiscoveredActivity(id,{signal}={}){
    if(typeof id!=='string'||!/^(assign|quiz|feedback|choice):[1-9]\d*$/.test(id))
      return Promise.resolve({status:'ineligible'});
    if(!session.userId||!sessionIsCurrent())return Promise.resolve({status:'invalid_session'});
    if(signal?.aborted)return Promise.resolve({status:'cancelled'});
    if(!navigator.locks)return Promise.resolve({status:'read_failed'});
    const shared=discoveredChecks.get(id);
    if(shared&&!shared.controller.signal.aborted)return awaitDiscoveredCheck(shared,signal);
    const controller=new AbortController(), options={signal:controller.signal};
    const check={id,controller,waiters:0};
    const current=()=>{
      assertSession();
      if(controller.signal.aborted)throw C.problem('CANCELLED');
    };
    const requestedAt=Date.now();
    let failureStatus='read_failed';
    check.promise=navigator.locks.request(manualLockName,{...options,mode:'shared'},()=>
      navigator.locks.request(lockName,options,verify)
    ).catch(()=>{
      if(!sessionIsCurrent())return {status:'invalid_session'};
      return {status:controller.signal.aborted?'cancelled':failureStatus};
    }).finally(()=>{
      if(discoveredChecks.get(id)===check)discoveredChecks.delete(id);
      if(!stopped&&!discoveredChecks.size&&discoveredEvidencePending())reconcileStorage(true);
    });
    discoveredChecks.set(id,check);
    return awaitDiscoveredCheck(check,signal);

    async function verify(){
      const initial=await discoveredCheckSnapshot(id,current);
      if(initial.unavailable)return initial.unavailable==='conflict'&&initial.prior?
        {status:'conflict',record:initial.prior}:{status:initial.unavailable};
      const {binding,prior,sessionFailure,now}=initial;
      if(sessionFailure&&(sessionFailure.retryAt>now||serverWaiting(sessionFailure,now)))return {status:'session_waiting'};
      if(prior&&prior.attempt.result!=='conflict'&&prior.attempt.observedAt>=requestedAt)return {status:'shared',record:prior};
      const academicChoicePauseActive=binding.mod==='choice'&&choiceAcademicPause&&choiceAcademicPause.at>now;
      if(initial.deferredPause||(discoveredPause&&discoveredPause.at>now)||academicChoicePauseActive)return {status:'waiting',scope:'complementary'};
      const pauseUntil=Math.max(
        discoveredPause?.retryAt??0,
        initial.evidence.pause429?.retryAt??0,
        binding.mod==='choice'?(choiceAcademicPause?.retryAt??0):0,
        binding.mod==='choice'?(initial.choicePauseEligible?.retryAt??0):0
      );
      if(pauseUntil>now)return {status:'waiting',scope:'complementary',retryAt:pauseUntil};
      if(initial.deferredTarget)return {status:'invalid'};
      if(prior?.attempt.retryAt>now)return {status:'waiting',record:prior};
      const catalogSeq=discoveredInvalidated;
      const facts={};
      let courseConfirmed=false,conflict=false,status,failed;
      const validate=doc=>{
        if(!C.discoveredDestination(doc,binding,session.userId)){
          conflict=true;throw C.problem('VIEW_MISMATCH');
        }
        courseConfirmed=true;
        if(binding.mod!=='choice')facts.dates=C.discoveredViewDates(doc,binding.mod);
      };
      const individual={signal:controller.signal,validate,facts,binding};
      try{
        current();
        status=await checkDone(binding,CFG.timeout,null,false,false,undefined,individual);
      }catch(error){
        if(['ACCOUNT_CHANGED','SESSION_EXPIRED'].includes(error.code)){
          stop(connectionMessages[error.code],error.code);
          return {status:'invalid_session'};
        }
        assertSession();
        const pause=error?.code==='HTTP'&&error.details?.http===429&&error.pause429?error.pause429:null;
        if(pause){
          rememberDiscoveredPause(pause);
          if(controller.signal.aborted){
            await persistDiscoveredPause(pause);
            return {status:'cancelled'};
          }
        }
        current();
        if(error.code==='CANCELLED')return {status:'cancelled'};
        failed=error;
      }
      const responsePause=failed?.code==='HTTP'&&failed.details?.http===429&&failed.pause429?failed.pause429:null;
      let latest;
      try{
        current();
        latest=await discoveredCheckSnapshot(id,responsePause?assertSession:current);
      }catch(error){
        if(responsePause&&sessionIsCurrent()){
          rememberDiscoveredPause(responsePause);
          if(controller.signal.aborted){
            await persistDiscoveredPause(responsePause);
            return {status:'cancelled'};
          }
        }
        throw error;
      }
      if(controller.signal.aborted){
        if(responsePause)await persistDiscoveredPause(responsePause,latest);
        return {status:'cancelled'};
      }
      const observedAt=latest.now;
      const at=observedAt;
      const isChoice=binding.mod==='choice';
      const choiceObs=isChoice&&!failed&&!conflict?individual.choiceObservation:null;
      const choiceContext=choiceObs?{observation:choiceObs,userId:session.userId}:null;
      const recognized=isChoice?undefined:C.discoveredFacts(binding.mod,status,facts,at);
      const result=conflict?'conflict':failed&&!courseConfirmed&&
        ['VIEW_MISMATCH','IDENTITY_MISSING','IDENTITY_CONFLICT'].includes(failed.code)?'unverified_identity':
        failed&&!['STATE_UNKNOWN','SELECTOR_MISSING'].includes(failed.code)?'failure':
        isChoice
          ? (choiceObs&&(choiceObs.participation==='answered'||choiceObs.availability!=='unknown')?'confirmed':'ambiguous')
          : (recognized&&Object.keys(recognized).some(name=>name!=='dates')?'confirmed':'ambiguous');
      const attempt={at,observedAt,result,courseConfirmed,dates:choiceObs?.dates??facts.dates};
      let pause;
      if(result==='failure'||result==='unverified_identity'){
        const failure=C.failureRecord(failed,latest.prior?.attempt??prior?.attempt,at);
        attempt.code=failure.code;
        attempt.attempts=failure.attempts;
        attempt.retryAt=Math.max(failure.retryAt,responsePause?Math.min(responsePause.retryAt,at+86400000):at+(failure.details?.retryAfterMs??0));
        if(responsePause){
          pause=responsePause;
          rememberDiscoveredPause(pause);
        }
      }
      const clockRollbackDrop=observedAt<initial.now&&(
        Object.keys(initial.evidence.items).some(k=>!Object.hasOwn(latest.evidence.items,k)&&Object.hasOwn(latest.persisted.items,k))||
        Boolean(initial.evidence.pause429&&!latest.evidence.pause429&&latest.deferredPause)
      );
      const disposition=latest.unavailable??(catalogSeq!==discoveredInvalidated||
        !C.sameDiscoveredBinding(binding,latest.binding)?'superseded':clockRollbackDrop?'invalid':null);
      const merged=disposition?null:C.mergeDiscoveredEvidence(latest.raw,binding,attempt,recognized,ORIGIN,observedAt,choiceContext);
      const pauseState=pause&&C.mergeDiscoveredPause(merged?.state??latest.persisted,pause,Math.max(observedAt,pause.at));
      const minSharedAt=Math.max(requestedAt,attempt.observedAt);
      const validShared=(snapshot,minObservedAt)=>Boolean(
        !snapshot.unavailable&&snapshot.prior&&snapshot.prior.attempt.result!=='conflict'&&
        C.sameDiscoveredBinding(binding,snapshot.binding)&&snapshot.prior.attempt.observedAt>=minObservedAt
      );
      if(!merged?.changed&&!pauseState){
        if(merged?.status==='shared')
          return validShared(latest,minSharedAt)?{status:'shared',record:latest.prior}:{status:'invalid'};
        return disposition==='conflict'&&latest.prior?{status:'conflict',record:latest.prior}:{status:disposition??merged.status};
      }
      if(controller.signal.aborted){
        if(responsePause)await persistDiscoveredPause(responsePause,latest);
        return {status:'cancelled'};
      }
      try{await sessionStorageOperation(()=>chrome.storage.local.set({[discoveredEvidenceKey]:pauseState??merged.state}));}
      catch{current();return {status:'storage_failed'};}
      current();
      if(disposition)return disposition==='conflict'&&latest.prior?{status:'conflict',record:latest.prior}:{status:disposition};
      if(!merged?.changed){
        if(merged?.status!=='shared')return {status:merged.status};
        if(!validShared(latest,minSharedAt))return {status:'invalid'};
      }
      failureStatus='pending';
      const published=await discoveredCheckSnapshot(id,current);
      if(published.unavailable&&!(published.unavailable==='conflict'&&published.prior))
        return {status:published.unavailable};
      if(merged.status==='shared'){
        if(published.unavailable==='conflict')return {status:'conflict',record:published.prior};
        if(catalogSeq!==discoveredInvalidated||!validShared(published,minSharedAt))return {status:'pending'};
        return {status:'shared',record:published.prior};
      }
      if(catalogSeq!==discoveredInvalidated||!C.sameDiscoveredBinding(binding,published.binding)||
         published.prior?.attempt.observedAt!==attempt.observedAt)return {status:'pending'};
      return {status:published.prior.attempt.result,record:published.prior};
    }
  }
  async function academicChoiceSnapshot(id,current,clock){
    const version=choiceContextVersion;
    for(let i=0;i<2;i++){
      current();
      const seq=version();
      let data;
      try{
        data=await sessionStorageOperation(()=>chrome.storage.local.get([
          prefix+'cache',prefix+'failures',historyKey,choiceStateKey,discoveredEvidenceKey
        ]));
      }catch{current();continue;}
      current();
      if(seq!==version())continue;
      const now=Date.now();
      clock?.observe(now);
      const stored=C.readState(data,prefix,ORIGIN);
      const rawChoice=data[choiceStateKey];
      const inspected=C.inspectChoiceAcademicState(rawChoice,ORIGIN,session.userId,now);
      const compInspected=C.inspectDiscoveredEvidence(data[discoveredEvidenceKey],ORIGIN,now);
      const enabled=isAcademicChoiceEnabled(inspected);
      const calendar=consolidateEligibleChoice(inspected,now);
      const calItem=calendar.map.get(id)??null;
      const inDeferredCalendar=!calItem&&enabled&&Object.values(inspected.deferred.months).some(m=>
        Array.isArray(m?.events)&&m.events.some(ev=>ev?.key===id)
      );
      const resolved=calItem?C.choiceAcademicAdmission(inspected,calItem,now):null;
      const prior=resolved&&!resolved.fromIdentityHistory&&!resolved.bindingInvalidated?resolved.record:null;
      const deferredTarget=resolved?.decision==='deferred_clock';
      const readOnly=inspected.unsupportedFutureSchema||inspected.overLimit;
      const unavailable=!enabled?'disabled':readOnly?'read_only':(!calItem&&!inDeferredCalendar)?'not_in_calendar':
        calItem&&(calItem.retired||calItem.outOfWindow)?'not_in_calendar':
        calItem&&(calItem.courseConflict||calItem.dateConflict||prior?.attempt.result==='conflict')?'conflict':
        resolved?.decision==='deferred_capacity'?'full':resolved?.decision==='ineligible'?'superseded':null;
      return {rawChoice,inspected,compInspected,calItem,inDeferredCalendar,prior,resolved,deferredTarget,unavailable,sessionFailure:stored.failures.session,now,version:seq};
    }
    throw C.problem('STORAGE');
  }
  function awaitAcademicChoiceCheck(check,signal){
    check.waiters++;
    if(!signal)return check.promise;
    return new Promise(resolve=>{
      let waiting=true;
      function settle(result){
        if(!waiting)return;
        waiting=false;
        signal.removeEventListener('abort',abort);
        check.waiters--;
        resolve(result);
      }
      function abort(){
        if(!waiting)return;
        settle({status:'cancelled'});
        if(!check.waiters){
          if(academicChoiceChecks.get(check.id)===check)academicChoiceChecks.delete(check.id);
          check.controller.abort();
        }
      }
      signal.addEventListener('abort',abort,{once:true});
      check.promise.then(settle);
    });
  }
  // Private lexical entry point for individual academic Choice checks (max 1 GET per admitted action).
  function verifyAcademicChoice(id,{signal}={}){
    if(typeof id!=='string'||!/^choice:[1-9]\d*$/.test(id))return Promise.resolve({status:'ineligible'});
    if(CHOICE_ACADEMIC_RELEASE_ENABLED!==true)return Promise.resolve({status:'disabled'});
    if(!session.userId||!sessionIsCurrent())return Promise.resolve({status:'invalid_session'});
    if(signal?.aborted)return Promise.resolve({status:'cancelled'});
    if(!navigator.locks)return Promise.resolve({status:'read_failed'});
    const shared=academicChoiceChecks.get(id);
    if(shared&&!shared.controller.signal.aborted)return awaitAcademicChoiceCheck(shared,signal);
    const controller=new AbortController(), options={signal:controller.signal};
    const check={id,controller,waiters:0};
    const current=()=>{
      assertSession();
      if(controller.signal.aborted)throw C.problem('CANCELLED');
    };
    const requestedAt=Date.now();
    let failureStatus='read_failed';
    check.promise=navigator.locks.request(manualLockName,{...options,mode:'shared'},()=>
      navigator.locks.request(lockName,options,verify)
    ).catch(()=>{
      if(!sessionIsCurrent())return {status:'invalid_session'};
      return {status:controller.signal.aborted?'cancelled':failureStatus};
    }).finally(()=>{
      if(academicChoiceChecks.get(id)===check)academicChoiceChecks.delete(id);
      if(!stopped&&!academicChoiceChecks.size&&choiceAcademicPending())reconcileStorage(true);
    });
    academicChoiceChecks.set(id,check);
    return awaitAcademicChoiceCheck(check,signal);

    async function verify(){
      const clock=choiceOperationClock(requestedAt);
      if(!clock.observe())return {status:'invalid'};
      const initial=await academicChoiceSnapshot(id,current,clock);
      if(!clock.observe())return {status:'invalid'};
      if(initial.unavailable)return {status:initial.unavailable};
      const {calItem,prior,sessionFailure,now}=initial;
      if(sessionFailure&&(sessionFailure.retryAt>now||serverWaiting(sessionFailure,now)))return {status:'session_waiting'};
      if(prior&&prior.attempt.result!=='conflict'&&prior.attempt.result!=='promoted_pending'&&prior.attempt.observedAt>=requestedAt)
        return {status:'shared',record:prior};
      const pauseInfo=activeChoicePause(now,initial.inspected,initial.compInspected);
      if(pauseInfo.active){
        return pauseInfo.deferred
          ? {status:'waiting',scope:'choice'}
          : {status:'waiting',scope:'choice',retryAt:pauseInfo.retryAt};
      }
      if(!calItem||initial.inDeferredCalendar||initial.deferredTarget)return {status:'invalid'};
      if(prior?.attempt.retryAt>now)return {status:'waiting',record:prior};
      const expectedGeneration=initial.resolved?.currentGeneration??1;
      const expectedEpoch=initial.inspected.eligible.bindingEpochs[id]??null;
      let conflict=false, courseConfirmed=false, choiceObs=null, failed=null;
      try{
        current();
        choiceObs=await fetchAndRecognizeChoice({
          it:calItem,
          courseId:calItem.courseId,
          calendarWindow:{openAt:calItem.openAt,closeAt:calItem.closeAt,conflict:calItem.dateConflict},
          timeoutMs:CFG.timeout,
          signal:controller.signal,
          onConflict:()=>{conflict=true;},
          pauseScope:'choice_academic',
          control:{dispatch:clock.observe,observe:clock.observe,pauseTime:()=>clock.highWater}
        });
        if(!choiceObs||!clock.observe())return {status:'invalid'};
        courseConfirmed=true;
      }catch(error){
        if(['ACCOUNT_CHANGED','SESSION_EXPIRED'].includes(error.code)){
          stop(connectionMessages[error.code],error.code);
          return {status:'invalid_session'};
        }
        assertSession();
        const pause=error?.code==='HTTP'&&error.details?.http===429&&error.pause429?error.pause429:null;
        if(pause){
          rememberChoiceAcademicPause(pause);
          // Persist 429 pause immediately and independently before any further read/cancel/write (R1-03).
          await persistAcademicChoicePause(pause);
          return {status:controller.signal.aborted?'cancelled':'waiting',scope:'choice',retryAt:pause.retryAt};
        }
        current();
        if(error.code==='CANCELLED')return {status:'cancelled'};
        failed=error;
      }
      if(!clock.observe())return {status:'invalid'};
      const latest=await academicChoiceSnapshot(id,current,clock);
      if(!clock.observe())return {status:'invalid'};
      const observedAt=latest.now;
      const at=observedAt;
      const result=conflict?'conflict':failed&&!courseConfirmed&&
        ['VIEW_MISMATCH','IDENTITY_MISSING','IDENTITY_CONFLICT'].includes(failed.code)?'unverified_identity':
        failed?'failure':
        choiceObs&&(choiceObs.participation==='answered'||choiceObs.availability!=='unknown')?'confirmed':'ambiguous';
      const attempt={at,observedAt,result,courseConfirmed};
      if(result==='failure'||result==='unverified_identity'){
        const failure=C.failureRecord(failed,latest.prior?.attempt??prior?.attempt,at);
        attempt.code=failure.code;
        attempt.attempts=failure.attempts;
        attempt.retryAt=Math.max(failure.retryAt,at+(failure.details?.retryAfterMs??0));
      }
      const superseded=!sameChoiceBinding(calItem,latest.calItem)||latest.deferredTarget||
        (latest.resolved?.currentGeneration??1)!==expectedGeneration||
        !sameChoiceState(initial.inspected.persisted.policy,latest.inspected.persisted.policy)||
        initial.version!==latest.version||
        !sameChoiceState(expectedEpoch,latest.inspected.eligible.bindingEpochs[id]??null)||
        !sameChoiceState(initial.resolved?.record,latest.resolved?.record);
      const paused=activeChoicePause(Date.now(),latest.inspected,latest.compInspected).active;
      const disposition=latest.unavailable??(paused?'waiting':superseded?'superseded':null);
      const merged=disposition?null:C.mergeChoiceAcademicObservation(latest.rawChoice,latest.calItem,attempt,choiceObs,{origin:ORIGIN,userId:session.userId,now:observedAt,expectedGeneration,expectedEpoch});
      if(!merged?.changed){
        if(merged?.status==='shared')return {status:'shared',record:merged.record};
        return {status:disposition??merged.status};
      }
      const nextState=merged.state;
      current();
      if(latest.version!==choiceContextVersion())return {status:'superseded'};
      const writeSeq=++storageSeq;
      let delivered=false;
      try{
        await sessionStorageOperation(()=>{
          current();
          if(!clock.observe())return;
          delivered=true;
          return chrome.storage.local.set({[choiceStateKey]:nextState});
        });
      }catch{current();return {status:'storage_failed'};}
      if(!delivered)return {status:'invalid'};
      assertSession();
      applyChoiceAcademicRaw(nextState,writeSeq,true);
      if(controller.signal.aborted)return {status:'cancelled'};
      failureStatus='pending';
      return {status:merged.record.attempt.result,record:merged.record};
    }
  }
  function recordFailure(changes,k,e,stage,module='none',round='initial') {
    const previous=failures[k], failure=C.failureRecord(e,previous);
    if((stage==='activity'&&(round==='recovery'||previous?.recoveryFailed))||
      (stage==='session'&&C.sessionRecoverable(failure)&&round==='recovery'))failure.recoveryFailed=true;
    failures[k]=failure;
    changes.push({type:'failure',key:k,value:failure});
    incidents.push({stage,module,round,code:failure.code,details:failure.details});
    if(incidents.length>100)incidents.shift();
    if(['ACCOUNT_CHANGED','SESSION_EXPIRED'].includes(failure.code))stop(connectionMessages[failure.code],failure.code);
  }
  function resolveFailure(changes,id){
    if(!Object.hasOwn(failures,id))return;
    delete failures[id];
    changes.push({type:'failure',key:id,value:null});
  }
  function candidates(mode,target){
    const dates=new Map();
    for(const month of months()){
      if(mode==='periodic'&&month.historical)continue;
      const snapshot=cache.months[month.key];
      if(!snapshot)continue;
      const ids=new Set(snapshot.activeIds??snapshot.items.map(it=>it.id));
      for(const it of snapshot.items){
        if(mode!=='all'&&!ids.has(it.id))continue;
        const id=key(it);
        if(!dates.has(id))dates.set(id,new Set());
        dates.get(id).add(it.closeAt??null);
      }
    }
    return state.items.filter(it=>it.mod!=='forum'&&(mode==='one'?key(it)===target:mode==='refresh'||dates.has(key(it)))).map(it=>{
      const values=dates.get(key(it));
      const outside=mode==='refresh'&&!values;
      return {it,closeAt:it.mod==='feedback'?it.closeAt:values?.size===1?[...values][0]:null,
        retired:outside&&retiredModules.has(key(it)),historical:outside&&!retiredModules.has(key(it))};
    });
  }
  const serverDeadline=f=>f?.code==='HTTP'&&Number.isFinite(f.details?.retryAfterMs)?f.t+f.details.retryAfterMs:0;
  const serverWaiting=(f,now=Date.now())=>now<serverDeadline(f);

  // La fecha de la copia debe ser válida también si cambió el reloj después de leerla.
  function calendarCopy(m,now){
    const old=cache.months[m.key], verified=calendarTimes[m.key]??old?.t;
    if(!old)return {fresh:false,label:'sin copia'};
    if(!Number.isFinite(verified)||verified<=0||verified>now||old.t!==verified)
      return {fresh:false,label:'sin sello válido',invalid:true};
    const fresh=now-verified<(m.historical?CFG.history:CFG.calendar);
    return {fresh,verified,label:fresh?'copia vigente':'copia vencida'};
  }
  const failureStage=id=>id==='session'?'session':id.startsWith('calendar:')?'calendar':'activity';
  const actionable=phase=>phase==='exhausted'||phase==='action_required';

  function failureStates(){
    const automatic=!stopped&&periodicInterval()>0;
    const ids=Object.keys(failures).filter(id=>!id.startsWith('forum:'));
    if(!ids.length)return {};
    const planned=automatic?new Set(['session',...months().filter(m=>!m.historical).map(m=>'calendar:'+m.key),
      ...candidates('periodic').map(({it})=>key(it)).filter(id=>state.store.manual[id]===undefined)]):new Set();
    return Object.fromEntries(ids.map(id=>{
      const failure=failures[id], phase=failurePhases.get(id);
      const quietRetired=!phase&&retiredModules.has(id)&&C.retiredAccessFailure(failure);
      return [id,quietRetired?'deferred':C.failureVisibility(failure,failureStage(id),phase,planned.has(id))];
    }));
  }

  function markChecking(id,phase='checking'){
    if(!failures[id])return;
    failurePhases.set(id,phase);
    schedule();
  }

  async function synchronize(mode,target,requestedAt,trigger,choiceClock,periodicStartedAt){
    let ownWriteScope;
    try{
      ownWriteScope=isAcademicChoiceEnabled()?ownStorageWrites.openScope():null;
      return await synchronizeUnderLock(mode,target,requestedAt,trigger,choiceClock,ownWriteScope,periodicStartedAt);
    }finally{
      if(ownWriteScope)invalidateUnconfirmedOwnWrites(ownWriteScope.close());
    }
  }
  async function synchronizeUnderLock(mode,target,requestedAt,trigger,choiceClock,ownWriteScope,periodicStartedAt){
    const force=mode==='all', refresh=mode==='refresh', periodic=mode==='periodic';
    const recentOnly=periodic&&trigger!=='visible';
    const manual=force||refresh||mode==='one';
    const beforeRun={
      cache:{...cache,months:{...cache.months},auto:{...cache.auto}}, history, manual:state.store.manual,
      failures:{...failures}, stamps:{...stamps}, calendarTimes:{...calendarTimes}, calendarRefreshes:{...calendarRefreshes},
      exhaustiveAt, refreshSessionAt, sessionFailedAt, sessionFailureStreak, lastRefreshBatchAt, lastPeriodicRun,
      persistedHistoryJSON, persistedVerificationJSON
    };
    // Capture the confirmed stamp before staging this attempt. A failed reread restores beforeRun.
    if(periodic)lastPeriodicRun=periodicStartedAt;
    const proceed=()=>!periodic||(canRunPeriodic()&&!periodicInterrupted);
    let checkingPriority;
    const checkPriority=periodic?()=>{
      // Manual work in another tab advertises its intent while waiting for the account lock.
      checkingPriority??=navigator.locks.query().then(({held})=>{
        if(held.some(lock=>lock.name===manualLockName))periodicInterrupted=true;
      }).finally(()=>{checkingPriority=undefined;});
      return checkingPriority;
    }:null;
    const start=performance.now();state.loading=true;state.error='';
    state.progress=mode==='one'?'Preparando la comprobación…':'Comprobando sesión…';render();
    let errors=0, calendarErrors=0, skipped=0, checked=0, calendarWaiting=0;
    let calendarRequested=0, calendarReused=0, calendarShared=0;
    const monthResults=new Map();
    let calendarSaved=false;
    let refreshChecked=0, ordinaryChecked=0, refreshDeferred=0, gradesUpdated=0;
    const refreshedRecent=[], validReads=new Map();
    const changes=[], extraordinaryMonths=new Map();
    const knownActivities=new Set(state.items.map(key)), confirmedNewActivities=new Set();

    function recordConfirmedActivities(){
      for(const it of state.items){
        const id=key(it);
        if(!knownActivities.has(id))confirmedNewActivities.add(id);
      }
    }
    function mergeOrdinaryAcquisition(target,log,m,fresh){
      const planned=C.planOrdinaryMonthMerge(target,m.key,fresh.ordinaryReport,{syncedAt:fresh.t});
      if(planned.snapshot){
        C.mergeMonth(target,m.key,planned.snapshot,{partial:planned.partial});
        if(planned.persistChange||planned.canRenewStamp)log.push({type:'month',key:m.key,value:planned.snapshot});
      }
      return planned.canRenewStamp;
    }
    function prepareExtraordinaryCommit(candidate,finishedAt,now,finishRefresh){
      const nextCache={...cache,months:{...cache.months}};
      const calendar={...calendarTimes}, refreshes={...calendarRefreshes}, nextFailures={...failures};
      const log=[], extraIncidents=[];
      let renewedMonths=0;
      let choiceMonths=candidate.months;
      for(const {m,fresh,error} of extraordinaryMonths.values()){
        const id='calendar:'+m.key;
        if(fresh&&mergeOrdinaryAcquisition(nextCache,log,m,fresh)){
          calendar[m.key]=fresh.t;
          if(!m.historical)refreshes[m.key]=finishedAt;
          renewedMonths++;
          const receipt=choiceMonths[m.key];
          if(receipt?.t===fresh.t){
            if(choiceMonths===candidate.months)choiceMonths={...choiceMonths};
            choiceMonths[m.key]={...receipt,ordinaryRefAt:fresh.t};
          }
          if(Object.hasOwn(nextFailures,id)){
            delete nextFailures[id];
            log.push({type:'failure',key:id,value:null});
          }
        }else{
          const failure=C.failureRecord(error??C.problem('HTML_INCOMPATIBLE'),nextFailures[id],now);
          nextFailures[id]=failure;
          log.push({type:'failure',key:id,value:failure});
          extraIncidents.push({stage:'calendar',module:'none',round:'initial',code:failure.code,details:failure.details});
        }
      }
      const completesRefresh=finishRefresh&&extraIncidents.length===0;
      const completedRefreshAt=completesRefresh?finishedAt:refreshSessionAt;
      return {...prepareAppend(log,renewedMonths>0||completesRefresh,calendar,refreshes,completedRefreshAt),
        nextCache,calendar,refreshes,nextFailures,extraIncidents,renewedMonths,completedRefreshAt,
        candidate:choiceMonths===candidate.months?candidate:{...candidate,months:choiceMonths}};
    }
    const discovery={attempted:0,valid:0,missing:0,ambiguous:0,rejected:0,errors:0,limitedViews:0,
      added:0,duplicates:0,conflicts:0,limitSkipped:0,extractMs:0,writeMs:0,write:'not_attempted'};
    const discoveredCandidates=new Map();
    const generation=cancelSerial;
    const currentDiscovery=()=>!cancelled&&cancelSerial===generation&&proceed();
    let sourceCourses;
    function observeDiscovery(doc,it){
      if(stopped||!currentDiscovery())return;
      const start=performance.now();
      try{
        sourceCourses??=calendarSourceCourses();
        const courseId=sourceCourses.get(key(it));
        if(!courseId||courseId!==it.courseId){discovery.rejected++;return;}
        discovery.attempted++;
        const result=C.extractCourseCatalog(doc,{origin:ORIGIN,expectedMod:it.mod,expectedCmid:it.cmid,expectedCourseId:courseId});
        if(result.status==='missing_selector'){discovery.missing++;return;}
        if(result.status==='ambiguous_selector'){discovery.ambiguous++;return;}
        if(!result.ok){discovery.rejected++;return;}
        discovery.valid++;
        if(result.truncated||result.capped)discovery.limitedViews++;
        for(const candidate of result.items)
          discoveredCandidates.set(candidate.courseId+':'+key(candidate),candidate);
      }catch{discovery.errors++;}
      finally{discovery.extractMs+=performance.now()-start;}
    }
    const retryQueue=new Map(), timeoutPhase={headers:0,body:0};
    let recoveryBlocked=false, pauseAdvances=false;
    let initialErrors=0, retriesAttempted=0, recoveredAfterRetry=0, persistentErrors=0, initialDurationMs=0, recoveryDurationMs=0;
    let finalMessage='',buildFinalSummary=null,persistFailed=false;
    let archived=0, reactivated=0, cacheHits=0, changed=0, detected=0, unknownClose=0, shared=false, saveStamps=periodic;
    const recovered={forum:0,assign:0,quiz:0,feedback:0};
    let quizOpening,assignGroup,sessionProbe,refreshRedirect=false,refreshComplete=false,refreshSessionFailed=false;
    const recognizedAbsences={quiz_no_attempts:0,quiz_unavailable:0,quiz_not_yet_open:0,quiz_scheduled:0,quiz_closed_unknown:0};
    const choiceAcademicActive=isAcademicChoiceEnabled();
    const choiceAutoActive=isAcademicChoiceAutoVerifyEnabled();
    let workingChoiceState=choiceAcademicActive?choiceAcademicState.persisted:null;
    let workingChoiceInspected=choiceAcademicActive?choiceAcademicState:null;
    const choiceStorageBase=choiceAcademicActive?choiceAcademicState.persisted:null;
    let ordinaryChoiceState=choiceAcademicActive&&refresh?choiceStorageBase:null;
    const choiceComplementaryBase=choiceAcademicActive?discoveredEvidence.persisted:null;
    let workingChoiceCalendar=choiceAcademicCalendar;
    let choiceStopThisRun=false, choiceCommitBlocked=false;
    let choicePauseWrittenThisRun=false, choiceStateCommitted=false;
    let expectedChoiceJSON=persistedChoiceJSON;
    const expectedComplementaryJSON=persistedDiscoveredEvidenceJSON;
    const expectedStorage=()=>({
      [choiceStateKey]:expectedChoiceJSON,[discoveredEvidenceKey]:expectedComplementaryJSON,
      [historyKey]:persistedHistoryJSON,[stampKey]:persistedVerificationJSON
    });
    const acknowledgePause=raw=>{
      choicePauseWrittenThisRun=true;
      expectedChoiceJSON=canonicalStorageJSON(raw);
    };
    const choiceMayProceed=()=>!stopped&&!cancelled&&proceed()&&sessionIsCurrent();
    const choiceContextStillCurrent=fresh=>fresh.version===choiceContextVersion()&&fresh.revision===ownWriteScope?.revision;
    const freshChoiceContextAllows=(fresh,{automatic=false,forCommit=false}={})=>{
      if(!choiceMayProceed()||fresh.readFailed||!choiceContextStillCurrent(fresh))return false;
      const state=fresh.freshAcad;
      if(!state||state.overLimit||!(automatic?isAcademicChoiceAutoVerifyEnabled(state):isAcademicChoiceEnabled(state)))return false;
      if(!forCommit&&fresh.active)return false;
      const {pause429:basePause,...base}=choiceStorageBase;
      const {pause429:currentPause,...latest}=state.persisted;
      const ownPause=forCommit&&choicePauseObserved&&sameChoiceState(currentPause,choicePauseObserved);
      return sameChoiceState(base,latest)&&(sameChoiceState(basePause,currentPause)||ownPause)&&
        sameChoiceState(choiceComplementaryBase,fresh.freshComp?.persisted);
    };
    let choiceStateDirty=false, choicePauseObserved=null, choicePausedThisRun=false, choicePlan=null, choicePauseAtPlan=null;
    let choiceTemporarilyIneligibleThisRun=false, choiceGetsDispatched=0;
    const observeChoiceClock=now=>{
      if(!choiceAcademicActive||choiceClock.observe(now))return true;
      choiceTemporarilyIneligibleThisRun=true;
      choiceStopThisRun=true;
      return false;
    };
    const readChoiceContext=(includeOrdinary=false)=>{
      const now=Date.now();
      observeChoiceClock(now);
      return readFreshChoicePause(now,workingChoiceInspected,discoveredEvidence,observeChoiceClock,includeOrdinary,ownWriteScope,expectedStorage);
    };
    const choiceAttemptResults=[], choiceFailuresThisRun=new Map();
    const choiceMonthDispatches=[];
    const choiceVisitReads=new Map();
    const choiceCalendarAcquisitions=new Map(), historyPromotions=new Map();
    const choiceModeBudgetLimit=mode==='periodic'?C.CHOICE_ACADEMIC_LIMITS.periodicLimit
      :mode==='all'?C.CHOICE_ACADEMIC_LIMITS.allLimit
      :mode==='one'?C.CHOICE_ACADEMIC_LIMITS.individualLimit
      :mode==='refresh'?C.CHOICE_ACADEMIC_LIMITS.refreshOrdinaryLimit
      :C.CHOICE_ACADEMIC_LIMITS.normalLimit;
    const choiceRunSummary=choiceAcademicActive?{
      enabled:true,autoVerify:choiceAutoActive,calendarEvents:0,calendarEventsConfirmed:0,monthsRecovered:0,activeCount:0,retiredCount:0,outOfWindowCount:0,
      uncertainMonths:0,capacityOmittedEvents:0,hasCapacityUncertainty:false,
      promotedHistory:0,promotedHistoryStaged:0,planned:0,initialChecked:0,refreshAdvanced:0,retriesAttempted:0,recoveredAfterRetry:0,
      confirmedCurrent:0,pausedSkipped:0,futureSkipped:0,archivedSkipped:0,cacheHits:0,errors:0,deferredByBudget:0,
      reverifyRound:null
    }:null;
    lastRun={mode,trigger,manual,checked:0,activityErrors:0,calendarErrors:0,skipped:0,recovered,recognizedAbsences};
    try{
      assertSession();
      if(cancelled){finalMessage='Comprobación cancelada.';return;}
      if(checkPriority)await checkPriority();
      if(!proceed()){finalMessage='Actualización periódica interrumpida.';return;}
      if(force && exhaustiveAt>=requestedAt){
        observation.session=failures.session?'shared_wait':'shared_result';shared=true;finalMessage='Actualización finalizada. Se usaron los resultados de otra pestaña.';
        return;
      }
      if(mode!=='one'){
        if(!session.sesskey) throw C.problem('SESSION_EXPIRED');
        const failure=failures.session, now=Date.now();
        if(refresh&&refreshSessionAt>=requestedAt){
          shared=true;sessionProbe='shared';observation.session=failure?'shared_wait':'shared_valid';
          finalMessage=failure?sessionWaiting:'Actualización finalizada. Se usaron los resultados de otra pestaña.';
          return;
        }
        const backoff=failure&&(now<failure.retryAt||serverWaiting(failure,now));
        const concurrentFail=Boolean(refresh&&failure&&sessionFailedAt>=requestedAt);
        const manualRetry=refresh&&failure&&!concurrentFail?C.sessionManualRetry(failure,now,sessionFailureStreak):null;
        if(!force&&(concurrentFail||(backoff&&!manualRetry?.allowed))){
          sessionProbe='waiting';observation.session='deferred';
          finalMessage=manualRetry?.eligible&&!manualRetry.allowed
            ? (manualRetry.reason==='retry_after'
              ? 'La sesión está en espera por indicación del servidor. Intenta de nuevo más tarde.'
              : `La sesión está en espera. Deja pasar ${Math.round(manualRetry.cooldownMs/1000)} segundos desde la última comprobación antes de pulsar Actualizar.`)
            : sessionWaiting;
          return;
        }
        sessionProbe='requested';observation.session='requested';
        // Confirms the current cookie account before storing any remote data.
        markChecking('session');
        try {
          const html=await request(`${ORIGIN}/my/`);
          const parsing=performance.now();
          try{const page=new DOMParser().parseFromString(html,'text/html');C.checkIdentity(page,session.userId);}
          finally{elapsed('identityValidation',parsing);}
          observation.session='validated';resolveFailure(changes,'session');
          if(sessionFailedAt||sessionFailureStreak){sessionFailedAt=0;sessionFailureStreak=0;saveStamps=true;}
          remoteValidated=true;
          const arrivals=arrivalHints();
          if(arrivals.length||visitCleanup||visitHints.length)await updateVisits({add:arrivals,prune:true}).catch(()=>{});
        }finally{failurePhases.delete('session');}
        showProgress('Revisando los meses del calendario…');
        const windowMonths=months(), calendarStart=performance.now();
        const targetMonths=recentOnly?windowMonths.filter(m=>!m.historical):windowMonths;
        const choiceRecoveryKeys=new Set();
        if(choiceAcademicActive&&!force){
          const calCheckNow=Date.now();
          const recoveryPlan=C.selectChoiceRecoveryMonths(targetMonths,{
            cacheMonths:cache.months,calendarTimes,calendarRefreshes,failures,
            choiceInspected:workingChoiceInspected,mode,requestedAt,now:calCheckNow
          });
          for(const mk of recoveryPlan.selectedKeys)choiceRecoveryKeys.add(mk);
        }
        // Keep ordinary work in its existing order and queue extraordinary work by recovery turn.
        const targetByKey=new Map(targetMonths.map(m=>[m.key,m]));
        const calendarWork=choiceRecoveryKeys.size
          ? [...targetMonths.filter(m=>!choiceRecoveryKeys.has(m.key)),...Array.from(choiceRecoveryKeys,mk=>targetByKey.get(mk))]
          : targetMonths;
        await pool(calendarWork,async m=>{
          const old=cache.months[m.key], fk='calendar:'+m.key;
          const calendarFailure=failures[fk], inspectedAt=Date.now();
          if(!force&&calendarFailure&&(inspectedAt<calendarFailure.retryAt||serverWaiting(calendarFailure,inspectedAt))){
            calendarWaiting++;
            monthResults.set(m,'en espera');
            return;
          }
          const freshEnough=calendarCopy(m,inspectedAt).fresh;
          const refreshMonth=refresh&&!m.historical;
          const sharedMonth=refreshMonth && (calendarRefreshes[m.key]??0)>=requestedAt;
          const ordinaryNeedsMonth=force||(periodic&&!m.historical)||!freshEnough||(refreshMonth&&!sharedMonth);
          const recoveringChoice=choiceRecoveryKeys.has(m.key);
          if(!ordinaryNeedsMonth&&!recoveringChoice){
            calendarReused++;
            if(refreshMonth)calendarShared++;
            monthResults.set(m,refreshMonth?'copia compartida':'copia guardada');
            metrics.cacheHits++;
            return;
          }
          const extraordinary=recoveringChoice&&!ordinaryNeedsMonth;
          const noteRequest=()=>{
            calendarRequested++;
            monthResults.set(m,'sin confirmar');
            showProgress(`Consultando calendario… ${calendarRequested} ${calendarRequested===1?'mes solicitado':'meses solicitados'}`);
            markChecking(fk);
          };
          const authorization=choiceAcademicActive&&observeChoiceClock()?await readChoiceContext():null;
          let admitted=false;
          const control=choiceAcademicActive?{
            dispatch(){
              const now=Date.now();
              const currentMonthKeys=months(now).map(month=>month.key);
              if(observeChoiceClock(now)&&authorization&&freshChoiceContextAllows(authorization)&&currentMonthKeys.includes(m.key)){
                const inspected=C.inspectChoiceAcademicState(workingChoiceState,ORIGIN,session.userId,now);
                const month=C.assessChoiceCalendarMonth(m,{
                  ordinaryMonth:old,ordinaryTime:calendarTimes[m.key]??old?.t,choiceInspected:inspected,now
                });
                const failure=failures[fk];
                const retryAllowed=!failure||(now>=failure.retryAt&&!serverWaiting(failure,now));
                admitted=month.status!=='deferred_clock'&&!choiceMonthDispatches.some(turn=>turn.key===m.key)&&
                  (!extraordinary||(month.recoveryEligible&&retryAllowed));
                if(admitted){
                  workingChoiceState=C.recordChoiceMonthDispatch(workingChoiceState,m.key,currentMonthKeys);
                  choiceStateDirty=true;
                  choiceMonthDispatches.push({key:m.key,extraordinary});
                }
              }
              if(extraordinary&&!admitted)return false;
              noteRequest();
              return true;
            },
            observe:observeChoiceClock,
            pauseTime:()=>choiceClock.highWater,
            choiceAdmitted:()=>admitted
          }:null;
          if(!control)noteRequest();
          try{
            const fresh=await fetchMonth(m,control,extraordinary);assertSession();
            if(!fresh)return;
            const authorizeResponse=async()=>fresh.choiceReport&&observeChoiceClock()&&
              freshChoiceContextAllows(await readChoiceContext())&&observeChoiceClock()&&
              months(choiceClock.highWater).some(month=>month.key===m.key);
            // The extraordinary POST has no ordinary authorization of its own.
            if(extraordinary&&!await authorizeResponse())return;
            const merging=performance.now();
            // An extraordinary response never changes the live calendar or ordinary planning.
            // Keep the report and recompute the merge against the final ordinary base under the lock.
            if(extraordinary)extraordinaryMonths.set(m.key,{m,fresh});
            const canRenewOrdinary=!extraordinary&&mergeOrdinaryAcquisition(cache,changes,m,fresh);
            if(fresh.choiceReport&&(extraordinary||await authorizeResponse())){
              // This is an acquisition count, before merge admission or persistence.
              choiceRunSummary.calendarEvents+=fresh.choiceReport.events.length;
              const mergeOpts={
                origin:ORIGIN,userId:session.userId,now:fresh.t,syncedAt:fresh.t,
                completeness:fresh.choiceReport.completeness,
                canRetire:fresh.choiceReport.canRetire,
                rejectedCount:fresh.choiceReport.rejectedCount,
                conflictCount:fresh.choiceReport.conflictCount,
                structuralIssues:fresh.choiceReport.structuralIssues,
                ordinaryRefAt:canRenewOrdinary?fresh.t:undefined,
                activeMonthKeys:months(choiceClock.highWater).map(month=>month.key),dispatched:true
              };
              const mergedMonth=C.mergeChoiceCalendarMonth(workingChoiceState,m.key,fresh.choiceReport.events,mergeOpts);
              if(mergedMonth.changed){
                if(fresh.choiceReport.events.length)choiceCalendarAcquisitions.set(m.key,fresh.choiceReport.events);
                workingChoiceState=mergedMonth.state;
                workingChoiceInspected=C.inspectChoiceAcademicState(workingChoiceState,ORIGIN,session.userId,fresh.t);
                choiceStateDirty=true;
              }
              if(!extraordinary&&ordinaryChoiceState){
                const mergedOrdinary=C.mergeChoiceCalendarMonth(ordinaryChoiceState,m.key,fresh.choiceReport.events,mergeOpts);
                if(mergedOrdinary.changed)ordinaryChoiceState=mergedOrdinary.state;
              }
              if(recoveringChoice&&!extraordinary)choiceRunSummary.monthsRecovered++;
            }
            if(extraordinary)return;
            if(canRenewOrdinary){
              calendarTimes[m.key]=fresh.t;
              monthResults.set(m,{t:fresh.t,recovered:!!calendarFailure});
              if(!m.historical)refreshedRecent.push(m.key);
              saveStamps=true;
              resolveFailure(changes,fk);
            }else{
              calendarErrors++;
              monthResults.set(m,'consulta fallida');
              recordFailure(changes,fk,C.problem('HTML_INCOMPATIBLE'),'calendar');
            }
            collect();schedule();elapsed('calendarMerge',merging);
          }
          catch(e){
            if(admitted&&e.pause429){
              choicePauseObserved=e.pause429;
              choicePausedThisRun=true;
            }
            if(!cancelled&&!stopped){
              if(!extraordinary){
                calendarErrors++;
                monthResults.set(m,'consulta fallida');
                recordFailure(changes,fk,e,'calendar');
              }
              else if(['ACCOUNT_CHANGED','SESSION_EXPIRED'].includes(e.code))stop(connectionMessages[e.code],e.code);
              else if(admitted&&!e.pause429)extraordinaryMonths.set(m.key,{m,error:e});
            }
          }
          finally{failurePhases.delete(fk);}
        },proceed,checkPriority);
        elapsed('calendarWall',calendarStart);
      }
      assertSession();
      if(choiceAcademicActive&&workingChoiceState&&observeChoiceClock()){
        const promoNow=Date.now();
        workingChoiceInspected=C.inspectChoiceAcademicState(workingChoiceState,ORIGIN,session.userId,promoNow);
        workingChoiceCalendar=consolidateEligibleChoice(workingChoiceInspected,promoNow);
        choiceRunSummary.activeCount=workingChoiceCalendar.activeKeys.size;
        choiceRunSummary.retiredCount=workingChoiceCalendar.retiredKeys.size;
        choiceRunSummary.outOfWindowCount=workingChoiceCalendar.outOfWindowKeys.size;
        for(const calItem of workingChoiceCalendar.items){
          if(calItem.retired||calItem.courseConflict||calItem.outOfWindow)continue;
          const promo=C.promoteComplementaryChoice(workingChoiceState,calItem,discoveredEvidence.persisted,{
            origin:ORIGIN,userId:session.userId,now:promoNow
          });
          if(promo.changed){
            workingChoiceState=promo.state;
            workingChoiceInspected=C.inspectChoiceAcademicState(workingChoiceState,ORIGIN,session.userId,promoNow);
            choiceStateDirty=true;
            if(promo.promotedHistory)historyPromotions.set(calItem.key,promo.record);
          }
        }
      }
      const now=Date.now();
      const distance=it=>it.due==null?Infinity:Math.abs(it.due-now/1000);
      const offered=candidates(periodic&&!recentOnly?'normal':mode,target)
        .sort((a,b)=>distance(a.it)-distance(b.it));
      const choicePlanNow=Date.now();
      observeChoiceClock(choicePlanNow);
      choicePauseAtPlan=choiceAutoActive?activeChoicePause(choicePlanNow,workingChoiceInspected,discoveredEvidence):null;
      choicePlan=choiceAutoActive&&mode!=='one'
        ? C.planChoiceChecks(workingChoiceCalendar.items,workingChoiceInspected,{mode,now:choicePlanNow,pause:choicePauseAtPlan})
        : null;
      if(choicePlan){
        for(const [id,decision] of choicePlan.decisions){
          if(decision.decision!=='deferred_capacity')continue;
          const item=workingChoiceCalendar.map.get(id);
          const resolved=C.resolveChoiceAcademicRecord(workingChoiceInspected,item,choicePlanNow);
          choiceAttemptResults.push({key:id,courseId:item.courseId,generation:resolved.currentGeneration,round:'initial',disposition:'deferred'});
        }
      }
      const refreshChoiceInput=refresh&&choiceAutoActive
        ? selectRefreshChoiceInput({
            ordinaryState:ordinaryChoiceState,
            workingCalendar:workingChoiceCalendar,
            workingInspected:workingChoiceInspected,
            hasExtraordinaryStaging:extraordinaryMonths.size>0,
            now:choicePlanNow
          })
        : null;
      const refreshPlan=refresh?C.planRefresh(offered,{
        ...state.store,failures,stamps,visits:visitHints,lastBatchAt:lastRefreshBatchAt,now:choicePlanNow,
        ...(refreshChoiceInput?{choiceCandidates:refreshChoiceInput.choiceCandidates,choiceState:refreshChoiceInput.choiceState,choicePause:choicePauseAtPlan}:{})
      }):null;
      observation.visitedEligible=refreshPlan?.visitedEligible??0;
      observation.outsideAdvanceWindow=refreshPlan?.outsideWindow??0;
      refreshDeferred=refreshPlan?.eligible.size??0;
      const activityStart=performance.now(), cooling=lastRefreshBatchAt>0&&choicePlanNow-lastRefreshBatchAt<CFG.refreshInterval;
      for(const {it,retired} of offered){
        const id=key(it);
        if(!refreshPlan?.eligible.has(id))continue;
        const status=state.store.auto[id], stamp=stamps[id];
        const group=retired?'retired':!status?.done?'pending':stamp?.stateAt===status.t&&stamp.grade?'graded':'awaitingGrade';
        observation.planGroups[group]++;
      }
      const unique=refresh?offered.filter(candidate=>{
        if(!candidate.retired&&!candidate.historical)return true;
        const id=key(candidate.it);
        if(refreshPlan.selected.has(id))return true;
        if(refreshPlan.eligible.has(id)){
          observation.outcomes.set(candidate.it,'cachedDeferred');
          observation[cooling?'cooldownDeferred':'batchDeferred']++;
        }
        return false;
      }):offered;
      // Revisit at most two matching pre-Moove failures per automatic run, under the existing account lock.
      const upgraded=manual?new Set():new Set(unique.filter(({it})=>{
        const id=key(it), failure=failures[id];
        return state.store.manual[id]===undefined&&Date.now()<failure?.retryAt&&C.selectorUpgrade(it,failure,stamps[id]);
      }).slice(0,2).map(({it})=>key(it)));
      detected=unique.length;
      unknownClose=unique.filter(candidate=>candidate.closeAt===null).length;
      for(const {it} of unique){
        if(state.store.manual[key(it)]===undefined&&state.store.auto[key(it)])
          observation.outcomes.set(it,'cachedDeferred');
      }
      // The estimate covers initial reads only. Re-evaluate at dispatch because a TTL
      // can expire in the queue or a failed request can suspend optional advances.
      function initialDecision(candidate){
        const {it,closeAt}=candidate,id=key(it),failure=failures[id],stamp=stamps[id];
        if(mode==='one'&&stamp?.observedAt>=requestedAt)return 'shared';
        const policy=C.verificationDecision({item:it,status:cache.auto[id],manual:state.store.manual[id],failure,stamp,closeAt,mode});
        const decision=serverWaiting(failure)&&!force&&mode!=='one'&&(policy==='check'||upgraded.has(id))?'backoff':upgraded.has(id)?'check':policy;
        if(refreshPlan?.selected.has(id)&&(candidate.retired||candidate.historical||decision==='cache'||decision==='archive'))
          return calendarErrors||calendarWaiting||pauseAdvances?'courtesy':'advance';
        return decision;
      }
      const needsRead=d=>d==='check'||d==='advance';
      const planned=new Set(unique.filter(candidate=>needsRead(initialDecision(candidate))));
      let completed=0;
      const reuseText=calendarReused?'Reutilizando resultados guardados del calendario…':'Sin actividades seleccionadas para comprobar.';
      const activityProgress=()=>planned.size?`Comprobando actividades… ${completed}/${planned.size}`:reuseText;
      showProgress(activityProgress());
      const verify=async (candidate,round='initial',timeoutMs=CFG.timeout)=>{
        const {it,closeAt}=candidate;
        const id=key(it), previous=cache.auto[id], stamp=stamps[id], failure=failures[id];
        if(round==='initial'){
          const decision=initialDecision(candidate),advance=decision==='advance';
          if(needsRead(decision)){
            if(!planned.has(candidate)){planned.add(candidate);state.progress=activityProgress();schedule();}
          }else if(planned.delete(candidate)){state.progress=activityProgress();schedule();}
          if(decision==='shared'){shared=true;observation.outcomes.set(it,failure?'waitingBackoff':'cachedFresh');return;}
          if(decision==='courtesy'){
            observation.outcomes.set(it,'cachedDeferred');
            observation.courtesyDeferred++;
            return;
          }
          if(advance){refreshChecked++;if(refreshPlan.visitId===id)observation.visitedSelected++;}
          if(decision!=='check'&&!advance){
            const deferred=refreshPlan?.eligible.has(id);
            observation.outcomes.set(it,decision==='manual'?'manualOnly':decision==='backoff'?'waitingBackoff':deferred?'cachedDeferred':'cachedFresh');
            if(deferred)observation[cooling?'cooldownDeferred':'batchDeferred']++;
            metrics.cacheHits++;
            if(decision==='cache')cacheHits++;
            if(decision==='backoff')skipped++;
            if(decision==='archive')archived++;
            return;
          }
          if(checkPriority){await checkPriority();if(!proceed())return;}
          if(refreshPlan?.eligible.has(id))refreshDeferred--;
          if(!advance)ordinaryChecked++;
          checked++;elapsed('activityQueue',activityStart);
        }else{
          observation.retriesAttempted=++retriesAttempted;
        }
        observation.attempts++;
        observation.outcomes.set(it,'attemptedFailed');
        markChecking(id,round==='recovery'?'recovering':'checking');
        try{
          const readHint=visitHints.find(v=>v.id===id);
          let status=await checkDone(it,timeoutMs,closeAt,mode==='one',candidate.retired||candidate.historical||refreshPlan?.visitId===id,observeDiscovery);
          assertSession();
          if(cancelled){observation.failedAttempts++;return;}
          if(it.mod==='quiz'&&previous?.source==='moodle'){
            if(status.t<previous.t||(stamp?.stateAt===previous.t&&status.t<stamp.t))
              throw C.problem('STATE_UNKNOWN',{quizIssue:'clock'});
            if(previous.done&&status.absence==='quiz_no_attempts')
              throw C.problem('STATE_UNKNOWN',{quizIssue:'conflict'});
          }
          if(status.feedbackState==='unknown'){
            observation.ambiguousViews++;
          }else{
            observation.validViews++;
            if(round==='recovery')recoveredAfterRetry++;
            if(failures[id])recovered[it.mod]++;
            if(readHint)validReads.set(id,readHint.t);
            observation.outcomes.set(it,'verifiedLive');
            if(status.done||(it.mod==='assign'&&!status.noOnlineSubmission)||status.absence==='quiz_no_attempts')observation.participationEvidence++;
            if(status.feedbackState||status.assignAvailability||status.absence)observation.availabilityEvidence++;
          }
          if(status.done)observation.completionEvidence++;
          if(status.grade||status.evaluationGrade)observation.gradeEvidence++;
          // Un GET correcto resuelve el fallo técnico incluso si la encuesta sigue sin confirmar.
          if(round==='recovery')errors--;
          quizOpening=status.quizOpening??quizOpening;
          assignGroup=status.assignGroup??assignGroup;
          if(Object.hasOwn(recognizedAbsences,status.absence))recognizedAbsences[status.absence]++;
          const gradeSeen=Boolean(status.grade);
          if((candidate.retired||candidate.historical)&&previous?.evaluationGrade&&!status.done&&!status.evaluationGrade){
            // The optional probe saw no new grade. Keep the dated evaluation already on record.
            status={...previous,t:status.t,closed:status.closed};
          }
          // A later unfinished attempt or availability-only read cannot revoke a prior completion.
          // Un aviso de acceso no resuelve un intento pendiente de la misma cuenta y finalización.
          const quizUnfinished=it.mod==='quiz'&&previous?.source==='moodle'&&previous.done&&!status.done&&
            (!status.absence||(stamp?.stateAt===previous.t&&stamp.quizUnfinished===true));
          if(previous?.done&&(it.mod==='quiz'&&status.absence==='quiz_closed_unknown'||previous.source==='moodle'&&
              (it.mod==='feedback'||it.mod==='quiz'&&!status.done))){
            status={...previous,t:status.t,closed:status.closed};
          }
          const closureConfirmed=!status.absence&&status.closed&&closeAt&&(status.t>closeAt||it.mod==='feedback'&&status.t===closeAt);
          const closedAt=closureConfirmed?closeAt:(candidate.retired||candidate.historical)&&closeAt==null?stamp?.closedAt??null:null;
          const previousGrade=previous?.done&&stamp?.stateAt===previous.t?stamp.grade:null;
          const carryGrade=status.done&&!gradeSeen&&previousGrade&&(it.mod==='quiz'?previous.source==='moodle':
            candidate.retired||candidate.historical||refreshPlan?.selected.has(id)||status.grade);
          if(carryGrade)status={...status,grade:previousGrade};
          if(previous&&gradeSeen&&status.grade!==previousGrade)gradesUpdated++;
          if(stamp?.closedAt && stamp.closedAt!==closedAt)reactivated++;
          if(!previous||previous.done!==status.done||previous.source!==status.source||previous.absence!==status.absence||previous.available!==status.available||previous.feedbackState!==status.feedbackState||previous.noOnlineSubmission!==status.noOnlineSubmission||previous.evaluationGrade!==status.evaluationGrade||previous.quizOpenAt!==status.quizOpenAt||previous.assignAvailability!==status.assignAvailability){
            const value={done:status.done,source:status.source,t:status.t,...(status.absence?{absence:status.absence}:{}),
              ...(status.available?{available:true}:{}),...(status.feedbackState?{feedbackState:status.feedbackState}:{}),
              ...(status.noOnlineSubmission?{noOnlineSubmission:true}:{}),...(status.evaluationGrade?{evaluationGrade:status.evaluationGrade}:{}),...(status.quizOpenAt?{quizOpenAt:status.quizOpenAt}:{}),
              ...(status.assignAvailability?{assignAvailability:status.assignAvailability}:{})};
            cache.auto[id]=value;
            changes.push({type:'auto',key:id,value});
            changed++;
          }
          if((stamp?.closedAt??null)!==closedAt){
            changes.push({type:"closure",key:id,value:{closedAt,t:status.t}});
            if(previous && previous.done===status.done && previous.source===status.source)changed++;
          }
          stamps[id]={t:status.t,stateAt:cache.auto[id].t,closedAt,observedAt:performance.timeOrigin+performance.now(),
            ...(quizUnfinished?{quizUnfinished:true}:{}),
            ...(status.grade?{grade:status.grade}:{}),...(it.mod==='quiz'?{quizSelectorRevision:1}:{})};
          if(carryGrade)stamps[id].gradeAt=stamp.gradeAt??(it.mod==='quiz'&&!gradesSeenInResponse.has(stamp)?previous.t:stamp.t);
          if(gradeSeen){
            if(it.mod==='quiz')stamps[id].gradeAt=status.t;
            gradesSeenInResponse.add(stamps[id]);
          }
          saveStamps=true;
          resolveFailure(changes,id);
        }
        catch(e){
          observation.failedAttempts++;
          if(['REDIRECT','SESSION_EXPIRED','ACCOUNT_CHANGED','IDENTITY_CONFLICT','IDENTITY_MISSING','TIMEOUT','NETWORK'].includes(e.code)||
              e.code==='HTTP'&&(e.details?.http===429||e.details?.http>=500))pauseAdvances=true;
          if(cancelled||stopped)return;
          if(round==='initial'){errors++;initialErrors++;}
          else persistentErrors++;
          if(e.code==='TIMEOUT'&&Object.hasOwn(timeoutPhase,e.details?.phase))timeoutPhase[e.details.phase]++;
          recordFailure(changes,id,e,'activity',it.mod,round);
          if(e.code==='IDENTITY_CONFLICT'){
            recoveryBlocked=true;
            if(force||periodic)stop();
          }
          const delay=mode!=='one'&&round==='initial'?C.recoveryWait(e):null;
          if(delay!==null&&!stopped)retryQueue.set(id,{candidate,readyAt:performance.now()+delay});
          stamps[id]={...(stamp??{t:0,stateAt:0,closedAt:null}),observedAt:performance.timeOrigin+performance.now(),...(it.mod==='quiz'?{quizSelectorRevision:1}:{})};
          saveStamps=true;
        }finally{
          if(failures[id]&&round==='initial'&&retryQueue.has(id))failurePhases.set(id,'queued');
          else failurePhases.delete(id);
        }
        if(!stopped&&!cancelled){
          rowCoverage.set(it,observation.outcomes.get(it));
          if(round==='initial')completed++;
          state.progress=round==='initial'?activityProgress():
            `Recuperando información de Moodle… ${retriesAttempted} comprobadas`;
          schedule();
        }
      };
      await pool(unique,candidate=>verify(candidate),proceed);
      // A batch is computed from one storage base. Any foreign change invalidates that plan;
      // discarding speculative updates preserves the newer state without replaying stale operations.
      const verifyChoiceAcademic=async(choiceEntry,round='initial',timeoutMs=CFG.timeout)=>{
        const {item:calItem,isAdvance=false,plannedGeneration}=choiceEntry;
        const id=calItem.key;
        const roundId=choicePlan?.reverifyRound?.roundId??null;
        const outcome={key:id,courseId:calItem.courseId,generation:plannedGeneration,round,roundId,disposition:'not_dispatched'};
        if(isAdvance)outcome.advance=true;
        choiceAttemptResults.push(outcome);
        if(choiceGetsDispatched>=choiceModeBudgetLimit){
          outcome.disposition='deferred';
          outcome.reason='budget';
          return;
        }
        // --- R2-08 Phase 1: Full pre-dispatch revalidation (gate, account/origin, session, cancel, pause,
        // shared storage reconciliation, clock/month eligibility, identity & generation, temporal availability, budget) ---
        if(CHOICE_ACADEMIC_RELEASE_ENABLED!==true||stopped||cancelled||!proceed()||choiceStopThisRun)return;
        if(!sessionIsCurrent())return;
        if(checkPriority){await checkPriority();if(!proceed()||stopped||cancelled)return;}
        if(!observeChoiceClock()){
          outcome.reason='clock';
          return;
        }
        const freshPause=await readChoiceContext();
        if(stopped||cancelled||!proceed()||!sessionIsCurrent())return;
        if(!freshChoiceContextAllows(freshPause,{automatic:mode!=='one'})){
          outcome.disposition=freshPause.readFailed||freshPause.active?'deferred':'invalidated';
          choiceStopThisRun=true;
          choicePausedThisRun=true;
          choiceTemporarilyIneligibleThisRun=true;
          if(round==='initial')choiceRunSummary.pausedSkipped++;
          return;
        }
        const freshComp=freshPause.freshComp??discoveredEvidence;
        const dispatchNow=Date.now();
        if(!observeChoiceClock(dispatchNow)){
          outcome.reason='clock';
          return;
        }
        const liveInspected=C.inspectChoiceAcademicState(workingChoiceState,ORIGIN,session.userId,dispatchNow);
        if(liveInspected.unsupportedFutureSchema||liveInspected.overLimit){
          choiceStopThisRun=true;
          choiceTemporarilyIneligibleThisRun=true;
          return;
        }
        if(mode==='one'?!isAcademicChoiceEnabled(liveInspected):!isAcademicChoiceAutoVerifyEnabled(liveInspected)){
          choiceStopThisRun=true;
          return;
        }
        const livePause=activeChoicePause(dispatchNow,liveInspected,freshComp);
        if(freshPause.active||livePause.active){
          choicePausedThisRun=true;
          choiceStopThisRun=true;
          if(round==='initial')choiceRunSummary.pausedSkipped++;
          return;
        }
        // Re-consolidate eligible calendar months at dispatchNow: if clock rolled back or months became deferred, STOP dispatching!
        const liveCalendar=consolidateEligibleChoice(liveInspected,dispatchNow);
        const liveCalItem=liveCalendar.map.get(id);
        if(!liveCalItem||liveCalItem.retired||liveCalItem.outOfWindow||liveCalItem.courseConflict||liveCalItem.dateConflict){
          if(Object.keys(liveInspected.deferred.months).length>0||Object.keys(liveInspected.deferred.items).length>0||Object.keys(liveInspected.deferred.bindingEpochs).length>0){
            choiceTemporarilyIneligibleThisRun=true;
          }
          return;
        }
        if(!sameChoiceBinding(calItem,liveCalItem))return;
        const liveResolved=C.choiceAcademicAdmission(liveInspected,liveCalItem,dispatchNow);
        if(liveResolved.decision!=='admissible'){
          if(liveResolved.decision.startsWith('deferred_')){
            outcome.disposition='deferred';
            if(liveResolved.decision==='deferred_clock')choiceTemporarilyIneligibleThisRun=true;
          }else outcome.disposition='invalidated';
          return;
        }
        const dispatchGeneration=liveResolved.currentGeneration??1;
        if(plannedGeneration!==undefined&&dispatchGeneration!==plannedGeneration)return;
        const liveDec=C.choiceVerificationDecision({
          item:liveCalItem,
          record:liveResolved.record,
          mode:round==='recovery'?'normal':(isAdvance?'one':mode),
          now:dispatchNow,
          pause:livePause,
          fromIdentityHistory:liveResolved.fromIdentityHistory,
          bindingInvalidated:liveResolved.bindingInvalidated
        });
        if(round==='initial'){
          if(isAdvance){
            if(calendarErrors||calendarWaiting||pauseAdvances){
              observation.courtesyDeferred++;
              return;
            }
            if(refreshChecked>=CFG.refreshLimit||choiceRunSummary.refreshAdvanced>=1)return;
            const advBaseDec=C.choiceVerificationDecision({
              item:liveCalItem,record:liveResolved.record,mode:'normal',now:dispatchNow,pause:livePause,
              fromIdentityHistory:liveResolved.fromIdentityHistory,bindingInvalidated:liveResolved.bindingInvalidated
            });
            if(advBaseDec.decision!=='cache'&&advBaseDec.decision!=='check')return;
          }else{
            if(liveDec.decision!=='check')return;
          }
          if(mode==='one'){
            const priorOne=liveResolved&&!liveResolved.fromIdentityHistory&&!liveResolved.bindingInvalidated?liveResolved.record:null;
            if(priorOne&&priorOne.attempt.result!=='conflict'&&priorOne.attempt.result!=='promoted_pending'&&priorOne.attempt.observedAt>=requestedAt){
              shared=true;
              outcome.disposition='shared';
              return;
            }
          }
        }else{
          if(liveDec.decision==='future_wait'||liveDec.decision==='paused_429'||liveDec.decision==='conflict'||
             liveDec.decision==='out_of_window'||liveDec.decision==='cache'||liveDec.decision==='archive')return;
        }
        const readHint=visitHints.find(v=>v.id===id);
        const dispatch=()=>{
          const now=Date.now();
          if(!observeChoiceClock(now)){
            outcome.reason='clock';
            return false;
          }
          if(choiceGetsDispatched>=choiceModeBudgetLimit||!choiceMayProceed()||!choiceContextStillCurrent(freshPause)||
             activeChoicePause(now,liveInspected,freshComp).active)return false;
          choiceGetsDispatched++;
          outcome.generation=dispatchGeneration;
          outcome.disposition='invalidated';
          outcome.dispatched=true;
          observation.attempts++;
          if(round==='recovery'){
            observation.retriesAttempted=++retriesAttempted;
            choiceRunSummary.retriesAttempted++;
          }else if(isAdvance){
            refreshChecked++;
            choiceRunSummary.refreshAdvanced++;
            if(refreshPlan?.visitId===id)observation.visitedSelected++;
            if(refreshPlan?.eligible.has(id))refreshDeferred--;
          }else choiceRunSummary.initialChecked++;
          return true;
        };
        let conflict=false, courseConfirmed=false, choiceObs=null, failed=null;
        try{
          assertSession();
          choiceObs=await fetchAndRecognizeChoice({
            it:liveCalItem,
            courseId:liveCalItem.courseId,
            calendarWindow:{openAt:liveCalItem.openAt,closeAt:liveCalItem.closeAt,conflict:liveCalItem.dateConflict},
            timeoutMs,
            onConflict:()=>{conflict=true;},
            pauseScope:'choice_academic',
            control:{dispatch,observe:observeChoiceClock,pauseTime:()=>choiceClock.highWater}
          });
          if(!choiceObs)return;
          courseConfirmed=true;
          assertSession();
          if(cancelled){observation.failedAttempts++;return;}
          observation.validViews++;
          if(choiceObs.participation==='answered')observation.participationEvidence++;
          if(choiceObs.availability!=='unknown')observation.availabilityEvidence++;
        }catch(e){
          observation.failedAttempts++;
          if(['ACCOUNT_CHANGED','SESSION_EXPIRED'].includes(e.code)){
            stop(connectionMessages[e.code],e.code);
            return;
          }
          if(['REDIRECT','SESSION_EXPIRED','ACCOUNT_CHANGED','IDENTITY_CONFLICT','IDENTITY_MISSING','TIMEOUT','NETWORK'].includes(e.code)||
              e.code==='HTTP'&&(e.details?.http===429||e.details?.http>=500))pauseAdvances=true;
          if(e.code==='HTTP'&&e.details?.http===429){
            choicePausedThisRun=true;
            if(e.pause429){
              choicePauseObserved=e.pause429;
              rememberChoiceAcademicPause(e.pause429);
              // Persist 429 pause IMMEDIATELY and independently of append()/verification/ordinary records (R1-03).
              await persistAcademicChoicePause(e.pause429,ownWriteScope,acknowledgePause);
              const nextPaused=C.mergeChoiceAcademicPause(workingChoiceState,e.pause429,Math.max(Date.now(),e.pause429.at));
              if(nextPaused){
                workingChoiceState=nextPaused;
                workingChoiceInspected=C.inspectChoiceAcademicState(workingChoiceState,ORIGIN,session.userId,Date.now());
                choiceStateDirty=true;
              }
            }
            choiceStopThisRun=true;
          }
          if(cancelled||stopped)return;
          failed=e;
          outcome.failure={code:e.code??'UNKNOWN',...(e.details?.http?{http:e.details.http}:{})};
          if(round==='initial')choiceRunSummary.errors++;
          if(e.code==='IDENTITY_CONFLICT'){
            recoveryBlocked=true;
            if(force||periodic)stop();
          }
          const delay=mode!=='one'&&round==='initial'&&!choiceStopThisRun?C.recoveryWait(e):null;
          if(delay!==null&&!stopped)retryQueue.set(id,{choiceEntry:{...choiceEntry,item:liveCalItem,plannedGeneration:dispatchGeneration},readyAt:performance.now()+delay});
        }
        // --- R2-08 Phase 2: Full post-response revalidation before applying or persisting ---
        if(cancelled||stopped||!sessionIsCurrent()||CHOICE_ACADEMIC_RELEASE_ENABLED!==true)return;
        if(!observeChoiceClock()){
          outcome.reason='clock';
          return;
        }
        const postRead=await readChoiceContext();
        if(cancelled||stopped||!sessionIsCurrent())return;
        if(!observeChoiceClock()){
          outcome.reason='clock';
          return;
        }
        if(!freshChoiceContextAllows(postRead,{automatic:mode!=='one'})||
           postRead.version!==freshPause.version){
          choiceCommitBlocked=!(choicePauseObserved&&failed?.details?.http===429);
          if(failed?.details?.http===429)outcome.disposition='deferred';
          choiceStopThisRun=true;
          choiceTemporarilyIneligibleThisRun=true;
          return;
        }
        const observedAt=Date.now();
        const postInspected=C.inspectChoiceAcademicState(workingChoiceState,ORIGIN,session.userId,observedAt);
        const postCalendar=consolidateEligibleChoice(postInspected,observedAt);
        const postCalItem=postCalendar.map.get(id);
        const postResolved=postCalItem?C.choiceAcademicAdmission(postInspected,postCalItem,observedAt):null;
        if(!observeChoiceClock(observedAt)||!postCalItem||postResolved?.decision==='deferred_clock'){
          choiceTemporarilyIneligibleThisRun=true;
          choiceStopThisRun=true;
          return;
        }
        if(postResolved.decision==='deferred_capacity'){
          outcome.disposition='deferred';
          return;
        }
        if(postResolved.decision!=='admissible'||!sameChoiceBinding(liveCalItem,postCalItem)||
           (postResolved.currentGeneration??1)!==dispatchGeneration||
           !sameChoiceState(liveInspected.persisted.bindingEpochs[id],postInspected.persisted.bindingEpochs[id]))return;
        const at=observedAt;
        const result=conflict?'conflict':failed&&!courseConfirmed&&
          ['VIEW_MISMATCH','IDENTITY_MISSING','IDENTITY_CONFLICT'].includes(failed.code)?'unverified_identity':
          failed?'failure':
          choiceObs&&(choiceObs.participation==='answered'||choiceObs.availability!=='unknown')?'confirmed':'ambiguous';
        const prior=postResolved&&!postResolved.fromIdentityHistory&&!postResolved.bindingInvalidated?postResolved.record:null;
        const attempt={at,observedAt,result,courseConfirmed};
        if(result==='failure'||result==='unverified_identity'){
          const recFail=C.failureRecord(failed,prior?.attempt,at);
          attempt.code=recFail.code;
          attempt.attempts=recFail.attempts;
          const respPause=failed?.code==='HTTP'&&failed.details?.http===429&&failed.pause429?failed.pause429:null;
          attempt.retryAt=Math.max(recFail.retryAt,respPause?Math.min(respPause.retryAt,at+86400000):at+(recFail.details?.retryAfterMs??0));
          if(round==='recovery'||prior?.attempt?.recoveryFailed)attempt.recoveryFailed=true;
        }
        const merged=C.mergeChoiceAcademicObservation(workingChoiceState,postCalItem,attempt,choiceObs,{
          origin:ORIGIN,userId:session.userId,now:observedAt,expectedGeneration:dispatchGeneration,
          expectedEpoch:liveInspected.eligible.bindingEpochs[id]??null,
          precedingFailure:round==='recovery'?choiceFailuresThisRun.get(id):undefined
        });
        if(merged.changed){
          workingChoiceState=merged.state;
          workingChoiceInspected=C.inspectChoiceAcademicState(workingChoiceState,ORIGIN,session.userId,observedAt);
          workingChoiceCalendar=consolidateEligibleChoice(workingChoiceInspected,observedAt);
          choiceStateDirty=true;
        }
        const sharedRecord=merged.status==='shared'&&merged.record;
        const sharedCredit=sharedRecord&&sameChoiceState(sharedRecord,choiceStorageBase.items[id])&&
          sameChoiceState(workingChoiceState.bindingEpochs[id],choiceStorageBase.bindingEpochs[id])&&
          sharedRecord.attempt.courseConfirmed&&['confirmed','ambiguous'].includes(sharedRecord.attempt.result);
        outcome.disposition=sharedCredit?'shared':
          merged.changed&&(result==='confirmed'||result==='ambiguous')?'accepted':
          merged.status==='full'||merged.status==='read_only'?'deferred':
          merged.changed&&(failed||result==='conflict')?'failed':'invalidated';
        if(merged.changed||sharedCredit)outcome.epoch=workingChoiceState.bindingEpochs[id];
        if(outcome.disposition==='accepted'){
          if(readHint)choiceVisitReads.set(id,readHint.t);
          if(round==='recovery'){recoveredAfterRetry++;choiceRunSummary.recoveredAfterRetry++;}
        }else if(outcome.disposition==='failed'&&result==='failure'){
          choiceFailuresThisRun.set(id,merged.record.attempt);
        }
      };
      if(choiceAcademicActive&&!stopped&&!cancelled&&proceed()){
        const choiceQueue=[];
        if(mode==='one'&&typeof target==='string'&&target.startsWith('choice:')){
          const calItem=workingChoiceCalendar.map.get(target);
          if(calItem&&!calItem.courseConflict){
            const resOne=C.resolveChoiceAcademicRecord(workingChoiceInspected,calItem,Date.now(),{origin:ORIGIN,userId:session.userId});
            choiceQueue.push({item:calItem,isAdvance:false,plannedGeneration:resOne.currentGeneration??1});
          }
        }else if(choiceAutoActive&&choicePlan){
          choiceRunSummary.deferredByBudget=choicePlan.deferredByBudget.length;
          for(const dec of choicePlan.decisions.values()){
            if(dec.decision==='future_wait')choiceRunSummary.futureSkipped++;
            else if(dec.decision==='archive')choiceRunSummary.archivedSkipped++;
            else if(dec.decision==='cache')choiceRunSummary.cacheHits++;
            else if(dec.decision==='paused_429')choiceRunSummary.pausedSkipped++;
          }
          const queuedIds=new Set();
          for(const entry of choicePlan.selected){
            choiceQueue.push({item:entry.item,isAdvance:false,plannedGeneration:entry.plannedGeneration??1});
            queuedIds.add(entry.item.key);
          }
          if(refresh&&refreshPlan){
            for(const id of refreshPlan.selected){
              if(!id.startsWith('choice:')||queuedIds.has(id))continue;
              const calItem=workingChoiceCalendar.map.get(id);
              if(calItem&&!calItem.courseConflict){
                const resAdv=C.resolveChoiceAcademicRecord(workingChoiceInspected,calItem,Date.now(),{origin:ORIGIN,userId:session.userId});
                choiceQueue.push({item:calItem,isAdvance:true,plannedGeneration:resAdv.currentGeneration??1});
                queuedIds.add(id);
              }
            }
          }
        }
        choiceRunSummary.planned=choiceQueue.length;
        for(const choiceEntry of choiceQueue){
          if(stopped||cancelled||!proceed()||choiceStopThisRun)break;
          await verifyChoiceAcademic(choiceEntry,'initial',CFG.timeout);
        }
      }
      elapsed('activityWall',activityStart);
      initialDurationMs=Math.round(performance.now()-start);
      const canRecover=()=>!recoveryBlocked&&!stopped&&!cancelled&&proceed();
      if(retryQueue.size&&canRecover()){
        const recoveryStart=performance.now();
        const deadline=recoveryStart+(periodic?CFG.periodicRecoveryBudget:CFG.recoveryBudget);
        const limit=periodic?CFG.periodicRecoveryLimit:CFG.recoveryLimit;
        state.progress='Recuperando información de Moodle…';
        render();
        try{
          const work=[...retryQueue.values()].sort((a,b)=>a.readyAt-b.readyAt);
          for(const entry of work){
            const {candidate,choiceEntry,readyAt}=entry;
            if(!canRecover()||retriesAttempted>=limit||readyAt>=deadline)break;
            if(choiceEntry&&choiceGetsDispatched>=choiceModeBudgetLimit){
              await verifyChoiceAcademic(choiceEntry,'recovery');
              continue;
            }
            const wait=Math.max(0,readyAt-performance.now());
            if(wait)await new Promise(resolve=>setTimeout(resolve,Math.ceil(wait)));
            if(checkPriority)await checkPriority();
            const remaining=Math.floor(deadline-performance.now());
            if(!canRecover()||remaining<=0)break;
            if(choiceEntry)await verifyChoiceAcademic(choiceEntry,'recovery',Math.min(CFG.recoveryTimeout,remaining));
            else await verify(candidate,'recovery',Math.min(CFG.recoveryTimeout,remaining));
          }
        }finally{recoveryDurationMs=Math.round(performance.now()-recoveryStart);elapsed('recoveryWall',recoveryStart);}
      }
      assertSession();
      failurePhases.clear();
      const states=failureStates();
      const issues=changes.some(change=>change.type==='failure'&&actionable(states[change.key]));
      const pending=errors||calendarErrors?'Hay comprobaciones pendientes.':'';
      const ambiguousFeedback=observation.ambiguousViews===1?'Estado de la encuesta sin confirmar en esta lectura':
        observation.ambiguousViews?observation.ambiguousViews+' encuestas con estado sin confirmar en esta lectura':'';
      const initialChecks=checked===1?'1 comprobación inicial':`${checked} comprobaciones iniciales`;
      if(cancelled)finalMessage='Comprobación cancelada.';
      else if(mode==='one'){
        const result=shared?'Se usó el resultado de la comprobación en curso.':errors?(issues?'No se pudo comprobar la actividad.':pending):!checked?'Actividad no disponible.':ambiguousFeedback?ambiguousFeedback+'.':changed||gradesUpdated?'Se actualizó la información de la actividad.':'Actividad verificada. Sin cambios.';
        finalMessage=(issues?'Actualización finalizada con problemas. ':'Actualización finalizada. ')+result;
      }else if(force){
        finalMessage=joinStatus(issues?'Actualización finalizada con problemas.':'Actualización finalizada.',
          initialChecks,recoveredAfterRetry?`${recoveredAfterRetry} comprobadas al volver a intentar`:'',
          ambiguousFeedback,pending);
        exhaustiveAt=performance.timeOrigin+performance.now();
        saveStamps=true;
      }else{
        buildFinalSummary=interrupted=>{
          const heading=interrupted?'Actualización periódica interrumpida':periodic?'Actualización periódica finalizada':'Actualización finalizada';
          return `${heading}${issues?' con problemas':''}. `+joinStatus(
            `${calendarRequested} meses consultados`,`${calendarReused} meses con datos guardados`,
            `${confirmedNewActivities.size} actividades nuevas`,initialChecks,
            refresh?`${cacheHits+archived} con resultado guardado`:'',
            refresh&&gradesUpdated?`${gradesUpdated} calificaciones nuevas o actualizadas`:'',
            refreshDeferred===1?'1 verificación anticipada pendiente':refreshDeferred?`${refreshDeferred} verificaciones anticipadas pendientes`:'',
            ambiguousFeedback,pending||(calendarWaiting||skipped?'Hay comprobaciones pendientes':''));
        };
        refreshComplete=refresh&&!errors&&!calendarErrors&&!calendarWaiting&&!skipped;
      }
    }catch(e){
      if(cancelled)finalMessage='Comprobación cancelada.';
      else if(!stopped){
        const previous=failures.session, sessionProbeFailed=observation.session==='requested';
        const prevRecoverable=Boolean(previous&&C.sessionRecoverable(previous));
        if(refresh&&sessionProbeFailed&&e.code==='REDIRECT')refreshRedirect=true;
        else if(sessionProbeFailed)refreshSessionFailed=true;
        const sessionRecovery=sessionProbeFailed&&C.sessionRecoverable(e)&&
          ((refresh&&prevRecoverable)||(previous?.code==='REDIRECT'&&e.code==='REDIRECT'));
        if(sessionProbeFailed){
          sessionFailureStreak=C.sessionRecoverable(e)
            ? (prevRecoverable?Math.min(Math.max(sessionFailureStreak,previous.attempts||1)+1,10):1)
            : 0;
          saveStamps=true;
        }
        remoteValidated=false;
        recordFailure(changes,'session',e,'session','none',sessionRecovery?'recovery':'initial');
        if(periodic&&e.code==='IDENTITY_CONFLICT')stop();
        if(!stopped&&!actionable(failureStates().session))finalMessage='Actualización en espera. La sesión se volverá a comprobar.';
      }
    }
    finally{
      failurePhases.clear();
      if(stopped)return;
      if(observation.session==='requested'||mode!=='one'&&!session.sesskey)observation.session='failed';
      if(!periodic)runningMode=undefined;
      if(!stopped){
        if(changes.length||saveStamps)showProgress('Guardando los resultados…');
        const finishedAt=performance.timeOrigin+performance.now();
        const extraordinaryCount=choiceMonthDispatches.filter(turn=>turn.extraordinary).length;
        const hasExtraordinary=extraordinaryCount>0;
        let extraordinaryOrdinary=hasExtraordinary?'not_committed':null;
        // A queued refresh can consume the completed result without issuing another session GET.
        if((refreshRedirect||(refreshComplete&&!hasExtraordinary))&&!cancelled){refreshSessionAt=finishedAt;saveStamps=true;}
        if(refreshSessionFailed&&!cancelled){sessionFailedAt=finishedAt;saveStamps=true;}
        if(refreshChecked){lastRefreshBatchAt=Date.now();saveStamps=true;}
        if(!cancelled)for(const month of refreshedRecent)calendarRefreshes[month]=finishedAt;
        const saving=performance.now();
        const schedNow=Date.now();
        if(observeChoiceClock(schedNow)&&choiceAcademicActive&&choiceAutoActive&&choicePlan&&mode!=='one'&&
           workingChoiceState&&!workingChoiceInspected?.unsupportedFutureSchema){
          const schedInspected=C.inspectChoiceAcademicState(workingChoiceState,ORIGIN,session.userId,schedNow);
          const schedCal=consolidateEligibleChoice(schedInspected,schedNow);
          const schedUpdate=C.updateChoiceScheduler(workingChoiceState,{
            mode,plan:choicePlan,calendarItems:schedCal.items,
            attempts:choiceAttemptResults,
            cancelled,paused:choicePausedThisRun||Boolean(choicePauseAtPlan?.active),
            temporarilyIneligible:choiceTemporarilyIneligibleThisRun
          },{origin:ORIGIN,userId:session.userId,now:schedNow});
          if(schedUpdate.changed){
            workingChoiceState=schedUpdate.state;
            workingChoiceInspected=C.inspectChoiceAcademicState(workingChoiceState,ORIGIN,session.userId,schedNow);
            choiceStateDirty=true;
          }
        }
        let ordinaryPersistFailed=false, choicePersistFailed=false;
        try{
          try{
            await append(changes,saveStamps,ownWriteScope);
            calendarSaved=true;
          }catch{
            if(stopped)return;
            ordinaryPersistFailed=true;
            // Fall back to the state loaded under the account lock if storage is unreadable.
            rowCoverage=new WeakMap();
            try{await readCache(null,true);}
            catch{
              if(stopped)return;
              ({cache,history,failures,stamps,calendarTimes,calendarRefreshes,exhaustiveAt,refreshSessionAt,
                sessionFailedAt,sessionFailureStreak,lastRefreshBatchAt,lastPeriodicRun,
                persistedHistoryJSON,persistedVerificationJSON}=beforeRun);
              state.store={auto:cache.auto,manual:beforeRun.manual};
              collect();
            }
          }
          if(!ordinaryPersistFailed&&changes.some(change=>change.type==='month'))recordConfirmedActivities();
          // Persist choiceState independently of append()/verification so failures in one store never drop Choice 429 pauses or state (R1-03 / R1-04).
          if(choiceAcademicActive&&!workingChoiceInspected?.unsupportedFutureSchema){
            if(choicePauseObserved){
              await persistAcademicChoicePause(choicePauseObserved,ownWriteScope,acknowledgePause);
            }
            const canDeferRound=mode==='all'&&choicePlan?.reverifyRound?.active;
            if(hasExtraordinary&&ordinaryPersistFailed)choiceCommitBlocked=true;
            if(!cancelled&&!choiceCommitBlocked&&((choiceStateDirty&&workingChoiceState)||(choiceClock.invalid&&canDeferRound))){
              try{
                const authorization=await readChoiceContext(extraordinaryMonths.size>0);
                if(!freshChoiceContextAllows(authorization,{forCommit:true})){
                  choiceCommitBlocked=true;
                  if(authorization.readFailed&&!authorization.invalidated)throw C.problem('STORAGE');
                }
                let stateToSave,writeSeq,extraordinaryCommit,savesEvidence=false;
                if(!choiceCommitBlocked)await sessionStorageOperation(()=>{
                  const now=Date.now();
                  const clockValid=observeChoiceClock(now);
                  if(!freshChoiceContextAllows(authorization,{forCommit:true})){
                    choiceCommitBlocked=true;
                    return;
                  }
                  let candidate=workingChoiceState;
                  if(!clockValid){
                    choiceCommitBlocked=true;
                    if(!canDeferRound)return;
                    // Only the deferral is recorded. Nothing from the invalidated candidate enters Storage.
                    const at=choiceClock.highWater;
                    const original=C.inspectChoiceAcademicState(choiceStorageBase,ORIGIN,session.userId,at);
                    const defer=C.updateChoiceScheduler(choiceStorageBase,{
                      mode,plan:choicePlan,calendarItems:consolidateEligibleChoice(original,at).items,
                      temporarilyIneligible:true
                    },{origin:ORIGIN,userId:session.userId,now:at});
                    if(!defer.changed)return;
                    candidate=defer.state;
                  }
                  if(clockValid&&hasExtraordinary){
                    const activeMonths=new Set(months(now).map(month=>month.key));
                    if((authorization.active&&extraordinaryMonths.size>0)||
                       choiceMonthDispatches.some(turn=>turn.extraordinary&&!activeMonths.has(turn.key))){
                      choiceCommitBlocked=true;
                      return;
                    }
                    if(extraordinaryMonths.size){
                      const sameHistory=authorization.ordinaryHistory===undefined
                        ? history.changes.length===0:sameChoiceState(history,authorization.ordinaryHistory);
                      if(!sameHistory||persistedVerificationJSON!==authorization.ordinaryVerification){
                        choiceCommitBlocked=true;
                        return;
                      }
                      extraordinaryCommit=prepareExtraordinaryCommit(candidate,finishedAt,now,
                        refreshComplete&&extraordinaryMonths.size===extraordinaryCount);
                      candidate=extraordinaryCommit.candidate;
                    }
                  }
                  const mergedPause=choicePauseObserved
                    ? C.mergeChoiceAcademicPause(candidate,choicePauseObserved,Math.max(now,choicePauseObserved.at))
                    : null;
                  const saving=mergedPause??candidate;
                  const preSaveCheck=C.inspectChoiceAcademicState(saving,ORIGIN,session.userId,now);
                  if(preSaveCheck.unsupportedFutureSchema||preSaveCheck.overLimit)throw C.problem('STORAGE');
                  if(hasExtraordinary&&clockValid){
                    const deliveryNow=Date.now(), activeMonths=new Set(months(deliveryNow).map(month=>month.key));
                    if(!observeChoiceClock(deliveryNow)||!freshChoiceContextAllows(authorization,{forCommit:true})||
                       (extraordinaryMonths.size>0&&activeChoicePause(deliveryNow,authorization.freshAcad,authorization.freshComp).active)||
                       choiceMonthDispatches.some(turn=>turn.extraordinary&&!activeMonths.has(turn.key))){
                      choiceCommitBlocked=true;
                      return;
                    }
                  }
                  stateToSave=saving;
                  savesEvidence=clockValid;
                  writeSeq=++storageSeq;
                  // Single delivery for dependent history, stamp and Choice state. No await after the veto.
                  return chrome.storage.local.set({...extraordinaryCommit?.values,[choiceStateKey]:stateToSave});
                });
                if(stateToSave){
                  assertSession();
                  if(extraordinaryCommit){
                    history=extraordinaryCommit.next;
                    if(Object.hasOwn(extraordinaryCommit.values,historyKey))
                      persistedHistoryJSON=canonicalStorageJSON(extraordinaryCommit.values[historyKey]);
                    if(Object.hasOwn(extraordinaryCommit.values,stampKey))
                      persistedVerificationJSON=canonicalStorageJSON(extraordinaryCommit.values[stampKey]);
                    cache=extraordinaryCommit.nextCache;
                    calendarTimes=extraordinaryCommit.calendar;
                    calendarRefreshes=extraordinaryCommit.refreshes;
                    refreshSessionAt=extraordinaryCommit.completedRefreshAt;
                    failures=extraordinaryCommit.nextFailures;
                    incidents.push(...extraordinaryCommit.extraIncidents);
                    if(incidents.length>100)incidents.splice(0,incidents.length-100);
                    calendarErrors+=extraordinaryCommit.extraIncidents.length;
                    choiceRunSummary.monthsRecovered+=extraordinaryCommit.renewedMonths;
                    extraordinaryOrdinary=extraordinaryCommit.extraIncidents.length||extraordinaryMonths.size!==extraordinaryCount
                      ?'committed_with_calendar_pending':'committed';
                    collect();
                    recordConfirmedActivities();
                  }
                  if(savesEvidence){
                    // Credit only event versions from this run that survived in the confirmed write.
                    for(const [month,events] of choiceCalendarAcquisitions){
                      const prior=new Map(choiceStorageBase.months[month]?.events.map(ev=>[ev.eventId,ev]));
                      const saved=new Map(stateToSave.months[month]?.events.map(ev=>[ev.eventId,ev]));
                      for(const event of events){
                        const confirmed=saved.get(event.eventId);
                        if(confirmed&&sameChoiceState(event,confirmed)&&!sameChoiceState(prior.get(event.eventId),confirmed))
                          choiceRunSummary.calendarEventsConfirmed++;
                      }
                    }
                    for(const [id,promoted] of historyPromotions){
                      const confirmed=stateToSave.items[id];
                      const facts=confirmed?.choice, source=promoted.choice;
                      // An inconclusive or clean-reopened observation may update the record while retaining the imported historical answer.
                      if((facts?.status==='historical_only'||facts?.status==='unconfirmed_reopened')&&
                         sameChoiceState(confirmed.binding,promoted.binding)&&
                         facts.lastConfirmedAt===source.lastConfirmedAt&&
                         facts.lastConfirmedParticipation===source.lastConfirmedParticipation&&
                         facts.provenance?.lastParticipationSource===source.provenance.lastParticipationSource)
                        choiceRunSummary.promotedHistory++;
                    }
                    for(const outcome of choiceAttemptResults)if(outcome.disposition==='accepted')outcome.disposition='persisted';
                    for(const [id,at] of choiceVisitReads)validReads.set(id,at);
                  }
                  applyChoiceAcademicRaw(stateToSave,writeSeq,true);
                  choiceStateCommitted=true;
                }
              }catch{
                if(stopped)return;
                choicePersistFailed=true;
                if(hasExtraordinary)extraordinaryOrdinary='storage_error';
                if(extraordinaryMonths.size){
                  // A rejected write does not confirm the candidate. Reconcile the actual storage when readable.
                  try{await readCache(null,true);}catch{if(stopped)return;}
                }
                if(choicePauseObserved)await persistAcademicChoicePause(choicePauseObserved);
              }
            }
          }
        }finally{
          if(ownWriteScope)invalidateUnconfirmedOwnWrites(ownWriteScope.close());
          if(choicePauseWrittenThisRun&&!choiceStateCommitted&&!stopped){
            choiceAcademicInvalidated=++storageSeq;
            reconcileAttempts=Math.max(reconcileAttempts,1);
          }
        }
        for(const outcome of choiceAttemptResults){
          if(outcome.disposition==='accepted')outcome.disposition=cancelled||choiceCommitBlocked?'invalidated':'failed';
        }
        if(!ordinaryPersistFailed&&!choicePersistFailed&&validReads.size&&visitHints.length){
          observation.visitedConsumed=await updateVisits({reads:validReads}).catch(()=>0);
        }
        if(ordinaryPersistFailed||choicePersistFailed){
          persistFailed=true;
          if(choicePersistFailed&&!ordinaryPersistFailed&&hasExtraordinary){
            finalMessage='Sincronización incompleta. Quedó una comprobación del calendario sin confirmar.';
            fail('No se pudo confirmar el guardado de la comprobación pendiente.');
          }else{
            finalMessage='Sincronización incompleta. No se guardaron los resultados.';
            fail('No se guardaron los cambios de esta ejecución. Comprueba el espacio disponible.');
          }
        }else if(!cancelled&&extraordinaryOrdinary==='not_committed'){
          finalMessage='Sincronización incompleta. Hay meses del calendario pendientes de comprobar.';
        }else if(!cancelled&&extraordinaryOrdinary==='committed_with_calendar_pending'){
          finalMessage=joinStatus(
            'Sincronización incompleta. Se confirmaron cambios parciales',
            `${confirmedNewActivities.size} actividades nuevas`,
            'Hay meses del calendario pendientes de comprobar.'
          );
        }
        if(extraordinaryOrdinary!==null)choiceRunSummary.extraordinaryOrdinary=extraordinaryOrdinary;
        elapsed('persist',saving);
        if(discoveredCandidates.size){
          if(persistFailed||!proceed()||recoveryBlocked)discovery.write='discarded';
          else await saveDiscovered(discoveredCandidates,discovery,currentDiscovery);
        }
        if(stopped)return;
        // The active sync already holds the account lock. Publish a coherent snapshot before finishing its UI.
        if((choiceAcademicPending()||(!cancelled&&!persistFailed&&storagePending()))&&reconcileAttempts>0){
          reconcileAttempts--;
          try{await readCache(undefined,true);}
          catch{if(!sessionIsCurrent())return;}
        }
      }
      if(choiceAcademicActive&&choiceRunSummary){
        const nowSum=Date.now();
        const persistedRef=choiceAcademicState.persisted;
        const summaryInspected=C.inspectChoiceAcademicState(persistedRef,ORIGIN,session.userId,nowSum);
        const summaryCal=choiceAcademicNeedsRead()?C.consolidateChoiceCalendar({},ORIGIN):consolidateEligibleChoice(summaryInspected,nowSum);
        let confirmedNow=0;
        for(const calItem of summaryCal.items){
          const proj=C.projectChoiceAcademicRecord(summaryInspected,calItem,nowSum);
          if(proj?.confirmedCurrent)confirmedNow++;
        }
        choiceRunSummary.activeCount=summaryCal.activeKeys.size;
        choiceRunSummary.retiredCount=summaryCal.retiredKeys.size;
        choiceRunSummary.outOfWindowCount=summaryCal.outOfWindowKeys.size;
        choiceRunSummary.uncertainMonths=summaryCal.uncertainMonthKeys.size;
        choiceRunSummary.capacityOmittedEvents=summaryCal.capacityOmittedTotal;
        choiceRunSummary.hasCapacityUncertainty=summaryCal.hasCapacityUncertainty;
        choiceRunSummary.confirmedCurrent=confirmedNow;
        choiceRunSummary.promotedHistoryStaged=historyPromotions.size;
        choiceRunSummary.attempts=choiceAttemptResults.map(({epoch,...attempt})=>
          epoch?{...attempt,epochUpdatedAt:epoch.updatedAt}:attempt);
        choiceRunSummary.getsDispatched=choiceGetsDispatched;
        choiceRunSummary.getBudget=choiceModeBudgetLimit;
        choiceRunSummary.clockDeferred=choiceClock.invalid;
        choiceRunSummary.monthDispatches=choiceMonthDispatches;
        choiceRunSummary.reverifyRound=C.computeChoiceReverifySummary(summaryCal.items,summaryInspected,nowSum,{
          pause:activeChoicePause(nowSum,summaryInspected,discoveredEvidence)
        });
      }
      const interrupted=periodic&&!proceed();
      if(!finalMessage&&!cancelled&&buildFinalSummary)finalMessage=buildFinalSummary(interrupted);
      state.progress=finalMessage||'Sincronización detenida. Revisa el aviso o consulta Diagnóstico.';
      metrics.syncMs=Math.round(performance.now()-start);
      lastRun={mode,trigger,manual,checked,...(persistFailed?{persistFailed}:{}),activityErrors:errors,calendarErrors,skipped,calendarWaiting,
        ...(refresh?{refreshChecked,ordinaryChecked,refreshDeferred}:{}),...(gradesUpdated?{gradesUpdated}:{}),
        ...(quizOpening?{quizOpening}:{}),...(assignGroup?{assignGroup}:{}),...(sessionProbe?{sessionProbe}:{}),calendarRequested,calendarReused,calendarShared,newActivities:confirmedNewActivities.size,recovered,recognizedAbsences,detected,unknownClose,changed,archived,reactivated,cacheHits,shared,reverified:force||mode==='one'?checked:0,durationMs:metrics.syncMs,
        initialChecked:checked,initialErrors,retriesAttempted,recoveredAfterRetry,persistentErrors,discovery,
        ...(choiceRunSummary?{academicChoice:choiceRunSummary}:{}),
        initialDurationMs,recoveryDurationMs,retryConcurrency:retriesAttempted?1:0,timeoutPhase,recoveryDeferred:retryQueue.size-retriesAttempted,cancelled};
      lastRun.observation=finishObservation(observation,shared,mode==='one');
      if(!choiceAcademicActive&&monthResults.size){
        const saved=calendarSaved&&!persistFailed&&!interrupted&&!cancelled;
        calendarViews.set(lastRun,Array.from(monthResults,([m,result])=>{
          let label=result;
          if(typeof result!=='string'){
            const confirmed=saved&&calendarTimes[m.key]===result.t&&cache.months[m.key]?.t===result.t&&!failures['calendar:'+m.key];
            label=confirmed?(result.recovered?'recuperado':'actualizado'):'sin confirmar';
          }
          return {year:m.year,month:m.month,label};
        }));
      }
      if(trigger==='startup')lastRun.observation.beforeLockMs={...startupRead};
      if(periodic)lastPeriodicResult={...lastRun,startedAt:periodicStartedAt,interrupted};
      // load actualiza la vista una sola vez al liberar el turno y fijar el próximo vencimiento.
      state.loading=false;
    }
  }
  function load(mode='normal',target,requestedAt=performance.timeOrigin+performance.now(),trigger=mode,queuedManual=false){
    if(stopped)return;
    const manual=mode==='one'||mode==='refresh'||mode==='all';
    if(running){
      const interrupts=manual&&runningMode==='periodic';
      if(!interrupts&&!queuedManual&&(mode!=='one'||runningTarget===target))return running;
      if(runningMode===mode&&(mode!=='one'||runningTarget===target))return running;
      if(interrupts)periodicInterrupted=true;
      const queueKey=mode==='one'?target:mode;
      if(!queued.has(queueKey)){
        const serial=cancelSerial;
        queued.set(queueKey,running.then(()=>{
          queued.delete(queueKey);
          if(serial===cancelSerial)return load(mode,target,requestedAt,trigger,interrupts||queuedManual);
        }));
      }
      return queued.get(queueKey);
    }
    const periodic=mode==='periodic';
    if(periodic&&!canRunPeriodic())return;
    const choiceClock=CHOICE_ACADEMIC_RELEASE_ENABLED?choiceOperationClock():null;
    runningMode=mode;cancelled=false;periodicInterrupted=false;
    state.loading=true;
    if(!periodic){
      rowCoverage=new WeakMap();
      state.progress='Esperando turno para actualizar…';render();
    }
    runningTarget=target;
    running=(async()=>{
      if(!navigator.locks){fail('El navegador no permite coordinar pestañas. Actualiza Chrome.');return;}
      if(!periodic)waitingLock=new AbortController();
      try{
        const options=periodic?{ifAvailable:true}:{signal:waitingLock.signal};
        observation=newObservation();
        const acquire=()=>navigator.locks.request(lockName,options,async lock=>{
          waitingLock=undefined;
          if(!lock)return;
          elapsed('lock',observation.started);
          try{
            choiceClock?.observe();
            await readCache();
            choiceClock?.observe();
            let periodicStartedAt;
            if(periodic){
              const now=Date.now();
              if(!canRunPeriodic()||periodicInterrupted||lastPeriodicRun&&now-lastPeriodicRun<periodicInterval())return;
              periodicStartedAt=now;
              rowCoverage=new WeakMap();
            }
            await synchronize(mode,target,requestedAt,trigger,choiceClock,periodicStartedAt);
          }catch(e){if(sessionIsCurrent())fail(localDataMessage(e));}
        });
        if(manual)await navigator.locks.request(manualLockName,{mode:'shared',signal:options.signal},acquire);
        else await acquire();
      }catch(e){
        if(!sessionIsCurrent())return;
        if(cancelled){
          state.progress='Comprobación cancelada antes de iniciar las consultas.';
          lastRun={mode,cancelled:true,checked:0,retriesAttempted:0,...(observation?{observation:finishObservation(observation,false)}:{})};
        }else if(!stopped)fail('No se pudo iniciar la actualización. Puedes volver a intentarlo.');
      }finally{observation=null;waitingLock=undefined;}
    })().finally(()=>{
      running=null;runningTarget=undefined;runningMode=undefined;state.loading=false;
      schedulePeriodic();render();
      reconcileStorage();
    });return running;
  }

  const periodicInterval=()=>preferences.autoRefreshMinutes*60e3;
  const canRunPeriodic=()=>!stopped&&!document.hidden&&periodicAnchor!==null&&periodicInterval()>0;
  function periodicDue(){
    const now=Date.now();
    // Tras un retroceso reanclar una sola vez. No editar la última ejecución guardada.
    if(periodicAnchor>now)periodicAnchor=now;
    return Math.max(periodicAnchor,lastPeriodicRun<=now?lastPeriodicRun:0)+periodicInterval();
  }

  function schedulePeriodic(){
    clearTimeout(periodicTimer);
    nextPeriodicRun=null;
    if(!canRunPeriodic())return;
    nextPeriodicRun=periodicDue();
    periodicTimer=setTimeout(()=>runPeriodic('timer'),Math.max(0,nextPeriodicRun-Date.now()));
  }

  function runPeriodic(trigger){
    if(canRunPeriodic()&&Date.now()>=periodicDue()){
      periodicAnchor=Date.now();
      if(!running)void load('periodic',undefined,undefined,trigger);
    }
    schedulePeriodic();
    schedule();
  }

  function applyPresentation(next){
    const previous=preferences;
    preferences=next;
    if(next.fontSize!==previous.fontSize)displayFontSize();
    if(next.appearance!==previous.appearance)updateAppearance();
    if(next.autoRefreshMinutes!==previous.autoRefreshMinutes&&periodicAnchor!==null){
      periodicAnchor=Date.now();
      if(!periodicInterval()&&runningMode==='periodic')periodicInterrupted=true;
      schedulePeriodic();
    }
    if(next.position!==previous.position)displayStatus(statusNotice);
    return (next.position==='hidden')!==(previous.position==='hidden')||
      Object.keys(next).some(field=>!['appearance','position','restoreStatusBelow','fontSize'].includes(field)&&
      JSON.stringify(next[field])!==JSON.stringify(previous[field]));
  }
  /* ---------- clasificación ---------- */

  const completion=it=>C.completion(it,state.store.manual[key(it)],state.store.auto[key(it)]);
  const staleDelivered=it=>completion(it).source==='moodle' &&
    state.store.auto[key(it)]?.source==='moodle' && state.store.auto[key(it)].done && !!failures[key(it)];
  const dueBucket=it=>it.due==null?'pendientes':it.due * 1000 < Date.now() ? 'atrasadas' : 'proximas';
  const feedbackClosed=it=>!it.conflict&&it.closeAt!=null&&Date.now()>=it.closeAt&&stamps[key(it)]?.closedAt===it.closeAt;
  function awaitingClosedConfirmation(it){
    const id=key(it), auto=state.store.auto[id];
    if(failures[id]||state.store.manual[id]!==undefined||auto?.source!=='moodle'||auto.done)return false;
    if(it.mod==='feedback')return auto.feedbackState==='closed'&&feedbackClosed(it);
    if(it.mod!=='quiz'||auto.absence!=='quiz_closed_unknown'||it.quizCalendarConflict)return false;
    const stamp=stamps[id], verifiedAt=stamp?.stateAt===auto.t?stamp.t:auto.t;
    return it.quizCalendarCloseAt==null||
      it.quizCalendarCloseAt<=Date.now()&&it.quizCalendarCloseSynced<=verifiedAt;
  }

  const evaluationGrade=it=>it.mod==='assign'?state.store.auto[key(it)]?.evaluationGrade:null;
  const noOnlineSubmission=it=>it.mod==='assign'&&state.store.auto[key(it)]?.source==='moodle'&&!state.store.auto[key(it)]?.done&&state.store.auto[key(it)]?.noOnlineSubmission===true;
  const confirmed=it=>C.completion(it,undefined,state.store.auto[key(it)]).done;
  const manualLabels={
    assign:['Realización','La entregué','No la entregué'],quiz:['Realización','Lo realicé','No lo realicé'],
    feedback:['Participación','La respondí','No la respondí'],forum:['Participación','Participé','No participé']
  };
  const choiceValue=value=>value===true?'yes':value===false?'legacy':value??'';
  const showManualChoice=it=>Object.hasOwn(manualLabels,it.mod)&&(state.store.manual[key(it)]!==undefined||
    !confirmed(it)&&(it.mod==='forum'||feedbackClosed(it)||Boolean(evaluationGrade(it))||noOnlineSubmission(it)||
    it.mod==='quiz'&&state.store.auto[key(it)]?.absence==='quiz_closed_unknown'&&!failures[key(it)]));

  const bucket = (it) => {
    const status=completion(it);
    if(it.mod==='forum')return status.done?'entregadas':dueBucket(it);
    if(retiredModules.has(key(it))&&!status.done&&status.source!=='manual')return 'desconocidas';
    if(it.mod==='feedback'){
      if(status.done)return 'entregadas';
      if(status.source==='manual')return feedbackClosed(it)?'atrasadas':it.due==null?'pendientes':dueBucket(it);
      if(failures[key(it)]||it.conflict||feedbackClosed(it))return 'desconocidas';
      const feedback=state.store.auto[key(it)]?.feedbackState;
      if(it.openAt!=null&&Date.now()<it.openAt)return feedback==='not_yet_open'&&it.due!=null?'proximas':'desconocidas';
      if(['available','in_progress'].includes(feedback))return it.due==null?'pendientes':dueBucket(it);
      return 'desconocidas';
    }
    if(staleDelivered(it))return 'entregadas';
    if(it.mod==='quiz'&&status.source!=='manual'&&!failures[key(it)]&&state.store.auto[key(it)]?.quizOpenAt>Date.now()&&it.due>Date.now()/1000)return 'proximas';
    const auto=state.store.auto[key(it)], manual=state.store.manual[key(it)];
    if(noOnlineSubmission(it)&&(manual===undefined||manual===false))return 'desconocidas';
    if(status.source!=='manual' && (failures[key(it)]||status.source==='unknown'||(auto?.absence&&!auto.available)))return 'desconocidas';
    if(status.done)return 'entregadas';
    return dueBucket(it);
  };

  function visible(course) {
    return state.items
      .filter((it) => course === 'all' || String(it.courseId) === course)
      .map(it=>{
        const b=bucket(it);
        return {it,b,awaitingConfirmation:b==='desconocidas'&&awaitingClosedConfirmation(it)};
      });
  }

  async function savePresentation() {
    if(savingPreferences || !Object.keys(pendingPreferences).length)return;
    savingPreferences=true;
    const changes=pendingPreferences;
    pendingPreferences={};
    try {
      await navigator.locks.request(presentationKey,async()=>{
        assertSession();
        const stored=(await sessionStorageOperation(()=>chrome.storage.local.get(presentationKey)))[presentationKey];
        assertSession();
        const next=C.presentation({...C.presentation(stored),...changes});
        if(JSON.stringify(next)!==JSON.stringify(stored))await sessionStorageOperation(()=>chrome.storage.local.set({[presentationKey]:next}));
        assertSession();
        savedPreferences=next;
      });
      if(!stopped){
        ui('[data-presentation-error]').textContent='';
        const next=C.presentation({...savedPreferences,...pendingPreferences});
        if(applyPresentation(next))render();
      }
    } catch {
      if(sessionIsCurrent())ui('[data-presentation-error]').textContent='No se pudo guardar la personalización en Chrome.';
    } finally {
      savingPreferences=false;
      if(!stopped && !preferenceTimer && Object.keys(pendingPreferences).length)void savePresentation();
    }
  }

  function flushPresentation(){
    clearTimeout(preferenceTimer);
    preferenceTimer=null;
    void savePresentation();
  }

  function updatePresentation(changes, delayed=false) {
    if(!presentationReady||!sessionIsCurrent())return;
    const next=C.presentation({...preferences,...changes});
    for(const field of Object.keys(changes)){
      if(JSON.stringify(next[field])!==JSON.stringify(preferences[field]) ||
         JSON.stringify(next[field])!==JSON.stringify(savedPreferences[field]))pendingPreferences[field]=next[field];
    }
    const redraw=applyPresentation(next);
    if(delayed)displayTitle();
    else if(redraw)render();
    clearTimeout(preferenceTimer);
    if(delayed)preferenceTimer=setTimeout(flushPresentation,220);
    else flushPresentation();
  }

  /* ---------- presentación ---------- */

  function rel(ts) {
    if(!Number.isFinite(ts)||!validMoment(ts*1000))return 'Sin fecha límite confirmada';
    const diff = ts * 1000 - Date.now();
    const m = Math.floor(Math.abs(diff) / 60000);
    const h = Math.floor(m / 60);
    const d = Math.floor(h / 24);
    const t = d >= 1 ? `${d} d ${h % 24} h` : h >= 1 ? `${h} h ${m % 60} min` : `${m} min`;
    return diff < 0 ? `venció hace ${t}` : `vence en ${t}`;
  }

  // Los formatos se comparten entre filas. La hora relativa se calcula en cada renderizado.
  const dueFormat=timeZone=>new Intl.DateTimeFormat('es-EC',{
    weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone
  });
  const campusDue=dueFormat('America/Guayaquil');
  let localZone,localDue,verificationDay,verificationTime;
  // Una zona por vista. Solo cambia la presentación, nunca la marca guardada.
  function refreshDateFormats(){
    const timeZone=new Intl.DateTimeFormat().resolvedOptions().timeZone;
    if(localDue&&localZone===timeZone)return false;
    localDue=dueFormat(timeZone);
    verificationDay=new Intl.DateTimeFormat('es-EC',{day:'2-digit',month:'2-digit',year:'numeric',timeZone});
    verificationTime=new Intl.DateTimeFormat('es-EC',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone});
    localZone=timeZone;
    return true;
  }
  refreshDateFormats();
  const validMoment=ms=>Number.isFinite(ms)&&ms>0&&ms<=8.64e15;
  const fmtDate=(ts,timeZone)=>{
    if(!Number.isFinite(ts)||!validMoment(ts*1000))return '';
    if(timeZone===undefined)return localDue.format(ts*1000);
    return timeZone==='America/Guayaquil'?campusDue.format(ts*1000):'';
  };
  const verificationDate=time=>validMoment(time)?`Verificado el ${verificationDay.format(time)} a las ${verificationTime.format(time)}`:'';
  const joinStatus=(...parts)=>parts.filter(Boolean).join(' · ');

  const retryMinutes=(id,f,now)=>Math.max(0,Math.ceil(
    (Math.max(retiredModules.has(id)?C.retiredRetryAt(f):f.retryAt,serverDeadline(f))-now)/60000));
  const attemptDate=(label,t,now)=>validMoment(t)&&t<=now?label+' el '+verificationDay.format(t)+' a las '+verificationTime.format(t):'';
  function retryLabel(it,recovery){
    const id=key(it), f=failures[id];
    if(!f||it.mod==='forum')return '';
    if(recovery==='checking'||recovery==='recovering')return 'Comprobación en curso';
    if(recovery==='queued')return 'En cola para volver a comprobar';
    const now=Date.now(),remaining=retryMinutes(id,f,now);
    return joinStatus(recovery==='exhausted'?'Recuperación agotada':'',
      preferences.position!=='hidden'&&attemptDate('Último intento fallido',f.t,now),
      remaining?'Espera activa para la revisión ordinaria (aprox. '+remaining+' min)':'Espera cumplida',
      'Usa «Comprobar esta actividad» (⟳) en esta fila',
      preferences.position==='hidden'&&staleDelivered(it)&&verifiedAt(it)?'Para ver la fecha, elige Personalizar → Modo desarrollador → Mostrar estado':'');
  }

  function itemHtml(it,recovery,index=0,retry='') {
    const classification=bucket(it);
    const done=classification==='entregadas';
    const unknown=classification==='desconocidas';
    const id=key(it), auto=state.store.auto[id], stamp=stamps[id];
    const recentVisit=remoteValidated&&visitHints.some(v=>v.id===id&&Date.now()-v.t<CFG.visitTTL);
    const evaluation=evaluationGrade(it);
    const grade=evaluation||(/^(assign|quiz)$/.test(it.mod)&&auto?.source==='moodle'&&auto.done&&
      stamp?.stateAt===auto.t?stamp.grade:null);
    // A quiz availability response can carry forward a grade. The stored stamp alone cannot date it.
    const gradeDateUncertain=grade&&it.mod==='quiz'&&stamp.t!==auto.t&&!gradesSeenInResponse.has(stamp);
    const gradeTime=evaluation?auto.t:stamp?.gradeAt??(gradeDateUncertain?auto.t:stamp?.t);
    const historicalGrade=grade&&(failures[id]||auto?.source!=='moodle'||Date.now()-gradeTime>=CFG.completed||
      it.mod==='quiz'&&gradeTime<stamp.t);
    const gradeHtml=grade?`<span class="ugr-grade">${historicalGrade?'Última calificación confirmada':'Calificación'}: ${esc(grade)}</span>`:'';
    const declarationLabel=it.mod==='assign'?'Declarar que entregué la tarea':'Declarar que realicé el cuestionario';
    const soon=classification==='proximas' && it.due * 1000 - Date.now() < 24 * 3600 * 1000;
    const cls = unknown ? 'ugr-unknown' : done ? 'ugr-done' : classification==='atrasadas' ? 'ugr-late' : soon ? 'ugr-soon' : '';
    const action=joinStatus('Comprobar esta actividad',retry&&it.name,retry&&it.course,retry&&('fila '+(index+1)));
    return `
      <li class="ugr-item ${cls}">
        <span class="ugr-badge ugr-${it.mod}">${MODS[it.mod]}</span>
        <div class="ugr-main">
          <a href="${esc(it.url)}">${esc(it.name)}</a>
          ${recentVisit?'<small>Abierta recientemente</small>':''}
          <div class="ugr-course">${esc(it.course)}</div><div class="ugr-source">${esc(sourceLabel(it,recovery))}</div>
          ${retry?'<div class="ugr-calendar-note">'+esc(retry)+'</div>':''}
          ${retiredModules.has(id)?'<div class="ugr-calendar-note">Ya no aparece en el calendario conocido</div>':''}${rowCoverage.has(it)?'<small>'+(retry?'Último ciclo · ':'')+coverageLabels[rowCoverage.get(it)]+'</small>':''}
        </div>
        <div class="ugr-when">
          <div>${esc(fmtDate(it.due))}</div>
          <div class="ugr-rel">${joinStatus(done?'':esc(rel(it.due)),gradeHtml)}</div>
        </div>
        <div class="ugr-actions">
        ${it.mod==='forum'?'':`<button type="button" class="ugr-toggle" data-reverify="${esc(key(it))}" title="Comprobar esta actividad" aria-label="${esc(action)}">⟳</button>`}
        ${showManualChoice(it)?manualChoice(it):
          ['assign','quiz'].includes(it.mod)&&!confirmed(it)?`<button type="button" class="ugr-toggle" data-toggle="${esc(id)}"
          title="${declarationLabel}" aria-label="${declarationLabel}">✓</button>`:''}
        </div>
      </li>`;
  }

  function manualChoice(it){
    const [label,yes,no]=manualLabels[it.mod], selected=choiceValue(state.store.manual[key(it)]), lock=confirmed(it);
    const option=(value,text)=>`<option value="${value}"${value===selected?' selected':''}${lock&&value&&value!==selected?' disabled':''}>${text}</option>`;
    return `<label class="ugr-manual-choice"><span>${label}</span>
      <select data-manual-choice aria-label="${esc(label+' · declaración manual: '+it.name)}">
        ${selected==='legacy'?'<option value="legacy" selected disabled>Marca anterior</option>':''}
        ${option('','Sin declarar')}${option('yes',yes)}${option('no',no)}
      </select></label>`;
  }

  const confirmedLabels={assign:'Entregada según Moodle',quiz:'Cuestionario finalizado según Moodle',feedback:'Respondida según Moodle'};
  const assignmentOptions={
    add_submission:'Puedes agregar una entrega',no_submission_option:'No aparece la opción para entregar',
    group_blocked:'Necesitas pertenecer a un grupo',edit_submission:'Puedes editar tu entrega',
    no_edit_submission:'No puedes editar tu entrega',no_edit_option:'No aparece la opción para editar'
  };
  const feedbackOptions={available:'Puedes responder la encuesta',in_progress:'Puedes continuar la encuesta',restricted:'Acceso restringido'};
  const unconfirmedParticipation='Participación sin confirmar';
  const retryActivity='No se pudo comprobar. Puedes volver a intentarlo';

  function verifiedAt(it,auto=state.store.auto[key(it)],stamp=stamps[key(it)]){
    if(auto?.source!=='moodle')return 0;
    // A quiz or survey read may confirm availability while retaining an earlier completion.
    return auto.done&&it.mod!=='assign'?auto.t:stamp?.stateAt===auto.t?stamp.t:auto.t;
  }

  function sourceLabel(it,recovery){
    const id=key(it), status=completion(it), manual=state.store.manual[id], auto=state.store.auto[id], stamp=stamps[id];
    const failure=failures[id];
    const failureMessage=actionable(recovery)?retryActivity:'Comprobación pendiente';
    const discordance=manual==='no'?'Tu declaración indica lo contrario':manual===false?'Hay una marca anterior diferente':'';
    const official=auto?.source==='moodle';
    const verified=preferences.position==='hidden'?'':verificationDate(verifiedAt(it,auto,stamp));
    const quizTime=it.mod==='quiz'&&official&&!auto.done?verifiedAt(it,auto,stamp):0;
    const closeAt=it.quizCalendarCloseAt??it.closeAt;
    const now=Date.now();
    const oldQuiz=it.mod==='quiz'&&official&&!auto.done&&(!quizTime||now<quizTime||now-quizTime>=CFG.pending||
      it.quizCalendarConflict||retiredModules.has(id)||it.synced>quizTime||closeAt!=null&&now>=closeAt&&quizTime<closeAt);
    const evalGrade=evaluationGrade(it);
    const noOnline=noOnlineSubmission(it);
    const evalNote=noOnline
      ? joinStatus(failure?'Última comprobación: sin entrega online requerida según Moodle':'Sin entrega online requerida según Moodle',evalGrade?'Calificada por Moodle':'')
      : (evalGrade&&official?(failure?'Última comprobación: calificada por Moodle sin entrega registrada':'Calificada por Moodle sin entrega registrada'):'');
    if(status.source==='moodle'&&status.done){
      if(it.mod==='quiz'&&stamp?.stateAt===auto.t&&stamp.quizUnfinished)
        return joinStatus('Intento anterior finalizado según Moodle','Finalización actual sin confirmar',
          failure?'Pendiente de volver a comprobar':'',discordance,verified);
      const canEdit=it.mod==='assign'&&!failure?assignmentOptions[auto.assignAvailability]:'';
      return joinStatus(confirmedLabels[it.mod],canEdit,failure?'Pendiente de volver a comprobar':'',
        discordance,verified);
    }
    if(status.done&&status.source!=='manual')
      return joinStatus('Finalización registrada anteriormente',status.source==='historical'?'':'Origen sin confirmar',discordance,verified);
    if(status.source==='manual'&&manual===false)
      return joinStatus(unconfirmedParticipation,confirmed(it)?'Hay una finalización anterior registrada':
        it.mod==='forum'?'Puedes declarar si participaste':'Hay una marca anterior',
        evalNote,(evalGrade||noOnline)&&failure?'Pendiente de volver a comprobar':'',(evalGrade||noOnline)?verified:'');
    if(status.source==='manual'){
      const negative=status.done&&C.explicitNegativeEvidence(it,auto);
      const negativeNote=evalNote||(negative
        ? it.mod==='assign'
          ? (failure?'Última comprobación: Moodle no registró entrega':'Moodle no registra entrega')
          : auto.absence==='quiz_no_attempts'
            ? (auto.available?'Última comprobación: aparecía la opción de inicio':
              failure||oldQuiz?'Última comprobación: Moodle no registró intentos':'Moodle no registra intentos')
            : (failure||oldQuiz?'Última comprobación: Moodle no registró un intento finalizado':'Moodle no registra un intento finalizado')
        : '');
      const hasMoodleContext=Boolean(evalNote||negative);
      return joinStatus(status.done?'Declarada como realizada':'Declarada como no realizada','Declaración del estudiante',
        negativeNote,failure?(hasMoodleContext?'Pendiente de volver a comprobar':failureMessage):'',
        hasMoodleContext?verified:'');
    }
    if(it.mod==='forum')return joinStatus(unconfirmedParticipation,'Puedes declarar si participaste');
    if(failure){
      const base=retiredModules.has(id)&&C.retiredAccessFailure(failure)?
        'No se pudo volver a comprobar':joinStatus('Sin verificar',failureMessage);
      return (evalGrade||noOnline)?joinStatus(base,evalNote,verified):base;
    }
    if(noOnline)return joinStatus('Sin entrega online requerida según Moodle',evalGrade?'Calificada por Moodle':'','Realización sin confirmar',verified);
    if(evalGrade&&official)return joinStatus('Calificada por Moodle','No se registra una entrega',
      assignmentOptions[auto.assignAvailability]??'',verified);
    if(it.mod==='feedback'){
      if(it.conflict)return 'Sin verificar';
      if(feedbackClosed(it))return joinStatus(unconfirmedParticipation,'Encuesta cerrada',official&&auto.feedbackState==='closed'?verified:'');
      if(it.openAt!=null&&Date.now()<it.openAt)
        return joinStatus(unconfirmedParticipation,'Abre el '+fmtDate(it.openAt/1000),auto?.feedbackState==='not_yet_open'?verified:'');
      return feedbackOptions[auto?.feedbackState]?joinStatus(unconfirmedParticipation,feedbackOptions[auto.feedbackState],verified):unconfirmedParticipation;
    }
    if(!official)return 'Sin verificar';
    if(it.mod==='assign')return joinStatus('No entregada según Moodle',assignmentOptions[auto.assignAvailability]??'Disponibilidad sin confirmar',verified);
    if(auto.absence==='quiz_no_attempts'){
      if(oldQuiz||auto.available&&closeAt!=null&&now>=closeAt)
        return joinStatus(auto.available?'Última comprobación: aparecía la opción de inicio':
          'Última comprobación: Moodle no registró intentos','Disponibilidad actual sin confirmar',verified);
      return joinStatus('No iniciado según Moodle',auto.available?'Puedes realizar el cuestionario':'',verified);
    }
    if(oldQuiz&&auto.absence==='quiz_unavailable')
      return joinStatus(unconfirmedParticipation,'Disponibilidad actual sin confirmar',verified);
    if(auto.absence==='quiz_closed_unknown')return joinStatus(unconfirmedParticipation,'Cuestionario cerrado',verified);
    if(auto.quizOpenAt>Date.now())return joinStatus(unconfirmedParticipation,'Abre el '+fmtDate(auto.quizOpenAt/1000,'America/Guayaquil'),verified);
    if(auto.quizOpenAt)return joinStatus(unconfirmedParticipation,'Disponibilidad sin confirmar');
    if(auto.absence)return joinStatus(unconfirmedParticipation,'El cuestionario todavía no está disponible',verified);
    return joinStatus('Cuestionario sin finalizar según Moodle',verified);
  }
  const panel=document.createElement('section');panel.id='ugr-panel';panel.className='ugr-panel';panel.hidden=true;
  panel.setAttribute('aria-labelledby','ugr-title');
  const filterOptions=(options,attribute)=>options.map(([id,label])=>
    `<label><input type="checkbox" ${attribute} value="${id}"> ${label}</label>`).join('');
  const categoryOptions=filterOptions(TABS.map(({id,label})=>[id,label]),'data-category');
  const typeOptions=filterOptions(TYPES,'data-activity-type');
  panel.innerHTML=`
    <div class="ugr-head">
      <h3 id="ugr-title"></h3>
      <div class="ugr-tools">
        <select data-course aria-label="Filtrar por curso"></select>
        <button type="button" data-refresh>Actualizar</button>
        <button type="button" data-reverify-all>Comprobar todo</button>
        <button type="button" data-personalize aria-expanded="false" aria-controls="ugr-preferences"><span aria-hidden="true">⚙</span> Personalizar</button>
        <button type="button" data-open-guide aria-haspopup="dialog" aria-controls="ugr-guide" disabled>Guía rápida</button>
      </div>
    </div>
    <div class="ugr-quick-filters" data-quick-filters>
      <button type="button" data-quick-filter="date" aria-expanded="false" aria-controls="ugr-quick-date"><span data-date-label>Fecha</span> <span class="ugr-date-chevron" aria-hidden="true">▾</span></button>
      <button type="button" data-quick-filter="categories" aria-expanded="false" aria-controls="ugr-quick-categories">Categorías <span aria-hidden="true">▾</span></button>
      <button type="button" data-quick-filter="types" aria-expanded="false" aria-controls="ugr-quick-types">Tipos de actividad <span aria-hidden="true">▾</span></button>
      <button type="button" data-quick-filter="term" aria-expanded="false" aria-controls="ugr-quick-term"><span data-term-label>Enfoque</span> <span aria-hidden="true">▾</span></button>
      <fieldset id="ugr-quick-term" class="ugr-filter-group" hidden>
        <legend>Enfoque académico</legend>
        <p>Esta referencia personal solo ordena la lista. Todas las actividades oficiales se conservan.</p>
        <div class="ugr-date-grid">
          <label>Enfoque <select data-term-mode><option value="all">General</option><option value="p1">Primer parcial</option><option value="p2">Segundo parcial</option></select></label>
          <label>Inicio del 2.º parcial <input type="date" data-term-start aria-describedby="ugr-term-hint"></label>
        </div>
        <div id="ugr-term-hint" aria-live="polite"></div>
        <div class="ugr-preference-actions">
          <button type="button" data-apply-term>Aplicar</button>
          <button type="button" data-general-term>Volver a General</button>
        </div>
      </fieldset>
      <fieldset id="ugr-quick-date" class="ugr-filter-group" hidden>
        <legend>Rango de fechas</legend>
        <div class="ugr-date-grid">
          <label>Desde <input type="date" data-date-from aria-describedby="ugr-date-error"></label>
          <label>Hasta <input type="date" data-date-to aria-describedby="ugr-date-error"></label>
          <button type="button" data-apply-date>Aplicar fechas</button>
        </div>
        <div id="ugr-date-error" role="alert"></div>
        <div class="ugr-date-grid ugr-date-presets">
          ${C.datePresets.map((id,i)=>`<button type="button" data-date-preset="${id}" aria-pressed="false">${DATE_LABELS[i]}</button>`+
            (i===1?'<button type="button" data-clear-date>Limpiar filtro</button>':'')).join('')}
        </div>
        <div class="ugr-preference-actions">
          <button type="button" data-close-quick-filter>Cerrar</button>
        </div>
      </fieldset>
      <fieldset id="ugr-quick-categories" class="ugr-filter-group" hidden>
        <legend>Categorías</legend>
        <div class="ugr-category-options">${categoryOptions}</div>
        <div class="ugr-preference-actions">
          <button type="button" data-select-all>Seleccionar todas</button>
          <button type="button" data-deselect-categories>Deseleccionar todas</button>
        </div>
      </fieldset>
      <fieldset id="ugr-quick-types" class="ugr-filter-group" hidden>
        <legend>Tipos de actividad</legend>
        <div class="ugr-category-options">${typeOptions}</div>
        <div class="ugr-preference-actions">
          <button type="button" data-select-types>Seleccionar todas</button>
          <button type="button" data-deselect-types>Deseleccionar todas</button>
        </div>
      </fieldset>
    </div>
    <div id="ugr-preferences" class="ugr-preferences" hidden>
      <div class="ugr-preference-fields">
      <div class="ugr-title-setting">
        <label>Título del panel <input type="text" data-title maxlength="${C.titleLimit}"></label>
        <button type="button" data-reset-title>Restablecer título</button>
      </div>
        <label>Vista de categorías <select data-mode><option value="tabs">Pestañas rápidas</option><option value="custom">Lista simple (Antiguo)</option></select></label>
        <label>Tamaño del panel <select data-size><option value="compact">Compacto</option><option value="normal">Normal</option><option value="wide">Amplio</option></select></label>
        <label>Actividades visibles <select data-limit><option value="5">5</option><option value="10">10</option><option value="30">30</option><option value="">Sin límite</option></select></label>
        <label>Apariencia <select data-appearance><option value="auto">Automático</option><option value="light">Claro</option><option value="dark">Oscuro</option></select></label>
        <label>Tamaño de letra <select data-font-size><option value="small">Pequeño</option><option value="normal">Normal</option><option value="large">Grande</option></select></label>
      </div>
      <details data-developer>
        <summary>Modo desarrollador</summary>
        <div class="ugr-advanced-fields">
          <label>Ubicación del estado <select data-position><option value="top">Arriba</option><option value="bottom">Abajo</option><option value="hidden">Oculto</option></select></label>
          <button type="button" data-toggle-status aria-controls="ugr-status" aria-expanded="true">Ocultar estado</button>
          <button type="button" data-open-diagnostic aria-controls="ugr-diagnostic">Ver diagnóstico</button>
          <label>Actualización automática <select data-auto-refresh-minutes><option value="0">Desactivada</option><option value="10">Cada 10 minutos</option><option value="15">Cada 15 minutos</option><option value="30">Cada 30 minutos</option></select></label>
        </div>
      </details>
      <button type="button" data-reset-presentation>Restaurar configuración predeterminada</button>
      <div data-presentation-error role="alert"></div>
      <a class="ugr-credits-link" href="#ugr-credits" aria-haspopup="dialog" aria-controls="ugr-credits">Créditos</a>
    </div>
    <div class="ugr-tabs" role="tablist" aria-label="Categorías de actividades">${TABS.map(t=>`<button type="button" role="tab" id="ugr-tab-${t.id}" aria-controls="ugr-category-panel" data-tab="${t.id}">${t.label} <span class="ugr-count ugr-count-${t.id}"></span></button>`).join('')}</div>
    <div class="ugr-list-toolbar">
      <div><span data-list-info aria-live="polite" aria-atomic="true"></span>
        <button type="button" data-list-toggle aria-controls="ugr-activity-list" aria-expanded="false" hidden>Mostrar todas</button>
        <span class="ugr-active-filters" data-active-filters hidden></span></div>
      <div class="ugr-status-actions">
        <button type="button" data-cancel hidden>Cancelar comprobación</button>
      </div>
    </div>
    <div data-coverage-summary class="ugr-coverage" aria-live="polite"></div>
    <div id="ugr-status">
      <div class="ugr-note" role="status" aria-live="polite"></div>
      <div data-state-summary class="ugr-note"></div>
      <div class="ugr-error" role="alert"></div>
      <details id="ugr-diagnostic" class="ugr-diagnostic"><summary>Diagnóstico de verificaciones</summary><div data-diagnostic-summary></div><pre id="ugr-diagnostics" tabindex="0"></pre>
        <button type="button" data-copy-diagnostic>Copiar diagnóstico</button><span data-copy-result aria-live="polite"></span>
        <details data-diagnostic-dates><summary>Fechas de comprobación</summary><pre data-dates-list tabindex="0"></pre></details>
      </details>
    </div>
    <div class="ugr-warning" hidden>
      <span data-minimal-warning role="alert"></span>
      <button type="button" data-show-diagnostic aria-controls="ugr-diagnostic">Consultar error</button>
    </div>
    <div data-list-body id="ugr-category-panel">
      <ul class="ugr-list" id="ugr-activity-list" tabindex="0" aria-label="Actividades filtradas"></ul>
      <div class="ugr-empty"><span data-empty-message id="ugr-empty-message"></span><button type="button" data-reset-categories hidden>Restablecer filtros</button><button type="button" data-reset-types hidden>Restaurar todos los tipos</button><button type="button" data-clear-date hidden>Limpiar filtro</button></div>
    </div>
    <section class="ugr-discovered" data-discovered-section aria-labelledby="ugr-discovered-label" hidden>
      <h4 class="ugr-discovered-heading">
        <button type="button" class="ugr-discovered-toggle" data-discovered-toggle aria-expanded="false" aria-controls="ugr-discovered-body">
          <span id="ugr-discovered-label" class="ugr-discovered-label">Actividades adicionales del curso</span>
          <span class="ugr-discovered-count" data-discovered-count>0</span>
          <span class="ugr-discovered-chevron" aria-hidden="true">▾</span>
        </button>
      </h4>
      <p class="ugr-discovered-note" data-discovered-availability aria-live="polite" hidden>Hay cambios locales pendientes de comprobar. Los enlaces están en pausa. Usa el botón de la sección para volver a intentar.</p>
      <div id="ugr-discovered-body" class="ugr-discovered-body" data-discovered-body hidden>
        <p id="ugr-discovered-note" class="ugr-discovered-note">Detectadas en el selector de actividades del curso. Puedes comprobar cada actividad individualmente; no se consultan automáticamente ni alteran tus categorías. Abrir un enlace te lleva manualmente a Moodle.</p>
        <p class="ugr-discovered-pause" data-discovered-pause aria-live="polite" hidden></p>
        <div class="ugr-discovered-filters" data-discovered-filters role="group" aria-label="Filtrar actividades adicionales por tipo" hidden></div>
        <ul class="ugr-discovered-list" data-discovered-list tabindex="0" aria-label="Actividades adicionales del curso" aria-describedby="ugr-discovered-note"></ul>
      </div>
    </section>
    <div class="ugr-foot">Participación y Realización registran lo que declaras. Moodle confirma las entregas por separado. Elige Sin declarar para volver al estado conocido.</div>
    <dialog id="ugr-guide" class="ugr-guide" aria-labelledby="ugr-guide-title" aria-describedby="ugr-guide-text ugr-guide-tip">
      <div class="ugr-guide-head">
        <span id="ugr-guide-step" aria-live="polite"></span>
        <button type="button" data-guide-close autofocus>Cerrar</button>
      </div>
      <progress data-guide-progress aria-hidden="true"></progress>
      <h4 id="ugr-guide-title" tabindex="-1" aria-describedby="ugr-guide-step ugr-guide-text ugr-guide-tip">Guía rápida</h4>
      <p id="ugr-guide-text" data-guide-text></p>
      <p id="ugr-guide-tip" data-guide-tip></p>
      <p data-guide-error role="alert"></p>
      <div class="ugr-guide-actions">
        <button type="button" data-guide-retry hidden>Reintentar</button>
        <button type="button" data-guide-skip>Omitir</button>
        <button type="button" data-guide-back>Anterior</button>
        <button type="button" data-guide-next>Siguiente</button>
      </div>
    </dialog>
    <dialog id="ugr-credits" class="ugr-credits-dialog" aria-labelledby="ugr-credits-title">
      <button class="ugr-credits-close" type="button" aria-describedby="ugr-credits-help" autofocus>
        <span class="ugr-credits-label">Cerrar créditos</span><span aria-hidden="true">×</span>
      </button>
      <span id="ugr-credits-help" hidden>También puedes cerrar este diálogo con Escape.</span>
      <h4 id="ugr-credits-title">Créditos</h4>
      <p class="ugr-credits-authors">Basado en Panel de Tareas UG<br>Jonathan Peñafiel, coautor del proyecto original<br>Kleber Arteaga, dirección y optimización de Revamp<br>Con asistencia de ChatGPT y Codex</p>
      <p><strong>#RipMoodle</strong></p>
      <p><em>Si no nos quieren dar las herramientas...</em></p>
      <img class="ugr-credits-card" alt="Ilustración Hágalo Usted Mismo" width="480" height="683">
    </dialog>`;
  const ui=selector=>panel.querySelector(selector);
  ui('[data-diagnostic-dates]').addEventListener('toggle',displayDiagnosticDates);
  ui('#ugr-diagnostic').addEventListener('toggle',()=>{
    const diagnostic=ui('#ugr-diagnostic');
    if(diagnostic.open)render();else if(ui('#ugr-diagnostics').textContent)ui('#ugr-diagnostics').textContent='';
    if(diagnostic.open||!statusBlock.hidden||diagnostic.parentElement===statusBlock)return;
    const opener=ui(settings.contains(diagnostic)?'[data-open-diagnostic]':'[data-show-diagnostic]');
    const restoreFocus=diagnostic.contains(document.activeElement);
    statusBlock.append(diagnostic);
    if(restoreFocus)opener.focus();
  });
  const creditsLink=ui('.ugr-credits-link'), credits=ui('#ugr-credits'), card=ui('.ugr-credits-card');
  creditsLink.addEventListener('click',e=>{
    e.preventDefault();
    if(!card.hasAttribute('src'))card.src=chrome.runtime.getURL('assets/hagalo-usted-mismo.png');
    if(!credits.open)credits.showModal();
  });
  ui('.ugr-credits-close').addEventListener('click',()=>credits.close());
  credits.addEventListener('close',()=>creditsLink.focus({preventScroll:true}));
  const guide=ui('#ugr-guide'), guideButton=ui('[data-open-guide]');
  function setupGuide(){
    const steps=[
      {
        title:'Bienvenido a Campus UG Revamp',
        text:'Aquí puedes revisar tareas, cuestionarios, encuestas y foros. El panel usa el calendario de Moodle y puede dejar fuera actividades de un curso.',
        tip:'¿Falta algo? Revisa los filtros y el curso en Moodle. En «Actividades adicionales del curso» pueden aparecer actividades que no requieren una entrega.'
      },
      {
        title:'Organiza tus fechas',
        text:'Próximas y Atrasadas agrupan las actividades según su fecha límite. En Pendientes puedes encontrar actividades sin una fecha límite confirmada.',
        tip:'Si algo aparece en Sin verificar, revisa su estado en Moodle. Puede faltar información incluso si ya lo hiciste.'
      },
      {
        title:'Distingue una entrega de una declaración',
        text:'En Entregadas revisa quién confirma el estado. «Según Moodle» indica evidencia del campus. «Declaración del estudiante» recoge lo que marcaste tú. En los foros, tú indicas si participaste.',
        tip:'Abrir una actividad o tener una nota no demuestra por sí solo que la entregaste. Marcarla en el panel tampoco envía nada a Moodle.'
      },
      {
        title:'Elige qué comprobar',
        text:'«Actualizar» busca novedades del mes actual y los dos siguientes. Puede reutilizar resultados recientes. «Comprobar todo» revisa seis meses, incluidos los tres anteriores. Vuelve a consultar tareas, cuestionarios y encuestas. Puede tardar más.',
        tip:'¿Acabas de entregar algo? Usa el botón «Comprobar esta actividad» (⟳) de esa fila cuando esté disponible. Si la consulta falla, puede seguir visible la última entrega guardada. Mira la fecha de comprobación.'
      },
      {
        title:'Adapta el panel a tu rutina',
        text:'Filtra por curso, fecha o tipo de actividad. En Enfoque puedes priorizar un parcial. «Mostrar todas» amplía la lista temporalmente sin quitar los filtros ni cambiar el orden del parcial. Pulsa «Volver a…» para recuperar el límite de Personalizar.',
        tip:'Vuelve a Guía rápida cuando quieras. En tu primer recorrido, Cerrar guarda el paso. Si eliges Omitir o Finalizar, la próxima vez empezarás desde el inicio.'
      }
    ];
    const key=prefix+'tutorial';
    const step=ui('#ugr-guide-step'), progress=ui('[data-guide-progress]');
    const back=ui('[data-guide-back]'), next=ui('[data-guide-next]'), skip=ui('[data-guide-skip]');
    const close=ui('[data-guide-close]'), retry=ui('[data-guide-retry]'), error=ui('[data-guide-error]');
    let active;
    const current=visit=>active===visit&&guide.open&&sessionIsCurrent();
    async function read(){
      const result=await sessionStorageOperation(()=>chrome.storage.local.get(key));
      if(!result||typeof result!=='object'||Array.isArray(result))throw C.problem('STORAGE');
      if(!Object.hasOwn(result,key))return {schema:1,outcome:'none',resumeStep:0};
      const raw=result[key];
      if(Array.isArray(raw)||raw?.schema!==1||!['none','dismissed','completed'].includes(raw.outcome)||
        !Number.isInteger(raw.resumeStep)||raw.resumeStep<0||raw.resumeStep>=steps.length)throw C.problem('STORAGE');
      return raw;
    }
    function dismiss(){
      active=null;
      if(guide.open)guide.close();
      if(stopped)return;
      guideButton.focus({preventScroll:true});
      // Al cerrar, el diálogo puede haber devuelto el foco fuera de la vista tras un cambio de ancho.
      if(document.activeElement===guideButton){
        guideButton.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      }
    }
    function display(visit){
      const i=visit.index;
      next.disabled=skip.disabled=false;
      step.textContent='Paso '+(i+1)+' de '+steps.length;
      progress.max=steps.length;
      progress.value=i+1;
      // Con clic, el lector puede omitir el foco fugaz del botón. Cada paso necesita un destino distinto.
      const previous=ui('#ugr-guide-title'), title=previous.cloneNode(false);
      title.textContent=steps[i].title;
      previous.replaceWith(title);
      ui('[data-guide-text]').textContent=steps[i].text;
      ui('[data-guide-tip]').textContent=steps[i].tip;
      back.disabled=i===0;
      next.textContent=i===steps.length-1?'Finalizar':'Siguiente';
      guide.scrollTop=0;
      title.focus({preventScroll:true});
    }
    async function open(){
      if(guide.open||!presentationReady||!session.userId||!sessionIsCurrent())return;
      const visit={index:0};
      active=visit;
      error.textContent='';
      retry.hidden=true;
      close.textContent='Cerrar';
      back.disabled=next.disabled=skip.disabled=true;
      ui('#ugr-guide-title').textContent='Guía rápida';
      step.textContent='Leyendo tu progreso…';
      ui('[data-guide-text]').textContent=ui('[data-guide-tip]').textContent='';
      progress.value=0;
      next.textContent='Siguiente';
      guide.showModal();
      try{
        const saved=await navigator.locks.request(key,()=>current(visit)?read():null);
        if(!current(visit))return;
        visit.saved=saved;
        if(saved.outcome==='none')visit.index=saved.resumeStep;
      }catch{
        if(!current(visit))return;
        error.textContent='No se pudo leer tu progreso. Puedes consultar la guía sin guardar cambios.';
      }
      display(visit);
    }
    async function leave(outcome){
      const visit=active;
      if(!visit||!current(visit))return;
      const saved=visit.saved;
      if(!saved||visit.saving||saved.outcome==='completed'||
        outcome==='none'&&(saved.outcome!=='none'||visit.index===saved.resumeStep)){
        dismiss();
        return;
      }
      visit.saving=true;
      // Mover el foco antes de ocultar o deshabilitar el botón que inició el guardado.
      close.focus();
      retry.hidden=true;
      close.textContent='Cerrar';
      back.disabled=next.disabled=skip.disabled=true;
      error.textContent='';
      try{
        await navigator.locks.request(key,async()=>{
          if(!current(visit))return;
          const fresh=await read();
          if(!current(visit))return;
          // A passive close cannot replace another tab's progress. An explicit
          // finish or skip can supersede a step, but never a newer decision.
          if(fresh.outcome!==saved.outcome||outcome==='none'&&fresh.resumeStep!==saved.resumeStep)return;
          const resumeStep=outcome==='none'?visit.index:0;
          if(outcome===fresh.outcome&&resumeStep===fresh.resumeStep)return;
          const value={...fresh,outcome,resumeStep};
          await sessionStorageOperation(()=>chrome.storage.local.set({[key]:value}));
        });
        if(current(visit))dismiss();
      }catch{
        if(!current(visit))return;
        visit.retry=outcome;
        retry.hidden=false;
        close.textContent='Cerrar sin guardar';
        error.textContent='No se pudo guardar tu progreso. Puedes volver a intentarlo o salir sin guardar.';
        retry.focus();
      }finally{
        if(active===visit){
          visit.saving=false;
          next.disabled=skip.disabled=false;
          back.disabled=visit.index===0;
        }
      }
    }
    function move(delta){
      if(!active||active.saving||!current(active))return;
      if(active.index+delta===steps.length){void leave('completed');return;}
      if(active.index+delta<0)return;
      retry.hidden=true;
      if(active.saved)error.textContent='';
      close.textContent='Cerrar';
      active.index+=delta;
      display(active);
    }
    guide.addEventListener('keydown',e=>{
      if(!guide.open||e.key!=='Tab'||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return;
      // Durante la lectura o el guardado solo se puede cerrar. El resto del orden es nativo.
      const last=next.disabled?close:next;
      if(last!==close&&e.target!==(e.shiftKey?close:last))return;
      e.preventDefault();
      (e.shiftKey?last:close).focus();
    });
    guideButton.addEventListener('click',open);
    back.addEventListener('click',()=>move(-1));
    next.addEventListener('click',()=>move(1));
    skip.addEventListener('click',()=>leave('dismissed'));
    const cancel=()=>retry.hidden?leave('none'):dismiss();
    retry.addEventListener('click',()=>{if(active?.retry&&!retry.hidden)void leave(active.retry);});
    close.addEventListener('click',cancel);
    guide.addEventListener('cancel',e=>{e.preventDefault();void cancel();});
    return dismiss;
  }
  closeGuide=setupGuide();
  const settings=ui('#ugr-preferences'), statusBlock=ui('#ugr-status'), listBody=ui('[data-list-body]');
  const courseSelect=ui('[data-course]'), titleInput=ui('[data-title]'), ul=ui('.ugr-list');
  const warning=ui('.ugr-warning'), statusButton=ui('[data-toggle-status]'), cancelButton=ui('[data-cancel]');
  discoveredSection=ui('[data-discovered-section]');
  discoveredToggle=ui('[data-discovered-toggle]');
  discoveredCount=ui('[data-discovered-count]');
  discoveredBody=ui('[data-discovered-body]');
  discoveredFilters=ui('[data-discovered-filters]');
  discoveredList=ui('[data-discovered-list]');
  discoveredAvailability=ui('[data-discovered-availability]');
  discoveredPauseBanner=ui('[data-discovered-pause]');
  const appearanceSelect=ui('[data-appearance]'), systemDark=matchMedia('(prefers-color-scheme: dark)');
  const themeAttributes=['class','style','data-bs-theme','data-theme','data-color-scheme','data-darkreader-mode','data-darkreader-scheme'];
  let appearanceFrame=0, appearanceSampleTimer, colorCanvas, watchedThemeNodes=[];
  const sampledColors=new WeakMap();

  function hostAppearance(){
    for(let node=panel.parentElement;node;node=node.parentElement){
      const color=colorValue(getComputedStyle(node).backgroundColor);
      if(color)return colorTone(color);
    }
    const scheme=getComputedStyle(document.documentElement).colorScheme;
    return scheme==='dark'||(scheme!=='light'&&systemDark.matches)?'dark':'light';
  }

  function darkReaderFilter(){
    const root=document.documentElement;
    if(root.dataset.darkreaderMode!=='filter'&&!document.getElementById('dark-reader-style'))return {filter:'none'};
    const filter=getComputedStyle(root).filter;
    const values=filter.includes('#dark-reader-filter')?
      document.querySelector('#dark-reader-filter feColorMatrix')?.getAttribute('values')?.trim().split(/[\s,]+/).map(Number):null;
    const matrix=values?.length===20&&values.every(value=>Number.isFinite(value)&&Math.abs(value)<=16)?values:null;
    const inverted=/\binvert\((?:1|100%)\)/.test(filter)||(matrix&&matrix.slice(0,3).reduce((sum,v)=>sum+v,0)<0);
    return {filter,matrix,inverted:!!inverted};
  }

  function colorValue(value){
    const hex=value?.trim().match(/^#([\da-f]{6})$/i);
    if(hex)return hex[1].match(/../g).map(channel=>parseInt(channel,16));
    const rgb=value?.match(/^rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\s*\)$/);
    if(rgb&&(rgb[4]===undefined||Number(rgb[4])===1))return rgb.slice(1,4).map(Number);
    const srgb=value?.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/);
    if(srgb&&(srgb[4]===undefined||Number(srgb[4])===1)){
      const channels=srgb.slice(1,4).map(Number);
      if(channels.every(v=>v>=0&&v<=1))return channels.map(v=>v*255);
    }
    return null;
  }

  const cssColor=rgb=>`rgb(${rgb.map(v=>Math.round(v)).join(', ')})`;
  const mixColor=(from,to,amount)=>from.map((value,i)=>value+(to[i]-value)*amount);
  const colorTone=rgb=>(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2])<128?'dark':'light';
  function luminance(rgb){
    const [r,g,b]=rgb.map(channel=>{
      const v=channel/255;
      return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
    });
    return .2126*r+.7152*g+.0722*b;
  }
  function contrast(a,b){
    const x=luminance(a), y=luminance(b);
    return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
  }
  function readableColor(preferred,backgrounds,ratio,fallback){
    if(!preferred)return fallback;
    for(let step=0;step<10;step++){
      const candidate=mixColor(preferred,fallback,step/10).map(Math.round);
      if(backgrounds.every(bg=>contrast(candidate,bg)>=ratio))return candidate;
    }
    return fallback;
  }

  function campusSamples(){
    const parent=panel.parentElement, region=document.getElementById('region-main');
    const scopes=[...new Set([parent,region,document.body].filter(Boolean))];
    const find=(selector,roots=scopes)=>{
      for(const root of roots)for(const node of root.querySelectorAll(`:is(${selector}):not(#ugr-panel *)`)){
        if(node.getClientRects().length>0&&getComputedStyle(node).visibility==='visible')return node;
      }
    };
    const block=find('.block, .card');
    const nearby=block?[block,...scopes]:scopes;
    const surface=find('.card-body, .block-content, .card',block?[block]:[])??block;
    const muted=find('.text-muted, .text-secondary, small',nearby);
    const button=find('.btn-secondary, .btn-outline-secondary',nearby)??find('button:not([disabled]), select',nearby);
    const ancestors=[];
    for(let node=parent;node;node=node.parentElement)ancestors.push(node);
    const backgrounds=[...new Set([parent,region,...ancestors].filter(Boolean))];
    const styles=new Map();
    const style=node=>{
      if(!node)return null;
      if(!styles.has(node))styles.set(node,getComputedStyle(node));
      return styles.get(node);
    };
    const background=node=>style(node)?.backgroundImage==='none'?colorValue(style(node).backgroundColor):null;
    const foreground=node=>colorValue(style(node)?.color);
    const border=node=>style(node)?.borderTopStyle!=='none'&&parseFloat(style(node)?.borderTopWidth)>0
      ?colorValue(style(node).borderTopColor):null;
    return {nodes:[...new Set([...backgrounds,block,surface,muted,button].filter(Boolean))],
      backgrounds:backgrounds.map(node=>({bg:background(node),text:foreground(node),border:border(node)})),
      surface:background(surface)??background(block),border:border(surface)??border(block),
      muted:foreground(muted),buttonBg:background(button),buttonText:foreground(button),buttonBorder:border(button)};
  }

  function campusPalette(samples,node,tone,transform=color=>color){
    const convert=color=>color&&transform(color);
    const source=samples.backgrounds.find(({bg})=>{
      const color=convert(bg);
      return color&&colorTone(color)===tone;
    });
    if(!source)return {};
    const bg=convert(source.bg);
    const black=[0,0,0],white=[255,255,255];
    const against=color=>contrast(color,white)>=contrast(color,black)?white:black;
    const text=readableColor(convert(source.text),[bg],4.5,against(bg));
    const surfaceSample=convert(samples.surface);
    const separator=mixColor(bg,text,.05).map(Math.round);
    const surface=surfaceSample&&contrast(bg,surfaceSample)>=1.04&&contrast(bg,surfaceSample)<1.5&&contrast(text,surfaceSample)>=4.5
      ?surfaceSample:contrast(text,separator)>=4.5?separator:bg;
    const backgrounds=[bg,surface];
    const muted=readableColor(convert(samples.muted)??mixColor(text,bg,.22),backgrounds,4.5,text);
    const borderSample=convert(samples.border??source.border);
    const border=borderSample&&contrast(borderSample,bg)>=1.14&&contrast(borderSample,surface)>=1.1?borderSample:mixColor(bg,text,.2);
    const buttonSample=convert(samples.buttonBg);
    const buttonBg=buttonSample&&colorTone(buttonSample)===tone&&contrast(buttonSample,bg)<2?buttonSample:surface;
    const buttonText=readableColor(convert(samples.buttonText)??text,[buttonBg],4.5,against(buttonBg));
    const buttonBorder=readableColor(convert(samples.buttonBorder)??mixColor(buttonBg,text,.45),
      [bg,surface,buttonBg],3,text);
    const colors={bg,surface,text,muted,border,row:mixColor(bg,surface,.55),'button-bg':buttonBg,'button-text':buttonText,
      'button-border':buttonBorder,'control-border':buttonBorder,neutral:surface};
    const baseStyle=getComputedStyle(node);
    for(const name of ['blue','red','green','amber','purple']){
      const accent=readableColor(colorValue(baseStyle.getPropertyValue(`--ugr-base-${name}`)),backgrounds,4.5,text);
      const tint=mixColor(bg,accent,.12).map(Math.round);
      colors[name]=accent;
      colors[name+'-bg']=contrast(accent,tint)>=4.5?tint:surface;
    }
    return Object.fromEntries(Object.entries(colors).map(([name,rgb])=>[`--ugr-${name}`,cssColor(rgb)]));
  }

  function filterColorTransform({filter,matrix}){
    if(matrix)return color=>[0,5,10].map(i=>Math.max(0,Math.min(255,
      Math.round(color.reduce((sum,v,j)=>sum+v*matrix[i+j],matrix[i+3]*255+matrix[i+4]*255)))));
    // Only standard color functions are safe here. A page-supplied URL must never be loaded.
    if(!/^(?:(?:invert|hue-rotate|brightness|contrast|saturate|grayscale|sepia)\(-?[\d.]+(?:%|deg|rad|turn)?\)\s*)+$/.test(filter))return null;
    if(!colorCanvas){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
      colorCanvas=canvas.getContext('2d',{willReadFrequently:true});
    }
    if(!colorCanvas)return null;
    return color=>{
      colorCanvas.clearRect(0,0,1,1);
      colorCanvas.filter=filter;
      colorCanvas.fillStyle=cssColor(color);
      colorCanvas.fillRect(0,0,1,1);
      const pixel=colorCanvas.getImageData(0,0,1,1).data;
      return pixel[3]===255?Array.from(pixel.slice(0,3)):null;
    };
  }

  function applyCampusPalette(node,colors){
    const previous=sampledColors.get(node)??{};
    for(const name of Object.keys(previous))if(!Object.hasOwn(colors,name))node.style.removeProperty(name);
    for(const [name,value] of Object.entries(colors))if(previous[name]!==value)node.style.setProperty(name,value);
    sampledColors.set(node,colors);
  }

  function updateAppearance(){
    const scheme=document.documentElement.dataset.darkreaderScheme;
    const filter=darkReaderFilter(), {inverted}=filter;
    const effective=preferences.appearance==='auto'
      ? (inverted||scheme==='dark'?'dark':scheme==='dimmed'?'light':hostAppearance())
      : preferences.appearance;
    const palette=inverted?(effective==='dark'?'light':'dark'):effective;
    if(panel.dataset.ugrTheme!==effective)panel.dataset.ugrTheme=effective;
    if(panel.dataset.ugrPalette!==palette)panel.dataset.ugrPalette=palette;
    panel.toggleAttribute('data-ugr-filter',inverted);
    // Chromium paints the top-layer dialog outside the root filter.
    if(credits.dataset.ugrPalette!==effective)credits.dataset.ugrPalette=effective;
    if(guide.dataset.ugrPalette!==effective)guide.dataset.ugrPalette=effective;
    const samples=preferences.appearance==='auto'?campusSamples():null;
    const colors=samples?campusPalette(samples,panel,palette):{};
    const transform=samples&&filter.filter!=='none'?filterColorTransform(filter):null;
    applyCampusPalette(panel,colors);
    const dialogColors=transform?campusPalette(samples,credits,effective,transform):filter.filter==='none'?colors:{};
    applyCampusPalette(credits,dialogColors);
    applyCampusPalette(guide,dialogColors);
    watchAppearance(samples?.nodes??[]);
    // Dynamic Dark Reader can rewrite CSS rules without a DOM mutation.
    clearTimeout(appearanceSampleTimer);
    if(samples&&scheme&&!document.hidden)appearanceSampleTimer=setTimeout(scheduleAppearance,1500);
    if(appearanceSelect.value!==preferences.appearance)appearanceSelect.value=preferences.appearance;
  }

  function scheduleAppearance(){
    if(!appearanceFrame&&!document.hidden)appearanceFrame=requestAnimationFrame(()=>{appearanceFrame=0;updateAppearance();});
  }

  function onAppearanceVisibility(){
    if(document.hidden){
      clearTimeout(appearanceSampleTimer);
      cancelAnimationFrame(appearanceFrame);
      appearanceFrame=0;
    }else scheduleAppearance();
  }

  document.addEventListener('visibilitychange',onAppearanceVisibility);
  const appearanceObserver=new MutationObserver(records=>{
    if(records.some(record=>record.target!==document.head||
      [...record.addedNodes,...record.removedNodes].some(node=>node.matches?.('style, link[rel="stylesheet"]'))))scheduleAppearance();
  });
  function watchAppearance(samples){
    const nodes=new Set(samples);
    for(let node=panel.parentElement;node;node=node.parentElement)nodes.add(node);
    const next=[...nodes];
    if(next.length===watchedThemeNodes.length&&next.every((node,i)=>node===watchedThemeNodes[i]))return;
    watchedThemeNodes=next;
    appearanceObserver.disconnect();
    for(const node of next)appearanceObserver.observe(node,{attributes:true,attributeFilter:themeAttributes,childList:true});
    if(document.head)appearanceObserver.observe(document.head,{childList:true,subtree:true,characterData:true});
  }
  let courseSignature='';const nodes=new Map();
  let listScope=null,expandedList=false;
  const categoryTabs=ui('.ugr-tabs');
  function selectCategory(id){
    if(preferences.mode!=='tabs'||!preferences.visibleTabs.includes(id)||!sessionIsCurrent())return;
    state.tab=id;
    render();
  }
  categoryTabs.addEventListener('keydown',e=>{
    if(stopped||preferences.mode!=='tabs'||e.defaultPrevented||e.isComposing||
      e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    const tabs=preferences.visibleTabs, index=tabs.indexOf(e.target.closest('[data-tab]')?.dataset.tab);
    if(index<0)return;
    let next;
    switch(e.key){
      case 'ArrowRight':next=(index+1)%tabs.length;break;
      case 'ArrowLeft':next=(index+tabs.length-1)%tabs.length;break;
      case 'Home':next=0;break;
      case 'End':next=tabs.length-1;break;
      default:return;
    }
    e.preventDefault();
    e.stopPropagation();
    selectCategory(tabs[next]);
  });
  // Local view only. Never add row identifiers, month keys or course names to the copied report.
  function deliveryGuide(items,filteredRows,list){
    if(!items.length)return '';
    const inList=preferences.mode==='custom';
    const target=inList||state.tab==='entregadas'?list:preferences.visibleTabs.includes('entregadas')
      ?C.termPresentation(filteredRows,['entregadas'],preferences).list:[];
    const shown=new Set(target.map(key));
    if(items.every(it=>shown.has(key(it))))
      return 'Busca «Pendiente de volver a comprobar» '+(inList?'en la lista':'en Entregadas')+'.';
    return 'El aviso abarca todos los cursos. Revisa el curso, Fecha, Tipos de actividad y Categorías. Si aparece «Mostrar todas», amplía la lista sin quitar los filtros. Para quitar el límite de forma permanente, elige Sin límite en Personalizar.'
  }
  function activityNotice(ids,filteredRows,list){
    if(!ids.size)return '';
    const previous=state.items.filter(it=>ids.has(key(it))&&staleDelivered(it));
    const n=previous.length, rest=ids.size-n;
    const tasks=previous.every(it=>it.mod==='assign');
    const unit=tasks?'tarea':'actividad';
    const saved=tasks?(n===1?'Conservamos la última entrega registrada.':'Conservamos la última entrega registrada de cada tarea.'):'Conservamos la confirmación anterior de Moodle.';
    const stale=n?'No pudimos volver a comprobar '+n+' '+unit+(n===1?'':'s')+'. '+saved:'';
    const other=rest===1?'1 actividad sigue sin comprobarse.':rest>1?rest+' actividades siguen sin comprobarse.':'';
    return [stale,deliveryGuide(previous,filteredRows,list),other].filter(Boolean).join(' ');
  }

  // Deferred failures stay out of the alert. A neutral hint also works when the status block is hidden.
  function deferredGuide(recovery,filteredRows,list){
    const previous=state.items.filter(it=>recovery[key(it)]==='deferred'&&staleDelivered(it)&&
      !(retiredModules.has(key(it))&&C.retiredAccessFailure(failures[key(it)])));
    if(!previous.length)return '';
    const count=previous.length===1?'1 confirmación anterior por revisar.':previous.length+' confirmaciones anteriores por revisar.';
    return count+' '+deliveryGuide(previous,filteredRows,list);
  }
  function cycleSummary(run){
    if(!run.observation||!Number.isInteger(run.initialChecked))return '';
    const count=(n,one,many)=>n+' '+(n===1?one:many);
    const attempts=joinStatus(count(run.initialChecked,'inicial','iniciales'),
      count(run.retriesAttempted,'reintento','reintentos'),count(run.recoveredAfterRetry,'recuperación','recuperaciones'));
    const calendar=joinStatus(count(run.calendarRequested,'mes consultado','meses consultados'),
      count(run.calendarReused,'mes reutilizado','meses reutilizados'),count(run.calendarWaiting,'mes en espera','meses en espera'));
    const entries=calendarViews.get(run);
    const detail=entries?' Por mes · '+entries.map(m=>
      monthName.format(Date.UTC(m.year,m.month-1,1))+' ('+m.label+')').join(' · ')+'.':
      ['shared_valid','shared_result'].includes(run.observation.session)?' Resultado compartido, sin consultas de calendario en esta pestaña.':'';
    return ' Último ciclo de comprobaciones · '+attempts+'. Calendario · '+calendar+'.'+detail;
  }

  const monthName=new Intl.DateTimeFormat('es-EC',{month:'long',year:'numeric',timeZone:'UTC'});
  function calendarStatus(recovery){
    const pending=Object.keys(recovery).filter(id=>failureStage(id)==='calendar');
    const names=[],deferred=[],details=[],now=Date.now();
    let outside=0;
    const windowMonths=months(now);
    const invalid=windowMonths.filter(m=>!failures['calendar:'+m.key]&&calendarCopy(m,now).invalid);
    const clockNote=invalid.length?' Calendario sin sello válido · '+invalid.map(m=>
      monthName.format(Date.UTC(m.year,m.month-1,1))).join(', ')+'. Se conservan las fechas hasta comprobarlas.':'';
    for(const id of pending){
      const f=failures[id], m=windowMonths.find(month=>'calendar:'+month.key===id);
      if(!m){outside++;continue;}
      const name=monthName.format(Date.UTC(m.year,m.month-1,1));
      const copy=calendarCopy(m,now),remaining=retryMinutes(id,f,now);
      details.push(joinStatus(name,copy.label,attemptDate('última comprobación válida',copy.verified,now),
        attemptDate('último intento fallido',f.t,now),recovery[id]==='checking'?'consulta en curso':
        remaining?'espera activa (aprox. '+remaining+' min)':'espera cumplida'));
      if(actionable(recovery[id]))names.push(name);
      else if(recovery[id]==='deferred')deferred.push(name);
    }
    return {
      notice:names.length?'Calendario pendiente de confirmar para '+names.join(', ')+'. Consulta el diagnóstico para ver el estado de las copias.':'',
      deferred:deferred.length?'Calendario por confirmar · '+deferred.join(', '):'',
      detail:clockNote+(details.length?' Calendario pendiente de confirmar. '+details.join('. ')+'. '+
        (lastRun.calendarRequested===0?'No se consultaron meses en este ciclo. ':'')+
        'Usar una copia guardada no confirma una actualización.':'')+
        (outside?' Fallos de calendario fuera de la ventana actual · '+outside+'.':'')
    };
  }

  let statusNotice='';
  function displayStatus(notice) {
    statusNotice=notice;
    const show=preferences.position!=='hidden';
    ui('[data-position]').value=preferences.position;
    statusBlock.hidden=!show;
    const diagnostic=ui('#ugr-diagnostic');
    if(show&&diagnostic.parentElement!==statusBlock)statusBlock.append(diagnostic);
    if(preferences.position==='bottom'){
      if(listBody.nextElementSibling!==statusBlock)listBody.after(statusBlock);
    }else if(warning.previousElementSibling!==statusBlock)warning.before(statusBlock);
    statusButton.textContent=show?'Ocultar estado':'Mostrar estado';
    statusButton.setAttribute('aria-expanded',String(show));
    const statusError=ui('.ugr-error');
    if(statusError.textContent!==notice)statusError.textContent=notice;
    warning.hidden=!notice;
    const minimal=ui('[data-minimal-warning]');
    minimal.hidden=show;
    if(minimal.textContent!==notice)minimal.textContent=notice;
  }

  function displayDiagnosticDates(event){
    if(event?.type==='toggle'&&refreshDateFormats())return render();
    const list=ui('[data-dates-list]');
    if(!ui('[data-diagnostic-dates]').open||stopped){
      if(list.textContent)list.textContent='';
      return;
    }
    const dated=state.items.flatMap(it=>{
      const date=verificationDate(verifiedAt(it));
      return date?[`${it.name} · ${date}`]:[];
    });
    const text=dated.join('\n')||'No hay fechas de comprobación guardadas.';
    if(list.textContent!==text)list.textContent=text;
  }

  function displayTitle() {
    const title=ui('#ugr-title');
    if(title.textContent!==preferences.title)title.textContent=preferences.title;
    if(document.activeElement!==titleInput)titleInput.value=preferences.title;
  }

  function displayQuickFilter(active) {
    if(active?.dataset.quickFilter==='date')displayDateRange(true);
    if(active?.dataset.quickFilter==='term')displayTerm(true);
    for(const button of panel.querySelectorAll('[data-quick-filter]')){
      const expanded=button===active;
      button.setAttribute('aria-expanded',String(expanded));
      ui('#'+button.getAttribute('aria-controls')).hidden=!expanded;
    }
  }

  let renderedTerm;
  const termLabel=mode=>mode==='p1'?'1.º parcial':'2.º parcial';
  function displayTerm(force=false){
    const {termFocus,secondTermStart}=preferences;
    const signature=termFocus+'|'+(secondTermStart??'');
    if(!force&&signature===renderedTerm)return;
    renderedTerm=signature;
    ui('[data-term-label]').textContent=termFocus==='all'?'Enfoque':'Enfoque · '+termLabel(termFocus);
    ui('[data-term-mode]').value=termFocus;
    ui('[data-term-start]').value=secondTermStart??'';
    const boundary=C.termBoundary(secondTermStart);
    const days=boundary===null?0:Math.floor((Date.now()/1000-boundary)/86400);
    ui('#ugr-term-hint').textContent=boundary===null?'Para elegir un parcial, indica una fecha válida.':
      Math.abs(days)>183?'Revisa la fecha de referencia. Podría corresponder a otro semestre.':'';
  }

  let renderedDateRange;
  function displayDateRange(force=false) {
    const range=preferences.dateRange, signature=JSON.stringify(range);
    if(!force&&renderedDateRange===signature)return;
    renderedDateRange=signature;
    ui('[data-date-from]').value=range?.from??'';
    ui('[data-date-to]').value=range?.to??'';
    ui('#ugr-date-error').textContent='';
    const summary=range?.preset?DATE_LABELS[C.datePresets.indexOf(range.preset)]:
      range?[range.from&&'Desde '+range.from.split('-').reverse().join('/'),range.to&&'Hasta '+range.to.split('-').reverse().join('/')].filter(Boolean).join(' · '):'';
    ui('[data-date-label]').textContent=summary?'Fecha · '+summary:'Fecha';
    for(const button of panel.querySelectorAll('[data-date-preset]'))
      button.setAttribute('aria-pressed',String(button.dataset.datePreset===range?.preset));
  }

  function closeQuickFilter() {
    const button=ui('[data-quick-filter][aria-expanded="true"]');
    displayQuickFilter();
    button?.focus();
  }

  function displayFontSize() {
    const size=preferences.fontSize??'normal', select=ui('[data-font-size]');
    if(panel.dataset.fontSize!==size)panel.dataset.fontSize=size;
    if(select.value!==size)select.value=size;
  }

  function displayPreferences() {
    displayDateRange();
    displayTerm();
    displayTitle();
    panel.dataset.size=preferences.size;
    displayFontSize();
    for(const field of ['position','mode','size','limit'])ui(`[data-${field}]`).value=preferences[field]??'';
    ui('[data-auto-refresh-minutes]').value=preferences.autoRefreshMinutes;
    for(const input of panel.querySelectorAll('[data-category]'))input.checked=preferences[categoryPreference()].includes(input.value);
    for(const input of panel.querySelectorAll('[data-activity-type]'))input.checked=preferences.activityTypes.includes(input.value);
    ui('.ugr-tabs').hidden=preferences.mode==='custom'||!preferences.visibleTabs.length;
    ui('[data-personalize]').disabled=!presentationReady||stopped;
    guideButton.disabled=!presentationReady||stopped;
    ui('[data-quick-filters]').hidden=!presentationReady||stopped;
    if(stopped)displayQuickFilter();
    courseSelect.disabled=!presentationReady||stopped;
    if(stopped && !settings.hidden){
      settings.hidden=true;
      ui('[data-personalize]').setAttribute('aria-expanded','false');
    }
  }

  const discoveredQuizAvailability={
    available:'Disponible para realizar',
    unavailable:'No disponible en Moodle',
    scheduled:'Programado (aún no abre)',
    closed:'Cuestionario cerrado'
  };
  const discoveredFeedbackAvailability={
    available:'Disponible para responder',
    restricted:'Acceso restringido',
    scheduled:'Programada (aún no abre)',
    closed:'Encuesta cerrada'
  };
  const discoveredChoiceAvailability={
    available:'Consulta disponible',
    preview:'Vista previa (aún no disponible)',
    not_yet_open:'Consulta todavía no disponible',
    closed:'Consulta cerrada',
    full:'Opciones completas',
    restricted:'Acceso restringido'
  };
  const fmtDiscoveredMoment=ts=>validMoment(ts)?`${verificationDay.format(ts)} ${verificationTime.format(ts)}`:'';
  const fmtDiscoveredClock=ts=>validMoment(ts)?verificationTime.format(ts):'';

  function discoveredFailureMessage(code){
    if(code==='NETWORK')return 'No se pudo conectar con Moodle. Puedes volver a intentar.';
    if(code==='TIMEOUT')return 'Moodle tardó demasiado en responder. Puedes volver a intentar.';
    if(code==='HTTP')return 'Moodle no pudo responder a la solicitud. Puedes volver a intentar.';
    if(code==='REDIRECT')return 'Moodle redirigió la solicitud. Abre la actividad o intenta de nuevo.';
    return 'No se pudo comprobar en Moodle. Puedes volver a intentar.';
  }

  function discoveredFactSummary(mod,record,uncertain=false){
    if(mod==='choice'){
      const choice=record?.choice;
      const facts=record?.evidence?.facts;
      if(!choice&&!facts)return null;
      const availability=discoveredChoiceAvailability[facts?.availability]??'';
      if(uncertain){
        if(choice?.lastConfirmedParticipation==='answered'&&choice.lastConfirmedAt){
          return joinStatus(
            `Última participación registrada (${fmtDiscoveredMoment(choice.lastConfirmedAt)})`,
            availability
          );
        }
        return joinStatus('Participación sin confirmar',availability);
      }
      if(record.historical){
        if(record.attempt.result==='ambiguous'&&choice?.status==='historical_only'&&choice.lastConfirmedAt){
          return joinStatus(
            'Participación sin confirmar actualmente',
            `Última confirmación histórica (${fmtDiscoveredMoment(choice.lastConfirmedAt)})`
          );
        }
        if(choice?.lastConfirmedParticipation==='answered'&&choice.lastConfirmedAt){
          const base=choice.status==='confirmed_current'
            ? `Evidencia histórica (${fmtDiscoveredMoment(choice.lastConfirmedAt)})`
            : `Última confirmación histórica (${fmtDiscoveredMoment(choice.lastConfirmedAt)})`;
          const desc=choice.status==='confirmed_current'
            ? 'Participación confirmada anteriormente según Moodle'
            : 'Participación sin confirmar en la última lectura válida';
          return joinStatus(base,desc,availability);
        }
        if(availability&&record.evidence?.at){
          return joinStatus(`Evidencia histórica (${fmtDiscoveredMoment(record.evidence.at)})`,'Participación sin confirmar',availability);
        }
        return 'Participación sin confirmar';
      }
      if(choice?.status==='confirmed_current'&&choice.currentParticipation==='answered'&&
         choice.lastObservedAt===record.attempt.observedAt&&
         ['confirmed','partial'].includes(choice.provenance?.quality)){
        const primary=facts?.editable==='updatable'
          ? 'Participación confirmada y modificable según Moodle'
          : 'Participación confirmada según Moodle';
        const editNote=facts?.editable==='locked'?'Respuesta no modificable':'';
        return joinStatus(primary,editNote,availability);
      }
      if((choice?.status==='unconfirmed_reopened'||choice?.status==='historical_only')&&choice.lastConfirmedAt){
        return joinStatus(
          'Participación sin confirmar actualmente',
          `Última confirmación histórica (${fmtDiscoveredMoment(choice.lastConfirmedAt)})`,
          availability
        );
      }
      return joinStatus('Participación sin confirmar',availability);
    }
    const facts=record?.evidence?.facts;
    if(!facts)return null;
    let primary='';
    if(mod==='assign'){
      primary=facts.delivery==='submitted'?'Entrega confirmada según Moodle':
        facts.delivery==='not_submitted'?'Sin entrega registrada según Moodle':
        facts.delivery==='not_required'?'Sin entrega online requerida según Moodle':
        'Realización sin confirmar';
    }else if(mod==='quiz'){
      primary=facts.participation==='finished'?'Cuestionario finalizado según Moodle':
        facts.participation==='in_progress'?'Cuestionario en curso según Moodle':
        facts.participation==='no_attempts'?'Cuestionario no iniciado según Moodle':
        'Participación sin confirmar';
      if(record.evidence.previousFinishedAt){
        if(facts.participation==='no_attempts')primary='En esta comprobación Moodle no registra intentos';
        primary=joinStatus(primary,'Intento anterior finalizado según Moodle ('+fmtDiscoveredMoment(record.evidence.previousFinishedAt)+')');
      }
    }else if(mod==='feedback'){
      primary=facts.participation==='answered'?'Encuesta respondida según Moodle':
        facts.participation==='in_progress'?'Encuesta en curso según Moodle':
        facts.participation==='not_answered'?'Encuesta sin responder según Moodle':
        'Participación sin confirmar';
    }
    const partAt=record.evidence.factAt?.participation;
    if(partAt)primary+=` (evidencia histórica del ${fmtDiscoveredMoment(partAt)})`;
    const prefixText=record.historical?`Evidencia histórica (${fmtDiscoveredMoment(record.evidence.at)})`:'';
    return joinStatus(prefixText,primary);
  }

  function discoveredCheckSummary(mod,record,uncertain){
    if(!record)return '';
    const at=fmtDiscoveredMoment(record.attempt.at);
    const checked=`Última comprobación: ${at}`;
    if(mod==='choice')return checked;
    const label=record.attempt.result==='confirmed'?checked:`Último intento: ${at}`;
    const options=mod==='assign'?assignmentOptions:mod==='quiz'?discoveredQuizAvailability:discoveredFeedbackAvailability;
    const availability=options[record.evidence?.facts.availability];
    if(!availability)return label;
    // The catalogue has no automatic refresh. Date the observation even on the last successful read.
    return joinStatus(label,record.historical||uncertain?'Disponibilidad actual sin confirmar':
      `En esa fecha se registró «${availability}»`);
  }

  function discoveredStatusNotice(record,uiState,checking,now,uncertain=false){
    if(checking)return {text:'Comprobando en Moodle…',tone:'info'};
    const immediateUiStatuses=['pending','cancelled','read_failed','storage_failed','invalid_session'];
    const uiNotice=st=>{
      if(!st)return null;
      switch(st.status){
        case 'shared':
          return {text:'Resultado compartido reciente.',tone:'info'};
        case 'waiting': {
          // El clic queda en memoria. Al vencer su plazo vuelve a mandar el intento guardado.
          const globalPause=st.scope==='complementary';
          const until=globalPause?st.retryAt:(record??st.record)?.attempt.retryAt;
          if(Number.isFinite(until)&&until<=now)return null;
          if(globalPause)return {
            text:Number.isFinite(until)
              ? `Moodle pidió esperar antes de volver a comprobar. Disponible desde las ${fmtDiscoveredClock(until)}.`
              : 'Moodle pidió esperar antes de volver a comprobar. Intenta más tarde.',
            tone:'warn'
          };
          return {
            text:Number.isFinite(until)
              ? `Espera activa para esta actividad hasta las ${fmtDiscoveredClock(until)}.`
              : 'Espera activa para esta actividad. Intenta más tarde.',
            tone:'warn'
          };
        }
        case 'session_waiting':
          return {text:'La sesión de Moodle está en pausa temporal. Intenta más tarde.',tone:'warn'};
        case 'read_failed':
          return {text:'No se pudo leer el almacenamiento local para comprobar esta actividad.',tone:'error'};
        case 'storage_failed':
          return {text:'No se pudo guardar el resultado en el almacenamiento local.',tone:'error'};
        case 'pending':
          return {text:'Resultado guardado; pendiente de confirmar cambios locales recientes.',tone:'warn'};
        case 'superseded':
          return {text:'La actividad cambió durante la comprobación. Intenta de nuevo si sigue disponible.',tone:'warn'};
        case 'invalid':
          return {text:'No se pudo completar la comprobación por un cambio temporal o datos incompatibles.',tone:'warn'};
        case 'cancelled':
          return {text:'Comprobación cancelada.',tone:'info'};
        case 'invalid_session':
          return {text:'La sesión cambió o caducó. Recarga el Área personal.',tone:'error'};
        case 'calendar':
          return {text:'Esta actividad ya aparece en el calendario principal.',tone:'info'};
        case 'ineligible':
          return {text:'Esta actividad ya no es elegible para comprobación individual.',tone:'warn'};
        case 'conflict':
          return {text:'Conflicto de curso detectado. No se puede comprobar esta actividad.',tone:'warn'};
        case 'read_only':
          return {text:'Almacenamiento complementario en modo de solo lectura.',tone:'warn'};
        case 'full':
          return {text:'Se alcanzó el límite de comprobaciones complementarias guardadas.',tone:'warn'};
      }
      return null;
    };
    if(uiState&&immediateUiStatuses.includes(uiState.status))return uiNotice(uiState);
    if(uncertain&&record)return {text:'Evidencia previa pendiente de revalidación local.',tone:'warn'};
    const fromUi=uiNotice(uiState);
    if(fromUi&&record?.binding?.mod!=='choice'&&record?.attempt.result==='failure'&&
       record.attempt.code==='REDIRECT'&&['shared','waiting'].includes(uiState.status))
      return {text:'Moodle redirigió la solicitud. '+fromUi.text,tone:'warn'};
    if(fromUi)return fromUi;
    if(!record)return null;
    if(record.attempt.result==='ambiguous')
      return {text:'Moodle no mostró datos suficientes para confirmar el estado.',tone:'warn'};
    if(record.attempt.result==='failure'){
      const base=discoveredFailureMessage(record.attempt.code);
      const wait=record.attempt.retryAt>now?` Espera activa hasta las ${fmtDiscoveredClock(record.attempt.retryAt)}.`:'';
      return {text:base+wait,tone:'error'};
    }
    if(record.attempt.result==='unverified_identity')
      return {text:'No se pudo verificar que la página pertenezca a tu cuenta o actividad.',tone:'error'};
    if(record.attempt.result==='conflict')
      return {text:'Conflicto de curso detectado. No se puede comprobar esta actividad.',tone:'warn'};
    if(record.binding?.mod==='choice'&&!record.historical&&record.choice?.status==='unconfirmed_reopened')
      return {text:'La consulta vuelve a mostrarse abierta sin confirmación individual vigente; no se afirma retirada.',tone:'warn'};
    return null;
  }

  function buildDiscoveredRow(entry,{binding,record,uiState,checking,uncertain,now}){
    const conflict=Boolean(entry.courseConflict||record?.attempt.result==='conflict');
    const positiveConfirmed=Boolean(record&&!uncertain&&record.attempt.result==='confirmed'&&!record.historical&&(
      entry.mod==='choice'
        ? record.choice?.status==='confirmed_current'&&record.choice.currentParticipation==='answered'&&
          record.choice.lastObservedAt===record.attempt.observedAt&&
          ['confirmed','partial'].includes(record.choice.provenance?.quality)
        : ['submitted','finished','answered'].includes(record.evidence?.facts.delivery??record.evidence?.facts.participation)
    ));
    const failedOutcome=Boolean(record&&(record.attempt.result==='failure'||record.attempt.result==='unverified_identity'));
    const li=document.createElement('li');
    li.className='ugr-discovered-item'+
      (conflict?' ugr-discovered-conflict':positiveConfirmed?' ugr-discovered-confirmed':failedOutcome?' ugr-discovered-error':'');
    li.dataset.discoveredId=entry.key;
    if(checking)li.setAttribute('aria-busy','true');
    const badge=document.createElement('span');
    badge.className='ugr-badge ugr-'+entry.mod;
    badge.textContent=DISCOVERED_MODS[entry.mod]??'';
    const main=document.createElement('div');
    main.className='ugr-discovered-main';
    if(entry.actionable&&entry.url){
      const link=document.createElement('a');
      link.className='ugr-discovered-link';
      link.dataset.discoveredUrl=entry.url;
      link.textContent=entry.name;
      link.title='Abrir en Moodle (navegación manual; Revamp no verifica esta actividad automáticamente)';
      link.setAttribute('aria-describedby','ugr-discovered-note');
      main.append(link);
    }else{
      const title=document.createElement('span');
      title.className='ugr-discovered-title';
      title.textContent=entry.name;
      main.append(title);
    }
    if(entry.courseName){
      const courseEl=document.createElement('div');
      courseEl.className='ugr-course';
      courseEl.textContent=entry.courseName;
      main.append(courseEl);
    }
    const meta=document.createElement('div');
    meta.className='ugr-discovered-meta';
    const provenance=entry.courseConflict
      ? 'Conflicto de curso · Enlace deshabilitado'
      : record?.attempt.result==='conflict'
        ? 'Conflicto de curso detectado'
        : (entry.courseConfirmed||record?.attempt.courseConfirmed||record?.evidence?.courseConfirmed)
          ? 'Curso confirmado'
          : 'Pertenencia provisional al curso';
    const factLine=discoveredFactSummary(entry.mod,record,uncertain);
    const lastCheck=discoveredCheckSummary(entry.mod,record,uncertain);
    if(record){
      meta.textContent=joinStatus(uncertain?'Pendiente de revalidación':'',factLine||'Sin evidencia confirmada',provenance,lastCheck);
    }else{
      meta.textContent=`Sin verificar · ${provenance}`;
    }
    main.append(meta);
    const notice=discoveredStatusNotice(record,uiState,checking,now,uncertain);
    if(notice){
      const statusEl=document.createElement('div');
      statusEl.className='ugr-discovered-status'+(notice.tone!=='info'?' ugr-discovered-status-'+notice.tone:'');
      statusEl.dataset.discoveredStatus='';
      statusEl.textContent=notice.text;
      main.append(statusEl);
    }
    const when=document.createElement('div');
    when.className='ugr-discovered-when';
    const dates=record?.attempt.dates??record?.evidence?.facts.dates;
    if(dates&&(dates.openAt||dates.dueAt||dates.closeAt)){
      const lines=[];
      if(dates.openAt)lines.push(['Abre: ',fmtDate(dates.openAt/1000)]);
      if(dates.dueAt)lines.push(['Vence: ',fmtDate(dates.dueAt/1000)]);
      if(dates.closeAt)lines.push(['Cierre: ',fmtDate(dates.closeAt/1000)]);
      lines.forEach(([prefixLabel,formatted],idx)=>{
        const dateEl=document.createElement('div');
        dateEl.className=idx===0?'ugr-discovered-due':'ugr-discovered-date';
        dateEl.textContent=prefixLabel+formatted;
        when.append(dateEl);
      });
    }else{
      const dueNote=document.createElement('div');
      dueNote.className='ugr-discovered-due';
      dueNote.textContent=entry.mod==='choice'?'Fechas sin confirmar':'Fecha límite sin confirmar';
      when.append(dueNote);
    }
    const grade=record?.evidence?.facts.grade;
    if(grade){
      const gradeEl=document.createElement('div');
      gradeEl.className='ugr-grade ugr-discovered-grade';
      const historicalGrade=Boolean(record.historical||grade.at<record.evidence.at);
      gradeEl.textContent=uncertain
        ? `Última calificación registrada: ${grade.value} (${fmtDiscoveredMoment(grade.at)})`
        : historicalGrade
          ? `Calificación histórica: ${grade.value} (${fmtDiscoveredMoment(grade.at)})`
          : `Calificación confirmada: ${grade.value}`;
      when.append(gradeEl);
    }
    const actions=document.createElement('div');
    actions.className='ugr-discovered-actions';
    const canCheck=Boolean(entry.actionable&&!conflict&&binding);
    if(canCheck){
      if(checking){
        const busy=document.createElement('span');
        busy.className='ugr-discovered-checking';
        const spin=document.createElement('span');
        spin.className='ugr-discovered-spinner';
        spin.setAttribute('aria-hidden','true');
        spin.textContent='⟳';
        busy.append(spin,' Comprobando…');
        const cancelBtn=document.createElement('button');
        cancelBtn.type='button';
        cancelBtn.className='ugr-discovered-btn ugr-discovered-cancel';
        cancelBtn.dataset.discoveredCancel=entry.key;
        cancelBtn.setAttribute('aria-label',`Cancelar comprobación de ${entry.name}`);
        cancelBtn.textContent='Cancelar';
        actions.append(busy,cancelBtn);
      }else{
        const verifyBtn=document.createElement('button');
        verifyBtn.type='button';
        verifyBtn.className='ugr-discovered-btn';
        verifyBtn.dataset.discoveredVerify=entry.key;
        verifyBtn.title='Comprobar esta actividad en Moodle';
        verifyBtn.setAttribute('aria-label',`Comprobar ${entry.name}`);
        const icon=document.createElement('span');
        icon.setAttribute('aria-hidden','true');
        icon.textContent='⟳';
        verifyBtn.append(icon,' Comprobar');
        actions.append(verifyBtn);
      }
    }
    li.append(badge,main,when,actions);
    return li;
  }

  function updateDiscoveredActions(){
    const catalogPending=storagePending();
    const pending=catalogPending||evidenceVisuallyUncertain();
    const message=catalogPending
      ? 'Hay cambios locales pendientes de comprobar. Los enlaces están en pausa. Usa el botón de la sección para volver a intentar.'
      : 'Hay cambios locales en la evidencia complementaria pendientes de comprobar. Los enlaces y comprobaciones están en pausa. Usa el botón de la sección para volver a intentar.';
    if(discoveredAvailability.textContent!==message)discoveredAvailability.textContent=message;
    discoveredAvailability.hidden=!pending||discoveredSection.hidden;
    for(const node of discoveredNodes.values()){
      const link=node.querySelector('[data-discovered-url]');
      if(link){
        if(pending&&!link.hasAttribute('aria-disabled')){
          link.removeAttribute('href');
          link.setAttribute('aria-disabled','true');
          link.tabIndex=-1;
        }else if(!pending&&!link.hasAttribute('href')){
          link.setAttribute('href',link.dataset.discoveredUrl);
          link.removeAttribute('aria-disabled');
          link.removeAttribute('tabindex');
        }
      }
      const btn=node.querySelector('[data-discovered-verify]');
      if(btn)btn.disabled=pending;
    }
  }

  function startDiscoveredVerification(id){
    if(stopped||!sessionIsCurrent()||storagePending()||evidenceVisuallyUncertain()||discoveredUiChecks.has(id))return;
    const now=Date.now();
    const {known}=calendarSnapshotMeta();
    if(known.has(id))return;
    const binding=C.discoveredBinding(discoveredCatalog.items[id],ORIGIN,now);
    if(!binding)return;
    const controller=new AbortController();
    discoveredUiChecks.set(id,{controller,binding});
    discoveredUiState.delete(id);
    renderDiscovered();
    void (async()=>{
      let res;
      try{
        res=await verifyDiscoveredActivity(id,{signal:controller.signal});
      }catch{
        res={status:'failure'};
      }finally{
        if(discoveredUiChecks.get(id)?.controller===controller)discoveredUiChecks.delete(id);
      }
      if(stopped||!sessionIsCurrent())return;
      const doneAt=Date.now();
      const latestKnown=calendarSnapshotMeta().known;
      const currentBinding=C.discoveredBinding(discoveredCatalog.items[id],ORIGIN,doneAt);
      const stateSeq=++storageSeq;
      if(res?.status==='calendar'||latestKnown.has(id)){
        discoveredUiState.delete(id);
      }else if(res?.record&&currentBinding&&C.sameDiscoveredBinding(res.record.binding,currentBinding)){
        discoveredUiState.set(id,{status:res.status,record:res.record,scope:res.scope,retryAt:res.retryAt,binding:currentBinding,at:doneAt,seq:stateSeq});
      }else if(currentBinding&&C.sameDiscoveredBinding(binding,currentBinding)){
        discoveredUiState.set(id,{status:res?.status??'failure',scope:res?.scope,retryAt:res?.retryAt,binding:currentBinding,at:doneAt,seq:stateSeq});
      }else{
        discoveredUiState.delete(id);
      }
      renderDiscovered();
      if(anyStoragePending()||['confirmed','ambiguous','failure','unverified_identity','shared','conflict','calendar','ineligible','superseded','pending'].includes(res?.status)){
        discoveredEvidenceViewInvalidated=Math.max(discoveredEvidenceViewInvalidated,++storageSeq);
        reconcileStorage(true);
      }
    })();
  }

  function isVisibleFocusable(el){
    if(!el||!el.isConnected||el.disabled||el.hidden)return false;
    if(el.closest('[hidden], [inert]'))return false;
    const style=getComputedStyle(el);
    if(style.display==='none'||style.visibility==='hidden')return false;
    return el.getClientRects().length>0;
  }

  function pickDiscoveredFallbackFocus(){
    const candidates=[
      ...(preferences.mode==='tabs'?[ui('[data-tab][aria-selected="true"]:not([hidden])')]:[]),
      ul,
      ui('.ugr-empty [data-clear-date]:not([hidden])'),
      ui('.ugr-empty [data-reset-types]:not([hidden])'),
      ui('.ugr-empty [data-reset-categories]:not([hidden])'),
      courseSelect,
      ui('[data-personalize]')
    ];
    return candidates.find(isVisibleFocusable)||null;
  }

  function renderDiscoveredFilters(baseItems){
    if(!discoveredFilters)return false;
    const hasChoice=baseItems.some(item=>item.mod==='choice');
    if(!hasChoice){
      discoveredTypeFilter='all';
      if(!discoveredFilters.hidden||discoveredFilters.childElementCount||discoveredFilters.dataset.signature){
        discoveredFilters.hidden=true;discoveredFilters.textContent='';discoveredFilters.dataset.signature='';
      }
      return false;
    }
    const counts=new Map();
    for(const item of baseItems)counts.set(item.mod,(counts.get(item.mod)||0)+1);
    if(discoveredTypeFilter!=='all'&&!counts.has(discoveredTypeFilter))discoveredTypeFilter='all';
    const buttons=DISCOVERED_TYPE_FILTERS.filter(([id])=>id==='all'||counts.has(id));
    const sig=buttons.map(([id])=>`${id}:${id==='all'?baseItems.length:counts.get(id)}`).join('|');
    const domButtons=[...discoveredFilters.querySelectorAll('[data-discovered-filter]')];
    const domMatches=discoveredFilters.dataset.signature===sig&&
      domButtons.length===buttons.length&&
      domButtons.every((btn,i)=>btn.dataset.discoveredFilter===buttons[i][0]);
    if(!domMatches){
      const focusedFilter=discoveredFilters.contains(document.activeElement)?document.activeElement?.dataset?.discoveredFilter:null;
      discoveredFilters.textContent='';
      for(const [id,label] of buttons){
        const btn=document.createElement('button');
        btn.type='button';
        btn.className='ugr-discovered-filter';
        btn.dataset.discoveredFilter=id;
        btn.setAttribute('aria-pressed',String(discoveredTypeFilter===id));
        const n=id==='all'?baseItems.length:counts.get(id);
        btn.textContent=`${label} (${n})`;
        discoveredFilters.append(btn);
      }
      discoveredFilters.dataset.signature=sig;
      if(focusedFilter){
        const match=discoveredFilters.querySelector(`[data-discovered-filter="${focusedFilter}"]`)??discoveredFilters.querySelector('[data-discovered-filter="all"]');
        match?.focus({preventScroll:true});
      }
    }else{
      for(const btn of domButtons){
        const pressed=String(discoveredTypeFilter===btn.dataset.discoveredFilter);
        if(btn.getAttribute('aria-pressed')!==pressed)btn.setAttribute('aria-pressed',pressed);
      }
    }
    discoveredFilters.hidden=false;
    return true;
  }

  function renderDiscovered(activeCourse,activeBounds){
    if(activeCourse===undefined&&refreshDateFormats())return render();
    const now=Date.now();
    renderDiscoveredRows(activeCourse,activeBounds,now);
    if(ui('#ugr-diagnostic').open)writeDiagnostic(now);
  }
  function renderDiscoveredRows(activeCourse,activeBounds,now){
    if(!discoveredSection)return;
    if(stopped||!session.userId){
      discoveredExpanded=false;
      discoveredTypeFilter='all';
      clearDiscoveredView();
      return;
    }
    const {known,courseNames}=calendarSnapshotMeta();
    const course=activeCourse!==undefined
      ? activeCourse
      : (state.items.some(i=>String(i.courseId)===preferences.course)?preferences.course:'all');
    const bounds=activeBounds!==undefined?activeBounds:C.dateBounds(preferences.dateRange);
    const allAcademicTypesSelected=C.presentation().activityTypes.every(t=>preferences.activityTypes.includes(t));
    const baseActivityTypes=allAcademicTypesSelected?[...C.discoveredMods]:preferences.activityTypes;
    const baseProjection=C.projectDiscovered(discoveredCatalog,{
      origin:ORIGIN,
      knownCalendarKeys:known,
      courseNames,
      course,
      activityTypes:baseActivityTypes,
      dateBounds:bounds
    });
    if(!baseProjection.items.length){
      discoveredTypeFilter='all';
      const restoreFocus=discoveredSection.contains(document.activeElement);
      clearDiscoveredView();
      if(restoreFocus){
        pickDiscoveredFallbackFocus()?.focus({preventScroll:true});
      }
      return;
    }
    const hasChoice=baseProjection.items.some(item=>item.mod==='choice');
    if(!hasChoice)discoveredTypeFilter='all';
    else if(discoveredTypeFilter!=='all'&&!baseProjection.items.some(item=>item.mod===discoveredTypeFilter))discoveredTypeFilter='all';
    const projection=discoveredTypeFilter==='all'
      ? baseProjection
      : C.projectDiscovered(discoveredCatalog,{
          origin:ORIGIN,
          knownCalendarKeys:known,
          courseNames,
          course,
          activityTypes:[discoveredTypeFilter],
          dateBounds:bounds
        });
    discoveredSection.hidden=false;
    const countText=String(projection.items.length);
    if(discoveredCount.textContent!==countText)discoveredCount.textContent=countText;
    const expandedStr=String(discoveredExpanded);
    if(discoveredToggle.getAttribute('aria-expanded')!==expandedStr)discoveredToggle.setAttribute('aria-expanded',expandedStr);
    discoveredBody.hidden=!discoveredExpanded;
    if(!discoveredExpanded){
      updateDiscoveredActions();
      if(discoveredNodes.size||discoveredList.childElementCount){
        discoveredList.textContent='';
        discoveredNodes.clear();
      }
      return;
    }
    renderDiscoveredFilters(baseProjection.items);
    const pauseDeferred=Boolean(discoveredEvidence.deferred.pause429||(discoveredPause&&discoveredPause.at>now));
    const pauseUntil=Math.max(discoveredPause?.retryAt??0,discoveredEvidence.eligible.pause429?.retryAt??0);
    const pauseActive=pauseDeferred||pauseUntil>now;
    if(discoveredPauseBanner){
      if(pauseActive){
        const pauseText=pauseDeferred
          ? 'Moodle pidió esperar antes de volver a comprobar actividades adicionales. Intenta más tarde.'
          : `Moodle pidió esperar antes de volver a comprobar actividades adicionales. Disponible desde las ${fmtDiscoveredClock(pauseUntil)}.`;
        if(discoveredPauseBanner.textContent!==pauseText)discoveredPauseBanner.textContent=pauseText;
        discoveredPauseBanner.hidden=false;
      }else{
        if(discoveredPauseBanner.textContent)discoveredPauseBanner.textContent='';
        discoveredPauseBanner.hidden=true;
      }
    }
    const activeEl=document.activeElement;
    const focusedRow=activeEl&&discoveredList.contains(activeEl)?activeEl.closest('li[data-discovered-id]'):null;
    const focusedId=focusedRow?.dataset.discoveredId??null;
    const focusedKind=activeEl?.matches('[data-discovered-verify]')?'verify':
      activeEl?.matches('[data-discovered-cancel]')?'cancel':
      activeEl?.matches('a.ugr-discovered-link')?'link':null;
    const scrollTop=discoveredList.scrollTop;
    const wanted=new Set(projection.items.map(entry=>entry.key));
    for(const [id,node] of discoveredNodes){
      if(!wanted.has(id)){node.remove();discoveredNodes.delete(id);}
    }
    for(const id of [...discoveredUiState.keys()]){
      if(known.has(id)||!Object.hasOwn(discoveredCatalog.items,id))discoveredUiState.delete(id);
    }
    const uncertain=evidenceVisuallyUncertain();
    projection.items.forEach((entry,index)=>{
      const binding=C.discoveredBinding(discoveredCatalog.items[entry.key],ORIGIN,now);
      const persistedRecord=binding?C.projectDiscoveredEvidence(discoveredEvidence.persisted,binding,known,now):null;
      const rawUi=discoveredUiState.get(entry.key);
      const uiState=rawUi&&binding&&C.sameDiscoveredBinding(rawUi.binding,binding)?rawUi:null;
      if(rawUi&&!uiState)discoveredUiState.delete(entry.key);
      const uiRecord=uiState?.record&&binding&&C.sameDiscoveredBinding(uiState.record.binding,binding)&&
        uiState.record.attempt.at<=now&&uiState.record.attempt.observedAt<=now?uiState.record:null;
      const record=uiRecord&&(!persistedRecord||uiRecord.attempt.observedAt>=persistedRecord.attempt.observedAt)?uiRecord:persistedRecord;
      const checking=discoveredUiChecks.has(entry.key);
      const retryActive=Boolean(record?.attempt.retryAt>now);
      const uiRetryActive=Boolean(uiState?.retryAt>now);
      const sig=JSON.stringify([
        entry.mod,entry.name,entry.url,entry.actionable,entry.courseName,entry.courseConfirmed,entry.courseConflict,
        Boolean(binding),checking,uncertain,retryActive,uiRetryActive,
        uiState?{s:uiState.status,sc:uiState.scope,r:uiState.retryAt}:null,
        record?{a:record.attempt,e:record.evidence,c:record.choice,h:record.historical}:null
      ]);
      let node=discoveredNodes.get(entry.key);
      if(!node||node.dataset.signature!==sig){
        const fresh=buildDiscoveredRow(entry,{binding,record,uiState,checking,uncertain,now});
        fresh.dataset.signature=sig;
        if(node)node.replaceWith(fresh);
        discoveredNodes.set(entry.key,fresh);
        node=fresh;
      }
      if(discoveredList.children[index]!==node)discoveredList.insertBefore(node,discoveredList.children[index]||null);
    });
    updateDiscoveredActions();
    discoveredList.scrollTop=scrollTop;
    if(focusedId&&!discoveredList.contains(document.activeElement)){
      const firstFocusable=(root,selectors)=>{
        if(!root)return null;
        for(const sel of selectors){
          const el=root.querySelector(sel);
          if(el&&isVisibleFocusable(el))return el;
        }
        return null;
      };
      const row=discoveredNodes.get(focusedId);
      const fallback=isVisibleFocusable(discoveredToggle)?discoveredToggle:pickDiscoveredFallbackFocus();
      const target=focusedKind==='verify'
        ? (firstFocusable(row,['[data-discovered-cancel]','[data-discovered-verify]','a'])||fallback)
        : focusedKind==='cancel'
          ? (firstFocusable(row,['[data-discovered-verify]','[data-discovered-cancel]','a'])||fallback)
          : (firstFocusable(row,['a','[data-discovered-verify]','[data-discovered-cancel]'])||fallback);
      target?.focus({preventScroll:true});
    }
  }

  function computeAcademicChoiceSummary(){
    if(!isAcademicChoiceEnabled()||stopped||!session.userId||choiceAcademicNeedsRead())return null;
    const now=Date.now();
    const currentInspected=C.inspectChoiceAcademicState(choiceAcademicState.persisted,ORIGIN,session.userId,now);
    const currentCal=consolidateEligibleChoice(currentInspected,now);
    let confirmedCurrent=0, historicalOnly=0, unconfirmedReopened=0, unknown=0, failures=0, archived=0;
    for(const calItem of currentCal.items){
      const proj=C.projectChoiceAcademicRecord(currentInspected,calItem,now);
      if(!proj)continue;
      if(proj.lastAttemptFailed&&!proj.identityMismatch&&!proj.fromIdentityHistory&&!proj.bindingInvalidated)failures++;
      if(proj.confirmedCurrent)confirmedCurrent++;
      else if(proj.status==='unconfirmed_reopened')unconfirmedReopened++;
      else if(proj.historicalOnly)historicalOnly++;
      else unknown++;
      const resolved=C.resolveChoiceAcademicRecord(currentInspected,calItem,now);
      const dec=C.choiceVerificationDecision({
        item:calItem,
        record:resolved.record,
        mode:'normal',
        now,
        fromIdentityHistory:resolved.fromIdentityHistory,
        bindingInvalidated:resolved.bindingInvalidated
      });
      if(dec.decision==='archive')archived++;
    }
    return {
      enabled:true,
      autoVerify:isAcademicChoiceAutoVerifyEnabled(currentInspected),
      activeCount:currentCal.activeKeys.size,
      retiredCount:currentCal.retiredKeys.size,
      outOfWindowCount:currentCal.outOfWindowKeys.size,
      uncertainMonths:currentCal.uncertainMonthKeys.size,
      capacityOmittedEvents:currentCal.capacityOmittedTotal,
      hasCapacityUncertainty:currentCal.hasCapacityUncertainty,
      deferredMonths:Object.keys(currentInspected.deferred.months).length,
      confirmedCurrent,historicalOnly,unconfirmedReopened,unknown,failures,archived,
      reverifyRound:C.computeChoiceReverifySummary(currentCal.items,currentInspected,now,{
        pause:activeChoicePause(now,currentInspected,discoveredEvidence)
      })
    };
  }
  function writeDiagnostic(now=Date.now()){
    const discoveredChoiceSummary=computeDiscoveredChoiceSummary(now);
    const academicChoiceSummary=computeAcademicChoiceSummary();
    ui('#ugr-diagnostics').textContent=JSON.stringify({
      ...diagnosticData,lastRun,discovered:discoveredSummary,
      ...(discoveredChoiceSummary?{discoveredChoice:discoveredChoiceSummary}:{}),
      ...(academicChoiceSummary?{academicChoice:academicChoiceSummary}:{}),
      ...(state.loading&&!stopped&&observation?{inProgress:{session:observation.session,transport:observation.transport,activityAttempts:observation.attempts,failedAttempts:observation.failedAttempts}}:{})
    },null,2);
  }
  function schedule(){if(!renderTimer) renderTimer=setTimeout(()=>{renderTimer=null;render();},100);}
  // Only for an empty view. Each suggestion relaxes one filter, keeping the
  // selected categories and the other filters. Counts precede the row limit.
  function emptyFilterMessage(rows,selected,course,bounds){
    const types=preferences.activityTypes, allTypes=C.presentation().activityTypes;
    const byCourse=course!=='all', byType=types.length!==allTypes.length;
    const fallback='Nada por aquí.';
    if(!byCourse&&!byType&&!bounds)return fallback;
    const allRows=byCourse?visible('all'):rows;
    const suggestions=[];
    function suggest(label,source,mods,dates){
      const n=C.presentationList(C.filterPresentationRows(source,mods,dates),selected).length;
      if(n)suggestions.push(label+' hay '+n+(n===1?' coincidencia.':' coincidencias.'));
    }
    if(byCourse)suggest('Con «Todos los cursos»',allRows,types,bounds);
    if(byType)suggest('Con todos los tipos',rows,allTypes,bounds);
    if(bounds)suggest(suggestions.length?'Al limpiar Fecha':'No hay actividades en el rango de fechas seleccionado. Al limpiar Fecha',rows,types,null);
    if(suggestions.length)return suggestions.join(' ');
    const filters=[byCourse&&'Curso',byType&&'Tipos de actividad',bounds&&'Fecha'].filter(Boolean);
    if(filters.length<2)return fallback;
    const total=C.presentationList(C.filterPresentationRows(allRows,allTypes,null),selected).length;
    if(!total)return fallback;
    const last=filters.pop();
    return 'Hay '+total+(total===1?' actividad':' actividades')+' antes de filtrar. Revisa en conjunto '+filters.join(', ')+' y '+last+'.';
  }

  function render(){
    // Esta vista ya incorpora los cambios agrupados por schedule().
    if(renderTimer){clearTimeout(renderTimer);renderTimer=null;}
    refreshDateFormats();
    metrics.renders++;
    const hadTabFocus=categoryTabs.contains(document.activeElement);
    displayPreferences();
    const courses=[...new Map(state.items.map(i=>[String(i.courseId),i.course])).entries()];
    const course=courses.some(([id])=>id===preferences.course)?preferences.course:'all';
    const signature=JSON.stringify(courses);
    if(signature!==courseSignature){courseSelect.innerHTML='<option value="all">Todos los cursos</option>'+courses.map(([id,n])=>`<option value="${esc(id)}">${esc(n)}</option>`).join('');courseSignature=signature;}
    courseSelect.value=course;
    const custom=preferences.mode==='custom';
    if(!custom&&!preferences.visibleTabs.includes(state.tab))state.tab=preferences.visibleTabs[0]??'proximas';
    const selected=custom?preferences.categories:preferences.visibleTabs.includes(state.tab)?[state.tab]:[];
    const rows=visible(course), bounds=C.dateBounds(preferences.dateRange);
    const filteredRows=C.filterPresentationRows(rows,preferences.activityTypes,bounds);
    // Only lift the row cap for this view. Keep the saved preference and the usual ordering.
    const scope=preferences.limit===null?null:JSON.stringify([course,preferences.mode,selected,
      preferences.activityTypes,bounds,preferences.termFocus,preferences.secondTermStart,preferences.limit]);
    if(scope!==listScope||stopped)expandedList=false;
    listScope=scope;
    const view=C.termPresentation(filteredRows,selected,expandedList?{...preferences,limit:null}:preferences), list=view.list;
    for(const button of panel.querySelectorAll('[data-refresh], [data-reverify-all]'))
      button.disabled=(state.loading&&runningMode!=='periodic')||stopped||!session.userId;
    const hideCancel=runningMode!=='all'||stopped||cancelled;
    if(cancelButton.hidden!==hideCancel){
      const restoreFocus=hideCancel&&document.activeElement===cancelButton;
      cancelButton.hidden=hideCancel;
      if(restoreFocus)ui('[data-personalize]').focus({preventScroll:true});
    }
    const progressNote=ui('.ugr-note');
    if(progressNote.textContent!==state.progress)progressNote.textContent=state.progress;
    const countsByTab=Object.fromEntries(TABS.map(t=>[t.id,0]));
    for(const {b,awaitingConfirmation} of filteredRows)for(const t of TABS)
      if(C.matchesCategory(t.id,b,awaitingConfirmation))countsByTab[t.id]++;
    let activeTab;
    for(const t of TABS){
      const button=ui(`[data-tab="${t.id}"]`);
      button.hidden=!preferences.visibleTabs.includes(t.id);
      const active=!custom&&!button.hidden&&t.id===state.tab;
      if(active)activeTab=button;
      button.tabIndex=active?0:-1;
      button.classList.toggle('active',active);
      button.setAttribute('aria-selected',String(active));
      button.querySelector('span').textContent=countsByTab[t.id];
    }
    if(activeTab){
      listBody.setAttribute('role','tabpanel');
      listBody.setAttribute('aria-labelledby',activeTab.id);
    }else{
      listBody.removeAttribute('role');
      listBody.removeAttribute('aria-labelledby');
    }
    // The list itself is focusable whenever it has rows.
    if(activeTab&&!list.length&&!stopped){
      listBody.setAttribute('tabindex','0');
      listBody.setAttribute('aria-describedby','ugr-empty-message');
    }else{
      listBody.removeAttribute('tabindex');
      listBody.removeAttribute('aria-describedby');
    }
    const recovery=failureStates();
    const rowStart=performance.now();
    const scrollTop=ul.scrollTop, wanted=new Set(list.map(key));
    const focused=document.activeElement, focusId=focused?.dataset?.reverify;
    const keepFocus=focusId&&nodes.get(focusId)?.querySelector('[data-reverify]')===focused;
    for(const [id,n] of nodes) if(!wanted.has(id)){n.remove();nodes.delete(id);}
    list.forEach((it,index)=>{
      const id=key(it), html=itemHtml(it,recovery[id],index,retryLabel(it,recovery[id]));let n=nodes.get(id);
      if(!n || n.dataset.signature!==html){const template=document.createElement('template');template.innerHTML=html;const fresh=template.content.firstElementChild;fresh.dataset.id=id;fresh.dataset.signature=html;if(n)n.replaceWith(fresh);nodes.set(id,fresh);n=fresh;}
      if(ul.children[index]!==n) ul.insertBefore(n,ul.children[index]||null);
    });
    elapsed('rows',rowStart);
    if(keepFocus&&document.activeElement!==focused)
      nodes.get(focusId)?.querySelector('[data-reverify]')?.focus({preventScroll:true});
    ul.scrollTop=scrollTop;
    ul.hidden=!list.length;
    const empty=ui('.ugr-empty'), noCategories=!selected.length, noTypes=!preferences.activityTypes.length;
    empty.hidden=!!list.length;
    empty.querySelector('[data-reset-categories]').hidden=!noCategories;
    empty.querySelector('[data-reset-types]').hidden=!noTypes;
    empty.querySelector('[data-clear-date]').hidden=!bounds||noTypes||noCategories;
    const message=ui('[data-empty-message]');
    const hint=list.length||stopped?'':noTypes?'Selecciona al menos un tipo de actividad para ver resultados':
      noCategories?'Selecciona al menos una categoría para ver actividades.':state.loading?'Cargando…':
      emptyFilterMessage(rows,selected,course,bounds);
    if(message.textContent!==hint)message.textContent=hint;
    const listInfo=ui('[data-list-info]');
    const listToggle=ui('[data-list-toggle]');
    const canExpand=!stopped&&preferences.limit!==null&&view.total>preferences.limit;
    if(!canExpand)expandedList=false;
    if(!canExpand&&document.activeElement===listToggle)ui('[data-personalize]').focus({preventScroll:true});
    listToggle.hidden=!canExpand;
    listToggle.setAttribute('aria-expanded',String(expandedList));
    const toggleLabel=expandedList?'Volver a '+preferences.limit:'Mostrar todas';
    if(listToggle.textContent!==toggleLabel)listToggle.textContent=toggleLabel;
    listToggle.title=expandedList?'Volver al límite guardado en Personalizar.':
      'Mostrar las actividades que coinciden con los filtros y conservar el orden del parcial.';
    let info=`Mostrando ${list.length} de ${view.total} actividades`;
    if(preferences.termFocus!=='all'){
      info+=` · Enfoque · ${termLabel(preferences.termFocus)} · Del otro tramo: ${view.outside}`;
      if(selected.includes('atrasadas')||view.overdueOutside)info+=` · Atrasadas del otro tramo: ${view.overdueOutside}`;
      if(view.hiddenPending)info+=` · Pendientes fuera de las filas visibles: ${view.hiddenPending}. Usa «Mostrar todas» sin quitar los filtros o elige «Sin límite» en Personalizar.`;
    }
    if(listInfo.textContent!==info)listInfo.textContent=info;
    const calendar=calendarStatus(recovery);
    const quiet=!state.loading&&!stopped&&Object.values(recovery).includes('deferred');
    const coverageNode=ui('[data-coverage-summary]');
    const coverageText=joinStatus(coverageSummary(),quiet&&deferredGuide(recovery,filteredRows,list),quiet&&calendar.deferred);
    if(coverageNode.textContent!==coverageText)coverageNode.textContent=coverageText;
    const activeFilters=ui('[data-active-filters]');
    activeFilters.hidden=!custom||noCategories;
    const filterLabels=custom?TABS.filter(t=>selected.includes(t.id)).map(t=>t.label).join(' · '):'';
    if(activeFilters.textContent!==filterLabels)activeFilters.textContent=filterLabels;
    if(hadTabFocus&&!stopped&&document.activeElement!==activeTab)
      (activeTab||ui('[data-quick-filter="categories"]')).focus();
    panel.dataset.metrics=JSON.stringify(metrics);
    const records=[], historicalForumFailures=[], activityAlerts=new Set();
    const diagnosticNow=Date.now();
    const ageMinutes=t=>Math.floor((diagnosticNow-t)/60000);
    let sessionFailure;
    for(const [k,f] of Object.entries(failures)){
      const record={stage:failureStage(k),module:k.split(':')[0],code:f.code,attempts:f.attempts,details:f.details};
      if(record.module!=='forum'&&actionable(recovery[k])){
        if(record.stage==='session'||['SESSION_EXPIRED','ACCOUNT_CHANGED','IDENTITY_MISSING','IDENTITY_CONFLICT'].includes(f.code))
          sessionFailure??=record;
        else if(record.stage==='activity')activityAlerts.add(k);
      }
      if(record.module==='forum'){historicalForumFailures.push(record);continue;}
      // Las fechas, los nombres de mes y las claves se quedan en la interfaz local.
      if(f.t>0&&f.t<=diagnosticNow)record.failedAgeMinutes=ageMinutes(f.t);
      if(record.stage==='calendar'){
        const m=months(diagnosticNow).find(m=>'calendar:'+m.key===k);
        const copy=m&&calendarCopy(m,diagnosticNow);
        record.calendarCopy=!m?'outside':copy.invalid?'unconfirmed':!copy.verified?'missing':copy.fresh?'fresh':'expired';
        if(copy?.verified)record.lastValidAgeMinutes=ageMinutes(copy.verified);
      }
      records.push({...record,recovery:recovery[k],...(record.stage==='activity'?{recoveryFailed:f.recoveryFailed===true}:{}),
        ...(state.store.manual[k]!==undefined?{manualOverride:true}:{}),retryInMinutes:retryMinutes(k,f,diagnosticNow)});
    }
    // completed.gradedWithoutSubmission stays at 0 temporarily for diagnostic compatibility (deprecated in P1e-B).
    const effective={manualPending:0,unknown:0,persistentActivityFailures:0,gradedWithoutSubmission:0,completed:{automatic:0,manual:0,historical:0,historicalUnknown:0,staleAutomatic:0,gradedWithoutSubmission:0}};
    let attention=0,overlap=false;
    for(const {it,b} of rows){
      const status=completion(it);
      if(it.mod==='forum'&&!status.done&&state.store.manual[key(it)]!=='no')effective.manualPending++;
      if(b==='desconocidas'){
        effective.unknown++;
      }
      if(evaluationGrade(it)&&state.store.auto[key(it)]?.source==='moodle'&&!noOnlineSubmission(it))effective.gradedWithoutSubmission++;
      if(it.mod!=='forum'&&failures[key(it)]?.recoveryFailed)effective.persistentActivityFailures++;
      if(actionable(recovery[key(it)])){
        attention++;
        if(b==='desconocidas'||staleDelivered(it))overlap=true;
      }
      if(b==='entregadas'){
        const category=staleDelivered(it)?'staleAutomatic':status.source==='historical_unknown'?'historicalUnknown':status.source==='moodle'||status.source==='heuristic'?'automatic':status.source;
        effective.completed[category]++;
      }
    }
    panel.querySelector('[data-state-summary]').textContent=`${course==='all'?'Todos los cursos':'Curso seleccionado'} antes de los demás filtros · ${effective.unknown} sin verificar · ${effective.completed.staleAutomatic} por volver a comprobar · ${attention} requieren atención · ${effective.manualPending} foros por confirmar.${overlap?' Los recuentos de una misma actividad pueden coincidir.':''}`;
    const counts={};for(const f of records)counts[f.code]=(counts[f.code]||0)+1;
    const activeSummary=records.length?'Fallos activos en todos los cursos · '+Object.entries(counts).map(([code,n])=>`${C.ERROR_LABELS[code]}: ${n}`).join(' · '):'Sin fallos activos.';
    const retryNote=records.some(f=>f.retryInMinutes===0)?' Una espera de 0 min indica que el plazo terminó. No confirma un nuevo intento.':'';
    const noAttempts=records.some(f=>f.stage==='activity')&&lastRun.initialChecked===0
      ?' No se comprobaron actividades en este ciclo. Una comprobación pendiente no significa que falte entregar la actividad.':'';
    const sessionNotice=sessionFailure&&(connectionMessages[sessionFailure.code]||'No se pudo comprobar la sesión. Vuelve al Área personal y pulsa Actualizar.');
    displayStatus([state.error||sessionNotice,activityNotice(activityAlerts,filteredRows,list),calendar.notice].filter(Boolean).join(' '));
    const closeNote=lastRun.unknownClose>0
      ? ' El recuento de cierres sin confirmar (unknownClose) puede incluir tareas con fecha de entrega. No indica cuántas actividades están pendientes.'
      : '';
    panel.querySelector('[data-diagnostic-summary]').textContent=`${activeSummary} · ${historicalForumFailures.length} fallos históricos de foro conservados.${cycleSummary(lastRun)}${calendar.detail}${noAttempts}${retryNote}${closeNote}`;
    diagnosticData={version:VERSION,detectorRevision:"quiz-opening-ug-header-3",lastRun,
      autoRefreshEnabled:preferences.autoRefreshMinutes>0,autoRefreshIntervalMinutes:preferences.autoRefreshMinutes,
      lastPeriodicRun:lastPeriodicRun||null,nextPeriodicRun,lastPeriodicResult,
      effective,activeFailures:records,historicalForumFailures,recentIncidents:incidents};
    renderDiscovered(course,bounds);
    displayDiagnosticDates();
  }
  const manualSaveError='No se pudo guardar el estado manual.';
  let failedManualId;
  async function changeManual(id, participation, fromSelector=false){
    try{
      assertSession();
      await navigator.locks.request(lockName,async()=>{
        await readCache();
        const it=state.items.find(item=>key(item)===id);
        if(!it||!Object.hasOwn(manualLabels,it.mod))return;
        if(fromSelector&&!showManualChoice(it)){render();return;}
        if(!participation&&state.store.manual[id]===undefined)return;
        if(participation&&confirmed(it)){
          render();
          const select=nodes.get(id)?.querySelector('[data-manual-choice]');
          if(select)select.value=choiceValue(state.store.manual[id]);
          return;
        }
        const value=participation?{participation,done:participation==='yes',t:Date.now()}:null;
        await append([{type:'manual',key:id,value}]);
        assertSession();
        if(value)state.store.manual[id]=participation;
        else delete state.store.manual[id];
        if(failedManualId===id){
          failedManualId=undefined;
          if(state.error===manualSaveError)state.error='';
        }
        render();
        const control=nodes.get(id)?.querySelector('[data-manual-choice], [data-toggle]');
        (control||ui('[data-tab][aria-selected="true"]:not([hidden])')||listBody.querySelector('.ugr-list')).focus();
      });
    }catch(e){
      if(!sessionIsCurrent())return;
      const select=nodes.get(id)?.querySelector('[data-manual-choice]');
      if(select)select.value=choiceValue(state.store.manual[id]);
      failedManualId=id;
      fail(manualSaveError);
    }
  }
  panel.addEventListener('click',captureVisit);
  panel.addEventListener('auxclick',captureVisit);
  panel.addEventListener('click',e=>{
    const quickFilter=e.target.closest('[data-quick-filter]');
    if(quickFilter){
      if(quickFilter.getAttribute('aria-expanded')==='true')closeQuickFilter();
      else displayQuickFilter(quickFilter);
      return;
    }
    if(e.target.closest('[data-close-quick-filter]')){closeQuickFilter();return;}
    if(e.target.closest('[data-general-term]')){
      updatePresentation({termFocus:'all'});
      closeQuickFilter();
      return;
    }
    if(e.target.closest('[data-apply-term]')){
      const date=ui('[data-term-start]'), mode=ui('[data-term-mode]').value;
      const valid=date.validity.valid&&C.termBoundary(date.value)!==null;
      updatePresentation({termFocus:valid?mode:'all',secondTermStart:valid?date.value:null});
      displayTerm(true);
      if(!valid&&mode!=='all')date.focus();
      else if(!valid||!ui('#ugr-term-hint').textContent)closeQuickFilter();
      return;
    }
    const preset=e.target.closest('[data-date-preset]')?.dataset.datePreset;
    const clearDate=e.target.closest('[data-clear-date]');
    if(preset||clearDate){
      updatePresentation({dateRange:preset&&preset!==preferences.dateRange?.preset?{preset}:null});
      displayDateRange(true);
      if(clearDate?.closest('.ugr-empty'))ui('[data-quick-filter="date"]').focus();
      return;
    }
    if(e.target.closest('[data-apply-date]')){
      const start=ui('[data-date-from]'), end=ui('[data-date-to]');
      const range=C.dateRange({from:start.value,to:end.value});
      if(!start.validity.valid||!end.validity.valid||(start.value&&range?.from!==start.value)||(end.value&&range?.to!==end.value)){
        ui('#ugr-date-error').textContent='Introduce fechas válidas. Desde no puede ser posterior a Hasta.';
        return;
      }
      updatePresentation({dateRange:range});
      displayDateRange(true);
      return;
    }
    if(e.target.closest('[data-personalize]')){
      settings.hidden=!settings.hidden;
      ui('[data-personalize]').setAttribute('aria-expanded',String(!settings.hidden));
      return;
    }
    if(e.target.closest('[data-toggle-status]')){
      if(statusBlock.hidden)updatePresentation({position:preferences.restoreStatusBelow?'bottom':'top',restoreStatusBelow:false});
      else updatePresentation({position:'hidden',restoreStatusBelow:preferences.position==='bottom'});
      return;
    }
    const openDiagnostic=e.target.closest('[data-open-diagnostic], [data-show-diagnostic]');
    if(openDiagnostic){
      const diagnostic=ui('#ugr-diagnostic');
      if(statusBlock.hidden){
        if(settings.contains(openDiagnostic))ui('.ugr-advanced-fields').append(diagnostic);
        else warning.after(diagnostic);
      }
      diagnostic.open=true;
      diagnostic.querySelector('summary').focus();
      return;
    }
    if(e.target.closest('[data-list-toggle]')){
      if(!ui('[data-list-toggle]').hidden&&sessionIsCurrent()){
        expandedList=!expandedList;
        render();
      }
      return;
    }
    if(e.target.closest('[data-copy-diagnostic]')){
      render();
      if(!ui('#ugr-diagnostic').open)writeDiagnostic();
      const report=ui('#ugr-diagnostics'), result=ui('[data-copy-result]');
      (async()=>{
        try{
          await navigator.clipboard.writeText(report.textContent);
          result.textContent=' Diagnóstico copiado.';
        }catch{
          const range=document.createRange();
          range.selectNodeContents(report);
          const selection=window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          report.focus();
          result.textContent=' Usa el comando Copiar de tu navegador.';
        }
      })();
      return;
    }
    if(e.target.closest('[data-reset-title]')){updatePresentation({title:C.presentation().title});return;}
    if(e.target.closest('[data-select-all]')){updatePresentation({[categoryPreference()]:C.categories});return;}
    if(e.target.closest('[data-deselect-categories]')){updatePresentation({[categoryPreference()]:[]});return;}
    if(e.target.closest('[data-deselect-types]')){updatePresentation({activityTypes:[]});return;}
    const resetTypes=e.target.closest('[data-reset-types]');
    if(resetTypes||e.target.closest('[data-select-types]')){
      updatePresentation({activityTypes:C.presentation().activityTypes});
      if(resetTypes)ui('[data-personalize]').focus();
      return;
    }
    const resetCategories=e.target.closest('[data-reset-categories]');
    if(resetCategories){
      const field=categoryPreference();
      updatePresentation({[field]:C.presentation()[field]});
      ui('[data-personalize]').focus();
      return;
    }
    if(e.target.closest('[data-reset-presentation]')){
      ui('[data-developer]').open=false;
      state.tab='proximas';
      updatePresentation({...C.presentation(),fontSize:undefined,restoreStatusBelow:false});
      return;
    }
    if(e.target.closest('[data-cancel]')){
      if(runningMode!=='all'||cancelled||stopped)return;
      cancelled=true;
      cancelSerial++;
      waitingLock?.abort();
      controllers.forEach(controller=>controller.abort());
      state.progress='Cancelando la comprobación…';render();
      return;
    }
    if(e.target.closest('[data-discovered-toggle]')){
      if(!sessionIsCurrent())return;
      discoveredExpanded=!discoveredExpanded;
      renderDiscovered();
      reconcileStorage(true);
      return;
    }
    const discoveredFilterBtn=e.target.closest('[data-discovered-filter]');
    if(discoveredFilterBtn){
      if(!sessionIsCurrent())return;
      const nextFilter=discoveredFilterBtn.dataset.discoveredFilter;
      if(nextFilter==='all'||C.discoveredMods.includes(nextFilter)){
        discoveredTypeFilter=nextFilter;
        renderDiscovered();
      }
      return;
    }
    const discoveredVerify=e.target.closest('[data-discovered-verify]');
    if(discoveredVerify){
      startDiscoveredVerification(discoveredVerify.dataset.discoveredVerify);
      return;
    }
    const discoveredCancel=e.target.closest('[data-discovered-cancel]');
    if(discoveredCancel){
      const active=discoveredUiChecks.get(discoveredCancel.dataset.discoveredCancel);
      if(active)active.controller.abort();
      return;
    }
    const tab=e.target.closest('[data-tab]');if(tab){selectCategory(tab.dataset.tab);return;}
    if(e.target.closest('[data-refresh]')){load('refresh');return;}
    if(e.target.closest('[data-reverify-all]')){
      if((running&&runningMode!=='periodic')||stopped)return;
      const count=candidates('all').length;
      if(window.confirm(`Se revisarán seis meses del calendario y aproximadamente ${count} ${count===1?'actividad':'actividades'} entre tareas, cuestionarios y encuestas. ¿Continuar?`))load('all');
      return;
    }
    const control=e.target.closest('[data-reverify]');
    if(control){load('one',control.dataset.reverify);return;}
    const toggle=e.target.closest('[data-toggle]');if(!toggle || stopped) return;
    changeManual(toggle.dataset.toggle,'yes');
  });
  ui('[data-quick-filters]').addEventListener('keydown',e=>{
    if(e.key!=='Escape'||!ui('[data-quick-filter][aria-expanded="true"]'))return;
    e.preventDefault();
    e.stopPropagation();
    closeQuickFilter();
  });
  panel.addEventListener('dblclick',e=>{
    if(!e.target.closest('.ugr-source') || stopped)return;
    const id=e.target.closest('li')?.dataset.id;
    if(id && !/^(forum|feedback):/.test(id) && state.store.manual[id]!==undefined)changeManual(id,'');
  });
  panel.addEventListener('change',e=>{
    const input=e.target;
    if(input.matches('[data-manual-choice]')){
      const id=input.closest('li')?.dataset.id;
      if(!stopped&&id&&['','yes','no'].includes(input.value))changeManual(id,input.value,true);
      return;
    }
    if(input===appearanceSelect){
      updatePresentation({appearance:input.value});
      return;
    }
    if(input.matches('[data-font-size]')){
      updatePresentation({fontSize:input.value});
      return;
    }
    if(input.matches('[data-auto-refresh-minutes]')){
      updatePresentation({autoRefreshMinutes:Number(input.value)});
      return;
    }
    if(input.matches('[data-category], [data-activity-type]')){
      const category=input.matches('[data-category]');
      const selector=category?'[data-category]:checked':'[data-activity-type]:checked';
      updatePresentation({[category?categoryPreference():'activityTypes']:[...input.closest('fieldset').querySelectorAll(selector)].map(box=>box.value)});
      return;
    }
    const field=['course','mode','position','size','limit'].find(name=>input.hasAttribute(`data-${name}`));
    if(!field)return;
    if(field==='position'){
      updatePresentation({position:input.value,restoreStatusBelow:input.value==='hidden'&&preferences.position==='bottom'});
      return;
    }
    updatePresentation({[field]:field==='limit'?Number(input.value):input.value});
  });
  titleInput.addEventListener('input',()=>updatePresentation({title:titleInput.value},true));
  titleInput.addEventListener('blur',()=>{titleInput.value=preferences.title;flushPresentation();});
  titleInput.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();flushPresentation();}
  });
  settings.addEventListener('keydown',e=>{
    if(e.key!=='Escape')return;
    e.stopPropagation();
    ui('[data-personalize]').click();
    ui('[data-personalize]').focus();
  });
  const ref=document.querySelector('[data-block="calendar_upcoming"], .block_calendar_upcoming');
  if(ref?.parentNode)ref.before(panel);else(document.querySelector('#region-main')||document.querySelector('main')||document.body).prepend(panel);
  updateAppearance();
  systemDark.addEventListener('change',scheduleAppearance);
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local'||stopped||!session.userId)return;
    if(!sessionIsCurrent())return;
    const candidates=ownStorageWrites.classify(changes,[historyKey,stampKey,choiceStateKey]);
    const discoveredChanged=Object.hasOwn(changes,discoveredKey);
    const historyChanged=Object.hasOwn(changes,historyKey)&&!candidates.has(historyKey);
    const stampChanged=Object.hasOwn(changes,stampKey)&&!candidates.has(stampKey);
    const academicChanged=historyChanged||stampChanged;
    const discoveredEvidenceChanged=Object.hasOwn(changes,discoveredEvidenceKey);
    const choiceStateChanged=CHOICE_ACADEMIC_RELEASE_ENABLED===true&&Object.hasOwn(changes,choiceStateKey)&&!candidates.has(choiceStateKey);
    const evidenceChanged=discoveredEvidenceChanged||Object.hasOwn(changes,prefix+'cache')||Object.hasOwn(changes,prefix+'failures');
    const visitsChanged=Object.hasOwn(changes,visitKey);
    const presentationChanged=presentationReady&&!savingPreferences&&Object.hasOwn(changes,presentationKey);
    if(!discoveredChanged&&!academicChanged&&!evidenceChanged&&!choiceStateChanged&&!visitsChanged&&!presentationChanged)return;
    if(choiceStateChanged){
      const seq=++storageSeq;
      choiceAcademicInvalidated=seq;
      const incomingPause=C.inspectChoiceAcademicState(changes[choiceStateKey].newValue,ORIGIN,session.userId,Date.now()).eligible.pause429;
      if(incomingPause)rememberChoiceAcademicPause(incomingPause);
    }
    if(evidenceChanged){
      const seq=++storageSeq;
      discoveredEvidenceInvalidated=seq;
      if(discoveredEvidenceChanged){
        discoveredEvidenceViewInvalidated=seq;
        renderDiscovered();
      }
    }
    if(academicChanged||discoveredChanged){
      const seq=++storageSeq;
      if(academicChanged)academicInvalidated=seq;
      if(discoveredChanged)discoveredInvalidated=seq;
      updateDiscoveredActions();
    }
    if(visitsChanged){
      visitHints=C.liveVisits(changes[visitKey].newValue,knownVisitIds(),Date.now(),isAcademicChoiceEnabled());
      schedule();
    }
    if(presentationChanged){
      savedPreferences=C.presentation(changes[presentationKey].newValue);
      if(applyPresentation(C.presentation({...savedPreferences,...pendingPreferences})))render();
    }
    if(academicChanged||discoveredChanged||discoveredEvidenceChanged||choiceStateChanged)reconcileStorage(true);
  });
  window.addEventListener('pagehide',()=>{
    stop();
    appearanceObserver.disconnect();
    cancelAnimationFrame(appearanceFrame);
    clearTimeout(appearanceSampleTimer);
    document.removeEventListener('visibilitychange',onAppearanceVisibility);
    systemDark.removeEventListener('change',scheduleAppearance);
  });
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  document.addEventListener('visibilitychange',()=>{
    if(stopped||!presentationReady)return;
    if(document.hidden){
      if(runningMode==='periodic')periodicInterrupted=true;
      schedulePeriodic();schedule();
      return;
    }
    if(!sessionIsCurrent())return;
    if(running&&refreshDateFormats())render();
    reconcileStorage(true);
    if(canRunPeriodic()&&Date.now()>=periodicDue())runPeriodic('visible');
    else{schedulePeriodic();load('normal',undefined,undefined,'visible');}
  });
  (async()=>{
    render();
    if(!session.userId){
      panel.hidden=false;
      fail('No se pudo identificar de forma fiable la cuenta. No se mostrará información guardada. Recarga Moodle.');
      return;
    }
    try{
      const data=await sessionStorageOperation(()=>chrome.storage.local.get(presentationKey));
      assertSession();
      savedPreferences=C.presentation(data[presentationKey]);
      applyPresentation(savedPreferences);
    }catch{
      if(!sessionIsCurrent()){panel.hidden=false;return;}
      ui('[data-presentation-error]').textContent='No se pudo leer la personalización guardada en Chrome.';
    }
    panel.hidden=false;
    presentationReady=true;
    try{
      await readCache(startupRead);render();await load('normal',undefined,undefined,'startup');
      if(!stopped){periodicAnchor=Date.now();schedulePeriodic();render();}
    }catch(e){if(sessionIsCurrent())fail(localDataMessage(e));}
    if(!stopped)timer=setInterval(()=>{if(sessionIsCurrent())schedule();},60000);
  })();
})();

