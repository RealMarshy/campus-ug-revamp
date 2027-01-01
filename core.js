/* Campus UG Revamp: pure cache policy and validation (also used by tests). */
(() => {
  'use strict';
  const CONFIG = Object.freeze({ pending: 10*60e3, completed: 24*3600e3,
    calendar: 15*60e3, history: 24*3600e3, archiveProbe: 7*24*3600e3, timeout: 15000, concurrency: 3,
    recoveryTimeout: 25000, recoveryBudget: 75000, recoveryLimit: 6, maxServerWait: 2000,
    periodicRecoveryBudget: 25000, periodicRecoveryLimit: 2,
    refreshLimit: 3, refreshInterval: 60e3, refreshGradeInterval: 5*60e3, refreshDueWindow: 14*86400e3,
    visitTTL: 20*60e3, visitMinRecheck: 15e3, visitLimit: 5,
    oldUngradedInterval: 30*60e3, oldGradedInterval: 4*3600e3, retiredInterval: 24*3600e3 });
  const mods = { assign: 'Tarea', quiz: 'Cuestionario', forum: 'Foro', feedback:'Encuesta' };
  const feedbackStates=['available','in_progress','not_yet_open','closed','restricted','unknown'];
  const calendarTime=value=>Number.isSafeInteger(value)&&value>0&&value<=8640000000000;
  const positiveId=value=>/^[1-9]\d*$/.test(value??'');
  function feedbackTarget(value,origin) {
    try {
      const url=new URL(value,origin);
      if(url.origin===origin&&url.pathname==='/mod/feedback/view.php'&&!url.username&&!url.password&&!url.hash&&
        url.searchParams.size===1&&positiveId(url.searchParams.get('id')))return url.searchParams.get('id');
    } catch {}
    return null;
  }
  function feedbackItem(ev,origin) {
    if(!['open','close'].includes(ev.eventtype)||ev.visible===0||ev.visible===false||!positiveId(ev.id)||
       !calendarTime(ev.timestart)||(ev.timesort!=null&&ev.timesort!==ev.timestart))return null;
    const cmid=ev.instance==null?null:Number.isSafeInteger(ev.instance)&&positiveId(ev.instance)?String(ev.instance):false;
    if(cmid===false)return null;
    const target=ev.action?.url??ev.url;
    const linked=target==null?null:feedbackTarget(target,origin);
    if(target!=null&&(!linked||(cmid&&linked!==cmid)))return null;
    const id=cmid??linked;
    if(!id)return null;
    const close=ev.eventtype==='close';
    return {id:String(ev.id),cmid:id,mod:'feedback',url:`${origin}/mod/feedback/view.php?id=${id}`,
      name:String(ev.activityname||ev.name||'Encuesta').slice(0,1000),
      courseId:Number(ev.course?.id)||0,course:String(ev.course?.fullnamedisplay||ev.course?.fullname||'Sin curso').slice(0,1000),
      due:close?ev.timestart:null,openAt:close?null:ev.timestart*1000,closeAt:close?ev.timestart*1000:null};
  }
  function item(ev, origin, storedUndated=false) {
    if(ev?.modulename==='feedback')return feedbackItem(ev,origin);
    if (!Object.hasOwn(mods, ev?.modulename) || !['due','close'].includes(ev.eventtype)) return null;
    let url;
    try { url = new URL(ev.url, origin); } catch { return null; }
    const cmid = url.searchParams.get('id');
    const due = storedUndated ? null : Number(ev.timesort || ev.timestart);
    if (url.origin !== origin || !/^\d+$/.test(cmid || '') || !/^\d+$/.test(String(ev.id)))return null;
    if(storedUndated){
      if(!['assign','quiz'].includes(ev.modulename)||url.href!==origin+'/mod/'+ev.modulename+'/view.php?id='+cmid)return null;
    }else if(!Number.isFinite(due)||due<=0)return null;
    return { id: String(ev.id), name: String(ev.name || 'Sin nombre').slice(0,1000), mod: ev.modulename,
      cmid, url: `${origin}/mod/${ev.modulename}/view.php?id=${cmid}`, due,
      closeAt: ev.modulename==='quiz' && ev.eventtype==='close' && Number(ev.timestart)===due && Number.isSafeInteger(due) ? due*1000 : null,
      courseId: Number(ev.course?.id) || 0,
      course: String(ev.course?.fullnamedisplay || ev.course?.fullname || 'Sin curso').slice(0,1000) };
  }
  const empty = () => ({ schema: 2, months: {}, auto: {}, updated: 0 });
  function clean(raw, origin, now = Date.now()) {
    const out = empty();
    if (!raw || raw.schema !== 2) return out;
    for (const [key, month] of Object.entries(raw.months || {})) {
      if (!/^\d{4}-\d{1,2}$/.test(key) || !Array.isArray(month?.items)) continue;
      const timestamp = Number.isFinite(month.t) && month.t <= now ? month.t : 0;
      out.months[key] = { t: timestamp, items: month.items.flatMap(i => {
        const valid = item({ id:i?.id, name:i?.name, modulename:i?.mod,
          ...(i?.mod==='feedback'?{eventtype:i.openAt!=null?'open':'close',timestart:(i.openAt??i.closeAt)/1000}: {eventtype:'due',timesort:i?.due}),url:i?.url,
          course:{id:i?.courseId,fullname:i?.course} }, origin, i?.due==null&&['assign','quiz'].includes(i?.mod));
        if(valid&&i?.due==null&&valid.mod!=='feedback'&&i.cmid!=null&&String(i.cmid)!==valid.cmid)return [];
        return valid ? [{...valid, closeAt:valid.mod==='feedback'?valid.closeAt:valid.mod==='quiz' && i.closeAt===valid.due*1000 ? i.closeAt:null, synced: Number.isFinite(i.synced) && i.synced<=now ? i.synced : timestamp}] : [];
      }) };
    }
    const quizAbsences=['quiz_no_attempts','quiz_unavailable','quiz_not_yet_open','quiz_scheduled','quiz_closed_unknown'];
    const hasProp=(obj,prop)=>Object.hasOwn(obj,prop)&&obj[prop]!==undefined;
    for (const [key,s] of Object.entries(raw.auto || {})) {
      if (!activityKey(key) || typeof s?.done !== 'boolean') continue;
      let source = ['moodle','heuristic'].includes(s.source) ? s.source : 'unknown';
      let done = s.done;
      const t = Number.isFinite(s.t) && s.t<=now ? s.t : 0;
      const isAssign=key.startsWith('assign:'), isQuiz=key.startsWith('quiz:'), isFeedback=key.startsWith('feedback:'), isForum=key.startsWith('forum:');
      const validQuizAbsence=isQuiz&&!done&&quizAbsences.includes(s.absence);
      const assignStates=done?['edit_submission','no_edit_submission','no_edit_option']:['group_blocked','add_submission','no_submission_option'];
      const hasNoOnline=hasProp(s,'noOnlineSubmission');
      const hasAssignAvail=hasProp(s,'assignAvailability');
      const hasAbsence=hasProp(s,'absence');
      const hasQuizOpen=hasProp(s,'quizOpenAt');
      const hasFeedback=hasProp(s,'feedbackState');
      const hasAvailable=hasProp(s,'available');
      const corrupt=
        (hasNoOnline&&(!isAssign||source!=='moodle'||done||s.noOnlineSubmission!==true||hasAssignAvail||hasAbsence||hasFeedback||hasQuizOpen||hasAvailable))||
        (hasAssignAvail&&(!isAssign||(source==='moodle'&&!assignStates.includes(s.assignAvailability))))||
        (source==='moodle'&&isQuiz&&((hasAbsence&&!validQuizAbsence)||(hasQuizOpen&&(done||!['quiz_not_yet_open','quiz_scheduled'].includes(s.absence)))||hasFeedback||(hasAvailable&&(done||s.absence!=='quiz_no_attempts'||s.available!==true))))||
        (source==='moodle'&&isAssign&&(hasAbsence||hasFeedback||hasQuizOpen||hasAvailable))||
        (source==='moodle'&&isFeedback&&((hasFeedback&&(done||!feedbackStates.includes(s.feedbackState)))||hasAbsence||hasQuizOpen||hasAvailable))||
        (isForum&&(hasNoOnline||hasAssignAvail||hasAbsence||hasFeedback||hasQuizOpen||hasAvailable));
      if(corrupt){done=false;source='unknown';}
      const absence=!done&&source==='moodle'&&validQuizAbsence?s.absence:null;
      const quizOpenAt=['quiz_not_yet_open','quiz_scheduled'].includes(absence)&&calendarTime(s.quizOpenAt)?s.quizOpenAt:null;
      const noOnlineSubmission=!done&&source==='moodle'&&isAssign&&s.noOnlineSubmission===true;
      const evaluationGrade=!done&&(source==='moodle'||source==='unknown')&&isAssign?gradeText(s.evaluationGrade):null;
      const assignAvailability=source==='moodle'&&isAssign&&!noOnlineSubmission&&
        assignStates.includes(s.assignAvailability)?s.assignAvailability:null;
      out.auto[key] = {done,t,source,...(s.recheck ? {recheck:true} : {}),...(absence?{absence}:{}),...(quizOpenAt?{quizOpenAt}:{}),...(noOnlineSubmission?{noOnlineSubmission:true}:{}),...(evaluationGrade?{evaluationGrade}:{}),
        ...(assignAvailability?{assignAvailability}:{}),...(absence==='quiz_no_attempts'&&s.available===true?{available:true}:{}),
        ...(isFeedback&&source==='moodle'&&!done&&feedbackStates.includes(s.feedbackState)?{feedbackState:s.feedbackState}:{})};
    }
    out.updated = Number(raw.updated) || 0;
    return out;
  }
  function needsCheck(s, force, now=Date.now(), failure) {
    if (failure) return force || now>=failure.retryAt;
    if (s?.recheck) return true;
    if (!s || s.source==='unknown') return true;
    if (force && !s.done) return true;
    return now-s.t >= (s.done ? CONFIG.completed : CONFIG.pending);
  }
  function selectorUpgrade(item,failure,stamp) {
    const evidence=failure?.details;
    return item.mod==='quiz'&&stamp?.quizSelectorRevision!==1&&failure?.code==='SELECTOR_MISSING'&&
      evidence?.identity==='match'&&evidence.pageView==='view'&&evidence.hasMain===true&&evidence.mainBusy===false&&
      evidence.attemptRows===0&&evidence.attemptSummaries===0&&evidence.quizStart==='missing'&&
      evidence.attemptCardLists===undefined;
  }

  function verificationDecision({item,status,manual,failure,stamp,closeAt=null,mode='normal',now=Date.now()}) {
    if(!['assign','quiz','feedback'].includes(item.mod))return 'manual';
    if(mode==='all'||mode==='one')return 'check';
    if(typeof manual==='boolean'||manual==='yes'||manual==='no')return 'manual';
    if(failure && now<failure.retryAt)return 'backoff';
    if(failure || !status || status.source!=='moodle')return 'check';
    const verified=stamp?.stateAt===status.t ? stamp : null;
    const last=verified?.t??status.t;
    if((status.recheck && !verified) || item.synced>last || (verified?.closedAt && verified.closedAt!==closeAt))return 'check';
    if(status.quizOpenAt&&last<status.quizOpenAt&&now>=status.quizOpenAt)return 'check';
    if(closeAt && verified?.closedAt===closeAt && last>closeAt && now-last<CONFIG.archiveProbe)return 'archive';
    return now-last>=(status.done?CONFIG.completed:CONFIG.pending)?'check':'cache';
  }

  function retiredAccessFailure(failure){
    return failure?.code==='REDIRECT'||failure?.code==='VIEW_MISMATCH'||
      failure?.code==='HTTP'&&[403,404].includes(failure.details?.http);
  }

  function retiredRetryAt(failure){
    const quietDays=retiredAccessFailure(failure)?Math.min(7,2**(Math.max(1,failure.attempts??1)-1)):1;
    return Math.max(failure.retryAt,failure.t+(failure.details?.retryAfterMs??0),
      failure.t+quietDays*CONFIG.retiredInterval);
  }

  // Accept only the canonical link generated for a known activity. The manifest bounds the origin.
  function visitTarget(url,origin,allowChoice=false){
    if(typeof url!=='string'||!url.startsWith(origin+'/mod/'))return null;
    const pattern=allowChoice
      ? /^\/mod\/(assign|quiz|feedback|choice)\/view\.php\?id=([1-9]\d*)$/
      : /^\/mod\/(assign|quiz|feedback)\/view\.php\?id=([1-9]\d*)$/;
    const match=pattern.exec(url.slice(origin.length));
    return match&&Number.isSafeInteger(Number(match[2]))?match[1]+':'+match[2]:null;
  }
  function liveVisits(raw,known,now,allowChoice=false){
    const times=new Map();
    const pattern=allowChoice?/^(assign|quiz|feedback|choice):[1-9]\d*$/:/^(assign|quiz|feedback):[1-9]\d*$/;
    for(const entry of Array.isArray(raw)?raw:[]){
      const id=entry?.id,t=entry?.t;
      if(typeof id!=='string'||!pattern.test(id)||!known.has(id)||
          !Number.isSafeInteger(t)||t<=0||t>now||now-t>=CONFIG.visitTTL)continue;
      times.set(id,Math.max(t,times.get(id)??0));
    }
    return [...times].map(([id,t])=>({id,t})).sort((a,b)=>b.t-a.t||a.id.localeCompare(b.id,'en')).slice(0,CONFIG.visitLimit);
  }

  // Mainland Ecuador (UTC-05) uses calendar months. The upper boundary is exclusive.
  const mainlandOffset=5*3600e3;
  function monthBoundary(now,delta){
    const local=new Date(now-mainlandOffset);
    return Date.UTC(local.getUTCFullYear(),local.getUTCMonth()+delta,1)+mainlandOffset;
  }
  function calendarMonths(now=Date.now()){
    return Array.from({length:6},(_,i)=>{
      const start=new Date(monthBoundary(now,i-3)), year=start.getUTCFullYear(), month=start.getUTCMonth()+1;
      return {year,month,key:`${year}-${month}`,historical:i<3};
    });
  }
  function refreshWindow(now){
    return {from:Math.min(monthBoundary(now,0),now-CONFIG.refreshDueWindow),until:monthBoundary(now,3)};
  }
  function planRefresh(candidates,{auto,manual,failures,stamps,lastBatchAt,now,visits=[],choiceCandidates=[],choiceState=null,choicePause=null}){
    const window=refreshWindow(now), visitTimes=new Map(visits.map(({id,t})=>[id,t]));
    const recent=[[],[],[]], choiceRecent=[], eligible=new Set(), selected=new Set(), visited=[];
    let outsideWindow=0;
    const compare=(a,b)=>a.last-b.last||a.distance-b.distance||a.id.localeCompare(b.id,'en');
    for(const {it,closeAt,retired=false,historical=false} of candidates){
      const id=it.mod+':'+it.cmid, status=auto[id], failure=failures[id];
      if(eligible.has(id)||manual[id]!==undefined||!['assign','quiz','feedback'].includes(it.mod))continue;
      const due=it.due==null?null:it.due*1000;
      const recentDue=!retired&&due!==null&&due>=window.from&&due<window.until;
      const t=visitTimes.get(id), hinted=Number.isSafeInteger(t)&&t>0&&t<=now&&now-t<CONFIG.visitTTL;
      if(!recentDue&&!hinted){outsideWindow++;continue;}
      const stamp=stamps[id]?.stateAt===status?.t?stamps[id]:null;
      const last=Math.max(stamp?.t??status?.t??it.synced??0,failure?.t??0);
      if(!last||last>now)continue;
      if(failure){
        if(!retired&&!historical)continue;
        const retry=retired?retiredRetryAt(failure):Math.max(failure.retryAt,failure.t+CONFIG.retiredInterval,failure.t+(failure.details?.retryAfterMs??0));
        if(now<retry)continue;
      }
      const decision=verificationDecision({item:it,status,stamp,closeAt,now});
      if(!retired&&(status?.source!=='moodle'||!historical&&decision!=='cache'&&decision!=='archive'))continue;
      if(status?.done){
        if(it.mod==='feedback')continue;
      }else if(status?.evaluationGrade||decision==='archive'||['group_blocked','no_submission_option'].includes(status?.assignAvailability)||
          it.mod==='quiz'&&status?.absence&&!status.available||
          it.mod==='feedback'&&!['available','in_progress'].includes(status?.feedbackState))continue;
      const group=status?.done?(stamp?.grade?2:1):0;
      const interval=group===2?CONFIG.refreshGradeInterval:CONFIG.refreshInterval;
      const visitInterval=retired?CONFIG.retiredInterval:status?.done&&!recentDue?
        (stamp?.grade?CONFIG.oldGradedInterval:CONFIG.oldUngradedInterval):CONFIG.visitMinRecheck;
      if(hinted&&now-last>=visitInterval){
        visited.push({id,t});eligible.add(id);
      }
      if(recentDue&&now-last>=interval){
        recent[group].push({id,last,distance:Math.abs(due-now)});eligible.add(id);
      }
    }
    // Choice never participates in grading groups (groups 1/2) and respects 429 pauses, future waits, archives, identity, and non-monopolization.
    if(Array.isArray(choiceCandidates)&&choiceCandidates.length&&!choicePause?.active){
      const capacity=choiceAdmissionCapacity(choiceState,now,choiceCandidates);
      for(const calItem of choiceCandidates){
        const id=calItem?.key;
        if(typeof id!=='string'||!/^choice:[1-9]\d*$/.test(id)||eligible.has(id)||calItem.courseConflict||calItem.outOfWindow)continue;
        const resolved=choiceAcademicAdmission(choiceState,calItem,now,capacity);
        if(resolved.decision!=='admissible'||resolved.fromIdentityHistory||resolved.bindingInvalidated)continue;
        const record=resolved.record;
        const dec=choiceVerificationDecision({item:calItem,record,mode:'normal',now,pause:choicePause,bindingInvalidated:resolved.bindingInvalidated});
        if(dec.decision!=='cache')continue;
        const ch=record?.choice;
        if(!ch)continue;
        const confirmedLocked=ch.status==='confirmed_current'&&ch.currentParticipation==='answered'&&ch.editable!=='updatable';
        const closedLocked=ch.availability==='closed'&&ch.editable!=='updatable';
        if(confirmedLocked||closedLocked||['restricted','not_yet_open','preview'].includes(ch.availability))continue;
        const refAt=calItem.closeAt??calItem.openAt;
        const recentDue=refAt!==null&&refAt>=window.from&&refAt<window.until;
        const t=visitTimes.get(id), hinted=Number.isSafeInteger(t)&&t>0&&t<=now&&now-t<CONFIG.visitTTL;
        if(!recentDue&&!hinted){outsideWindow++;continue;}
        const last=Math.max(ch.lastObservedAt??0,record.attempt?.observedAt??0,record.attempt?.at??0);
        if(!last||last>now)continue;
        if(hinted&&now-last>=CONFIG.visitMinRecheck){
          visited.push({id,t,isChoice:true});eligible.add(id);
        }
        if(recentDue&&now-last>=CONFIG.refreshInterval){
          choiceRecent.push({id,last,distance:Math.abs(refAt-now),isChoice:true});eligible.add(id);
        }
      }
    }
    const result={selected,eligible,visitedEligible:visited.length,visitId:null,outsideWindow};
    if(lastBatchAt>0&&now-lastBatchAt<CONFIG.refreshInterval)return result;
    result.visitId=visited.sort((a,b)=>b.t-a.t||a.id.localeCompare(b.id,'en'))[0]?.id??null;
    if(result.visitId)selected.add(result.visitId);
    const rotation=recent.flatMap(group=>group.sort(compare).map((entry,rank)=>({...entry,rank})))
      .sort((a,b)=>a.last-b.last||a.rank-b.rank);
    // Within an urgency band serve the oldest reading first, so a slightly closer
    // deadline does not consume the pending slot on every eligible click.
    const urgency=entry=>entry.distance<=86400e3?0:entry.distance<=CONFIG.refreshDueWindow?1:2;
    const pending=recent[0].filter(entry=>!selected.has(entry.id)).sort((a,b)=>urgency(a)-urgency(b)||compare(a,b))[0];
    if(pending)selected.add(pending.id);
    if(!choiceRecent.length){
      for(const entry of rotation){
        if(selected.size===CONFIG.refreshLimit)break;
        selected.add(entry.id);
      }
      return result;
    }
    const choiceRanked=choiceRecent.sort(compare).map((entry,rank)=>({...entry,rank}));
    const mergedRotation=[...rotation,...choiceRanked].sort((a,b)=>a.last-b.last||a.rank-b.rank||a.id.localeCompare(b.id,'en'));
    let choiceSelected=Boolean(result.visitId?.startsWith('choice:'));
    for(const entry of mergedRotation){
      if(selected.size===CONFIG.refreshLimit)break;
      if(entry.isChoice&&choiceSelected)continue;
      if(entry.isChoice)choiceSelected=true;
      selected.add(entry.id);
    }
    return result;
  }

  // Activity requests have no write-capable routes. The single POST is the calendar read method.
  function allowsRequest(url, options, origin) {
    let target;
    try{target=new URL(url);}catch{return false;}
    if(target.origin!==origin || target.username || target.password || target.hash)return false;
    const method=options.method??'GET';
    if(method==='GET' && options.body==null){
      if(target.pathname==='/my/' && !target.search)return true;
      if(target.pathname==='/mod/feedback/view.php')return /^\?id=[1-9]\d*$/.test(target.search);
      if(target.pathname==='/mod/choice/view.php')return typeof url==='string'&&!url.includes('#')&&/^\?id=[1-9]\d*$/.test(target.search)&&Number.isSafeInteger(Number(target.search.slice(4)));
      return /^\/mod\/(assign|quiz)\/view\.php$/.test(target.pathname) && /^\?id=\d+$/.test(target.search);
    }
    if(method!=='POST'||target.pathname!=='/lib/ajax/service.php')return false;
    const calendar='core_calendar_get_calendar_monthly_view';
    if(target.searchParams.get('info')!==calendar || [...target.searchParams.keys()].sort().join(',')!=='info,sesskey')return false;
    try{const calls=JSON.parse(options.body);return Array.isArray(calls)&&calls.length===1&&calls[0]?.methodname===calendar;}
    catch{return false;}
  }

  function closeEvidence(doc, mod) {
    if(mod!=='quiz'||doc.body?.id!=='page-mod-quiz-view'||doc.querySelector('.quizstartbuttondiv [type="submit"]'))return false;
    const dateLabel=[...doc.querySelectorAll('[data-region="activity-dates"] strong')].some(node=>/^(Closed|Cerró):$/i.test(node.textContent.trim()));
    if(!dateLabel)return false;
    return [...doc.querySelectorAll('.quizattempt p, .quizattempt .alert')].some(node=>
      /^(This quiz is currently not available|Este cuestionario no está disponible en este momento)\.?$/i.test(node.textContent.trim()));
  }
  function identity(doc) {
    const config = [...doc.querySelectorAll('script:not([src])')].map(s=>s.textContent).join('\n');
    const ids = [...config.matchAll(/["'](?:userId|userid)["']\s*:\s*["']?(\d+)/g)].map(m=>m[1]);
    const menu = doc.querySelector('.usermenu a[href*="/user/profile.php"], .usermenu a[href*="/user/view.php"]');
    if(menu) { try { const id=new URL(menu.getAttribute('href'), doc.baseURI === 'about:blank' ? 'https://invalid.local' : doc.baseURI).searchParams.get('id'); if(id) ids.push(id); } catch {} }
    const unique = [...new Set(ids.filter(id=>/^[1-9]\d*$/.test(id)))];
    const sesskey = (config.match(/["']sesskey["']\s*:\s*["']([a-zA-Z0-9]+)["']/)||[])[1];
    return { userId: unique.length===1 ? unique[0] : null, sesskey, identityState:unique.length>1?'conflict':unique.length===1?'found':'missing' };
  }
  const ERROR_LABELS = Object.freeze({HTTP:'Error HTTP',TIMEOUT:'Tiempo de espera agotado',REDIRECT:'Redirección bloqueada',NETWORK:'Error de red',CANCELLED:'Consulta cancelada',SESSION_EXPIRED:'Sesión caducada',IDENTITY_MISSING:'Identidad no reconocida',IDENTITY_CONFLICT:'Identidades contradictorias',ACCOUNT_CHANGED:'Cuenta distinta',HTML_INCOMPATIBLE:'HTML incompatible',VIEW_MISMATCH:'Vista distinta de la actividad',SELECTOR_MISSING:'Selector de estado no encontrado',STATE_UNKNOWN:'Estado no reconocido',INTERNAL:'Error interno de JavaScript',API_ERROR:'Error de API Moodle',STORAGE:'Error de almacenamiento',DESTINATION:'Destino no permitido'});
  function problem(code, details={}) {const e=new Error(ERROR_LABELS[code]||ERROR_LABELS.INTERNAL);e.code=Object.hasOwn(ERROR_LABELS,code)?code:'INTERNAL';e.details=safeDetails(details);return e;}
  function retryAfter(value, now=Date.now()) {
    if(value===null)return {};
    const delay=/^\d+$/.test(value)?Number(value)*1000:
      /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(value)?Date.parse(value)-now:NaN;
    return Number.isFinite(delay)&&delay<=86400000
      ? {retryAfterMs:Math.max(0,Math.ceil(delay))}
      : {retryAfterBlocked:true};
  }
  const recoveryHttp=[429,502,503,504];
  const sessionTransientHttp=[502,503,504];
  function sessionRecoverable(failure) {
    return ['REDIRECT','NETWORK','TIMEOUT'].includes(failure?.code)||
      failure?.code==='HTTP'&&sessionTransientHttp.includes(failure.details?.http);
  }
  function sessionManualRetry(failure, now=Date.now(), streak=0) {
    if(!failure)return {eligible:false,allowed:true,waitMs:0,cooldownMs:0,reason:'none'};
    const fallbackWait=Math.max(0,(Number.isFinite(failure.retryAt)?failure.retryAt:now)-now);
    if(!sessionRecoverable(failure))return {eligible:false,allowed:false,waitMs:fallbackWait,cooldownMs:0,reason:'not_eligible'};
    if(failure.code==='HTTP'&&failure.details?.retryAfterBlocked)
      return {eligible:false,allowed:false,waitMs:fallbackWait,cooldownMs:0,reason:'retry_after_blocked'};
    const effectiveAttempts=Math.max(Number(failure.attempts)||1,failure.recoveryFailed?2:1,
      Number.isFinite(streak)?Math.max(0,Math.floor(streak)):0);
    const cooldownMs=failure.code==='HTTP'
      ? (effectiveAttempts>=2?60_000:30_000)
      : failure.code==='TIMEOUT'
        ? 30_000
        : effectiveAttempts>=2?30_000:0;
    const serverWait=failure.code==='HTTP'&&Number.isFinite(failure.details?.retryAfterMs)?failure.details.retryAfterMs:0;
    const minWait=Math.max(cooldownMs,serverWait);
    const waitMs=Math.max(0,failure.t+minWait-now);
    const allowed=waitMs===0;
    const reason=allowed?'ready':serverWait>cooldownMs?'retry_after':'cooldown';
    return {eligible:true,allowed,waitMs,cooldownMs,reason};
  }
  function recoveryWait(error) {
    if(['TIMEOUT','NETWORK'].includes(error.code))return 0;
    if(error.code!=='HTTP')return null;
    const {http,retryAfterMs,retryAfterBlocked}=error.details??{};
    if(!recoveryHttp.includes(http)||retryAfterBlocked)return null;
    if(retryAfterMs===undefined)return http===429?null:0;
    return retryAfterMs<=CONFIG.maxServerWait?retryAfterMs:null;
  }
  function failureVisibility(failure, stage, phase, scheduled) {
    if(!failure||failure.code==='CANCELLED')return 'none';
    if(phase==='checking'||phase==='queued'||phase==='recovering')return phase;
    if(failure.recoveryFailed)return 'exhausted';
    const transient=['TIMEOUT','NETWORK'].includes(failure.code)||
      failure.code==='HTTP'&&recoveryHttp.includes(failure.details?.http)||
      stage==='session'&&failure.code==='REDIRECT';
    return transient&&scheduled?'deferred':'action_required';
  }
  // Allowlist only: never copy exception messages, stack traces, URLs or HTML.
  function safeDetails(value={}) {
    if(!value || typeof value!=='object')return {};
    const out={};
    for(const k of ['http','statusNodes','attemptRows','attemptSummaries','attemptCardLists','attemptCardStates','forumContainers','forumAuthors','concurrency']) if(Number.isInteger(value[k])&&value[k]>=0&&value[k]<=9999)out[k]=value[k];
    for(const k of ['elapsedMs','headersMs','timeoutMs','retryAfterMs']) if(Number.isInteger(value[k])&&value[k]>=0&&value[k]<=86400000)out[k]=value[k];
    for(const k of ['hasMain','hasFooter','mainBusy','retryAfterBlocked']) if(typeof value[k]==='boolean')out[k]=value[k];
    if(['headers','body'].includes(value.phase))out.phase=value.phase;
    if(['view','subview','other','unmarked'].includes(value.pageView))out.pageView=value.pageView;
    if(['first','resume','reattempt','restricted','other','missing'].includes(value.quizStart))out.quizStart=value.quizStart;
    if(['form_not_confirmed','module_not_confirmed','existing_attempt_evidence','single_attempt_not_confirmed'].includes(value.quizStartReason))out.quizStartReason=value.quizStartReason;
    if(value.quizNotice==='ambiguous')out.quizNotice=value.quizNotice;
    if(['untrusted_source','conflict','clock'].includes(value.quizIssue))out.quizIssue=value.quizIssue;
    if(['missing','conflict','match','different'].includes(value.identity))out.identity=value.identity;
    if(['TypeError','ReferenceError','SyntaxError','RangeError','Error'].includes(value.jsType))out.jsType=value.jsType;
    return out;
  }
  function failureRecord(error, previous, now=Date.now()) {
    const code=Object.hasOwn(ERROR_LABELS,error?.code)?error.code:'INTERNAL';
    const attempts=previous?.code===code ? Math.min((previous.attempts||0)+1,10) : 1;
    const base=['TIMEOUT','NETWORK','HTTP','CANCELLED'].includes(code)?2*60e3:30*60e3;
    return {code,t:now,attempts,retryAt:now+Math.min(base*2**(attempts-1),6*3600e3),details:safeDetails({...error?.details,jsType:code==='INTERNAL'?error?.name:undefined})};
  }
  function cleanFailures(raw, now=Date.now()) {
    const out={};
    for(const [k,v]of Object.entries(raw||{})) {
      if(!activityKey(k) && !/^calendar:\d{4}-\d{1,2}$/.test(k) && k!=='session')continue;
      if(!Object.hasOwn(ERROR_LABELS,v?.code)||!Number.isFinite(v.t)||v.t>now||!Number.isFinite(v.retryAt))continue;
      const tracksRecovery=/^(assign|quiz|feedback):/.test(k)||(k==='session'&&sessionRecoverable(v));
      out[k]={code:v.code,t:v.t,retryAt:Math.min(Math.max(v.retryAt,v.t),v.t+6*3600e3),attempts:Math.min(Math.max(Number(v.attempts)||1,1),10),
        details:safeDetails(v.details),...(tracksRecovery&&v.recoveryFailed===true?{recoveryFailed:true}:{})};
    }
    return out;
  }
  const activityKey = key => /^(assign|quiz|forum|feedback):\d+$/.test(key);

  // The original keys are immutable. Replay only the changes made by 2.0.3.
  function readState(data, prefix, origin, now=Date.now()) {
    const baseline = data[prefix+'cache'];
    if(baseline?.schema>2) throw new Error('Caché creada por una versión más reciente. Actualiza la extensión.');
    const history = data[prefix+'history'];
    if(history!==undefined && (history?.schema!==1 || !Array.isArray(history.changes))) {
      throw new Error('El historial tiene un formato no compatible. Los datos siguen guardados.');
    }
    const cache=clean(baseline,origin,now);
    const failures=cleanFailures(data[prefix+'failures'],now);
    const manual={};
    const manualDecision=(id,value)=>{
      if(value?.participation==='yes'||value?.participation==='no')return value.participation;
      if(id.startsWith('feedback:')){
        if(value?.participation==='completed')return 'yes';
        if(value?.participation==='not_completed')return 'no';
        return value?.done===true?true:undefined;
      }
      return typeof value?.done==='boolean'?value.done:undefined;
    };
    const manualPrefix=prefix+'manual:';
    for(const [key,value] of Object.entries(data)){
      if(!key.startsWith(manualPrefix))continue;
      const id=key.slice(manualPrefix.length);
      const decision=manualDecision(id,value);
      if(activityKey(id)&&decision!==undefined)manual[id]=decision;
    }
    for(const change of history?.changes||[]){
      const {type,key,value}=change||{};
      if(type==='month' && /^\d{4}-\d{1,2}$/.test(key)){
        const snapshot=clean({schema:2,months:{[key]:value}},origin,now).months[key];
        if(snapshot)mergeMonth(cache,key,{...snapshot,activeIds:value.activeIds});
      }else if(type==='auto' && activityKey(key) && typeof value?.done==='boolean'){
        cache.auto[key]=clean({schema:2,auto:{[key]:value}},origin,now).auto[key];
      }else if(type==='manual' && activityKey(key)){
        const decision=manualDecision(key,value);
        if(decision!==undefined)manual[key]=decision;
        else if(value===null||(key.startsWith('feedback:')&&value?.done===false))delete manual[key];
      }else if(type==='failure'){
        if(value===null && Object.hasOwn(failures,key))delete failures[key];
        else Object.assign(failures,cleanFailures({[key]:value},now));
      }
    }
    return {cache,failures,manual,history:history??{schema:1,changes:[]}};
  }

  function compactOrdinaryCalendarHistory(changes) {
    const lastMonth = new Map();
    const monthSnapshot = change => change?.type === 'month' &&
      /^\d{4}-\d{1,2}$/.test(change.key) && Array.isArray(change.value?.items);
    changes.forEach((change, index) => {
      if (monthSnapshot(change)) lastMonth.set(change.key, index);
    });
    return changes.filter((change, index) => {
      if (!monthSnapshot(change) || lastMonth.get(change.key) === index) return true;
      const keys = Object.keys(change.value);
      // A later snapshot supplies its own t even when it only adds partial facts.
      return change.value.items.length > 0 || keys.length !== 2 || !keys.includes('t') ||
        !keys.includes('items') || !Number.isFinite(change.value.t) || change.value.t <= 0;
    });
  }

  function ordinaryBindingCompatible(prev, incoming) {
    if (!prev || !incoming) return false;
    if (prev.mod !== incoming.mod || prev.cmid !== incoming.cmid || prev.url !== incoming.url) return false;
    if (prev.courseId > 0 && incoming.courseId > 0 && prev.courseId !== incoming.courseId) return false;
    if (prev.mod === 'feedback' && (prev.openAt != null) !== (incoming.openAt != null)) return false;
    return true;
  }

  function ordinaryTemporalCompatible(prev, incoming) {
    if (!prev || !incoming) return false;
    return prev.due === incoming.due && prev.openAt === incoming.openAt && prev.closeAt === incoming.closeAt;
  }

  function mergeMonth(cache, key, snapshot, options = {}) {
    // Partial snapshots must come from planOrdinaryMonthMerge, which checks activity conflicts across months.
    const previous=cache.months[key];
    const isPartial=Boolean(options?.partial);
    if(previous && !snapshot.items.length && !Array.isArray(snapshot.activeIds)){
      cache.months[key]={...previous,t:isPartial ? previous.t : snapshot.t};
      return;
    }
    const items=new Map((previous?.items||[]).map(it=>[it.id,it]));
    const rejectedPartialIds=new Set();
    for(const it of snapshot.items){
      const existing=items.get(it.id);
      if(isPartial && existing && (!ordinaryBindingCompatible(existing,it) || !ordinaryTemporalCompatible(existing,it))){
        rejectedPartialIds.add(it.id);
        continue;
      }
      items.set(it.id,it);
    }
    const prevActive=previous?.activeIds??previous?.items.map(it=>it.id)??[];
    let activeIds;
    if(isPartial){
      const incomingIds=Array.isArray(snapshot.activeIds)
        ? snapshot.activeIds.filter(id=>items.has(id)&&!rejectedPartialIds.has(id))
        : snapshot.items.map(it=>it.id).filter(id=>items.has(id)&&!rejectedPartialIds.has(id));
      activeIds=[...new Set([...prevActive.filter(id=>items.has(id)),...incomingIds])];
    }else{
      activeIds=Array.isArray(snapshot.activeIds)
        ? [...new Set(snapshot.activeIds.filter(id=>items.has(id)))]
        : prevActive;
    }
    const nextT=isPartial ? (previous?.t??0) : snapshot.t;
    cache.months[key]={t:nextT,items:[...items.values()],activeIds};
  }

  function completion(item, manual, auto) {
    if(auto?.done===true&&(auto.source==='moodle'||typeof manual==='string')){
      if(item.mod==='forum'||auto.source==='unknown')return {done:true,source:auto.source==='unknown'?'historical_unknown':'historical'};
      return {done:true,source:auto.source};
    }
    if(manual==='yes'||manual==='no')return {done:manual==='yes',source:'manual'};
    if(typeof manual==='boolean')return {done:manual,source:'manual'};
    if(item.mod==='forum'){
      if(auto?.done===true)return {done:true,source:auto.source==='unknown'?'historical_unknown':'historical'};
      return {done:false,source:'manual_pending'};
    }
    if(auto?.done===true && auto.source==='unknown')return {done:true,source:'historical_unknown'};
    return {done:auto?.done===true,source:auto?.source??'unknown'};
  }
  function explicitNegativeEvidence(item, auto) {
    if(!item||!auto||auto.source!=='moodle'||auto.done!==false)return false;
    if(auto.noOnlineSubmission!==undefined)return false;
    if(item.mod==='assign'){
      const validAvail=auto.assignAvailability===undefined||['group_blocked','add_submission','no_submission_option'].includes(auto.assignAvailability);
      return auto.absence===undefined&&auto.feedbackState===undefined&&auto.quizOpenAt===undefined&&auto.available===undefined&&validAvail;
    }
    if(item.mod==='quiz'){
      const validQuizAvail=auto.available===undefined||(auto.absence==='quiz_no_attempts'&&auto.available===true);
      return auto.feedbackState===undefined&&auto.assignAvailability===undefined&&validQuizAvail&&((auto.absence===undefined&&auto.quizOpenAt===undefined)||auto.absence==='quiz_no_attempts');
    }
    return false;
  }
  function checkIdentity(doc, expected) {
    if(doc.querySelector('form#login, body#page-login-index, input[name="username"]') && doc.querySelector('input[type="password"], body#page-login-index'))throw problem('SESSION_EXPIRED');
    const who=identity(doc);
    if(who.identityState==='conflict')throw problem('IDENTITY_CONFLICT',{identity:'conflict'});
    if(!who.userId)throw problem('IDENTITY_MISSING',{identity:'missing'});
    if(who.userId!==expected)throw problem('ACCOUNT_CHANGED',{identity:'different'});
  }
  function recognizeFeedback(doc, {origin,userId,cmid,window={},now=Date.now(),facts}) {
    checkIdentity(doc,userId);
    const result=(state,reason)=>({state,reason,done:state==='completed'});
    const main=doc.querySelector('#region-main')??doc.querySelector('main, [role="main"]');
    const ids=[...doc.body.classList].filter(name=>/^cmid-/.test(name));
    if(doc.body.id!=='page-mod-feedback-view'||ids.length!==1||ids[0]!=='cmid-'+cmid||
      !/^[1-9]\d*$/.test(cmid)||!main||main.closest('[aria-busy="true"]')){
      return result('unknown','La vista o el módulo no se pudieron confirmar');
    }
    if(window.conflict)return result('unknown','El calendario muestra fechas contradictorias');
    const visible=node=>{
      if(node.closest('[hidden], [inert], [aria-hidden="true"], .d-none, .hidden, .visually-hidden, template, noscript'))return false;
      for(let parent=node;parent;parent=parent.parentElement){
        if(parent.style.display==='none'||['hidden','collapse'].includes(parent.style.visibility))return false;
      }
      return true;
    };
    const notices=[...main.querySelectorAll('.alert.alert-block')].filter(node=>
      visible(node)&&!node.closest('.feedback_description, .feedback_after_submit, form'));
    const message=node=>[...node.childNodes].filter(child=>!child.matches?.("button")).map(child=>child.textContent).join("").trim().replace(/\s+/g,' ');
    const statusMessages=notices.filter(node=>node.parentElement.matches('.generalbox.boxaligncenter')).map(message);
    const signals=new Set();
    if(statusMessages.some(text=>["You've already completed this activity.","Usted ya ha entregado esta retroalimentación."].includes(text)))signals.add('completed');
    if(notices.some(node=>message(node)==='You can only access this feedback from a course'))signals.add('restricted');
    if(statusMessages.some(text=>['The feedback is not open','La encuesta no está disponible'].includes(text)))signals.add('not_open');
    if(facts&&statusMessages.some(text=>['You have not yet answered this feedback.','Todavía no ha respondido esta encuesta.'].includes(text)))
      signals.add('not_answered');
    const links=[...main.querySelectorAll('a[href], button, input[type="submit"]')].filter(control=>
      visible(control)&&!control.matches(':disabled')&&!control.closest('.disabled, [aria-disabled="true"]')&&
      (control.matches('a[href]')||control.type==='submit')&&
      (control.matches('.feedback_description .tertiary-navigation .navitem a.btn.btn-primary[href]')||
       /^(Responda a las preguntas|Answer the questions)$/i.test((control.value||control.textContent).trim().replace(/\s+/g,' '))));
    const actions=links.flatMap(link=>{
      const form=link.form;
      if(form&&(!main.contains(form)||!visible(form)||form.closest('.disabled, [aria-disabled="true"]')||
        link.hasAttribute('formmethod')))return [];
      let url;
      const target=link.getAttribute('href')??link.getAttribute('formaction')??form?.getAttribute('action');
      if(!target||(!form&&!link.matches('a[href]')))return [];
      try{url=new URL(target,origin+'/mod/feedback/view.php');}catch{return [];}
      if(url.origin!==origin||url.pathname!=='/mod/feedback/complete.php'||url.username||url.password||url.hash)return [];
      for(const field of form?.elements??[]){
        if(field.matches('input[type="hidden"]:not(:disabled)')&&['id','courseid','gopage'].includes(field.name))
          url.searchParams.append(field.name,field.value);
      }
      if(url.searchParams.get('id')!==cmid||url.searchParams.getAll('id').length!==1||
        (url.searchParams.has('courseid')&&(!positiveId(url.searchParams.get('courseid'))||url.searchParams.getAll('courseid').length!==1))||
        [...url.searchParams.keys()].some(name=>!['id','courseid','gopage'].includes(name)))return [];
      const page=url.searchParams.get('gopage');
      if(page===null||page==='0'&&url.searchParams.getAll('gopage').length===1)return ['available'];
      return positiveId(page)&&url.searchParams.getAll('gopage').length===1?['in_progress']:[];
    });
    if(signals.size>1||actions.length>1||(signals.size&&actions.length))return result('unknown','La página muestra señales contradictorias');
    if(signals.has('not_answered'))facts.participation='not_answered';
    if(signals.has('completed'))return result('completed','Moodle confirma una respuesta enviada');
    if(signals.has('restricted'))return result('restricted','Acceso restringido');
    const beforeOpen=window.openAt!=null&&now<window.openAt;
    const afterClose=window.closeAt!=null&&now>=window.closeAt;
    if(signals.has('not_open')){
      if(beforeOpen)return result('not_yet_open','Todavía no disponible');
      if(afterClose)return result('closed','Cerrada sin participación confirmada');
      return result('unknown','Moodle indica que no está abierta, sin fechas suficientes para distinguir la causa');
    }
    if(actions.length&&!beforeOpen){
      return actions[0]==='in_progress'?result('in_progress','Respuesta en curso, sin envío confirmado'):
        result('available','Disponible para responder; participación previa sin confirmar');
    }
    return result('unknown','Moodle no muestra un estado de participación verificable');
  }

  function localizedFirstAttemptReason(start, action, main, origin, cmid, normalize, hasAttemptLink, localized) {
    const form=start.form;
    if(!form || form.method!=='post' || !action || action.origin!==origin || action.pathname!=='/mod/quiz/startattempt.php' ||
       main.querySelectorAll('.quizstartbuttondiv [type="submit"]').length!==1 || start.matches(':disabled') ||
       hiddenEvidence(start) || hiddenEvidence(form) || start.closest('[aria-disabled="true"]') ||
       form.closest('[aria-disabled="true"]') || !main.contains(form) || action.username || action.password || action.hash ||
       start.hasAttribute('formaction') || start.hasAttribute('formmethod'))return 'form_not_confirmed';

    const hiddenIds=[...form.elements].filter(field=>field.matches('input[type="hidden"][name="cmid"]:not(:disabled)'));
    const moduleIds=[...action.searchParams.getAll('cmid'), ...hiddenIds.map(input=>input.value)];
    if(!/^\d+$/.test(cmid||'') || moduleIds.length!==1 || moduleIds[0]!==cmid)return 'module_not_confirmed';

    const attemptParameters=['attempt','attemptid','page','forcenew'];
    const hasAttemptParameter=attemptParameters.some(name=>action.searchParams.has(name) || form.elements.namedItem(name));
    if(hasAttemptParameter || hasAttemptLink)return 'existing_attempt_evidence';

    const oneAttempt=[...main.querySelectorAll('.quizinfo, .quizinfo p')].some(node=>
      /^Intentos permitidos\s*:\s*1$/i.test(normalize(node.textContent)));
    if(localized&&!oneAttempt)return 'single_attempt_not_confirmed';
    return null;
  }

  function gradeText(value) {
    return typeof value==='string' && /^-?\d{1,8}(?:[.,]\d{1,8})?(?:\s*\/\s*\d{1,8}(?:[.,]\d{1,8})?)?$/.test(value)
      ? value:null;
  }

  function hiddenEvidence(node) {
    if(node.closest('[hidden], [inert], [aria-hidden="true"], .d-none, .hidden, .visually-hidden, .sr-only, script, style, template, noscript'))return true;
    for(let el=node;el;el=el.parentElement){
      if(el.style?.display==='none'||['hidden','collapse'].includes(el.style?.visibility))return true;
    }
    return false;
  }

  // Status and grade labels in course instructions or hidden markup are not student evidence.
  const assignmentExcluded='#intro, .intro, .description, .activity-description, aside, nav, footer, form';
  function visibleAssignmentCell(cell) {
    return !hiddenEvidence(cell)&&!cell.querySelector(assignmentExcluded)&&
      ![...cell.querySelectorAll('*')].some(hiddenEvidence);
  }

  function assignmentGrade(main,normalize) {
    const rows=[...main.querySelectorAll('.feedbacktable tr')].filter(row=>{
      const [label]=row.children;
      return row.children.length===2&&/^(Grade|Calificación)$/i.test(normalize(label.textContent))&&
        !row.closest(assignmentExcluded+', [aria-busy="true"]')&&visibleAssignmentCell(label);
    });
    if(rows.length!==1)return null;
    const cell=rows[0].children[1];
    if(!visibleAssignmentCell(cell))return null;
    return gradeText(normalize(cell.textContent));
  }

  function assignmentGroupName(node,normalize) {
    const row=node.closest('.submissionstatustable tr');
    return node.matches('.teamname:not(.alert)')&&row?.cells.length===2&&row.cells[1].contains(node)&&
      /^(Grupo|Group)$/i.test(normalize(row.cells[0].textContent))&&
      !node.closest('.alert, [role="alert"]')&&!node.querySelector('.alert, [role="alert"]');
  }

  function assignmentAvailability(main,origin,cmid,normalize,trace) {
    const excluded='.activity-description, #intro, .intro, aside, nav, footer';
    const shortNotice=/^(?:Not a member of any group|No es miembro de ningún grupo|No perteneces? a ningún grupo)\.?$/i;
    const description=/^(?:This assignment requires submission in groups\. You are not a member of any group, so you cannot create a submission\.|Esta tarea requiere entrega por grupos\. Usted no es miem(?:br|pr)o de ningún grupo, así que no puede realizar entregas\.|Esta tarea requiere envío en grupos\. Usted no es miembro de ningún grupo, por lo que no puede crear un envío\.?)(?:$| (?:Please contact your teacher|Por favor, (?:contacte|póngase en contacto) con su profesor)\b)/i;
    if(trace)trace.groupNotice='missing';
    for(const node of main.querySelectorAll('.submissionstatustable .alert, .submissionstatustable .teamname')){
      if(hiddenEvidence(node)||node.closest(excluded))continue;
      const message=node.cloneNode(true);
      message.querySelectorAll('button[data-dismiss="alert"], button[data-bs-dismiss="alert"]').forEach(button=>button.remove());
      const value=normalize(message.textContent);
      const evidence=shortNotice.test(value)?'short':node.matches('.alert')&&description.test(value)?'description':'unrecognized';
      if(trace&&(evidence!=='unrecognized'||!assignmentGroupName(node,normalize)))trace.groupNotice=evidence;
      if(evidence!=='unrecognized')return 'group_blocked';
    }
    const add=[...main.querySelectorAll('button[type="submit"], input[type="submit"]')].some(control=>{
      if(!/^(Add submission|Agregar entrega|Añadir entrega)$/i.test(normalize(control.value||control.textContent))||
        hiddenEvidence(control)||control.matches(':disabled')||control.closest(excluded+', [aria-disabled="true"], .disabled')||
        control.hasAttribute('formaction')||control.hasAttribute('formmethod'))return false;
      const form=control.form;
      if(!form||form.method!=='get'||!main.contains(form)||hiddenEvidence(form)||form.closest(excluded))return false;
      try{
        const url=new URL(form.getAttribute('action'),origin);
        if(url.origin!==origin||url.pathname!=='/mod/assign/view.php'||url.search||url.hash||url.username||url.password)return false;
        const fields=[...form.elements].filter(field=>field.name&&!field.matches(':disabled'));
        return fields.length===2&&fields.every(field=>field.matches('input[type="hidden"]'))&&
          fields.some(field=>field.name==='id'&&field.value===cmid)&&
          fields.some(field=>field.name==='action'&&field.value==='editsubmission');
      }catch{return false;}
    });
    return add?'add_submission':undefined;
  }

  function bodyClassTokens(body) {
    if(!body)return [];
    const splitAscii=raw=>raw.split(/[\t\n\f\r ]+/).filter(Boolean);
    if(typeof body.getAttribute==='function'){
      const raw=body.getAttribute('class');
      return typeof raw==='string'?splitAscii(raw):[];
    }
    if(typeof body.className==='string')return splitAscii(body.className);
    return [...(body.classList||[])];
  }
  function hasUniqueBodyToken(tokens,prefix,expected) {
    const matches=tokens.filter(name=>name.startsWith(prefix));
    return matches.length===1&&matches[0]===expected;
  }

  function assignmentEvaluation(main,normalize,evidence,strict=true) {
    // Moodle renders the grade and its date together in the feedback table.
    const tables=[...main.querySelectorAll('.feedback .feedbacktable table, .feedback table.feedbacktable')].filter(table=>
      !hiddenEvidence(table)&&!table.closest(assignmentExcluded+', .submissionstatustable, [aria-busy="true"]'));
    const reports=tables.map(table=>{
      const rows=[...table.rows].filter(row=>row.cells.length===2&&[...row.cells].every(visibleAssignmentCell));
      const gradeRows=rows.filter(row=>/^(Grade|Calificación)$/i.test(normalize(row.cells[0].textContent)));
      const dates=rows.filter(row=>/^(Graded on|Calificado sobre)$/i.test(normalize(row.cells[0].textContent)));
      if(!gradeRows.length)return null;
      if(gradeRows.length!==1)return false;
      const text=normalize(gradeRows[0].cells[1].textContent);
      if(!text||/^[-–—]$/.test(text))return null;
      const grade=gradeText(text);
      return grade&&dates.length===1&&/\d/.test(normalize(dates[0].cells[1].textContent))?grade:false;
    }).filter(value=>value!==null);
    if(reports.length>1||reports[0]===false){
      if(strict)throw problem('STATE_UNKNOWN',evidence);
      return undefined;
    }
    return reports[0];
  }

  function assignmentEditing(main,origin,cmid,normalize,statusNodes) {
    const excluded='#intro, .intro, .description, .activity-description, .feedback, .assignsubmission, aside, nav, footer, [aria-busy="true"]';
    const visible=node=>!hiddenEvidence(node)&&!node.closest(excluded);
    const summaries=[...main.querySelectorAll('.submissionstatustable')].filter(visible);
    if(summaries.length!==1||!statusNodes.some(node=>summaries[0].contains(node)&&visible(node)&&
      (node.matches('.submissionstatussubmitted')||/^(Enviado para calificar|Submitted for grading)$/i.test(normalize(node.textContent)))))return;
    if([...main.querySelectorAll('[aria-busy="true"]')].some(node=>!hiddenEvidence(node)))return;

    // Moodle renders the explicit lock in the student's submission summary.
    const locked=[...summaries[0].querySelectorAll('.submissionlocked')].some(node=>visible(node)&&
      /^(This assignment is not accepting submissions|Submission changes not allowed|Esta tarea no acepta entregas|No se permiten cambios en las entregas)\.?$/i.test(normalize(node.textContent)));
    const editLabel=/^(Edit submission|Editar entrega)$/i;
    const controls=[...main.querySelectorAll('a[href], button, input[type="submit"]')].filter(control=>
      visible(control)&&!control.closest('.submissionstatustable')&&
      editLabel.test(normalize(control.value||control.textContent)));
    const states=new Set(controls.map(control=>{
      const link=control.matches('a[href]');
      const form=control.form;
      if(!link&&(!control.matches('button[type="submit"], button:not([type]), input[type="submit"]')||
        !form||form.method!=='get'||!main.contains(form)||!visible(form)||form.closest('.submissionstatustable')||
        control.hasAttribute('formaction')||control.hasAttribute('formmethod')))return 'ambiguous';
      try{
        const url=new URL(link?control.getAttribute('href'):form.getAttribute('action'),origin);
        if(url.origin!==origin||url.pathname!=='/mod/assign/view.php'||url.hash||url.username||url.password||
          (!link&&url.search))return 'ambiguous';
        const fields=link?[...url.searchParams]:[...form.elements].filter(field=>field.name).map(field=>
          field.matches('input[type="hidden"]:not(:disabled)')?[field.name,field.value]:[]);
        if(fields.length!==2||!fields.some(([name,value])=>name==='id'&&value===cmid)||
          !fields.some(([name,value])=>name==='action'&&value==='editsubmission'))return 'ambiguous';
        return control.matches(':disabled')||control.closest('[aria-disabled="true"], .disabled')||
          form?.closest('[aria-disabled="true"], .disabled')?'disabled':'enabled';
      }catch{return 'ambiguous';}
    }));
    if(locked)states.add('disabled');
    if(states.size===1&&states.has('enabled'))return 'edit_submission';
    if(states.size===1&&states.has('disabled'))return 'no_edit_submission';
    if(states.size)return;

    // Only report a missing option after both the student status row and the end of the view are present.
    const footers=main.ownerDocument.querySelectorAll('#page-footer');
    if(footers.length!==1||main.contains(footers[0])||!(main.compareDocumentPosition(footers[0])&Node.DOCUMENT_POSITION_FOLLOWING))return;
    const [summary]=summaries;
    const rows=[...summary.querySelectorAll('tr')].filter(row=>visible(row)&&row.cells.length===2&&
      /^(Submission status|Estado de la entrega|Estado de entrega)$/i.test(normalize(row.cells[0].textContent)));
    if(rows.length!==1||!visible(rows[0].cells[1])||
      !/^(Enviado para calificar|Submitted for grading)$/i.test(normalize(rows[0].cells[1].textContent)))return;
    if([...main.querySelectorAll('.submissionlocked, .availabilityinfo, .alert-warning, .alert-danger')].some(node=>visible(node))||
      [...main.querySelectorAll('a, button, input, [role="button"], form[action]')].some(node=>
        !node.closest('#intro, .intro, .description, .activity-description, .feedback, .assignsubmission, aside, nav, footer')&&(
          /^(Edit submission|Editar entrega|Modificar entrega)$/i.test(normalize(node.value||node.textContent))||
          node.matches('input[name="action"][value="editsubmission"]')||
          ['href','action','formaction'].some(attr=>/[?&]action=editsubmission(?:[&#]|$)/i.test(node.getAttribute(attr)??'')))))return;
    return 'no_edit_option';
  }

  function mooveQuizStates(list,normalize) {
    const headings=new Set();
    const cards=[];
    // Moove overrides the quiz templates with a dedicated list and paired status fields.
    for(const wrapper of list.children){
      const card=wrapper.querySelector(':scope > .rounded.border');
      const title=card?.querySelector(':scope > h4.card-title');
      if(!title||hiddenEvidence(title))continue;
      const name=normalize(title.textContent).toLowerCase();
      if(!/^(Intento|Attempt) [1-9]\d*$/i.test(name))continue;
      if(headings.has(name))return [];
      headings.add(name);
      const fields=card.querySelectorAll(':scope > .moove-summary-table.quizreviewsummary > .moove-quizreviewsummary > .moove-infobox');
      const entries=[...fields].filter(field=>[...field.children].some(label=>
        label.matches('.moove-infobox-title')&&/^(Estado|State|Status)$/i.test(normalize(label.textContent))));
      if(entries.length!==1)continue;
      const [label,value]=entries[0].children;
      if(entries[0].children.length!==2||!label.matches('h5.moove-infobox-title')||
        !value.matches('.moove-infobox-content--small')||[label,value].some(hiddenEvidence)||
        [...label.querySelectorAll('*'),...value.querySelectorAll('*')].some(hiddenEvidence))continue;
      cards.push(normalize(value.textContent));
    }
    return cards;
  }

  const quizMonths='enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
  const discoveredDateExcluded='#intro, .intro, .activity-description, .description, .comment-area, .comments, .comment-list, .submissionstatustable, .feedback, .feedbacktable, .quizteacherfeedback, .quizgradefeedback, .usertext, .no-overflow, blockquote, aside, nav, footer, form, [aria-busy="true"]';
  function parseEcuadorDate(value) {
    const parts=value.match(/^(?:lunes|martes|miércoles|jueves|viernes|sábado|domingo), (\d{1,2}) de ([a-z]+) de (\d{4}), (\d{1,2}):(\d{2})$/i);
    if(!parts)return null;
    const [,day,month,year,hour,minute]=parts;
    const monthIndex=quizMonths.indexOf(month.toLowerCase());
    // Moodle UG displays this localized window in Ecuador time.
    const wall=new Date(Date.UTC(+year,monthIndex,+day,+hour,+minute));
    if(+year<2000||monthIndex<0||wall.getUTCMonth()!==monthIndex||wall.getUTCDate()!==+day||
      +hour>23||+minute>59||!value.toLowerCase().startsWith(wall.toLocaleDateString('es-EC',{weekday:'long',timeZone:'UTC'})+','))return null;
    return wall.getTime()+5*3600e3;
  }
  function activityWindow(doc,normalize,trace,closed=false,includeDue=false,strictLabels=false) {
    const campusBlock='header#page-header [data-region="header-extras-container"] .header-extra [data-activityname] > [data-region="activity-dates"]';
    const standardBlock=':is([data-for="page-activity-header"], .activity-header, [data-region="activity-information"]) [data-region="activity-dates"]';
    const excluded=strictLabels?discoveredDateExcluded:'.activity-description, #intro, .description, aside, nav, footer, form';
    const blocks=[...doc.querySelectorAll(closed?campusBlock:standardBlock+', '+campusBlock)].filter(n=>
      !hiddenEvidence(n)&&!n.closest(excluded));
    if(trace)trace.header=blocks.length===1?'found':blocks.length?'multiple':'missing';
    if(blocks.length!==1)return null;
    if(trace)trace.headerLocation=doc.querySelector('#region-main')?.contains(blocks[0])?'inside_main':'outside_main';
    const block=blocks[0], campus=block.matches(campusBlock);
    if(campus){
      const titles=[...block.closest('header#page-header').querySelectorAll('.page-header-headings h1')].filter(n=>!hiddenEvidence(n));
      const title=normalize(titles[0]?.textContent??'');
      if(titles.length!==1||!title||title!==normalize(block.parentElement.getAttribute('data-activityname'))){
        if(trace)trace.header='activity_mismatch';
        return null;
      }
    }
    const labelSelector=campus?':scope > .date-item > span.date-item-label':'strong';
    const openingLabel=closed?'abrió:':'abre:', closingLabel=closed?'cerró:':'cierra:';
    const dates={}, seen=new Set();
    let invalid=false;
    if(trace){trace.opening='missing';trace.closing='missing';}
    for(const label of block.querySelectorAll(labelSelector)){
      if(hiddenEvidence(label))continue;
      const textLabel=normalize(label.textContent).toLowerCase();
      const extraMap=includeDue?{'apertura:':openingLabel,'cierre:':closingLabel}:{};
      const name=strictLabels?({'abrió:':openingLabel,'cerró:':closingLabel,'vencimiento:':'fecha de entrega:',...extraMap}[textLabel]??textLabel):textLabel;
      if(![openingLabel,closingLabel].includes(name)&&!(includeDue&&['fecha de entrega:','vencimiento:'].includes(name))){
        if(closed&&['abre:','cierra:'].includes(name))invalid=true;
        continue;
      }
      const row=label.parentElement;
      const field=name===openingLabel?'opening':name===closingLabel?'closing':'due';
      if(trace)trace[field]=seen.has(name)?'duplicate':'invalid';
      if(seen.has(name)||row===blocks[0]||row.querySelectorAll(campus?'span.date-item-label':'strong').length!==1||
        [...row.querySelectorAll('*')].some(hiddenEvidence)){invalid=true;seen.add(name);continue;}
      seen.add(name);
      const value=campus?normalize([...row.childNodes].filter(node=>node.nodeType===3).map(node=>node.textContent).join(' ')):
        normalize(row.textContent).slice(textLabel.length).trim();
      if(campus&&(row.children.length!==1||row.firstElementChild!==label)){invalid=true;continue;}
      const parsed=parseEcuadorDate(value);
      if(parsed===null){invalid=true;continue;}
      dates[name]=parsed;
      if(trace)trace[field]=field==='opening'?(dates[name]>Date.now()?'future':'elapsed'):'valid';
    }
    const openAt=dates[openingLabel],closeAt=dates[closingLabel];
    const ordered=openAt<closeAt;
    if(trace)trace.dateOrder=openAt&&closeAt?(ordered?'valid':'invalid'):'unknown';
    const dueFields=[dates['fecha de entrega:'],dates['vencimiento:']].filter(Boolean);
    return {openAt,closeAt,valid:!invalid&&ordered,invalid,dueAt:!invalid&&dueFields.length===1?dueFields[0]:undefined};
  }
  function quizSchedule(doc,cmid,normalize,expectedCloseAt,trace,closed=false) {
    const moduleMatches=positiveId(cmid)&&[...doc.body.classList].filter(c=>c.startsWith('cmid-')).join(' ')==='cmid-'+cmid;
    if(trace)trace.moduleMatches=moduleMatches;
    if(!moduleMatches&&!trace)return null;
    const window=activityWindow(doc,normalize,trace,closed);
    if(!window)return null;
    const {openAt,closeAt,valid}=window;
    const matches=Math.floor(expectedCloseAt/60000)*60000===closeAt;
    if(trace){
      trace.calendarClose=expectedCloseAt==null?'missing':!closeAt?'unknown':matches?'match':'mismatch';
    }
    return valid&&moduleMatches&&
      (closed?closeAt<=Date.now()&&(expectedCloseAt==null||matches):matches)?{openAt}:null;
  }

  function quizReturnOnly(main,origin,normalize) {
    const blocks=[...main.querySelectorAll('.quizattempt')];
    if(blocks.length!==1||hiddenEvidence(blocks[0])||
      blocks[0].closest('.activity-description, .description, .intro, #intro, nav, aside, form'))return false;
    const block=blocks[0], forms=block.querySelectorAll('form');
    if(forms.length!==1)return false;
    const form=forms[0], controls=[...form.elements];
    const buttons=controls.filter(node=>node.matches('button[type="submit"], input[type="submit"]'));
    if(form.getAttribute('method')?.toLowerCase()!=='get'||hiddenEvidence(form)||buttons.length!==1||
      block.querySelectorAll('a, button, input, textarea, select').length!==controls.length||
      controls.some(node=>node!==buttons[0]&&!node.matches('input[type="hidden"]')))return false;
    const button=buttons[0];
    if(hiddenEvidence(button)||button.matches(':disabled, [formaction], [formmethod]')||
      !/^(Volver al curso|Back to the course)$/i.test(normalize(button.tagName==='INPUT'?button.value:button.textContent))||
      normalize(block.textContent)!==normalize(form.textContent)||
      normalize(form.textContent)!==normalize(button.textContent))return false;
    try{
      const url=new URL(form.getAttribute('action'),origin);
      return url.origin===origin&&url.pathname==='/course/view.php'&&!url.username&&!url.password;
    }catch{return false;}
  }

  function recognize(doc, mod, userId, origin, cmid, expectedCloseAt, traceActivity=false, facts) {
    checkIdentity(doc,userId);
    const normalize=s=>s.replace(/\s+/g,' ').trim();
    const main=doc.querySelector('#region-main, main, [role="main"]');
    const bodyId=doc.body?.id||'';
    let pageView='unmarked';
    if(bodyId===`page-mod-${mod}-view`)pageView='view';
    else if(bodyId.startsWith(`page-mod-${mod}-`))pageView='subview';
    else if(bodyId.startsWith('page-'))pageView='other';
    const evidence={identity:'match',pageView,hasMain:!!main,hasFooter:!!doc.querySelector('#page-footer'),mainBusy:!!main?.matches('[aria-busy="true"]')};
    if(pageView==='subview'||pageView==='other')throw problem('VIEW_MISMATCH',evidence);
    let done,absence,grade,available,evaluationGrade,noOnlineSubmission,quizOpenAt,quizOpening,assignAvailability,assignGroup;
    if(mod==='assign') {
      const statusExcluded=assignmentExcluded+', .feedback, .feedbacktable, .assignsubmission';
      const noOnlineExcluded=statusExcluded+', [aria-busy="true"]';
      const noOnlineDescendantExcluded=noOnlineExcluded+', script, style, template, noscript';
      const noOnlineText=/^(?:Esta tarea no requiere que usted env[ií]e nada de forma online|This assignment does not require you to submit anything online)\.?$/i;
      const submittedText=/^(Enviado para calificar|Submitted for grading)$/i;
      const notSubmittedText=/^(No submissions have been made yet|Nothing has been submitted for this assignment|No attempt|No se ha enviado nada en esta tarea|Todavía no se han realizado envíos|Sin entrega|No entregado|Borrador(?: \(no enviado\))?|Draft(?: \(not submitted\))?|Reopened|Reabierto)\.?$/i;
      const isEligibleNoOnlineNode=n=>Boolean(main&&main.contains(n)&&!n.closest(noOnlineExcluded)&&!hiddenEvidence(n));
      const candidates=[...doc.querySelectorAll('.submissionstatussubmitted, .submissionstatusnew, .submissionstatusdraft, .submissionstatusreopened, .submissionstatus')];
      const statusRowCells=new Set();
      const excludedStatusRows=[];
      const untrustedRows=[];
      const isInsideExcludedStatusRow=node=>excludedStatusRows.some(row=>row.contains(node));
      for(const row of doc.querySelectorAll('.submissionstatustable tr')) {
        const cells=[...row.children];
        if(cells.length===2 && /^(Submission status|Estado de la entrega|Estado de entrega)$/i.test(normalize(cells[0].textContent))){
          const valueCell=cells[1];
          if(!candidates.includes(valueCell))candidates.push(valueCell);
          const readable=cells.every(visibleAssignmentCell);
          if(readable&&isEligibleNoOnlineNode(row)&&!isInsideExcludedStatusRow(row)&&
            cells.every(cell=>isEligibleNoOnlineNode(cell)&&!cell.querySelector(noOnlineDescendantExcluded))){
            statusRowCells.add(valueCell);
          }else{
            excludedStatusRows.push(row);
            if(!readable||noOnlineText.test(normalize(valueCell.textContent)))untrustedRows.push(row);
          }
        }
      }
      // Keep the raw count for diagnostics. A class outside the main view cannot supply a result.
      const nodes=candidates.filter(node=>statusRowCells.has(node)||(
        (!main||main.contains(node))&&!main?.closest('[aria-busy="true"]')&&!node.closest(statusExcluded)&&
        !untrustedRows.some(row=>row.contains(node))&&visibleAssignmentCell(node)&&
        (isEligibleNoOnlineNode(node)||!noOnlineText.test(normalize(node.textContent)))));
      evidence.statusNodes=candidates.length;
      const values=[];
      const eligibleNodes=[];
      const eligibleValues=[];
      let hasConflict=false;
      let hasEligibleConflict=false;
      let sawNoOnline=false;
      for(const n of nodes){
        const text=normalize(n.textContent);
        const eligible=isEligibleNoOnlineNode(n)&&!isInsideExcludedStatusRow(n);
        if(eligible)eligibleNodes.push(n);
        const submitted=n.classList.contains('submissionstatussubmitted');
        const pending=['submissionstatusnew','submissionstatusdraft','submissionstatusreopened'].some(c=>n.classList.contains(c));
        const classSignal=submitted?true:pending?false:null;
        const textSignal=submittedText.test(text)?true
          :notSubmittedText.test(text)?false
          :(eligible&&statusRowCells.has(n)&&noOnlineText.test(text))?'no_online':null;
        if(textSignal==='no_online')sawNoOnline=true;
        const conflict=(submitted&&pending)||(classSignal!==null&&textSignal!==null&&classSignal!==textSignal);
        if(conflict){
          hasConflict=true;
          if(eligible)hasEligibleConflict=true;
        }
        const resolved=classSignal!==null?classSignal:textSignal;
        if(resolved!==null){
          values.push(resolved);
          if(eligible)eligibleValues.push(resolved);
        }
      }
      if(!candidates.length)throw problem('SELECTOR_MISSING',evidence);
      if(sawNoOnline){
        if(hasEligibleConflict||statusRowCells.size!==1||
          eligibleNodes.length!==1||eligibleValues.length!==1||eligibleValues[0]!=='no_online')
          throw problem('STATE_UNKNOWN',evidence);
        noOnlineSubmission=true;
      }else{
        if(hasConflict||!values.length||new Set(values).size!==1)throw problem('STATE_UNKNOWN',evidence);
        noOnlineSubmission=false;
      }
      done=noOnlineSubmission?false:values[0];
      if(done&&pageView==='view'&&main&&!evidence.mainBusy)grade=assignmentGrade(main,normalize);
      const ready=pageView==='view'&&main&&!main.closest('[aria-busy="true"]');
      const bodyTokens=bodyClassTokens(doc.body);
      const cmTypes=bodyTokens.filter(name=>name.startsWith('cm-type-'));
      const moduleMatches=!!positiveId(cmid)&&Number.isSafeInteger(Number(cmid))&&
        hasUniqueBodyToken(bodyTokens,'cmid-','cmid-'+cmid)&&
        (cmTypes.length===0||(cmTypes.length===1&&cmTypes[0]==='cm-type-assign'));
      if(noOnlineSubmission){
        if(!ready||!moduleMatches)throw problem('VIEW_MISMATCH',evidence);
        const hasSubmissionAction=assignmentAvailability(main,origin,cmid,normalize)!==undefined||
          [...main.querySelectorAll('button, input[type="submit"], a[href], form[action], input[name="action"]')].some(node=>{
            if(hiddenEvidence(node)||node.closest('#intro, .intro, .description, .activity-description, aside, nav, footer'))return false;
            return /^(?:add|edit)submission$/i.test(node.value??'')||
              ['href','action','formaction'].some(attr=>/(?:[?&]action=(?:add|edit)submission(?:[&#]|$))/i.test(node.getAttribute(attr)??''))||
              /^(?:Add submission|Edit submission|Agregar entrega|Añadir entrega|Editar entrega)$/i.test(normalize(node.value||node.textContent));
          });
        if(hasSubmissionAction)throw problem('STATE_UNKNOWN',evidence);
      }
      if(done&&ready&&moduleMatches)assignAvailability=assignmentEditing(main,origin,cmid,normalize,nodes);
      if(traceActivity)assignGroup={view:pageView,hasMain:!!main,moduleMatches,eligible:!!(ready&&moduleMatches&&!done&&!noOnlineSubmission),
        hasStatusTable:!!main?.querySelector('.submissionstatustable'),groupNotice:'not_checked',state:done?'submitted':noOnlineSubmission?'no_online_submission':'no_submission'};
      if(!done&&ready){
        if(noOnlineSubmission){
          evaluationGrade=assignmentEvaluation(main,normalize,evidence,false);
        }else{
          if(moduleMatches)assignAvailability=assignmentAvailability(main,origin,cmid,normalize,assignGroup);
          const submissionRows=[...main.querySelectorAll('.submissionstatustable tr')].filter(row=>
            row.cells.length===2&&nodes.includes(row.cells[1])&&
            /^(Submission status|Estado de la entrega|Estado de entrega)$/i.test(normalize(row.cells[0].textContent)));
          const submissionText=normalize(submissionRows[0]?.cells[1].textContent??'');
          if(submissionRows.length===1&&/^(Todavía no se han realizado envíos|No se ha enviado nada en esta tarea|No submissions have been made yet|Nothing has been submitted for this assignment|No attempt|Sin entrega|No entregado)\.?$/i.test(submissionText)) {
            evaluationGrade=assignmentEvaluation(main,normalize,evidence,true);
            const row=submissionRows[0];
            if(moduleMatches&&!evaluationGrade&&!assignAvailability&&nodes.length===1&&nodes[0]===row.cells[1]&&
              !row.closest('#intro, .intro, .description, .activity-description, aside, nav, footer, form, [aria-busy="true"]')&&
              ![...main.querySelectorAll('.alert, .submissionstatustable .teamname, .availabilityinfo, input[name="action"], button, input[type="submit"], a[href], form[action]')].some(node=>{
                if(hiddenEvidence(node)||node.closest('#intro, .intro, .description, .activity-description, aside, nav, footer'))return false;
                return node.matches('.alert, .availabilityinfo')||(node.matches('.teamname')&&!assignmentGroupName(node,normalize))||
                  /^(?:add|edit)submission$/i.test(node.value??'')||
                  ['href','action','formaction'].some(attr=>/(?:[?&]action=(?:add|edit)submission(?:&|$))/i.test(node.getAttribute(attr)??''))||
                  /^(?:Add submission|Edit submission|Agregar entrega|Añadir entrega|Editar entrega)$/i.test(normalize(node.value||node.textContent));
              }))assignAvailability='no_submission_option';
            if(evaluationGrade&&!moduleMatches)throw problem('VIEW_MISMATCH',evidence);
          }
        }
      }
      if(assignGroup)assignGroup.result=noOnlineSubmission?(evaluationGrade?'no_online_graded':'no_online_submission'):evaluationGrade?'graded_without_submission':assignAvailability??'none';
    }else if(mod==='quiz') {
      const table=doc.querySelector('table.quizattemptsummary');
      const rows=table?[...table.querySelectorAll('tbody tr')]:[];evidence.attemptRows=rows.length;
      // Match a whole status line/cell, never a question title containing "Finished".
      const headers=table?[...table.querySelectorAll('thead th')]:[];
      const statusColumn=headers.findIndex(h=>/^(State|Status|Estado)$/i.test(normalize(h.textContent)));
      const states=statusColumn<0?[]:rows.flatMap(r=>{const td=r.children[statusColumn];return td?td.innerHTML.split(/<br\s*\/?\s*>/i).map(part=>{const holder=doc.createElement('div');holder.innerHTML=part;return normalize(holder.textContent);}):[];});
      const summaries=[...doc.querySelectorAll('table.quizreviewsummary')];
      const statusRows=summaries.flatMap(summary=>[...summary.querySelectorAll('tr')]).filter(r=>/^(Status|State|Estado)$/i.test(normalize(r.querySelector('th')?.textContent||'')));
      states.push(...statusRows.map(r=>normalize(r.querySelector('td')?.textContent||'')));
      evidence.attemptRows+=statusRows.length;
      evidence.attemptSummaries=summaries.length;
      const quizMain=doc.querySelector('#region-main')||main;
      const lists=[...quizMain?.querySelectorAll('.moove-attempts-list')??[]];
      if(lists.length){
        evidence.attemptCardLists=lists.length;
        const ids=[...doc.body.classList].filter(name=>name.startsWith('cmid-'));
        if(pageView==='view'&&/^[1-9]\d*$/.test(cmid||'')&&ids.length===1&&ids[0]==='cmid-'+cmid&&
          !quizMain.closest('[aria-busy="true"]')&&lists.length===1&&!hiddenEvidence(lists[0])&&
          !lists[0].closest('.activity-description, .description, .intro, #intro, .quizteacherfeedback, .quizgradefeedback, nav, aside, form')){
          const cardStates=mooveQuizStates(lists[0],normalize);
          evidence.attemptCardStates=cardStates.length;
          states.push(...cardStates);
        }
      }
      if(states.some(t=>/^(Finalizado|Finalizados|Finished|Terminados|Terminado)$/i.test(t)))done=true;
      else if(states.some(t=>/^(En curso|In progress|Nunca enviado|Never submitted|Vencido|Overdue)$/i.test(t))){
        done=false;
        if(facts&&states.length&&states.every(t=>/^(En curso|In progress)$/i.test(t)))facts.participation='in_progress';
      }
      else {
        const scope=main||doc.body;
        const absenceNodes=[...scope.querySelectorAll(facts?'p, h3, .box, .quizattempt .alert':'p, h3, .box')];
        const explicitNone=node=>!hiddenEvidence(node)&&
          /^(No attempts have been made(?: yet)?\.?|No se han realizado intentos\.?|Todavía no se han hecho intentos\.?)$/i.test(normalize(node.textContent));
        const trustedNone=node=>(node.parentElement===scope||node.closest('.quizattempt'))&&
          !node.closest('#intro, .intro, .description, .activity-description, aside, nav, footer, form, [aria-busy="true"]')&&explicitNone(node);
        const noAttempts=absenceNodes.some(explicitNone);
        const hasAttemptLink=[...scope.querySelectorAll('a[href]')].some(link=>{
          try{
            const url=new URL(link.getAttribute('href'),`${origin}/mod/quiz/view.php`);
            return url.origin===origin&&/^\/mod\/quiz\/(attempt|review|summary)\.php$/.test(url.pathname);
          }catch{return false;}
        });
        // Moodle uses a distinct label for the first attempt, another attempt and resuming one.
        const start=main?.querySelector('.quizstartbuttondiv [type="submit"]');
        const action=start?.form?.getAttribute('action');
        let quizStart=start?'other':'missing';
        const label=start?normalize(start.tagName==='INPUT'?start.value:start.textContent):'';
        let actionUrl;
        if(action){
          try{
            actionUrl=new URL(action,`${origin}/mod/quiz/view.php`);
            if(actionUrl.origin===origin && actionUrl.pathname==='/mod/quiz/startattempt.php'){
              if(/^(Attempt quiz|Intentar resolver el cuestionario|Intentar el cuestionario)$/i.test(label))quizStart='first';
              else if(/^(Continue (your )?attempt|Continuar (con )?(el|su) intento|Continuar el último intento)$/i.test(label))quizStart='resume';
              else if(/^(Re-attempt quiz|Volver a intentar (resolver )?el cuestionario|Realizar un nuevo intento|Reintentar el cuestionario)$/i.test(label))quizStart='reattempt';
            }
          }catch{}
        }
        const localized=/^Intento de cuestionario$/i.test(label);
        if(localized||quizStart==='first'){
          const reason=localizedFirstAttemptReason(start,actionUrl,main,origin,cmid,normalize,hasAttemptLink,localized);
          if(reason){evidence.quizStartReason=reason;quizStart='other';}
          else quizStart='first';
        }
        const notices=[...main?.querySelectorAll('.quizattempt p, .quizattempt .alert, .quizinfo p, .quizinfo .alert')??[]]
          .filter(n=>!hiddenEvidence(n));
        const restriction=pageView==='view'&&notices.some(n=>
          /^(?:This quiz is currently not available|(?:Este|El) cuestionario no está disponible en este momento|This quiz is closed|Este cuestionario está cerrado|This quiz is not yet open|(?:Este|El) cuestionario aún no está abierto|Access restricted|Acceso restringido)\.?$/i.test(normalize(n.textContent)));
        const ambiguousNotice=[...main?.querySelectorAll('.quizattempt p, .quizattempt .alert, .quizinfo .alert, .availabilityinfo')??[]]
          .some(n=>!hiddenEvidence(n)&&normalize(n.textContent)!==''&&!(facts&&trustedNone(n)));
        if(!start&&[...main?.querySelectorAll('.quizattempt .alert')??[]].some(n=>!facts||!trustedNone(n)))quizStart='restricted';
        evidence.quizStart=quizStart;
        if(ambiguousNotice&&!restriction)evidence.quizNotice='ambiguous';
        const explicitAbsence=noAttempts && quizStart==='missing';
        available=pageView==='view'&&quizStart==='first'&&!restriction&&!ambiguousNotice;
        const noVisibleHistory=!table&&!summaries.length&&!lists.length&&!hasAttemptLink;
        if(noVisibleHistory&&pageView==='view'&&quizMain&&!quizMain.closest('[aria-busy="true"]')&&
          !noAttempts&&!start&&!restriction&&!ambiguousNotice&&
          [...quizMain.querySelectorAll('.quizinfo')].some(node=>!hiddenEvidence(node))&&
          !quizMain.querySelector('form[action*="startattempt.php"], form[action*="/quiz/attempt.php"]')&&
          quizReturnOnly(quizMain,origin,normalize)&&quizSchedule(doc,cmid,normalize,expectedCloseAt,null,true)){
          done=false;
          absence='quiz_closed_unknown';
        }else if(noVisibleHistory&&!evidence.mainBusy&&(restriction||explicitAbsence||available)){
          done=false;
          const temporal=/^(?:This quiz is currently not available|(?:Este|El) cuestionario no está disponible en este momento|This quiz is not yet open|(?:Este|El) cuestionario aún no está abierto)\.?$/i;
          const temporalNotice=notices.some(n=>n.closest('.quizattempt')&&temporal.test(normalize(n.textContent)));
          const conflictingNotice=[...main?.querySelectorAll('.availabilityinfo, .quizattempt p, .quizattempt .alert, .quizinfo .alert')??[]]
            .some(n=>{const text=normalize(n.textContent);return !hiddenEvidence(n)&&text!==''&&!temporal.test(text)&&!(facts&&trustedNone(n));});
          const qualifies=restriction&&temporalNotice&&!start&&!conflictingNotice;
          if(traceActivity&&restriction)quizOpening={
            restriction:conflictingNotice?'other_or_conflicting':temporalNotice?'temporal_notice':'unrecognized_location',
            attempts:noAttempts?'explicitly_none':'absence_not_confirmed',
            startControl:!!start,
          };
          if(qualifies||quizOpening){
            const schedule=quizSchedule(doc,cmid,normalize,expectedCloseAt,quizOpening);
            if(qualifies&&schedule?.openAt>Date.now())quizOpenAt=schedule.openAt;
          }
          absence=restriction?(quizOpenAt?(noAttempts?'quiz_not_yet_open':'quiz_scheduled'):'quiz_unavailable'):'quiz_no_attempts';
          if(facts&&!conflictingNotice&&absenceNodes.some(trustedNone))
            facts.participation='no_attempts';
        }else throw problem(table||summaries.length||lists.length?'STATE_UNKNOWN':'SELECTOR_MISSING',evidence);
      }
      if(done&&pageView==='view'&&main&&!main.closest('[aria-busy="true"]')&&positiveId(cmid)&&
        [...doc.body.classList].filter(name=>name.startsWith('cmid-')).join(' ')==='cmid-'+cmid){
        const headings=[...main.querySelectorAll('.generalbox.feedback > :is(h2,h3,h4,h5,h6)')].filter(node=>
          !hiddenEvidence(node)&&![...node.querySelectorAll('*')].some(hiddenEvidence)&&
          !node.closest('#intro, .intro, .activity-description, .description, .quizteacherfeedback, .quizgradefeedback, aside, nav, form'));
        const values=headings.map(node=>normalize(node.textContent).match(
          /^(?:Su calificación final en este cuestionario es|Your final grade for this quiz is)\s+(-?\d+(?:[.,]\d+)?\s*\/\s*\d+(?:[.,]\d+)?)\.?$/i)?.[1]).filter(Boolean);
        if(values.length===1)grade=gradeText(values[0]);
      }
    }else throw problem('HTML_INCOMPATIBLE');
    return {done,source:'moodle',t:Date.now(),...(absence?{absence}:{}),...(available?{available:true}:{}),...(grade?{grade}:{}),...(noOnlineSubmission?{noOnlineSubmission:true}:{}),...(evaluationGrade?{evaluationGrade}:{}),...(quizOpenAt?{quizOpenAt}:{}),...(quizOpening?{quizOpening}:{}),...(assignAvailability?{assignAvailability}:{}),...(assignGroup?{assignGroup}:{})};
  }
  // Negative check at the acquisition boundary. No new quiz states, translations or permissions.
  function assertQuizSource(doc,status){
    const regions=doc.querySelectorAll('#region-main');
    const mains=regions.length?regions:doc.querySelectorAll('main, [role="main"]');
    // Legacy calendar responses can have a single attempts table directly under an unmarked body.
    // The catalogue has already required a unique marked view in discoveredDestination.
    const legacy=!mains.length&&doc.body&&!doc.body.id&&!status.absence&&
      doc.querySelectorAll('table.quizattemptsummary, table.quizreviewsummary').length===1&&
      doc.querySelector('table.quizattemptsummary, table.quizreviewsummary').parentElement===doc.body;
    const main=legacy?doc.body:mains[0];
    if(!legacy&&(mains.length!==1||main!==doc.querySelector('#region-main, main, [role="main"]')))
      throw problem('VIEW_MISMATCH');
    if(hiddenEvidence(main)||main.closest('[aria-busy="true"]'))throw problem('VIEW_MISMATCH');

    const excluded='#intro, .intro, .activity-description, .description, .comment-area, .comments, .comment-list, '+
      '.quizteacherfeedback, .quizgradefeedback, nav, aside, footer, [aria-busy="true"]';
    const reject=quizIssue=>{throw problem('STATE_UNKNOWN',{quizIssue});};
    const requireSource=(node,control=false)=>{
      if(!node||!main.contains(node)||hiddenEvidence(node)||node.closest(excluded)||(!control&&node.closest('form')))
        reject('untrusted_source');
    };
    const checkText=node=>{
      requireSource(node);
      for(const child of node.querySelectorAll('*'))if(child.textContent.trim())requireSource(child);
    };
    const text=node=>node?.textContent.replace(/\s+/g,' ').trim()||'';
    const stateTitle=node=>/^(Status|State|Estado)$/i.test(text(node));
    if(!status.absence){
      // A review summary describes one attempt. The older attempts table has one attempt per row.
      for(const table of doc.querySelectorAll('table.quizreviewsummary')){
        const rows=[...table.querySelectorAll('tr')].filter(row=>stateTitle(row.querySelector('th')));
        if(rows.length>1)reject('conflict');
        for(const row of rows){
          checkText(row.querySelector('th'));
          checkText(row.querySelector('td'));
        }
      }
      const table=doc.querySelector('table.quizattemptsummary');
      if(table){
        const headers=[...table.querySelectorAll('thead th')];
        const column=headers.findIndex(stateTitle);
        if(column>=0){
          if(headers.filter(stateTitle).length!==1)reject('conflict');
          checkText(headers[column]);
          for(const row of table.querySelectorAll('tbody tr')){
            const cell=row.children[column];
            if(!cell)continue;
            checkText(cell);
            const lines=cell.innerHTML.split(/<br\s*\/?\s*>/i);
            if(lines.length>1&&lines.filter(line=>/^(Finalizados?|Finished|Terminados?|En curso|In progress|Nunca enviado|Never submitted|Vencido|Overdue)$/i
              .test(line.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim())).length>1)reject('conflict');
          }
        }
      }
      for(const list of main.querySelectorAll('.moove-attempts-list'))requireSource(list);
      if(status.grade)for(const heading of main.querySelectorAll('.generalbox.feedback > :is(h2,h3,h4,h5,h6)')){
        if(heading.closest('.comment-area, .comments, .comment-list, footer, [aria-busy="true"]'))reject('untrusted_source');
      }
      return;
    }
    if(status.available){
      const button=main.querySelector('.quizstartbuttondiv [type="submit"]');
      requireSource(button,true);
      if(!button.form?.contains(button))reject('untrusted_source');
      const limits=new Set();
      for(const node of main.querySelectorAll('.quizinfo, .quizinfo p')){
        const limit=/^Intentos permitidos\s*:\s*(\d+)$/i.exec(text(node));
        if(limit){checkText(node);limits.add(limit[1]);}
      }
      if(limits.size>1)reject('conflict');
    }
    if(status.absence==='quiz_no_attempts'&&!status.available){
      for(const node of main.querySelectorAll('p, h3, .box, .quizattempt .alert')){
        if(!hiddenEvidence(node)&&/^(No attempts have been made(?: yet)?\.?|No se han realizado intentos\.?|Todavía no se han hecho intentos\.?)$/i.test(text(node)))
          checkText(node);
      }
    }else if(!status.available&&status.absence!=='quiz_closed_unknown'){
      for(const node of main.querySelectorAll('.quizattempt p, .quizattempt .alert, .quizinfo p, .quizinfo .alert')){
        if(!hiddenEvidence(node)&&text(node))checkText(node);
      }
    }
  }

  const categories = Object.freeze(['proximas','atrasadas','entregadas','pendientes','desconocidas']);
  const activityTypes = Object.freeze(Object.keys(mods));
  const titleLimit = 80;
  const defaultTitle = 'Mis actividades · Campus UG Revamp';
  const datePresets=Object.freeze(['next-week','next-month','last-week','last-month']);

  function localDate(value) {
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
    const [year,month,day]=value.split('-').map(Number);
    const date=new Date(0);
    date.setFullYear(year,month-1,day);
    date.setHours(0,0,0,0);
    return year>0&&date.getFullYear()===year&&date.getMonth()===month-1&&date.getDate()===day?date:null;
  }

  function dateRange(value) {
    if(datePresets.includes(value?.preset))return {preset:value.preset};
    const from=localDate(value?.from)?value.from:'', to=localDate(value?.to)?value.to:'';
    return (from||to)&&(!from||!to||from<=to)?{from,to}:null;
  }

  function dateBounds(range, now=new Date()) {
    if(!range)return null;
    let from,to;
    if(range.preset){
      const today=new Date(now);
      today.setHours(0,0,0,0);
      const other=new Date(today), future=range.preset.startsWith('next-'), direction=future?1:-1;
      if(range.preset.endsWith('-week'))other.setDate(today.getDate()+7*direction);
      else{
        other.setDate(1);
        other.setMonth(other.getMonth()+direction+1,0);
        other.setDate(Math.min(other.getDate(),today.getDate()));
      }
      [from,to]=future?[today,other]:[other,today];
    }else{
      from=localDate(range.from);
      to=localDate(range.to);
    }
    if(to)to.setDate(to.getDate()+1);
    return {start:from?from.getTime()/1000:-Infinity,end:to?to.getTime()/1000:Infinity};
  }

  function filterPresentationRows(rows,types,bounds) {
    return rows.filter(({it})=>types.includes(it.mod)&&(!bounds||
      Number.isFinite(it.due)&&it.due>0&&it.due>=bounds.start&&it.due<bounds.end));
  }

  function presentation(value) {
    const saved = value?.schema === 1 ? value : {};
    const title = typeof saved.title === 'string' ? saved.title.slice(0,titleLimit).trim() : '';
    const secondTermStart=termBoundary(saved.secondTermStart)===null?null:saved.secondTermStart;
    return {
      schema:1,
      secondTermStart,
      termFocus:secondTermStart&&['p1','p2'].includes(saved.termFocus)?saved.termFocus:'all',
      position:['top','bottom','hidden'].includes(saved.position) ? saved.position : 'hidden',
      ...(saved.position==='hidden'&&saved.restoreStatusBelow===true?{restoreStatusBelow:true}:{}),
      mode:saved.mode === 'custom' ? 'custom' : 'tabs',
      categories:Array.isArray(saved.categories) ? categories.filter(id=>saved.categories.includes(id)) : ['proximas'],
      visibleTabs:Array.isArray(saved.visibleTabs) ? categories.filter(id=>saved.visibleTabs.includes(id)) : [...categories],
      activityTypes:Array.isArray(saved.activityTypes) ? activityTypes.filter(id=>saved.activityTypes.includes(id)) : [...activityTypes],
      dateRange:dateRange(saved.dateRange),
      title:title || defaultTitle,
      size:['compact','normal','wide'].includes(saved.size) ? saved.size : 'normal',
      limit:[5,10,30].includes(saved.limit) ? saved.limit : null,
      course:typeof saved.course === 'string' && /^\d{1,20}$/.test(saved.course) ? saved.course : 'all',
      autoRefreshMinutes:[0,10,15,30].includes(saved.autoRefreshMinutes) ? saved.autoRefreshMinutes : 10,
      appearance:['auto','light','dark'].includes(saved.appearance) ? saved.appearance : 'auto',
      ...(['small','large'].includes(saved.fontSize)?{fontSize:saved.fontSize}:{}),
    };
  }

  function matchesCategory(category, bucket, awaitingConfirmation=false) {
    return category==='pendientes'
      ? ['proximas','atrasadas','pendientes'].includes(bucket)||(bucket==='desconocidas'&&awaitingConfirmation)
      : category===bucket;
  }

  function presentationList(rows, selected) {
    const result = new Map();
    for(const {it,b,awaitingConfirmation} of rows){
      if(selected.some(category=>matchesCategory(category,b,awaitingConfirmation)))result.set(it.mod+':'+it.cmid,it);
    }
    const ascending = selected.some(id=>id==='proximas'||id==='pendientes');
    return [...result.values()].sort((a,b)=>{
      if(a.due==null||b.due==null)return Number(a.due==null)-Number(b.due==null);
      return ascending ? a.due-b.due : b.due-a.due;
    });
  }

  // Moodle due dates are epoch seconds. Validate the civil date before applying UTC−05.
  function termBoundary(value){
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000'))return null;
    const utc=Date.parse(value+'T00:00:00Z');
    if(!Number.isFinite(utc)||new Date(utc).toISOString().slice(0,10)!==value)return null;
    return (utc+mainlandOffset)/1000;
  }

  function termPresentation(rows,selected,prefs,now=Date.now()){
    const matching=presentationList(rows,selected);
    const limit=prefs.limit??matching.length;
    const boundary=['p1','p2'].includes(prefs.termFocus)?termBoundary(prefs.secondTermStart):null;
    if(boundary===null)return {list:matching.length>limit?matching.slice(0,limit):matching,total:matching.length};

    const buckets=new Map(rows.map(row=>[row.it,row]));
    const urgent=[], focused=[], other=[], undated=[];
    const prioritize=selected.some(id=>['proximas','pendientes','atrasadas'].includes(id));
    const horizon=now/1000+7*86400;
    let outside=0,overdueOutside=0;
    for(const it of matching){
      const {b,awaitingConfirmation}=buckets.get(it);
      if(!Number.isFinite(it.due)||it.due<=0){undated.push(it);continue;}
      const same=(it.due<boundary?'p1':'p2')===prefs.termFocus;
      if(!same){outside++;if(b==='atrasadas')overdueOutside++;}
      if(prioritize&&(b==='atrasadas'||it.due<=horizon&&matchesCategory('pendientes',b,awaitingConfirmation)))urgent.push(it);
      else if(same)focused.push(it);
      else other.push(it);
    }
    const ordered=urgent.concat(focused,other,undated);
    let hiddenPending=0;
    for(let i=limit;i<ordered.length;i++){
      const row=buckets.get(ordered[i]);
      if(matchesCategory('pendientes',row.b,row.awaitingConfirmation))hiddenPending++;
    }
    return {list:ordered.slice(0,limit),total:ordered.length,outside,overdueOutside,hiddenPending};
  }

  const DISCOVERED_LIMITS = Object.freeze({
    schema: 1,
    maxOptions: 250,
    maxPerCourse: 100,
    maxTotal: 300,
    maxTitleLength: 300
  });
  const discoveredMods = Object.freeze(['assign', 'quiz', 'feedback', 'choice']);
  const discoveredSourceMods = Object.freeze(['assign', 'quiz', 'feedback']);
  const discoveredModLabels = Object.freeze({ ...mods, choice: 'Consulta' });
  const discoveredKey = key => /^(assign|quiz|feedback|choice):[1-9]\d*$/.test(key);
  const validOrigin = origin => {
    if (typeof origin !== 'string') return false;
    try {
      const u = new URL(origin);
      return (u.protocol === 'https:' || u.protocol === 'http:') && u.origin === origin && !u.username && !u.password;
    } catch { return false; }
  };
  const cleanDiscoveredTitle = (value, mod) => {
    const text = typeof value === 'string'
      ? value.replace(/\s+/g, ' ').trim().slice(0, DISCOVERED_LIMITS.maxTitleLength).trim()
      : '';
    return text || discoveredModLabels[mod] || '';
  };
  function canonicalizeDiscoveredUrl(rawValue, origin) {
    const choiceParsed = canonicalizeChoiceUrl(rawValue, origin);
    if (choiceParsed) return choiceParsed;
    if (typeof rawValue !== 'string' || !validOrigin(origin)) return null;
    const trimmed = rawValue.trim();
    if (!trimmed || /[\s#%\u0000-\u001f\u007f\\]/.test(trimmed)) return null;
    let rel = null;
    if (trimmed.startsWith('/mod/')) rel = trimmed;
    else if (trimmed.startsWith(origin + '/mod/')) rel = trimmed.slice(origin.length);
    else return null;
    const match = /^\/mod\/(assign|quiz|feedback)\/view\.php\?([^?&]+(?:&[^?&]+)?)$/.exec(rel);
    if (!match) return null;
    const [, mod, rawQuery] = match;
    const pairs = rawQuery.split('&');
    let cmid = null, forceviewCount = 0;
    for (const pair of pairs) {
      const idMatch = /^id=([1-9]\d*)$/.exec(pair);
      if (idMatch) {
        if (cmid !== null) return null;
        cmid = idMatch[1];
      } else if (pair === 'forceview=1') {
        forceviewCount++;
        if (forceviewCount > 1) return null;
      } else {
        return null;
      }
    }
    if (!cmid || !Number.isSafeInteger(Number(cmid)) || String(Number(cmid)) !== cmid) return null;
    let url;
    try { url = new URL(trimmed, origin); } catch { return null; }
    if (url.origin !== origin || url.username || url.password || url.hash || url.pathname !== `/mod/${mod}/view.php`) return null;
    const canonical = `${origin}/mod/${mod}/view.php?id=${cmid}`;
    if (!allowsRequest(canonical, {}, origin)) return null;
    return { mod, cmid, key: `${mod}:${cmid}`, url: canonical };
  }

  const isStructurallyHidden = node => {
    if (!node || typeof node !== 'object') return true;
    if (typeof node.closest === 'function' &&
        node.closest('[hidden], [inert], [aria-hidden="true"], .d-none, .hidden, .visually-hidden, .sr-only, script, style, template, noscript')) {
      return true;
    }
    for (let el = node; el; el = el.parentElement) {
      if (el.hidden === true || el.inert === true) return true;
      if (typeof el.hasAttribute === 'function' && (el.hasAttribute('hidden') || el.hasAttribute('inert'))) return true;
      if (typeof el.getAttribute === 'function' && el.getAttribute('aria-hidden') === 'true') return true;
      if (el.style?.display === 'none' || ['hidden', 'collapse'].includes(el.style?.visibility)) return true;
    }
    return false;
  };
  const isStructurallyDisabled = node => {
    if (!node || typeof node !== 'object') return true;
    if (node.disabled === true) return true;
    if (typeof node.hasAttribute === 'function' && node.hasAttribute('disabled')) return true;
    if (typeof node.matches === 'function' && node.matches(':disabled')) return true;
    if (typeof node.closest === 'function' && node.closest('[disabled], [aria-disabled="true"], fieldset[disabled], optgroup[disabled]')) return true;
    for (let el = node.parentElement; el; el = el.parentElement) {
      if (el.disabled === true || (typeof el.hasAttribute === 'function' && el.hasAttribute('disabled'))) return true;
    }
    return false;
  };

  // Pure DOM extractor for select#jump-to-activity. Callers MUST still run checkIdentity(doc, userId)
  // before invoking this extractor; course membership remains provisional until verified on the target view.
  function extractCourseCatalog(doc, { origin, expectedMod, expectedCmid, expectedCourseId } = {}) {
    const emptyResult = (ok, status, examined = 0) => ({ ok, status, items: [], examined, truncated: false, capped: false });
    if (!doc || !doc.body || typeof doc.querySelectorAll !== 'function' || !validOrigin(origin)) {
      return emptyResult(false, 'invalid_context');
    }
    const cmid = String(expectedCmid ?? ''), courseStr = String(expectedCourseId ?? '');
    if (!discoveredSourceMods.includes(expectedMod) || !positiveId(cmid) || !Number.isSafeInteger(Number(cmid)) ||
        !positiveId(courseStr) || !Number.isSafeInteger(Number(courseStr))) {
      return emptyResult(false, 'invalid_context');
    }
    const classes = bodyClassTokens(doc.body);
    const cmTypes = classes.filter(c => c.startsWith('cm-type-'));
    if (doc.body.id !== `page-mod-${expectedMod}-view` ||
        !hasUniqueBodyToken(classes, 'cmid-', `cmid-${cmid}`) ||
        !hasUniqueBodyToken(classes, 'course-', `course-${courseStr}`) ||
        (cmTypes.length > 0 && (cmTypes.length !== 1 || cmTypes[0] !== `cm-type-${expectedMod}`))) {
      return emptyResult(false, 'invalid_page_identity');
    }
    const selects = [...doc.querySelectorAll('select#jump-to-activity')];
    if (selects.length === 0) return emptyResult(true, 'missing_selector');
    if (selects.length > 1) return emptyResult(false, 'ambiguous_selector');
    const select = selects[0];
    if ((typeof select.closest === 'function' && select.closest('template, noscript, [aria-busy="true"]')) ||
        isStructurallyHidden(select) || isStructurallyDisabled(select)) {
      return emptyResult(false, 'invalid_selector_context');
    }
    const allOptions = typeof select.querySelectorAll === 'function' ? [...select.querySelectorAll('option')] : [...(select.options || [])];
    const truncated = allOptions.length > DISCOVERED_LIMITS.maxOptions;
    const limit = Math.min(allOptions.length, DISCOVERED_LIMITS.maxOptions);
    const seen = new Map();
    const courseId = Number(courseStr);
    const currentKey = `${expectedMod}:${cmid}`;
    let capped = false;
    for (let i = 0; i < limit; i++) {
      const opt = allOptions[i];
      if (!opt || isStructurallyHidden(opt) || isStructurallyDisabled(opt)) continue;
      const rawVal = typeof opt?.value === 'string' ? opt.value : (typeof opt?.getAttribute === 'function' ? opt.getAttribute('value') : '');
      if (!rawVal || !rawVal.trim()) continue;
      const parsed = canonicalizeDiscoveredUrl(rawVal, origin);
      if (!parsed || parsed.key === currentKey || seen.has(parsed.key)) continue;
      if (seen.size >= DISCOVERED_LIMITS.maxPerCourse) { capped = true; continue; }
      seen.set(parsed.key, {
        mod: parsed.mod,
        cmid: parsed.cmid,
        url: parsed.url,
        name: cleanDiscoveredTitle(opt.textContent, parsed.mod),
        courseId,
        courseConfirmed: false,
        source: 'jump'
      });
    }
    const items = [...seen.values()];
    return { ok: true, status: items.length ? 'ok' : 'empty_selector', items, examined: limit, truncated, capped };
  }

  const emptyDiscovered = () => ({ schema: DISCOVERED_LIMITS.schema, items: {} });

  function compareDiscoveredPriority(a, b) {
    if (a.courseConfirmed !== b.courseConfirmed) return a.courseConfirmed ? -1 : 1;
    const aConf = a.courseConflict === true, bConf = b.courseConflict === true;
    if (aConf !== bConf) return aConf ? 1 : -1;
    const aDisc = a.discoveredAt > 0 ? a.discoveredAt : Number.MAX_SAFE_INTEGER;
    const bDisc = b.discoveredAt > 0 ? b.discoveredAt : Number.MAX_SAFE_INTEGER;
    if (aDisc !== bDisc) return aDisc - bDisc;
    if (a.lastSeenAt !== b.lastSeenAt) return b.lastSeenAt - a.lastSeenAt;
    return a.key.localeCompare(b.key, 'en');
  }

  function cleanDiscovered(raw, origin, now = Date.now()) {
    if (!validOrigin(origin) || !raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyDiscovered();
    if (typeof raw.schema === 'number' && Number.isInteger(raw.schema) && raw.schema > DISCOVERED_LIMITS.schema) {
      return { schema: raw.schema, items: {}, unsupportedFutureSchema: true };
    }
    if (raw.schema !== DISCOVERED_LIMITS.schema || !raw.items || typeof raw.items !== 'object' || Array.isArray(raw.items)) {
      return emptyDiscovered();
    }
    const validEntries = [];
    const courseCounts = new Map();
    for (const [key, entry] of Object.entries(raw.items)) {
      if (!discoveredKey(key) || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const parsed = canonicalizeDiscoveredUrl(entry.url, origin);
      if (!parsed || parsed.key !== key || entry.mod !== parsed.mod || String(entry.cmid) !== parsed.cmid) continue;
      if (entry.source !== 'jump') continue;
      const conflict = entry.courseConflict === true;
      const hasCourse = Number.isSafeInteger(entry.courseId) && entry.courseId > 0;
      if (conflict && entry.courseConfirmed === true) continue;
      if (!conflict && !hasCourse) continue;
      const courseId = conflict ? null : entry.courseId;
      const discoveredAt = calendarTime(entry.discoveredAt) ? entry.discoveredAt : 0;
      const lastSeenAt = calendarTime(entry.lastSeenAt) && entry.lastSeenAt >= discoveredAt ? entry.lastSeenAt : discoveredAt;
      validEntries.push({
        key,
        value: {
          mod: parsed.mod,
          cmid: parsed.cmid,
          url: parsed.url,
          name: cleanDiscoveredTitle(entry.name, parsed.mod),
          courseId,
          courseConfirmed: !conflict && entry.courseConfirmed === true,
          ...(conflict ? { courseConflict: true } : {}),
          source: 'jump',
          discoveredAt,
          lastSeenAt
        }
      });
      if (courseId !== null) courseCounts.set(courseId, (courseCounts.get(courseId) || 0) + 1);
    }
    validEntries.sort((a, b) => compareDiscoveredPriority({ ...a.value, key: a.key }, { ...b.value, key: b.key }));
    const out = emptyDiscovered();
    for (const { key, value } of validEntries) out.items[key] = value;
    const overLimit = validEntries.length > DISCOVERED_LIMITS.maxTotal ||
      [...courseCounts.values()].some(count => count > DISCOVERED_LIMITS.maxPerCourse);
    if (overLimit) out.overLimit = true;
    return out;
  }

  function mergeDiscovered(existingRaw, extractedItems, { origin, now = Date.now(), knownCalendarKeys = null } = {}) {
    const current = cleanDiscovered(existingRaw, origin, now);
    if (current.unsupportedFutureSchema) {
      return { state: current, changed: false, added: 0, updated: 0, conflicts: 0, skippedByLimit: 0, skippedKnown: 0, preservedFutureSchema: true };
    }
    const nextItems = {};
    const courseCounts = new Map();
    for (const [k, v] of Object.entries(current.items)) {
      nextItems[k] = { ...v };
      if (v.courseId !== null) courseCounts.set(v.courseId, (courseCounts.get(v.courseId) || 0) + 1);
    }
    let total = Object.keys(nextItems).length;
    let changed = false, added = 0, updated = 0, conflicts = 0, skippedByLimit = 0, skippedKnown = 0;
    const known = knownCalendarKeys instanceof Set ? knownCalendarKeys : null;
    if (current.overLimit) {
      if (Array.isArray(extractedItems) && validOrigin(origin)) {
        for (const candidate of extractedItems) {
          if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate) || candidate.source !== 'jump') continue;
          const parsed = canonicalizeDiscoveredUrl(candidate.url, origin);
          if (!parsed || candidate.mod !== parsed.mod || String(candidate.cmid) !== parsed.cmid) continue;
          if (!Number.isSafeInteger(candidate.courseId) || candidate.courseId <= 0) continue;
          if (known?.has(parsed.key)) { skippedKnown++; continue; }
          if (!Object.hasOwn(nextItems, parsed.key)) skippedByLimit++;
        }
      }
      return { state: { schema: DISCOVERED_LIMITS.schema, items: nextItems, overLimit: true }, changed: false, added: 0, updated: 0, conflicts: 0, skippedByLimit, skippedKnown, overLimit: true };
    }
    if (!Array.isArray(extractedItems) || !extractedItems.length || !validOrigin(origin)) {
      return { state: { schema: DISCOVERED_LIMITS.schema, items: nextItems }, changed, added, updated, conflicts, skippedByLimit, skippedKnown };
    }
    const safeNow = Number.isSafeInteger(now) && now > 0 ? now : Date.now();
    for (const candidate of extractedItems) {
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
      if (candidate.source !== 'jump') continue;
      const parsed = canonicalizeDiscoveredUrl(candidate.url, origin);
      if (!parsed || candidate.mod !== parsed.mod || String(candidate.cmid) !== parsed.cmid) continue;
      if (!Number.isSafeInteger(candidate.courseId) || candidate.courseId <= 0) continue;
      if (known?.has(parsed.key)) { skippedKnown++; continue; }
      const name = cleanDiscoveredTitle(candidate.name, parsed.mod);
      if (Object.hasOwn(nextItems, parsed.key)) {
        const prev = nextItems[parsed.key];
        if (prev.courseConfirmed) {
          if (prev.courseId !== candidate.courseId) { conflicts++; continue; }
          const nextSeen = Math.max(prev.lastSeenAt, safeNow);
          if (prev.name !== name || prev.lastSeenAt !== nextSeen) {
            nextItems[parsed.key] = { ...prev, name, lastSeenAt: nextSeen };
            updated++; changed = true;
          }
          continue;
        }
        if (prev.courseConflict || (prev.courseId !== null && prev.courseId !== candidate.courseId)) {
          const nextSeen = Math.max(prev.lastSeenAt, safeNow);
          const entryChanged = prev.courseId !== null || prev.courseConfirmed !== false || prev.courseConflict !== true || prev.lastSeenAt !== nextSeen;
          if (prev.courseId !== null) courseCounts.set(prev.courseId, Math.max(0, (courseCounts.get(prev.courseId) || 1) - 1));
          if (entryChanged) {
            nextItems[parsed.key] = { ...prev, courseId: null, courseConfirmed: false, courseConflict: true, lastSeenAt: nextSeen };
            changed = true;
          }
          conflicts++;
          continue;
        }
        const nextSeen = Math.max(prev.lastSeenAt, safeNow);
        if (prev.name !== name || prev.lastSeenAt !== nextSeen) {
          nextItems[parsed.key] = { ...prev, name, lastSeenAt: nextSeen };
          updated++; changed = true;
        }
        continue;
      }
      if (total >= DISCOVERED_LIMITS.maxTotal || (courseCounts.get(candidate.courseId) || 0) >= DISCOVERED_LIMITS.maxPerCourse) {
        skippedByLimit++;
        continue;
      }
      nextItems[parsed.key] = {
        mod: parsed.mod,
        cmid: parsed.cmid,
        url: parsed.url,
        name,
        courseId: candidate.courseId,
        courseConfirmed: false,
        source: 'jump',
        discoveredAt: safeNow,
        lastSeenAt: safeNow
      };
      total++;
      courseCounts.set(candidate.courseId, (courseCounts.get(candidate.courseId) || 0) + 1);
      added++; changed = true;
    }
    return { state: { schema: DISCOVERED_LIMITS.schema, items: nextItems }, changed, added, updated, conflicts, skippedByLimit, skippedKnown };
  }

  function projectDiscovered(catalogRaw, {
    origin,
    knownCalendarKeys = null,
    courseNames = null,
    course = 'all',
    activityTypes = discoveredMods,
    dateBounds: bounds = null,
    now = Date.now()
  } = {}) {
    if (!validOrigin(origin)) return { items: [], totalEligible: 0, status: 'unavailable' };
    const cleaned = cleanDiscovered(catalogRaw, origin, now);
    if (cleaned.unsupportedFutureSchema) return { items: [], totalEligible: 0, status: 'future_schema' };
    const status = cleaned.overLimit ? 'over_limit' : 'ready';
    const known = knownCalendarKeys instanceof Set
      ? knownCalendarKeys
      : new Set(Array.isArray(knownCalendarKeys) ? knownCalendarKeys : []);
    const allowedTypes = Array.isArray(activityTypes)
      ? new Set(activityTypes.filter(mod => discoveredMods.includes(mod)))
      : new Set(discoveredMods);
    const selectedCourse = typeof course === 'string' && /^\d{1,20}$/.test(course) ? course : 'all';
    const hasDateFilter = Boolean(bounds && (Number.isFinite(bounds.start) || Number.isFinite(bounds.end)));
    const resolveCourseName = courseId => {
      if (!Number.isSafeInteger(courseId) || courseId <= 0 || !courseNames) return null;
      let rawName = null;
      if (courseNames instanceof Map) {
        rawName = courseNames.get(courseId) ?? courseNames.get(String(courseId)) ?? null;
      } else if (typeof courseNames === 'object' && Object.hasOwn(courseNames, String(courseId))) {
        rawName = courseNames[String(courseId)];
      }
      if (typeof rawName !== 'string') return null;
      const trimmed = rawName.trim();
      return trimmed && trimmed !== 'Sin curso' ? trimmed : null;
    };
    const items = [];
    let totalEligible = 0;
    for (const [entryKey, entry] of Object.entries(cleaned.items)) {
      if (known.has(entryKey)) continue;
      const parsed = canonicalizeDiscoveredUrl(entry.url, origin);
      if (!parsed || parsed.key !== entryKey || parsed.mod !== entry.mod || parsed.cmid !== String(entry.cmid)) continue;
      totalEligible++;
      if (!allowedTypes.has(entry.mod)) continue;
      if (hasDateFilter) continue;
      const conflict = entry.courseConflict === true;
      const courseId = conflict ? null : entry.courseId;
      if (selectedCourse !== 'all' && (conflict || courseId === null || String(courseId) !== selectedCourse)) continue;
      const confirmed = !conflict && entry.courseConfirmed === true;
      const actionable = !conflict && courseId !== null;
      items.push({
        key: entryKey,
        mod: parsed.mod,
        cmid: parsed.cmid,
        name: entry.name,
        url: actionable ? parsed.url : null,
        actionable,
        courseId,
        courseName: conflict ? null : resolveCourseName(courseId),
        courseConfirmed: confirmed,
        courseConflict: conflict,
        verified: false,
        dueConfirmed: false
      });
    }
    return { items, totalEligible, status };
  }

  const emptyDiscoveredEvidence = () => ({schema:1,items:{}});
  function structuralDiscoveredBinding(entry, origin) {
    const parsed=entry&&canonicalizeDiscoveredUrl(entry.url,origin);
    if(!parsed||parsed.url!==entry.url||parsed.mod!==entry.mod||parsed.cmid!==entry.cmid||
       entry.courseConflict||!Number.isSafeInteger(entry.courseId)||entry.courseId<=0||
       !calendarTime(entry.discoveredAt))return null;
    return {...parsed,courseId:entry.courseId,discoveredAt:entry.discoveredAt};
  }
  function discoveredBinding(entry, origin, now=Date.now()) {
    const binding=structuralDiscoveredBinding(entry,origin);
    return binding&&binding.discoveredAt<=now?binding:null;
  }
  function sameDiscoveredBinding(a,b) {
    return Boolean(a&&b&&a.key===b.key&&a.mod===b.mod&&a.cmid===b.cmid&&a.url===b.url&&
      a.courseId===b.courseId&&a.discoveredAt===b.discoveredAt);
  }
  function discoveredDestination(doc,binding,userId) {
    checkIdentity(doc,userId);
    const tokens=bodyClassTokens(doc.body);
    const types=tokens.filter(token=>token.startsWith('cm-type-'));
    const regions=doc.querySelectorAll('#region-main');
    const mains=regions.length?regions:doc.querySelectorAll('main, [role="main"]');
    const main=mains[0];
    const recognizedMain=(binding.mod==='feedback'||binding.mod==='choice')?main:doc.querySelector('#region-main, main, [role="main"]');
    if(doc.body?.id!==`page-mod-${binding.mod}-view`||
       !hasUniqueBodyToken(tokens,'cmid-',`cmid-${binding.cmid}`)||
       (types.length&&!hasUniqueBodyToken(tokens,'cm-type-',`cm-type-${binding.mod}`))||
       mains.length!==1||main!==recognizedMain||hiddenEvidence(main)||main.closest('[aria-busy="true"]'))throw problem('VIEW_MISMATCH');
    const courses=tokens.filter(token=>token.startsWith('course-'));
    if(courses.length!==1||!/^course-[1-9]\d*$/.test(courses[0])||
       !Number.isSafeInteger(Number(courses[0].slice(7))))throw problem('VIEW_MISMATCH');
    return courses[0]===`course-${binding.courseId}`;
  }
  function cleanDiscoveredDates(raw) {
    if(raw?.source!=='moodle_view')return undefined;
    const {openAt,dueAt,closeAt}=raw;
    if([openAt,dueAt,closeAt].some(value=>value!==undefined&&!calendarTime(value)))return undefined;
    if(calendarTime(openAt)&&calendarTime(closeAt)&&openAt>=closeAt||
       calendarTime(dueAt)&&((calendarTime(openAt)&&dueAt<openAt)||(calendarTime(closeAt)&&dueAt>closeAt)))return undefined;
    const dates={source:'moodle_view'};
    for(const [key,value] of Object.entries({openAt,dueAt,closeAt}))
      if(calendarTime(value))dates[key]=value;
    return Object.keys(dates).length>1?dates:undefined;
  }
  function assignHeaderDates(doc,normalize) {
    const ugAssignBlock='.header-extras-container > .header-extra > div > :is(.activity-dates, [data-region="activity-dates"]), ' +
      '.header-extras-container > .header-extra > :is(.activity-dates, [data-region="activity-dates"])';
    const blocks=[...doc.querySelectorAll(
      ':is([data-for="page-activity-header"], .activity-header, [data-region="activity-information"]) [data-region="activity-dates"], ' +
      'header#page-header [data-region="header-extras-container"] .header-extra [data-activityname] > [data-region="activity-dates"], ' +
      ugAssignBlock
    )].filter(n=>!hiddenEvidence(n)&&!n.closest(discoveredDateExcluded));
    if(blocks.length!==1)return {handled:true,dates:undefined};
    const block=blocks[0];
    if(!block.matches(ugAssignBlock))return {handled:false,dates:undefined};
    const container=block.closest('.header-extras-container');
    if(!container||hiddenEvidence(container)||container.closest(discoveredDateExcluded))return {handled:true,dates:undefined};
    const named=block.closest('[data-activityname]');
    const pageHeader=block.closest('header#page-header');
    if(named&&pageHeader){
      const titles=[...pageHeader.querySelectorAll('.page-header-headings h1')].filter(n=>!hiddenEvidence(n));
      const title=normalize(titles[0]?.textContent??'');
      if(titles.length!==1||!title||title!==normalize(named.getAttribute('data-activityname')))return {handled:true,dates:undefined};
    }
    const items=[...block.querySelectorAll(':scope > .date-item')].filter(n=>!hiddenEvidence(n));
    if(!items.length)return {handled:true,dates:undefined};
    const labelToField={
      apertura:'openAt',abrió:'openAt',abre:'openAt',
      cierre:'closeAt',cerró:'closeAt',cierra:'closeAt',
      'fecha de entrega':'dueAt',vencimiento:'dueAt'
    };
    const dates={}, seen=new Set();
    for(const row of items){
      if([...row.querySelectorAll('*')].some(hiddenEvidence))return {handled:true,dates:undefined};
      const text=normalize(row.textContent);
      const match=text.match(/^(apertura|abrió|abre|cierre|cerró|cierra|fecha de entrega|vencimiento):\s*(.*)$/i);
      if(!match)continue;
      const field=labelToField[match[1].toLowerCase()];
      if(!field||seen.has(field))return {handled:true,dates:undefined};
      seen.add(field);
      const rawValue=match[2].trim();
      if(!rawValue)return {handled:true,dates:undefined};
      const parsed=parseEcuadorDate(rawValue);
      if(parsed===null)return {handled:true,dates:undefined};
      dates[field]=parsed;
    }
    return {handled:true,dates:cleanDiscoveredDates({...dates,source:'moodle_view'})};
  }
  function discoveredViewDates(doc,mod) {
    const normalize=text=>text.replace(/\s+/g,' ').trim();
    if(mod==='choice')return choiceViewDates(doc,normalize);
    if(mod==='assign'){
      const extra=assignHeaderDates(doc,normalize);
      if(extra.handled)return extra.dates;
    }
    const window=activityWindow(doc,normalize,undefined,false,mod==='assign',true);
    if(!window||window.invalid)return undefined;
    return cleanDiscoveredDates({...window,source:'moodle_view'});
  }
  const discoveredEvidenceValues={
    assign:{delivery:['submitted','not_submitted','not_required'],
      availability:['edit_submission','no_edit_submission','no_edit_option','group_blocked','add_submission','no_submission_option']},
    quiz:{participation:['no_attempts','in_progress','finished'],
      availability:['available','unavailable','scheduled','closed']},
    feedback:{participation:['answered','not_answered','in_progress'],
      availability:['available','restricted','scheduled','closed']},
    choice:{participation:['answered'],
      availability:['available','preview','not_yet_open','closed','full','restricted'],
      editable:['updatable','locked']}
  };
  function cleanDiscoveredFacts(raw,mod,at,minAt=1) {
    if(!raw||typeof raw!=='object'||!Object.hasOwn(discoveredEvidenceValues,mod))return undefined;
    const out={};
    for(const [field,values] of Object.entries(discoveredEvidenceValues[mod]))
      if(values.includes(raw[field]))out[field]=raw[field];
    if(mod==='assign'){
      const delivered=out.delivery==='submitted';
      if(out.availability&&(out.delivery===undefined||out.delivery==='not_required'||
        delivered!==['edit_submission','no_edit_submission','no_edit_option'].includes(out.availability)))delete out.availability;
    }
    if(mod==='choice'&&out.editable&&out.participation!=='answered')delete out.editable;
    const grade=!['feedback','choice'].includes(mod)&&gradeText(raw.grade?.value);
    if(grade&&calendarTime(raw.grade.at)&&raw.grade.at>=minAt&&raw.grade.at<=at)out.grade={value:grade,at:raw.grade.at};
    const rawDates=mod==='choice'&&raw.dates&&typeof raw.dates==='object'
      ? {source:raw.dates.source,openAt:raw.dates.openAt,closeAt:raw.dates.closeAt}
      : raw.dates;
    const dates=cleanDiscoveredDates(rawDates);
    if(dates)out.dates=dates;
    return Object.keys(out).length?out:undefined;
  }
  function discoveredFacts(mod,status,read={},at=Date.now()) {
    if(!Object.hasOwn(discoveredEvidenceValues,mod))return undefined;
    const raw={dates:read.dates};
    if(mod==='assign'){
      if(status?.noOnlineSubmission===true)raw.delivery='not_required';
      else if(status?.done===true)raw.delivery='submitted';
      else if(status?.done===false)raw.delivery='not_submitted';
      raw.availability=status?.assignAvailability;
    }else if(mod==='quiz'){
      raw.participation=status?.done===true?'finished':read.participation;
      raw.availability=status?.available===true?'available':{
        quiz_closed_unknown:'closed',quiz_unavailable:'unavailable',quiz_scheduled:'scheduled',quiz_not_yet_open:'scheduled'
      }[status?.absence];
    }else if(mod==='feedback'){
      raw.participation=status?.done===true?'answered':status?.feedbackState==='in_progress'?'in_progress':read.participation;
      raw.availability={available:'available',in_progress:'available',restricted:'restricted',
        not_yet_open:'scheduled',closed:'closed'}[status?.feedbackState];
    }
    const grade=status?.grade??status?.evaluationGrade;
    if(grade!==undefined)raw.grade={value:grade,at};
    return cleanDiscoveredFacts(raw,mod,at);
  }
  const discoveredOutcomes=['confirmed','ambiguous','conflict','failure','unverified_identity'];
  const hasAcademicFacts=facts=>facts&&Object.keys(facts).some(field=>field!=='dates');
  const choicePersistedStatuses=['confirmed_current','unconfirmed_reopened','historical_only','unknown'];
  const choicePersistedOutcomes=['confirmed','reopened_clean','inconclusive'];
  const choicePersistedRetentions=['current','historical_preserved','historical_unconfirmed_reopened','none'];
  const choicePersistedQualities=['confirmed','partial','ambiguous'];
  const choiceAvailabilitySources=['restriction_notice','preview_notice','choice_full','choice_form','header_dates','calendar_window','header_and_calendar','none'];
  const choiceDateSources=['header_dates','calendar_window','header_and_calendar','conflict','none'];
  const choiceParticipationSources=['yourselection','delchoice_form','yourselection_and_delchoice_form'];
  function cleanChoiceState(raw,binding,attempt,evidence) {
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||raw.schema!==1)return undefined;
    const status=choicePersistedStatuses.includes(raw.status)?raw.status:null;
    const currentParticipation=['answered','unknown'].includes(raw.currentParticipation)?raw.currentParticipation:null;
    const lastOutcome=choicePersistedOutcomes.includes(raw.lastOutcome)?raw.lastOutcome:null;
    const historyRetention=choicePersistedRetentions.includes(raw.historyRetention)?raw.historyRetention:null;
    const lastObservedAt=calendarTime(raw.lastObservedAt)&&raw.lastObservedAt>=binding.discoveredAt&&raw.lastObservedAt<=attempt.observedAt
      ? raw.lastObservedAt : null;
    if(!status||!currentParticipation||!lastOutcome||!historyRetention||lastObservedAt===null)return undefined;
    const currentConfirmedAt=raw.currentConfirmedAt===null?null
      : (calendarTime(raw.currentConfirmedAt)&&raw.currentConfirmedAt>=binding.discoveredAt&&raw.currentConfirmedAt<=lastObservedAt?raw.currentConfirmedAt:undefined);
    const lastConfirmedParticipation=raw.lastConfirmedParticipation===null?null
      : (raw.lastConfirmedParticipation==='answered'?'answered':undefined);
    const lastConfirmedAt=raw.lastConfirmedAt===null?null
      : (calendarTime(raw.lastConfirmedAt)&&raw.lastConfirmedAt>=binding.discoveredAt&&raw.lastConfirmedAt<=lastObservedAt?raw.lastConfirmedAt:undefined);
    if(currentConfirmedAt===undefined||lastConfirmedParticipation===undefined||lastConfirmedAt===undefined)return undefined;
    const prov=raw.provenance;
    if(!prov||typeof prov!=='object'||Array.isArray(prov)||prov.originSource!=='transport'||
       !choicePersistedQualities.includes(prov.quality))return undefined;
    const participationSource=currentParticipation==='answered'
      ? (choiceParticipationSources.includes(prov.participationSource)?prov.participationSource:null)
      : (prov.participationSource==='none'?'none':null);
    const lastParticipationSource=lastConfirmedParticipation==='answered'
      ? (choiceParticipationSources.includes(prov.lastParticipationSource)?prov.lastParticipationSource:null)
      : (prov.lastParticipationSource===null?null:undefined);
    const availabilitySource=choiceAvailabilitySources.includes(prov.availabilitySource)?prov.availabilitySource:null;
    const openAtSource=choiceDateSources.includes(prov.openAtSource)?prov.openAtSource:null;
    const closeAtSource=choiceDateSources.includes(prov.closeAtSource)?prov.closeAtSource:null;
    if(!participationSource||lastParticipationSource===undefined||!availabilitySource||!openAtSource||!closeAtSource)return undefined;
    if(lastConfirmedParticipation==='answered'&&!lastParticipationSource)return undefined;
    if(status==='confirmed_current'){
      if(currentParticipation!=='answered'||currentConfirmedAt===null||currentConfirmedAt!==lastObservedAt||
         lastConfirmedParticipation!=='answered'||lastConfirmedAt!==currentConfirmedAt||
         historyRetention!=='current'||lastOutcome!=='confirmed'||
         (prov.quality!=='confirmed'&&prov.quality!=='partial')||
         lastParticipationSource!==participationSource||
         evidence?.facts?.participation!=='answered'||!calendarTime(evidence?.at)||
         evidence.at<binding.discoveredAt||evidence.at>lastObservedAt)return undefined;
      if(lastObservedAt===attempt.observedAt&&
         (attempt.result!=='confirmed'||attempt.courseConfirmed!==true||evidence.at!==attempt.at))return undefined;
    }else if(status==='unconfirmed_reopened'){
      if(currentParticipation!=='unknown'||currentConfirmedAt!==null||
         lastConfirmedParticipation!=='answered'||lastConfirmedAt===null||lastConfirmedAt>=lastObservedAt||
         historyRetention!=='historical_unconfirmed_reopened'||lastOutcome!=='reopened_clean')return undefined;
    }else if(status==='historical_only'){
      if(currentParticipation!=='unknown'||currentConfirmedAt!==null||
         lastConfirmedParticipation!=='answered'||lastConfirmedAt===null||lastConfirmedAt>=lastObservedAt||
         !['historical_preserved','historical_unconfirmed_reopened'].includes(historyRetention)||
         lastOutcome!=='inconclusive')return undefined;
    }else{
      if(currentParticipation!=='unknown'||currentConfirmedAt!==null||
         lastConfirmedParticipation!==null||lastConfirmedAt!==null||
         historyRetention!=='none'||!['reopened_clean','inconclusive'].includes(lastOutcome))return undefined;
    }
    if(lastObservedAt===attempt.observedAt&&['failure','unverified_identity','conflict'].includes(attempt.result))return undefined;
    return {
      schema:1,status,currentParticipation,currentConfirmedAt,
      lastConfirmedParticipation,lastConfirmedAt,lastObservedAt,
      historyRetention,lastOutcome,
      provenance:{
        participationSource,lastParticipationSource,availabilitySource,
        openAtSource,closeAtSource,originSource:'transport',quality:prov.quality
      }
    };
  }
  function structuralDiscoveredPause(raw) {
    if(calendarTime(raw?.at)&&calendarTime(raw.retryAt)&&raw.retryAt>raw.at&&raw.retryAt<=raw.at+86400000)
      return {at:raw.at,retryAt:raw.retryAt};
    return undefined;
  }
  function cleanDiscoveredPause(raw,now) {
    const pause=structuralDiscoveredPause(raw);
    return pause&&pause.at<=now?pause:undefined;
  }
  function cleanDiscoveredEntry(key,entry,origin) {
    if(!discoveredKey(key))return null;
    const binding=structuralDiscoveredBinding(entry?.binding,origin), attempt=entry?.attempt;
    if(binding?.key!==key||entry.binding.key!==key||!calendarTime(attempt?.at)||attempt.at<binding.discoveredAt||
       !calendarTime(attempt.observedAt)||attempt.observedAt<attempt.at||
       !discoveredOutcomes.includes(attempt.result))return null;
    const last={at:attempt.at,observedAt:attempt.observedAt,result:attempt.result};
    if(attempt.code==='CANCELLED'&&last.result==='failure')last.result='ambiguous';
    if((attempt.result==='confirmed'||attempt.result==='ambiguous')&&attempt.courseConfirmed===true)last.courseConfirmed=true;
    if((last.result==='failure'||last.result==='unverified_identity')&&attempt.code!=='CANCELLED'&&Object.hasOwn(ERROR_LABELS,attempt.code))
      last.code=attempt.code;
    if(last.code&&Number.isInteger(attempt.attempts)&&attempt.attempts>=1&&attempt.attempts<=10)last.attempts=attempt.attempts;
    if(last.code&&calendarTime(attempt.retryAt)&&attempt.retryAt>=attempt.at&&attempt.retryAt<=attempt.at+86400000)
      last.retryAt=attempt.retryAt;
    const rawAttemptDates=binding.mod==='choice'&&attempt.dates&&typeof attempt.dates==='object'
      ? {source:attempt.dates.source,openAt:attempt.dates.openAt,closeAt:attempt.dates.closeAt}
      : attempt.dates;
    const dates=last.courseConfirmed&&cleanDiscoveredDates(rawAttemptDates);
    if(dates)last.dates=dates;
    const value={binding,attempt:last};
    const previous=entry.evidence;
    if(calendarTime(previous?.at)&&previous.at>=binding.discoveredAt&&previous.at<=attempt.at&&previous.courseConfirmed===true){
      const facts=cleanDiscoveredFacts(previous.facts,binding.mod,previous.at,binding.discoveredAt);
      if(hasAcademicFacts(facts)){
        value.evidence={at:previous.at,courseConfirmed:true,facts};
        const participationAt=previous.factAt?.participation;
        if(binding.mod!=='choice'&&['finished','answered'].includes(facts.participation)&&calendarTime(participationAt)&&
          participationAt>=binding.discoveredAt&&participationAt<previous.at)
          value.evidence.factAt={participation:participationAt};
        // A dated earlier completion is separate from the participation in the latest view.
        const finishedAt=previous.previousFinishedAt;
        if(binding.mod==='quiz'&&facts.participation!=='finished'&&calendarTime(finishedAt)&&
          finishedAt>=binding.discoveredAt&&finishedAt<previous.at)
          value.evidence.previousFinishedAt=finishedAt;
      }
    }
    if(binding.mod==='choice'){
      const choice=cleanChoiceState(entry.choice,binding,last,value.evidence);
      if(choice){
        value.choice=choice;
        if(choice.currentParticipation!=='answered'&&value.evidence?.facts?.participation==='answered'){
          const {participation:_,editable:__,...rest}=value.evidence.facts;
          if(hasAcademicFacts(rest))value.evidence={...value.evidence,facts:rest};
          else delete value.evidence;
        }
      }else if(value.evidence?.facts?.participation==='answered'){
        delete value.evidence;
      }
    }
    if(last.result==='confirmed'&&(!last.courseConfirmed||value.evidence?.at!==last.at||
       (binding.mod==='choice'&&(!value.choice||value.choice.lastObservedAt!==last.observedAt))))
      last.result='ambiguous';
    return value;
  }
  function inspectDiscoveredEvidence(raw,origin,now=Date.now()) {
    const eligible=emptyDiscoveredEvidence(), deferred=emptyDiscoveredEvidence();
    if(Number.isSafeInteger(raw?.schema)&&raw.schema>1){
      const future={...eligible,schema:raw.schema,unsupportedFutureSchema:true};
      return {eligible:future,deferred,persisted:future,total:0,overLimit:false,unsupportedFutureSchema:true};
    }
    if(raw?.schema!==1||!raw.items||typeof raw.items!=='object'||Array.isArray(raw.items)){
      return {eligible,deferred,persisted:emptyDiscoveredEvidence(),total:0,overLimit:false,unsupportedFutureSchema:false};
    }
    const pause=structuralDiscoveredPause(raw.pause429);
    const persisted=emptyDiscoveredEvidence();
    if(pause){
      persisted.pause429=pause;
      if(pause.at<=now)eligible.pause429=pause;
      else deferred.pause429=pause;
    }
    for(const [key,entry] of Object.entries(raw.items)){
      const value=cleanDiscoveredEntry(key,entry,origin);
      if(!value)continue;
      persisted.items[key]=value;
      if(value.binding.discoveredAt<=now&&value.attempt.at<=now&&value.attempt.observedAt<=now)eligible.items[key]=value;
      else deferred.items[key]=value;
    }
    const total=Object.keys(persisted.items).length;
    const overLimit=total>DISCOVERED_LIMITS.maxTotal;
    if(overLimit){eligible.overLimit=true;persisted.overLimit=true;}
    return {eligible,deferred,persisted,total,overLimit,unsupportedFutureSchema:false};
  }
  function cleanDiscoveredEvidence(raw,origin,now=Date.now()) {
    return inspectDiscoveredEvidence(raw,origin,now).eligible;
  }
  function projectDiscoveredEvidence(state,binding,known,now=Date.now()) {
    if(!binding||!discoveredKey(binding.key)||(known instanceof Set&&known.has(binding.key))||state?.schema!==1||state.unsupportedFutureSchema||
       !state?.items||typeof state.items!=='object'||Array.isArray(state.items)||!Number.isFinite(now))return null;
    let origin='';
    if(typeof binding.url==='string'){try{origin=new URL(binding.url).origin;}catch{}}
    const canonical=discoveredBinding(binding,origin,now);
    if(!sameDiscoveredBinding(binding,canonical))return null;
    const entry=Object.hasOwn(state.items,canonical.key)?state.items[canonical.key]:null;
    const cleaned=cleanDiscoveredEntry(canonical.key,entry,origin);
    if(!cleaned||!sameDiscoveredBinding(cleaned.binding,canonical)||cleaned.attempt.at>now||cleaned.attempt.observedAt>now)return null;
    const choiceCurrent=cleaned.binding.mod!=='choice'||(
      Boolean(cleaned.choice)&&
      cleaned.choice.lastObservedAt===cleaned.attempt.observedAt&&
      (cleaned.choice.status!=='confirmed_current'||['confirmed','partial'].includes(cleaned.choice.provenance?.quality))
    );
    return {...cleaned,historical:cleaned.attempt.result!=='confirmed'||cleaned.evidence?.at!==cleaned.attempt.at||!choiceCurrent};
  }
  function mergeDiscoveredEvidence(raw,binding,attempt,facts,origin,now=Date.now(),choiceContext=null) {
    const inspected=inspectDiscoveredEvidence(raw,origin,now);
    const state=inspected.persisted;
    const canonical=discoveredBinding(binding,origin,now);
    if(!sameDiscoveredBinding(binding,canonical)||!attempt||attempt.code==='CANCELLED')
      return {state,changed:false,status:'invalid'};
    const previous=inspected.eligible.items[canonical.key];
    const same=sameDiscoveredBinding(previous?.binding,canonical);
    if(same&&previous.attempt.result==='conflict')return {state,changed:false,status:'conflict'};
    if(inspected.unsupportedFutureSchema||inspected.overLimit)return {state,changed:false,status:'read_only'};
    if(Object.hasOwn(inspected.deferred.items,canonical.key))return {state,changed:false,status:'invalid'};
    if(!previous&&inspected.total>=DISCOVERED_LIMITS.maxTotal)
      return {state,changed:false,status:'full'};
    if(canonical.mod==='choice'){
      if(!calendarTime(attempt.at)||attempt.at<canonical.discoveredAt||attempt.at>now||
         !calendarTime(attempt.observedAt)||attempt.observedAt<attempt.at||attempt.observedAt>now||
         !discoveredOutcomes.includes(attempt.result))
        return {state,changed:false,status:'invalid'};
      if(same&&(attempt.at<previous.attempt.at||(previous.evidence&&attempt.at<previous.evidence.at)||
         (previous.choice&&attempt.at<previous.choice.lastObservedAt)))
        return {state,changed:false,status:'invalid'};
      let evidence=same?previous.evidence:undefined;
      let choiceState=same?previous.choice:undefined;
      let last=attempt;
      if(attempt.result==='confirmed'||attempt.result==='ambiguous'){
        const obs=choiceContext?.observation;
        const userId=positiveId(String(choiceContext?.userId??''))?String(choiceContext.userId):null;
        if(!obs||!userId||attempt.courseConfirmed!==true||obs.evidence?.provenance?.originSource!=='transport')
          return {state,changed:false,status:'invalid'};
        const choiceBind={origin,userId,mod:'choice',cmid:canonical.cmid,courseId:canonical.courseId};
        const prevReconciled=same&&previous?.choice
          ? {
              schema:1,binding:choiceBind,status:previous.choice.status,
              currentParticipation:previous.choice.currentParticipation,
              currentConfirmedAt:previous.choice.currentConfirmedAt,
              lastConfirmedParticipation:previous.choice.lastConfirmedParticipation,
              lastConfirmedAt:previous.choice.lastConfirmedAt,
              lastObservedAt:previous.choice.lastObservedAt,
              historyRetention:previous.choice.historyRetention,
              lastOutcome:previous.choice.lastOutcome,
              accepted:true
            }
          : null;
        const reconciled=reconcileChoiceParticipation(prevReconciled,obs,{now,observedAt:attempt.observedAt,binding:choiceBind});
        if(!reconciled.accepted)return {state,changed:false,status:'invalid'};
        if(same&&previous.attempt.observedAt>=attempt.observedAt)return {state,changed:false,status:'shared'};
        const obsDates=obs.dates&&typeof obs.dates==='object'
          ? cleanDiscoveredDates({source:obs.dates.source,openAt:obs.dates.openAt,closeAt:obs.dates.closeAt})
          : undefined;
        const incoming=cleanDiscoveredFacts({
          ...(reconciled.currentParticipation==='answered'?{participation:'answered'}:{}),
          ...(obs.availability!=='unknown'?{availability:obs.availability}:{}),
          ...(reconciled.currentParticipation==='answered'&&obs.editable!=='unknown'?{editable:obs.editable}:{}),
          ...(obsDates?{dates:obsDates}:{})
        },'choice',attempt.at,canonical.discoveredAt);
        const obsProv=obs.evidence.provenance;
        if(hasAcademicFacts(incoming)){
          last={...attempt,result:'confirmed',courseConfirmed:true,...(obsDates?{dates:obsDates}:{})};
          evidence={at:attempt.at,courseConfirmed:true,facts:incoming};
        }else{
          last={...attempt,result:'ambiguous',courseConfirmed:true,...(obsDates?{dates:obsDates}:{})};
          evidence=undefined;
        }
        choiceState={
          schema:1,
          status:reconciled.status,
          currentParticipation:reconciled.currentParticipation,
          currentConfirmedAt:reconciled.currentConfirmedAt,
          lastConfirmedParticipation:reconciled.lastConfirmedParticipation,
          lastConfirmedAt:reconciled.lastConfirmedAt,
          lastObservedAt:reconciled.lastObservedAt,
          historyRetention:reconciled.historyRetention,
          lastOutcome:reconciled.lastOutcome,
          provenance:{
            participationSource:reconciled.currentParticipation==='answered'?obsProv.participationSource:'none',
            lastParticipationSource:reconciled.currentParticipation==='answered'
              ? obsProv.participationSource
              : (reconciled.lastConfirmedParticipation==='answered'?(previous?.choice?.provenance?.lastParticipationSource??null):null),
            availabilitySource:incoming?.availability?obsProv.availabilitySource:'none',
            openAtSource:obsDates?.openAt?obsProv.openAtSource:'none',
            closeAtSource:obsDates?.closeAt?obsProv.closeAtSource:'none',
            originSource:'transport',
            quality:obs.evidence.quality
          }
        };
      }else if(same&&previous.attempt.observedAt>=attempt.observedAt){
        return {state,changed:false,status:'shared'};
      }
      const next=cleanDiscoveredEvidence({schema:1,items:{[binding.key]:{
        binding:canonical,attempt:last,...(evidence?{evidence}:{}),...(choiceState?{choice:choiceState}:{})
      }}},origin,now).items[binding.key];
      if(!next)return {state,changed:false,status:'invalid'};
      state.items[binding.key]=next;
      return {state,changed:true,status:'written'};
    }
    if(!calendarTime(attempt.at)||attempt.at<canonical.discoveredAt||attempt.at>now||
       !calendarTime(attempt.observedAt)||attempt.observedAt<attempt.at||attempt.observedAt>now||
       !discoveredOutcomes.includes(attempt.result))
      return {state,changed:false,status:'invalid'};
    if(same&&(attempt.at<previous.attempt.at||(previous.evidence&&attempt.at<previous.evidence.at)))
      return {state,changed:false,status:'invalid'};
    if(same&&previous.attempt.observedAt>=attempt.observedAt)
      return {state,changed:false,status:'shared'};
    let evidence=same?previous.evidence:undefined;
    const incoming=cleanDiscoveredFacts(facts,canonical.mod,attempt.at,canonical.discoveredAt);
    let last=attempt;
    if(attempt.result==='confirmed'){
      if(attempt.courseConfirmed!==true||!hasAcademicFacts(incoming)){
        last={...attempt,result:'ambiguous',dates:attempt.dates??incoming?.dates};
      }else{
        const old=evidence;
        evidence={at:attempt.at,courseConfirmed:true,facts:incoming};
        if(!incoming.grade&&old?.facts.grade)incoming.grade=old.facts.grade;
        if(!incoming.participation&&['finished','answered'].includes(old?.facts.participation)){
          const confirmedAt=old.factAt?.participation??old.at;
          incoming.participation=old.facts.participation;
          evidence.factAt={participation:confirmedAt};
        }
        if(canonical.mod==='quiz'&&incoming.participation!=='finished'){
          const finishedAt=old?.facts.participation==='finished'
            ? old.factAt?.participation??old.at:old?.previousFinishedAt;
          if(finishedAt&&finishedAt<attempt.at)evidence.previousFinishedAt=finishedAt;
        }
      }
    }
    const next=cleanDiscoveredEvidence({schema:1,items:{[binding.key]:{binding:canonical,attempt:last,evidence}}},origin,now).items[binding.key];
    if(!next)return {state,changed:false,status:'invalid'};
    state.items[binding.key]=next;
    return {state,changed:true,status:'written'};
  }
  function mergeDiscoveredPause(state,pause,now=Date.now()) {
    const next=cleanDiscoveredPause(pause,now);
    const existing=structuralDiscoveredPause(state?.pause429);
    if(!next||!state||state.unsupportedFutureSchema||state.overLimit||existing?.retryAt>=next.retryAt)return null;
    return {...state,pause429:next};
  }

  // Pure core for mod/choice (integrated in P3-B2 complementary flow; still excluded from active calendar and automatic checks).
  function canonicalizeChoiceUrl(rawValue, origin) {
    if (typeof rawValue !== 'string' || !validOrigin(origin)) return null;
    const trimmed = rawValue.trim();
    if (!trimmed || /[\s#%\u0000-\u001f\u007f\\]/.test(trimmed)) return null;
    let rel = null;
    if (trimmed.startsWith('/mod/choice/')) rel = trimmed;
    else if (trimmed.startsWith(origin + '/mod/choice/')) rel = trimmed.slice(origin.length);
    else return null;
    const match = /^\/mod\/choice\/view\.php\?([^?&]+(?:&[^?&]+)?)$/.exec(rel);
    if (!match) return null;
    let cmid = null, forceviewCount = 0;
    for (const pair of match[1].split('&')) {
      const idMatch = /^id=([1-9]\d*)$/.exec(pair);
      if (idMatch) {
        if (cmid !== null) return null;
        cmid = idMatch[1];
      } else if (pair === 'forceview=1') {
        forceviewCount++;
        if (forceviewCount > 1) return null;
      } else {
        return null;
      }
    }
    if (!cmid || !Number.isSafeInteger(Number(cmid)) || String(Number(cmid)) !== cmid) return null;
    let url;
    try { url = new URL(trimmed, origin); } catch { return null; }
    if (url.origin !== origin || url.username || url.password || url.hash || url.pathname !== '/mod/choice/view.php') return null;
    const canonical = `${origin}/mod/choice/view.php?id=${cmid}`;
    if (!allowsRequest(canonical, {}, origin)) return null;
    return { mod: 'choice', cmid, key: `choice:${cmid}`, url: canonical };
  }

  const choiceExcluded = '#intro, .intro, .activity-description, .description, .comment-area, .comments, .comment-list, .results, .response, .responseaction, .chart-area, form#attemptsform, .usertext, blockquote, aside, nav, footer, [aria-busy="true"]';
  const choiceDateExcluded = `${discoveredDateExcluded}, .results, .response, .responseaction, .chart-area, form#attemptsform`;
  const englishMonths = 'january february march april may june july august september october november december'.split(' ');

  // Checks structural/attribute/inline hiding always (DOMParser-safe) and computed styles
  // ONLY when the node is connected to a live document with defaultView.getComputedStyle.
  // Limitation: in disconnected DOMParser documents, hiding caused exclusively by arbitrary
  // page CSS rules cannot be detected without mounting untrusted HTML.
  function choiceNodeHidden(node) {
    if (hiddenEvidence(node)) return true;
    if (!node || node.nodeType !== 1 || node.isConnected !== true) return false;
    const view = node.ownerDocument?.defaultView;
    if (!view || typeof view.getComputedStyle !== 'function') return false;
    try {
      const own = view.getComputedStyle(node);
      if (own && (own.display === 'none' || own.visibility === 'hidden' || own.visibility === 'collapse')) return true;
      for (let el = node.parentElement; el && el.nodeType === 1; el = el.parentElement) {
        const style = view.getComputedStyle(el);
        if (style && style.display === 'none') return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  function visibleText(root, excludedSelector = null) {
    if (!root || choiceNodeHidden(root)) return '';
    let out = '';
    const walk = node => {
      for (let child = node.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 3) {
          out += child.nodeValue || '';
        } else if (child.nodeType === 1) {
          if (choiceNodeHidden(child) || (excludedSelector && child.matches?.(excludedSelector))) continue;
          walk(child);
        }
      }
    };
    walk(root);
    return out.replace(/\s+/g, ' ').trim();
  }

  function parseEnglishEcuadorDate(value) {
    const parts = value.match(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d{1,2}) ([A-Za-z]+) (\d{4}), (\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
    if (!parts) return null;
    const [, weekday, dayStr, monthStr, yearStr, hourStr, minStr, ampm] = parts;
    const day = Number(dayStr), year = Number(yearStr), minute = Number(minStr);
    let hour = Number(hourStr);
    const monthIndex = englishMonths.indexOf(monthStr.toLowerCase());
    if (year < 2000 || monthIndex < 0 || minute > 59) return null;
    if (ampm) {
      if (hour < 1 || hour > 12) return null;
      const upper = ampm.toUpperCase();
      if (upper === 'AM') hour = hour === 12 ? 0 : hour;
      else hour = hour === 12 ? 12 : hour + 12;
    } else if (hour > 23) {
      return null;
    }
    const wall = new Date(Date.UTC(year, monthIndex, day, hour, minute));
    if (wall.getUTCMonth() !== monthIndex || wall.getUTCDate() !== day) return null;
    const expectedWeekday = wall.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    if (expectedWeekday.toLowerCase() !== weekday.toLowerCase()) return null;
    return wall.getTime() + 5 * 3600e3;
  }

  function choiceViewDates(doc, normalize) {
    const campusBlock = 'header#page-header [data-region="header-extras-container"] .header-extra [data-activityname] > [data-region="activity-dates"]';
    const standardBlock = ':is([data-for="page-activity-header"], .activity-header, [data-region="activity-information"]) [data-region="activity-dates"]';
    const blocks = [...doc.querySelectorAll(`${standardBlock}, ${campusBlock}`)].filter(node =>
      !hiddenEvidence(node) && !node.closest(choiceDateExcluded)
    );
    if (blocks.length !== 1) return undefined;
    const block = blocks[0];
    const campus = block.matches(campusBlock);
    if (campus) {
      const titles = [...block.closest('header#page-header').querySelectorAll('.page-header-headings h1')].filter(n => !hiddenEvidence(n));
      const title = normalize(visibleText(titles[0]));
      if (titles.length !== 1 || !title || title !== normalize(block.parentElement.getAttribute('data-activityname'))) return undefined;
    }
    const labelSelector = campus ? ':scope > .date-item > span.date-item-label' : 'strong';
    const labelMap = {
      'abre:': { field: 'openAt', lang: 'es' },
      'abrió:': { field: 'openAt', lang: 'es' },
      'cierra:': { field: 'closeAt', lang: 'es' },
      'cerró:': { field: 'closeAt', lang: 'es' },
      'opens:': { field: 'openAt', lang: 'en' },
      'opened:': { field: 'openAt', lang: 'en' },
      'closes:': { field: 'closeAt', lang: 'en' },
      'closed:': { field: 'closeAt', lang: 'en' }
    };
    const dates = {}, seen = new Set();
    for (const label of block.querySelectorAll(labelSelector)) {
      if (hiddenEvidence(label)) continue;
      const textLabel = visibleText(label, choiceDateExcluded).toLowerCase();
      const mapped = labelMap[textLabel];
      if (!mapped) continue;
      const { field, lang } = mapped;
      const row = label.parentElement;
      if (seen.has(field) || !row || row === block ||
          row.querySelectorAll(campus ? 'span.date-item-label' : 'strong').length !== 1 ||
          [...row.querySelectorAll('*')].some(hiddenEvidence)) {
        return undefined;
      }
      seen.add(field);
      if (campus && (row.children.length !== 1 || row.firstElementChild !== label)) return undefined;
      let rawValue;
      if (campus) {
        rawValue = normalize([...row.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' '));
      } else {
        const rowText = visibleText(row, choiceDateExcluded);
        if (!rowText.toLowerCase().startsWith(textLabel)) return undefined;
        rawValue = rowText.slice(textLabel.length).trim();
      }
      if (!rawValue) return undefined;
      const parsed = lang === 'es' ? parseEcuadorDate(rawValue) : parseEnglishEcuadorDate(rawValue);
      if (parsed === null) return undefined;
      dates[field] = parsed;
    }
    return cleanDiscoveredDates({ ...dates, source: 'moodle_view' });
  }

  // Validates connected document origin strictly from BOTH the window's effective origin
  // (doc.defaultView.origin, WHATWG HTML WindowOrWorkerGlobalScope.origin) and its HTTP(S)
  // location URL, never from document.baseURI, <base>, HTML links, or caller's global origin.
  function documentHttpOrigin(doc) {
    if (!doc || typeof doc !== 'object') return { connected: false, origin: null, opaque: false };
    let view = null;
    try { view = doc.defaultView; } catch { return { connected: true, origin: null, opaque: true }; }
    const connected = Boolean(view && doc.body?.isConnected === true);
    let loc = null;
    try { loc = doc.location ?? (connected ? view.location : null); } catch { return { connected: true, origin: null, opaque: true }; }
    if (!connected && !loc) return { connected: false, origin: null, opaque: false };
    try {
      const effectiveOrigin = typeof view?.origin === 'string' ? view.origin : '';
      const locOrigin = typeof loc?.origin === 'string' ? loc.origin : '';
      const locHref = typeof loc?.href === 'string' ? loc.href : '';
      if (!validOrigin(effectiveOrigin) || !validOrigin(locOrigin) || effectiveOrigin !== locOrigin) {
        return { connected: true, origin: null, opaque: true };
      }
      const parsedHref = new URL(locHref);
      if ((parsedHref.protocol !== 'https:' && parsedHref.protocol !== 'http:') || parsedHref.origin !== effectiveOrigin) {
        return { connected: true, origin: null, opaque: true };
      }
      return { connected: true, origin: effectiveOrigin, opaque: false };
    } catch {
      return { connected: true, origin: null, opaque: true };
    }
  }

  // Validates the final HTTP response URL for a disconnected DOMParser Choice view.
  // Requires exact canonical `<origin>/mod/choice/view.php?id=<cmid>` without normalization
  // (rejects other modules, spaces, control characters, forceview=1, fragments, extra params, redirects).
  function validateChoiceTransport(transport, expectedOrigin, expectedCmid) {
    if (!transport || typeof transport !== 'object' || Array.isArray(transport)) return null;
    if (transport.redirected === true) return null;
    if (transport.redirected !== undefined && typeof transport.redirected !== 'boolean') return null;
    if (typeof transport.url !== 'string' || !validOrigin(expectedOrigin) || !positiveId(expectedCmid)) return null;
    const expectedCanonical = `${expectedOrigin}/mod/choice/view.php?id=${expectedCmid}`;
    if (transport.url !== expectedCanonical) return null;
    const canonical = canonicalizeChoiceUrl(transport.url, expectedOrigin);
    if (!canonical || canonical.url !== expectedCanonical || canonical.cmid !== expectedCmid) return null;
    if (!allowsRequest(transport.url, {}, expectedOrigin)) return null;
    if (transport.origin !== undefined && transport.origin !== expectedOrigin) return null;
    return { origin: expectedOrigin, url: expectedCanonical };
  }

  function recognizeChoice(doc, { origin, userId, cmid, courseId, window: calendarWindow = {}, now = Date.now(), transport = null } = {}) {
    checkIdentity(doc, userId);
    const normalize = text => String(text ?? '').replace(/\s+/g, ' ').trim();
    const cmidStr = String(cmid ?? '');
    const validCmid = positiveId(cmidStr) && Number.isSafeInteger(Number(cmidStr));
    const hasExpectedCourse = courseId !== undefined && courseId !== null;
    const courseStr = hasExpectedCourse ? String(courseId) : '';
    const validExpectedCourse = !hasExpectedCourse || (positiveId(courseStr) && Number.isSafeInteger(Number(courseStr)));
    const tokens = bodyClassTokens(doc?.body);
    const cmTypes = tokens.filter(token => token.startsWith('cm-type-'));
    const regions = doc ? [...doc.querySelectorAll('#region-main')] : [];
    const mains = regions.length ? regions : (doc ? [...doc.querySelectorAll('main, [role="main"]')] : []);
    const main = mains[0];
    const cmidConfirmed = Boolean(validCmid && hasUniqueBodyToken(tokens, 'cmid-', `cmid-${cmidStr}`));
    const courseTokens = tokens.filter(token => token.startsWith('course-'));
    const validCourseToken = courseTokens.length === 1 && /^course-[1-9]\d*$/.test(courseTokens[0]) && Number.isSafeInteger(Number(courseTokens[0].slice(7)));
    const courseConfirmed = hasExpectedCourse ? Boolean(validExpectedCourse && validCourseToken && courseTokens[0] === `course-${courseStr}`) : null;

    // Origin accreditation contract:
    // - Connected HTTP(S) document: verified strictly from BOTH doc.defaultView.origin and doc.location (never baseURI/<base>).
    // - Connected opaque/about:blank document: cannot accredit an HTTP(S) origin.
    // - Disconnected DOMParser document: requires an explicit previously validated `transport` context.
    const docOriginInfo = documentHttpOrigin(doc);
    const hasTransportArg = transport !== null && transport !== undefined;
    const validTransport = hasTransportArg ? validateChoiceTransport(transport, origin, cmidStr) : null;
    let originConfirmed = false;
    let originSource = 'unverified';
    let originMismatch = false;
    if (validOrigin(origin)) {
      if (docOriginInfo.origin !== null) {
        if (docOriginInfo.origin !== origin) {
          originMismatch = true;
        } else if (!hasTransportArg || validTransport) {
          originConfirmed = true;
          originSource = 'document';
        }
      } else if (!docOriginInfo.opaque && validTransport) {
        originConfirmed = true;
        originSource = 'transport';
      }
    }

    const viewConfirmed = Boolean(
      validOrigin(origin) && doc?.body?.id === 'page-mod-choice-view' &&
      (cmTypes.length === 0 || (cmTypes.length === 1 && cmTypes[0] === 'cm-type-choice')) &&
      mains.length === 1 && main && !choiceNodeHidden(main) && !main.closest('[aria-busy="true"]')
    );
    const verifiedUserId = positiveId(String(userId ?? '')) ? String(userId) : null;
    const verifiedIdentity = Boolean(viewConfirmed && cmidConfirmed && originConfirmed && courseConfirmed !== false && verifiedUserId)
      ? {
          origin: originSource === 'document' ? docOriginInfo.origin : validTransport.origin,
          userId: verifiedUserId,
          mod: 'choice',
          cmid: cmidStr,
          ...(courseConfirmed === true ? { courseId: Number(courseStr) } : {})
        }
      : null;
    const build = (participation, availability, editable, dates, quality, provenance, signals, reason) => ({
      participation,
      availability,
      editable,
      dates,
      evidence: {
        quality,
        provenance: {
          viewConfirmed,
          cmidConfirmed,
          originConfirmed,
          originSource,
          courseConfirmed,
          identity: verifiedIdentity,
          participationSource: provenance.participationSource ?? 'none',
          availabilitySource: provenance.availabilitySource ?? 'none',
          datesSource: dates ? 'moodle_view' : 'none',
          openAtSource: provenance.openAtSource ?? 'none',
          closeAtSource: provenance.closeAtSource ?? 'none'
        },
        signals: [...new Set(signals)],
        reason
      }
    });
    if (!viewConfirmed || !cmidConfirmed || !originConfirmed || courseConfirmed === false) {
      const invalidSignals = ['invalid_view'];
      if (originMismatch) invalidSignals.push('origin_mismatch');
      else if (!originConfirmed) invalidSignals.push('origin_unverified');
      const invalidReason = originMismatch
        ? 'El origen del documento no coincide con el origen esperado'
        : !originConfirmed
          ? 'No se pudo acreditar el origen de la vista de consulta'
          : 'La vista, el módulo o el curso no se pudieron confirmar';
      return build('unknown', 'unknown', 'unknown', undefined, 'invalid_view', {}, invalidSignals, invalidReason);
    }

    // Per-source independent validation of dates (view header vs calendar window).
    const dates = choiceViewDates(doc, normalize);
    const viewOpen = calendarTime(dates?.openAt) ? dates.openAt : null;
    const viewClose = calendarTime(dates?.closeAt) ? dates.closeAt : null;

    let calOpen = !calendarWindow?.conflict && calendarTime(calendarWindow?.openAt) ? calendarWindow.openAt : null;
    let calClose = !calendarWindow?.conflict && calendarTime(calendarWindow?.closeAt) ? calendarWindow.closeAt : null;
    if (calOpen != null && calClose != null && calOpen >= calClose) {
      calOpen = null;
      calClose = null;
    }

    const resolveDateFact = (viewVal, calVal) => {
      if (viewVal != null && calVal != null) {
        if (Math.floor(viewVal / 60000) === Math.floor(calVal / 60000)) {
          return { value: calVal, source: 'header_and_calendar', conflict: false };
        }
        return { value: null, source: 'conflict', conflict: true };
      }
      if (viewVal != null) return { value: viewVal, source: 'header_dates', conflict: false };
      if (calVal != null) return { value: calVal, source: 'calendar_window', conflict: false };
      return { value: null, source: 'none', conflict: false };
    };

    let openFact = resolveDateFact(viewOpen, calOpen);
    let closeFact = resolveDateFact(viewClose, calClose);
    if (openFact.value != null && closeFact.value != null && openFact.value >= closeFact.value) {
      openFact = { value: null, source: 'conflict', conflict: true };
      closeFact = { value: null, source: 'conflict', conflict: true };
    }

    // Moodle 4.5 (mod/choice/view.php:132-155) compares time() in integer UNIX seconds:
    // not open yet when timeopen > timenow; closed when timeclose && timenow > timeclose.
    const validNow = Number.isFinite(now) && now > 0 && now <= 8640000000000;
    const nowSec = validNow ? Math.floor(now / 1000) : null;
    const beforeOpen = Boolean(nowSec !== null && openFact.value != null && Math.floor(openFact.value / 1000) > nowSec);
    const afterClose = Boolean(nowSec !== null && closeFact.value != null && nowSec > Math.floor(closeFact.value / 1000));

    const inTrustedMain = node => Boolean(node && main.contains(node) && !choiceNodeHidden(node) && !node.closest(choiceExcluded));

    // 1. #yourselection (Moodle 4.5 mod/choice/view.php:135-142, lang en/es).
    // Uses visibleText() to exclude hidden descendants and excluded subtrees; never stores chosen option text.
    const rawSelectionNodes = [...main.querySelectorAll('[id="yourselection"]')].filter(node => inTrustedMain(node) && !node.closest('form'));
    const validSelectionNodes = rawSelectionNodes.filter(node => /^(?:Your selection|Su elección)\s*:\s*\S/i.test(visibleText(node, choiceExcluded)));
    const selectionAmbiguous = rawSelectionNodes.length > 1 || (rawSelectionNodes.length === 1 && validSelectionNodes.length !== 1);
    const hasYourSelection = !selectionAmbiguous && validSelectionNodes.length === 1;

    // 2. Choice submission form (Moodle 4.5 mod/choice/renderer.php:34-110, lib.php:196-241).
    const candidateForms = [...main.querySelectorAll('form')].filter(form => {
      if (!inTrustedMain(form) || form.id === 'attemptsform') return false;
      const list = form.querySelector('ul.choices');
      if (!list || !inTrustedMain(list)) return false;
      return [...list.querySelectorAll('input[type="radio"], input[type="checkbox"]')].some(input =>
        (input.name === 'answer' || input.name === 'answer[]') && inTrustedMain(input)
      );
    });
    let formAmbiguous = candidateForms.length > 1;
    let choiceForm = null;
    if (candidateForms.length === 1) {
      const form = candidateForms[0];
      const method = (form.getAttribute('method') ?? form.method ?? '').toLowerCase();
      let actionUrl = null;
      try {
        const rawAction = form.getAttribute('action');
        if (rawAction) actionUrl = new URL(rawAction, `${origin}/mod/choice/view.php`);
      } catch {}
      const validAction = Boolean(
        method === 'post' && actionUrl && actionUrl.origin === origin &&
        actionUrl.pathname === '/mod/choice/view.php' && !actionUrl.search && !actionUrl.hash &&
        !actionUrl.username && !actionUrl.password
      );
      const hiddenInputs = [...form.elements].filter(el => el.matches?.('input[type="hidden"]:not(:disabled)'));
      const idValues = hiddenInputs.filter(el => el.name === 'id').map(el => el.value);
      const actionValues = hiddenInputs.filter(el => el.name === 'action').map(el => el.value);
      const validHidden = idValues.length === 1 && idValues[0] === cmidStr && actionValues.length === 1 && actionValues[0] === 'makechoice';
      if (!validAction || !validHidden) {
        formAmbiguous = true;
      } else {
        const answerInputs = [...form.querySelectorAll('ul.choices input[type="radio"], ul.choices input[type="checkbox"]')]
          .filter(input => (input.name === 'answer' || input.name === 'answer[]') && inTrustedMain(input));
        const enabledAnswers = answerInputs.filter(input => !isStructurallyDisabled(input));
        const submitButtons = [...form.querySelectorAll('input[type="submit"], button[type="submit"]')]
          .filter(btn => inTrustedMain(btn) && !isStructurallyDisabled(btn));
        const validSubmitButtons = submitButtons.filter(btn =>
          !btn.hasAttribute('formaction') && !btn.hasAttribute('formmethod') &&
          /^(?:Save my choice|Guardar mi elección)$/i.test(btn.tagName === 'INPUT' ? normalize(btn.value) : visibleText(btn, choiceExcluded))
        );
        const submitAmbiguous = submitButtons.length > 1 || (submitButtons.length === 1 && validSubmitButtons.length !== 1);
        const delLinks = [...form.querySelectorAll('a[href]')].filter(link => inTrustedMain(link) && !isStructurallyDisabled(link));
        const validDelLinks = delLinks.filter(link => {
          if (!/^(?:Remove my choice|Eliminar mi elección)$/i.test(visibleText(link, choiceExcluded))) return false;
          let href;
          try { href = new URL(link.getAttribute('href'), `${origin}/mod/choice/view.php`); } catch { return false; }
          if (href.origin !== origin || href.pathname !== '/mod/choice/view.php' || href.hash || String(link.getAttribute('href')).includes('#') || href.username || href.password) return false;
          const keys = [...href.searchParams.keys()].sort().join(',');
          return keys === 'action,id,sesskey' &&
            href.searchParams.getAll('id').length === 1 && href.searchParams.get('id') === cmidStr &&
            href.searchParams.getAll('action').length === 1 && href.searchParams.get('action') === 'delchoice' &&
            href.searchParams.getAll('sesskey').length === 1 && /^[a-zA-Z0-9]+$/.test(href.searchParams.get('sesskey') ?? '');
        });
        const delAmbiguous = delLinks.length > 1 || (delLinks.length === 1 && validDelLinks.length !== 1);
        const choiceFullLabel = [...form.querySelectorAll('label')].some(label =>
          inTrustedMain(label) && !label.getAttribute('for') &&
          /^(?:One or more of the options you have selected have already been filled\. Your response has not been saved\. Please make another selection\.|Una o más de las opciones que Usted ha seleccionado ya se han llenado\. Su respuesta no ha sido guardada\. Por favor, haga otra selección\.)$/i.test(visibleText(label, choiceExcluded))
        );
        const loginLabel = [...form.querySelectorAll('label')].some(label =>
          inTrustedMain(label) && !label.getAttribute('for') &&
          /^(?:You have to log in before you can submit your choice|Debe entrar antes de remitir su elección)\.?$/i.test(visibleText(label, choiceExcluded))
        );
        if (submitAmbiguous || delAmbiguous || !answerInputs.length) {
          formAmbiguous = true;
        } else {
          choiceForm = {
            hasEnabledSubmit: validSubmitButtons.length === 1,
            hasEnabledAnswer: enabledAnswers.length > 0,
            allAnswersDisabled: enabledAnswers.length === 0,
            hasDelChoice: validDelLinks.length === 1,
            choiceFullLabel,
            loginLabel
          };
        }
      }
    }

    // 3. Preview notice (Moodle 4.5 mod/choice/view.php:148, lang en/es).
    const previewRegex = /^(?:This is just a preview of the available options for this activity\. You will be able to make a choice when it opens\.|Esta es solo una vista previa de las opciones disponibles para esta actividad\. Podrá hacer una elección cuando se abra\.)$/i;
    const hasPreviewNotice = [...main.querySelectorAll('.generalbox.alert, .alert, .generalbox')].some(node =>
      inTrustedMain(node) && !node.closest('form') && previewRegex.test(visibleText(node, choiceExcluded))
    );

    // 4. Restrictions (Moodle 4.5 mod/choice/view.php:205-225, .availabilityinfo).
    const restrictionRegex = /^(?:Sorry, only enrolled users are allowed to make choices\.|Lo sentimos, solo los usuarios matriculados pueden seleccionar una opción\.|Sorry, guests are not allowed to make choices\.|Lo sentimos, los invitados no pueden responder encuestas\.)$/i;
    const hasRestrictionNotice = Boolean(choiceForm?.loginLabel) ||
      [...main.querySelectorAll('#notice p, .generalbox p, .alert, .availabilityinfo')].some(node =>
        inTrustedMain(node) && !node.closest('form') &&
        (node.matches('.availabilityinfo') || restrictionRegex.test(visibleText(node, choiceExcluded)))
      );

    // 5. Classify form shape (faithful to Moodle 4.5 lib.php:223-238 & renderer.php:85-105).
    // In Moodle 4.5, a previously selected option is kept enabled even at limit, so allAnswersDisabled + hasDelChoice is impossible.
    const activeOpenForm = Boolean(choiceForm && choiceForm.hasEnabledSubmit && choiceForm.hasEnabledAnswer && !choiceForm.loginLabel);
    const previewForm = Boolean(choiceForm && choiceForm.allAnswersDisabled && !choiceForm.hasEnabledSubmit && !choiceForm.hasDelChoice && !choiceForm.choiceFullLabel && !choiceForm.loginLabel);
    const fullForm = Boolean(choiceForm && choiceForm.allAnswersDisabled && !choiceForm.hasEnabledSubmit && choiceForm.choiceFullLabel && !choiceForm.hasDelChoice && !choiceForm.loginLabel);
    const invalidFormCombo = Boolean(choiceForm && !activeOpenForm && !previewForm && !fullForm && !choiceForm.loginLabel);

    // Separate conflicts affecting participation vs conflicts affecting availability.
    // Note (view.php:135-146): #yourselection is rendered BEFORE checking timeopen > timenow, so it is valid even when beforeOpen is true.
    const signals = [];
    if (dates) signals.push('view_dates');
    if (openFact.conflict) signals.push('open_date_conflict');
    if (closeFact.conflict) signals.push('close_date_conflict');

    const formAvailabilityConflict = Boolean(
      formAmbiguous || invalidFormCombo ||
      (hasPreviewNotice && activeOpenForm) ||
      (hasRestrictionNotice && (activeOpenForm || fullForm)) ||
      ((activeOpenForm || fullForm) && (beforeOpen || afterClose)) ||
      (hasPreviewNotice && choiceForm?.hasDelChoice) ||
      (choiceForm?.hasDelChoice && (beforeOpen || afterClose))
    );
    // A form already discarded by closure/availability cannot invalidate an independent #yourselection.
    const selectionFormConflict = Boolean(!formAvailabilityConflict && hasYourSelection && activeOpenForm && !choiceForm.hasDelChoice);
    const editConflict = Boolean(hasYourSelection && formAvailabilityConflict && (choiceForm || formAmbiguous));

    if (selectionAmbiguous) signals.push('selection_ambiguous');
    if (selectionFormConflict) signals.push('selection_form_conflict');
    if (formAvailabilityConflict) signals.push('availability_conflict');
    if (editConflict) signals.push('edit_conflict');

    // Participation (independent of availability conflicts whenever #yourselection is uniquely and validly present without selection conflict).
    let participation = 'unknown';
    let participationSource = 'none';
    const validDelChoice = Boolean(choiceForm?.hasDelChoice && activeOpenForm && !formAvailabilityConflict);
    if (!selectionAmbiguous && !selectionFormConflict) {
      if (hasYourSelection && validDelChoice) {
        participation = 'answered';
        participationSource = 'yourselection_and_delchoice_form';
        signals.push('yourselection', 'delchoice_form');
      } else if (hasYourSelection) {
        participation = 'answered';
        participationSource = 'yourselection';
        signals.push('yourselection');
      } else if (validDelChoice) {
        participation = 'answered';
        participationSource = 'delchoice_form';
        signals.push('delchoice_form');
      }
    }

    // Availability (never declare available/full when closure is confirmed or form/availability signals conflict).
    let availability = 'unknown';
    let availabilitySource = 'none';
    if (!formAvailabilityConflict && !selectionFormConflict) {
      if (hasRestrictionNotice) {
        availability = 'restricted';
        availabilitySource = 'restriction_notice';
        signals.push('restricted');
      } else if (previewForm && hasPreviewNotice) {
        availability = 'preview';
        availabilitySource = 'preview_notice';
        signals.push('preview');
      } else if (fullForm) {
        availability = 'full';
        availabilitySource = 'choice_full';
        signals.push('choice_full');
      } else if (activeOpenForm) {
        availability = 'available';
        availabilitySource = 'choice_form';
        signals.push('choice_form');
      } else if (beforeOpen) {
        availability = hasPreviewNotice ? 'preview' : 'not_yet_open';
        availabilitySource = hasPreviewNotice ? 'preview_notice' : openFact.source;
        signals.push(hasPreviewNotice ? 'preview' : 'not_yet_open');
      } else if (afterClose) {
        availability = 'closed';
        availabilitySource = closeFact.source;
        signals.push('closed');
      }
    }

    // Editability (independent fact, confirmed only when participation is confirmed and not in conflict).
    let editable = 'unknown';
    if (participation === 'answered') {
      if (validDelChoice) editable = 'updatable';
      else if ((!choiceForm || previewForm) && !formAvailabilityConflict) editable = 'locked';
    }

    const hasUncertainty = Boolean(selectionAmbiguous || selectionFormConflict || formAvailabilityConflict || openFact.conflict || closeFact.conflict);
    const quality = participation === 'answered'
      ? (hasUncertainty ? 'partial' : 'confirmed')
      : (!hasUncertainty && availability !== 'unknown')
        ? 'partial'
        : 'ambiguous';

    const reason = participation === 'answered'
      ? (hasUncertainty
        ? 'Moodle confirma una respuesta registrada, pero la disponibilidad presenta señales en conflicto'
        : editable === 'updatable'
          ? 'Moodle confirma una respuesta registrada y modificable'
          : availability === 'closed'
            ? 'Moodle confirma una respuesta registrada en consulta cerrada'
            : availability === 'not_yet_open' || availability === 'preview'
              ? 'Moodle confirma una respuesta registrada antes de la apertura'
              : 'Moodle confirma una respuesta registrada')
      : hasUncertainty
        ? 'La página muestra señales contradictorias o incompletas'
        : availability === 'available'
          ? 'Disponible para responder; participación individual sin confirmar'
          : availability === 'preview'
            ? 'Vista previa antes de la apertura; no disponible para responder'
            : availability === 'not_yet_open'
              ? 'Todavía no disponible'
              : availability === 'closed'
                ? 'Consulta cerrada sin evidencia individual confirmada'
                : availability === 'full'
                  ? 'Opciones completas; participación individual sin confirmar'
                  : availability === 'restricted'
                    ? 'Acceso restringido'
                    : 'Moodle no muestra evidencia individual ni disponibilidad verificable';

    return build(
      participation,
      availability,
      editable,
      dates,
      quality,
      {
        participationSource,
        availabilitySource,
        openAtSource: openFact.source,
        closeAtSource: closeFact.source
      },
      signals,
      reason
    );
  }

  function cleanChoiceBinding(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (raw.mod !== undefined && raw.mod !== 'choice') return null;
    const origin = validOrigin(raw.origin) ? raw.origin : null;
    const userId = positiveId(String(raw.userId ?? '')) ? String(raw.userId) : null;
    const cmidStr = String(raw.cmid ?? '');
    const cmid = positiveId(cmidStr) && Number.isSafeInteger(Number(cmidStr)) ? cmidStr : null;
    if (!origin || !userId || !cmid) return null;
    const hasCourse = raw.courseId !== undefined && raw.courseId !== null;
    let courseId = null;
    if (hasCourse) {
      const cStr = String(raw.courseId);
      if (!positiveId(cStr) || !Number.isSafeInteger(Number(cStr))) return null;
      courseId = Number(cStr);
    }
    return { origin, userId, mod: 'choice', cmid, ...(courseId !== null ? { courseId } : {}) };
  }

  function sameChoiceBinding(a, b) {
    if (!a || !b) return false;
    return a.origin === b.origin && a.userId === b.userId && a.mod === b.mod &&
      a.cmid === b.cmid && (a.courseId ?? null) === (b.courseId ?? null);
  }

  const choiceQualities = ['confirmed', 'partial', 'ambiguous', 'invalid_view'];
  const choiceAvailabilities = ['available', 'preview', 'not_yet_open', 'closed', 'full', 'restricted', 'unknown'];

  // Self-consistent pure mutability & binding contract for mod/choice (for P3-B2 integration;
  // does not mutate persistent state).
  // Contract notes:
  // - Every call requires an explicit valid `options.binding` AND a verified `current.evidence.provenance.identity`.
  // - Never reconstructs observation identity from `previous.binding` or trusts caller binding alone.
  // - `accepted: false` represents a rejected observation (storage no-op): future consumers MUST keep
  //   their existing stored state for that key and NEVER persist a rejected result as a replacement.
  // - Same-ms (`observedAt === prevObservedAt`): idempotent iff `previous.accepted === true` and outcomes match;
  //   contradictory same-ms observations are rejected (`stale_observation`, `accepted: false`).
  function reconcileChoiceParticipation(previous, current, nowOrOptions = {}) {
    const isOpts = Boolean(nowOrOptions && typeof nowOrOptions === 'object' && !Array.isArray(nowOrOptions));
    const now = isOpts ? (nowOrOptions.now ?? Date.now()) : nowOrOptions;
    const hasObservedAt = isOpts && nowOrOptions.observedAt !== undefined && nowOrOptions.observedAt !== null;
    const observedAt = hasObservedAt ? nowOrOptions.observedAt : now;
    const expectedBinding = isOpts ? cleanChoiceBinding(nowOrOptions.binding) : null;

    const rejectUnbound = (binding = null) => ({
      schema: 1,
      binding,
      status: 'incompatible_identity',
      currentParticipation: 'unknown',
      currentConfirmedAt: null,
      lastConfirmedParticipation: null,
      lastConfirmedAt: null,
      lastObservedAt: null,
      historyRetention: 'none',
      lastOutcome: null,
      accepted: false
    });

    // 1. Mandatory expected binding: never infer or reconstruct identity from previous.binding.
    if (!expectedBinding) return rejectUnbound(null);

    // 2. Validate previous state binding strictly; never expose history from another account/activity.
    const hasPrevObj = previous !== undefined && previous !== null;
    if (hasPrevObj) {
      if (typeof previous !== 'object' || Array.isArray(previous)) return rejectUnbound(expectedBinding);
      const prevBinding = cleanChoiceBinding(previous.binding);
      if (!prevBinding || !sameChoiceBinding(prevBinding, expectedBinding)) return rejectUnbound(expectedBinding);
    }

    const prevLastAt = hasPrevObj && previous.lastConfirmedParticipation === 'answered' && calendarTime(previous.lastConfirmedAt)
      ? previous.lastConfirmedAt
      : null;
    const prevObservedAt = hasPrevObj && calendarTime(previous.lastObservedAt)
      ? previous.lastObservedAt
      : prevLastAt;
    const prevHadHistory = prevLastAt !== null;
    const prevRetention = prevHadHistory
      ? (previous.historyRetention === 'historical_unconfirmed_reopened' ? 'historical_unconfirmed_reopened' : 'historical_preserved')
      : 'none';
    const prevOutcome = hasPrevObj && ['confirmed', 'reopened_clean', 'inconclusive'].includes(previous.lastOutcome)
      ? previous.lastOutcome
      : null;

    const rejectSameBinding = (status) => ({
      schema: 1,
      binding: expectedBinding,
      status,
      currentParticipation: 'unknown',
      currentConfirmedAt: null,
      lastConfirmedParticipation: prevHadHistory ? 'answered' : null,
      lastConfirmedAt: prevLastAt,
      lastObservedAt: prevObservedAt,
      historyRetention: prevRetention,
      lastOutcome: prevOutcome,
      accepted: false
    });

    // 3. Validate clock strictly: never fabricate confirmations or erase valid history.
    if (!calendarTime(now) || !calendarTime(observedAt) || observedAt > now) {
      return rejectSameBinding('rejected_clock');
    }

    // 4. Validate observation structure, quality, provenance, course confirmation and identity match.
    const ev = current?.evidence;
    const prov = ev?.provenance;
    const signals = Array.isArray(ev?.signals) && ev.signals.every(s => typeof s === 'string') ? ev.signals : null;
    const quality = choiceQualities.includes(ev?.quality) ? ev.quality : null;
    const participation = ['answered', 'unknown'].includes(current?.participation) ? current.participation : null;
    const availability = choiceAvailabilities.includes(current?.availability) ? current.availability : null;
    const courseConfirmedValid = prov?.courseConfirmed === true || prov?.courseConfirmed === false || prov?.courseConfirmed === null;
    const originConfirmedValid = prov?.originConfirmed === true && ['document', 'transport'].includes(prov?.originSource);
    const obsIdentity = cleanChoiceBinding(prov?.identity);

    if (!ev || !prov || !signals || !quality || !participation || !availability ||
        typeof prov.viewConfirmed !== 'boolean' || typeof prov.cmidConfirmed !== 'boolean' || !courseConfirmedValid ||
        !originConfirmedValid || quality === 'invalid_view' || !prov.viewConfirmed || !prov.cmidConfirmed || !obsIdentity) {
      return rejectSameBinding('incompatible_identity');
    }

    // Require course confirmation whenever expectedBinding specifies a courseId; contrast full identity tuple.
    const expectsCourse = expectedBinding.courseId !== undefined;
    if (expectsCourse ? prov.courseConfirmed !== true : prov.courseConfirmed !== null) {
      return rejectSameBinding('incompatible_identity');
    }
    if (!sameChoiceBinding(obsIdentity, expectedBinding)) {
      return rejectSameBinding('incompatible_identity');
    }

    // Validate positive participation backing signal and quality (allow 'confirmed' or legitimate 'partial'
    // when uncertainty affects only availability/dates/editability, never participation itself).
    let currentConfirmed = false;
    if (participation === 'answered') {
      const src = prov.participationSource;
      const hasBackingSignal =
        (src === 'yourselection' && signals.includes('yourselection')) ||
        (src === 'delchoice_form' && signals.includes('delchoice_form')) ||
        (src === 'yourselection_and_delchoice_form' && signals.includes('yourselection') && signals.includes('delchoice_form'));
      const participationCompromised = signals.includes('selection_ambiguous') || signals.includes('selection_form_conflict');
      if (!choiceParticipationSources.includes(src) || !hasBackingSignal || participationCompromised ||
          (quality !== 'confirmed' && quality !== 'partial')) {
        return rejectSameBinding('incompatible_identity');
      }
      currentConfirmed = true;
    } else if (prov.participationSource !== 'none') {
      return rejectSameBinding('incompatible_identity');
    }

    const currentOutcome = currentConfirmed
      ? 'confirmed'
      : (availability === 'available' || availability === 'full')
        ? 'reopened_clean'
        : 'inconclusive';

    // 5. Temporal ordering & same-millisecond policy.
    if ((prevObservedAt !== null && observedAt < prevObservedAt) || (prevLastAt !== null && observedAt < prevLastAt)) {
      return rejectSameBinding('stale_observation');
    }
    if (prevObservedAt !== null && observedAt === prevObservedAt) {
      if (hasPrevObj && previous.accepted === true && prevOutcome === currentOutcome) {
        return {
          schema: 1,
          binding: expectedBinding,
          status: previous.status,
          currentParticipation: previous.currentParticipation === 'answered' && currentConfirmed ? 'answered' : 'unknown',
          currentConfirmedAt: previous.currentParticipation === 'answered' && currentConfirmed ? prevObservedAt : null,
          lastConfirmedParticipation: prevHadHistory ? 'answered' : null,
          lastConfirmedAt: prevLastAt,
          lastObservedAt: prevObservedAt,
          historyRetention: previous.historyRetention,
          lastOutcome: prevOutcome,
          accepted: true
        };
      }
      return rejectSameBinding('stale_observation');
    }

    // 6. Strictly later accepted observation (observedAt > prevObservedAt or initial read).
    if (currentConfirmed) {
      return {
        schema: 1,
        binding: expectedBinding,
        status: 'confirmed_current',
        currentParticipation: 'answered',
        currentConfirmedAt: observedAt,
        lastConfirmedParticipation: 'answered',
        lastConfirmedAt: observedAt,
        lastObservedAt: observedAt,
        historyRetention: 'current',
        lastOutcome: 'confirmed',
        accepted: true
      };
    }

    if (prevHadHistory) {
      if (currentOutcome === 'reopened_clean') {
        return {
          schema: 1,
          binding: expectedBinding,
          status: 'unconfirmed_reopened',
          currentParticipation: 'unknown',
          currentConfirmedAt: null,
          lastConfirmedParticipation: 'answered',
          lastConfirmedAt: prevLastAt,
          lastObservedAt: observedAt,
          historyRetention: 'historical_unconfirmed_reopened',
          lastOutcome: 'reopened_clean',
          accepted: true
        };
      }
      return {
        schema: 1,
        binding: expectedBinding,
        status: 'historical_only',
        currentParticipation: 'unknown',
        currentConfirmedAt: null,
        lastConfirmedParticipation: 'answered',
        lastConfirmedAt: prevLastAt,
        lastObservedAt: observedAt,
        historyRetention: prevRetention,
        lastOutcome: 'inconclusive',
        accepted: true
      };
    }

    return {
      schema: 1,
      binding: expectedBinding,
      status: 'unknown',
      currentParticipation: 'unknown',
      currentConfirmedAt: null,
      lastConfirmedParticipation: null,
      lastConfirmedAt: null,
      lastObservedAt: observedAt,
      historyRetention: 'none',
      lastOutcome: currentOutcome,
      accepted: true
    };
  }

  // --- P3-B3-I1 / R1: Academic Choice calendar parser, integrity analysis, independent storage
  // (ugr2:<origin>:<userId>:choiceState), identity-safe reconciliation, window separation,
  // promotion/retirement, TTLs, bounded fairness scheduler, and Reverify-all round state ---
  const CHOICE_ACADEMIC_LIMITS = Object.freeze({
    schema: 1,
    normalLimit: 3,
    periodicLimit: 2,
    refreshOrdinaryLimit: 3,
    allLimit: 6,
    individualLimit: 1,
    monthRecoveryNormalLimit: 2,
    monthRecoveryPeriodicLimit: 1,
    monthIncompleteBaseMs: 2 * 60e3,
    monthIncompleteMaxMs: 60 * 60e3,
    starvationReserveCycles: 2,
    openPendingTtl: 10 * 60e3,
    confirmedTtl: 24 * 3600e3,
    restrictedOrAmbiguousTtl: 30 * 60e3,
    closedArchiveTtl: 7 * 24 * 3600e3,
    recentClosedWindow: 14 * 86400e3,
    maxMonths: 24,
    maxEventsPerMonth: 500,
    maxItems: 300,
    maxIdentityHistory: 64,
    maxCourseSeq: 100,
    maxMonthRecoverySeq: 24
  });
  const choiceAcademicOutcomes = ['confirmed', 'ambiguous', 'conflict', 'failure', 'unverified_identity', 'promoted_pending'];
  const choiceEditables = ['updatable', 'locked', 'unknown'];
  const choiceMonthCoverages = ['complete', 'empty', 'partial', 'incomplete'];
  const choiceRoundStates = ['active', 'deferred', 'paused', 'cancelled', 'failed_pending'];

  function normalizeRoundBinding(val) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const cStr = String(val.courseId ?? '');
      const gen = Number.isSafeInteger(val.generation) && val.generation >= 1 ? val.generation : 1;
      if (positiveId(cStr) && Number.isSafeInteger(Number(cStr))) {
        return { courseId: Number(cStr), generation: gen };
      }
      return null;
    }
    const cStr = String(val ?? '');
    if (positiveId(cStr) && Number.isSafeInteger(Number(cStr))) {
      return { courseId: Number(cStr), generation: 1 };
    }
    return null;
  }

  function bindingAttendedInRound(completedBindings, key, courseId, generation = 1) {
    if (!completedBindings || !Object.hasOwn(completedBindings, key)) return false;
    const norm = normalizeRoundBinding(completedBindings[key]);
    return Boolean(norm && norm.courseId === courseId && norm.generation === generation);
  }

  function parseMonthKey(monthKey) {
    if (typeof monthKey !== 'string') return null;
    const m = /^(\d{4})-(\d{1,2})$/.exec(monthKey);
    if (!m) return null;
    const year = Number(m[1]), month = Number(m[2]);
    if (!Number.isSafeInteger(year) || year < 2000 || year > 2100 || !Number.isSafeInteger(month) || month < 1 || month > 12) return null;
    return { year, month, key: `${year}-${month}`, index: year * 12 + (month - 1) };
  }

  function cleanChoiceAcademicPolicy(raw) {
    const academicEnabled = raw?.academicEnabled === true;
    return {
      academicEnabled,
      autoVerifyEnabled: academicEnabled && raw?.autoVerifyEnabled === true
    };
  }

  function emptyChoiceAcademicScheduler() {
    return {
      seq: 0,
      courseSeq: {},
      deferredCycles: {},
      monthRecoverySeq: {},
      reverifyRound: null,
      lastCompletedRound: null
    };
  }

  function emptyChoiceAcademicState() {
    return {
      schema: CHOICE_ACADEMIC_LIMITS.schema,
      policy: { academicEnabled: false, autoVerifyEnabled: false },
      months: {},
      items: {},
      historyByIdentity: {},
      bindingEpochs: {},
      scheduler: emptyChoiceAcademicScheduler()
    };
  }

  function isChoiceCalendarCandidate(ev) {
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return false;
    if (ev.modulename === 'choice' || ev.component === 'mod_choice') return true;
    if (typeof ev.url === 'string' && /\/mod\/choice\//i.test(ev.url)) return true;
    if (typeof ev.action?.url === 'string' && /\/mod\/choice\//i.test(ev.action.url)) return true;
    return false;
  }

  // Dedicated Choice calendar parser (never reuses assign/quiz/feedback rules indiscriminately).
  // Strictly requires canonical ev.url (/mod/choice/view.php?id=<cmid>), never falls back to instance/eventId/action/edit/delete/viewurl,
  // never requires action, never uses overdue to infer participation, never conflates openAt/closeAt/dueAt,
  // and uses validated timestart without turning distinct Moodle timesort values into spurious rejections.
  function parseChoiceCalendarEvent(ev, origin) {
    if (!ev || typeof ev !== 'object' || Array.isArray(ev) || !validOrigin(origin)) return null;
    if (ev.modulename !== 'choice' || ev.component !== 'mod_choice') return null;
    if (!['open', 'close'].includes(ev.eventtype)) return null;
    if (ev.visible !== undefined && ev.visible !== 1 && ev.visible !== true) return null;
    const eventId = String(ev.id ?? '');
    if (!positiveId(eventId) || !Number.isSafeInteger(Number(eventId))) return null;
    const ts = ev.timestart;
    if (!Number.isSafeInteger(ts) || ts <= 0 || !calendarTime(ts * 1000)) return null;
    const courseIdStr = String(ev.course?.id ?? '');
    if (!positiveId(courseIdStr) || !Number.isSafeInteger(Number(courseIdStr))) return null;
    const courseId = Number(courseIdStr);
    if (ev.courseid !== undefined && ev.courseid !== null) {
      const altCourseStr = String(ev.courseid);
      if (!positiveId(altCourseStr) || !Number.isSafeInteger(Number(altCourseStr)) || Number(altCourseStr) !== courseId) return null;
    }
    if (typeof ev.url !== 'string') return null;
    const parsed = canonicalizeChoiceUrl(ev.url, origin);
    if (!parsed || parsed.mod !== 'choice') return null;
    if (ev.instance !== undefined && ev.instance !== null) {
      const instStr = String(ev.instance);
      if (!positiveId(instStr) || !Number.isSafeInteger(Number(instStr)) || instStr !== parsed.cmid) return null;
    }
    if (ev.cmid !== undefined && ev.cmid !== null) {
      const cmidStr = String(ev.cmid);
      if (!positiveId(cmidStr) || !Number.isSafeInteger(Number(cmidStr)) || cmidStr !== parsed.cmid) return null;
    }
    if (ev.action !== undefined && ev.action !== null) {
      if (typeof ev.action !== 'object' || Array.isArray(ev.action)) return null;
      if (typeof ev.action.url === 'string' && ev.action.url.trim()) {
        const actionParsed = canonicalizeChoiceUrl(ev.action.url, origin);
        if (!actionParsed || actionParsed.cmid !== parsed.cmid) return null;
      }
    }
    const rawName = (typeof ev.activityname === 'string' && ev.activityname.trim())
      ? ev.activityname
      : (typeof ev.name === 'string' ? ev.name : '');
    const name = cleanDiscoveredTitle(rawName, 'choice');
    const rawCourse = ev.course?.fullnamedisplay || ev.course?.fullname || '';
    const course = (typeof rawCourse === 'string'
      ? rawCourse.replace(/\s+/g, ' ').trim().slice(0, DISCOVERED_LIMITS.maxTitleLength).trim()
      : '') || 'Sin curso';
    const isOpen = ev.eventtype === 'open';
    return {
      eventId,
      key: parsed.key,
      mod: 'choice',
      cmid: parsed.cmid,
      component: 'mod_choice',
      eventtype: ev.eventtype,
      url: parsed.url,
      name,
      courseId,
      course,
      openAt: isOpen ? ts * 1000 : null,
      closeAt: isOpen ? null : ts * 1000,
      timestart: ts
    };
  }

  // Shared monthly calendar classification policy conforming to Moodle 4.5 exporters
  // (month_exporter.php, week_exporter.php, week_day_exporter.php / day_exporter.php, date_exporter.php).
  // Classifies every monthly response into one of four states:
  //   - 'failed'              : structurally incompatible, unloaded (initialeventsloaded:false), empty weeks,
  //                             month/scope/view mismatch, or contradictory temporal/padding/hasevents metadata.
  //   - 'partial'             : structurally coherent incomplete subset (missing mandatory exporter metadata or
  //                             incomplete day/week coverage; may contribute validated positive events,
  //                             NEVER retires prior activities and NEVER renews complete freshness stamps).
  //   - 'complete_populated'  : full validated month with >= 1 raw calendar event (canRetire & canRenewStamp).
  //   - 'complete_empty'      : full validated month with 0 raw calendar events (canRetire & canRenewStamp).
  // Timezone policy (R3A-04): Moodle 4.5 exports local-midnight UNIX timestamps without an explicit IANA zone field.
  // Offsets are validated against real IANA bounds UTC-12:00 (-43200 s) .. UTC+14:00 (+50400 s), host-TZ independent,
  // with inter-day DST coherence (<= 7200 s drift within a month) and date.timestamp cross-checked against day.timestamp.
  // Inherent 2h overlap between UTC+12..+14 of day D and UTC-12..-10 of day D-1 when no zone is reported is documented.
  const MIN_CALENDAR_TZ_OFFSET_SEC = -12 * 3600;
  const MAX_CALENDAR_TZ_OFFSET_SEC = 14 * 3600;
  const MAX_CALENDAR_DST_SHIFT_SEC = 2 * 3600;

  function gregorianDayOfYear(year, month, mday) {
    return Math.floor((Date.UTC(year, month - 1, mday) - Date.UTC(year, 0, 1)) / 86400000);
  }

  function parseCalendarTimeOfDay(obj) {
    const { hours, minutes, seconds } = obj;
    const complete = hours !== undefined && minutes !== undefined && seconds !== undefined;
    const valid = [hours, minutes, seconds].every((value, index) =>
      value === undefined || Number.isSafeInteger(value) && value >= 0 && value <= (index === 0 ? 23 : 59));
    if (!valid) return { complete, valid, earliest: null, latest: null, sec: null };
    const earliest = (hours ?? 0) * 3600 + (minutes ?? 0) * 60 + (seconds ?? 0);
    const latest = (hours ?? 23) * 3600 + (minutes ?? 59) * 60 + (seconds ?? 59);
    return { complete, valid, earliest, latest, sec: complete ? earliest : null };
  }

  function inspectCalendarCivilFields(fields, month, monthRequired) {
    const { year, mon, mday, yday, wday, timestamp } = fields;
    const { year: expectedYear, month: expectedMonth, days, firstWday, firstYday } = month;
    const time = parseCalendarTimeOfDay(fields);
    const missing = year === undefined || (monthRequired && mon === undefined) ||
      mday === undefined || yday === undefined || wday === undefined || timestamp === undefined || !time.complete;
    const issues = [];
    if (year !== undefined && year !== expectedYear) issues.push('year');
    if (mon !== undefined && mon !== expectedMonth) issues.push('month');
    const dayOfMonth = Number.isSafeInteger(mday) && mday >= 1 && mday <= days ? mday : null;
    if (mday !== undefined && dayOfMonth === null) issues.push('mday');
    const ordinalDay = Number.isSafeInteger(yday) && yday >= firstYday && yday < firstYday + days
      ? yday - firstYday + 1 : null;
    if (yday !== undefined && (ordinalDay === null || (dayOfMonth !== null && ordinalDay !== dayOfMonth))) issues.push('yday');
    // The ordinal and weekday can constrain the timestamp even when mday is absent.
    // They do not replace the explicit mday needed to admit events from a day.
    const knownDay = dayOfMonth ?? ordinalDay;
    const validWeekday = Number.isSafeInteger(wday) && wday >= 0 && wday <= 6;
    if (wday !== undefined && (!validWeekday || (knownDay !== null && wday !== (firstWday + knownDay - 1) % 7))) {
      issues.push('wday');
    }
    if (!time.valid || (timestamp !== undefined && (!Number.isSafeInteger(timestamp) || timestamp <= 0))) {
      issues.push('timestamp');
    } else if (timestamp !== undefined) {
      const matches = day => {
        const midnight = Date.UTC(expectedYear, expectedMonth - 1, day) / 1000;
        return timestamp >= midnight + time.earliest - MAX_CALENDAR_TZ_OFFSET_SEC &&
          timestamp <= midnight + time.latest - MIN_CALENDAR_TZ_OFFSET_SEC;
      };
      const firstPossible = validWeekday ? (wday - firstWday + 7) % 7 + 1 : 1;
      const step = validWeekday ? 7 : 1;
      let compatible = knownDay !== null && matches(knownDay);
      if (knownDay === null) {
        for (let day = firstPossible; day <= days && !compatible; day += step) compatible = matches(day);
      }
      if (!compatible) issues.push('timestamp');
    }
    return { missing, issues, mday: dayOfMonth, time, timestamp };
  }

  function classifyCalendarMonthResponse(data, expectedMonth = null, options = {}) {
    const expectedCourseId = Number.isSafeInteger(options.expectedCourseId) ? options.expectedCourseId : 1;
    const expectedCategoryId = Number.isSafeInteger(options.expectedCategoryId) ? options.expectedCategoryId : 0;
    const expectedView = typeof options.expectedView === 'string' && options.expectedView ? options.expectedView : 'month';
    const fatalIssues = [];
    const nonFatalIssues = [];
    const fail = (issues) => {
      const uniqueFatal = [...new Set(issues)];
      return {
        classification: 'failed',
        ok: false,
        complete: false,
        canRetire: false,
        canRenewStamp: false,
        rawEvents: [],
        issues: uniqueFatal,
        fatalIssues: uniqueFatal,
        reason: uniqueFatal[0] ?? 'invalid_payload'
      };
    };

    if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.weeks)) {
      return fail(['invalid_weeks']);
    }

    const validExpectedMonth = Boolean(
      expectedMonth &&
      Number.isSafeInteger(expectedMonth.year) && expectedMonth.year >= 2000 && expectedMonth.year <= 2100 &&
      Number.isSafeInteger(expectedMonth.month) && expectedMonth.month >= 1 && expectedMonth.month <= 12
    );
    const expectedDays = validExpectedMonth
      ? new Date(Date.UTC(expectedMonth.year, expectedMonth.month, 0)).getUTCDate()
      : null;
    const firstGregWday = validExpectedMonth
      ? new Date(Date.UTC(expectedMonth.year, expectedMonth.month - 1, 1)).getUTCDay()
      : null;
    const civilMonth = validExpectedMonth ? { ...expectedMonth, days: expectedDays, firstWday: firstGregWday,
      firstYday: gregorianDayOfYear(expectedMonth.year, expectedMonth.month, 1) } : null;
    if (!validExpectedMonth) {
      nonFatalIssues.push('missing_expected_month');
    }

    // 1. initialeventsloaded (Moodle 4.5 month_exporter.php: PARAM_BOOL, default true, always exported)
    if (data.initialeventsloaded === false) {
      fatalIssues.push('initialevents_not_loaded');
    } else if (data.initialeventsloaded !== undefined && typeof data.initialeventsloaded !== 'boolean') {
      fatalIssues.push('invalid_initialeventsloaded');
    } else if (data.initialeventsloaded === undefined) {
      nonFatalIssues.push('missing_initialeventsloaded');
    }

    // 2. Scope (courseid required, categoryid optional default 0) and view ('month' for mini:false)
    if (data.courseid !== undefined) {
      if (!Number.isSafeInteger(data.courseid) || data.courseid !== expectedCourseId) {
        fatalIssues.push('scope_courseid_mismatch');
      }
    } else {
      nonFatalIssues.push('missing_courseid');
    }
    if (data.categoryid !== undefined) {
      if (!Number.isSafeInteger(data.categoryid) || data.categoryid !== expectedCategoryId) {
        fatalIssues.push('scope_categoryid_mismatch');
      }
    }
    if (data.view !== undefined) {
      if (typeof data.view !== 'string' || data.view !== expectedView) {
        fatalIssues.push('view_mismatch');
      }
    } else {
      nonFatalIssues.push('missing_view');
    }

    // 3. Requested vs received month and mandatory date_exporter metadata (R3A-03 / R3A-04)
    const hasDateObj = Boolean(data.date && typeof data.date === 'object' && !Array.isArray(data.date));
    if (data.date === undefined) {
      nonFatalIssues.push('missing_date');
    } else if (!hasDateObj) {
      fatalIssues.push('invalid_date');
    }
    const dateYear = hasDateObj ? data.date.year : undefined;
    const dateMon = hasDateObj ? data.date.mon : undefined;
    const topYear = data.year;
    const topMonth = data.month;
    if (dateYear !== undefined && !Number.isSafeInteger(dateYear)) fatalIssues.push('invalid_date');
    if (dateMon !== undefined && (!Number.isSafeInteger(dateMon) || dateMon < 1 || dateMon > 12)) fatalIssues.push('invalid_date');
    if (topYear !== undefined && !Number.isSafeInteger(topYear)) fatalIssues.push('invalid_date');
    if (topMonth !== undefined && (!Number.isSafeInteger(topMonth) || topMonth < 1 || topMonth > 12)) fatalIssues.push('invalid_date');
    if (Number.isSafeInteger(dateYear) && Number.isSafeInteger(topYear) && dateYear !== topYear) fatalIssues.push('month_mismatch');
    if (Number.isSafeInteger(dateMon) && Number.isSafeInteger(topMonth) && dateMon !== topMonth) fatalIssues.push('month_mismatch');

    const respYear = Number.isSafeInteger(dateYear) ? dateYear : (Number.isSafeInteger(topYear) ? topYear : null);
    const respMonth = Number.isSafeInteger(dateMon) ? dateMon : (Number.isSafeInteger(topMonth) ? topMonth : null);
    let validDateMday = null;
    let dateTimestamp = null;
    let dateTod = null;
    if (validExpectedMonth) {
      if ((respYear !== null && respYear !== expectedMonth.year) || (respMonth !== null && respMonth !== expectedMonth.month)) {
        fatalIssues.push('month_mismatch');
      } else if (respYear === null || respMonth === null) {
        nonFatalIssues.push('missing_month_identity');
      }
      if (hasDateObj) {
        const civil = inspectCalendarCivilFields(data.date, civilMonth, true);
        if (civil.missing) nonFatalIssues.push('missing_date_metadata');
        for (const field of civil.issues) {
          fatalIssues.push(field === 'mday' ? 'invalid_date' :
            field === 'year' || field === 'month' ? 'month_mismatch' : `date_${field}_mismatch`);
        }
        validDateMday = civil.mday;
        dateTimestamp = civil.timestamp ?? null;
        dateTod = civil.time;
      }
    }

    // 4. daynames (Moodle 4.5 month_exporter.php + day_name_exporter.php: mandatory 7-day cyclic sequence)
    let startWdayFromNames = null;
    if (data.daynames === undefined) {
      nonFatalIssues.push('missing_daynames');
    } else if (!Array.isArray(data.daynames) || data.daynames.length !== 7) {
      fatalIssues.push('invalid_daynames');
    } else {
      const firstDayno = data.daynames[0]?.dayno;
      if (!Number.isSafeInteger(firstDayno) || firstDayno < 0 || firstDayno > 6) {
        fatalIssues.push('invalid_daynames');
      } else {
        let allDaynamesValid = true;
        for (let i = 0; i < 7; i++) {
          const dn = data.daynames[i];
          if (!dn || typeof dn !== 'object' || Array.isArray(dn) || !Number.isSafeInteger(dn.dayno) || dn.dayno !== (firstDayno + i) % 7) {
            allDaynamesValid = false;
            break;
          }
        }
        if (!allDaynamesValid) {
          fatalIssues.push('invalid_daynames');
        } else {
          startWdayFromNames = firstDayno;
        }
      }
    }

    // 5. weeks (Moodle 4.5 week_exporter.php & week_day_exporter.php / day_exporter.php)
    const weeks = data.weeks;
    if (weeks.length === 0) {
      fatalIssues.push('empty_weeks');
    }
    if (fatalIssues.length > 0) {
      return fail(fatalIssues);
    }

    const rawEvents = [];
    const seenDays = new Set();
    const dayTsByMday = new Map();
    let expectedMday = 1;
    let pre0 = null;
    let firstMdayOfWeek0 = null;
    let prevDayTs = null;
    let prevDayMday = null;
    let prevDayTodSec = 0;
    let minDayOffset = null;
    let maxDayOffset = null;

    for (let wi = 0; wi < weeks.length; wi++) {
      const w = weeks[wi];
      if (!w || typeof w !== 'object' || Array.isArray(w) || !Array.isArray(w.days) || w.days.length === 0 || w.days.length > 7) {
        fatalIssues.push('invalid_week');
        continue;
      }
      let weekPre = 0;
      let weekHasPadding = false;
      const hasPre = w.prepadding !== undefined;
      const hasPost = w.postpadding !== undefined;
      if (!hasPre && !hasPost) {
        nonFatalIssues.push('missing_week_padding');
      } else if (!Array.isArray(w.prepadding) || !Array.isArray(w.postpadding)) {
        fatalIssues.push('incompatible_padding');
      } else {
        const pre = w.prepadding.length;
        const post = w.postpadding.length;
        // Official Moodle 4.5 week_exporter.php sequence: [0, 1, ..., n-1]
        const preValid = pre <= 6 && w.prepadding.every((x, idx) => Number.isSafeInteger(x) && x === idx);
        const postValid = post <= 6 && w.postpadding.every((x, idx) => Number.isSafeInteger(x) && x === idx);
        weekPre = pre;
        weekHasPadding = true;
        if (!preValid || !postValid) {
          fatalIssues.push('incompatible_padding');
        }
        if (pre + w.days.length + post !== 7) {
          fatalIssues.push('truncated_week');
        }
        if (weeks.length > 1) {
          if (wi === 0) {
            if (post !== 0) fatalIssues.push('incompatible_padding');
          } else if (wi < weeks.length - 1) {
            if (pre !== 0 || post !== 0 || w.days.length !== 7) fatalIssues.push('incompatible_padding');
          } else {
            if (pre !== 0) fatalIssues.push('incompatible_padding');
          }
        } else if (pre > 0 && post > 0) {
          fatalIssues.push('incompatible_padding');
        }
        if (wi === 0) {
          pre0 = pre;
          const candidateMday0 = w.days[0]?.mday;
          if (validExpectedMonth && Number.isSafeInteger(candidateMday0) && candidateMday0 >= 1 && candidateMday0 <= expectedDays) {
            firstMdayOfWeek0 = candidateMday0;
          }
          if (firstMdayOfWeek0 !== null && startWdayFromNames !== null) {
            const wdayOfFirst0 = (firstGregWday + firstMdayOfWeek0 - 1) % 7;
            const expectedPre0 = (wdayOfFirst0 - startWdayFromNames + 7) % 7;
            if (pre !== expectedPre0) {
              fatalIssues.push('incompatible_padding');
            }
          }
        }
      }

      for (let di = 0; di < w.days.length; di++) {
        const d = w.days[di];
        if (!d || typeof d !== 'object' || Array.isArray(d) || !Array.isArray(d.events)) {
          fatalIssues.push('invalid_day_events');
          continue;
        }
        if (d.hasevents === undefined) {
          nonFatalIssues.push('missing_day_metadata');
        } else if (typeof d.hasevents !== 'boolean' || d.hasevents !== (d.events.length > 0)) {
          fatalIssues.push('hasevents_mismatch');
        }
        if (!civilMonth) continue;
        const civil = inspectCalendarCivilFields(d, civilMonth, false);
        if (civil.missing) nonFatalIssues.push('missing_day_metadata');
        if (d.mday === undefined) nonFatalIssues.push('missing_or_invalid_mday');
        if (civil.issues.length > 0) {
          for (const field of civil.issues) {
            const issue = field === 'mday' ? 'invalid_mday' : `day_${field}_mismatch`;
            if (d.mday === undefined || (field === 'timestamp' && civil.time.valid)) nonFatalIssues.push(issue);
            else fatalIssues.push(issue);
          }
          continue;
        }
        if (civil.mday === null) continue;

        if (seenDays.has(civil.mday)) nonFatalIssues.push('duplicate_day');
        else seenDays.add(civil.mday);
        if (civil.mday !== expectedMday) nonFatalIssues.push('day_order_or_gap');
        expectedMday++;
        if (d.wday !== undefined && weekHasPadding && pre0 !== null &&
            (startWdayFromNames !== null || firstMdayOfWeek0 !== null)) {
          const startWday = startWdayFromNames ??
            ((firstGregWday + firstMdayOfWeek0 - 1) % 7 - pre0 + 7) % 7;
          if (((d.wday - startWday + 7) % 7) !== weekPre + di) fatalIssues.push('incompatible_padding');
        }
        if (civil.timestamp !== undefined && civil.time.complete) {
          const { mday, time, timestamp } = civil;
          const midnight = Date.UTC(expectedMonth.year, expectedMonth.month - 1, mday) / 1000;
          const dayOffset = midnight + time.sec - timestamp;
          minDayOffset = minDayOffset === null ? dayOffset : Math.min(minDayOffset, dayOffset);
          maxDayOffset = maxDayOffset === null ? dayOffset : Math.max(maxDayOffset, dayOffset);
          if (maxDayOffset - minDayOffset > MAX_CALENDAR_DST_SHIFT_SEC) {
            fatalIssues.push('day_timestamp_mismatch');
          }
          if (prevDayMday !== null && mday > prevDayMday) {
            const dayDiff = mday - prevDayMday;
            const expectedDelta = dayDiff * 86400 + (time.sec - prevDayTodSec);
            const actualDelta = timestamp - prevDayTs;
            if (actualDelta <= 0 || Math.abs(actualDelta - expectedDelta) > MAX_CALENDAR_DST_SHIFT_SEC) {
              fatalIssues.push('day_timestamp_mismatch');
            }
          }
          dayTsByMday.set(mday, { ts: timestamp, offset: dayOffset, todSec: time.sec });
          prevDayTs = timestamp;
          prevDayMday = mday;
          prevDayTodSec = time.sec;
        }
        for (const ev of d.events) {
          if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
            fatalIssues.push('malformed_event');
            continue;
          }
          rawEvents.push(ev);
        }
      }
    }

    // Both copies of the same civil time must agree. A different time on the
    // same day can use the next day's observed offset after a clock change.
    if (dateTimestamp !== null && dateTod?.complete && dateTod.valid) {
      const dayInfo = dayTsByMday.get(validDateMday);
      if (dayInfo) {
        const sameOffsetTimestamp = dayInfo.ts + dateTod.sec - dayInfo.todSec;
        const adjacentDay = dayTsByMday.get(validDateMday + (dateTod.sec > dayInfo.todSec ? 1 : -1));
        const adjacentOffsetMatches = dateTod.sec !== dayInfo.todSec && adjacentDay &&
          dateTimestamp === sameOffsetTimestamp + dayInfo.offset - adjacentDay.offset;
        if (dateTimestamp !== sameOffsetTimestamp && !adjacentOffsetMatches) {
          fatalIssues.push('date_timestamp_mismatch');
        }
      }
    }
    // Without a zone name, a month with multiple offset changes lacks enough
    // evidence for negative facts. The limit is an accreditation policy.
    let previousOffset, offsetChanges = 0;
    for (const { offset } of dayTsByMday.values()) {
      if (previousOffset !== undefined && offset !== previousOffset) offsetChanges++;
      previousOffset = offset;
    }
    if (offsetChanges > 1) nonFatalIssues.push('unconfirmed_day_offset');

    if (fatalIssues.length > 0) {
      return fail(fatalIssues);
    }

    if (validExpectedMonth) {
      if (seenDays.size !== expectedDays || expectedMday !== expectedDays + 1) {
        nonFatalIssues.push('incomplete_month_days');
      }
      if (pre0 !== null) {
        const expectedWeeks = Math.ceil((pre0 + expectedDays) / 7);
        if (weeks.length !== expectedWeeks) {
          nonFatalIssues.push('week_count_mismatch');
        } else {
          const lastWeek = weeks[weeks.length - 1];
          const expectedPostLast = (7 - ((pre0 + expectedDays) % 7)) % 7;
          if (Array.isArray(lastWeek?.postpadding) && lastWeek.postpadding.length !== expectedPostLast) {
            return fail(['incompatible_padding']);
          }
        }
      }
    }

    const uniqueIssues = [...new Set(nonFatalIssues)];
    if (uniqueIssues.length > 0) {
      return {
        classification: 'partial',
        ok: true,
        complete: false,
        canRetire: false,
        canRenewStamp: false,
        rawEvents,
        issues: uniqueIssues,
        fatalIssues: [],
        reason: uniqueIssues[0]
      };
    }

    return {
      classification: rawEvents.length > 0 ? 'complete_populated' : 'complete_empty',
      ok: true,
      complete: true,
      canRetire: true,
      canRenewStamp: true,
      rawEvents,
      issues: [],
      fatalIssues: [],
      reason: null
    };
  }

  // Ordinary monthly calendar extractor backed by the shared monthly classification policy (R2-01 / R3-A).
  function extractOrdinaryCalendarEvents(data, expectedMonth = null, options = {}) {
    const classified = classifyCalendarMonthResponse(data, expectedMonth, options);
    return {
      ok: classified.ok,
      classification: classified.classification,
      complete: classified.complete,
      canRetire: classified.canRetire,
      canRenewStamp: classified.canRenewStamp,
      reason: classified.reason,
      issues: classified.issues,
      fatalIssues: classified.fatalIssues,
      events: classified.rawEvents
    };
  }

  // Identifies whether a raw Moodle calendar event belongs to the ordinary academic domain
  // (assign/quiz/forum due|close, visible feedback open|close, or malformed/uncertain ordinary candidate)
  // vs legitimately ignored non-ordinary events (Choice, user/site/course/category events, unsupported modules,
  // non-tracked Moodle eventtypes like gradingdue/open/expectcompletionon, or hidden feedback).
  const CALENDAR_MODULE_PATH = /^\/mod\/([a-z][a-z0-9_]*)(?:\/|$)/;
  const UNTRACKED_ORDINARY_TYPES = new Set(['open', 'gradingdue', 'expectcompletionon']);

  function calendarModuleLink(value, origin, isAction = false) {
    if (typeof value !== 'string' || !value.trim()) return null;
    try {
      const url = new URL(value, origin);
      const mod = CALENDAR_MODULE_PATH.exec(url.pathname)?.[1];
      if (!mod) return null;
      let param = url.pathname === `/mod/${mod}/view.php` ? 'id' : null;
      if (isAction && url.pathname === '/mod/feedback/complete.php') param = 'id';
      if (isAction && url.pathname === '/mod/quiz/startattempt.php') param = 'cmid';
      const ids = param ? url.searchParams.getAll(param) : [];
      const cmid = url.origin === origin && !url.username && !url.password && !url.hash &&
        ids.length === 1 && positiveId(ids[0]) ? ids[0] : null;
      return { mod, cmid };
    } catch {
      return null;
    }
  }

  function classifyOrdinaryEventCandidate(ev, origin) {
    const { modulename: mod, component, instance, eventtype: type } = ev;
    const primary = calendarModuleLink(ev.url, origin);
    const action = calendarModuleLink(ev.action?.url, origin, true);
    const componentMod = typeof component === 'string' && component.startsWith('mod_') ? component.slice(4) : null;
    const ordinaryMod = value => typeof value === 'string' && Object.hasOwn(mods, value);
    if (![mod, componentMod, primary?.mod, action?.mod].some(ordinaryMod)) {
      return mod != null && typeof mod !== 'string' ? 'reject' : 'ignore';
    }

    if (!ordinaryMod(mod) || (component != null && component !== '' && component !== `mod_${mod}`)) return 'reject';
    if ((ev.url != null && (!primary?.cmid || primary.mod !== mod)) ||
        (ev.action != null && (!action?.cmid || action.mod !== mod))) return 'reject';
    // In the Moodle 4.5 monthly exporter, instance is the course-module ID.
    if (instance != null && (!Number.isSafeInteger(instance) || instance <= 0)) return 'reject';
    const rawCmid = ev.cmid;
    if (Object.hasOwn(ev, 'cmid') && !((typeof rawCmid === 'string' || typeof rawCmid === 'number') &&
        positiveId(rawCmid) && Number.isSafeInteger(Number(rawCmid)))) return 'reject';
    const cmids = new Set([primary?.cmid, action?.cmid, instance, rawCmid].filter(id => id != null).map(String));
    if (cmids.size > 1) return 'reject';

    const courseIds = [ev.course?.id, ev.courseid].filter(id => id != null);
    if (courseIds.some(id => !Number.isSafeInteger(id) || id < 0) ||
        new Set(courseIds).size > 1) return 'reject';

    if (mod === 'feedback') {
      if (!['open', 'close'].includes(type)) return type === 'expectcompletionon' ? 'ignore' : 'reject';
      return ev.visible === 0 || ev.visible === false ? 'ignore' : 'candidate';
    }
    if (UNTRACKED_ORDINARY_TYPES.has(type)) return 'ignore';
    return ['due', 'close'].includes(type) && primary?.cmid ? 'candidate' : 'reject';
  }

  function sameOrdinaryCalendarItem(a, b) {
    return Boolean(
      a && b &&
      a.id === b.id && a.mod === b.mod && a.cmid === b.cmid && a.url === b.url &&
      a.due === b.due && a.openAt === b.openAt && a.closeAt === b.closeAt &&
      a.courseId === b.courseId && a.course === b.course && a.name === b.name
    );
  }

  // Semantic analyzer for the ordinary monthly calendar domain (R3A-01 + intra-response R3A-02).
  // Strictly monotonic attenuation: cannot upgrade permissions denied by shared structural classification.
  function analyzeOrdinaryCalendarMonthResponse(data, origin, expectedMonth = null, options = {}) {
    if (!validOrigin(origin)) {
      return {
        ok: false,
        classification: 'failed',
        sharedClassification: 'failed',
        complete: false,
        canRetire: false,
        canRenewStamp: false,
        items: [],
        rawEvents: [],
        rejectedCount: 0,
        conflictCount: 0,
        issues: ['invalid_origin'],
        fatalIssues: ['invalid_origin'],
        reason: 'invalid_origin'
      };
    }
    const shared = classifyCalendarMonthResponse(data, expectedMonth, options);
    if (shared.classification === 'failed') {
      return {
        ok: false,
        classification: 'failed',
        sharedClassification: 'failed',
        complete: false,
        canRetire: false,
        canRenewStamp: false,
        items: [],
        rawEvents: [],
        rejectedCount: 0,
        conflictCount: 0,
        issues: shared.issues,
        fatalIssues: shared.fatalIssues,
        reason: shared.reason
      };
    }

    const byId = new Map();
    const conflictedIds = new Set();
    const semanticIssues = [];
    let rejectedCount = 0;
    let conflictCount = 0;

    for (const ev of shared.rawEvents) {
      const candidate = classifyOrdinaryEventCandidate(ev, origin);
      if (candidate === 'ignore') continue;
      const primaryEvent = ev.modulename === 'feedback' && ev.url != null ? { ...ev, action: undefined } : ev;
      const parsed = candidate === 'candidate' ? item(primaryEvent, origin) : null;
      if (!parsed || !positiveId(parsed.id) || !positiveId(parsed.cmid)) {
        rejectedCount++;
        semanticIssues.push('ordinary_event_rejected');
        continue;
      }
      if (conflictedIds.has(parsed.id)) {
        conflictCount++;
        semanticIssues.push('ordinary_event_conflict');
        continue;
      }
      const prev = byId.get(parsed.id);
      if (prev) {
        if (prev.type !== ev.eventtype || !sameOrdinaryCalendarItem(prev.item, parsed)) {
          conflictCount++;
          semanticIssues.push('ordinary_event_conflict');
          byId.delete(parsed.id);
          conflictedIds.add(parsed.id);
        }
        continue;
      }
      byId.set(parsed.id, { item: parsed, type: ev.eventtype });
    }

    const items = [...byId.values()].map(entry => entry.item);
    const allIssues = [...new Set([...shared.issues, ...semanticIssues])];
    const canRetire = shared.canRetire && rejectedCount === 0 && conflictCount === 0;
    const canRenewStamp = shared.canRenewStamp && rejectedCount === 0 && conflictCount === 0;
    const complete = canRetire && canRenewStamp;
    const classification = complete
      ? (items.length > 0 ? 'complete_populated' : 'complete_empty')
      : 'partial';
    return {
      ok: true,
      classification,
      sharedClassification: shared.classification,
      complete,
      canRetire,
      canRenewStamp,
      items,
      rawEvents: shared.rawEvents,
      rejectedCount,
      conflictCount,
      issues: allIssues,
      fatalIssues: [],
      reason: allIssues[0] ?? null
    };
  }

  // Plans a safe ordinary month merge across the target month and all persisted months (R3A-02).
  // Prevents partial responses from overwriting an event ID with an incompatible academic binding
  // or shifting active temporal projection metadata without full-month accreditation.
  // Never upgrades canRetire or canRenewStamp beyond what the upstream report authorized.
  function planOrdinaryMonthMerge(cache, monthKey, report, { syncedAt = Date.now() } = {}) {
    const old = cache?.months?.[monthKey];
    const previousItems = new Map((old?.items || []).map(it => [it.id, it]));
    const previousIds = new Set(old?.activeIds ?? old?.items.map(it => it.id) ?? []);
    const incomingItems = (report?.items || []).map(it => ({ ...it, synced: it.synced ?? syncedAt }));

    // Index persisted items across ALL months to catch cross-month ID collisions and active projection conflicts.
    const persistedByEventId = new Map();
    const activeByActivityKey = new Map();
    for (const [mk, month] of Object.entries(cache?.months || {})) {
      if (!month || !Array.isArray(month.items)) continue;
      const actSet = new Set(month.activeIds ?? month.items.map(it => it.id));
      for (const it of month.items) {
        const isAct = actSet.has(it.id);
        const existing = persistedByEventId.get(it.id);
        if (!existing || (mk === monthKey && existing.monthKey !== monthKey) || (isAct && !existing.active)) {
          persistedByEventId.set(it.id, { item: it, monthKey: mk, active: isAct });
        }
        if (isAct) {
          const ak = `${it.mod}:${it.cmid}`;
          if (!activeByActivityKey.has(ak)) activeByActivityKey.set(ak, []);
          activeByActivityKey.get(ak).push({ item: it, monthKey: mk });
        }
      }
    }

    let collisionCount = 0;
    let deferredMetadataCount = 0;
    let effectiveCanRetire = Boolean(report?.canRetire && report?.canRenewStamp);
    let effectiveCanRenewStamp = Boolean(report?.canRenewStamp && report?.canRetire);

    // Cross-month active event ID collision check (applies even if response was structurally complete).
    const crossMonthSafe = [];
    for (const it of incomingItems) {
      let crossConflict = false;
      for (const [mk, month] of Object.entries(cache?.months || {})) {
        if (mk === monthKey || !month || !Array.isArray(month.items)) continue;
        const actSet = new Set(month.activeIds ?? month.items.map(x => x.id));
        const other = month.items.find(x => x.id === it.id && actSet.has(x.id));
        if (other && !ordinaryBindingCompatible(other, it)) {
          crossConflict = true;
          break;
        }
      }
      if (crossConflict) {
        collisionCount++;
        effectiveCanRetire = false;
        effectiveCanRenewStamp = false;
        continue;
      }
      crossMonthSafe.push(it);
    }

    if (effectiveCanRetire && effectiveCanRenewStamp) {
      const changed = [];
      for (const it of crossMonthSafe) {
        const prev = previousItems.get(it.id);
        const metadataChanged = !prev || ['due', 'name', 'cmid', 'mod', 'course', 'courseId', 'closeAt', 'openAt'].some(f => prev[f] !== it[f]);
        if (metadataChanged) changed.push(it);
      }
      const activeIds = [...new Set(crossMonthSafe.map(it => it.id))];
      const membershipChanged = activeIds.length !== previousIds.size || activeIds.some(id => !previousIds.has(id));
      const snapshot = { t: syncedAt, items: changed, ...(membershipChanged ? { activeIds } : {}) };
      return {
        partial: false,
        canRetire: true,
        canRenewStamp: true,
        snapshot,
        persistChange: !old || changed.length > 0 || membershipChanged,
        collisionCount,
        deferredMetadataCount
      };
    }

    // Partial / attenuated merge: admit only binding-compatible, non-displacing positive facts.
    const admittedChanged = [];
    const admittedIds = [];
    for (const it of crossMonthSafe) {
      const prevSameMonth = previousItems.get(it.id);
      const prevKnown = prevSameMonth ?? persistedByEventId.get(it.id)?.item ?? null;
      if (prevKnown && !ordinaryBindingCompatible(prevKnown, it)) {
        collisionCount++;
        continue;
      }
      if (prevKnown && !ordinaryTemporalCompatible(prevKnown, it)) {
        deferredMetadataCount++;
        continue;
      }

      // Compare every offered ID, including historical IDs, with the active academic activity.
      const ak = `${it.mod}:${it.cmid}`;
      const existingActive = activeByActivityKey.get(ak) || [];
      const offeredCourseId = it.courseId > 0 ? it.courseId : prevKnown?.courseId;
      if (existingActive.length > 0) {
        if (existingActive.some(a => a.item.courseId > 0 && offeredCourseId > 0 && a.item.courseId !== offeredCourseId)) {
          collisionCount++;
          continue;
        }
        if (it.mod === 'feedback') {
          const opens = new Set(existingActive.map(a => a.item.openAt).filter(v => v != null));
          const closes = new Set(existingActive.map(a => a.item.closeAt).filter(v => v != null));
          if (it.openAt != null) opens.add(it.openAt);
          if (it.closeAt != null) closes.add(it.closeAt);
          const openVal = opens.size === 1 ? [...opens][0] : null;
          const closeVal = closes.size === 1 ? [...closes][0] : null;
          if (opens.size > 1 || closes.size > 1 || (openVal != null && closeVal != null && openVal >= closeVal)) {
            deferredMetadataCount++;
            continue;
          }
        } else if (existingActive.some(a => !ordinaryTemporalCompatible(a.item, it))) {
          deferredMetadataCount++;
          continue;
        }
      }
      admittedIds.push(it.id);
      const knownCourse = prevKnown?.courseId > 0 ? prevKnown : existingActive.find(entry => entry.item.courseId > 0)?.item;
      const courseId = it.courseId > 0 ? it.courseId : knownCourse?.courseId ?? it.courseId;
      const course = it.course !== 'Sin curso' ? it.course : knownCourse?.course ?? prevSameMonth?.course ?? it.course;
      const admitted = { ...it, courseId, course };
      if (!prevSameMonth) {
        admittedChanged.push(admitted);
      } else if (prevSameMonth.name !== it.name || prevSameMonth.courseId !== courseId || prevSameMonth.course !== course) {
        admittedChanged.push(admitted);
      }
      existingActive.push({ item: admitted, monthKey });
      activeByActivityKey.set(ak, existingActive);
    }

    const mergedActiveIds = [...new Set([...previousIds, ...admittedIds])];
    const membershipChanged = mergedActiveIds.length !== previousIds.size || mergedActiveIds.some(id => !previousIds.has(id));
    const hasWrite = admittedChanged.length > 0 || membershipChanged;
    const snapshot = hasWrite ? { t: old?.t ?? 0, items: admittedChanged, activeIds: mergedActiveIds } : null;
    return {
      partial: true,
      canRetire: false,
      canRenewStamp: false,
      snapshot,
      persistChange: hasWrite,
      collisionCount,
      deferredMetadataCount
    };
  }

  // Analyzes a raw Moodle core_calendar_get_calendar_monthly_view data payload for Choice integrity (R2-02 / R3-A).
  // Reuses classifyCalendarMonthResponse for shared structural/scope/initialeventsloaded completeness,
  // then applies Choice-specific event validation in isolation so Choice errors never invalidate ordinary facts.
  function analyzeChoiceCalendarMonthResponse(data, origin, expectedMonth = null, options = {}) {
    if (!validOrigin(origin)) {
      return {
        completeness: 'failed',
        classification: 'failed',
        sharedClassification: 'failed',
        canRetire: false,
        canRenewStamp: false,
        events: [],
        rejectedCount: 0,
        conflictCount: 0,
        structuralIssues: ['invalid_origin']
      };
    }
    const shared = classifyCalendarMonthResponse(data, expectedMonth, options);
    if (shared.classification === 'failed') {
      return {
        completeness: 'failed',
        classification: 'failed',
        sharedClassification: 'failed',
        canRetire: false,
        canRenewStamp: false,
        events: [],
        rejectedCount: 0,
        conflictCount: 0,
        structuralIssues: shared.issues
      };
    }

    const byEventId = new Map();
    const courseByKey = new Map();
    const duplicateEventIds = new Set();
    let rejectedCount = 0;
    let conflictCount = 0;
    for (const ev of shared.rawEvents) {
      if (!isChoiceCalendarCandidate(ev)) continue;
      const parsed = parseChoiceCalendarEvent(ev, origin);
      if (!parsed) {
        rejectedCount++;
        continue;
      }
      if (duplicateEventIds.has(parsed.eventId)) {
        conflictCount++;
        continue;
      }
      const prevEv = byEventId.get(parsed.eventId);
      if (prevEv) {
        const sameEv = prevEv.key === parsed.key && prevEv.courseId === parsed.courseId &&
          prevEv.eventtype === parsed.eventtype && prevEv.timestart === parsed.timestart && prevEv.url === parsed.url;
        if (!sameEv) {
          conflictCount++;
          byEventId.delete(parsed.eventId);
          duplicateEventIds.add(parsed.eventId);
        }
        continue;
      }
      if (courseByKey.has(parsed.key) && courseByKey.get(parsed.key) !== parsed.courseId) {
        conflictCount++;
      } else {
        courseByKey.set(parsed.key, parsed.courseId);
      }
      byEventId.set(parsed.eventId, parsed);
    }

    const events = [...byEventId.values()];
    const canRetire = shared.canRetire && rejectedCount === 0 && conflictCount === 0;
    const completeness = canRetire ? 'complete' : (events.length > 0 ? 'partial' : 'incomplete');
    const classification = canRetire ? (events.length > 0 ? 'complete_populated' : 'complete_empty') : 'partial';
    return {
      completeness,
      classification,
      sharedClassification: shared.classification,
      canRetire,
      canRenewStamp: canRetire,
      events,
      rejectedCount,
      conflictCount,
      structuralIssues: shared.issues
    };
  }

  function cleanChoiceCalendarStoredEvent(raw, origin, fallbackSynced = null, maxSynced = null) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const base = parseChoiceCalendarEvent({
      id: raw.eventId ?? raw.id,
      modulename: raw.mod ?? raw.modulename,
      component: raw.component ?? 'mod_choice',
      eventtype: raw.eventtype,
      visible: 1,
      timestart: raw.timestart,
      url: raw.url,
      cmid: raw.cmid,
      activityname: raw.name,
      course: { id: raw.courseId, fullname: raw.course }
    }, origin);
    if (!base) return null;
    if (raw.key !== undefined && raw.key !== base.key) return null;
    if (base.eventtype === 'open' && (raw.openAt !== base.openAt || (raw.closeAt !== undefined && raw.closeAt !== null))) return null;
    if (base.eventtype === 'close' && (raw.closeAt !== base.closeAt || (raw.openAt !== undefined && raw.openAt !== null))) return null;
    const synced = calendarTime(raw.synced) ? raw.synced : (calendarTime(fallbackSynced) ? fallbackSynced : null);
    if (!synced) return null;
    if (maxSynced !== null && synced > maxSynced) return null;
    return { ...base, synced };
  }

  function cleanChoiceWindow(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const openAt = raw.openAt === null || raw.openAt === undefined ? null : (calendarTime(raw.openAt) ? raw.openAt : undefined);
    const closeAt = raw.closeAt === null || raw.closeAt === undefined ? null : (calendarTime(raw.closeAt) ? raw.closeAt : undefined);
    if (openAt === undefined || closeAt === undefined) return undefined;
    if (openAt !== null && closeAt !== null && openAt >= closeAt) return undefined;
    return { openAt, closeAt };
  }

  function cleanChoiceAcademicChoiceObj(raw, attempt) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.schema !== 1) return undefined;
    const status = choicePersistedStatuses.includes(raw.status) ? raw.status : null;
    const currentParticipation = ['answered', 'unknown'].includes(raw.currentParticipation) ? raw.currentParticipation : null;
    const lastOutcome = choicePersistedOutcomes.includes(raw.lastOutcome) ? raw.lastOutcome : null;
    const historyRetention = choicePersistedRetentions.includes(raw.historyRetention) ? raw.historyRetention : null;
    const availability = choiceAvailabilities.includes(raw.availability) ? raw.availability : null;
    const editable = choiceEditables.includes(raw.editable) ? raw.editable : null;
    const lastObservedAt = calendarTime(raw.lastObservedAt) && raw.lastObservedAt <= attempt.observedAt ? raw.lastObservedAt : null;
    if (!status || !currentParticipation || !lastOutcome || !historyRetention || !availability || !editable || lastObservedAt === null) return undefined;
    if (editable !== 'unknown' && currentParticipation !== 'answered') return undefined;
    const currentConfirmedAt = raw.currentConfirmedAt === null ? null
      : (calendarTime(raw.currentConfirmedAt) && raw.currentConfirmedAt <= lastObservedAt ? raw.currentConfirmedAt : undefined);
    const lastConfirmedParticipation = raw.lastConfirmedParticipation === null ? null
      : (raw.lastConfirmedParticipation === 'answered' ? 'answered' : undefined);
    const lastConfirmedAt = raw.lastConfirmedAt === null ? null
      : (calendarTime(raw.lastConfirmedAt) && raw.lastConfirmedAt <= lastObservedAt ? raw.lastConfirmedAt : undefined);
    if (currentConfirmedAt === undefined || lastConfirmedParticipation === undefined || lastConfirmedAt === undefined) return undefined;
    const prov = raw.provenance;
    if (!prov || typeof prov !== 'object' || Array.isArray(prov) || prov.originSource !== 'transport' ||
        !choicePersistedQualities.includes(prov.quality)) return undefined;
    const participationSource = currentParticipation === 'answered'
      ? (choiceParticipationSources.includes(prov.participationSource) ? prov.participationSource : null)
      : (prov.participationSource === 'none' ? 'none' : null);
    const lastParticipationSource = lastConfirmedParticipation === 'answered'
      ? (choiceParticipationSources.includes(prov.lastParticipationSource) ? prov.lastParticipationSource : null)
      : (prov.lastParticipationSource === null ? null : undefined);
    const availabilitySource = choiceAvailabilitySources.includes(prov.availabilitySource) ? prov.availabilitySource : null;
    const openAtSource = choiceDateSources.includes(prov.openAtSource) ? prov.openAtSource : null;
    const closeAtSource = choiceDateSources.includes(prov.closeAtSource) ? prov.closeAtSource : null;
    const promotedFromComplementary = prov.promotedFromComplementary === true;
    if (!participationSource || lastParticipationSource === undefined || !availabilitySource || !openAtSource || !closeAtSource) return undefined;
    if (lastConfirmedParticipation === 'answered' && !lastParticipationSource) return undefined;
    if (status === 'confirmed_current') {
      if (promotedFromComplementary || currentParticipation !== 'answered' || currentConfirmedAt === null ||
          currentConfirmedAt !== lastObservedAt || lastConfirmedParticipation !== 'answered' ||
          lastConfirmedAt !== currentConfirmedAt || historyRetention !== 'current' || lastOutcome !== 'confirmed' ||
          (prov.quality !== 'confirmed' && prov.quality !== 'partial') || lastParticipationSource !== participationSource) {
        return undefined;
      }
      if (lastObservedAt === attempt.observedAt && (attempt.result !== 'confirmed' || attempt.courseConfirmed !== true)) return undefined;
    } else if (status === 'unconfirmed_reopened') {
      if (promotedFromComplementary || currentParticipation !== 'unknown' || currentConfirmedAt !== null ||
          lastConfirmedParticipation !== 'answered' || lastConfirmedAt === null || lastConfirmedAt >= lastObservedAt ||
          historyRetention !== 'historical_unconfirmed_reopened' || lastOutcome !== 'reopened_clean') {
        return undefined;
      }
    } else if (status === 'historical_only') {
      const equalAtAllowed = promotedFromComplementary ||
        (attempt.observedAt > lastObservedAt && ['failure', 'unverified_identity', 'conflict'].includes(attempt.result));
      const outcomeAllowed = lastOutcome === 'inconclusive' ||
        (lastOutcome === 'confirmed' && !promotedFromComplementary && attempt.observedAt > lastObservedAt &&
          ['failure', 'unverified_identity', 'conflict'].includes(attempt.result));
      if (currentParticipation !== 'unknown' || currentConfirmedAt !== null ||
          lastConfirmedParticipation !== 'answered' || lastConfirmedAt === null ||
          (equalAtAllowed ? lastConfirmedAt > lastObservedAt : lastConfirmedAt >= lastObservedAt) ||
          !['historical_preserved', 'historical_unconfirmed_reopened'].includes(historyRetention) || !outcomeAllowed) {
        return undefined;
      }
    } else {
      if (promotedFromComplementary || currentParticipation !== 'unknown' || currentConfirmedAt !== null ||
          lastConfirmedParticipation !== null || lastConfirmedAt !== null ||
          historyRetention !== 'none' || !['reopened_clean', 'inconclusive'].includes(lastOutcome)) {
        return undefined;
      }
    }
    if (lastObservedAt === attempt.observedAt && ['failure', 'unverified_identity', 'conflict'].includes(attempt.result)) return undefined;
    return {
      schema: 1,
      status,
      currentParticipation,
      currentConfirmedAt,
      lastConfirmedParticipation,
      lastConfirmedAt,
      lastObservedAt,
      historyRetention,
      lastOutcome,
      availability,
      editable,
      provenance: {
        participationSource,
        lastParticipationSource,
        availabilitySource,
        openAtSource,
        closeAtSource,
        originSource: 'transport',
        quality: prov.quality,
        ...(promotedFromComplementary ? { promotedFromComplementary: true } : {})
      }
    };
  }

  function cleanChoiceAcademicEntry(key, rawEntry, origin, userId) {
    if (typeof key !== 'string' || !/^choice:[1-9]\d*$/.test(key) || !rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) return null;
    const cmid = key.slice(7);
    const bind = cleanChoiceBinding(rawEntry.binding);
    const expectedUrl = `${origin}/mod/choice/view.php?id=${cmid}`;
    if (!bind || bind.origin !== origin || bind.userId !== userId || bind.mod !== 'choice' ||
        bind.cmid !== cmid || bind.courseId === undefined || rawEntry.binding?.url !== expectedUrl) {
      return null;
    }
    const attempt = rawEntry.attempt;
    if (!attempt || typeof attempt !== 'object' || Array.isArray(attempt) ||
        !calendarTime(attempt.at) || !calendarTime(attempt.observedAt) || attempt.observedAt < attempt.at ||
        !choiceAcademicOutcomes.includes(attempt.result)) {
      return null;
    }
    const last = { at: attempt.at, observedAt: attempt.observedAt, result: attempt.result };
    if (attempt.code === 'CANCELLED' && last.result === 'failure') last.result = 'ambiguous';
    if (['confirmed', 'ambiguous', 'promoted_pending'].includes(last.result) && attempt.courseConfirmed === true) {
      last.courseConfirmed = true;
    }
    if ((last.result === 'failure' || last.result === 'unverified_identity') &&
        attempt.code !== 'CANCELLED' && Object.hasOwn(ERROR_LABELS, attempt.code)) {
      last.code = attempt.code;
    }
    if (last.code && Number.isInteger(attempt.attempts) && attempt.attempts >= 1 && attempt.attempts <= 10) {
      last.attempts = attempt.attempts;
    }
    if (last.code && calendarTime(attempt.retryAt) && attempt.retryAt >= attempt.at && attempt.retryAt <= attempt.at + 86400000) {
      last.retryAt = attempt.retryAt;
    }
    if (last.code && attempt.recoveryFailed === true) last.recoveryFailed = true;
    const choice = cleanChoiceAcademicChoiceObj(rawEntry.choice, last);
    if (last.result === 'promoted_pending' && (!choice || choice.provenance.promotedFromComplementary !== true || choice.status !== 'historical_only')) {
      return null;
    }
    if (last.result === 'confirmed' && (!last.courseConfirmed || !choice || choice.lastObservedAt !== last.observedAt)) {
      last.result = 'ambiguous';
    }
    const rawDates = rawEntry.dates && typeof rawEntry.dates === 'object'
      ? { source: rawEntry.dates.source, openAt: rawEntry.dates.openAt, closeAt: rawEntry.dates.closeAt }
      : undefined;
    const dates = cleanDiscoveredDates(rawDates);
    const archivedCloseAt = calendarTime(rawEntry.archivedCloseAt) && choice && choice.editable !== 'updatable' &&
      Math.floor(choice.lastObservedAt / 1000) > Math.floor(rawEntry.archivedCloseAt / 1000)
      ? rawEntry.archivedCloseAt
      : undefined;
    const lastCheckedWindow = cleanChoiceWindow(rawEntry.lastCheckedWindow);
    const calendarSyncedAt = calendarTime(rawEntry.calendarSyncedAt) ? rawEntry.calendarSyncedAt : undefined;
    const rawGen = rawEntry.binding?.generation;
    const generation = rawGen === undefined ? 1 : (Number.isSafeInteger(rawGen) && rawGen >= 0 ? rawGen : null);
    if (generation === null) return null;
    return {
      binding: { ...bind, key, url: expectedUrl, generation },
      attempt: last,
      ...(choice ? { choice } : {}),
      ...(dates ? { dates } : {}),
      ...(archivedCloseAt !== undefined ? { archivedCloseAt } : {}),
      ...(lastCheckedWindow !== undefined ? { lastCheckedWindow } : {}),
      ...(calendarSyncedAt !== undefined ? { calendarSyncedAt } : {})
    };
  }

  function cleanChoiceBindingEpoch(key, rawEpoch, origin) {
    if (typeof key !== 'string' || !/^choice:[1-9]\d*$/.test(key) || !rawEpoch || typeof rawEpoch !== 'object' || Array.isArray(rawEpoch)) return null;
    const cmid = key.slice(7);
    const expectedUrl = `${origin}/mod/choice/view.php?id=${cmid}`;
    const generation = Number.isSafeInteger(rawEpoch.generation) && rawEpoch.generation >= 1 ? rawEpoch.generation : null;
    const courseId = rawEpoch.courseId === null ? null
      : (positiveId(String(rawEpoch.courseId ?? '')) && Number.isSafeInteger(Number(rawEpoch.courseId)) ? Number(rawEpoch.courseId) : undefined);
    const openAt = rawEpoch.openAt === null || rawEpoch.openAt === undefined ? null : (calendarTime(rawEpoch.openAt) ? rawEpoch.openAt : undefined);
    const closeAt = rawEpoch.closeAt === null || rawEpoch.closeAt === undefined ? null : (calendarTime(rawEpoch.closeAt) ? rawEpoch.closeAt : undefined);
    const updatedAt = calendarTime(rawEpoch.updatedAt) ? rawEpoch.updatedAt : null;
    if (!generation || courseId === undefined || rawEpoch.url !== expectedUrl || openAt === undefined || closeAt === undefined || !updatedAt) return null;
    if (openAt !== null && closeAt !== null && openAt >= closeAt) return null;
    const inConflict = rawEpoch.inConflict === true;
    return {
      generation,
      courseId,
      url: expectedUrl,
      openAt,
      closeAt,
      updatedAt,
      ...(inConflict ? { inConflict: true } : {})
    };
  }

  function cleanChoiceAcademicScheduler(raw, now) {
    const persisted = emptyChoiceAcademicScheduler();
    const eligible = emptyChoiceAcademicScheduler();
    const deferred = emptyChoiceAcademicScheduler();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { persisted, eligible, deferred };
    const seq = Number.isSafeInteger(raw.seq) && raw.seq >= 0 ? raw.seq : 0;
    persisted.seq = seq;
    eligible.seq = seq;
    if (raw.courseSeq && typeof raw.courseSeq === 'object' && !Array.isArray(raw.courseSeq)) {
      const entries = [];
      for (const [cid, val] of Object.entries(raw.courseSeq)) {
        if (!positiveId(cid) || !Number.isSafeInteger(Number(cid)) || !Number.isSafeInteger(val) || val < 0) continue;
        entries.push([cid, val]);
      }
      entries.sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]));
      for (const [cid, val] of entries.slice(0, CHOICE_ACADEMIC_LIMITS.maxCourseSeq)) {
        persisted.courseSeq[cid] = val;
        eligible.courseSeq[cid] = val;
      }
    }
    if (raw.deferredCycles && typeof raw.deferredCycles === 'object' && !Array.isArray(raw.deferredCycles)) {
      const entries = [];
      for (const [k, val] of Object.entries(raw.deferredCycles)) {
        if (!/^choice:[1-9]\d*$/.test(k) || !Number.isInteger(val) || val < 1) continue;
        entries.push([k, Math.min(val, 1000)]);
      }
      entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en'));
      for (const [k, val] of entries.slice(0, CHOICE_ACADEMIC_LIMITS.maxItems)) {
        persisted.deferredCycles[k] = val;
        eligible.deferredCycles[k] = val;
      }
    }
    if (raw.monthRecoverySeq && typeof raw.monthRecoverySeq === 'object' && !Array.isArray(raw.monthRecoverySeq)) {
      const entries = [];
      for (const [mk, val] of Object.entries(raw.monthRecoverySeq)) {
        const parsedMk = parseMonthKey(mk);
        if (!parsedMk || parsedMk.key !== mk || !Number.isSafeInteger(val) || val < 0) continue;
        entries.push([mk, val]);
      }
      entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en'));
      for (const [mk, val] of entries.slice(0, CHOICE_ACADEMIC_LIMITS.maxMonthRecoverySeq)) {
        persisted.monthRecoverySeq[mk] = val;
        eligible.monthRecoverySeq[mk] = val;
      }
    }
    if (raw.reverifyRound && typeof raw.reverifyRound === 'object' && !Array.isArray(raw.reverifyRound)) {
      const rr = raw.reverifyRound;
      const id = calendarTime(rr.id) ? rr.id : null;
      const startedAt = calendarTime(rr.startedAt) ? rr.startedAt : null;
      const updatedAt = calendarTime(rr.updatedAt) && startedAt && rr.updatedAt >= startedAt ? rr.updatedAt : null;
      const totalAtStart = Number.isInteger(rr.totalAtStart) && rr.totalAtStart >= 0 && rr.totalAtStart <= CHOICE_ACADEMIC_LIMITS.maxItems ? rr.totalAtStart : 0;
      if (id && startedAt && updatedAt) {
        const completedBindings = {};
        if (rr.completedBindings && typeof rr.completedBindings === 'object' && !Array.isArray(rr.completedBindings)) {
          let count = 0;
          for (const [k, rawBind] of Object.entries(rr.completedBindings)) {
            if (count >= CHOICE_ACADEMIC_LIMITS.maxItems) break;
            if (!/^choice:[1-9]\d*$/.test(k)) continue;
            const norm = normalizeRoundBinding(rawBind);
            if (!norm) continue;
            completedBindings[k] = norm;
            count++;
          }
        }
        const cleanKeyArr = arr => Array.isArray(arr)
          ? [...new Set(arr.filter(k => typeof k === 'string' && /^choice:[1-9]\d*$/.test(k)))].slice(0, CHOICE_ACADEMIC_LIMITS.maxItems)
          : [];
        const failedKeys = cleanKeyArr(rr.failedKeys);
        const rejectedKeys = cleanKeyArr(rr.rejectedKeys);
        const dispatchedKeys = cleanKeyArr(rr.dispatchedKeys);
        const roundState = choiceRoundStates.includes(rr.state)
          ? rr.state
          : (failedKeys.length > 0 || rejectedKeys.length > 0 ? 'failed_pending' : 'active');
        const cleanRound = {
          id, startedAt, updatedAt, state: roundState,
          completedBindings, dispatchedKeys, failedKeys, rejectedKeys, totalAtStart
        };
        persisted.reverifyRound = cleanRound;
        if (startedAt <= now && updatedAt <= now) eligible.reverifyRound = cleanRound;
        else deferred.reverifyRound = cleanRound;
      }
    }
    if (raw.lastCompletedRound && typeof raw.lastCompletedRound === 'object' && !Array.isArray(raw.lastCompletedRound)) {
      const lr = raw.lastCompletedRound;
      const id = calendarTime(lr.id) ? lr.id : null;
      const completedAt = calendarTime(lr.completedAt) ? lr.completedAt : null;
      const total = Number.isInteger(lr.total) && lr.total >= 0 && lr.total <= CHOICE_ACADEMIC_LIMITS.maxItems ? lr.total : 0;
      if (id && completedAt && completedAt >= id) {
        const cleanLast = { id, completedAt, total };
        persisted.lastCompletedRound = cleanLast;
        if (completedAt <= now) eligible.lastCompletedRound = cleanLast;
        else deferred.lastCompletedRound = cleanLast;
      }
    }
    return { persisted, eligible, deferred };
  }

  function choiceIdentityKey(key, courseId) {
    return `${key}@${courseId}`;
  }

  function choiceRecordMatchesIdentity(record, calendarItem, scope = {}) {
    if (!record || !record.binding || !calendarItem || calendarItem.mod !== 'choice') return false;
    if (calendarItem.courseConflict) return false;
    const courseStr = String(calendarItem.courseId ?? '');
    if (!positiveId(courseStr) || !Number.isSafeInteger(Number(courseStr))) return false;
    const cmidStr = String(calendarItem.cmid ?? '');
    if (!positiveId(cmidStr) || !Number.isSafeInteger(Number(cmidStr))) return false;
    const bind = record.binding;
    if (bind.mod !== 'choice' || bind.cmid !== cmidStr || bind.courseId !== Number(courseStr)) return false;
    if (typeof calendarItem.url !== 'string' || bind.url !== calendarItem.url) return false;
    let itemOrigin = null;
    try { itemOrigin = new URL(calendarItem.url).origin; } catch { return false; }
    if (!validOrigin(itemOrigin) || bind.origin !== itemOrigin) return false;
    if (scope.origin !== undefined && scope.origin !== null && bind.origin !== scope.origin) return false;
    if (scope.userId !== undefined && scope.userId !== null && bind.userId !== String(scope.userId)) return false;
    return true;
  }

  function resolveChoiceAcademicRecord(choiceStateRawOrInspected, calendarItem, now = Date.now(), scope = {}) {
    const empty = {
      record: null,
      deferred: false,
      slotDeferred: false,
      identityMismatch: false,
      identityConflict: false,
      fromIdentityHistory: false,
      bindingInvalidated: false,
      currentGeneration: 1
    };
    if (!calendarItem || calendarItem.mod !== 'choice' || !positiveId(String(calendarItem.cmid ?? ''))) {
      return { ...empty, identityConflict: true };
    }
    if (calendarItem.courseConflict || !positiveId(String(calendarItem.courseId ?? ''))) {
      return { ...empty, identityConflict: true };
    }
    const key = `choice:${calendarItem.cmid}`;
    const idKey = choiceIdentityKey(key, calendarItem.courseId);
    const effScope = {
      origin: scope.origin ?? choiceStateRawOrInspected?.origin ?? undefined,
      userId: scope.userId ?? choiceStateRawOrInspected?.userId ?? undefined
    };
    const eligibleItems = choiceStateRawOrInspected?.eligible?.items ?? choiceStateRawOrInspected?.items ?? {};
    const deferredItems = choiceStateRawOrInspected?.deferred?.items ?? {};
    const eligibleHistory = choiceStateRawOrInspected?.eligible?.historyByIdentity ?? choiceStateRawOrInspected?.historyByIdentity ?? {};
    const deferredHistory = choiceStateRawOrInspected?.deferred?.historyByIdentity ?? {};
    const eligibleEpochs = choiceStateRawOrInspected?.eligible?.bindingEpochs ?? choiceStateRawOrInspected?.bindingEpochs ?? {};
    const deferredEpochs = choiceStateRawOrInspected?.deferred?.bindingEpochs ?? {};

    const defEpoch = Object.hasOwn(deferredEpochs, key) ? deferredEpochs[key] : null;
    if (defEpoch) {
      return { ...empty, deferred: true, slotDeferred: true, currentGeneration: defEpoch.generation };
    }
    const epoch = Object.hasOwn(eligibleEpochs, key) ? eligibleEpochs[key] : null;
    if (epoch && epoch.updatedAt > now) {
      return { ...empty, deferred: true, slotDeferred: true, currentGeneration: epoch.generation };
    }
    const currentGeneration = epoch?.generation ?? 1;
    const epochDisagreesWithCal = Boolean(
      epoch && (
        epoch.inConflict ||
        epoch.courseId !== calendarItem.courseId ||
        epoch.url !== calendarItem.url ||
        (!calendarItem.dateConflict && (epoch.openAt !== (calendarItem.openAt ?? null) || epoch.closeAt !== (calendarItem.closeAt ?? null)))
      )
    );
    const isRecordGenInvalid = rec => Boolean(
      calendarItem.retired || calendarItem.dateConflict || epochDisagreesWithCal ||
      rec?.binding?.generation === 0 || (epoch && (rec?.binding?.generation ?? 1) !== epoch.generation)
    );

    const recordTimely = rec => Boolean(
      rec && rec.attempt &&
      calendarTime(rec.attempt.at) && rec.attempt.at <= now &&
      calendarTime(rec.attempt.observedAt) && rec.attempt.observedAt <= now &&
      (!rec.choice || (calendarTime(rec.choice.lastObservedAt) && rec.choice.lastObservedAt <= now)) &&
      (rec.calendarSyncedAt === undefined || (calendarTime(rec.calendarSyncedAt) && rec.calendarSyncedAt <= now))
    );

    const defPrimary = Object.hasOwn(deferredItems, key) ? deferredItems[key] : null;
    const defHist = Object.hasOwn(deferredHistory, idKey) ? deferredHistory[idKey] : null;
    if (defHist && choiceRecordMatchesIdentity(defHist, calendarItem, effScope)) {
      return { ...empty, deferred: true, slotDeferred: Boolean(defPrimary), currentGeneration };
    }
    if (defPrimary) {
      if (choiceRecordMatchesIdentity(defPrimary, calendarItem, effScope)) {
        return { ...empty, deferred: true, slotDeferred: true, currentGeneration };
      }
      // Primary slot holds a future-stamped record of another course; never leak it to this course.
      if (Object.hasOwn(eligibleHistory, idKey)) {
        const histRec = eligibleHistory[idKey];
        if (choiceRecordMatchesIdentity(histRec, calendarItem, effScope) && recordTimely(histRec)) {
          return { ...empty, record: histRec, slotDeferred: true, fromIdentityHistory: true, bindingInvalidated: true, currentGeneration };
        }
      }
      return { ...empty, slotDeferred: true, identityMismatch: true, currentGeneration };
    }

    const primary = Object.hasOwn(eligibleItems, key) ? eligibleItems[key] : null;
    if (primary) {
      const slotDeferred = !epoch && primary.binding.generation === 0;
      if (choiceRecordMatchesIdentity(primary, calendarItem, effScope)) {
        if (!recordTimely(primary)) return { ...empty, deferred: true, slotDeferred: true, currentGeneration };
        return { ...empty, record: primary, bindingInvalidated: isRecordGenInvalid(primary), currentGeneration,
          slotDeferred };
      }
      // Primary slot belongs to a DIFFERENT course/origin/account! Check bounded identity history for this course.
      if (Object.hasOwn(eligibleHistory, idKey)) {
        const histRec = eligibleHistory[idKey];
        if (choiceRecordMatchesIdentity(histRec, calendarItem, effScope)) {
          if (!recordTimely(histRec)) return { ...empty, deferred: true, slotDeferred, currentGeneration };
          return { ...empty, record: histRec, fromIdentityHistory: true, bindingInvalidated: true, slotDeferred, currentGeneration };
        }
      }
      return { ...empty, identityMismatch: true, slotDeferred, currentGeneration };
    }

    if (Object.hasOwn(eligibleHistory, idKey)) {
      const histRec = eligibleHistory[idKey];
      if (choiceRecordMatchesIdentity(histRec, calendarItem, effScope)) {
        if (!recordTimely(histRec)) return { ...empty, deferred: true, currentGeneration };
        return { ...empty, record: histRec, fromIdentityHistory: true, bindingInvalidated: true, currentGeneration };
      }
    }
    return { ...empty, currentGeneration };
  }

  // Strictly bounded identity history archiver (R2-06):
  // Always enforces Object.keys(next).length <= maxSize (64) on the ACTUAL map, never evicts protected keys,
  // and rejects with { ok: false } if no valid compaction exists rather than creating an overLimit store.
  function archiveChoiceIdentityRecord(historyMap, record, { protectedKeys = [], dropKey = null, maxSize = CHOICE_ACADEMIC_LIMITS.maxIdentityHistory } = {}) {
    const base = historyMap && typeof historyMap === 'object' && !Array.isArray(historyMap) ? historyMap : {};
    const next = { ...base };
    if (dropKey && Object.hasOwn(next, dropKey)) delete next[dropKey];
    if (!record?.binding?.key || !positiveId(String(record.binding.courseId ?? ''))) {
      return { ok: Object.keys(next).length <= maxSize, history: next, evictedKeys: [] };
    }
    const idKey = choiceIdentityKey(record.binding.key, record.binding.courseId);
    next[idKey] = record;
    const protectedSet = new Set([idKey, ...protectedKeys]);
    const evictedKeys = [];
    if (Object.keys(next).length > maxSize) {
      const evictable = Object.keys(next)
        .filter(k => !protectedSet.has(k))
        .sort((a, b) =>
          (next[a]?.attempt?.observedAt ?? 0) - (next[b]?.attempt?.observedAt ?? 0) ||
          (next[a]?.attempt?.at ?? 0) - (next[b]?.attempt?.at ?? 0) ||
          (next[a]?.choice?.lastConfirmedAt ?? 0) - (next[b]?.choice?.lastConfirmedAt ?? 0) ||
          a.localeCompare(b, 'en')
        );
      while (Object.keys(next).length > maxSize && evictable.length > 0) {
        const victim = evictable.shift();
        delete next[victim];
        evictedKeys.push(victim);
      }
    }
    if (Object.keys(next).length > maxSize) {
      return { ok: false, history: base, evictedKeys: [], reason: 'history_capacity_protected' };
    }
    return { ok: true, history: next, evictedKeys };
  }

  function choiceEpochCapacity(state, now, activeKeys, withdrawnKeys = []) {
    const epochs = state.bindingEpochs || {};
    const protectedKeys = new Set([...activeKeys, ...Object.keys(state.items || {}), ...withdrawnKeys]);
    for (const idKey of Object.keys(state.historyByIdentity || {})) protectedKeys.add(idKey.split('@')[0]);
    const evictable = Object.keys(epochs)
      .filter(key => !protectedKeys.has(key) && epochs[key].updatedAt <= now)
      .sort((a, b) => epochs[a].updatedAt - epochs[b].updatedAt || a.localeCompare(b, 'en'));
    return {
      evictable,
      free: Math.max(0, CHOICE_ACADEMIC_LIMITS.maxItems - Object.keys(epochs).length),
      itemFree: Math.max(0, CHOICE_ACADEMIC_LIMITS.maxItems - Object.keys(state.items || {}).length)
    };
  }

  function choiceAdmissionCapacity(inspected, now, items = []) {
    const state = inspected?.persisted ?? inspected ?? {};
    const calendar = consolidateChoiceCalendar(state.months, inspected?.origin, { now });
    const active = new Set(calendar.activeKeys);
    for (const item of items) if (item && !item.retired && !item.outOfWindow) active.add(item.key);
    const lastReceipt = Math.max(0, ...Object.values(state.months || {}).map(month => month.t <= now ? month.t : 0));
    const withdrawn = [...calendar.retiredKeys].filter(key => {
      const epoch = state.bindingEpochs?.[key];
      return epoch?.inConflict && epoch.updatedAt >= lastReceipt;
    });
    return choiceEpochCapacity(state, now, active, withdrawn);
  }

  function choiceAcademicAdmission(inspected, item, now = Date.now(), capacity) {
    const resolved = resolveChoiceAcademicRecord(inspected, item, now);
    const state = inspected?.persisted ?? inspected ?? {};
    const key = item?.key;
    const epoch = state.bindingEpochs?.[key];
    const primary = state.items?.[key];
    const status = (decision, reason) => ({ ...resolved, decision, reason });
    if (!item || item.mod !== 'choice' || item.retired || item.outOfWindow || item.dateConflict || resolved.identityConflict) {
      return status('ineligible', 'binding_ineligible');
    }
    if (resolved.deferred || (resolved.slotDeferred && (epoch || inspected?.deferred?.items?.[key]))) {
      return status('deferred_clock', 'clock_rollback');
    }
    if (resolved.slotDeferred) return status('deferred_capacity', 'historical_generation');
    const slots = capacity ?? choiceAdmissionCapacity(inspected, now, [item]);
    if ((!epoch && !slots.free && !slots.evictable.length) || (!primary && !slots.itemFree)) {
      return status('deferred_capacity', 'protected_capacity');
    }
    if (primary && primary.binding.courseId !== item.courseId &&
        !archiveChoiceIdentityRecord(state.historyByIdentity, primary, {
          protectedKeys: Object.keys(inspected?.deferred?.historyByIdentity || {}),
          dropKey: choiceIdentityKey(key, item.courseId)
        }).ok) return status('deferred_capacity', 'identity_history_capacity');
    if (epoch && (epoch.inConflict || epoch.courseId !== item.courseId || epoch.url !== item.url ||
        epoch.openAt !== (item.openAt ?? null) || epoch.closeAt !== (item.closeAt ?? null))) {
      return status('ineligible', 'epoch_mismatch');
    }
    return { ...status('admissible', null), needsEpoch: !epoch, needsItem: !primary,
      victim: !epoch && !slots.free ? slots.evictable[0] : null };
  }

  // Invalidate only material transitions. A missing row in a partial acquisition is not a withdrawal.
  function reconcileChoiceBindingEpochs(state, nextMonths, origin, { now, syncedAt, activeMonthKeys, withdrawnKeys }) {
    const nextEpochs = { ...state.bindingEpochs };
    const items = state.items;
    let nextItems = items;
    const trackedKeys = new Set([...Object.keys(nextEpochs), ...Object.keys(items)]);
    for (const idKey of Object.keys(state.historyByIdentity)) trackedKeys.add(idKey.split('@')[0]);
    if (!trackedKeys.size) return { bindingEpochs: nextEpochs, items, changed: false };

    const cal = consolidateChoiceCalendar(nextMonths, origin, { now, activeMonthKeys });
    const { evictable } = choiceEpochCapacity(state, now, cal.activeKeys, withdrawnKeys);
    let size = Object.keys(nextEpochs).length;
    let changed = false;

    for (const key of trackedKeys) {
      const item = cal.map.get(key);
      const withdrawn = withdrawnKeys.has(key) && !cal.activeKeys.has(key);
      if (!withdrawn && (!item || item.retired || item.outOfWindow)) continue;
      const prior = nextEpochs[key];
      const record = items[key];
      if (prior?.updatedAt > now || record?.attempt.at > now || record?.attempt.observedAt > now) continue;
      const oldBinding = prior ?? record?.binding;
      const oldWindow = prior ?? record?.lastCheckedWindow;
      const conflict = withdrawn || item?.courseConflict || item?.dateConflict;
      const courseId = conflict ? (oldBinding?.courseId ?? item?.courseId ?? null) : item.courseId;
      const url = item?.url ?? oldBinding?.url;
      if (!url) continue;
      const openAt = conflict ? (oldWindow?.openAt ?? null) : (item.openAt ?? null);
      const closeAt = conflict ? (oldWindow?.closeAt ?? null) : (item.closeAt ?? null);
      const material = conflict ? !prior?.inConflict :
        Boolean(prior?.inConflict || (oldBinding && (oldBinding.courseId !== courseId || oldBinding.url !== url)) ||
          (oldWindow && (oldWindow.openAt !== openAt || oldWindow.closeAt !== closeAt)));
      if (prior && !material) continue;

      if (!prior && size >= CHOICE_ACADEMIC_LIMITS.maxItems) {
        const victim = evictable.shift();
        if (victim) {
          delete nextEpochs[victim];
          size--;
        } else {
          // Generation 0 already denotes a record with no accredited current generation.
          // Keep its evidence and identity, and block observations until an epoch can be recorded.
          if (material && record && record.binding.generation !== 0) {
            if (nextItems === items) nextItems = { ...items };
            nextItems[key] = { ...record, binding: { ...record.binding, generation: 0 } };
            changed = true;
          }
          continue;
        }
      }

      const base = Math.max(1, prior?.generation ?? 1, record?.binding.generation ?? 1);
      nextEpochs[key] = {
        generation: material || record?.binding.generation === 0 ? base + 1 : base,
        courseId, url, openAt, closeAt, updatedAt: syncedAt,
        ...(conflict ? { inConflict: true } : {})
      };
      if (!prior) size++;
      changed = true;
    }
    return { bindingEpochs: nextEpochs, items: nextItems, changed };
  }

  function inspectChoiceAcademicState(raw, origin, userId, now = Date.now()) {
    const emptyElig = emptyChoiceAcademicState();
    const emptyDef = emptyChoiceAcademicState();
    const validUser = positiveId(String(userId ?? '')) ? String(userId) : null;
    if (!validOrigin(origin) || !validUser) {
      return {
        eligible: emptyElig, deferred: emptyDef, persisted: emptyChoiceAcademicState(),
        origin: null, userId: null, total: 0, overLimit: false, unsupportedFutureSchema: false
      };
    }
    if (Number.isSafeInteger(raw?.schema) && raw.schema > CHOICE_ACADEMIC_LIMITS.schema) {
      const future = { ...emptyElig, schema: raw.schema, unsupportedFutureSchema: true };
      return {
        eligible: future, deferred: emptyDef, persisted: future,
        origin, userId: validUser, total: 0, overLimit: false, unsupportedFutureSchema: true
      };
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.schema !== CHOICE_ACADEMIC_LIMITS.schema) {
      return {
        eligible: emptyElig, deferred: emptyDef, persisted: emptyChoiceAcademicState(),
        origin, userId: validUser, total: 0, overLimit: false, unsupportedFutureSchema: false
      };
    }
    const policy = cleanChoiceAcademicPolicy(raw.policy);
    const sched = cleanChoiceAcademicScheduler(raw.scheduler, now);
    const persisted = { schema: CHOICE_ACADEMIC_LIMITS.schema, policy, months: {}, items: {}, historyByIdentity: {}, bindingEpochs: {}, scheduler: sched.persisted };
    const eligible = { schema: CHOICE_ACADEMIC_LIMITS.schema, policy, months: {}, items: {}, historyByIdentity: {}, bindingEpochs: {}, scheduler: sched.eligible };
    const deferred = { schema: CHOICE_ACADEMIC_LIMITS.schema, policy, months: {}, items: {}, historyByIdentity: {}, bindingEpochs: {}, scheduler: sched.deferred };

    const pause = structuralDiscoveredPause(raw.pause429);
    if (pause) {
      persisted.pause429 = pause;
      if (pause.at <= now) eligible.pause429 = pause;
      else deferred.pause429 = pause;
    }

    if (raw.months && typeof raw.months === 'object' && !Array.isArray(raw.months)) {
      for (const [monthKey, monthVal] of Object.entries(raw.months)) {
        const parsedMk = parseMonthKey(monthKey);
        if (!parsedMk || parsedMk.key !== monthKey || !monthVal || typeof monthVal !== 'object' || Array.isArray(monthVal)) continue;
        if (!calendarTime(monthVal.t) || !Array.isArray(monthVal.events)) continue;
        const evMap = new Map();
        for (const rawEv of monthVal.events) {
          const cleaned = cleanChoiceCalendarStoredEvent(rawEv, origin, monthVal.t, monthVal.t);
          if (!cleaned) continue;
          const prev = evMap.get(cleaned.eventId);
          if (!prev || prev.synced <= cleaned.synced) evMap.set(cleaned.eventId, cleaned);
        }
        const events = [...evMap.values()];
        const activeEventIds = Array.isArray(monthVal.activeEventIds)
          ? [...new Set(monthVal.activeEventIds.filter(id => typeof id === 'string' && evMap.has(id)))]
          : events.map(ev => ev.eventId);
        const capacityOmitted = Number.isInteger(monthVal.capacityOmitted) && monthVal.capacityOmitted > 0 && monthVal.capacityOmitted <= 100000
          ? monthVal.capacityOmitted
          : 0;
        const knownCoverage = choiceMonthCoverages.includes(monthVal.coverage);
        let coverage = knownCoverage
          ? monthVal.coverage
          : (activeEventIds.length ? 'complete' : 'empty');
        if (capacityOmitted > 0 && (coverage === 'complete' || coverage === 'empty')) {
          coverage = 'partial';
        }
        const ordinaryRefAt = calendarTime(monthVal.ordinaryRefAt) ? monthVal.ordinaryRefAt : undefined;
        const ordinaryRefUnknown = monthVal.ordinaryRefAt === undefined || monthVal.ordinaryRefAt === 0;
        const completeAt = calendarTime(monthVal.completeAt) ? monthVal.completeAt : undefined;
        // Dropping a malformed optional reference must not turn the remaining receipt into proof.
        const lastAttemptAt = knownCoverage && (ordinaryRefUnknown || ordinaryRefAt !== undefined) &&
          calendarTime(monthVal.lastAttemptAt) ? monthVal.lastAttemptAt : undefined;
        const incompleteAttempts = (coverage === 'partial' || coverage === 'incomplete') &&
          Number.isInteger(monthVal.incompleteAttempts) && monthVal.incompleteAttempts >= 1 && monthVal.incompleteAttempts <= 10
          ? monthVal.incompleteAttempts
          : undefined;
        const retryBase = lastAttemptAt ?? monthVal.t;
        const nextRetryAt = (coverage === 'partial' || coverage === 'incomplete') &&
          calendarTime(monthVal.nextRetryAt) &&
          monthVal.nextRetryAt >= retryBase &&
          monthVal.nextRetryAt <= retryBase + CHOICE_ACADEMIC_LIMITS.monthIncompleteMaxMs
          ? monthVal.nextRetryAt
          : undefined;
        const membershipUncertain = coverage === 'partial' || coverage === 'incomplete' || capacityOmitted > 0;
        const snap = {
          t: monthVal.t,
          coverage,
          ...(ordinaryRefAt !== undefined ? { ordinaryRefAt } : {}),
          ...(completeAt !== undefined ? { completeAt } : {}),
          ...(lastAttemptAt !== undefined ? { lastAttemptAt } : {}),
          ...(incompleteAttempts !== undefined ? { incompleteAttempts } : {}),
          ...(nextRetryAt !== undefined ? { nextRetryAt } : {}),
          ...(capacityOmitted > 0 ? { capacityOmitted } : {}),
          ...(membershipUncertain ? { membershipUncertain: true } : {}),
          events,
          activeEventIds
        };
        persisted.months[monthKey] = snap;
        // Strict temporal eligibility (R1-08 / R2-03): if month snapshot, receipt, or lastAttemptAt is in the future
        // relative to now, the ENTIRE month is deferred and MUST NOT enter eligible.months.
        const isDeferredMonth = monthVal.t > now ||
          (ordinaryRefAt !== undefined && ordinaryRefAt > now) ||
          (completeAt !== undefined && completeAt > now) ||
          (lastAttemptAt !== undefined && lastAttemptAt > now) ||
          events.some(ev => ev.synced > now);
        if (isDeferredMonth) {
          deferred.months[monthKey] = snap;
        } else {
          eligible.months[monthKey] = snap;
        }
      }
    }

    if (raw.items && typeof raw.items === 'object' && !Array.isArray(raw.items)) {
      for (const [key, rawEntry] of Object.entries(raw.items)) {
        const cleaned = cleanChoiceAcademicEntry(key, rawEntry, origin, validUser);
        if (!cleaned) continue;
        persisted.items[key] = cleaned;
        const isDeferred = cleaned.attempt.at > now || cleaned.attempt.observedAt > now ||
          (cleaned.choice && cleaned.choice.lastObservedAt > now) ||
          (cleaned.calendarSyncedAt !== undefined && cleaned.calendarSyncedAt > now);
        if (isDeferred) deferred.items[key] = cleaned;
        else eligible.items[key] = cleaned;
      }
    }

    if (raw.historyByIdentity && typeof raw.historyByIdentity === 'object' && !Array.isArray(raw.historyByIdentity)) {
      for (const [idKey, rawEntry] of Object.entries(raw.historyByIdentity)) {
        const m = /^(choice:[1-9]\d*)@([1-9]\d*)$/.exec(idKey);
        if (!m) continue;
        const baseKey = m[1], expectedCourse = Number(m[2]);
        if (!Number.isSafeInteger(expectedCourse)) continue;
        const cleaned = cleanChoiceAcademicEntry(baseKey, rawEntry, origin, validUser);
        if (!cleaned || cleaned.binding.courseId !== expectedCourse) continue;
        persisted.historyByIdentity[idKey] = cleaned;
        const isDeferred = cleaned.attempt.at > now || cleaned.attempt.observedAt > now ||
          (cleaned.choice && cleaned.choice.lastObservedAt > now) ||
          (cleaned.calendarSyncedAt !== undefined && cleaned.calendarSyncedAt > now);
        if (isDeferred) deferred.historyByIdentity[idKey] = cleaned;
        else eligible.historyByIdentity[idKey] = cleaned;
      }
    }

    if (raw.bindingEpochs && typeof raw.bindingEpochs === 'object' && !Array.isArray(raw.bindingEpochs)) {
      for (const [key, rawEpoch] of Object.entries(raw.bindingEpochs)) {
        const cleaned = cleanChoiceBindingEpoch(key, rawEpoch, origin);
        if (!cleaned) continue;
        persisted.bindingEpochs[key] = cleaned;
        if (cleaned.updatedAt > now) deferred.bindingEpochs[key] = cleaned;
        else eligible.bindingEpochs[key] = cleaned;
      }
    }

    const total = Object.keys(persisted.items).length;
    const overLimit = total > CHOICE_ACADEMIC_LIMITS.maxItems ||
      Object.keys(persisted.months).length > CHOICE_ACADEMIC_LIMITS.maxMonths ||
      Object.keys(persisted.historyByIdentity).length > CHOICE_ACADEMIC_LIMITS.maxIdentityHistory ||
      Object.keys(persisted.bindingEpochs).length > CHOICE_ACADEMIC_LIMITS.maxItems;
    if (overLimit) {
      eligible.overLimit = true;
      persisted.overLimit = true;
    }
    return { eligible, deferred, persisted, origin, userId: validUser, total, overLimit, unsupportedFutureSchema: false };
  }

  function cleanChoiceAcademicState(raw, origin, userId, now = Date.now()) {
    return inspectChoiceAcademicState(raw, origin, userId, now).eligible;
  }

  function mergeChoiceCalendarMonth(rawState, monthKey, rawEvents, {
    origin, userId, now = Date.now(), syncedAt = now,
    completeness = 'complete', canRetire, rejectedCount = 0, conflictCount = 0,
    structuralIssues = [], ordinaryRefAt, activeMonthKeys, dispatched = false
  } = {}) {
    const inspected = inspectChoiceAcademicState(rawState, origin, userId, now);
    const state = inspected.persisted;
    const baseOut = (status, extra = {}) => ({
      state, changed: false, contentChanged: false, metadataChanged: false, status,
      coverage: state.months[monthKey]?.coverage ?? null, canRetire: false,
      truncatedByLimit: false, omittedByCapacity: 0,
      membershipUncertain: Boolean(state.months[monthKey]?.membershipUncertain),
      activeCount: state.months[monthKey]?.activeEventIds?.length ?? 0,
      totalEvents: state.months[monthKey]?.events?.length ?? 0,
      compactedMonths: 0, compactedEvents: 0,
      ...extra
    });
    if (inspected.unsupportedFutureSchema || inspected.overLimit) return baseOut('read_only');
    const parsedMk = parseMonthKey(monthKey);
    if (!parsedMk || parsedMk.key !== monthKey || !validOrigin(origin) || !calendarTime(syncedAt) || syncedAt > now || !Array.isArray(rawEvents)) {
      return baseOut('invalid');
    }
    if (completeness === 'failed') return baseOut('failed');
    if (Object.hasOwn(inspected.deferred.months, monthKey)) return baseOut('deferred_clock');
    const prevMonth = state.months[monthKey];
    if (prevMonth && prevMonth.t > syncedAt) return baseOut('invalid');
    // R2-03: ordinaryRefAt MUST NOT exceed Choice acquisition time syncedAt (incompatible receipt).
    const validRefAt = calendarTime(ordinaryRefAt) && ordinaryRefAt <= syncedAt && ordinaryRefAt <= now ? ordinaryRefAt : undefined;

    // Deterministic compaction of out-of-window historical months when months reaches maxMonths (R1-05).
    const nextMonths = { ...state.months };
    let compactedMonths = 0;
    if (!prevMonth && Object.keys(nextMonths).length >= CHOICE_ACADEMIC_LIMITS.maxMonths) {
      const activeWin = new Set(activeMonthKeys ?? calendarMonths(now).map(m => m.key));
      activeWin.add(monthKey);
      const evictable = Object.keys(nextMonths)
        .filter(k => !activeWin.has(k) && !Object.hasOwn(inspected.deferred.months, k))
        .map(k => ({ key: k, index: parseMonthKey(k)?.index ?? 0, t: nextMonths[k]?.t ?? 0 }))
        .sort((a, b) => a.index - b.index || a.t - b.t || a.key.localeCompare(b.key, 'en'));
      while (Object.keys(nextMonths).length >= CHOICE_ACADEMIC_LIMITS.maxMonths && evictable.length) {
        const victim = evictable.shift();
        delete nextMonths[victim.key];
        compactedMonths++;
      }
      if (Object.keys(nextMonths).length >= CHOICE_ACADEMIC_LIMITS.maxMonths) {
        return baseOut('full');
      }
    }

    // Inspect rawEvents directly as defense-in-depth (even when called without analyzeChoiceCalendarMonthResponse).
    const freshByEventId = new Map();
    const courseByKey = new Map();
    const duplicateEventIds = new Set();
    let localRejected = Number.isInteger(rejectedCount) && rejectedCount > 0 ? rejectedCount : 0;
    let localConflicts = Number.isInteger(conflictCount) && conflictCount > 0 ? conflictCount : 0;
    const issues = Array.isArray(structuralIssues) ? structuralIssues.filter(s => typeof s === 'string') : [];
    const monthMismatch = issues.includes('month_mismatch');

    if (!monthMismatch) {
      for (const rawEv of rawEvents) {
        if (!rawEv || typeof rawEv !== 'object' || Array.isArray(rawEv)) {
          localRejected++;
          continue;
        }
        const isPreParsed = Boolean(rawEv.eventId && rawEv.mod === 'choice' && rawEv.key === `choice:${rawEv.cmid}`);
        if (!isPreParsed && !isChoiceCalendarCandidate(rawEv)) continue;
        const parsed = isPreParsed
          ? cleanChoiceCalendarStoredEvent({ ...rawEv, synced: syncedAt }, origin, syncedAt, syncedAt)
          : (() => {
              const p = parseChoiceCalendarEvent(rawEv, origin);
              return p ? { ...p, synced: syncedAt } : null;
            })();
        if (!parsed) {
          localRejected++;
          continue;
        }
        if (duplicateEventIds.has(parsed.eventId)) {
          localConflicts++;
          continue;
        }
        const prevFresh = freshByEventId.get(parsed.eventId);
        if (prevFresh) {
          const sameEv = prevFresh.key === parsed.key && prevFresh.courseId === parsed.courseId &&
            prevFresh.eventtype === parsed.eventtype && prevFresh.timestart === parsed.timestart && prevFresh.url === parsed.url;
          if (!sameEv) {
            localConflicts++;
            freshByEventId.delete(parsed.eventId);
            duplicateEventIds.add(parsed.eventId);
          }
          continue;
        }
        if (courseByKey.has(parsed.key) && courseByKey.get(parsed.key) !== parsed.courseId) {
          localConflicts++;
        } else {
          courseByKey.set(parsed.key, parsed.courseId);
        }
        freshByEventId.set(parsed.eventId, parsed);
      }
    }

    const parsedFresh = [...freshByEventId.values()];
    parsedFresh.sort((a, b) => Number(a.eventId) - Number(b.eventId) || a.eventId.localeCompare(b.eventId, 'en'));
    const freshById = new Map(parsedFresh.map(ev => [ev.eventId, ev]));

    const freshExceedsLimit = parsedFresh.length > CHOICE_ACADEMIC_LIMITS.maxEventsPerMonth;
    const explicitCanRetire = canRetire === undefined ? completeness === 'complete' : Boolean(canRetire);
    let effectiveCanRetire = explicitCanRetire && completeness === 'complete' &&
      issues.length === 0 && localRejected === 0 && localConflicts === 0 && !freshExceedsLimit;

    // Capacity-safe deterministic per-month retention & compaction (R2-04):
    // - When !effectiveCanRetire (partial/incomplete or >500 fresh):
    //   Tier A: ALL previously active events are preserved first (updating in place if also fresh) -> ZERO false disappearances.
    //   Tier B: New fresh events (not previously active) fill remaining capacity up to 500; overflow increments omittedByCapacity.
    //   Tier C: Retired historical events fill remaining capacity up to 500 (oldest retired compacted first).
    // - When effectiveCanRetire (complete response <=500):
    //   Tier 1: ALL fresh events admitted; absent prior events become retired historical.
    //   Tier 2: Retired historical events fill remaining capacity up to 500 (oldest retired compacted first).
    const prevEventsMap = new Map((prevMonth?.events || []).map(ev => [ev.eventId, ev]));
    const prevActiveSet = new Set(prevMonth?.activeEventIds || []);
    const nextActiveSet = new Set();
    const evMap = new Map();
    let eventDataChanged = false;
    let truncatedByLimit = freshExceedsLimit;
    let omittedByCapacity = 0;
    let compactedEvents = 0;

    const sameStoredEv = (prev, ev) => Boolean(
      prev && prev.key === ev.key && prev.cmid === ev.cmid && prev.eventtype === ev.eventtype &&
      prev.timestart === ev.timestart && prev.openAt === ev.openAt && prev.closeAt === ev.closeAt &&
      prev.courseId === ev.courseId && prev.course === ev.course && prev.name === ev.name && prev.url === ev.url
    );

    if (!effectiveCanRetire) {
      // Tier A: preserve ALL previously active events (guaranteed <= maxEventsPerMonth from prevMonth).
      if (prevMonth) {
        for (const id of prevActiveSet) {
          const prevEv = prevEventsMap.get(id);
          if (!prevEv) continue;
          const freshEv = freshById.get(id);
          if (freshEv) {
            if (!sameStoredEv(prevEv, freshEv)) {
              evMap.set(id, freshEv);
              eventDataChanged = true;
            } else {
              evMap.set(id, prevEv);
            }
          } else {
            evMap.set(id, prevEv);
          }
          nextActiveSet.add(id);
        }
      }
      // Tier B: admit new fresh events (not in prevActiveSet) up to maxEventsPerMonth; preempts retired history.
      for (const ev of parsedFresh) {
        if (evMap.has(ev.eventId)) continue;
        if (evMap.size >= CHOICE_ACADEMIC_LIMITS.maxEventsPerMonth) {
          omittedByCapacity++;
          truncatedByLimit = true;
          continue;
        }
        const prevRetired = prevEventsMap.get(ev.eventId);
        if (!sameStoredEv(prevRetired, ev)) {
          evMap.set(ev.eventId, ev);
          eventDataChanged = true;
        } else {
          evMap.set(ev.eventId, prevRetired);
        }
        nextActiveSet.add(ev.eventId);
      }
    } else {
      // Complete response with <= maxEventsPerMonth fresh events: admit all fresh events.
      for (const ev of parsedFresh) {
        const prev = prevEventsMap.get(ev.eventId);
        if (!sameStoredEv(prev, ev)) {
          evMap.set(ev.eventId, ev);
          eventDataChanged = true;
        } else {
          evMap.set(ev.eventId, prev);
        }
        nextActiveSet.add(ev.eventId);
      }
    }

    // Tier C / Tier 2: keep newest retired historical events in remaining capacity; compact oldest retired first.
    if (prevMonth) {
      const retiredHistory = [...prevEventsMap.values()]
        .filter(ev => !evMap.has(ev.eventId))
        .sort((a, b) => b.synced - a.synced || b.timestart - a.timestart || Number(b.eventId) - Number(a.eventId));
      for (const ev of retiredHistory) {
        if (evMap.size >= CHOICE_ACADEMIC_LIMITS.maxEventsPerMonth) {
          compactedEvents++;
          continue;
        }
        evMap.set(ev.eventId, ev);
      }
    }
    if (truncatedByLimit || omittedByCapacity > 0) effectiveCanRetire = false;
    // A partial observation cannot prove that previously omitted events are out of scope.
    const capacityOmitted = effectiveCanRetire ? 0 : Math.max(omittedByCapacity, prevMonth?.capacityOmitted ?? 0);

    const nextActiveIds = [...nextActiveSet]
      .filter(id => evMap.has(id))
      .sort((a, b) => Number(a) - Number(b) || a.localeCompare(b, 'en'));
    const prevActiveIds = prevMonth
      ? [...prevMonth.activeEventIds].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b, 'en'))
      : null;
    const membershipChanged = !prevMonth || prevActiveIds.length !== nextActiveIds.length ||
      prevActiveIds.some((id, idx) => id !== nextActiveIds[idx]);
    const nextEvents = [...evMap.values()];

    let nextCoverage;
    let nextCompleteAt;
    let nextIncompleteAttempts;
    let nextRetryAt;
    let nextMembershipUncertain;
    if (effectiveCanRetire && omittedByCapacity === 0) {
      nextCoverage = nextActiveIds.length > 0 ? 'complete' : 'empty';
      nextCompleteAt = syncedAt;
      nextIncompleteAttempts = undefined;
      nextRetryAt = undefined;
      nextMembershipUncertain = false;
    } else {
      nextCoverage = (parsedFresh.length > 0 || nextActiveIds.length > 0 || omittedByCapacity > 0 ||
        prevMonth?.coverage === 'complete' || prevMonth?.coverage === 'partial')
        ? 'partial'
        : 'incomplete';
      nextCompleteAt = prevMonth && !choiceReceiptIncompatible(prevMonth) ? prevMonth.completeAt : undefined;
      const newAttempt = dispatched || !prevMonth || prevMonth.t < syncedAt;
      nextIncompleteAttempts = Math.min(Math.max(1, (prevMonth?.incompleteAttempts ?? 0) + (newAttempt ? 1 : 0)), 10);
      const retryDelay = Math.min(
        CHOICE_ACADEMIC_LIMITS.monthIncompleteMaxMs,
        CHOICE_ACADEMIC_LIMITS.monthIncompleteBaseMs * (2 ** (nextIncompleteAttempts - 1))
      );
      nextRetryAt = syncedAt + retryDelay;
      nextMembershipUncertain = true;
    }

    const prevValidRef = prevMonth?.ordinaryRefAt !== undefined && prevMonth.ordinaryRefAt <= syncedAt
      ? prevMonth.ordinaryRefAt
      : undefined;
    const nextOrdinaryRefAt = validRefAt ?? prevValidRef;
    const nextMonth = {
      t: syncedAt,
      coverage: nextCoverage,
      ...(nextOrdinaryRefAt !== undefined ? { ordinaryRefAt: nextOrdinaryRefAt } : {}),
      ...(nextCompleteAt !== undefined ? { completeAt: nextCompleteAt } : {}),
      lastAttemptAt: syncedAt,
      ...(nextIncompleteAttempts !== undefined ? { incompleteAttempts: nextIncompleteAttempts } : {}),
      ...(nextRetryAt !== undefined ? { nextRetryAt } : {}),
      ...(capacityOmitted > 0 ? { capacityOmitted } : {}),
      ...(nextMembershipUncertain ? { membershipUncertain: true } : {}),
      events: nextEvents,
      activeEventIds: nextActiveIds
    };

    const contentChanged = !prevMonth || eventDataChanged || membershipChanged || compactedEvents > 0 || compactedMonths > 0;
    const metadataChanged = !prevMonth || prevMonth.t !== syncedAt || prevMonth.coverage !== nextCoverage ||
      (prevMonth.ordinaryRefAt ?? null) !== (nextOrdinaryRefAt ?? null) ||
      (prevMonth.completeAt ?? null) !== (nextCompleteAt ?? null) ||
      (prevMonth.lastAttemptAt ?? null) !== syncedAt ||
      (prevMonth.incompleteAttempts ?? null) !== (nextIncompleteAttempts ?? null) ||
      (prevMonth.nextRetryAt ?? null) !== (nextRetryAt ?? null) ||
      (prevMonth.capacityOmitted ?? 0) !== capacityOmitted;
    nextMonths[monthKey] = nextMonth;
    const withdrawnKeys = new Set();
    if (effectiveCanRetire && prevMonth) {
      for (const id of prevActiveSet) {
        const before = prevEventsMap.get(id);
        if (before && (!nextActiveSet.has(id) || evMap.get(id)?.key !== before.key)) withdrawnKeys.add(before.key);
      }
    }
    const epochSync = reconcileChoiceBindingEpochs(state, nextMonths, origin, { now, syncedAt, activeMonthKeys, withdrawnKeys });
    const changed = contentChanged || metadataChanged || epochSync.changed;

    const nextState = { ...state, months: nextMonths, items: epochSync.items, bindingEpochs: epochSync.bindingEpochs };
    return {
      state: nextState,
      changed,
      contentChanged,
      metadataChanged,
      status: changed ? 'written' : 'unchanged',
      coverage: nextCoverage,
      canRetire: effectiveCanRetire,
      truncatedByLimit,
      omittedByCapacity,
      membershipUncertain: nextMembershipUncertain,
      activeCount: nextActiveIds.length,
      totalEvents: nextEvents.length,
      compactedMonths,
      compactedEvents
    };
  }

  function choiceReceiptIncompatible(month) {
    if (month.ordinaryRefAt !== undefined && month.ordinaryRefAt > month.t) return true;
    const assertsCoverage = month.coverage === 'empty' || month.coverage === 'complete';
    if (assertsCoverage && (month.coverage === 'empty') !== (month.activeEventIds.length === 0)) return true;
    if (!assertsCoverage && month.completeAt === undefined) return false;
    return !calendarTime(month.completeAt) || !calendarTime(month.lastAttemptAt) ||
      month.completeAt > month.t || month.completeAt > month.lastAttemptAt;
  }

  // Called at invocation of an admitted POST; a response cannot grant a second turn.
  function recordChoiceMonthDispatch(state, monthKey, activeMonthKeys) {
    if (!activeMonthKeys.includes(monthKey)) return state;
    const scheduler = state.scheduler;
    const prev = scheduler.monthRecoverySeq;
    const entries = Object.entries(prev).filter(([key]) => activeMonthKeys.includes(key));
    const last = Math.max(0, ...entries.map(([, seq]) => seq));
    // Renumber within the bounded window if the persisted sequence has reached its integer limit.
    const atLimit = last === Number.MAX_SAFE_INTEGER;
    if (atLimit) entries.sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0], 'en'));
    const monthRecoverySeq = Object.fromEntries(atLimit ? entries.map(([key], i) => [key, i + 1]) : entries);
    monthRecoverySeq[monthKey] = atLimit ? entries.length + 1 : last + 1;
    return { ...state, scheduler: { ...scheduler, monthRecoverySeq } };
  }

  // Only a valid Choice receipt can renew Choice coverage; calendar reuse is a separate decision.
  function assessChoiceCalendarMonth(monthDef, { ordinaryMonth = null, ordinaryTime = 0, choiceInspected = null, now = Date.now() } = {}) {
    const mk = monthDef?.key;
    const historical = Boolean(monthDef?.historical);
    const ttl = historical ? CONFIG.history : CONFIG.calendar;
    const parsedMonth = parseMonthKey(mk);
    if (!parsedMonth || parsedMonth.key !== mk ||
        (monthDef.year !== undefined && monthDef.year !== parsedMonth.year) ||
        (monthDef.month !== undefined && monthDef.month !== parsedMonth.month)) {
      return { status: 'invalid', needsRecovery: false, recoveryEligible: false, recoveryPriority: 99, nextRetryAt: null, receiptIncompatible: false, capacityOmitted: 0 };
    }
    if (choiceInspected?.deferred?.months && Object.hasOwn(choiceInspected.deferred.months, mk)) {
      return { status: 'deferred_clock', needsRecovery: false, recoveryEligible: false, recoveryPriority: 99, nextRetryAt: null, receiptIncompatible: false, capacityOmitted: 0 };
    }
    const cm = choiceInspected?.eligible?.months && Object.hasOwn(choiceInspected.eligible.months, mk)
      ? choiceInspected.eligible.months[mk]
      : null;
    if (!cm) {
      return { status: 'unacquired', needsRecovery: true, recoveryEligible: true, recoveryPriority: historical ? 4 : 1, nextRetryAt: null, receiptIncompatible: false, capacityOmitted: 0 };
    }
    const receiptIncompatible = choiceReceiptIncompatible(cm);
    const capacityOmitted = cm.capacityOmitted ?? 0;
    if (cm.coverage === 'incomplete' || cm.coverage === 'partial' || capacityOmitted > 0) {
      const nextRetryAt = cm.nextRetryAt ?? null;
      const recoveryEligible = nextRetryAt === null || now >= nextRetryAt;
      return {
        status: cm.coverage === 'incomplete' ? 'incomplete' : 'partial',
        needsRecovery: true,
        recoveryEligible,
        recoveryPriority: historical ? 5 : 2,
        nextRetryAt,
        receiptIncompatible,
        capacityOmitted
      };
    }
    if (receiptIncompatible) {
      return { status: 'pending_reconciliation', needsRecovery: true, recoveryEligible: true, recoveryPriority: historical ? 4 : 1, nextRetryAt: null, receiptIncompatible: true, capacityOmitted: 0 };
    }
    const effectiveCompleteAt = cm.completeAt;
    const ordinaryValidTime = calendarTime(ordinaryTime) && ordinaryTime <= now ? ordinaryTime : 0;
    const ordinaryFresh = Boolean(ordinaryMonth && ordinaryValidTime > 0 && now - ordinaryValidTime < ttl);
    if (ordinaryFresh && ordinaryValidTime > effectiveCompleteAt &&
        (cm.ordinaryRefAt === undefined || cm.ordinaryRefAt < ordinaryValidTime || cm.ordinaryRefAt > effectiveCompleteAt)) {
      return { status: 'pending_reconciliation', needsRecovery: true, recoveryEligible: true, recoveryPriority: historical ? 4 : 1, nextRetryAt: null, receiptIncompatible: false, capacityOmitted: 0 };
    }
    if (now - effectiveCompleteAt >= ttl) {
      return { status: 'expired', needsRecovery: true, recoveryEligible: true, recoveryPriority: historical ? 6 : 3, nextRetryAt: null, receiptIncompatible: false, capacityOmitted: 0 };
    }
    return {
      status: cm.coverage === 'empty' ? 'empty' : 'complete',
      needsRecovery: false,
      recoveryEligible: false,
      recoveryPriority: 99,
      nextRetryAt: null,
      receiptIncompatible: false,
      capacityOmitted: 0
    };
  }

  // Fair bounded selection of monthly Choice recovery POSTs (R2-03):
  // Never starves pending historical months behind repeatedly-incomplete recent months, respects
  // conservative retry intervals (nextRetryAt), failure backoffs, and authorized budgets (2 normal/refresh, 1 periodic).
  function selectChoiceRecoveryMonths(targetMonths, {
    cacheMonths = {},
    calendarTimes = {},
    calendarRefreshes = {},
    failures = {},
    choiceInspected = null,
    mode = 'normal',
    requestedAt = 0,
    now = Date.now(),
    limit
  } = {}) {
    const periodic = mode === 'periodic';
    const refresh = mode === 'refresh';
    const modeLimit = periodic ? CHOICE_ACADEMIC_LIMITS.monthRecoveryPeriodicLimit : CHOICE_ACADEMIC_LIMITS.monthRecoveryNormalLimit;
    const effLimit = Number.isInteger(limit) && limit >= 0 ? Math.min(limit, modeLimit) : modeLimit;
    if (mode === 'all' || mode === 'one' || effLimit === 0 || !Array.isArray(targetMonths)) {
      return { selectedKeys: [], candidates: [], assessments: {} };
    }
    const monthSeq = choiceInspected?.eligible?.scheduler?.monthRecoverySeq ?? {};
    const serverWait = (f, t) => Boolean(f?.code === 'HTTP' && Number.isFinite(f.details?.retryAfterMs) && t < f.t + f.details.retryAfterMs);
    const candidates = [];
    const assessments = {};
    for (const m of targetMonths) {
      if (!m?.key || Object.hasOwn(assessments, m.key)) continue;
      const old = cacheMonths[m.key];
      const fk = 'calendar:' + m.key;
      const fail = failures[fk];
      if (fail && (now < fail.retryAt || serverWait(fail, now))) continue;
      const ordinaryTime = calendarTimes[m.key] ?? old?.t ?? 0;
      const ttl = m.historical ? CONFIG.history : CONFIG.calendar;
      const freshEnough = Boolean(old && ordinaryTime > 0 && ordinaryTime <= now && now - ordinaryTime < ttl);
      const refreshMonth = refresh && !m.historical;
      const sharedMonth = refreshMonth && (calendarRefreshes[m.key] ?? 0) >= requestedAt;
      const wouldReuse = !(periodic && !m.historical) && freshEnough && (!refreshMonth || sharedMonth);
      if (!wouldReuse) continue;
      const assessment = assessChoiceCalendarMonth(m, {
        ordinaryMonth: old, ordinaryTime, choiceInspected, now
      });
      assessments[m.key] = assessment;
      if (!assessment.needsRecovery || !assessment.recoveryEligible) continue;
      candidates.push({ key: m.key, seq: monthSeq[m.key] ?? 0 });
    }
    candidates.sort((a, b) => a.seq - b.seq || a.key.localeCompare(b.key, 'en'));
    const selectedKeys = candidates.slice(0, effLimit).map(c => c.key);
    return { selectedKeys, candidates, assessments };
  }

  // Consolidates Choice calendar months into unique choice:<cmid> records.
  // Enforces temporal eligibility when `now` is provided (R1-08) and active window separation
  // when `activeMonthKeys` or `now` is provided (R1-05).
  function consolidateChoiceCalendar(monthsObj, origin, { now, activeMonthKeys } = {}) {
    const items = [];
    const map = new Map();
    const knownKeys = new Set();
    const activeKeys = new Set();
    const retiredKeys = new Set();
    const outOfWindowKeys = new Set();
    const outOfWindowMap = new Map();
    const outOfWindowItems = [];
    const uncertainMonthKeys = new Set();
    let capacityOmittedTotal = 0;
    if (!validOrigin(origin) || !monthsObj || typeof monthsObj !== 'object' || Array.isArray(monthsObj)) {
      return {
        items, map, knownKeys, activeKeys, retiredKeys, outOfWindowKeys, outOfWindowMap, outOfWindowItems,
        uncertainMonthKeys, capacityOmittedTotal, hasCapacityUncertainty: false
      };
    }
    const enforceClock = now !== undefined && now !== null && calendarTime(now);
    const winKeys = activeMonthKeys
      ? new Set(activeMonthKeys)
      : (enforceClock ? new Set(calendarMonths(now).map(m => m.key)) : null);

    const grouped = new Map();
    for (const [monthKey, monthVal] of Object.entries(monthsObj)) {
      const parsedMk = parseMonthKey(monthKey);
      if (!parsedMk || parsedMk.key !== monthKey || !monthVal || !Array.isArray(monthVal.events)) continue;
      if (enforceClock && (
        !calendarTime(monthVal.t) || monthVal.t > now ||
        (calendarTime(monthVal.ordinaryRefAt) && monthVal.ordinaryRefAt > now) ||
        (calendarTime(monthVal.completeAt) && monthVal.completeAt > now) ||
        (calendarTime(monthVal.lastAttemptAt) && monthVal.lastAttemptAt > now)
      )) continue;
      const inWindow = !winKeys || winKeys.has(monthKey);
      const monthCapOmitted = Number.isInteger(monthVal.capacityOmitted) && monthVal.capacityOmitted > 0 ? monthVal.capacityOmitted : 0;
      const monthUncertain = monthVal.coverage === 'partial' || monthVal.coverage === 'incomplete' || monthCapOmitted > 0 || monthVal.membershipUncertain === true;
      if (inWindow && monthUncertain) uncertainMonthKeys.add(monthKey);
      if (inWindow && monthCapOmitted > 0) capacityOmittedTotal += monthCapOmitted;
      const activeSet = Array.isArray(monthVal.activeEventIds) ? new Set(monthVal.activeEventIds) : null;
      for (const rawEv of monthVal.events) {
        const ev = cleanChoiceCalendarStoredEvent(rawEv, origin, monthVal.t, enforceClock ? Math.min(monthVal.t, now) : monthVal.t);
        if (!ev) continue;
        let bucket = grouped.get(ev.key);
        if (!bucket) {
          bucket = {
            cmid: ev.cmid, url: ev.url,
            inWindowActive: new Map(), inWindowAll: new Map(),
            outWindowActive: new Map(), outWindowAll: new Map(),
            uncertainInWindow: false
          };
          grouped.set(ev.key, bucket);
        }
        if (inWindow && monthUncertain) bucket.uncertainInWindow = true;
        const targetAll = inWindow ? bucket.inWindowAll : bucket.outWindowAll;
        const prevAll = targetAll.get(ev.eventId);
        if (!prevAll || prevAll.synced <= ev.synced) targetAll.set(ev.eventId, ev);
        if (!activeSet || activeSet.has(ev.eventId)) {
          const targetAct = inWindow ? bucket.inWindowActive : bucket.outWindowActive;
          const prevAct = targetAct.get(ev.eventId);
          if (!prevAct || prevAct.synced <= ev.synced) targetAct.set(ev.eventId, ev);
        }
      }
    }

    const buildConsolidated = (k, bucket, sourceList, { retired, outOfWindow, retirementReason }) => {
      sourceList.sort((a, b) => b.synced - a.synced || Number(a.eventId) - Number(b.eventId));
      const latest = sourceList[0];
      const courseIds = new Set(sourceList.map(ev => ev.courseId));
      const courseConflict = courseIds.size !== 1;
      const courseId = courseConflict ? null : latest.courseId;
      const openSet = new Set();
      const closeSet = new Set();
      for (const ev of sourceList) {
        if (ev.eventtype === 'open' && ev.openAt !== null) openSet.add(ev.openAt);
        if (ev.eventtype === 'close' && ev.closeAt !== null) closeSet.add(ev.closeAt);
      }
      const rawOpen = openSet.size === 1 ? [...openSet][0] : null;
      const rawClose = closeSet.size === 1 ? [...closeSet][0] : null;
      const dateConflict = openSet.size > 1 || closeSet.size > 1 || (rawOpen !== null && rawClose !== null && rawOpen >= rawClose);
      return {
        key: k,
        mod: 'choice',
        cmid: bucket.cmid,
        url: bucket.url,
        name: latest.name,
        courseId,
        course: courseConflict ? 'Sin curso' : latest.course,
        openAt: dateConflict ? null : rawOpen,
        closeAt: dateConflict ? null : rawClose,
        dateConflict,
        courseConflict,
        retired,
        outOfWindow,
        retirementReason,
        membershipUncertain: Boolean(!outOfWindow && bucket.uncertainInWindow),
        synced: latest.synced,
        eventIds: sourceList.map(ev => ev.eventId).sort((a, b) => Number(a) - Number(b))
      };
    };

    for (const [k, bucket] of grouped.entries()) {
      const inActList = [...bucket.inWindowActive.values()];
      const inAllList = [...bucket.inWindowAll.values()];
      if (inAllList.length > 0) {
        const retired = inActList.length === 0;
        let sourceList = retired ? inAllList : inActList;
        // If active in-window has only one boundary (e.g. close in-window) and an eligible out-of-window month
        // holds the matching opposite boundary (e.g. open from the previous month) for the same course, merge it.
        if (!retired && bucket.outWindowActive.size > 0) {
          const inCourses = new Set(inActList.map(ev => ev.courseId));
          const hasOpen = inActList.some(ev => ev.eventtype === 'open');
          const hasClose = inActList.some(ev => ev.eventtype === 'close');
          if (inCourses.size === 1 && (!hasOpen || !hasClose)) {
            const [cId] = inCourses;
            const supplement = [...bucket.outWindowActive.values()].filter(ev =>
              ev.courseId === cId && ((!hasOpen && ev.eventtype === 'open') || (!hasClose && ev.eventtype === 'close'))
            );
            if (supplement.length) sourceList = [...inActList, ...supplement];
          }
        }
        const consolidated = buildConsolidated(k, bucket, sourceList, {
          retired,
          outOfWindow: false,
          retirementReason: retired ? 'disappeared' : null
        });
        knownKeys.add(k);
        if (retired) retiredKeys.add(k);
        else activeKeys.add(k);
        map.set(k, consolidated);
        items.push(consolidated);
      } else {
        // Purely out-of-window (natural window exit, NOT active and NOT accredited disappearance).
        const outList = bucket.outWindowActive.size ? [...bucket.outWindowActive.values()] : [...bucket.outWindowAll.values()];
        if (!outList.length) continue;
        const consolidated = buildConsolidated(k, bucket, outList, {
          retired: false,
          outOfWindow: true,
          retirementReason: 'window_exit'
        });
        outOfWindowKeys.add(k);
        outOfWindowMap.set(k, consolidated);
        outOfWindowItems.push(consolidated);
      }
    }
    items.sort((a, b) => Number(a.cmid) - Number(b.cmid) || a.key.localeCompare(b.key, 'en'));
    outOfWindowItems.sort((a, b) => Number(a.cmid) - Number(b.cmid) || a.key.localeCompare(b.key, 'en'));
    return {
      items, map, knownKeys, activeKeys, retiredKeys, outOfWindowKeys, outOfWindowMap, outOfWindowItems,
      uncertainMonthKeys, capacityOmittedTotal, hasCapacityUncertainty: capacityOmittedTotal > 0
    };
  }

  function promoteComplementaryChoice(rawChoiceState, calendarItem, discoveredEvidenceRaw, { origin, userId, now = Date.now() } = {}) {
    const inspected = inspectChoiceAcademicState(rawChoiceState, origin, userId, now);
    const state = inspected.persisted;
    if (inspected.unsupportedFutureSchema || inspected.overLimit) {
      return { state, changed: false, promotedHistory: false, status: 'read_only' };
    }
    if (!calendarItem || calendarItem.mod !== 'choice' || calendarItem.courseConflict || calendarItem.dateConflict ||
        calendarItem.retired || calendarItem.outOfWindow ||
        !positiveId(String(calendarItem.courseId ?? '')) || !positiveId(String(calendarItem.cmid ?? '')) || !validOrigin(origin)) {
      return { state, changed: false, promotedHistory: false, status: 'invalid' };
    }
    const key = `choice:${calendarItem.cmid}`;
    const canonical = canonicalizeChoiceUrl(calendarItem.url, origin);
    if (!canonical || canonical.key !== key || canonical.url !== calendarItem.url) {
      return { state, changed: false, promotedHistory: false, status: 'invalid' };
    }
    if (Object.hasOwn(inspected.deferred.items, key)) {
      return { state, changed: false, promotedHistory: false, status: 'invalid' };
    }
    const existingRaw = inspected.eligible.items[key];
    const resolved = resolveChoiceAcademicRecord(inspected, calendarItem, now, { origin, userId: inspected.userId });
    if (resolved.deferred || resolved.slotDeferred) {
      return { state, changed: false, promotedHistory: false, status: 'invalid' };
    }
    const existingSameIdentity = resolved.record;
    if (existingSameIdentity && !resolved.fromIdentityHistory &&
        (existingSameIdentity.choice?.lastConfirmedAt || existingSameIdentity.attempt?.result !== 'promoted_pending')) {
      return { state, changed: false, promotedHistory: false, status: 'unchanged' };
    }
    if (!existingRaw && inspected.total >= CHOICE_ACADEMIC_LIMITS.maxItems) {
      return { state, changed: false, promotedHistory: false, status: 'full' };
    }
    const compInspected = inspectDiscoveredEvidence(discoveredEvidenceRaw, origin, now);
    const compEntry = compInspected.eligible.items[key];
    if (!compEntry || compEntry.binding.mod !== 'choice' || compEntry.binding.cmid !== calendarItem.cmid ||
        compEntry.binding.url !== canonical.url || compEntry.binding.courseId !== calendarItem.courseId) {
      return { state, changed: false, promotedHistory: false, status: 'no_source' };
    }
    const courseOk = compEntry.attempt?.courseConfirmed === true || compEntry.evidence?.courseConfirmed === true;
    const ch = compEntry.choice;
    if (!courseOk || !ch || ch.provenance?.originSource !== 'transport' ||
        ch.lastConfirmedParticipation !== 'answered' || !calendarTime(ch.lastConfirmedAt) || ch.lastConfirmedAt > now ||
        !calendarTime(ch.lastObservedAt) || ch.lastObservedAt > now || ch.lastConfirmedAt > ch.lastObservedAt ||
        !choiceParticipationSources.includes(ch.provenance.lastParticipationSource)) {
      return { state, changed: false, promotedHistory: false, status: 'ineligible_history' };
    }
    const validUser = inspected.userId;
    if (!validUser) return { state, changed: false, promotedHistory: false, status: 'invalid' };
    const promotedEntry = cleanChoiceAcademicEntry(key, {
      binding: { origin, userId: validUser, mod: 'choice', cmid: calendarItem.cmid, key, url: canonical.url, courseId: calendarItem.courseId, generation: resolved.currentGeneration ?? 1 },
      attempt: {
        at: compEntry.attempt.at,
        observedAt: compEntry.attempt.observedAt,
        result: 'promoted_pending',
        courseConfirmed: true
      },
      choice: {
        schema: 1,
        status: 'historical_only',
        currentParticipation: 'unknown',
        currentConfirmedAt: null,
        lastConfirmedParticipation: 'answered',
        lastConfirmedAt: ch.lastConfirmedAt,
        lastObservedAt: ch.lastObservedAt,
        historyRetention: ch.historyRetention === 'historical_unconfirmed_reopened' ? 'historical_unconfirmed_reopened' : 'historical_preserved',
        lastOutcome: 'inconclusive',
        availability: 'unknown',
        editable: 'unknown',
        provenance: {
          participationSource: 'none',
          lastParticipationSource: ch.provenance.lastParticipationSource,
          availabilitySource: 'none',
          openAtSource: 'none',
          closeAtSource: 'none',
          originSource: 'transport',
          quality: 'ambiguous',
          promotedFromComplementary: true
        }
      }
    }, origin, validUser);
    if (!promotedEntry) return { state, changed: false, promotedHistory: false, status: 'invalid' };
    let nextHistory = state.historyByIdentity || {};
    if (existingRaw && existingRaw.binding.courseId !== calendarItem.courseId) {
      const archived = archiveChoiceIdentityRecord(nextHistory, existingRaw, {
        protectedKeys: Object.keys(inspected.deferred.historyByIdentity || {}),
        dropKey: choiceIdentityKey(key, calendarItem.courseId)
      });
      if (!archived.ok) return { state, changed: false, promotedHistory: false, status: 'full' };
      nextHistory = archived.history;
    }
    const admission = choiceAcademicAdmission(inspected, calendarItem, now);
    if (admission.decision !== 'admissible') return { state, changed: false, promotedHistory: false, status: 'full' };
    const nextEpochs = { ...(state.bindingEpochs || {}) };
    if (admission.victim) delete nextEpochs[admission.victim];
    if (!nextEpochs[key]) {
      nextEpochs[key] = {
        generation: resolved.currentGeneration ?? 1,
        courseId: calendarItem.courseId,
        url: canonical.url,
        openAt: calendarItem.dateConflict ? null : (calendarItem.openAt ?? null),
        closeAt: calendarItem.dateConflict ? null : (calendarItem.closeAt ?? null),
        updatedAt: now
      };
    }
    if (Object.keys(nextHistory).length > CHOICE_ACADEMIC_LIMITS.maxIdentityHistory ||
        Object.keys(nextEpochs).length > CHOICE_ACADEMIC_LIMITS.maxItems) {
      return { state, changed: false, promotedHistory: false, status: 'full' };
    }
    const nextState = { ...state, items: { ...state.items, [key]: promotedEntry }, historyByIdentity: nextHistory, bindingEpochs: nextEpochs };
    return { state: nextState, changed: true, promotedHistory: true, status: 'written', record: promotedEntry };
  }

  function mergeChoiceAcademicObservation(rawChoiceState, calendarItem, attempt, observation, {
    origin, userId, now = Date.now(), expectedGeneration, expectedEpoch, precedingFailure
  } = {}) {
    const inspected = inspectChoiceAcademicState(rawChoiceState, origin, userId, now);
    const state = inspected.persisted;
    if (inspected.unsupportedFutureSchema || inspected.overLimit) {
      return { state, changed: false, status: 'read_only' };
    }
    const validUser = inspected.userId;
    if (!validOrigin(origin) || !validUser || !calendarItem || calendarItem.mod !== 'choice' ||
        calendarItem.courseConflict || !positiveId(String(calendarItem.courseId ?? '')) ||
        !positiveId(String(calendarItem.cmid ?? '')) || !attempt || attempt.code === 'CANCELLED') {
      return { state, changed: false, status: 'invalid' };
    }
    const key = `choice:${calendarItem.cmid}`;
    const canonical = canonicalizeChoiceUrl(calendarItem.url, origin);
    if (!canonical || canonical.key !== key || canonical.url !== calendarItem.url) {
      return { state, changed: false, status: 'invalid' };
    }
    const idKey = choiceIdentityKey(key, calendarItem.courseId);
    if (Object.hasOwn(inspected.deferred.items, key) || Object.hasOwn(inspected.deferred.historyByIdentity, idKey) ||
        Object.hasOwn(inspected.deferred.bindingEpochs, key)) {
      return { state, changed: false, status: 'invalid' };
    }
    const existingEpoch = inspected.eligible.bindingEpochs[key] ?? null;
    if (expectedEpoch !== undefined && JSON.stringify(expectedEpoch) !== JSON.stringify(existingEpoch)) {
      return { state, changed: false, status: 'superseded' };
    }
    if (calendarItem.retired || calendarItem.outOfWindow || calendarItem.dateConflict || existingEpoch?.inConflict ||
        (!existingEpoch && state.items[key]?.binding.generation === 0)) {
      return { state, changed: false, status: 'superseded' };
    }
    const epochMatchesCal = Boolean(
      existingEpoch && !existingEpoch.inConflict &&
      existingEpoch.courseId === calendarItem.courseId &&
      existingEpoch.url === canonical.url &&
      (calendarItem.dateConflict || (existingEpoch.openAt === (calendarItem.openAt ?? null) && existingEpoch.closeAt === (calendarItem.closeAt ?? null)))
    );
    let effectiveGeneration = existingEpoch?.generation ?? 1;
    if (expectedGeneration !== undefined && expectedGeneration !== null) {
      if (expectedGeneration !== effectiveGeneration || (existingEpoch && !epochMatchesCal)) {
        return { state, changed: false, status: 'superseded' };
      }
    } else if (existingEpoch && !epochMatchesCal) {
      effectiveGeneration = existingEpoch.generation + 1;
    }
    const previousSlot = inspected.eligible.items[key];
    if (!previousSlot && inspected.total >= CHOICE_ACADEMIC_LIMITS.maxItems) {
      return { state, changed: false, status: 'full' };
    }
    if (!calendarTime(attempt.at) || attempt.at > now ||
        !calendarTime(attempt.observedAt) || attempt.observedAt < attempt.at || attempt.observedAt > now ||
        !choiceAcademicOutcomes.includes(attempt.result) || attempt.result === 'promoted_pending') {
      return { state, changed: false, status: 'invalid' };
    }
    const sameCourseInSlot = Boolean(previousSlot && choiceRecordMatchesIdentity(previousSlot, calendarItem, { origin, userId: validUser }));
    const archivedSameCourse = !sameCourseInSlot && Object.hasOwn(inspected.eligible.historyByIdentity, idKey)
      ? inspected.eligible.historyByIdentity[idKey]
      : null;
    const previous = sameCourseInSlot ? previousSlot : archivedSameCourse;
    if (previous && (attempt.at < previous.attempt.at || attempt.observedAt < previous.attempt.observedAt ||
        (previous.choice && attempt.at < previous.choice.lastObservedAt))) {
      return { state, changed: false, status: 'invalid' };
    }
    const choiceBind = { origin, userId: validUser, mod: 'choice', cmid: calendarItem.cmid, courseId: calendarItem.courseId };
    let choiceObj = previous ? previous.choice : undefined;
    let dates = previous ? previous.dates : undefined;
    let archivedCloseAt = previous ? previous.archivedCloseAt : undefined;
    let lastCheckedWindow = previous ? previous.lastCheckedWindow : undefined;
    let lastAttempt = { ...attempt };

    if (attempt.result === 'confirmed' || attempt.result === 'ambiguous') {
      if (!observation || attempt.courseConfirmed !== true || observation.evidence?.provenance?.originSource !== 'transport') {
        return { state, changed: false, status: 'invalid' };
      }
      const prevReconciled = previous?.choice
        ? {
            schema: 1,
            binding: choiceBind,
            status: previous.choice.status,
            currentParticipation: previous.choice.currentParticipation,
            currentConfirmedAt: previous.choice.currentConfirmedAt,
            lastConfirmedParticipation: previous.choice.lastConfirmedParticipation,
            lastConfirmedAt: previous.choice.lastConfirmedAt,
            lastObservedAt: previous.choice.lastObservedAt,
            historyRetention: previous.choice.historyRetention,
            lastOutcome: previous.choice.lastOutcome,
            accepted: true
          }
        : null;
      const reconciled = reconcileChoiceParticipation(prevReconciled, observation, { now, observedAt: attempt.observedAt, binding: choiceBind });
      if (!reconciled.accepted) {
        return { state, changed: false, status: 'invalid' };
      }
      const sameTickRecovery = precedingFailure && previous?.attempt.result === 'failure' &&
        expectedEpoch && epochMatchesCal && previous.attempt.observedAt === attempt.observedAt &&
        JSON.stringify(precedingFailure) === JSON.stringify(previous.attempt);
      if (sameCourseInSlot && previous.attempt.result !== 'promoted_pending' &&
          previous.attempt.observedAt >= attempt.observedAt && !sameTickRecovery) {
        return { state, changed: false, status: 'shared', record: previous };
      }
      const obsDates = observation.dates && typeof observation.dates === 'object'
        ? cleanDiscoveredDates({ source: observation.dates.source, openAt: observation.dates.openAt, closeAt: observation.dates.closeAt })
        : undefined;
      if (obsDates) dates = obsDates;
      const obsProv = observation.evidence.provenance;
      const hasAcademicSignal = reconciled.currentParticipation === 'answered' || observation.availability !== 'unknown';
      lastAttempt = { ...attempt, result: hasAcademicSignal ? 'confirmed' : 'ambiguous', courseConfirmed: true };
      const editableVal = reconciled.currentParticipation === 'answered' && choiceEditables.includes(observation.editable)
        ? observation.editable
        : 'unknown';
      choiceObj = {
        schema: 1,
        status: reconciled.status,
        currentParticipation: reconciled.currentParticipation,
        currentConfirmedAt: reconciled.currentConfirmedAt,
        lastConfirmedParticipation: reconciled.lastConfirmedParticipation,
        lastConfirmedAt: reconciled.lastConfirmedAt,
        lastObservedAt: reconciled.lastObservedAt,
        historyRetention: reconciled.historyRetention,
        lastOutcome: reconciled.lastOutcome,
        availability: choiceAvailabilities.includes(observation.availability) ? observation.availability : 'unknown',
        editable: editableVal,
        provenance: {
          participationSource: reconciled.currentParticipation === 'answered' ? obsProv.participationSource : 'none',
          lastParticipationSource: reconciled.currentParticipation === 'answered'
            ? obsProv.participationSource
            : (reconciled.lastConfirmedParticipation === 'answered' ? (previous?.choice?.provenance?.lastParticipationSource ?? null) : null),
          availabilitySource: observation.availability !== 'unknown' ? obsProv.availabilitySource : 'none',
          openAtSource: obsProv.openAtSource ?? 'none',
          closeAtSource: obsProv.closeAtSource ?? 'none',
          originSource: 'transport',
          quality: observation.evidence.quality
        }
      };
      lastCheckedWindow = calendarItem.dateConflict
        ? undefined
        : { openAt: calendarItem.openAt ?? null, closeAt: calendarItem.closeAt ?? null };
      // Archive for 7 days ONLY after a valid non-failed post-close observation (exact UNIX seconds) on a non-modifiable choice.
      const effectiveClose = !calendarItem.dateConflict ? (calendarItem.closeAt ?? obsDates?.closeAt ?? null) : null;
      if (effectiveClose !== null && lastAttempt.result === 'confirmed' && editableVal !== 'updatable' &&
          Math.floor(choiceObj.lastObservedAt / 1000) > Math.floor(effectiveClose / 1000)) {
        archivedCloseAt = effectiveClose;
      } else {
        archivedCloseAt = undefined;
      }
    } else {
      if (sameCourseInSlot && previous.attempt.result !== 'promoted_pending' && previous.attempt.observedAt >= attempt.observedAt) {
        return { state, changed: false, status: 'shared', record: previous };
      }
      // On revalidation failure/unverified_identity:
      // - A modifiable confirmed choice MUST lose current confirmation and preserve history as historical_only.
      // - A closed/locked previously confirmed choice keeps its last valid result distinct from the current failed attempt.
      if (choiceObj && choiceObj.status === 'confirmed_current' && choiceObj.editable === 'updatable') {
        choiceObj = {
          ...choiceObj,
          status: 'historical_only',
          currentParticipation: 'unknown',
          currentConfirmedAt: null,
          historyRetention: 'historical_preserved',
          editable: 'unknown',
          provenance: {
            ...choiceObj.provenance,
            participationSource: 'none'
          }
        };
        archivedCloseAt = undefined;
      }
    }

    const isAccreditedObs = lastAttempt.result === 'confirmed' || lastAttempt.result === 'ambiguous';
    const stampedGeneration = isAccreditedObs
      ? effectiveGeneration
      : (sameCourseInSlot ? (previousSlot.binding?.generation ?? 0) : 0);
    const cleaned = cleanChoiceAcademicEntry(key, {
      binding: { ...choiceBind, key, url: canonical.url, generation: stampedGeneration },
      attempt: lastAttempt,
      ...(choiceObj ? { choice: choiceObj } : {}),
      ...(dates ? { dates } : {}),
      ...(archivedCloseAt !== undefined ? { archivedCloseAt } : {}),
      ...(lastCheckedWindow !== undefined ? { lastCheckedWindow } : {}),
      ...(calendarTime(calendarItem.synced) && calendarItem.synced <= now ? { calendarSyncedAt: calendarItem.synced } : {})
    }, origin, validUser);
    if (!cleaned) return { state, changed: false, status: 'invalid' };
    // Preserve previous course's valid record under its original identity without relabeling (R2-06 strict <= 64 limit).
    let nextHistory = { ...(state.historyByIdentity || {}) };
    if (previousSlot && !sameCourseInSlot) {
      const archived = archiveChoiceIdentityRecord(nextHistory, previousSlot, {
        protectedKeys: Object.keys(inspected.deferred.historyByIdentity || {}),
        dropKey: idKey
      });
      if (!archived.ok) return { state, changed: false, status: 'full' };
      nextHistory = archived.history;
    } else if (Object.hasOwn(nextHistory, idKey)) {
      delete nextHistory[idKey];
    }
    const slots = choiceAdmissionCapacity(inspected, now, [calendarItem]);
    if (!existingEpoch && !slots.free && !slots.evictable.length) return { state, changed: false, status: 'full' };
    const nextEpochs = { ...(state.bindingEpochs || {}) };
    if (!existingEpoch && !slots.free) delete nextEpochs[slots.evictable[0]];
    if (!existingEpoch || !epochMatchesCal) {
      nextEpochs[key] = {
        generation: effectiveGeneration,
        courseId: calendarItem.courseId,
        url: canonical.url,
        openAt: calendarItem.dateConflict ? null : (calendarItem.openAt ?? null),
        closeAt: calendarItem.dateConflict ? null : (calendarItem.closeAt ?? null),
        updatedAt: now
      };
    }
    const nextItems = { ...state.items, [key]: cleaned };
    // Final pre-persist bound validation (R2-06): NEVER emit an overLimit state.
    if (Object.keys(nextHistory).length > CHOICE_ACADEMIC_LIMITS.maxIdentityHistory ||
        Object.keys(nextItems).length > CHOICE_ACADEMIC_LIMITS.maxItems ||
        Object.keys(nextEpochs).length > CHOICE_ACADEMIC_LIMITS.maxItems) {
      return { state, changed: false, status: 'full' };
    }
    const prevSched = state.scheduler || emptyChoiceAcademicScheduler();
    const nextSeq = (prevSched.seq || 0) + 1;
    const nextCourseSeq = { ...(prevSched.courseSeq || {}), [String(calendarItem.courseId)]: nextSeq };
    const nextDeferredCycles = { ...(prevSched.deferredCycles || {}) };
    if (isAccreditedObs) {
      delete nextDeferredCycles[key];
    }
    const nextScheduler = cleanChoiceAcademicScheduler({
      ...prevSched,
      seq: nextSeq,
      courseSeq: nextCourseSeq,
      deferredCycles: nextDeferredCycles
    }, now).persisted;
    const nextState = { ...state, items: nextItems, historyByIdentity: nextHistory, bindingEpochs: nextEpochs, scheduler: nextScheduler };
    return { state: nextState, changed: true, status: 'written', record: cleaned };
  }

  function mergeChoiceAcademicPause(state, pause, now = Date.now()) {
    const next = cleanDiscoveredPause(pause, now);
    const existing = structuralDiscoveredPause(state?.pause429);
    if (!next || !state || state.unsupportedFutureSchema || state.overLimit || existing?.retryAt >= next.retryAt) return null;
    return { ...state, pause429: next };
  }

  function projectChoiceAcademicRecord(choiceStateRawOrInspected, calendarItem, now = Date.now(), scope = {}) {
    if (!calendarItem || calendarItem.mod !== 'choice' || !positiveId(String(calendarItem.cmid ?? ''))) return null;
    const key = `choice:${calendarItem.cmid}`;
    const resolved = resolveChoiceAcademicRecord(choiceStateRawOrInspected, calendarItem, now, scope);
    const record = resolved.record;
    const isDeferred = resolved.deferred;
    const ch = record?.choice ?? null;
    const att = record?.attempt ?? null;
    const lastAttemptFailed = Boolean(att && ['failure', 'unverified_identity', 'conflict'].includes(att.result));
    const windowChanged = Boolean(
      record && !calendarItem.dateConflict && (
        (record.lastCheckedWindow && (
          record.lastCheckedWindow.openAt !== (calendarItem.openAt ?? null) ||
          record.lastCheckedWindow.closeAt !== (calendarItem.closeAt ?? null)
        )) ||
        (record.archivedCloseAt !== undefined && record.archivedCloseAt !== (calendarItem.closeAt ?? record.dates?.closeAt ?? null)) ||
        (calendarItem.openAt !== null && Math.floor(calendarItem.openAt / 1000) > Math.floor(now / 1000) &&
          ch && Math.floor(ch.lastObservedAt / 1000) < Math.floor(calendarItem.openAt / 1000))
      )
    );
    const bindingInvalidated = Boolean(resolved.bindingInvalidated);
    const needsRevalidation = Boolean(
      !record || att?.result === 'promoted_pending' || resolved.fromIdentityHistory ||
      resolved.identityMismatch || resolved.identityConflict || bindingInvalidated || windowChanged
    );
    const isCurrentObs = Boolean(
      record && ch && !lastAttemptFailed && !resolved.fromIdentityHistory && !resolved.identityMismatch && !resolved.identityConflict &&
      !bindingInvalidated && !windowChanged && att.result === 'confirmed' && ch.lastObservedAt === att.observedAt
    );
    const confirmedCurrent = Boolean(
      isCurrentObs && ch.status === 'confirmed_current' && ch.currentParticipation === 'answered' &&
      ['confirmed', 'partial'].includes(ch.provenance?.quality) && ch.provenance?.promotedFromComplementary !== true
    );
    const hasHistory = Boolean(ch && ch.lastConfirmedParticipation === 'answered' && ch.lastConfirmedAt !== null);
    const lastValidClosedConfirmed = Boolean(
      !resolved.identityMismatch && !resolved.identityConflict && !resolved.fromIdentityHistory && !bindingInvalidated && !windowChanged &&
      lastAttemptFailed && ch && ch.status === 'confirmed_current' && ch.currentParticipation === 'answered' &&
      ch.availability === 'closed' && ch.editable === 'locked' && ch.lastConfirmedAt !== null
    );
    const historicalOnly = Boolean(!confirmedCurrent && hasHistory);
    return {
      key,
      cmid: calendarItem.cmid,
      courseId: calendarItem.courseId,
      name: calendarItem.name,
      url: calendarItem.url,
      openAt: calendarItem.openAt ?? null,
      closeAt: calendarItem.closeAt ?? null,
      dateConflict: Boolean(calendarItem.dateConflict),
      courseConflict: Boolean(calendarItem.courseConflict),
      retired: Boolean(calendarItem.retired),
      outOfWindow: Boolean(calendarItem.outOfWindow),
      deferred: isDeferred,
      identityMismatch: resolved.identityMismatch,
      fromIdentityHistory: resolved.fromIdentityHistory,
      bindingInvalidated,
      currentGeneration: resolved.currentGeneration ?? 1,
      windowChanged,
      confirmedCurrent,
      currentParticipation: confirmedCurrent ? 'answered' : 'unknown',
      historicalOnly,
      lastConfirmedParticipation: hasHistory ? 'answered' : null,
      lastConfirmedAt: hasHistory ? ch.lastConfirmedAt : null,
      lastObservedAt: ch?.lastObservedAt ?? null,
      availability: isCurrentObs ? ch.availability : 'unknown',
      editable: confirmedCurrent ? ch.editable : 'unknown',
      lastValidClosedConfirmed,
      lastValidResult: ch ? {
        status: ch.status,
        participation: ch.currentParticipation,
        confirmedAt: ch.currentConfirmedAt,
        lastConfirmedAt: ch.lastConfirmedAt,
        observedAt: ch.lastObservedAt,
        availability: ch.availability,
        editable: ch.editable
      } : null,
      lastAttemptFailed,
      lastAttempt: att ? { ...att } : null,
      needsRevalidation,
      status: confirmedCurrent ? 'confirmed_current'
        : lastAttemptFailed && !resolved.fromIdentityHistory && !bindingInvalidated && !windowChanged ? 'failed'
        : isCurrentObs ? ch.status
        : historicalOnly ? 'historical_only'
        : 'unknown',
      provenance: ch?.provenance ?? null
    };
  }

  function choiceVerificationDecision({ item, record = null, mode = 'normal', now = Date.now(), pause = null, scope = {}, fromIdentityHistory = false, bindingInvalidated = false } = {}) {
    if (!item || item.mod !== 'choice') return { decision: 'ineligible', reason: 'not_choice' };
    if (item.outOfWindow) return { decision: 'out_of_window', reason: 'window_exit' };
    if (item.courseConflict || !positiveId(String(item.courseId ?? ''))) return { decision: 'conflict', reason: 'course_conflict' };
    if (item.dateConflict) return { decision: 'conflict', reason: 'date_conflict' };
    if (item.retired) return { decision: 'retired_skip', reason: 'retired' };
    if (pause?.active) return { decision: 'paused_429', reason: pause.deferred ? 'deferred_pause' : 'active_pause' };
    const matchedRecord = record && choiceRecordMatchesIdentity(record, item, scope) ? record : null;
    const identityChanged = Boolean(record && !matchedRecord);
    const effectiveRecord = (fromIdentityHistory || bindingInvalidated) ? null : matchedRecord;

    const nowSec = Math.floor(now / 1000);
    const effOpen = !item.dateConflict ? (item.openAt ?? effectiveRecord?.dates?.openAt ?? null) : null;
    const effClose = !item.dateConflict ? (item.closeAt ?? effectiveRecord?.dates?.closeAt ?? null) : null;
    const beforeOpen = effOpen !== null && Math.floor(effOpen / 1000) > nowSec;
    const afterClose = effClose !== null && nowSec > Math.floor(effClose / 1000);

    if (mode === 'one') return { decision: 'check', reason: 'individual' };
    if (beforeOpen) return { decision: 'future_wait', reason: 'before_open' };
    if (mode === 'all') return { decision: 'check', reason: 'reverify_all' };

    if (identityChanged || fromIdentityHistory || bindingInvalidated) {
      return { decision: 'check', reason: bindingInvalidated && !identityChanged && !fromIdentityHistory ? 'binding_invalidated' : 'identity_changed' };
    }
    if (effectiveRecord?.attempt?.retryAt > now) return { decision: 'backoff', reason: 'item_backoff' };
    if (!effectiveRecord || !effectiveRecord.choice || effectiveRecord.attempt?.result === 'promoted_pending') {
      return { decision: 'check', reason: effectiveRecord?.attempt?.result === 'promoted_pending' ? 'promoted_revalidation' : 'never_checked' };
    }
    if (effectiveRecord.attempt.result === 'conflict') return { decision: 'conflict', reason: 'recorded_conflict' };
    if (effectiveRecord.attempt.result === 'failure' || effectiveRecord.attempt.result === 'unverified_identity') {
      return { decision: 'check', reason: 'retry_after_backoff' };
    }
    const ch = effectiveRecord.choice;
    const last = ch.lastObservedAt;
    const lastSec = Math.floor(last / 1000);
    if (effOpen !== null && lastSec < Math.floor(effOpen / 1000) && nowSec >= Math.floor(effOpen / 1000)) {
      return { decision: 'check', reason: 'crossed_open' };
    }
    if (effClose !== null && lastSec <= Math.floor(effClose / 1000) && afterClose) {
      return { decision: 'check', reason: 'crossed_close' };
    }
    if (!item.dateConflict && effectiveRecord.lastCheckedWindow &&
        (effectiveRecord.lastCheckedWindow.openAt !== (item.openAt ?? null) || effectiveRecord.lastCheckedWindow.closeAt !== (item.closeAt ?? null))) {
      return { decision: 'check', reason: 'window_changed' };
    }
    if (effectiveRecord.archivedCloseAt && effectiveRecord.archivedCloseAt !== effClose) {
      return { decision: 'check', reason: 'archive_invalidated' };
    }
    if (afterClose && effClose !== null && effectiveRecord.archivedCloseAt === effClose &&
        ch.editable !== 'updatable' && effectiveRecord.attempt.result === 'confirmed' && ch.lastObservedAt === effectiveRecord.attempt.observedAt &&
        lastSec > Math.floor(effClose / 1000)) {
      return now - last < CHOICE_ACADEMIC_LIMITS.closedArchiveTtl
        ? { decision: 'archive', reason: 'closed_archived' }
        : { decision: 'check', reason: 'archive_expired' };
    }
    const confirmedCurrent = ch.status === 'confirmed_current' && ch.currentParticipation === 'answered' &&
      effectiveRecord.attempt.result === 'confirmed' && ch.lastObservedAt === effectiveRecord.attempt.observedAt &&
      ['confirmed', 'partial'].includes(ch.provenance?.quality);
    let ttl;
    if (confirmedCurrent) {
      ttl = CHOICE_ACADEMIC_LIMITS.confirmedTtl;
    } else if (['restricted', 'full'].includes(ch.availability) || effectiveRecord.attempt.result === 'ambiguous' ||
        (ch.status === 'historical_only' && ch.availability !== 'available')) {
      ttl = CHOICE_ACADEMIC_LIMITS.restrictedOrAmbiguousTtl;
    } else {
      ttl = CHOICE_ACADEMIC_LIMITS.openPendingTtl;
    }
    return now - last >= ttl
      ? { decision: 'check', reason: 'ttl_expired' }
      : { decision: 'cache', reason: 'fresh' };
  }

  function interleaveByCourse(entries, courseSeq, innerCompare) {
    if (entries.length <= 1) return [...entries];
    const groups = new Map();
    for (const entry of entries) {
      const cid = String(entry.item.courseId ?? '0');
      if (!groups.has(cid)) groups.set(cid, []);
      groups.get(cid).push(entry);
    }
    for (const list of groups.values()) list.sort(innerCompare);
    const courseOrder = [...groups.entries()].sort((a, b) => {
      const seqA = courseSeq[a[0]] ?? 0, seqB = courseSeq[b[0]] ?? 0;
      if (seqA !== seqB) return seqA - seqB;
      return innerCompare(a[1][0], b[1][0]) || Number(a[0]) - Number(b[0]);
    });
    const out = [];
    let added = true;
    let turn = 0;
    while (added) {
      added = false;
      for (const [, list] of courseOrder) {
        if (turn < list.length) {
          out.push(list[turn]);
          added = true;
        }
      }
      turn++;
    }
    return out;
  }

  function choiceMonthsDeferredByClock(inspected, now) {
    const deferredMonths = inspected?.deferred?.months ?? {};
    return calendarMonths(now).some(({ key }) => Object.hasOwn(deferredMonths, key));
  }

  function choiceCoverageBlocksRound(inspected, now) {
    const receipts = inspected?.persisted?.months ?? inspected?.eligible?.months ?? {};
    return calendarMonths(now).some(({ key }) => (receipts[key]?.capacityOmitted ?? 0) > 0);
  }

  function computeChoiceReverifySummary(calendarItems, choiceStateInspected, now = Date.now(), { pause = null } = {}) {
    const eligSched = choiceStateInspected?.eligible?.scheduler ?? choiceStateInspected?.scheduler ?? emptyChoiceAcademicScheduler();
    const defSched = choiceStateInspected?.deferred?.scheduler ?? null;
    const rr = eligSched.reverifyRound ?? defSched?.reverifyRound ?? null;
    const roundDeferredClock = Boolean(!eligSched.reverifyRound && defSched?.reverifyRound);
    const coverageBlocked = choiceCoverageBlocksRound(choiceStateInspected, now);
    const eligibleTargets = [];
    const unresolvedTargets = new Set();
    const capacity = choiceAdmissionCapacity(choiceStateInspected, now, calendarItems || []);
    let deferredTargets = 0;
    for (const calItem of Array.isArray(calendarItems) ? calendarItems : []) {
      if (!calItem || calItem.mod !== 'choice' || calItem.outOfWindow || calItem.courseConflict) continue;
      const resolved = choiceAcademicAdmission(choiceStateInspected, calItem, now, capacity);
      if (resolved.decision !== 'admissible') {
        if (resolved.decision.startsWith('deferred_')) {
          deferredTargets++;
          unresolvedTargets.add(calItem.key);
        }
        continue;
      }
      unresolvedTargets.add(calItem.key);
      const dec = choiceVerificationDecision({
        item: calItem, record: resolved.record, mode: 'all', now,
        fromIdentityHistory: resolved.fromIdentityHistory,
        bindingInvalidated: resolved.bindingInvalidated
      });
      if (dec.decision === 'check') {
        eligibleTargets.push({ item: calItem, generation: resolved.currentGeneration ?? 1 });
      }
    }
    const monthsDeferred = choiceMonthsDeferredByClock(choiceStateInspected, now);
    if (!rr) {
      const completed = Boolean(eligSched.lastCompletedRound && !coverageBlocked);
      return {
        state: coverageBlocked ? 'deferred' : completed ? 'completed' : 'none',
        active: false,
        roundId: completed ? eligSched.lastCompletedRound.id : null,
        startedAt: null,
        completedAt: completed ? eligSched.lastCompletedRound.completedAt : null,
        ...(coverageBlocked ? { deferReason: 'calendar_capacity' } : {}),
        dispatchedCount: 0,
        acceptedCount: 0,
        attendedCount: 0,
        remainingCount: 0,
        failedCount: 0,
        rejectedCount: 0,
        deferredCount: deferredTargets,
        totalEligible: eligibleTargets.length,
        batchLimit: CHOICE_ACADEMIC_LIMITS.allLimit,
        completed
      };
    }
    const completedBindings = rr.completedBindings || {};
    let attendedCount = 0;
    let remainingCount = 0;
    const targetMap = new Map();
    for (const { item: calItem, generation } of eligibleTargets) {
      targetMap.set(calItem.key, { courseId: calItem.courseId, generation });
      if (bindingAttendedInRound(completedBindings, calItem.key, calItem.courseId, generation)) attendedCount++;
      else remainingCount++;
    }
    const persistedAttendedTotal = Object.keys(completedBindings).length;
    const effectiveAttended = eligibleTargets.length > 0 ? attendedCount : persistedAttendedTotal;
    const isUnattendedKey = k => {
      const info = targetMap.get(k);
      if (!info) return unresolvedTargets.has(k) && !Object.hasOwn(completedBindings, k);
      return !bindingAttendedInRound(completedBindings, k, info.courseId, info.generation);
    };
    const failedCount = (rr.failedKeys || []).filter(k => isUnattendedKey(k)).length;
    const rejectedCount = (rr.rejectedKeys || []).filter(k => isUnattendedKey(k)).length;
    const dispatchedCount = (rr.dispatchedKeys || []).length;
    const isPaused = Boolean(pause?.active) || rr.state === 'paused';
    const isDeferred = coverageBlocked || roundDeferredClock || deferredTargets > 0 || monthsDeferred || rr.state === 'deferred';
    const isCancelled = rr.state === 'cancelled';
    const state = isPaused ? 'paused'
      : isDeferred ? 'deferred'
      : isCancelled ? 'cancelled'
      : (failedCount > 0 || rejectedCount > 0) ? 'failed_pending'
      : remainingCount > 0 ? 'active'
      : 'active';
    return {
      state,
      active: true,
      roundId: rr.id,
      startedAt: rr.startedAt,
      completedAt: null,
      dispatchedCount,
      acceptedCount: effectiveAttended,
      attendedCount: effectiveAttended,
      remainingCount,
      failedCount,
      rejectedCount,
      deferredCount: deferredTargets + (isPaused ? remainingCount : 0),
      ...(coverageBlocked ? { deferReason: 'calendar_capacity' } : {}),
      totalEligible: eligibleTargets.length,
      batchLimit: CHOICE_ACADEMIC_LIMITS.allLimit,
      completed: false
    };
  }

  // Bounded fairness & anti-starvation scheduler for academic Choice (R1-06 / R2-07).
  // Guarantees:
  // - Preserves authorized budgets (normal:3, periodic:2, all:6, one:1, refresh:3).
  // - Round-robin course fairness within every priority band and in Reverify-all.
  // - Wait-age anti-starvation reserve: when limit >= 2 and any eligible item has waited >= starvationReserveCycles,
  //   reserves 1 slot for the most-aged item to prevent indefinite starvation under continuous Priority-1 arrivals.
  // - Explicit Reverify-all round continuation: attends only unattended (key, courseId, generation) bindings in an
  //   active round, preserving existing rounds across pauses, cancellations, clock rollbacks, and failures.
  function planChoiceChecks(calendarItems, choiceStateInspected, { mode = 'normal', now = Date.now(), pause = null, limit } = {}) {
    const modeDefaultLimit = mode === 'periodic' ? CHOICE_ACADEMIC_LIMITS.periodicLimit
      : mode === 'all' ? CHOICE_ACADEMIC_LIMITS.allLimit
      : mode === 'one' ? CHOICE_ACADEMIC_LIMITS.individualLimit
      : mode === 'refresh' ? CHOICE_ACADEMIC_LIMITS.refreshOrdinaryLimit
      : CHOICE_ACADEMIC_LIMITS.normalLimit;
    const effectiveLimit = Number.isInteger(limit) && limit >= 0 ? limit : modeDefaultLimit;
    const sched = choiceStateInspected?.eligible?.scheduler ?? choiceStateInspected?.scheduler ?? emptyChoiceAcademicScheduler();
    const courseSeq = sched.courseSeq || {};
    const deferredCycles = sched.deferredCycles || {};
    const decisions = new Map();
    const eligibleQueue = [];
    const capacity = choiceAdmissionCapacity(choiceStateInspected, now, calendarItems || []);
    const nowSec = Math.floor(now / 1000);
    let temporarilyBlockedCount = 0;
    let capacityBlockedCount = 0;
    const fitCapacity = queue => {
      let epochFree = capacity.free + capacity.evictable.length;
      let itemFree = capacity.itemFree;
      return queue.filter(entry => {
        if ((entry.needsEpoch && !epochFree) || (entry.needsItem && !itemFree)) {
          decisions.set(entry.item.key, { decision: 'deferred_capacity', reason: 'batch_capacity' });
          capacityBlockedCount++;
          temporarilyBlockedCount++;
          return false;
        }
        if (entry.needsEpoch) epochFree--;
        if (entry.needsItem) itemFree--;
        return true;
      });
    };

    for (const calItem of Array.isArray(calendarItems) ? calendarItems : []) {
      if (!calItem || calItem.mod !== 'choice') continue;
      const key = calItem.key;
      if (calItem.outOfWindow) {
        decisions.set(key, { decision: 'out_of_window', reason: 'window_exit' });
        continue;
      }
      const resolved = choiceAcademicAdmission(choiceStateInspected, calItem, now, capacity);
      if (resolved.decision !== 'admissible') {
        decisions.set(key, { decision: resolved.decision, reason: resolved.reason });
        if (resolved.decision.startsWith('deferred_')) temporarilyBlockedCount++;
        if (resolved.decision === 'deferred_capacity') capacityBlockedCount++;
        continue;
      }
      const record = resolved.record;
      const dec = choiceVerificationDecision({
        item: calItem, record, mode, now, pause,
        fromIdentityHistory: resolved.fromIdentityHistory,
        bindingInvalidated: resolved.bindingInvalidated
      });
      decisions.set(key, dec);
      if (dec.decision === 'paused_429') {
        temporarilyBlockedCount++;
        continue;
      }
      if (dec.decision !== 'check') continue;

      const effectiveRec = (resolved.fromIdentityHistory || resolved.bindingInvalidated) ? null : record;
      const effOpen = !calItem.dateConflict ? (calItem.openAt ?? effectiveRec?.dates?.openAt ?? null) : null;
      const effClose = !calItem.dateConflict ? (calItem.closeAt ?? effectiveRec?.dates?.closeAt ?? null) : null;
      const beforeOpen = effOpen !== null && Math.floor(effOpen / 1000) > nowSec;
      const afterClose = effClose !== null && nowSec > Math.floor(effClose / 1000);
      const lastObservedAt = effectiveRec?.choice?.lastObservedAt ?? 0;
      const confirmedCurrent = Boolean(
        effectiveRec?.choice && effectiveRec.attempt?.result === 'confirmed' &&
        effectiveRec.choice.status === 'confirmed_current' && effectiveRec.choice.currentParticipation === 'answered' &&
        effectiveRec.choice.lastObservedAt === effectiveRec.attempt.observedAt
      );
      const isCrossing = ['crossed_open', 'crossed_close', 'window_changed', 'archive_invalidated', 'identity_changed', 'binding_invalidated'].includes(dec.reason);

      let priority;
      let sortPrimary;
      if (!beforeOpen && !afterClose && !confirmedCurrent && !isCrossing) {
        priority = 1;
        sortPrimary = effClose !== null ? effClose : Number.MAX_SAFE_INTEGER;
      } else if (isCrossing) {
        priority = 2;
        sortPrimary = effClose ?? effOpen ?? Number.MAX_SAFE_INTEGER;
      } else if (afterClose && effClose !== null && now - effClose <= CHOICE_ACADEMIC_LIMITS.recentClosedWindow) {
        priority = 3;
        sortPrimary = -effClose;
      } else {
        priority = 4;
        sortPrimary = lastObservedAt;
      }
      eligibleQueue.push({
        item: calItem,
        record: effectiveRec,
        decision: dec,
        plannedGeneration: resolved.currentGeneration ?? 1,
        needsEpoch: resolved.needsEpoch,
        needsItem: resolved.needsItem,
        priority,
        sortPrimary,
        lastObservedAt,
        waitCycles: deferredCycles[key] ?? 0
      });
    }

    const innerCompare = (a, b) =>
      a.priority - b.priority ||
      a.sortPrimary - b.sortPrimary ||
      a.lastObservedAt - b.lastObservedAt ||
      Number(a.item.cmid) - Number(b.item.cmid) ||
      a.item.key.localeCompare(b.item.key, 'en');

    // «Comprobar todo» continúa la ronda por curso y conserva el avance tras pausas o bloqueos.
    let reverifyRoundPlan = null;
    if (mode === 'all') {
      const existingRound = sched.reverifyRound;
      const existingCompleted = existingRound?.completedBindings || {};
      const remainingFromExisting = existingRound
        ? eligibleQueue.filter(e => !bindingAttendedInRound(existingCompleted, e.item.key, e.item.courseId, e.plannedGeneration))
        : [];
      const coverageBlocked = choiceCoverageBlocksRound(choiceStateInspected, now);
      const pausedOrBlocked = Boolean(pause?.active) || temporarilyBlockedCount > 0 || coverageBlocked ||
        choiceMonthsDeferredByClock(choiceStateInspected, now);
      const isContinuation = Boolean(existingRound);
      const workingPool = isContinuation ? remainingFromExisting : eligibleQueue;
      const neverChecked = workingPool.filter(e => e.lastObservedAt === 0);
      const previouslyChecked = workingPool.filter(e => e.lastObservedAt > 0);
      const orderedPool = [
        ...interleaveByCourse(neverChecked, courseSeq, innerCompare),
        ...interleaveByCourse(previouslyChecked, courseSeq, (a, b) => a.lastObservedAt - b.lastObservedAt || innerCompare(a, b))
      ];
      const admissiblePool = fitCapacity(orderedPool);
      const selected = admissiblePool.slice(0, effectiveLimit);
      const deferredByBudget = admissiblePool.slice(effectiveLimit);
      const attendedBefore = isContinuation
        ? (eligibleQueue.length > 0 ? (eligibleQueue.length - remainingFromExisting.length) : Object.keys(existingCompleted).length)
        : 0;
      const startsRound = workingPool.length > 0 || temporarilyBlockedCount > 0 || coverageBlocked;
      reverifyRoundPlan = {
        active: startsRound || isContinuation,
        isContinuation,
        pausedOrBlocked: pausedOrBlocked || capacityBlockedCount > 0,
        temporarilyBlockedCount,
        capacityBlockedCount,
        coverageBlocked,
        roundId: existingRound?.id ?? (startsRound ? now : null),
        startedAt: existingRound?.startedAt ?? (startsRound ? now : null),
        totalEligible: eligibleQueue.length,
        attendedBefore,
        plannedThisBatch: selected.length,
        remainingAfterPlan: deferredByBudget.length,
        batchLimit: effectiveLimit
      };
      return {
        selected,
        deferredByBudget,
        decisions,
        limit: effectiveLimit,
        reverifyRound: reverifyRoundPlan
      };
    }

    // Normal / Periodic / Refresh / One: priority bands (1..4) with course round-robin inside each band,
    // plus wait-age anti-starvation reserve (1 slot when limit >= 2 and aged deferred candidates exist).
    const byPriority = [1, 2, 3, 4].flatMap(p =>
      interleaveByCourse(eligibleQueue.filter(e => e.priority === p), courseSeq, innerCompare)
    );

    let reserved = null;
    if (effectiveLimit >= 2 && eligibleQueue.length > effectiveLimit) {
      const aged = eligibleQueue
        .map(e => {
          const baseWaitRef = Math.max(e.lastObservedAt || 0, calendarTime(e.item.synced) ? e.item.synced : now);
          const implicitCycles = e.priority > 1 && now - baseWaitRef >= CHOICE_ACADEMIC_LIMITS.starvationReserveCycles * 60e3
            ? Math.min(1000, Math.floor((now - baseWaitRef) / 60e3))
            : 0;
          return { entry: e, effectiveWait: Math.max(e.waitCycles, implicitCycles) };
        })
        .filter(x => x.effectiveWait >= CHOICE_ACADEMIC_LIMITS.starvationReserveCycles)
        .sort((a, b) =>
          b.effectiveWait - a.effectiveWait ||
          (courseSeq[String(a.entry.item.courseId)] ?? 0) - (courseSeq[String(b.entry.item.courseId)] ?? 0) ||
          a.entry.lastObservedAt - b.entry.lastObservedAt ||
          Number(a.entry.item.cmid) - Number(b.entry.item.cmid) ||
          a.entry.item.key.localeCompare(b.entry.item.key, 'en')
        );
      if (aged.length > 0) reserved = aged[0].entry;
    }
    const ordered = reserved ? [reserved, ...byPriority.filter(entry => entry !== reserved)] : byPriority;
    const available = fitCapacity(ordered);
    const selected = available.slice(0, effectiveLimit);
    const selectedKeys = new Set(selected.map(entry => entry.item.key));
    const deferredByBudget = byPriority.filter(entry => !selectedKeys.has(entry.item.key) &&
      decisions.get(entry.item.key)?.decision === 'check');

    return {
      selected,
      deferredByBudget,
      decisions,
      limit: effectiveLimit,
      reverifyRound: null
    };
  }

  // Results are in invocation order. Transport use is independent of the last credited result.
  function reduceChoiceAttempts(attempts, inspected, roundId, { privateCandidate = false } = {}) {
    const dispatched = [];
    const succeeded = new Map();
    const failed = new Map();
    for (const attempt of attempts) {
      if (attempt.roundId !== roundId) continue;
      if (attempt.dispatched) dispatched.push(attempt);
      const { key, courseId, generation, epoch, disposition } = attempt;
      const currentEpoch = inspected.eligible.bindingEpochs[key];
      if (!epoch || !currentEpoch || currentEpoch.generation !== generation || currentEpoch.courseId !== courseId ||
          JSON.stringify(epoch) !== JSON.stringify(currentEpoch)) continue;
      const record = inspected.eligible.items[key];
      if (disposition === 'failed') {
        if (!succeeded.has(key)) failed.set(key, attempt);
        continue;
      }
      const canCredit = disposition === 'persisted' || disposition === 'shared' ||
        (privateCandidate && disposition === 'accepted');
      const evidenceCurrent = record && record.binding.courseId === courseId && record.binding.generation === generation &&
        record.attempt.courseConfirmed === true && ['confirmed', 'ambiguous'].includes(record.attempt.result);
      if (!canCredit || (disposition !== 'persisted' && !evidenceCurrent)) continue;
      succeeded.set(key, attempt);
      failed.delete(key);
    }
    return { dispatched, succeeded: [...succeeded.values()], failed: [...failed.values()] };
  }

  // Updates bounded scheduler metadata after a planned batch (R2-07).
  // NEVER destroys an existing valid reverifyRound when the current queue is empty due to pause, cancellation,
  // storage failure, clock rollback, or temporary ineligibility.
  function updateChoiceScheduler(rawState, {
    mode = 'normal',
    plan = null,
    calendarItems = [],
    dispatched = [],
    succeeded = [],
    failed = [],
    rejected = [],
    attempts = null,
    cancelled = false,
    paused = false,
    storageFailed = false,
    temporarilyIneligible = false
  } = {}, { origin, userId, now = Date.now() } = {}) {
    const inspected = inspectChoiceAcademicState(rawState, origin, userId, now);
    const state = inspected.persisted;
    if (inspected.unsupportedFutureSchema || inspected.overLimit || !inspected.userId) {
      return { state, changed: false, status: 'read_only' };
    }
    if (inspected.deferred.scheduler?.reverifyRound) {
      return { state, changed: false, status: 'deferred_clock' };
    }
    const prevSched = state.scheduler || emptyChoiceAcademicScheduler();
    let seq = prevSched.seq || 0;
    const courseSeq = { ...(prevSched.courseSeq || {}) };
    const deferredCycles = { ...(prevSched.deferredCycles || {}) };
    const monthRecoverySeq = { ...(prevSched.monthRecoverySeq || {}) };
    const activeCalMap = new Map();
    const admissions = new Map();
    const capacity = choiceAdmissionCapacity(inspected, now, calendarItems || []);
    for (const calItem of Array.isArray(calendarItems) ? calendarItems : []) {
      if (!calItem || calItem.mod !== 'choice') continue;
      const admission = choiceAcademicAdmission(inspected, calItem, now, capacity);
      if (admission.decision === 'ineligible') continue;
      activeCalMap.set(calItem.key, calItem);
      admissions.set(calItem.key, admission);
    }
    const hasDeferredCalendar = Object.keys(inspected.deferred.months).length > 0 ||
      Object.keys(inspected.deferred.items).length > 0 ||
      Object.keys(inspected.deferred.bindingEpochs).length > 0;
    // Prune stale deferredCycles keys ONLY when not under clock rollback / deferred months.
    if (!hasDeferredCalendar && !temporarilyIneligible) {
      for (const k of Object.keys(deferredCycles)) {
        if (!activeCalMap.has(k)) delete deferredCycles[k];
      }
    }

    if (attempts) {
      const roundId = mode === 'all' ? (prevSched.reverifyRound?.id ?? plan?.reverifyRound?.roundId ?? null) : null;
      ({ dispatched, succeeded, failed } = reduceChoiceAttempts(attempts, inspected, roundId, { privateCandidate: !storageFailed }));
    }
    const extractKey = item => typeof item === 'string' ? item : (item?.key ?? item?.item?.key);
    const dispatchedSet = new Set();
    for (const item of dispatched) {
      const k = extractKey(item);
      if (k && /^choice:[1-9]\d*$/.test(k)) dispatchedSet.add(k);
    }
    const succeededMap = new Map();
    for (const item of succeeded) {
      const k = item?.key ?? item?.item?.key;
      const calRef = activeCalMap.get(k);
      const cid = item?.courseId ?? item?.item?.courseId ?? calRef?.courseId;
      const resolvedGen = calRef ? (resolveChoiceAcademicRecord(inspected, calRef, now).currentGeneration ?? 1) : 1;
      const gen = Number.isSafeInteger(item?.generation) && item.generation >= 1 ? item.generation : resolvedGen;
      if (k && positiveId(String(cid ?? ''))) {
        succeededMap.set(k, { courseId: Number(cid), generation: gen });
        delete deferredCycles[k];
        seq++;
        courseSeq[String(cid)] = seq;
      }
    }
    const failedSet = new Set();
    for (const item of failed) {
      const k = extractKey(item);
      if (k && /^choice:[1-9]\d*$/.test(k)) {
        failedSet.add(k);
        dispatchedSet.add(k);
      }
    }
    const rejectedSet = new Set();
    for (const item of rejected) {
      const k = extractKey(item);
      if (k && /^choice:[1-9]\d*$/.test(k)) rejectedSet.add(k);
    }

    // Increment wait cycles ONLY for candidates actually deferred by budget in a non-paused, non-cancelled, non-deferred batch.
    if (plan && !paused && !cancelled && !storageFailed && !temporarilyIneligible && !hasDeferredCalendar && mode !== 'all' && mode !== 'one') {
      for (const entry of plan.deferredByBudget || []) {
        const k = entry?.item?.key;
        if (!k || succeededMap.has(k)) continue;
        deferredCycles[k] = Math.min((deferredCycles[k] ?? 0) + 1, 1000);
      }
      for (const [k, dec] of plan.decisions instanceof Map ? plan.decisions.entries() : []) {
        if (dec.decision !== 'check' && dec.decision !== 'paused_429' && dec.decision !== 'deferred_clock') delete deferredCycles[k];
      }
    }

    let reverifyRound = prevSched.reverifyRound ? {
      ...prevSched.reverifyRound,
      completedBindings: Object.fromEntries(
        Object.entries(prevSched.reverifyRound.completedBindings || {}).map(([k, v]) => [k, normalizeRoundBinding(v)]).filter(([, v]) => Boolean(v))
      ),
      dispatchedKeys: [...(prevSched.reverifyRound.dispatchedKeys || [])],
      failedKeys: [...(prevSched.reverifyRound.failedKeys || [])],
      rejectedKeys: [...(prevSched.reverifyRound.rejectedKeys || [])]
    } : null;
    let lastCompletedRound = prevSched.lastCompletedRound ? { ...prevSched.lastCompletedRound } : null;

    if (mode === 'all' && plan?.reverifyRound) {
      const rrPlan = plan.reverifyRound;
      const coverageBlocked = choiceCoverageBlocksRound(inspected, now);
      const effectiveTempBlocked = Boolean(
        temporarilyIneligible || storageFailed || choiceMonthsDeferredByClock(inspected, now) ||
        coverageBlocked || (rrPlan.temporarilyBlockedCount ?? 0) > 0 ||
        [...admissions.values()].some(admission => admission.decision.startsWith('deferred_'))
      );
      if (!reverifyRound && !rrPlan.isContinuation) {
        if (rrPlan.active || dispatchedSet.size > 0 || coverageBlocked) {
          const roundStart = rrPlan.startedAt ?? now;
          reverifyRound = {
            id: rrPlan.roundId ?? roundStart,
            startedAt: roundStart,
            updatedAt: Math.max(roundStart, now),
            state: paused ? 'paused' : cancelled ? 'cancelled' : effectiveTempBlocked ? 'deferred' : 'active',
            completedBindings: {},
            dispatchedKeys: [],
            failedKeys: [],
            rejectedKeys: [],
            totalAtStart: Math.max(rrPlan.totalEligible, dispatchedSet.size)
          };
        }
      }
      if (reverifyRound) {
        reverifyRound.updatedAt = Math.max(reverifyRound.updatedAt, now);
        const dispSet = new Set(reverifyRound.dispatchedKeys);
        const failSet = new Set(reverifyRound.failedKeys);
        const rejSet = new Set(reverifyRound.rejectedKeys);
        for (const k of dispatchedSet) dispSet.add(k);
        for (const [k, bind] of succeededMap.entries()) {
          reverifyRound.completedBindings[k] = bind;
          failSet.delete(k);
          rejSet.delete(k);
        }
        for (const k of failedSet) {
          if (!succeededMap.has(k)) failSet.add(k);
        }
        for (const k of rejectedSet) {
          if (!succeededMap.has(k)) rejSet.add(k);
        }
        reverifyRound.dispatchedKeys = [...dispSet].slice(0, CHOICE_ACADEMIC_LIMITS.maxItems);
        reverifyRound.failedKeys = [...failSet].slice(0, CHOICE_ACADEMIC_LIMITS.maxItems);
        reverifyRound.rejectedKeys = [...rejSet].slice(0, CHOICE_ACADEMIC_LIMITS.maxItems);

        // Determine current eligible targets (evaluating current calendar items + their exact generations).
        const allEligibleNow = [];
        for (const calItem of activeCalMap.values()) {
          const resolved = admissions.get(calItem.key);
          if (resolved.decision !== 'admissible') continue;
          const dec = choiceVerificationDecision({
            item: calItem, record: resolved.record, mode: 'all', now,
            fromIdentityHistory: resolved.fromIdentityHistory,
            bindingInvalidated: resolved.bindingInvalidated
          });
          if (dec.decision === 'check') {
            allEligibleNow.push({ item: calItem, generation: resolved.currentGeneration ?? 1 });
          }
        }
        const remainingNow = allEligibleNow.filter(({ item: ci, generation }) =>
          !bindingAttendedInRound(reverifyRound.completedBindings, ci.key, ci.courseId, generation)
        );
        const remainingFailed = reverifyRound.failedKeys.filter(k => {
          const ci = activeCalMap.get(k);
          if (!ci) return false;
          const gen = resolveChoiceAcademicRecord(inspected, ci, now).currentGeneration ?? 1;
          return !bindingAttendedInRound(reverifyRound.completedBindings, k, ci.courseId, gen);
        });
        const remainingRejected = reverifyRound.rejectedKeys.filter(k => {
          const ci = activeCalMap.get(k);
          if (!ci) return false;
          const gen = resolveChoiceAcademicRecord(inspected, ci, now).currentGeneration ?? 1;
          return !bindingAttendedInRound(reverifyRound.completedBindings, k, ci.courseId, gen);
        });

        reverifyRound.failedKeys = remainingFailed;
        reverifyRound.rejectedKeys = remainingRejected;

        // A round is completed ONLY when there is NO pause, NO cancellation, NO storage/clock deferral,
        // NO remaining eligible targets, and NO unresolved failures or rejections!
        const canFinish = !paused && !cancelled && !effectiveTempBlocked &&
          remainingNow.length === 0 &&
          remainingFailed.length === 0 && remainingRejected.length === 0;

        if (canFinish) {
          if (allEligibleNow.length > 0 || Object.keys(reverifyRound.completedBindings).length > 0 ||
              (rrPlan.isContinuation && reverifyRound.state === 'deferred' && reverifyRound.totalAtStart === 0)) {
            lastCompletedRound = { id: reverifyRound.id, completedAt: now, total: allEligibleNow.length };
          }
          reverifyRound = null;
        } else {
          reverifyRound.state = paused ? 'paused'
            : cancelled ? 'cancelled'
            : effectiveTempBlocked ? 'deferred'
            : (remainingFailed.length > 0 || remainingRejected.length > 0) ? 'failed_pending'
            : 'active';
        }
      }
    }

    const cleanedSched = cleanChoiceAcademicScheduler({
      seq,
      courseSeq,
      deferredCycles,
      monthRecoverySeq,
      reverifyRound,
      lastCompletedRound
    }, now).persisted;
    const changed = JSON.stringify(prevSched) !== JSON.stringify(cleanedSched);
    const nextState = changed ? { ...state, scheduler: cleanedSched } : state;
    return { state: nextState, changed, status: changed ? 'written' : 'unchanged', scheduler: cleanedSched };
  }

  globalThis.UGCore = { CONFIG, mods, item, empty, clean, needsCheck, selectorUpgrade, verificationDecision, allowsRequest, closeEvidence, identity, ERROR_LABELS, problem, retryAfter, recoveryWait, failureVisibility, safeDetails, failureRecord, cleanFailures, checkIdentity, recognizeFeedback, recognize, assertQuizSource, gradeText, readState, mergeMonth, completion, categories, titleLimit, presentation, matchesCategory, presentationList };
  Object.assign(globalThis.UGCore,{datePresets,dateRange,dateBounds,filterPresentationRows,termBoundary,termPresentation,calendarMonths,planRefresh,retiredAccessFailure,retiredRetryAt,visitTarget,liveVisits,sessionRecoverable,sessionManualRetry,explicitNegativeEvidence,bodyClassTokens,DISCOVERED_LIMITS,canonicalizeDiscoveredUrl,extractCourseCatalog,emptyDiscovered,cleanDiscovered,mergeDiscovered,projectDiscovered});
  Object.assign(globalThis.UGCore,{emptyDiscoveredEvidence,discoveredBinding,sameDiscoveredBinding,discoveredDestination,
    discoveredViewDates,discoveredFacts,inspectDiscoveredEvidence,cleanDiscoveredEvidence,projectDiscoveredEvidence,mergeDiscoveredEvidence,mergeDiscoveredPause});
  Object.assign(globalThis.UGCore,{canonicalizeChoiceUrl,validateChoiceTransport,recognizeChoice,reconcileChoiceParticipation,discoveredMods});
  Object.assign(globalThis.UGCore,{CHOICE_ACADEMIC_LIMITS,cleanChoiceAcademicPolicy,emptyChoiceAcademicState,parseChoiceCalendarEvent,
    classifyCalendarMonthResponse,extractOrdinaryCalendarEvents,analyzeOrdinaryCalendarMonthResponse,planOrdinaryMonthMerge,compactOrdinaryCalendarHistory,analyzeChoiceCalendarMonthResponse,assessChoiceCalendarMonth,recordChoiceMonthDispatch,selectChoiceRecoveryMonths,choiceRecordMatchesIdentity,resolveChoiceAcademicRecord,
    inspectChoiceAcademicState,cleanChoiceAcademicState,mergeChoiceCalendarMonth,consolidateChoiceCalendar,
    promoteComplementaryChoice,mergeChoiceAcademicObservation,mergeChoiceAcademicPause,projectChoiceAcademicRecord,
    choiceAcademicAdmission,choiceVerificationDecision,planChoiceChecks,updateChoiceScheduler,reduceChoiceAttempts,computeChoiceReverifySummary});
  if(typeof module !== 'undefined') module.exports = globalThis.UGCore;
})();
