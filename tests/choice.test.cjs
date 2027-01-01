'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const origin = 'https://choice-fixture.ug.edu.ec';
const otherOrigin = 'https://otro-fixture.ug.edu.ec';
const bindingA = { origin, userId: '42', mod: 'choice', cmid: '501', courseId: 12 };
const bindingNoCourse = { origin, userId: '42', mod: 'choice', cmid: '501' };
const bindingOtherUser = { origin, userId: '99', mod: 'choice', cmid: '501', courseId: 12 };
const bindingOtherCmid = { origin, userId: '42', mod: 'choice', cmid: '502', courseId: 12 };
const bindingOtherCourse = { origin, userId: '42', mod: 'choice', cmid: '501', courseId: 13 };
const bindingOtherOrigin = { origin: otherOrigin, userId: '42', mod: 'choice', cmid: '501', courseId: 12 };

const makeObs = ({
  participation = 'unknown',
  availability = 'unknown',
  editable = 'unknown',
  quality = 'ambiguous',
  viewConfirmed = true,
  cmidConfirmed = true,
  originConfirmed = true,
  originSource = 'transport',
  courseConfirmed = true,
  identity = bindingA,
  participationSource = 'none',
  availabilitySource = 'none',
  signals
} = {}) => {
  const defaultSignals = signals ?? (
    participationSource === 'yourselection_and_delchoice_form' ? ['yourselection', 'delchoice_form']
      : participationSource === 'yourselection' ? ['yourselection']
      : participationSource === 'delchoice_form' ? ['delchoice_form']
      : []
  );
  return {
    participation,
    availability,
    editable,
    dates: undefined,
    evidence: {
      quality,
      provenance: {
        viewConfirmed,
        cmidConfirmed,
        originConfirmed,
        originSource,
        courseConfirmed,
        identity,
        participationSource,
        availabilitySource,
        datesSource: 'none',
        openAtSource: 'none',
        closeAtSource: 'none'
      },
      signals: defaultSignals,
      reason: 'synthetic'
    }
  };
};

test('P3-B1: allowsRequest admite únicamente GET canónico a /mod/choice/view.php y rechaza escritura, parámetros extra y fragmento vacío #', () => {
  assert.equal(C.allowsRequest(`${origin}/mod/choice/view.php?id=1`, {}, origin), true);
  assert.equal(C.allowsRequest(`${origin}/mod/choice/view.php?id=98765`, { method: 'GET' }, origin), true);
  assert.equal(C.allowsRequest(`${origin}/mod/choice/view.php?id=9007199254740991`, {}, origin), true);

  const rejected = [
    [`${origin}/mod/choice/view.php?id=1`, { method: 'POST' }],
    [`${origin}/mod/choice/view.php?id=1`, { method: 'POST', body: 'action=makechoice&answer=2' }],
    [`${origin}/mod/choice/view.php?id=1`, { method: 'PUT' }],
    [`${origin}/mod/choice/view.php?id=1`, { method: 'DELETE' }],
    [`${origin}/mod/choice/view.php?id=1`, { method: 'GET', body: 'x=1' }],
    [`${origin}/mod/choice/view.php?id=1&action=delchoice&sesskey=abc123`, {}],
    [`${origin}/mod/choice/view.php?id=1&action=delchoice`, {}],
    [`${origin}/mod/choice/view.php?id=1&sesskey=abc123`, {}],
    [`${origin}/mod/choice/view.php?id=1&answer=2`, {}],
    [`${origin}/mod/choice/view.php?id=1&forceview=1`, {}],
    [`${origin}/mod/choice/view.php?id=1&id=2`, {}],
    [`${origin}/mod/choice/view.php?id=0`, {}],
    [`${origin}/mod/choice/view.php?id=-3`, {}],
    [`${origin}/mod/choice/view.php?id=01`, {}],
    [`${origin}/mod/choice/view.php?id=abc`, {}],
    [`${origin}/mod/choice/view.php?id=9007199254740992`, {}],
    [`${origin}/mod/choice/view.php`, {}],
    [`${origin}/mod/choice/view.php?id=1#`, {}],
    [`${origin}/mod/choice/view.php?id=1#yourselection`, {}],
    [`${origin}/mod/choice/report.php?id=1`, {}],
    [`${origin}/mod/choicegroup/view.php?id=1`, {}],
    [`https://otro.ug.edu.ec/mod/choice/view.php?id=1`, {}],
    [`https://user:pass@choice-fixture.ug.edu.ec/mod/choice/view.php?id=1`, {}]
  ];
  for (const [url, options] of rejected) {
    assert.equal(C.allowsRequest(url, options, origin), false, `Debe rechazar ${options.method || 'GET'} ${url}`);
  }
});

test('P3-B1: canonicalizeChoiceUrl normaliza forceview=1 y rechaza rutas no canónicas, fragmento vacío o de escritura', () => {
  assert.deepEqual(C.canonicalizeChoiceUrl('/mod/choice/view.php?id=42', origin), {
    mod: 'choice', cmid: '42', key: 'choice:42', url: `${origin}/mod/choice/view.php?id=42`
  });
  assert.deepEqual(C.canonicalizeChoiceUrl('/mod/choice/view.php?id=42&forceview=1', origin), {
    mod: 'choice', cmid: '42', key: 'choice:42', url: `${origin}/mod/choice/view.php?id=42`
  });
  assert.deepEqual(C.canonicalizeChoiceUrl(`${origin}/mod/choice/view.php?forceview=1&id=42`, origin), {
    mod: 'choice', cmid: '42', key: 'choice:42', url: `${origin}/mod/choice/view.php?id=42`
  });

  const invalid = [
    '',
    '   ',
    null,
    42,
    '/mod/choice/view.php?id=0',
    '/mod/choice/view.php?id=042',
    '/mod/choice/view.php?id=9007199254740992',
    '/mod/choice/view.php?id=42&action=delchoice&sesskey=abc',
    '/mod/choice/view.php?id=42&action=delchoice',
    '/mod/choice/view.php?id=42&sesskey=abc',
    '/mod/choice/view.php?id=42&answer=3',
    '/mod/choice/view.php?id=42&forceview=0',
    '/mod/choice/view.php?id=42&forceview=1&forceview=1',
    '/mod/choice/view.php?id=42&id=42',
    '/mod/choice/view.php?id=42#',
    '/mod/choice/view.php?id=42#top',
    '/mod/choice/view.php?id=42%20',
    '/mod/choice/report.php?id=42',
    '/mod/choicegroup/view.php?id=42',
    '/mod/assign/view.php?id=42',
    'https://otro.ug.edu.ec/mod/choice/view.php?id=42'
  ];
  for (const raw of invalid) {
    assert.equal(C.canonicalizeChoiceUrl(raw, origin), null, `Debe rechazar ${String(raw)}`);
  }
  assert.equal(C.canonicalizeChoiceUrl('/mod/choice/view.php?id=42', 'javascript:alert(1)'), null);
});

test('P3-B2: Choice entra en el catálogo complementario pero permanece fuera del calendario activo y verificación automática', () => {
  assert.equal(Object.hasOwn(C.mods, 'choice'), false);
  assert.deepEqual(C.presentation().activityTypes, ['assign', 'quiz', 'forum', 'feedback']);
  const nowSec = Math.floor(Date.now() / 1000);
  const choiceEv = {
    id: 7001,
    modulename: 'choice',
    eventtype: 'close',
    instance: 42,
    timestart: nowSec + 3600,
    timesort: nowSec + 3600,
    name: 'Consulta sintética',
    url: `${origin}/mod/choice/view.php?id=42`,
    course: { id: 10, fullname: 'Curso sintético' }
  };
  assert.equal(C.item(choiceEv, origin), null);
  assert.deepEqual(C.canonicalizeDiscoveredUrl('/mod/choice/view.php?id=42&forceview=1', origin), {
    mod: 'choice', cmid: '42', key: 'choice:42', url: `${origin}/mod/choice/view.php?id=42`
  });
  assert.equal(C.canonicalizeDiscoveredUrl('/mod/choice/view.php?id=42&action=delchoice&sesskey=abc', origin), null);
  assert.equal(C.visitTarget(`${origin}/mod/choice/view.php?id=42`, origin), null);
  assert.equal(C.verificationDecision({ item: { mod: 'choice', cmid: '42', synced: Date.now() }, mode: 'normal' }), 'manual');
  assert.equal(C.explicitNegativeEvidence({ mod: 'choice', cmid: '42' }, { done: false, source: 'moodle', t: Date.now() }), false);
});

test('P3-B1-R2: reconcileChoiceParticipation encadena directamente su salida en secuencias largas y preserva confirmaciones parciales legítimas', () => {
  const t1 = 1_790_000_000_000;
  const t2 = t1 + 60_000;
  const t3 = t2 + 60_000;
  const t4 = t3 + 60_000;
  const t5 = t4 + 60_000;
  const t6 = t5 + 60_000;
  const t7 = t6 + 60_000;

  const obsAnswered = makeObs({
    participation: 'answered',
    availability: 'available',
    editable: 'updatable',
    quality: 'confirmed',
    participationSource: 'delchoice_form',
    availabilitySource: 'choice_form'
  });
  const obsClosed = makeObs({ availability: 'closed', quality: 'partial', availabilitySource: 'header_dates' });
  const obsAmbiguous = makeObs({ availability: 'unknown', quality: 'ambiguous' });
  const obsReopenedClean = makeObs({ availability: 'available', quality: 'partial', availabilitySource: 'choice_form' });
  const obsPartialLegit = makeObs({
    participation: 'answered',
    availability: 'unknown',
    editable: 'unknown',
    quality: 'partial',
    participationSource: 'yourselection',
    signals: ['view_dates', 'availability_conflict', 'edit_conflict', 'yourselection']
  });
  const obsAnsweredLocked = makeObs({
    participation: 'answered',
    availability: 'closed',
    editable: 'locked',
    quality: 'confirmed',
    participationSource: 'yourselection',
    availabilitySource: 'header_dates'
  });

  // Paso 1: Confirmación inicial
  const s1 = C.reconcileChoiceParticipation(null, obsAnswered, { now: t1, binding: bindingA });
  assert.deepEqual(s1, {
    schema: 1,
    binding: bindingA,
    status: 'confirmed_current',
    currentParticipation: 'answered',
    currentConfirmedAt: t1,
    lastConfirmedParticipation: 'answered',
    lastConfirmedAt: t1,
    lastObservedAt: t1,
    historyRetention: 'current',
    lastOutcome: 'confirmed',
    accepted: true
  });
  assert.equal('done' in s1, false);
  assert.equal('canCarryForward' in s1, false);

  // Paso 2 (s1 -> s2): cerrada sin evidencia individual -> histórico preservado
  const s2 = C.reconcileChoiceParticipation(s1, obsClosed, { now: t2, binding: bindingA });
  assert.deepEqual(s2, {
    schema: 1,
    binding: bindingA,
    status: 'historical_only',
    currentParticipation: 'unknown',
    currentConfirmedAt: null,
    lastConfirmedParticipation: 'answered',
    lastConfirmedAt: t1,
    lastObservedAt: t2,
    historyRetention: 'historical_preserved',
    lastOutcome: 'inconclusive',
    accepted: true
  });

  // Paso 3 (s2 -> s3): segunda lectura inconclusa mantiene lastConfirmedAt = t1
  const s3 = C.reconcileChoiceParticipation(s2, obsAmbiguous, { now: t3, binding: bindingA });
  assert.equal(s3.status, 'historical_only');
  assert.equal(s3.lastConfirmedAt, t1);
  assert.equal(s3.lastObservedAt, t3);

  // Paso 4 (s3 -> s4): reaparece formulario limpio -> unconfirmed_reopened
  const s4 = C.reconcileChoiceParticipation(s3, obsReopenedClean, { now: t4, binding: bindingA });
  assert.equal(s4.status, 'unconfirmed_reopened');
  assert.equal(s4.currentParticipation, 'unknown');
  assert.equal(s4.lastConfirmedAt, t1);
  assert.equal(s4.historyRetention, 'historical_unconfirmed_reopened');

  // Paso 5 (s4 -> s5): lectura ambigua posterior mantiene historyRetention = historical_unconfirmed_reopened
  const s5 = C.reconcileChoiceParticipation(s4, obsAmbiguous, { now: t5, binding: bindingA });
  assert.equal(s5.status, 'historical_only');
  assert.equal(s5.historyRetention, 'historical_unconfirmed_reopened');
  assert.equal(s5.lastConfirmedAt, t1);

  // Paso 6 (s5 -> s6): evidencia positiva parcial legítima (conflicto solo de disponibilidad/edición) se acepta como vigente
  const s6 = C.reconcileChoiceParticipation(s5, obsPartialLegit, { now: t6, binding: bindingA });
  assert.equal(s6.status, 'confirmed_current');
  assert.equal(s6.currentParticipation, 'answered');
  assert.equal(s6.currentConfirmedAt, t6);
  assert.equal(s6.lastConfirmedAt, t6);
  assert.equal(s6.accepted, true);

  // Paso 7 (s6 -> s7): confirmación completa posterior actualiza marca a t7
  const s7 = C.reconcileChoiceParticipation(s6, obsAnsweredLocked, { now: t7, binding: bindingA });
  assert.equal(s7.status, 'confirmed_current');
  assert.equal(s7.currentConfirmedAt, t7);
  assert.equal(s7.lastConfirmedAt, t7);
});

test('P3-B1-R2 (R2-01): exige vínculo explícito, identidad verificada de la observación, curso confirmado y quality/señales válidas', () => {
  const t1 = 1_790_000_000_000;
  const t2 = t1 + 60_000;
  const obsA = makeObs({
    participation: 'answered',
    availability: 'available',
    editable: 'updatable',
    quality: 'confirmed',
    participationSource: 'delchoice_form',
    availabilitySource: 'choice_form'
  });
  const s1 = C.reconcileChoiceParticipation(null, obsA, { now: t1, binding: bindingA });
  assert.equal(s1.accepted, true);

  // 1. Vínculo omitido en llamada inicial o encadenada (jamás reconstruye desde previous.binding)
  const noBindInit = C.reconcileChoiceParticipation(null, obsA, t1);
  assert.equal(noBindInit.status, 'incompatible_identity');
  assert.equal(noBindInit.accepted, false);
  assert.equal(noBindInit.binding, null);

  const noBindChain = C.reconcileChoiceParticipation(s1, obsA, { now: t2 });
  assert.equal(noBindChain.status, 'incompatible_identity');
  assert.equal(noBindChain.accepted, false);
  assert.equal(noBindChain.lastConfirmedAt, null);

  // 2. Observación perteneciente a otra actividad, cuenta, curso u origen (aun si caller pasa bindingA)
  for (const foreignId of [bindingOtherUser, bindingOtherCmid, bindingOtherCourse, bindingOtherOrigin, { ...bindingA, mod: 'assign' }, null]) {
    const obsForeign = makeObs({
      participation: 'answered',
      availability: 'available',
      quality: 'confirmed',
      participationSource: 'yourselection',
      identity: foreignId
    });
    const res = C.reconcileChoiceParticipation(s1, obsForeign, { now: t2, binding: bindingA });
    assert.equal(res.status, 'incompatible_identity');
    assert.equal(res.accepted, false);
    assert.equal(res.lastConfirmedAt, t1);
    assert.equal(res.lastObservedAt, t1);
  }

  // 3. previous de otra cuenta/actividad nunca expone su historial en el rechazo
  for (const otherBind of [bindingOtherUser, bindingOtherCmid, bindingOtherCourse, bindingOtherOrigin]) {
    const res = C.reconcileChoiceParticipation(s1, makeObs({ identity: otherBind, participation: 'answered', quality: 'confirmed', participationSource: 'yourselection' }), { now: t2, binding: otherBind });
    assert.equal(res.status, 'incompatible_identity');
    assert.equal(res.accepted, false);
    assert.equal(res.lastConfirmedParticipation, null);
    assert.equal(res.lastConfirmedAt, null);
  }

  // 4. Curso malformado o sin confirmar (null) cuando el vínculo exige courseId
  for (const badCourse of ['yes', 123, undefined, null, false]) {
    const obsBadCourse = makeObs({
      participation: 'answered',
      availability: 'available',
      quality: 'confirmed',
      participationSource: 'yourselection'
    });
    obsBadCourse.evidence.provenance.courseConfirmed = badCourse;
    const res = C.reconcileChoiceParticipation(null, obsBadCourse, { now: t1, binding: bindingA });
    assert.equal(res.status, 'incompatible_identity', `Debe rechazar courseConfirmed=${String(badCourse)}`);
    assert.equal(res.accepted, false);
  }

  // 4b. Si el vínculo NO exige curso, courseConfirmed: null con identity sin courseId SÍ es válido
  const obsNoCourse = makeObs({
    participation: 'answered',
    availability: 'closed',
    quality: 'confirmed',
    courseConfirmed: null,
    identity: bindingNoCourse,
    participationSource: 'yourselection'
  });
  const okNoCourse = C.reconcileChoiceParticipation(null, obsNoCourse, { now: t1, binding: bindingNoCourse });
  assert.equal(okNoCourse.status, 'confirmed_current');
  assert.equal(okNoCourse.accepted, true);

  // 5. Observación positiva sin quality, con quality ambiguous, sin señal de respaldo o con señal de conflicto de selección
  const obsNoQuality = makeObs({ participation: 'answered', quality: 'confirmed', participationSource: 'yourselection' });
  delete obsNoQuality.evidence.quality;
  assert.equal(C.reconcileChoiceParticipation(null, obsNoQuality, { now: t1, binding: bindingA }).accepted, false);

  const obsAmbigPos = makeObs({ participation: 'answered', quality: 'ambiguous', participationSource: 'yourselection' });
  assert.equal(C.reconcileChoiceParticipation(null, obsAmbigPos, { now: t1, binding: bindingA }).accepted, false);

  const obsNoSignal = makeObs({ participation: 'answered', quality: 'confirmed', participationSource: 'yourselection', signals: [] });
  assert.equal(C.reconcileChoiceParticipation(null, obsNoSignal, { now: t1, binding: bindingA }).accepted, false);

  const obsCompromisedSel = makeObs({ participation: 'answered', quality: 'partial', participationSource: 'yourselection', signals: ['yourselection', 'selection_ambiguous'] });
  assert.equal(C.reconcileChoiceParticipation(null, obsCompromisedSel, { now: t1, binding: bindingA }).accepted, false);

  const obsForgedAnswered = makeObs({ participation: 'answered', quality: 'confirmed', participationSource: 'none', signals: [] });
  assert.equal(C.reconcileChoiceParticipation(null, obsForgedAnswered, { now: t1, binding: bindingA }).accepted, false);

  // 6. R3-01: Observación sin origen acreditado (originConfirmed !== true o originSource === 'unverified') rechazada conservando historial
  const obsUnverifiedOrigin = makeObs({ participation: 'answered', quality: 'confirmed', participationSource: 'yourselection', originConfirmed: false, originSource: 'unverified' });
  const resUnverified = C.reconcileChoiceParticipation(s1, obsUnverifiedOrigin, { now: t2, binding: bindingA });
  assert.equal(resUnverified.status, 'incompatible_identity');
  assert.equal(resUnverified.accepted, false);
  assert.equal(resUnverified.lastConfirmedAt, t1);
  assert.equal(resUnverified.lastObservedAt, t1);

  const obsBadOriginSource = makeObs({ participation: 'answered', quality: 'confirmed', participationSource: 'yourselection', originConfirmed: true, originSource: 'unverified' });
  assert.equal(C.reconcileChoiceParticipation(s1, obsBadOriginSource, { now: t2, binding: bindingA }).accepted, false);
});

test('P3-B1-R2 (R2-02): orden temporal estricto, idempotencia y rechazo de contradicciones en el mismo milisegundo', () => {
  const t1 = 1_790_000_000_000;
  const t2 = t1 + 120_000;
  const obsAnswered = makeObs({
    participation: 'answered',
    availability: 'available',
    editable: 'updatable',
    quality: 'confirmed',
    participationSource: 'delchoice_form',
    availabilitySource: 'choice_form'
  });
  const obsClean = makeObs({ availability: 'available', quality: 'partial', availabilitySource: 'choice_form' });
  const obsClosed = makeObs({ availability: 'closed', quality: 'partial', availabilitySource: 'header_dates' });

  const s1 = C.reconcileChoiceParticipation(null, obsAnswered, { now: t1, binding: bindingA });

  // Mismo milisegundo con resultado idéntico -> idempotente (accepted: true)
  const sameIdem = C.reconcileChoiceParticipation(s1, obsAnswered, { now: t1, binding: bindingA });
  assert.deepEqual(sameIdem, s1);

  // Mismo milisegundo con resultado contradictorio -> rechazado (stale_observation, accepted: false) sin sobrescribir
  const sameConflict = C.reconcileChoiceParticipation(s1, obsClean, { now: t1, binding: bindingA });
  assert.equal(sameConflict.status, 'stale_observation');
  assert.equal(sameConflict.accepted, false);
  assert.equal(sameConflict.lastConfirmedAt, t1);
  assert.equal(sameConflict.lastObservedAt, t1);
  assert.equal(sameConflict.lastOutcome, 'confirmed');

  // Reintento en el mismo ms sobre un rechazo (accepted: false) tampoco re-confirma
  const retryRejectedSameMs = C.reconcileChoiceParticipation(sameConflict, obsAnswered, { now: t1, binding: bindingA });
  assert.equal(retryRejectedSameMs.status, 'stale_observation');
  assert.equal(retryRejectedSameMs.accepted, false);

  // Mismo ms contradictorio desde unconfirmed_reopened hacia confirmed -> rechazado
  const s2 = C.reconcileChoiceParticipation(s1, obsClean, { now: t2, binding: bindingA });
  assert.equal(s2.status, 'unconfirmed_reopened');
  const reverseSameMs = C.reconcileChoiceParticipation(s2, obsAnswered, { now: t2, binding: bindingA });
  assert.equal(reverseSameMs.status, 'stale_observation');
  assert.equal(reverseSameMs.accepted, false);
  assert.equal(reverseSameMs.lastConfirmedAt, t1);

  // Relojes inválidos, futuro, retroceso y observación obsoleta
  for (const badNow of [NaN, 0, -100, Infinity, '1790000000000', 8_640_000_000_001, 1.5]) {
    const res = C.reconcileChoiceParticipation(s1, obsAnswered, { now: badNow, binding: bindingA });
    assert.equal(res.status, 'rejected_clock');
    assert.equal(res.accepted, false);
    assert.equal(res.lastConfirmedAt, t1);
    assert.equal(res.lastObservedAt, t1);
  }
  const futureObs = C.reconcileChoiceParticipation(s1, obsAnswered, { now: t2, observedAt: t2 + 1, binding: bindingA });
  assert.equal(futureObs.status, 'rejected_clock');
  assert.equal(futureObs.accepted, false);

  const rollback = C.reconcileChoiceParticipation(s1, obsClosed, { now: t1 - 5000, binding: bindingA });
  assert.equal(rollback.status, 'stale_observation');
  assert.equal(rollback.accepted, false);
  assert.equal(rollback.lastConfirmedAt, t1);

  const stale = C.reconcileChoiceParticipation(s1, obsClosed, { now: t2, observedAt: t1 - 1, binding: bindingA });
  assert.equal(stale.status, 'stale_observation');
  assert.equal(stale.accepted, false);
  assert.equal(stale.lastConfirmedAt, t1);

  // Encadenamiento posterior estrictamente mayor (t2 > t1) conserva historial válido
  const afterRollback = C.reconcileChoiceParticipation(rollback, obsClosed, { now: t2, binding: bindingA });
  assert.equal(afterRollback.status, 'historical_only');
  assert.equal(afterRollback.accepted, true);
  assert.equal(afterRollback.lastConfirmedAt, t1);
  assert.equal(afterRollback.lastObservedAt, t2);
});

test('P3-B2: validateChoiceTransport exige URL canónica exacta de Choice y rechaza otros módulos, orígenes, espacios y redirecciones', () => {
  assert.deepEqual(
    C.validateChoiceTransport({ url: `${origin}/mod/choice/view.php?id=501`, redirected: false, origin }, origin, '501'),
    { origin, url: `${origin}/mod/choice/view.php?id=501` }
  );
  const badTransports = [
    null,
    undefined,
    [],
    { url: `${origin}/mod/choice/view.php?id=501`, redirected: true },
    { url: `${origin}/mod/choice/view.php?id=501`, redirected: 'false' },
    { url: `${origin}/mod/assign/view.php?id=501`, redirected: false },
    { url: `${origin}/mod/quiz/view.php?id=501`, redirected: false },
    { url: `${origin}/mod/feedback/view.php?id=501`, redirected: false },
    { url: `${origin}/mod/choice/view.php?id=502`, redirected: false },
    { url: `${otherOrigin}/mod/choice/view.php?id=501`, redirected: false },
    { url: `${origin}/mod/choice/view.php?id=501&forceview=1`, redirected: false },
    { url: `${origin}/mod/choice/view.php?id=501 `, redirected: false },
    { url: ` ${origin}/mod/choice/view.php?id=501`, redirected: false },
    { url: `${origin}/mod/choice/view.php?id=501\n`, redirected: false },
    { url: `${origin}/mod/choice/view.php?id=501#`, redirected: false },
    { url: `${origin}/mod/choice/view.php?id=501`, redirected: false, origin: otherOrigin }
  ];
  for (const bad of badTransports) {
    assert.equal(C.validateChoiceTransport(bad, origin, '501'), null, `Debe rechazar ${JSON.stringify(bad)}`);
  }
});

test('P3-B2: descubrimiento y proyección distinguen Choice de Feedback incluso con título «Encuesta»', () => {
  const now = 1_790_000_000_000;
  const merged = C.mergeDiscovered(undefined, [
    { mod: 'choice', cmid: '501', url: `${origin}/mod/choice/view.php?id=501&forceview=1`, name: 'Encuesta de horario', courseId: 12, courseConfirmed: false, source: 'jump' },
    { mod: 'feedback', cmid: '502', url: `${origin}/mod/feedback/view.php?id=502`, name: 'Encuesta docente', courseId: 12, courseConfirmed: false, source: 'jump' },
    { mod: 'choice', cmid: '503', url: `${origin}/mod/choice/view.php?id=503`, name: '   ', courseId: 12, courseConfirmed: false, source: 'jump' }
  ], { origin, now });
  assert.equal(merged.changed, true);
  assert.equal(merged.added, 3);
  assert.equal(merged.state.items['choice:501'].mod, 'choice');
  assert.equal(merged.state.items['choice:501'].url, `${origin}/mod/choice/view.php?id=501`);
  assert.equal(merged.state.items['choice:503'].name, 'Consulta');

  const courseNames = new Map([[12, 'Ingeniería de Software']]);
  const all = C.projectDiscovered(merged.state, { origin, courseNames, now });
  assert.deepEqual(all.items.map(i => i.key).sort(), ['choice:501', 'choice:503', 'feedback:502']);

  const onlyFeedback = C.projectDiscovered(merged.state, { origin, courseNames, activityTypes: ['feedback'], now });
  assert.deepEqual(onlyFeedback.items.map(i => i.key), ['feedback:502']);

  const onlyChoice = C.projectDiscovered(merged.state, { origin, courseNames, activityTypes: ['choice'], now });
  assert.deepEqual(onlyChoice.items.map(i => i.key).sort(), ['choice:501', 'choice:503']);

  // Precedencia del calendario: una clave en knownCalendarKeys se oculta de la proyección complementaria.
  const promoted = C.projectDiscovered(merged.state, { origin, courseNames, knownCalendarKeys: new Set(['choice:501']), now });
  assert.equal(promoted.items.some(i => i.key === 'choice:501'), false);
});

test('P3-B2: persistencia complementaria de Choice encadena reconciliación, preserva histórico, rechaza accepted:false y coexiste con P2.1', () => {
  const t0 = 1_790_000_000_000;
  const t1 = t0 + 10_000;
  const t2 = t1 + 60_000;
  const t3 = t2 + 60_000;
  const t4 = t3 + 60_000;
  const t5 = t4 + 60_000;
  const t6 = t5 + 60_000;
  const t7 = t6 + 60_000;

  const p21Bind = C.discoveredBinding({ mod: 'assign', cmid: '10', url: `${origin}/mod/assign/view.php?id=10`, courseId: 12, discoveredAt: t0 }, origin, t1);
  const choiceDiscBind = C.discoveredBinding({ mod: 'choice', cmid: '501', url: `${origin}/mod/choice/view.php?id=501`, courseId: 12, discoveredAt: t0 }, origin, t1);

  // Estado previo P2.1 (assign) preservado intacto
  const baseP21 = C.mergeDiscoveredEvidence(undefined, p21Bind, { at: t1, observedAt: t1, result: 'confirmed', courseConfirmed: true }, { delivery: 'submitted' }, origin, t1).state;

  const openTs = t0 - 3600e3;
  const closeTs = t0 + 7200e3;
  const obsConfirmedEditable = {
    ...makeObs({
      participation: 'answered',
      availability: 'available',
      editable: 'updatable',
      quality: 'confirmed',
      participationSource: 'yourselection_and_delchoice_form',
      availabilitySource: 'choice_form'
    }),
    dates: { source: 'moodle_view', openAt: openTs, closeAt: closeTs }
  };
  obsConfirmedEditable.evidence.provenance.openAtSource = 'header_dates';
  obsConfirmedEditable.evidence.provenance.closeAtSource = 'header_dates';

  // 1. Confirmación inicial (editable)
  const r1 = C.mergeDiscoveredEvidence(baseP21, choiceDiscBind, { at: t1, observedAt: t1, result: 'confirmed', courseConfirmed: true }, undefined, origin, t1, { observation: obsConfirmedEditable, userId: '42' });
  assert.equal(r1.status, 'written');
  assert.equal(r1.changed, true);
  assert.deepEqual(r1.state.items['assign:10'], baseP21.items['assign:10'], 'Estado P2.1 preservado intacto');
  const p1 = C.projectDiscoveredEvidence(r1.state, choiceDiscBind, undefined, t1);
  assert.equal(p1.historical, false);
  assert.equal(p1.choice.status, 'confirmed_current');
  assert.equal(p1.choice.currentParticipation, 'answered');
  assert.equal(p1.choice.currentConfirmedAt, t1);
  assert.equal(p1.choice.lastConfirmedAt, t1);
  assert.equal(p1.evidence.facts.participation, 'answered');
  assert.equal(p1.evidence.facts.editable, 'updatable');
  assert.equal(p1.evidence.facts.availability, 'available');
  assert.deepEqual(p1.evidence.facts.dates, { source: 'moodle_view', openAt: openTs, closeAt: closeTs });
  assert.equal(p1.choice.provenance.originSource, 'transport');
  assert.equal(p1.choice.provenance.participationSource, 'yourselection_and_delchoice_form');
  assert.deepEqual(C.cleanDiscoveredEvidence(r1.state, origin, t1), r1.state, 'cleanDiscoveredEvidence idempotente');

  // 2. Mismo milisegundo contradictorio -> accepted:false -> status:invalid y estado anterior intacto
  const obsCleanOpen = makeObs({ participation: 'unknown', availability: 'available', quality: 'partial', availabilitySource: 'choice_form' });
  const rSameMsConflict = C.mergeDiscoveredEvidence(r1.state, choiceDiscBind, { at: t1, observedAt: t1, result: 'confirmed', courseConfirmed: true }, undefined, origin, t1, { observation: obsCleanOpen, userId: '42' });
  assert.equal(rSameMsConflict.status, 'invalid');
  assert.equal(rSameMsConflict.changed, false);
  assert.deepEqual(rSameMsConflict.state.items['choice:501'], r1.state.items['choice:501']);

  // 3. Mismo milisegundo idéntico -> idempotente -> status:shared
  const rSameMsIdem = C.mergeDiscoveredEvidence(r1.state, choiceDiscBind, { at: t1, observedAt: t1, result: 'confirmed', courseConfirmed: true }, undefined, origin, t1, { observation: obsConfirmedEditable, userId: '42' });
  assert.equal(rSameMsIdem.status, 'shared');
  assert.equal(rSameMsIdem.changed, false);

  // 4. Lectura inconclusa válida (cerrada sin señal individual) -> historical_only, limpia participación vigente y conserva lastConfirmedAt=t1
  const obsClosedUnknown = makeObs({ participation: 'unknown', availability: 'closed', quality: 'partial', availabilitySource: 'header_dates' });
  const r2 = C.mergeDiscoveredEvidence(r1.state, choiceDiscBind, { at: t2, observedAt: t2, result: 'confirmed', courseConfirmed: true }, undefined, origin, t2, { observation: obsClosedUnknown, userId: '42' });
  assert.equal(r2.status, 'written');
  const p2 = C.projectDiscoveredEvidence(r2.state, choiceDiscBind, undefined, t2);
  assert.equal(p2.choice.status, 'historical_only');
  assert.equal(p2.choice.currentParticipation, 'unknown');
  assert.equal(p2.choice.currentConfirmedAt, null);
  assert.equal(p2.choice.lastConfirmedParticipation, 'answered');
  assert.equal(p2.choice.lastConfirmedAt, t1);
  assert.equal(p2.choice.lastObservedAt, t2);
  assert.equal(p2.evidence.facts.participation, undefined);
  assert.equal(p2.evidence.facts.editable, undefined);
  assert.equal(p2.evidence.facts.availability, 'closed');

  // 5. Segunda lectura inconclusa (ambigua sin disponibilidad) -> conserva lastConfirmedAt=t1 y avanza lastObservedAt=t3
  const obsAmbiguous = makeObs({ participation: 'unknown', availability: 'unknown', quality: 'ambiguous' });
  const r3 = C.mergeDiscoveredEvidence(r2.state, choiceDiscBind, { at: t3, observedAt: t3, result: 'ambiguous', courseConfirmed: true }, undefined, origin, t3, { observation: obsAmbiguous, userId: '42' });
  assert.equal(r3.status, 'written');
  const p3 = C.projectDiscoveredEvidence(r3.state, choiceDiscBind, undefined, t3);
  assert.equal(p3.attempt.result, 'ambiguous');
  assert.equal(p3.evidence, undefined);
  assert.equal(p3.choice.status, 'historical_only');
  assert.equal(p3.choice.lastConfirmedAt, t1);
  assert.equal(p3.choice.lastObservedAt, t3);

  // 6. Reaparece formulario limpio -> unconfirmed_reopened conservando lastConfirmedAt=t1
  const r4 = C.mergeDiscoveredEvidence(r3.state, choiceDiscBind, { at: t4, observedAt: t4, result: 'confirmed', courseConfirmed: true }, undefined, origin, t4, { observation: obsCleanOpen, userId: '42' });
  assert.equal(r4.status, 'written');
  const p4 = C.projectDiscoveredEvidence(r4.state, choiceDiscBind, undefined, t4);
  assert.equal(p4.choice.status, 'unconfirmed_reopened');
  assert.equal(p4.choice.historyRetention, 'historical_unconfirmed_reopened');
  assert.equal(p4.choice.lastConfirmedAt, t1);
  assert.equal(p4.choice.lastObservedAt, t4);
  assert.equal(p4.evidence.facts.availability, 'available');

  // 7. Fallo de transporte posterior -> conserva choice y evidence de t4 sin borrar histórico ni avanzar lastObservedAt
  const r5 = C.mergeDiscoveredEvidence(r4.state, choiceDiscBind, { at: t5, observedAt: t5, result: 'failure', code: 'NETWORK', attempts: 1, retryAt: t5 + 120000 }, undefined, origin, t5, null);
  assert.equal(r5.status, 'written');
  const p5 = C.projectDiscoveredEvidence(r5.state, choiceDiscBind, undefined, t5);
  assert.equal(p5.historical, true);
  assert.equal(p5.attempt.code, 'NETWORK');
  assert.equal(p5.choice.lastConfirmedAt, t1);
  assert.equal(p5.choice.lastObservedAt, t4);

  // 8. Observación rechazada (originSource='document' en persistencia de producción, o usuario incompatible, o reloj anterior) -> conserva r5 intacto
  const obsDocSource = makeObs({ participation: 'answered', availability: 'closed', editable: 'locked', quality: 'confirmed', participationSource: 'yourselection', originSource: 'document' });
  const rDocReject = C.mergeDiscoveredEvidence(r5.state, choiceDiscBind, { at: t6, observedAt: t6, result: 'confirmed', courseConfirmed: true }, undefined, origin, t6, { observation: obsDocSource, userId: '42' });
  assert.equal(rDocReject.status, 'invalid');
  assert.equal(rDocReject.changed, false);
  assert.deepEqual(rDocReject.state.items['choice:501'], r5.state.items['choice:501']);

  const rOtherUser = C.mergeDiscoveredEvidence(r5.state, choiceDiscBind, { at: t6, observedAt: t6, result: 'confirmed', courseConfirmed: true }, undefined, origin, t6, { observation: obsConfirmedEditable, userId: '99' });
  assert.equal(rOtherUser.status, 'invalid');
  assert.equal(rOtherUser.changed, false);
  assert.deepEqual(rOtherUser.state.items['choice:501'], r5.state.items['choice:501']);

  const rStale = C.mergeDiscoveredEvidence(r5.state, choiceDiscBind, { at: t2, observedAt: t2, result: 'confirmed', courseConfirmed: true }, undefined, origin, t6, { observation: obsConfirmedEditable, userId: '42' });
  assert.equal(rStale.status, 'invalid');
  assert.equal(rStale.changed, false);

  // 9. Nueva confirmación válida -> actualiza currentConfirmedAt y lastConfirmedAt a t7
  const obsNewConfirm = makeObs({ participation: 'answered', availability: 'closed', editable: 'locked', quality: 'confirmed', participationSource: 'yourselection', availabilitySource: 'header_dates' });
  const r7 = C.mergeDiscoveredEvidence(r5.state, choiceDiscBind, { at: t7, observedAt: t7, result: 'confirmed', courseConfirmed: true }, undefined, origin, t7, { observation: obsNewConfirm, userId: '42' });
  assert.equal(r7.status, 'written');
  const p7 = C.projectDiscoveredEvidence(r7.state, choiceDiscBind, undefined, t7);
  assert.equal(p7.historical, false);
  assert.equal(p7.choice.status, 'confirmed_current');
  assert.equal(p7.choice.currentConfirmedAt, t7);
  assert.equal(p7.choice.lastConfirmedAt, t7);
  assert.equal(p7.evidence.facts.editable, 'locked');

  // 10. Manipulación de almacenamiento (forjar participation:'answered' sin choice válido o con choice incoherente) es saneada
  const forged = structuredClone(r7.state);
  delete forged.items['choice:501'].choice;
  const cleanedForged = C.cleanDiscoveredEvidence(forged, origin, t7);
  assert.equal(cleanedForged.items['choice:501'].evidence, undefined);
  assert.equal(cleanedForged.items['choice:501'].attempt.result, 'ambiguous');

  // 11. Nueva generación de descubrimiento (discoveredAt distinto) NO hereda historial anterior
  const newGenBind = C.discoveredBinding({ mod: 'choice', cmid: '501', url: `${origin}/mod/choice/view.php?id=501`, courseId: 12, discoveredAt: t7 + 1000 }, origin, t7 + 2000);
  const rNewGen = C.mergeDiscoveredEvidence(r7.state, newGenBind, { at: t7 + 2000, observedAt: t7 + 2000, result: 'confirmed', courseConfirmed: true }, undefined, origin, t7 + 2000, { observation: obsClosedUnknown, userId: '42' });
  assert.equal(rNewGen.status, 'written');
  const pNewGen = C.projectDiscoveredEvidence(rNewGen.state, newGenBind, undefined, t7 + 2000);
  assert.equal(pNewGen.choice.status, 'unknown');
  assert.equal(pNewGen.choice.lastConfirmedAt, null);
});

test('P3-B2-R1 (R1-01/R1-02): separación temporal transporte/académico, integridad de confirmación vigente, fraccionarios, quality y preservación histórica', () => {
  const t0 = 1_790_000_000_000;
  const t1 = t0 + 10_000;
  const t2 = t1 + 300;
  const bind = C.discoveredBinding({ mod: 'choice', cmid: '501', url: `${origin}/mod/choice/view.php?id=501`, courseId: 12, discoveredAt: t0 }, origin, t2);
  const assignBind = C.discoveredBinding({ mod: 'assign', cmid: '10', url: `${origin}/mod/assign/view.php?id=10`, courseId: 12, discoveredAt: t0 }, origin, t2);

  const obsConfirmed = makeObs({
    participation: 'answered',
    availability: 'closed',
    editable: 'locked',
    quality: 'confirmed',
    participationSource: 'yourselection',
    availabilitySource: 'header_dates'
  });

  // 1. Caso legítimo: evidence.at = attempt.at < attempt.observedAt = currentConfirmedAt = lastObservedAt
  const rSplit = C.mergeDiscoveredEvidence(
    undefined,
    bind,
    { at: t1, observedAt: t2, result: 'confirmed', courseConfirmed: true },
    undefined,
    origin,
    t2,
    { observation: obsConfirmed, userId: '42' }
  );
  assert.equal(rSplit.status, 'written');
  const pSplit = C.projectDiscoveredEvidence(rSplit.state, bind, undefined, t2);
  assert.equal(pSplit.historical, false);
  assert.equal(pSplit.attempt.at, t1);
  assert.equal(pSplit.attempt.observedAt, t2);
  assert.equal(pSplit.evidence.at, t1);
  assert.equal(pSplit.choice.status, 'confirmed_current');
  assert.equal(pSplit.choice.currentConfirmedAt, t2);
  assert.equal(pSplit.choice.lastConfirmedAt, t2);
  assert.equal(pSplit.choice.lastObservedAt, t2);
  assert.deepEqual(C.cleanDiscoveredEvidence(rSplit.state, origin, t2), rSplit.state, 'saneamiento idempotente en caso legítimo split');

  // 2. Calidad parcial legítima (señal individual válida con conflicto solo de disponibilidad/edición)
  const obsPartial = {
    ...makeObs({
      participation: 'answered',
      availability: 'unknown',
      editable: 'unknown',
      quality: 'partial',
      participationSource: 'yourselection',
      availabilitySource: 'none'
    })
  };
  obsPartial.evidence.signals = ['yourselection', 'availability_conflict', 'edit_conflict'];
  const rPartial = C.mergeDiscoveredEvidence(
    undefined,
    bind,
    { at: t1, observedAt: t1, result: 'confirmed', courseConfirmed: true },
    undefined,
    origin,
    t1,
    { observation: obsPartial, userId: '42' }
  );
  assert.equal(rPartial.status, 'written');
  const pPartial = C.projectDiscoveredEvidence(rPartial.state, bind, undefined, t1);
  assert.equal(pPartial.historical, false);
  assert.equal(pPartial.choice.status, 'confirmed_current');
  assert.equal(pPartial.choice.provenance.quality, 'partial');
  assert.deepEqual(C.cleanDiscoveredEvidence(rPartial.state, origin, t1), rPartial.state);

  // 3. R1-02: Divergencia attempt.observedAt > choice.lastObservedAt en registro persistido
  //    NO mantiene proyección vigente y preserva el antecedente histórico independiente (lastConfirmedAt) de forma idempotente
  const rBase = C.mergeDiscoveredEvidence(
    undefined,
    bind,
    { at: t1, observedAt: t1, result: 'confirmed', courseConfirmed: true },
    undefined,
    origin,
    t1,
    { observation: obsConfirmed, userId: '42' }
  );
  const diverged = structuredClone(rBase.state);
  diverged.items['choice:501'].attempt.observedAt = t1 + 150;
  const cleanDiv1 = C.cleanDiscoveredEvidence(diverged, origin, t1 + 500);
  const cleanDiv2 = C.cleanDiscoveredEvidence(cleanDiv1, origin, t1 + 500);
  assert.deepEqual(cleanDiv2, cleanDiv1, 'saneamiento idempotente ante divergencia observedAt/lastObservedAt');
  const pDiv = C.projectDiscoveredEvidence(diverged, bind, undefined, t1 + 500);
  assert.equal(pDiv.attempt.result, 'ambiguous');
  assert.equal(pDiv.historical, true);
  assert.equal(pDiv.choice.lastConfirmedAt, t1);
  assert.equal(pDiv.choice.lastObservedAt, t1);

  // 4. R1-02: Marcas fraccionarias en attempt.observedAt / attempt.at / choice.* son rechazadas (Choice y P2.1)
  for (const mutate of [
    s => { s.items['choice:501'].attempt.observedAt = t1 + 150.5; },
    s => { s.items['choice:501'].attempt.at = t1 + 0.5; },
    s => { s.items['choice:501'].choice.lastObservedAt = t1 + 0.25; }
  ]) {
    const frac = structuredClone(rBase.state);
    mutate(frac);
    const pFrac = C.projectDiscoveredEvidence(frac, bind, undefined, t1 + 500);
    if (pFrac) {
      assert.notEqual(pFrac.attempt.result, 'confirmed');
      assert.equal(pFrac.historical, true);
      assert.equal(pFrac.choice, undefined);
    } else {
      assert.equal(pFrac, null);
    }
  }
  const fracAssign = C.mergeDiscoveredEvidence(undefined, assignBind, { at: t1, observedAt: t1 + 0.5, result: 'confirmed', courseConfirmed: true }, { delivery: 'submitted' }, origin, t1 + 500);
  assert.equal(fracAssign.status, 'invalid');
  assert.equal(fracAssign.changed, false);

  // 5. R1-02: quality: 'ambiguous' combinada con confirmed_current (con o sin divergencia) es rechazada
  for (const offset of [0, 150]) {
    const ambigPos = structuredClone(rBase.state);
    ambigPos.items['choice:501'].attempt.observedAt = t1 + offset;
    ambigPos.items['choice:501'].choice.provenance.quality = 'ambiguous';
    const cleanAmb1 = C.cleanDiscoveredEvidence(ambigPos, origin, t1 + 500);
    const cleanAmb2 = C.cleanDiscoveredEvidence(cleanAmb1, origin, t1 + 500);
    assert.deepEqual(cleanAmb2, cleanAmb1, 'saneamiento idempotente ante quality ambiguous');
    const pAmb = C.projectDiscoveredEvidence(ambigPos, bind, undefined, t1 + 500);
    assert.equal(pAmb.attempt.result, 'ambiguous');
    assert.equal(pAmb.historical, true);
    assert.equal(pAmb.choice, undefined);
    assert.equal(pAmb.evidence, undefined);
  }

  // 6. R1-02: Observación posterior inconclusa con histórico anterior + intento de forjar participation:'answered'
  //    preserva lastConfirmedAt histórico sin generar confirmación positiva vigente
  const obsInconclusive = makeObs({ participation: 'unknown', availability: 'unknown', quality: 'ambiguous' });
  const rHist = C.mergeDiscoveredEvidence(
    rBase.state,
    bind,
    { at: t1 + 1000, observedAt: t1 + 1000, result: 'ambiguous', courseConfirmed: true },
    undefined,
    origin,
    t1 + 1000,
    { observation: obsInconclusive, userId: '42' }
  );
  assert.equal(rHist.status, 'written');
  const forgedHist = structuredClone(rHist.state);
  forgedHist.items['choice:501'].attempt.result = 'confirmed';
  forgedHist.items['choice:501'].evidence = { at: t1 + 1000, courseConfirmed: true, facts: { participation: 'answered', editable: 'locked' } };
  const cleanForgedHist = C.cleanDiscoveredEvidence(forgedHist, origin, t1 + 2000);
  assert.deepEqual(C.cleanDiscoveredEvidence(cleanForgedHist, origin, t1 + 2000), cleanForgedHist);
  const pForgedHist = C.projectDiscoveredEvidence(forgedHist, bind, undefined, t1 + 2000);
  assert.equal(pForgedHist.attempt.result, 'ambiguous');
  assert.equal(pForgedHist.historical, true);
  assert.equal(pForgedHist.evidence, undefined);
  assert.equal(pForgedHist.choice.status, 'historical_only');
  assert.equal(pForgedHist.choice.lastConfirmedAt, t1);

  // 7. R1-01 + R1-02: Intento de escritura con attempt.at regresivo (p. ej. marca temporal de transporte T-500)
  //    NO destruye evidence, choice ni lastConfirmedAt previos en Choice ni en P2.1; pause429 se conserva independiente.
  const regressiveChoice = C.mergeDiscoveredEvidence(
    rBase.state,
    bind,
    { at: t1 - 500, observedAt: t1 + 200, result: 'failure', code: 'HTTP', attempts: 1, retryAt: t1 + 119500 },
    undefined,
    origin,
    t1 + 200,
    null
  );
  assert.equal(regressiveChoice.status, 'invalid');
  assert.equal(regressiveChoice.changed, false);
  assert.deepEqual(regressiveChoice.state.items['choice:501'], rBase.state.items['choice:501']);
  const withRegressivePause = C.mergeDiscoveredPause(regressiveChoice.state, { at: t1 - 500, retryAt: t1 + 119500 }, t1 + 200);
  assert.deepEqual(withRegressivePause.pause429, { at: t1 - 500, retryAt: t1 + 119500 });
  assert.deepEqual(withRegressivePause.items['choice:501'], rBase.state.items['choice:501']);

  // Fallo de transporte con attempt.at = observedAt (T+200) sobre confirmación previa (T o split T1<T2) preserva histórico
  const validFail429 = C.mergeDiscoveredEvidence(
    rSplit.state,
    bind,
    { at: t2 + 200, observedAt: t2 + 200, result: 'failure', code: 'HTTP', attempts: 1, retryAt: t2 + 120200 },
    undefined,
    origin,
    t2 + 200,
    null
  );
  assert.equal(validFail429.status, 'written');
  const pFail429 = C.projectDiscoveredEvidence(validFail429.state, bind, undefined, t2 + 200);
  assert.equal(pFail429.historical, true);
  assert.equal(pFail429.attempt.result, 'failure');
  assert.equal(pFail429.evidence.at, t1);
  assert.equal(pFail429.choice.lastConfirmedAt, t2);
  assert.equal(pFail429.choice.lastObservedAt, t2);
  assert.deepEqual(C.cleanDiscoveredEvidence(validFail429.state, origin, t2 + 200), validFail429.state);

  // Igual protección anti-regresión para assign (P2.1)
  const rAssign = C.mergeDiscoveredEvidence(undefined, assignBind, { at: t1, observedAt: t1, result: 'confirmed', courseConfirmed: true }, { delivery: 'submitted' }, origin, t1);
  const regAssign = C.mergeDiscoveredEvidence(rAssign.state, assignBind, { at: t1 - 500, observedAt: t1 + 200, result: 'failure', code: 'HTTP', attempts: 1, retryAt: t1 + 119500 }, undefined, origin, t1 + 200);
  assert.equal(regAssign.status, 'invalid');
  assert.equal(regAssign.changed, false);
  assert.deepEqual(regAssign.state.items['assign:10'], rAssign.state.items['assign:10']);
});

test('P3-B3-I1: parseChoiceCalendarEvent valida estrictamente eventos Choice (sin action, con overdue, sin fallback de instance/edit/delete/viewurl)', () => {
  const openSec = Math.floor(Date.UTC(2026, 9, 24, 6, 8, 0) / 1000); // 24/10/2026 01:08 UTC-05
  const closeSec = Math.floor(Date.UTC(2026, 9, 31, 10, 8, 0) / 1000); // 31/10/2026 05:08 UTC-05

  // Evento fiel a evidencia P3-B3-E0: sin action, overdue:true, viewurl al calendario, instance=cmid, event.id distinto
  const validOpen = C.parseChoiceCalendarEvent({
    id: 90001,
    modulename: 'choice',
    component: 'mod_choice',
    eventtype: 'open',
    visible: 1,
    activityname: 'Asistencia semanal',
    name: 'Asistencia semanal abre',
    instance: 501,
    timestart: openSec,
    timesort: openSec,
    overdue: true,
    url: `${origin}/mod/choice/view.php?id=501`,
    viewurl: `${origin}/calendar/view.php?view=day&time=${openSec}`,
    course: { id: 12, fullnamedisplay: 'Ingeniería de Software' }
  }, origin);
  assert.deepEqual(validOpen, {
    eventId: '90001',
    key: 'choice:501',
    mod: 'choice',
    cmid: '501',
    component: 'mod_choice',
    eventtype: 'open',
    url: `${origin}/mod/choice/view.php?id=501`,
    name: 'Asistencia semanal',
    courseId: 12,
    course: 'Ingeniería de Software',
    openAt: openSec * 1000,
    closeAt: null,
    timestart: openSec
  });
  assert.equal('due' in validOpen, false);
  assert.equal('dueAt' in validOpen, false);
  assert.equal('overdue' in validOpen, false);

  const validClose = C.parseChoiceCalendarEvent({
    id: 90002,
    modulename: 'choice',
    component: 'mod_choice',
    eventtype: 'close',
    activityname: 'Asistencia semanal',
    instance: 501,
    timestart: closeSec,
    overdue: true,
    url: '/mod/choice/view.php?id=501',
    course: { id: 12, fullname: 'Ingeniería de Software' }
  }, origin);
  assert.equal(validClose.cmid, '501');
  assert.equal(validClose.openAt, null);
  assert.equal(validClose.closeAt, closeSec * 1000);

  // C.item() sigue excluyendo Choice para no alterar el almacén legacy cache.months/cache.auto
  assert.equal(C.item({
    id: 90002, modulename: 'choice', component: 'mod_choice', eventtype: 'close',
    timestart: closeSec, url: `${origin}/mod/choice/view.php?id=501`, course: { id: 12, fullname: 'C' }
  }, origin), null);

  // Controles negativos obligatorios
  const baseEv = {
    id: 90003,
    modulename: 'choice',
    component: 'mod_choice',
    eventtype: 'close',
    visible: 1,
    activityname: 'Consulta negativa',
    instance: 501,
    timestart: closeSec,
    timesort: closeSec,
    url: `${origin}/mod/choice/view.php?id=501`,
    course: { id: 12, fullname: 'Curso' }
  };
  const rejected = [
    ['sin url aunque tenga instance', { ...baseEv, url: undefined }],
    ['sin url aunque tenga viewurl/editurl/deleteurl/action.url', {
      ...baseEv, url: undefined,
      viewurl: `${origin}/mod/choice/view.php?id=501`,
      editurl: `${origin}/mod/choice/view.php?id=501`,
      deleteurl: `${origin}/mod/choice/view.php?id=501`,
      action: { url: `${origin}/mod/choice/view.php?id=501` }
    }],
    ['URL de otro módulo (assign)', { ...baseEv, url: `${origin}/mod/assign/view.php?id=501` }],
    ['URL de otro módulo (feedback)', { ...baseEv, url: `${origin}/mod/feedback/view.php?id=501` }],
    ['URL de choicegroup', { ...baseEv, url: `${origin}/mod/choicegroup/view.php?id=501` }],
    ['URL de origen ajeno', { ...baseEv, url: `${otherOrigin}/mod/choice/view.php?id=501` }],
    ['URL con acción de escritura', { ...baseEv, url: `${origin}/mod/choice/view.php?id=501&action=delchoice&sesskey=abc` }],
    ['instance incompatible con url id', { ...baseEv, instance: 999 }],
    ['cmid incompatible con url id', { ...baseEv, cmid: 999 }],
    ['action.url incompatible con cmid', { ...baseEv, action: { url: `${origin}/mod/choice/view.php?id=999` } }],
    ['action.url de otro módulo', { ...baseEv, action: { url: `${origin}/mod/assign/view.php?id=501` } }],
    ['component distinto', { ...baseEv, component: 'mod_feedback' }],
    ['component ausente', { ...baseEv, component: undefined }],
    ['modulename distinto', { ...baseEv, modulename: 'feedback' }],
    ['eventtype no admitido (due)', { ...baseEv, eventtype: 'due' }],
    ['visible=0', { ...baseEv, visible: 0 }],
    ['visible=false', { ...baseEv, visible: false }],
    ['course.id faltante', { ...baseEv, course: {} }],
    ['courseid contradictorio', { ...baseEv, courseid: 99 }],
    ['timestart inválido 0', { ...baseEv, timestart: 0, timesort: 0 }],
    ['timestart fraccionario', { ...baseEv, timestart: closeSec + 0.5, timesort: closeSec + 0.5 }],
    ['event.id inválido', { ...baseEv, id: 0 }]
  ];
  for (const [label, ev] of rejected) {
    assert.equal(C.parseChoiceCalendarEvent(ev, origin), null, `Debe rechazar: ${label}`);
  }
  // R1-02: Moodle exporta timesort y timestart desde campos distintos; una diferencia en timesort no debe provocar rechazo/retirada.
  const timesortDiff = C.parseChoiceCalendarEvent({ ...baseEv, timesort: closeSec + 60 }, origin);
  assert.ok(timesortDiff, 'timesort distinto de timestart debe aceptarse usando timestart validado');
  assert.equal(timesortDiff.closeAt, closeSec * 1000);
  assert.equal(timesortDiff.timestart, closeSec);
});

test('P3-B3-I1: consolidación de calendario con 15 consultas/30 eventos, cruces de mes, títulos duplicados, ventanas parciales, conflictos y retirada', () => {
  const now = Date.UTC(2026, 10, 30, 20, 0, 0);
  let state = C.emptyChoiceAcademicState();
  state.policy = { academicEnabled: true, autoVerifyEnabled: true };

  // Reproducir estructura sanitizada P3-B3-E0: 15 consultas únicas (9 en curso 10, 6 en curso 20), 30 eventos (Oct + Nov 2026)
  // incluyendo títulos repetidos para cmids distintos, orden alterado y una consulta que abre en octubre y cierra en noviembre.
  const octEvents = [];
  const novEvents = [];
  const baseOct = Math.floor(Date.UTC(2026, 9, 24, 6, 8, 0) / 1000);
  const baseNov = Math.floor(Date.UTC(2026, 10, 2, 12, 0, 0) / 1000);

  // Consulta #1 (cruce de mes Oct -> Nov)
  octEvents.push({
    id: 8001, modulename: 'choice', component: 'mod_choice', eventtype: 'open', visible: 1,
    activityname: 'Control de lectura', instance: 601, timestart: baseOct, overdue: true,
    url: `${origin}/mod/choice/view.php?id=601`, course: { id: 10, fullname: 'Curso A' }
  });
  novEvents.push({
    id: 8002, modulename: 'choice', component: 'mod_choice', eventtype: 'close', visible: 1,
    activityname: 'Control de lectura', instance: 601, timestart: baseNov, overdue: true,
    url: `${origin}/mod/choice/view.php?id=601`, course: { id: 10, fullname: 'Curso A' }
  });
  // Consultas #2..#15 (8 más en curso 10 -> 9 total; 6 en curso 20; títulos duplicados y orden close-antes-de-open)
  for (let i = 2; i <= 15; i++) {
    const cmid = 600 + i;
    const courseId = i <= 9 ? 10 : 20;
    const openT = baseNov + i * 3600;
    const closeT = openT + 7200;
    // Insertar close antes de open para probar orden alterado
    novEvents.push({
      id: 8000 + i * 2 + 1, modulename: 'choice', component: 'mod_choice', eventtype: 'close',
      activityname: 'Asistencia repetida', instance: cmid, timestart: closeT, overdue: true,
      url: `${origin}/mod/choice/view.php?id=${cmid}`, course: { id: courseId, fullname: courseId === 10 ? 'Curso A' : 'Curso B' }
    });
    novEvents.push({
      id: 8000 + i * 2, modulename: 'choice', component: 'mod_choice', eventtype: 'open',
      activityname: 'Asistencia repetida', instance: cmid, timestart: openT, overdue: true,
      url: `${origin}/mod/choice/view.php?id=${cmid}`, course: { id: courseId, fullname: courseId === 10 ? 'Curso A' : 'Curso B' }
    });
  }

  state = C.mergeChoiceCalendarMonth(state, '2026-10', octEvents, { origin, userId: '42', now }).state;
  state = C.mergeChoiceCalendarMonth(state, '2026-11', novEvents, { origin, userId: '42', now }).state;
  const cal = C.consolidateChoiceCalendar(state.months, origin);
  assert.equal(cal.items.length, 15, 'Debe consolidar exactamente 15 consultas únicas por identidad, no por título');
  assert.equal(cal.items.filter(i => i.courseId === 10).length, 9);
  assert.equal(cal.items.filter(i => i.courseId === 20).length, 6);
  const cross = cal.map.get('choice:601');
  assert.equal(cross.openAt, baseOct * 1000);
  assert.equal(cross.closeAt, baseNov * 1000);
  assert.equal(cross.dateConflict, false);

  // Ventanas parciales legítimas (solo open / solo close) y conflictos de fechas/curso sin elegir arbitrariamente
  const extraEvents = [
    // Solo apertura
    { id: 9101, modulename: 'choice', component: 'mod_choice', eventtype: 'open', instance: 701, timestart: baseNov + 100, url: `${origin}/mod/choice/view.php?id=701`, activityname: 'Solo abre', course: { id: 10, fullname: 'Curso A' } },
    // Solo cierre
    { id: 9102, modulename: 'choice', component: 'mod_choice', eventtype: 'close', instance: 702, timestart: baseNov + 200, url: `${origin}/mod/choice/view.php?id=702`, activityname: 'Solo cierra', course: { id: 10, fullname: 'Curso A' } },
    // Dos cierres contradictorios
    { id: 9103, modulename: 'choice', component: 'mod_choice', eventtype: 'close', instance: 703, timestart: baseNov + 300, url: `${origin}/mod/choice/view.php?id=703`, activityname: 'Conflicto cierre', course: { id: 10, fullname: 'Curso A' } },
    { id: 9104, modulename: 'choice', component: 'mod_choice', eventtype: 'close', instance: 703, timestart: baseNov + 900, url: `${origin}/mod/choice/view.php?id=703`, activityname: 'Conflicto cierre', course: { id: 10, fullname: 'Curso A' } },
    // Ventana invertida (openAt >= closeAt)
    { id: 9105, modulename: 'choice', component: 'mod_choice', eventtype: 'open', instance: 704, timestart: baseNov + 500, url: `${origin}/mod/choice/view.php?id=704`, activityname: 'Invertida', course: { id: 10, fullname: 'Curso A' } },
    { id: 9106, modulename: 'choice', component: 'mod_choice', eventtype: 'close', instance: 704, timestart: baseNov + 400, url: `${origin}/mod/choice/view.php?id=704`, activityname: 'Invertida', course: { id: 10, fullname: 'Curso A' } },
    // Conflicto de curso
    { id: 9107, modulename: 'choice', component: 'mod_choice', eventtype: 'open', instance: 705, timestart: baseNov + 100, url: `${origin}/mod/choice/view.php?id=705`, activityname: 'Conflicto curso', course: { id: 10, fullname: 'Curso A' } },
    { id: 9108, modulename: 'choice', component: 'mod_choice', eventtype: 'close', instance: 705, timestart: baseNov + 600, url: `${origin}/mod/choice/view.php?id=705`, activityname: 'Conflicto curso', course: { id: 20, fullname: 'Curso B' } }
  ];
  const sExtra = C.mergeChoiceCalendarMonth(state, '2026-12', extraEvents, { origin, userId: '42', now }).state;
  const calExtra = C.consolidateChoiceCalendar(sExtra.months, origin);
  assert.equal(calExtra.map.get('choice:701').openAt, (baseNov + 100) * 1000);
  assert.equal(calExtra.map.get('choice:701').closeAt, null);
  assert.equal(calExtra.map.get('choice:701').dateConflict, false);
  assert.equal(calExtra.map.get('choice:702').openAt, null);
  assert.equal(calExtra.map.get('choice:702').closeAt, (baseNov + 200) * 1000);
  assert.equal(calExtra.map.get('choice:702').dateConflict, false);
  assert.equal(calExtra.map.get('choice:703').dateConflict, true);
  assert.equal(calExtra.map.get('choice:703').closeAt, null);
  assert.equal(calExtra.map.get('choice:704').dateConflict, true);
  assert.equal(calExtra.map.get('choice:704').openAt, null);
  assert.equal(calExtra.map.get('choice:704').closeAt, null);
  assert.equal(calExtra.map.get('choice:705').courseConflict, true);
  assert.equal(calExtra.map.get('choice:705').courseId, null);

  // Retirada: una respuesta mensual exitosa vacía retira choice:701..705 sin borrar sus claves conocidas
  const sRetired = C.mergeChoiceCalendarMonth(sExtra, '2026-12', [], { origin, userId: '42', now: now + 1000 }).state;
  const calRet = C.consolidateChoiceCalendar(sRetired.months, origin);
  assert.equal(calRet.retiredKeys.has('choice:701'), true);
  assert.equal(calRet.knownKeys.has('choice:701'), true);
  assert.equal(calRet.activeKeys.has('choice:701'), false);
});

test('P3-B3-I1: choiceState esquema 1, aislamiento cuenta/origen, esquema futuro, retroceso de reloj y promoción complementaria conservadora', () => {
  const t0 = 1_790_000_000_000;
  const t1 = t0 + 10_000;
  const t2 = t1 + 60_000;
  const calItem = {
    key: 'choice:501', mod: 'choice', cmid: '501', url: `${origin}/mod/choice/view.php?id=501`,
    name: 'Consulta 501', courseId: 12, course: 'Curso 12',
    openAt: t0 - 3600e3, closeAt: t0 + 7200e3, dateConflict: false, courseConflict: false, retired: false, synced: t1
  };

  // Política fail-closed por defecto y autoVerify nunca activo si academicEnabled=false
  assert.deepEqual(C.cleanChoiceAcademicPolicy(undefined), { academicEnabled: false, autoVerifyEnabled: false });
  assert.deepEqual(C.cleanChoiceAcademicPolicy({ academicEnabled: false, autoVerifyEnabled: true }), { academicEnabled: false, autoVerifyEnabled: false });
  assert.deepEqual(C.cleanChoiceAcademicPolicy({ academicEnabled: 'true', autoVerifyEnabled: 1 }), { academicEnabled: false, autoVerifyEnabled: false });
  assert.deepEqual(C.cleanChoiceAcademicPolicy({ academicEnabled: true, autoVerifyEnabled: false }), { academicEnabled: true, autoVerifyEnabled: false });

  // Esquema futuro: solo lectura y fail-closed
  const future = { schema: 9, policy: { academicEnabled: true, autoVerifyEnabled: true }, months: {}, items: { 'choice:501': { future: true } } };
  const inspFuture = C.inspectChoiceAcademicState(future, origin, '42', t2);
  assert.equal(inspFuture.unsupportedFutureSchema, true);
  assert.equal(inspFuture.persisted.policy.academicEnabled, false);
  const obsConfirmed = makeObs({ participation: 'answered', availability: 'available', editable: 'updatable', quality: 'confirmed', participationSource: 'yourselection_and_delchoice_form', availabilitySource: 'choice_form' });
  const mergeFuture = C.mergeChoiceAcademicObservation(future, calItem, { at: t2, observedAt: t2, result: 'confirmed', courseConfirmed: true }, obsConfirmed, { origin, userId: '42', now: t2 });
  assert.equal(mergeFuture.status, 'read_only');
  assert.equal(mergeFuture.changed, false);

  // Promoción desde complementario: nunca transfiere como confirmed_current; solo histórico si identidad/curso/procedencia válidos
  const compBind = C.discoveredBinding({ mod: 'choice', cmid: '501', url: `${origin}/mod/choice/view.php?id=501`, courseId: 12, discoveredAt: t0 }, origin, t1);
  const compState = C.mergeDiscoveredEvidence(undefined, compBind, { at: t1, observedAt: t1, result: 'confirmed', courseConfirmed: true }, undefined, origin, t1, { observation: obsConfirmed, userId: '42' }).state;

  const promoted = C.promoteComplementaryChoice(C.emptyChoiceAcademicState(), calItem, compState, { origin, userId: '42', now: t2 });
  assert.equal(promoted.changed, true);
  assert.equal(promoted.promotedHistory, true);
  assert.equal(promoted.record.choice.status, 'historical_only');
  assert.equal(promoted.record.choice.currentParticipation, 'unknown');
  assert.equal(promoted.record.choice.currentConfirmedAt, null);
  assert.equal(promoted.record.choice.lastConfirmedAt, t1);
  assert.equal(promoted.record.attempt.result, 'promoted_pending');
  const projPromo = C.projectChoiceAcademicRecord(promoted.state, calItem, t2);
  assert.equal(projPromo.confirmedCurrent, false);
  assert.equal(projPromo.historicalOnly, true);
  assert.equal(projPromo.needsRevalidation, true);
  assert.equal(projPromo.lastConfirmedAt, t1);

  // Promoción rechazada si curso no coincide
  const wrongCourseCal = { ...calItem, courseId: 99 };
  const promoWrongCourse = C.promoteComplementaryChoice(C.emptyChoiceAcademicState(), wrongCourseCal, compState, { origin, userId: '42', now: t2 });
  assert.equal(promoWrongCourse.changed, false);
  assert.equal(promoWrongCourse.promotedHistory, false);

  // Revalidación académica independiente confirma vigencia
  const reval = C.mergeChoiceAcademicObservation(promoted.state, calItem, { at: t2, observedAt: t2, result: 'confirmed', courseConfirmed: true }, obsConfirmed, { origin, userId: '42', now: t2 });
  assert.equal(reval.status, 'written');
  const projReval = C.projectChoiceAcademicRecord(reval.state, calItem, t2);
  assert.equal(projReval.confirmedCurrent, true);
  assert.equal(projReval.lastConfirmedAt, t2);
  assert.equal('done' in reval.state.items['choice:501'], false);

  // Aislamiento estricto por cuenta y origen
  assert.deepEqual(Object.keys(C.cleanChoiceAcademicState(reval.state, origin, '99', t2).items), []);
  assert.deepEqual(Object.keys(C.cleanChoiceAcademicState(reval.state, otherOrigin, '42', t2).items), []);

  // Retroceso de reloj: separa eligible/deferred/persisted sin destruir el registro y rechaza escrituras regresivas
  const inspRollback = C.inspectChoiceAcademicState(reval.state, origin, '42', t1);
  assert.equal(Object.hasOwn(inspRollback.eligible.items, 'choice:501'), false);
  assert.equal(Object.hasOwn(inspRollback.deferred.items, 'choice:501'), true);
  assert.equal(Object.hasOwn(inspRollback.persisted.items, 'choice:501'), true);
  const blockedWrite = C.mergeChoiceAcademicObservation(reval.state, calItem, { at: t1, observedAt: t1, result: 'failure', code: 'NETWORK' }, null, { origin, userId: '42', now: t1 });
  assert.equal(blockedWrite.status, 'invalid');
  assert.equal(blockedWrite.changed, false);
  assert.deepEqual(blockedWrite.state.items['choice:501'], reval.state.items['choice:501']);
});

test('P3-B3-I1: semántica mutable, fallos en modificable vs cerrada confirmada, archivo exacto en segundos y accepted:false', () => {
  const closeSec = Math.floor(Date.UTC(2026, 10, 15, 18, 0, 0) / 1000);
  const openMs = (closeSec - 7200) * 1000;
  const closeMs = closeSec * 1000;
  const calItem = {
    key: 'choice:501', mod: 'choice', cmid: '501', url: `${origin}/mod/choice/view.php?id=501`,
    name: 'Consulta 501', courseId: 12, course: 'Curso 12',
    openAt: openMs, closeAt: closeMs, dateConflict: false, courseConflict: false, retired: false, synced: openMs
  };
  const obsUpdatable = makeObs({
    participation: 'answered', availability: 'available', editable: 'updatable',
    quality: 'confirmed', participationSource: 'yourselection_and_delchoice_form', availabilitySource: 'choice_form'
  });
  const obsClosedLocked = makeObs({
    participation: 'answered', availability: 'closed', editable: 'locked',
    quality: 'confirmed', participationSource: 'yourselection', availabilitySource: 'calendar_window'
  });

  // 1. Consulta modificable confirmada abierta -> NO se archiva; si falla revalidación pierde vigencia y queda historical_only
  const tOpen1 = openMs + 60_000;
  const rOpen = C.mergeChoiceAcademicObservation(C.emptyChoiceAcademicState(), calItem, { at: tOpen1, observedAt: tOpen1, result: 'confirmed', courseConfirmed: true }, obsUpdatable, { origin, userId: '42', now: tOpen1 });
  assert.equal(rOpen.record.archivedCloseAt, undefined);
  assert.equal(C.projectChoiceAcademicRecord(rOpen.state, calItem, tOpen1).confirmedCurrent, true);

  const tFail = tOpen1 + 15 * 60e3;
  const rModFail = C.mergeChoiceAcademicObservation(rOpen.state, calItem, { at: tFail, observedAt: tFail, result: 'failure', code: 'NETWORK', attempts: 1, retryAt: tFail + 120e3 }, null, { origin, userId: '42', now: tFail });
  assert.equal(rModFail.status, 'written');
  assert.equal(rModFail.record.choice.status, 'historical_only');
  assert.equal(rModFail.record.choice.currentParticipation, 'unknown');
  assert.equal(rModFail.record.choice.lastConfirmedAt, tOpen1);
  const pModFail = C.projectChoiceAcademicRecord(rModFail.state, calItem, tFail);
  assert.equal(pModFail.confirmedCurrent, false);
  assert.equal(pModFail.historicalOnly, true);
  assert.equal(pModFail.lastAttemptFailed, true);

  // 2. Segundo exacto de cierre (now === closeMs): Moodle (timenow > timeclose) aún NO cerró -> NO archivar
  const rAtExactSec = C.mergeChoiceAcademicObservation(rOpen.state, calItem, { at: closeMs, observedAt: closeMs, result: 'confirmed', courseConfirmed: true }, obsClosedLocked, { origin, userId: '42', now: closeMs });
  assert.equal(rAtExactSec.record.archivedCloseAt, undefined, 'En el segundo exacto del cierre no debe archivarse');

  // 3. Un segundo después del cierre (closeMs + 1000): se archiva por 7 días
  const tAfterClose = closeMs + 1000;
  const rClosed = C.mergeChoiceAcademicObservation(rAtExactSec.state, calItem, { at: tAfterClose, observedAt: tAfterClose, result: 'confirmed', courseConfirmed: true }, obsClosedLocked, { origin, userId: '42', now: tAfterClose });
  assert.equal(rClosed.record.archivedCloseAt, closeMs);
  assert.equal(C.choiceVerificationDecision({ item: calItem, record: rClosed.record, mode: 'normal', now: tAfterClose + 3 * 86400e3 }).decision, 'archive');
  assert.equal(C.choiceVerificationDecision({ item: calItem, record: rClosed.record, mode: 'normal', now: tAfterClose + 7 * 86400e3 + 1000 }).decision, 'check');

  // 4. Fallo posterior en consulta cerrada previamente confirmada: diferencia último resultado válido de observación actual fallida
  const tClosedFail = tAfterClose + 10_000;
  const rClosedFail = C.mergeChoiceAcademicObservation(rClosed.state, calItem, { at: tClosedFail, observedAt: tClosedFail, result: 'failure', code: 'TIMEOUT', attempts: 1, retryAt: tClosedFail + 120e3 }, null, { origin, userId: '42', now: tClosedFail });
  const pClosedFail = C.projectChoiceAcademicRecord(rClosedFail.state, calItem, tClosedFail);
  assert.equal(pClosedFail.confirmedCurrent, false, 'No inventa una nueva confirmación vigente ante fallo');
  assert.equal(pClosedFail.lastAttemptFailed, true);
  assert.equal(pClosedFail.lastValidClosedConfirmed, true);
  assert.equal(pClosedFail.lastValidResult.observedAt, tAfterClose);
  assert.equal(pClosedFail.lastAttempt.observedAt, tClosedFail);

  // 5. accepted:false (origen no transport o usuario distinto) es no-op exacto
  const obsBadOrigin = makeObs({ participation: 'answered', availability: 'closed', quality: 'confirmed', participationSource: 'yourselection', originSource: 'document' });
  const rRejected = C.mergeChoiceAcademicObservation(rClosed.state, calItem, { at: tClosedFail, observedAt: tClosedFail, result: 'confirmed', courseConfirmed: true }, obsBadOrigin, { origin, userId: '42', now: tClosedFail });
  assert.equal(rRejected.status, 'invalid');
  assert.equal(rRejected.changed, false);
  assert.deepEqual(rRejected.state.items['choice:501'], rClosed.state.items['choice:501']);
});

test('P3-B3-I1: planificación, prioridades 1->4, TTLs, límites por modo, progreso eventual sin inanición y pausas 429', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const makeCal = (cmid, openAt, closeAt) => ({
    key: `choice:${cmid}`, mod: 'choice', cmid: String(cmid), url: `${origin}/mod/choice/view.php?id=${cmid}`,
    name: `Consulta ${cmid}`, courseId: 12, course: 'Curso 12',
    openAt, closeAt, dateConflict: false, courseConflict: false, retired: false, synced: now - 1000
  });

  // 1. Apertura futura -> future_wait (0 GET automáticos)
  const futureItem = makeCal(801, now + 3600e3, now + 7200e3);
  assert.equal(C.choiceVerificationDecision({ item: futureItem, record: null, mode: 'normal', now }).decision, 'future_wait');
  assert.equal(C.choiceVerificationDecision({ item: futureItem, record: null, mode: 'periodic', now }).decision, 'future_wait');
  assert.equal(C.choiceVerificationDecision({ item: futureItem, record: null, mode: 'all', now }).decision, 'future_wait');
  assert.equal(C.choiceVerificationDecision({ item: futureItem, record: null, mode: 'one', now }).decision, 'check');

  // 2. Prioridades 1 (abierta cierre próximo) > 2 (cruce) > 3 (cerrada reciente) > 4 (cerrada antigua)
  const openSoon = makeCal(810, now - 3600e3, now + 1800e3);
  const openLater = makeCal(811, now - 3600e3, now + 86400e3);
  const crossedClose = makeCal(812, now - 7200e3, now - 60_000);
  const closedRecent = makeCal(813, now - 86400e3, now - 3600e3);
  const closedOld = makeCal(814, now - 30 * 86400e3, now - 20 * 86400e3);

  let st = C.emptyChoiceAcademicState();
  const obsOpenBefore = makeObs({ participation: 'unknown', availability: 'available', quality: 'partial', availabilitySource: 'choice_form', identity: { origin, userId: '42', mod: 'choice', cmid: '812', courseId: 12 } });
  st = C.mergeChoiceAcademicObservation(st, crossedClose, { at: now - 120_000, observedAt: now - 120_000, result: 'confirmed', courseConfirmed: true }, obsOpenBefore, { origin, userId: '42', now }).state;

  const insp = C.inspectChoiceAcademicState(st, origin, '42', now);
  const planNormal = C.planChoiceChecks([closedOld, closedRecent, crossedClose, openLater, openSoon, futureItem], insp, { mode: 'normal', now });
  assert.deepEqual(planNormal.selected.map(s => s.item.key), ['choice:810', 'choice:811', 'choice:812']);
  assert.equal(planNormal.selected.length, 3);

  const planPeriodic = C.planChoiceChecks([closedOld, closedRecent, crossedClose, openLater, openSoon, futureItem], insp, { mode: 'periodic', now });
  assert.deepEqual(planPeriodic.selected.map(s => s.item.key), ['choice:810', 'choice:811']);
  assert.equal(planPeriodic.selected.length, 2);

  // 3. Pausa 429 bloquea 100% de despachos
  const planPaused = C.planChoiceChecks([openSoon, openLater], insp, { mode: 'normal', now, pause: { active: true, deferred: false, retryAt: now + 60e3 } });
  assert.equal(planPaused.selected.length, 0);

  // 4. Progreso eventual sin inanición: 15 consultas cerradas -> 5 rondas de 3 -> 15 archivadas -> 0 GET en ronda 6
  const fifteenClosed = Array.from({ length: 15 }, (_, idx) => makeCal(901 + idx, now - (30 - idx) * 86400e3 - 3600e3, now - (30 - idx) * 86400e3));
  let progState = C.emptyChoiceAcademicState();
  const seenKeys = new Set();
  for (let round = 0; round < 5; round++) {
    const tRound = now + round * 1000;
    const roundInsp = C.inspectChoiceAcademicState(progState, origin, '42', tRound);
    const plan = C.planChoiceChecks(fifteenClosed, roundInsp, { mode: 'normal', now: tRound });
    assert.equal(plan.selected.length, 3, `Ronda ${round + 1} debe seleccionar 3`);
    for (const { item } of plan.selected) {
      assert.equal(seenKeys.has(item.key), false, `No debe repetir ${item.key}`);
      seenKeys.add(item.key);
      const obs = makeObs({
        participation: 'unknown', availability: 'closed', quality: 'partial', availabilitySource: 'calendar_window',
        identity: { origin, userId: '42', mod: 'choice', cmid: item.cmid, courseId: 12 }
      });
      progState = C.mergeChoiceAcademicObservation(progState, item, { at: tRound, observedAt: tRound, result: 'confirmed', courseConfirmed: true }, obs, { origin, userId: '42', now: tRound }).state;
    }
  }
  assert.equal(seenKeys.size, 15);
  const planAfterAll = C.planChoiceChecks(fifteenClosed, C.inspectChoiceAcademicState(progState, origin, '42', now + 60_000), { mode: 'periodic', now: now + 60_000 });
  assert.equal(planAfterAll.selected.length, 0, 'Todas archivadas: 0 ráfagas periódicas');

  // 5. TTL 30 min para restringida/agotada/ambigua y 10 min para abierta disponible
  const openAvail = makeCal(950, now - 3600e3, now + 86400e3);
  const obsRestr = makeObs({ participation: 'unknown', availability: 'restricted', quality: 'partial', availabilitySource: 'restriction_notice', identity: { origin, userId: '42', mod: 'choice', cmid: '950', courseId: 12 } });
  const rRestr = C.mergeChoiceAcademicObservation(C.emptyChoiceAcademicState(), openAvail, { at: now, observedAt: now, result: 'confirmed', courseConfirmed: true }, obsRestr, { origin, userId: '42', now });
  assert.equal(C.choiceVerificationDecision({ item: openAvail, record: rRestr.record, mode: 'normal', now: now + 20 * 60e3 }).decision, 'cache');
  assert.equal(C.choiceVerificationDecision({ item: openAvail, record: rRestr.record, mode: 'normal', now: now + 30 * 60e3 }).decision, 'check');
});

test('P3-B3-I1: planRefresh respeta tres adelantos globales, máximo uno de Choice, enfriamiento y visita reciente', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const makeAssign = (id, lastOffsetMs) => ({
    it: { mod: 'assign', cmid: String(id), due: Math.floor((now + 86400e3) / 1000), synced: now - lastOffsetMs },
    closeAt: null
  });
  const auto = {};
  const stamps = {};
  const assignCands = [1, 2, 3].map(id => {
    const t = now - (120 + id * 10) * 1000;
    auto[`assign:${id}`] = { done: false, source: 'moodle', t };
    stamps[`assign:${id}`] = { t, stateAt: t, closedAt: null };
    return makeAssign(id, (120 + id * 10) * 1000);
  });
  let cState = C.emptyChoiceAcademicState();
  const choiceCands = [501, 502, 503].map((cmid, idx) => {
    const calItem = {
      key: `choice:${cmid}`, mod: 'choice', cmid: String(cmid), url: `${origin}/mod/choice/view.php?id=${cmid}`,
      name: `Consulta ${cmid}`, courseId: 12, course: 'Curso 12',
      openAt: now - 3600e3, closeAt: now + 86400e3, dateConflict: false, courseConflict: false, retired: false, synced: now - 500e3
    };
    const obsAt = now - (300 + idx * 30) * 1000; // más antiguas que assign para probar no-monopolización
    const obs = makeObs({ participation: 'unknown', availability: 'available', quality: 'partial', availabilitySource: 'choice_form', identity: { origin, userId: '42', mod: 'choice', cmid: String(cmid), courseId: 12 } });
    cState = C.mergeChoiceAcademicObservation(cState, calItem, { at: obsAt, observedAt: obsAt, result: 'confirmed', courseConfirmed: true }, obs, { origin, userId: '42', now }).state;
    return calItem;
  });
  const cInsp = C.inspectChoiceAcademicState(cState, origin, '42', now);

  // 1. Compitiendo 3 assign vs 3 choice (sin visitas): Choice toma como máximo 1 de los 3 lugares
  const comp = C.planRefresh(assignCands, { auto, manual: {}, failures: {}, stamps, lastBatchAt: 0, now, choiceCandidates: choiceCands, choiceState: cInsp });
  assert.equal(comp.selected.size, 3);
  assert.equal([...comp.selected].filter(k => k.startsWith('choice:')).length, 1);
  assert.equal([...comp.selected].filter(k => k.startsWith('assign:')).length, 2);

  // R3-C D6: una plaza libre no autoriza más de un adelanto de Choice.
  const fair = C.planRefresh([assignCands[0]], { auto, manual: {}, failures: {}, stamps, lastBatchAt: 0, now, choiceCandidates: choiceCands, choiceState: cInsp });
  assert.equal(fair.selected.size, 2);
  assert.equal(fair.selected.has('assign:1'), true);
  assert.equal([...fair.selected].filter(k => k.startsWith('choice:')).length, 1);
  const choiceOnly = C.planRefresh([], { auto, manual: {}, failures: {}, stamps, lastBatchAt: 0, now, choiceCandidates: choiceCands, choiceState: cInsp });
  assert.equal(choiceOnly.selected.size, 1);

  // 3. Excepción de visita reciente: choice:503 recién visitada obtiene cupo de visita y assign conserva cupo garantizado
  const visited = C.planRefresh(assignCands, {
    auto, manual: {}, failures: {}, stamps, lastBatchAt: 0, now,
    visits: [{ id: 'choice:503', t: now - 20_000 }],
    choiceCandidates: choiceCands, choiceState: cInsp
  });
  assert.equal(visited.selected.size, 3);
  assert.equal(visited.visitId, 'choice:503');
  assert.equal(visited.selected.has('choice:503'), true);
  assert.equal([...visited.selected].filter(k => k.startsWith('choice:')).length, 1);
  assert.ok([...visited.selected].some(k => k.startsWith('assign:')), 'Tareas elegibles nunca quedan desplazadas por completo');

  // 4. Enfriamiento global de 1 minuto bloquea adelantos
  const cooling = C.planRefresh(assignCands, { auto, manual: {}, failures: {}, stamps, lastBatchAt: now - 30_000, now, choiceCandidates: choiceCands, choiceState: cInsp });
  assert.equal(cooling.selected.size, 0);

  // 5. Pausa 429 de Choice excluye Choice pero mantiene adelantos de assign
  const paused = C.planRefresh(assignCands, { auto, manual: {}, failures: {}, stamps, lastBatchAt: 0, now, choiceCandidates: choiceCands, choiceState: cInsp, choicePause: { active: true, deferred: false, retryAt: now + 60e3 } });
  assert.equal(paused.selected.size, 3);
  assert.equal([...paused.selected].every(k => k.startsWith('assign:')), true);

  // 6. Sin choiceCandidates -> comportamiento idéntico al histórico
  const legacy = C.planRefresh(assignCands, { auto, manual: {}, failures: {}, stamps, lastBatchAt: 0, now });
  assert.equal(legacy.selected.size, 3);
  assert.equal([...legacy.selected].every(k => k.startsWith('assign:')), true);
});

test('P3-B3-I1-R1 (R1-01): identidad completa por curso/origen/cuenta, preservación histórica sin reetiquetar, regreso y reaperturas', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const openSec = Math.floor((now - 7200e3) / 1000);
  const closeSec = Math.floor((now - 1800e3) / 1000);
  const ev = (courseId, extra = {}) => ({
    id: 20021, modulename: 'choice', component: 'mod_choice', eventtype: 'close',
    visible: 1, instance: 2002, timestart: closeSec, timesort: closeSec,
    url: `${origin}/mod/choice/view.php?id=2002`, activityname: 'Consulta R1-01',
    course: { id: courseId, fullnamedisplay: `Curso ${courseId}` }, ...extra
  });
  let st = C.emptyChoiceAcademicState();
  st.policy = { academicEnabled: true, autoVerifyEnabled: false };
  st = C.mergeChoiceCalendarMonth(st, '2026-11', [ev(7)], { origin, userId: '42', now: now - 5000 }).state;
  const cal7 = C.consolidateChoiceCalendar(st.months, origin, { now: now - 5000, activeMonthKeys: ['2026-11'] }).map.get('choice:2002');
  const obs7 = makeObs({
    participation: 'answered', availability: 'closed', editable: 'locked', quality: 'confirmed',
    participationSource: 'yourselection', availabilitySource: 'calendar_window',
    identity: { origin, userId: '42', mod: 'choice', cmid: '2002', courseId: 7 }
  });
  st = C.mergeChoiceAcademicObservation(st, cal7, { at: now - 4000, observedAt: now - 4000, result: 'confirmed', courseConfirmed: true }, obs7, { origin, userId: '42', now: now - 4000 }).state;

  // 1. Cambio de curso 7 -> 8 sin re-verificar: NUNCA proyecta confirmedCurrent para curso 8 ni reutiliza cache/archive
  st = C.mergeChoiceCalendarMonth(st, '2026-11', [ev(8)], { origin, userId: '42', now: now - 2000 }).state;
  const insp8 = C.inspectChoiceAcademicState(st, origin, '42', now - 1000);
  const cal8 = C.consolidateChoiceCalendar(insp8.eligible.months, origin, { now: now - 1000, activeMonthKeys: ['2026-11'] }).map.get('choice:2002');
  const proj8 = C.projectChoiceAcademicRecord(insp8, cal8, now - 1000);
  assert.equal(proj8.confirmedCurrent, false, 'No puede atribuir confirmación de curso 7 a curso 8');
  assert.equal(proj8.historicalOnly, false, 'No puede filtrar histórico de curso 7 hacia curso 8');
  assert.equal(proj8.identityMismatch, true);
  assert.equal(proj8.needsRevalidation, true);
  assert.equal(proj8.lastConfirmedAt, null);
  assert.equal(C.choiceVerificationDecision({ item: cal8, record: insp8.eligible.items['choice:2002'], mode: 'normal', now: now - 1000 }).decision, 'check');
  assert.equal(C.choiceVerificationDecision({ item: cal8, record: insp8.eligible.items['choice:2002'], mode: 'normal', now: now - 1000 }).reason, 'identity_changed');
  // planRefresh tampoco puede reutilizar el registro de curso 7 como cache para curso 8
  const refPlan8 = C.planRefresh([], { auto: {}, manual: {}, failures: {}, stamps: {}, lastBatchAt: 0, now: now - 1000, choiceCandidates: [cal8], choiceState: insp8 });
  assert.equal(refPlan8.selected.has('choice:2002'), false);
  // Registro original de curso 7 permanece intacto sin reetiquetar
  assert.equal(insp8.persisted.items['choice:2002'].binding.courseId, 7);

  // 2. Nueva observación acreditada en curso 8 confirma curso 8 y archiva curso 7 en historyByIdentity sin reetiquetar
  const obs8 = makeObs({
    participation: 'unknown', availability: 'available', editable: 'unknown', quality: 'partial',
    availabilitySource: 'choice_form',
    identity: { origin, userId: '42', mod: 'choice', cmid: '2002', courseId: 8 }
  });
  st = C.mergeChoiceAcademicObservation(st, cal8, { at: now - 500, observedAt: now - 500, result: 'confirmed', courseConfirmed: true }, obs8, { origin, userId: '42', now: now - 500 }).state;
  assert.equal(st.items['choice:2002'].binding.courseId, 8);
  assert.equal(st.historyByIdentity['choice:2002@7'].binding.courseId, 7);
  assert.equal(st.historyByIdentity['choice:2002@7'].choice.lastConfirmedAt, now - 4000);

  // 3. Regreso al curso original 7: recupera antecedente SOLO como histórico (exige nueva observación acreditada)
  st = C.mergeChoiceCalendarMonth(st, '2026-11', [ev(7)], { origin, userId: '42', now }).state;
  const inspBack7 = C.inspectChoiceAcademicState(st, origin, '42', now);
  const calBack7 = C.consolidateChoiceCalendar(inspBack7.eligible.months, origin, { now, activeMonthKeys: ['2026-11'] }).map.get('choice:2002');
  const projBack7 = C.projectChoiceAcademicRecord(inspBack7, calBack7, now);
  assert.equal(projBack7.confirmedCurrent, false, 'Regreso al curso original exige revalidación antes de confirmar vigencia');
  assert.equal(projBack7.fromIdentityHistory, true);
  assert.equal(projBack7.historicalOnly, true);
  assert.equal(projBack7.lastConfirmedAt, now - 4000);
  assert.equal(projBack7.needsRevalidation, true);
  assert.equal(C.planChoiceChecks([calBack7], inspBack7, { mode: 'normal', now }).selected[0]?.item.key, 'choice:2002');

  // 4. Nueva observación acreditada en curso 7 restaura vigencia y preserva curso 8 en historyByIdentity
  const obs7New = makeObs({
    participation: 'answered', availability: 'closed', editable: 'locked', quality: 'confirmed',
    participationSource: 'yourselection', availabilitySource: 'calendar_window',
    identity: { origin, userId: '42', mod: 'choice', cmid: '2002', courseId: 7 }
  });
  st = C.mergeChoiceAcademicObservation(st, calBack7, { at: now + 1000, observedAt: now + 1000, result: 'confirmed', courseConfirmed: true }, obs7New, { origin, userId: '42', now: now + 1000 }).state;
  const inspConfirmed7 = C.inspectChoiceAcademicState(st, origin, '42', now + 1000);
  assert.equal(C.projectChoiceAcademicRecord(inspConfirmed7, calBack7, now + 1000).confirmedCurrent, true);
  assert.equal(inspConfirmed7.persisted.historyByIdentity['choice:2002@8'].binding.courseId, 8);

  // 5. Conflicto de cuenta y conflicto de origen nunca proyectan confirmedCurrent
  const projOtherUser = C.projectChoiceAcademicRecord(inspConfirmed7, calBack7, now + 1000, { origin, userId: '99' });
  assert.equal(projOtherUser.confirmedCurrent, false);
  const projOtherOrigin = C.projectChoiceAcademicRecord(inspConfirmed7, { ...calBack7, url: `${otherOrigin}/mod/choice/view.php?id=2002` }, now + 1000);
  assert.equal(projOtherOrigin.confirmedCurrent, false);

  // 6. Conflicto simultáneo de curso invalida proyección y planificación
  const conflictCal = { ...calBack7, courseId: null, courseConflict: true };
  assert.equal(C.projectChoiceAcademicRecord(inspConfirmed7, conflictCal, now + 1000).confirmedCurrent, false);
  assert.equal(C.choiceVerificationDecision({ item: conflictCal, record: inspConfirmed7.eligible.items['choice:2002'], mode: 'normal', now: now + 1000 }).decision, 'conflict');

  // 7. Reapertura / cambio de ventana (extensión de closeAt al futuro) invalida vigencia anterior conservando histórico
  const reopenedCal = { ...calBack7, openAt: openSec * 1000, closeAt: now + 86400e3 };
  const projReopened = C.projectChoiceAcademicRecord(inspConfirmed7, reopenedCal, now + 2000);
  assert.equal(projReopened.confirmedCurrent, false, 'Reapertura/cambio de cierre debe invalidar confirmedCurrent');
  assert.equal(projReopened.windowChanged, true);
  assert.equal(projReopened.historicalOnly, true);
  assert.equal(projReopened.lastConfirmedAt, now + 1000);
  assert.equal(projReopened.needsRevalidation, true);
  assert.equal(C.choiceVerificationDecision({ item: reopenedCal, record: inspConfirmed7.eligible.items['choice:2002'], mode: 'normal', now: now + 2000 }).reason, 'window_changed');
});

test('P3-B3-I1-R1 (R1-02): integridad mensual estricta, no-retirada ante respuestas parciales/incompletas/fallidas y retirada acreditada', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const tSec = Math.floor((now - 3600e3) / 1000);
  const makeEv = (eventId, cmid, extra = {}) => ({
    id: eventId, modulename: 'choice', component: 'mod_choice', eventtype: 'open',
    visible: 1, instance: cmid, timestart: tSec, timesort: tSec,
    url: `${origin}/mod/choice/view.php?id=${cmid}`, activityname: `Consulta ${cmid}`,
    course: { id: 7, fullnamedisplay: 'Curso 7' }, ...extra
  });
  const fullMoodleMonth = (year, month, events = [], { startWday = 0, includeDaynames = true } = {}) => {
    const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const firstGregWday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const ydayOf = d => Math.floor((Date.UTC(year, month - 1, d) - Date.UTC(year, 0, 1)) / 86400000);
    const weeks = [];
    let mday = 1;
    let pre = (firstGregWday - startWday + 7) % 7;
    while (mday <= totalDays) {
      const count = Math.min(7 - pre, totalDays - mday + 1);
      const post = 7 - pre - count;
      weeks.push({
        prepadding: Array.from({ length: pre }, (_, i) => i),
        days: Array.from({ length: count }, (_, i) => {
          const dayNum = mday + i;
          const dayEvs = dayNum === 1 ? events : [];
          return {
            mday: dayNum,
            wday: (firstGregWday + dayNum - 1) % 7,
            year,
            yday: ydayOf(dayNum),
            hours: 0, minutes: 0, seconds: 0, timestamp: Math.floor(Date.UTC(year, month - 1, dayNum, 5, 0, 0) / 1000),
            hasevents: dayEvs.length > 0,
            events: dayEvs
          };
        }),
        postpadding: Array.from({ length: post }, (_, i) => i)
      });
      mday += count;
      pre = 0;
    }
    return {
      courseid: 1,
      categoryid: 0,
      view: 'month',
      initialeventsloaded: true,
      date: {
        year,
        mon: month,
        mday: 1,
        wday: firstGregWday,
        yday: ydayOf(1),
        hours: 0, minutes: 0, seconds: 0, timestamp: Math.floor(Date.UTC(year, month - 1, 1, 5, 0, 0) / 1000)
      },
      ...(includeDaynames ? { daynames: Array.from({ length: 7 }, (_, i) => ({ dayno: (startWday + i) % 7 })) } : {}),
      weeks
    };
  };
  const wrap = events => fullMoodleMonth(2026, 11, events);
  let st = C.emptyChoiceAcademicState();
  const repInit = C.analyzeChoiceCalendarMonthResponse(wrap([makeEv(21001, 2001), makeEv(21002, 2002)]), origin, { year: 2026, month: 11 });
  assert.equal(repInit.completeness, 'complete');
  assert.equal(repInit.canRetire, true);
  // Fixture mínimo de una jornada: aporta hechos positivos válidos pero NUNCA declara mes completo ni canRetire:true (R2-02)
  const singleDayPositive = C.analyzeChoiceCalendarMonthResponse({ weeks: [{ days: [{ mday: 1, events: [makeEv(21001, 2001)] }] }] }, origin, { year: 2026, month: 11 });
  assert.equal(singleDayPositive.completeness, 'partial');
  assert.equal(singleDayPositive.canRetire, false);
  assert.equal(singleDayPositive.events.length, 1);
  st = C.mergeChoiceCalendarMonth(st, '2026-11', repInit.events, { origin, userId: '42', now: now - 10_000, ...repInit, activeMonthKeys: ['2026-11'] }).state;
  assert.equal(C.consolidateChoiceCalendar(st.months, origin).activeKeys.size, 2);

  // Casos incompletos/parciales/fallidos que NUNCA deben retirar choice:2001 ni choice:2002:
  const nonRetiringPayloads = [
    ['url: null (repro Codex)', wrap([makeEv(21001, 2001, { url: null })])],
    ['origen ajeno', wrap([makeEv(21001, 2001, { url: `${otherOrigin}/mod/choice/view.php?id=2001` })])],
    ['identidad contradictoria (courseid)', wrap([makeEv(21001, 2001, { courseid: 99 })])],
    ['identidad contradictoria (mismo cmid distinto curso)', wrap([makeEv(21001, 2001, { course: { id: 7 } }), makeEv(21099, 2001, { course: { id: 8 } })])],
    ['semana truncada (days vacío)', { weeks: [{ days: [] }] }],
    ['semana truncada (3 días sin padding)', { weeks: [{ days: [{ events: [] }, { events: [] }, { events: [] }] }] }],
    ['semana truncada (prepadding+days+postpadding != 7)', { weeks: [{ prepadding: [1], days: [{ events: [] }], postpadding: [1] }] }],
    ['colección de eventos ausente', { weeks: [{ days: [{}] }] }],
    ['hasevents:true con events vacío', { weeks: [{ days: [{ hasevents: true, events: [] }] }] }],
    ['weeks vacío', { weeks: [] }],
    ['mes distinto (month_mismatch)', { date: { year: 2026, mon: 12 }, weeks: [{ days: [{ events: [] }] }] }],
    ['respuesta fallida (weeks null)', { weeks: null }]
  ];
  for (const [label, payload] of nonRetiringPayloads) {
    const rep = C.analyzeChoiceCalendarMonthResponse(payload, origin, { year: 2026, month: 11 });
    assert.equal(rep.canRetire, false, `${label}: canRetire debe ser false`);
    const m = C.mergeChoiceCalendarMonth(st, '2026-11', rep.events, { origin, userId: '42', now: now - 5000, ...rep, activeMonthKeys: ['2026-11'] });
    const cal = C.consolidateChoiceCalendar(m.state.months, origin);
    assert.equal(cal.activeKeys.has('choice:2001'), true, `${label}: NO debe retirar choice:2001`);
    assert.equal(cal.activeKeys.has('choice:2002'), true, `${label}: NO debe retirar choice:2002`);
  }

  // Respuesta parcial con 1 válido nuevo (2003) + 1 rechazado (url:null) incorpora 2003 sin retirar 2001/2002
  const repPartial = C.analyzeChoiceCalendarMonthResponse(wrap([makeEv(21003, 2003), makeEv(21001, 2001, { url: null })]), origin, { year: 2026, month: 11 });
  assert.equal(repPartial.completeness, 'partial');
  assert.equal(repPartial.canRetire, false);
  const mPartial = C.mergeChoiceCalendarMonth(st, '2026-11', repPartial.events, { origin, userId: '42', now: now - 4000, ...repPartial, activeMonthKeys: ['2026-11'] });
  const calPartial = C.consolidateChoiceCalendar(mPartial.state.months, origin);
  assert.equal(mPartial.coverage, 'partial');
  assert.deepEqual([...calPartial.activeKeys].sort(), ['choice:2001', 'choice:2002', 'choice:2003']);

  // Llamada directa a mergeChoiceCalendarMonth con url:null en rawEvents tampoco retira
  const directBad = C.mergeChoiceCalendarMonth(st, '2026-11', [makeEv(21001, 2001, { url: null })], { origin, userId: '42', now: now - 3500, activeMonthKeys: ['2026-11'] });
  assert.equal(directBad.canRetire, false);
  assert.equal(C.consolidateChoiceCalendar(directBad.state.months, origin).activeKeys.has('choice:2001'), true);

  // Ausencia acreditada de un único evento (queda solo 2002)
  const repOneGone = C.analyzeChoiceCalendarMonthResponse(wrap([makeEv(21002, 2002)]), origin, { year: 2026, month: 11 });
  assert.equal(repOneGone.canRetire, true);
  const stOneGone = C.mergeChoiceCalendarMonth(st, '2026-11', repOneGone.events, { origin, userId: '42', now: now - 3000, ...repOneGone, activeMonthKeys: ['2026-11'] }).state;
  const calOneGone = C.consolidateChoiceCalendar(stOneGone.months, origin);
  assert.equal(calOneGone.retiredKeys.has('choice:2001'), true);
  assert.equal(calOneGone.activeKeys.has('choice:2002'), true);

  // Ausencia acreditada de ambos eventos (mes legítimamente vacío)
  const repEmpty = C.analyzeChoiceCalendarMonthResponse(wrap([]), origin, { year: 2026, month: 11 });
  assert.equal(repEmpty.completeness, 'complete');
  assert.equal(repEmpty.canRetire, true);
  const mEmpty = C.mergeChoiceCalendarMonth(stOneGone, '2026-11', repEmpty.events, { origin, userId: '42', now: now - 2000, ...repEmpty, activeMonthKeys: ['2026-11'] });
  assert.equal(mEmpty.coverage, 'empty');
  const calEmpty = C.consolidateChoiceCalendar(mEmpty.state.months, origin);
  assert.equal(calEmpty.activeKeys.size, 0);
  assert.deepEqual([...calEmpty.retiredKeys].sort(), ['choice:2001', 'choice:2002']);

  // Recuperación posterior y reactivación + apertura/cierre en meses distintos
  const stReact = C.mergeChoiceCalendarMonth(mEmpty.state, '2026-10', [makeEv(21001, 2001, { eventtype: 'open', timestart: tSec - 86400 * 10 })], { origin, userId: '42', now: now - 1000, activeMonthKeys: ['2026-10', '2026-11'] }).state;
  const stReact2 = C.mergeChoiceCalendarMonth(stReact, '2026-11', [makeEv(21010, 2001, { eventtype: 'close', timestart: tSec + 3600 })], { origin, userId: '42', now, activeMonthKeys: ['2026-10', '2026-11'] }).state;
  const calReact = C.consolidateChoiceCalendar(stReact2.months, origin, { now, activeMonthKeys: ['2026-10', '2026-11'] });
  assert.equal(calReact.activeKeys.has('choice:2001'), true);
  assert.equal(calReact.map.get('choice:2001').openAt, (tSec - 86400 * 10) * 1000);
  assert.equal(calReact.map.get('choice:2001').closeAt, (tSec + 3600) * 1000);
});

test('P3-B3-I1-R1 (R1-04): coherencia mensual explícita entre cache.months y choiceState.months, mes vacío persistido y frescura en contenido idéntico', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const tSec = Math.floor((now - 3600e3) / 1000);
  const ev = {
    id: 41001, modulename: 'choice', component: 'mod_choice', eventtype: 'open',
    visible: 1, instance: 4101, timestart: tSec, url: `${origin}/mod/choice/view.php?id=4101`,
    activityname: 'Consulta R1-04', course: { id: 7, fullnamedisplay: 'Curso 7' }
  };
  let st = C.emptyChoiceAcademicState();
  const mDef = { key: '2026-11', historical: false };
  // 1. unacquired
  const a1 = C.assessChoiceCalendarMonth(mDef, { ordinaryMonth: { t: now - 1000, items: [] }, ordinaryTime: now - 1000, choiceInspected: C.inspectChoiceAcademicState(st, origin, '42', now), now });
  assert.equal(a1.status, 'unacquired');
  assert.equal(a1.needsRecovery, true);

  // 2. Mes inicialmente vacío SÍ se persiste con coverage: 'empty'
  const mEmpty = C.mergeChoiceCalendarMonth(st, '2026-11', [], { origin, userId: '42', now: now - 5000, syncedAt: now - 5000, ordinaryRefAt: now - 5000, activeMonthKeys: ['2026-11'] });
  assert.equal(mEmpty.changed, true);
  assert.equal(mEmpty.coverage, 'empty');
  assert.equal(mEmpty.state.months['2026-11'].coverage, 'empty');
  const aEmpty = C.assessChoiceCalendarMonth(mDef, { ordinaryMonth: { t: now - 5000, items: [] }, ordinaryTime: now - 5000, choiceInspected: C.inspectChoiceAcademicState(mEmpty.state, origin, '42', now), now });
  assert.equal(aEmpty.status, 'empty');
  assert.equal(aEmpty.needsRecovery, false);

  // 3. pending_reconciliation cuando el sello ordinario avanzó más allá del recibo de Choice
  const aPend = C.assessChoiceCalendarMonth(mDef, { ordinaryMonth: { t: now - 1000, items: [] }, ordinaryTime: now - 1000, choiceInspected: C.inspectChoiceAcademicState(mEmpty.state, origin, '42', now), now });
  assert.equal(aPend.status, 'pending_reconciliation');
  assert.equal(aPend.needsRecovery, true);

  // 4. Contenido idéntico con nuevo syncedAt actualiza t y marca metadataChanged:true / contentChanged:false / changed:true
  const mPop = C.mergeChoiceCalendarMonth(mEmpty.state, '2026-11', [ev], { origin, userId: '42', now: now - 3000, syncedAt: now - 3000, ordinaryRefAt: now - 3000, activeMonthKeys: ['2026-11'] });
  const mIdent = C.mergeChoiceCalendarMonth(mPop.state, '2026-11', [ev], { origin, userId: '42', now, syncedAt: now, ordinaryRefAt: now, activeMonthKeys: ['2026-11'] });
  assert.equal(mIdent.contentChanged, false);
  assert.equal(mIdent.metadataChanged, true);
  assert.equal(mIdent.changed, true);
  assert.equal(mIdent.state.months['2026-11'].t, now);
  const aComp = C.assessChoiceCalendarMonth(mDef, { ordinaryMonth: { t: now, items: [] }, ordinaryTime: now, choiceInspected: C.inspectChoiceAcademicState(mIdent.state, origin, '42', now), now });
  assert.equal(aComp.status, 'complete');
  assert.equal(aComp.needsRecovery, false);

  // 5. expired y deferred_clock
  const aExp = C.assessChoiceCalendarMonth(mDef, { ordinaryMonth: { t: now, items: [] }, ordinaryTime: now, choiceInspected: C.inspectChoiceAcademicState(mIdent.state, origin, '42', now + 20 * 60e3), now: now + 20 * 60e3 });
  assert.equal(aExp.status, 'expired');
  assert.equal(aExp.needsRecovery, true);
  const aDef = C.assessChoiceCalendarMonth(mDef, { ordinaryMonth: { t: now, items: [] }, ordinaryTime: now, choiceInspected: C.inspectChoiceAcademicState(mIdent.state, origin, '42', now - 1), now: now - 1 });
  assert.equal(aDef.status, 'deferred_clock');
  assert.equal(aDef.needsRecovery, false);
});

test('P3-B3-I1-R1 (R1-05): ventana activa separada de retención histórica, compactación determinista (24 meses y 500 eventos) y cobertura parcial > 500', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const tSec = Math.floor((now - 3600e3) / 1000);
  const activeWin = C.calendarMonths(now).map(m => m.key);
  const makeEv = (eventId, cmid) => ({
    id: eventId, modulename: 'choice', component: 'mod_choice', eventtype: 'open',
    visible: 1, instance: cmid, timestart: tSec, url: `${origin}/mod/choice/view.php?id=${cmid}`,
    activityname: `Consulta ${cmid}`, course: { id: 7, fullnamedisplay: 'Curso 7' }
  });

  // 1. 24 meses históricos fuera de ventana + registro histórico en items -> admite mes activo nuevo compactando el mes más antiguo
  let st24 = C.emptyChoiceAcademicState();
  for (let i = 0; i < 24; i++) {
    const y = 2023 + Math.floor(i / 12);
    const m = (i % 12) + 1;
    st24 = C.mergeChoiceCalendarMonth(st24, `${y}-${m}`, [makeEv(50000 + i, 5000 + i)], { origin, userId: '42', now: now - 10_000, activeMonthKeys: activeWin }).state;
  }
  const calOldItem = C.consolidateChoiceCalendar(st24.months, origin).map.get('choice:5000');
  st24 = C.mergeChoiceAcademicObservation(st24, calOldItem, { at: now - 9000, observedAt: now - 9000, result: 'confirmed', courseConfirmed: true }, makeObs({
    participation: 'answered', availability: 'closed', editable: 'locked', quality: 'confirmed',
    participationSource: 'yourselection', availabilitySource: 'calendar_window',
    identity: { origin, userId: '42', mod: 'choice', cmid: '5000', courseId: 7 }
  }), { origin, userId: '42', now: now - 9000 }).state;

  const admitted = C.mergeChoiceCalendarMonth(st24, '2026-11', [makeEv(59999, 5999)], { origin, userId: '42', now, activeMonthKeys: activeWin });
  assert.equal(admitted.status, 'written');
  assert.equal(admitted.compactedMonths, 1);
  assert.equal(Object.keys(admitted.state.months).length, 24);
  assert.equal(Object.hasOwn(admitted.state.months, '2023-1'), false, 'Debe compactar el mes histórico fuera de ventana más antiguo');
  assert.equal(Object.hasOwn(admitted.state.months, '2026-11'), true);
  assert.ok(admitted.state.items['choice:5000']?.choice?.lastConfirmedAt, 'Compactar meses históricos NO debe destruir históricos de participación');

  // Consolidación con ventana activa distingue salida natural de ventana de actividad activa y de retirada acreditada
  const calWin = C.consolidateChoiceCalendar(admitted.state.months, origin, { now, activeMonthKeys: activeWin });
  assert.deepEqual([...calWin.activeKeys], ['choice:5999']);
  assert.equal(calWin.retiredKeys.size, 0);
  assert.equal(calWin.outOfWindowKeys.has('choice:5001'), true);
  assert.equal(calWin.outOfWindowMap.get('choice:5001').retirementReason, 'window_exit');
  assert.equal(C.planChoiceChecks([...calWin.items, ...calWin.outOfWindowItems], C.inspectChoiceAcademicState(admitted.state, origin, '42', now), { mode: 'normal', now }).selected.map(s => s.item.key).join(','), 'choice:5999');

  // 2. 500 eventos históricos en un mes + 1 evento válido nuevo -> ingresa el nuevo compactando 1 retirado sin falsear cobertura
  let st500 = C.emptyChoiceAcademicState();
  const ev500 = Array.from({ length: 500 }, (_, i) => makeEv(60000 + i, 6000 + i));
  st500 = C.mergeChoiceCalendarMonth(st500, '2026-11', ev500, { origin, userId: '42', now: now - 5000, activeMonthKeys: activeWin }).state;
  const renew500 = C.mergeChoiceCalendarMonth(st500, '2026-11', [makeEv(69999, 6999)], { origin, userId: '42', now, activeMonthKeys: activeWin });
  assert.equal(renew500.status, 'written');
  assert.equal(renew500.coverage, 'complete');
  assert.equal(renew500.compactedEvents, 1);
  assert.equal(renew500.activeCount, 1);
  assert.equal(renew500.totalEvents, 500);
  const cal500 = C.consolidateChoiceCalendar(renew500.state.months, origin, { now, activeMonthKeys: activeWin });
  assert.equal(cal500.activeKeys.has('choice:6999'), true);
  assert.equal(cal500.activeKeys.size, 1);
  assert.equal(cal500.retiredKeys.size, 499);

  // 3. Respuesta válida que excede 500 eventos nuevos señala cobertura parcial y evita bajas no acreditadas
  const ev501 = Array.from({ length: 501 }, (_, i) => makeEv(70000 + i, 7000 + i));
  const over500 = C.mergeChoiceCalendarMonth(renew500.state, '2026-11', ev501, { origin, userId: '42', now: now + 1000, activeMonthKeys: activeWin });
  assert.equal(over500.truncatedByLimit, true);
  assert.equal(over500.coverage, 'partial');
  assert.equal(over500.canRetire, false);
});

test('P3-B3-I1-R1 (R1-06): equidad por curso, anti-inanición acotada ante llegadas continuas y rondas de continuación de Reverificar todo', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const makeCal = (cmid, courseId, openAt, closeAt, synced = now - 1000) => ({
    key: `choice:${cmid}`, mod: 'choice', cmid: String(cmid), url: `${origin}/mod/choice/view.php?id=${cmid}`,
    name: `Consulta ${cmid}`, courseId, course: `Curso ${courseId}`, openAt, closeAt,
    dateConflict: false, courseConflict: false, retired: false, outOfWindow: false, synced
  });

  // 1. 8 cerradas recientes (6 curso 7 + 2 curso 8): Reverificar todo atiende ambos cursos en Lote 1 y continúa con las 2 restantes en Lote 2
  const eight = [
    ...Array.from({ length: 6 }, (_, i) => makeCal(610 + i, 7, now - (i + 2) * 3600e3, now - (i + 1) * 3600e3)),
    makeCal(620, 8, now - 10 * 3600e3, now - 9 * 3600e3),
    makeCal(621, 8, now - 11 * 3600e3, now - 10 * 3600e3)
  ];
  let stAll = C.emptyChoiceAcademicState();
  const plan1 = C.planChoiceChecks(eight, C.inspectChoiceAcademicState(stAll, origin, '42', now), { mode: 'all', now });
  assert.equal(plan1.selected.length, 6);
  assert.ok(plan1.selected.some(s => s.item.courseId === 8), 'Curso 8 debe entrar desde el primer lote por equidad entre cursos');
  assert.equal(plan1.reverifyRound.remainingAfterPlan, 2);
  for (const { item } of plan1.selected) {
    const obs = makeObs({
      participation: 'answered', availability: 'closed', editable: 'locked', quality: 'confirmed',
      participationSource: 'yourselection', availabilitySource: 'calendar_window',
      identity: { origin, userId: '42', mod: 'choice', cmid: item.cmid, courseId: item.courseId }
    });
    stAll = C.mergeChoiceAcademicObservation(stAll, item, { at: now, observedAt: now, result: 'confirmed', courseConfirmed: true }, obs, { origin, userId: '42', now }).state;
  }
  stAll = C.updateChoiceScheduler(stAll, {
    mode: 'all', plan: plan1, calendarItems: eight, succeeded: plan1.selected.map(s => s.item)
  }, { origin, userId: '42', now }).state;
  const sumAfter1 = C.computeChoiceReverifySummary(eight, C.inspectChoiceAcademicState(stAll, origin, '42', now + 500), now + 500);
  assert.equal(sumAfter1.active, true);
  assert.equal(sumAfter1.attendedCount, 6);
  assert.equal(sumAfter1.remainingCount, 2);
  assert.equal(sumAfter1.completed, false);

  // Lote 2: continuación exacta con las 2 restantes (cero repeticiones) + incorporación de cambio de catálogo (1 nueva)
  const nineWithNew = [...eight, makeCal(622, 8, now - 5 * 3600e3, now - 4 * 3600e3)];
  const plan2 = C.planChoiceChecks(nineWithNew, C.inspectChoiceAcademicState(stAll, origin, '42', now + 1000), { mode: 'all', now: now + 1000 });
  assert.equal(plan2.reverifyRound.isContinuation, true);
  assert.equal(plan2.selected.length, 3, 'Debe continuar exactamente con las 2 pendientes más la 1 nueva del catálogo');
  const seen1 = new Set(plan1.selected.map(s => s.item.key));
  assert.ok(plan2.selected.every(s => !seen1.has(s.item.key)), 'No debe repetir ninguna consulta ya atendida en la ronda');
  stAll = C.updateChoiceScheduler(stAll, {
    mode: 'all', plan: plan2, calendarItems: nineWithNew, succeeded: plan2.selected.map(s => s.item)
  }, { origin, userId: '42', now: now + 1000 }).state;
  const sumDone = C.computeChoiceReverifySummary(nineWithNew, C.inspectChoiceAcademicState(stAll, origin, '42', now + 2000), now + 2000);
  assert.equal(sumDone.active, false);
  assert.equal(sumDone.completed, true);

  // 2. Progreso acotado ante llegadas continuas de mayor prioridad (3 abiertas nuevas por ciclo vs 1 cerrada antigua en otro curso)
  const oldClosed = makeCal(700, 8, now - 25 * 86400e3, now - 20 * 86400e3, now - 1000);
  let stFair = C.emptyChoiceAcademicState();
  let selectedAtCycle = -1;
  for (let cycle = 0; cycle < 10; cycle++) {
    const t = now + cycle * 10_000;
    const freshOpen = [0, 1, 2].map(j => makeCal(710 + cycle * 10 + j, 7, t - 3600e3, t + 3600e3 * (j + 1), t - 100));
    const list = [oldClosed, ...freshOpen];
    const plan = C.planChoiceChecks(list, C.inspectChoiceAcademicState(stFair, origin, '42', t), { mode: 'normal', now: t });
    assert.equal(plan.selected.length, 3, 'Nunca excede presupuesto normal de 3');
    if (plan.selected.some(s => s.item.key === 'choice:700')) {
      selectedAtCycle = cycle;
      break;
    }
    stFair = C.updateChoiceScheduler(stFair, {
      mode: 'normal', plan, calendarItems: list, succeeded: plan.selected.map(s => s.item)
    }, { origin, userId: '42', now: t }).state;
  }
  assert.ok(selectedAtCycle >= 0 && selectedAtCycle <= 3, `La consulta cerrada diferida debe ser atendida en <= 3 ciclos (fue en ciclo ${selectedAtCycle})`);
});

test('P3-B3-I1-R1 (R1-08): elegibilidad temporal estricta del calendario ante retroceso de 1 ms y recuperación exacta sin destruir datos', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const tSec = Math.floor((now - 3600e3) / 1000);
  const evs = [
    { id: 8001, modulename: 'choice', component: 'mod_choice', eventtype: 'open', visible: 1, instance: 8001, timestart: tSec, url: `${origin}/mod/choice/view.php?id=8001`, activityname: 'A', course: { id: 7, fullnamedisplay: 'C7' } },
    { id: 8002, modulename: 'choice', component: 'mod_choice', eventtype: 'open', visible: 1, instance: 8002, timestart: tSec, url: `${origin}/mod/choice/view.php?id=8002`, activityname: 'B', course: { id: 7, fullnamedisplay: 'C7' } }
  ];
  const st = C.mergeChoiceCalendarMonth(C.emptyChoiceAcademicState(), '2026-11', evs, { origin, userId: '42', now, syncedAt: now, activeMonthKeys: ['2026-11'] }).state;

  // Retroceso de 1 ms: 0 meses elegibles, 0 activas proyectadas, 0 retiradas falsas, almacenamiento preservado
  const inspRb = C.inspectChoiceAcademicState(st, origin, '42', now - 1);
  assert.equal(Object.keys(inspRb.eligible.months).length, 0);
  assert.equal(Object.keys(inspRb.deferred.months).length, 1);
  const calEligRb = C.consolidateChoiceCalendar(inspRb.eligible.months, origin, { now: now - 1, activeMonthKeys: ['2026-11'] });
  const calPersRb = C.consolidateChoiceCalendar(inspRb.persisted.months, origin, { now: now - 1, activeMonthKeys: ['2026-11'] });
  assert.equal(calEligRb.activeKeys.size, 0);
  assert.equal(calEligRb.retiredKeys.size, 0);
  assert.equal(calPersRb.activeKeys.size, 0, 'Defensa en profundidad: consolidateChoiceCalendar con now rechaza meses futuros incluso sobre persisted');
  // Intento de sobreescritura del mes diferido bajo retroceso se bloquea conservando el snapshot original
  const mergeRb = C.mergeChoiceCalendarMonth(st, '2026-11', [], { origin, userId: '42', now: now - 1, syncedAt: now - 1, activeMonthKeys: ['2026-11'] });
  assert.equal(mergeRb.status, 'deferred_clock');
  assert.equal(mergeRb.state.months['2026-11'].activeEventIds.length, 2);

  // Recuperación exacta al volver a now: recupera ambas consultas activas intactas
  const inspOk = C.inspectChoiceAcademicState(mergeRb.state, origin, '42', now);
  const calOk = C.consolidateChoiceCalendar(inspOk.eligible.months, origin, { now, activeMonthKeys: ['2026-11'] });
  assert.equal(calOk.activeKeys.size, 2);
});

test('P3-B3-I1-R2 (R2-02): acreditación explícita de cobertura mensual completa (28/29/30/31 días, alineaciones, cambio de año y 6 variantes Codex)', () => {
  const buildMonth = (year, month, eventsByDay = {}, { startWday = 0, includeDaynames = true, includeOptional = true, includeCategoryId = true } = {}) => {
    const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const firstGregWday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const ydayOf = d => Math.floor((Date.UTC(year, month - 1, d) - Date.UTC(year, 0, 1)) / 86400000);
    const weeks = [];
    let mday = 1;
    let pre = (firstGregWday - startWday + 7) % 7;
    while (mday <= totalDays) {
      const count = Math.min(7 - pre, totalDays - mday + 1);
      const post = 7 - pre - count;
      weeks.push({
        prepadding: Array.from({ length: pre }, (_, i) => i),
        days: Array.from({ length: count }, (_, i) => {
          const dNum = mday + i;
          const evs = eventsByDay[dNum] ?? [];
          return {
            mday: dNum,
            ...(includeOptional ? {
              wday: (firstGregWday + dNum - 1) % 7,
              year,
              yday: ydayOf(dNum),
              hours: 0, minutes: 0, seconds: 0, timestamp: Math.floor(Date.UTC(year, month - 1, dNum, 5, 0, 0) / 1000)
            } : {}),
            hasevents: evs.length > 0,
            events: evs
          };
        }),
        postpadding: Array.from({ length: post }, (_, i) => i)
      });
      mday += count;
      pre = 0;
    }
    return {
      courseid: 1,
      ...(includeCategoryId ? { categoryid: 0 } : {}),
      view: 'month',
      initialeventsloaded: true,
      date: {
        year,
        mon: month,
        mday: 1,
        ...(includeOptional ? {
          wday: firstGregWday,
          yday: ydayOf(1),
          hours: 0, minutes: 0, seconds: 0, timestamp: Math.floor(Date.UTC(year, month - 1, 1, 5, 0, 0) / 1000)
        } : {})
      },
      ...(includeDaynames ? { daynames: Array.from({ length: 7 }, (_, i) => ({ dayno: (startWday + i) % 7 })) } : {}),
      weeks
    };
  };

  // Meses de 28 (2026-02), 29 bisiesto (2024-02), 30 (2026-11), 31 (2026-12 y cambio de año 2027-01) y las 7 alineaciones semanales (startWday 0..6)
  for (const [year, month] of [[2026, 2], [2024, 2], [2026, 11], [2026, 12], [2027, 1]]) {
    for (let startWday = 0; startWday <= 6; startWday++) {
      const emptyMonth = buildMonth(year, month, {}, { startWday, includeDaynames: true, includeOptional: true, includeCategoryId: startWday % 2 === 0 });
      const rep = C.analyzeChoiceCalendarMonthResponse(emptyMonth, origin, { year, month });
      assert.equal(rep.completeness, 'complete', `${year}-${month} startWday=${startWday} vacío válido debe ser complete`);
      assert.equal(rep.canRetire, true, `${year}-${month} startWday=${startWday} vacío válido debe acreditar canRetire`);
      assert.deepEqual(rep.structuralIssues, []);
    }
  }

  // Sembrar mes poblado (noviembre 2026) con choice:3001
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const ts = Math.floor(Date.UTC(2026, 10, 15, 18, 0, 0) / 1000);
  const ev3001 = {
    id: 31001, modulename: 'choice', component: 'mod_choice', eventtype: 'close', visible: 1,
    instance: 3001, timestart: ts, timesort: ts + 90,
    url: `${origin}/mod/choice/view.php?id=3001`, activityname: 'Consulta R2-02',
    course: { id: 7, fullnamedisplay: 'Curso 7' }
  };
  let st = C.emptyChoiceAcademicState();
  const fullPop = buildMonth(2026, 11, { 15: [ev3001] });
  const repPop = C.analyzeChoiceCalendarMonthResponse(fullPop, origin, { year: 2026, month: 11 });
  assert.equal(repPop.completeness, 'complete');
  assert.equal(repPop.canRetire, true);
  st = C.mergeChoiceCalendarMonth(st, '2026-11', repPop.events, { origin, userId: '42', now: now - 5000, ...repPop, activeMonthKeys: ['2026-11'] }).state;
  assert.equal(C.consolidateChoiceCalendar(st.months, origin).activeKeys.has('choice:3001'), true);

  // Las 6 reproducciones exactas de Codex sobre noviembre 2026: ninguna puede retirar choice:3001 ni guardar coverage:'empty'
  const baseWeeks = buildMonth(2026, 11, {}, { startWday: 0 }).weeks;
  const sixCodexPayloads = [
    ['1. una única semana válida', { date: { year: 2026, mon: 11 }, weeks: [baseWeeks[0]] }],
    ['2. semanas duplicadas', { date: { year: 2026, mon: 11 }, weeks: [baseWeeks[0], baseWeeks[0], baseWeeks[2], baseWeeks[3], baseWeeks[4]] }],
    ['3. días duplicados', { date: { year: 2026, mon: 11 }, weeks: [{ ...baseWeeks[0], days: [baseWeeks[0].days[0], baseWeeks[0].days[0], ...baseWeeks[0].days.slice(2)] }, ...baseWeeks.slice(1)] }],
    ['4. una semana omitida', { date: { year: 2026, mon: 11 }, weeks: [baseWeeks[0], baseWeeks[1], baseWeeks[3], baseWeeks[4]] }],
    ['5. semanas fuera de orden', { date: { year: 2026, mon: 11 }, weeks: [baseWeeks[1], baseWeeks[0], baseWeeks[2], baseWeeks[3], baseWeeks[4]] }],
    ['6. padding incompatible', {
      date: { year: 2026, mon: 11 },
      weeks: [
        { prepadding: [0, 1], days: baseWeeks[0].days.slice(0, 5), postpadding: [] },
        { prepadding: [0], days: [...baseWeeks[0].days.slice(5), ...baseWeeks[1].days.slice(0, 4)], postpadding: [] },
        ...baseWeeks.slice(2)
      ]
    }]
  ];
  for (const [label, payload] of sixCodexPayloads) {
    const rep = C.analyzeChoiceCalendarMonthResponse(payload, origin, { year: 2026, month: 11 });
    assert.equal(rep.canRetire, false, `${label}: canRetire debe ser false`);
    assert.notEqual(rep.completeness, 'complete', `${label}: completeness no puede ser complete`);
    const m = C.mergeChoiceCalendarMonth(st, '2026-11', rep.events, { origin, userId: '42', now, ...rep, activeMonthKeys: ['2026-11'] });
    assert.notEqual(m.coverage, 'empty', `${label}: nunca puede guardar coverage:'empty'`);
    assert.equal(C.consolidateChoiceCalendar(m.state.months, origin).activeKeys.has('choice:3001'), true, `${label}: NO debe retirar choice:3001`);
  }

  // Respuesta incompleta con 1 evento positivo nuevo (3002) en 1 sola semana incorpora 3002 sin retirar 3001
  const ev3002 = { ...ev3001, id: 31002, instance: 3002, url: `${origin}/mod/choice/view.php?id=3002` };
  const oneWeekWithNew = { date: { year: 2026, mon: 11 }, weeks: [{ ...baseWeeks[0], days: [{ ...baseWeeks[0].days[0], hasevents: true, events: [ev3002] }, ...baseWeeks[0].days.slice(1)] }] };
  const repOneWeekNew = C.analyzeChoiceCalendarMonthResponse(oneWeekWithNew, origin, { year: 2026, month: 11 });
  assert.equal(repOneWeekNew.completeness, 'partial');
  assert.equal(repOneWeekNew.canRetire, false);
  const mOneWeekNew = C.mergeChoiceCalendarMonth(st, '2026-11', repOneWeekNew.events, { origin, userId: '42', now, ...repOneWeekNew, activeMonthKeys: ['2026-11'] });
  const calOneWeekNew = C.consolidateChoiceCalendar(mOneWeekNew.state.months, origin);
  assert.deepEqual([...calOneWeekNew.activeKeys].sort(), ['choice:3001', 'choice:3002']);

  // Mes completo vacío sí acredita desaparición y guarda coverage:'empty'
  const repTrueEmpty = C.analyzeChoiceCalendarMonthResponse(buildMonth(2026, 11, {}), origin, { year: 2026, month: 11 });
  assert.equal(repTrueEmpty.completeness, 'complete');
  assert.equal(repTrueEmpty.canRetire, true);
  const mTrueEmpty = C.mergeChoiceCalendarMonth(st, '2026-11', repTrueEmpty.events, { origin, userId: '42', now: now + 1000, ...repTrueEmpty, activeMonthKeys: ['2026-11'] });
  assert.equal(mTrueEmpty.coverage, 'empty');
  assert.equal(C.consolidateChoiceCalendar(mTrueEmpty.state.months, origin).activeKeys.size, 0);
  assert.equal(C.consolidateChoiceCalendar(mTrueEmpty.state.months, origin).retiredKeys.has('choice:3001'), true);
});

test('R3-C C: el resultado acreditado y el gasto de red se reducen por intento, ronda y época concreta', () => {
  const now = Date.UTC(2026, 10, 20, 15);
  const key = 'choice:801';
  const other = 'choice:802';
  const epoch = { courseId: 7, generation: 2, updatedAt: now - 1 };
  const record = { binding: { courseId: 7, generation: 2 }, attempt: { result: 'confirmed', courseConfirmed: true } };
  const context = { eligible: { bindingEpochs: { [key]: epoch, [other]: epoch }, items: { [key]: record } } };
  const attempt = (disposition, extra = {}) => ({ key, courseId: 7, generation: 2, epoch, disposition, roundId: now, dispatched: true, ...extra });
  const failure = attempt('failed');
  const accepted = attempt('accepted');
  const persisted = attempt('persisted');
  const remaining = attempt('failed', { key: other });
  const stale = attempt('failed', { epoch: { ...epoch, updatedAt: now - 2 } });
  const staleOther = attempt('failed', { key: other, epoch: { ...epoch, updatedAt: now - 2 } });
  const rejectedShared = attempt('shared', { key: other, dispatched: false });
  const individual = attempt('persisted', { roundId: null });
  const full = attempt('deferred', { dispatched: false });
  const privateResults = C.reduceChoiceAttempts([failure, accepted], context, now, { privateCandidate: true });
  assert.deepEqual(privateResults.succeeded, [accepted]);
  assert.deepEqual(privateResults.failed, []);
  assert.deepEqual(C.reduceChoiceAttempts([failure, accepted], context, now).failed, [failure]);
  const results = C.reduceChoiceAttempts([failure, persisted, stale, remaining, rejectedShared, individual, full], context, now);
  assert.equal(results.dispatched.length, 4);
  assert.deepEqual(results.succeeded, [persisted]);
  assert.deepEqual(results.failed, [remaining]);
  assert.deepEqual(C.reduceChoiceAttempts([staleOther], context, now).failed, []);
  const shared = attempt('shared', { dispatched: false });
  assert.deepEqual(C.reduceChoiceAttempts([failure, shared], context, now), {
    dispatched: [failure], succeeded: [shared], failed: []
  });
});

test('R3-C B: omisión mensual conserva una ronda y su progreso hasta la adquisición completa', () => {
  const now = Date.UTC(2026, 10, 20, 15);
  const month = '2026-11';
  const second = now / 1000 - 3600;
  const event = (id, cmid) => ({
    id, instance: cmid, url: origin + '/mod/choice/view.php?id=' + cmid,
    modulename: 'choice', component: 'mod_choice', eventtype: 'close',
    visible: 1, timestart: second, timesort: second, activityname: 'Sintética',
    course: { id: 7, fullnamedisplay: 'Curso sintético' }
  });
  const first = Array.from({ length: 500 }, (_, i) => event(50000 + i, 901));
  const window = [month];
  const acquire = (state, events, t, completeness) => C.mergeChoiceCalendarMonth(state, month, events, {
    origin, userId: '42', now: t, activeMonthKeys: window, completeness
  }).state;
  const inspect = (state, t) => C.inspectChoiceAcademicState(state, origin, '42', t);
  const identify = (state, t) => C.consolidateChoiceCalendar(state.months, origin, { now: t, activeMonthKeys: window }).items;
  const planAll = (state, items, t) => C.planChoiceChecks(items, inspect(state, t), { mode: 'all', now: t });
  const advance = (state, calendarItems, plan, succeeded, t) => C.updateChoiceScheduler(state, {
    mode: 'all', plan, calendarItems, succeeded
  }, { origin, userId: '42', now: t }).state;

  let state = acquire(C.emptyChoiceAcademicState(), first, now - 1, 'complete');
  state = acquire(state, [event(51000, 902)], now, 'partial');
  assert.equal(state.months[month].activeEventIds.length, 500);
  assert.equal(state.months[month].capacityOmitted, 1);
  const items = identify(state, now);
  const initial = planAll(state, items, now);
  assert.deepEqual(initial.selected.map(({ item }) => item.key), ['choice:901']);
  const known = { key: 'choice:901', courseId: 7, generation: initial.selected[0].plannedGeneration };
  const round = advance(state, items, initial, [known], now);
  assert.equal(round.scheduler.reverifyRound.state, 'deferred');
  assert.equal(round.scheduler.lastCompletedRound, null);
  const id = round.scheduler.reverifyRound.id;

  state = acquire(JSON.parse(JSON.stringify(round)), [], now + 1, 'partial');
  assert.equal(state.months[month].capacityOmitted, 1);
  const summary = C.computeChoiceReverifySummary(items, inspect(state, now + 1), now + 1);
  assert.deepEqual([summary.roundId, summary.attendedCount, summary.remainingCount, summary.deferReason], [id, 1, 0, 'calendar_capacity']);

  const emptyPlan = planAll(state, [], now + 1);
  assert.deepEqual([emptyPlan.selected.length, emptyPlan.reverifyRound.roundId], [0, id]);
  const unknownOnly = { ...state, scheduler: C.emptyChoiceAcademicState().scheduler };
  const unknownPlan = planAll(unknownOnly, [], now + 1);
  const unknownRound = advance(unknownOnly, [], unknownPlan, [], now + 1);
  assert.ok(unknownRound.scheduler.reverifyRound);
  assert.equal(unknownRound.scheduler.reverifyRound.state, 'deferred');

  state = acquire(state, first, now + 2, 'complete');
  assert.equal(state.months[month].capacityOmitted, undefined);
  const resolvedItems = identify(state, now + 2);
  const continuation = planAll(state, resolvedItems, now + 2);
  assert.equal(continuation.reverifyRound.roundId, id);
  assert.equal(continuation.selected.length, 0);
  state = advance(state, resolvedItems, continuation, [], now + 2);
  assert.equal(state.scheduler.lastCompletedRound.id, id);
  assert.equal(state.scheduler.reverifyRound, null);
});

test('R3-C B: la apertura futura ocupa su ámbito al vencer y el rollover conserva la evidencia histórica', () => {
  const now = Date.UTC(2026, 10, 20, 15);
  const month = '2026-11';
  const raw = {
    id: 54000, instance: 905, url: origin + '/mod/choice/view.php?id=905',
    modulename: 'choice', component: 'mod_choice', eventtype: 'open', visible: 1,
    timestart: now / 1000 + 1, timesort: now / 1000 + 1,
    activityname: 'Sintética', course: { id: 7, fullnamedisplay: 'Curso sintético' }
  };
  const opts = { origin, userId: '42', now };
  const state = C.mergeChoiceCalendarMonth(C.emptyChoiceAcademicState(), month, [raw], opts).state;
  const inspect = (state, t) => C.inspectChoiceAcademicState(state, origin, '42', t);
  const items = C.consolidateChoiceCalendar(state.months, origin, { now }).items;
  const plan = C.planChoiceChecks(items, inspect(state, now), { mode: 'all', now });
  assert.equal(plan.selected.length, 0);
  assert.equal(plan.reverifyRound.active, false);
  const omitted = { ...state, months: { [month]: { ...state.months[month], capacityOmitted: 1 } } };
  const omittedPlan = C.planChoiceChecks(items, inspect(omitted, now), { mode: 'all', now });
  const withOmission = C.updateChoiceScheduler(omitted, {
    mode: 'all', plan: omittedPlan, calendarItems: items
  }, opts).state;
  assert.equal(withOmission.scheduler.reverifyRound.state, 'deferred');
  assert.equal(C.computeChoiceReverifySummary(items, inspect(withOmission, now), now).deferredCount, 0);
  const id = withOmission.scheduler.reverifyRound.id;
  const opened = C.planChoiceChecks(items, inspect(withOmission, now + 1000), { mode: 'all', now: now + 1000 });
  assert.equal(opened.reverifyRound.roundId, id);
  assert.deepEqual(opened.selected.map(({ item }) => item.key), ['choice:905']);

  const rollover = Date.UTC(2027, 2, 1, 15);
  const consolidated = C.consolidateChoiceCalendar(withOmission.months, origin, { now: rollover });
  assert.equal(consolidated.outOfWindowKeys.has('choice:905'), true);
  assert.equal(consolidated.retiredKeys.has('choice:905'), false);
  const next = C.planChoiceChecks(consolidated.items, inspect(withOmission, rollover), { mode: 'all', now: rollover });
  assert.equal(next.reverifyRound.coverageBlocked, false);
  const closed = C.updateChoiceScheduler(withOmission, {
    mode: 'all', plan: next, calendarItems: consolidated.items
  }, { ...opts, now: rollover }).state;
  assert.equal(closed.scheduler.lastCompletedRound.id, id);
  assert.deepEqual(closed.months[month].activeEventIds, state.months[month].activeEventIds);
});

test('R3-C A: un recibo de Choice necesita comprobantes de adquisición y orden cruzado', () => {
  const now = Date.UTC(2026, 10, 20);
  const month = C.calendarMonths(now).find(m => m.key === '2026-11');
  const t = now - 10;
  const pending = 'pending_reconciliation';
  const valid = { t, coverage: 'empty', events: [], activeEventIds: [], completeAt: t, lastAttemptAt: t };
  const status = (receipt, when = now) => {
    const raw = C.emptyChoiceAcademicState();
    raw.months[month.key] = receipt;
    const first = C.inspectChoiceAcademicState(raw, origin, '42', when);
    const reread = C.inspectChoiceAcademicState(JSON.parse(JSON.stringify(first.persisted)), origin, '42', when);
    assert.deepEqual(first.persisted, reread.persisted);
    return C.assessChoiceCalendarMonth(month, {
      ordinaryMonth: { t, items: [] }, ordinaryTime: t, choiceInspected: reread, now: when
    });
  };
  assert.equal(status(valid).status, 'empty');
  assert.equal(status({ ...valid, ordinaryRefAt: 0 }).status, 'empty');
  assert.equal(status({ ...valid, ordinaryRefAt: t, lastAttemptAt: now }).status, 'empty');
  for (const marks of [
    { completeAt: t + 1, lastAttemptAt: now }, { lastAttemptAt: t - 1 },
    { ordinaryRefAt: t + 1 }, { completeAt: undefined }, { lastAttemptAt: undefined },
    { coverage: undefined }, { coverage: 'complete' }, { completeAt: 0 }, { lastAttemptAt: 0 },
    ...[-1, 1.5, Infinity, NaN, '42', null, Number.MAX_SAFE_INTEGER].map(value => ({ ordinaryRefAt: value }))
  ]) {
    const actual = status({ ...valid, ...marks });
    assert.equal(actual.status, pending, JSON.stringify(marks));
    assert.equal(actual.recoveryEligible, true);
  }
  for (const marks of [{ completeAt: now + 1 }, { ordinaryRefAt: now + 1 }, { lastAttemptAt: now + 1 }]) {
    const receipt = { ...valid, ...marks };
    assert.equal(status(receipt).status, 'deferred_clock');
    assert.equal(status(receipt, now + 1).status, marks.lastAttemptAt ? 'empty' : pending);
  }
});

test('R3-C A: seis meses continuamente elegibles rotan por turno aunque fallen los POST', () => {
  const now = Date.UTC(2026, 10, 20);
  const months = C.calendarMonths(now);
  const keys = months.map(m => m.key);
  for (const q of [1, 2]) {
    let state = C.emptyChoiceAcademicState();
    const seen = [];
    for (let cycle = 0; cycle < Math.ceil(keys.length / q); cycle++) {
      const t = now + cycle * 61 * 60_000;
      const cacheMonths = Object.fromEntries(keys.map(key => [key, { t, items: [] }]));
      const choose = () => C.selectChoiceRecoveryMonths(months, {
        cacheMonths, now: t, limit: q,
        choiceInspected: C.inspectChoiceAcademicState(state, origin, '42', t)
      }).selectedKeys;
      const selection = choose();
      assert.deepEqual(choose(), selection, 'Planificar no consume el turno');
      assert.equal(selection.length, q);
      for (const mk of selection) {
        state = C.recordChoiceMonthDispatch(state, mk, keys);
        const failed = C.mergeChoiceCalendarMonth(state, mk, [], {
          origin, userId: '42', now: t, completeness: 'failed'
        });
        assert.equal(failed.changed, false);
        assert.deepEqual(failed.state.scheduler.monthRecoverySeq, state.scheduler.monthRecoverySeq);
        state = JSON.parse(JSON.stringify(failed.state));
        seen.push(mk);
      }
    }
    assert.deepEqual(seen, [...keys].sort((a, b) => a.localeCompare(b, 'en')));
    assert.deepEqual(Object.keys(state.months), [], 'Un intento fallido no fabrica un recibo');
  }
});

test('P3-B3-I1-R2 (R2-03): recibos incompatibles, intervalo conservador acotado y progreso justo sin inanición entre 6 meses', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const win6 = C.calendarMonths(now);
  const curDef = win6.find(m => !m.historical);

  // 1. ordinaryRefAt > choice.t es incompatible y NUNCA acredita cobertura sincronizada
  const badRefRaw = {
    schema: 1, policy: { academicEnabled: true, autoVerifyEnabled: true },
    months: { [curDef.key]: { t: now - 20_000, coverage: 'complete', ordinaryRefAt: now - 5000, events: [], activeEventIds: [] } },
    items: {}, historyByIdentity: {}
  };
  const inspBadRef = C.inspectChoiceAcademicState(badRefRaw, origin, '42', now);
  const aBadRef = C.assessChoiceCalendarMonth(curDef, { ordinaryMonth: { t: now - 10_000, items: [] }, ordinaryTime: now - 10_000, choiceInspected: inspBadRef, now });
  assert.equal(aBadRef.receiptIncompatible, true);
  assert.equal(aBadRef.status, 'pending_reconciliation');
  assert.equal(aBadRef.needsRecovery, true);
  assert.equal(aBadRef.recoveryEligible, true);

  // 2. Recibo futuro (ordinaryRefAt > now) difiere el mes (deferred_clock)
  const futRefRaw = {
    schema: 1, policy: { academicEnabled: true, autoVerifyEnabled: true },
    months: { [curDef.key]: { t: now - 20_000, coverage: 'complete', ordinaryRefAt: now + 1, events: [], activeEventIds: [] } },
    items: {}, historyByIdentity: {}
  };
  const inspFutRef = C.inspectChoiceAcademicState(futRefRaw, origin, '42', now);
  assert.equal(C.assessChoiceCalendarMonth(curDef, { ordinaryMonth: { t: now - 10_000, items: [] }, ordinaryTime: now - 10_000, choiceInspected: inspFutRef, now }).status, 'deferred_clock');

  // 3. 5+ ciclos con respuestas incompletas persistentes sobre 6 meses vigentes: TODOS los 6 meses reciben oportunidad sin ráfagas
  const cacheMonths = Object.fromEntries(win6.map(m => [m.key, { t: now - 5000, items: [] }]));
  const calendarTimes = Object.fromEntries(win6.map(m => [m.key, now - 5000]));
  let st = C.emptyChoiceAcademicState();
  const postsPerMonth = Object.fromEntries(win6.map(m => [m.key, 0]));
  const postsPerCycle = [];
  for (let cycle = 0; cycle < 6; cycle++) {
    const tCycle = now + cycle * 60_000; // 1 min entre ciclos
    const inspC = C.inspectChoiceAcademicState(st, origin, '42', tCycle);
    const sel = C.selectChoiceRecoveryMonths(win6, {
      cacheMonths, calendarTimes, calendarRefreshes: {}, failures: {},
      choiceInspected: inspC, mode: 'normal', requestedAt: tCycle, now: tCycle
    });
    assert.ok(sel.selectedKeys.length <= 2, 'Máximo 2 POST por ciclo normal');
    postsPerCycle.push(sel.selectedKeys.length);
    for (const mk of sel.selectedKeys) {
      postsPerMonth[mk]++;
      st = C.recordChoiceMonthDispatch(st, mk, win6.map(m => m.key));
      st = C.mergeChoiceCalendarMonth(st, mk, [], {
        origin, userId: '42', now: tCycle, syncedAt: tCycle,
        completeness: 'incomplete', canRetire: false, structuralIssues: ['incomplete_month_days'],
        ordinaryRefAt: tCycle, activeMonthKeys: win6.map(m => m.key)
      }).state;
    }
  }
  // En los primeros 3 ciclos se visitan los 6 meses distintos (incluyendo los 3 históricos); ninguno sufre inanición!
  for (const m of win6) {
    assert.ok(postsPerMonth[m.key] >= 1, `Mes ${m.key} debe recibir al menos una oportunidad`);
    assert.ok(postsPerMonth[m.key] <= 2, `Mes ${m.key} no debe sufrir ráfagas repetitivas (${postsPerMonth[m.key]})`);
  }

  // 4. Vencimiento exacto del intervalo de reintento (nextRetryAt - 1 bloqueado, nextRetryAt exacto elegible; nunca acredita frescura completa)
  const retryTarget = st.months[curDef.key].nextRetryAt;
  assert.ok(Number.isSafeInteger(retryTarget));
  const inspBeforeExp = C.inspectChoiceAcademicState(st, origin, '42', retryTarget - 1);
  const aBeforeExp = C.assessChoiceCalendarMonth(curDef, { ordinaryMonth: cacheMonths[curDef.key], ordinaryTime: now - 5000, choiceInspected: inspBeforeExp, now: retryTarget - 1 });
  assert.equal(aBeforeExp.status, 'incomplete');
  assert.equal(aBeforeExp.needsRecovery, true, 'El intervalo nunca acredita frescura completa');
  assert.equal(aBeforeExp.recoveryEligible, false);
  const inspAtExp = C.inspectChoiceAcademicState(st, origin, '42', retryTarget);
  const aAtExp = C.assessChoiceCalendarMonth(curDef, { ordinaryMonth: cacheMonths[curDef.key], ordinaryTime: now - 5000, choiceInspected: inspAtExp, now: retryTarget });
  assert.equal(aAtExp.status, 'incomplete');
  assert.equal(aAtExp.needsRecovery, true);
  assert.equal(aAtExp.recoveryEligible, true, 'Exactamente en nextRetryAt vuelve a ser elegible');

  // 5. Periodic respeta límite máximo de 1 POST y 0 POST cuando todos los meses son completos y vigentes
  const selPer = C.selectChoiceRecoveryMonths(win6, {
    cacheMonths, calendarTimes, calendarRefreshes: {}, failures: {},
    choiceInspected: C.inspectChoiceAcademicState(C.emptyChoiceAcademicState(), origin, '42', now),
    mode: 'periodic', requestedAt: now, now
  });
  assert.equal(selPer.selectedKeys.length, 1);

  let stFull = C.emptyChoiceAcademicState();
  for (const m of win6) {
    stFull = C.mergeChoiceCalendarMonth(stFull, m.key, [], {
      origin, userId: '42', now, syncedAt: now, completeness: 'complete', canRetire: true,
      ordinaryRefAt: now, activeMonthKeys: win6.map(x => x.key)
    }).state;
  }
  const selDone = C.selectChoiceRecoveryMonths(win6, {
    cacheMonths, calendarTimes, calendarRefreshes: {}, failures: {},
    choiceInspected: C.inspectChoiceAcademicState(stFull, origin, '42', now + 1000),
    mode: 'normal', requestedAt: now + 1000, now: now + 1000
  });
  assert.equal(selDone.selectedKeys.length, 0, 'Cero POST extraordinarios con cobertura completa y vigente');
});

test('P3-B3-I1-R2 (R2-04): compactación sin falsas desapariciones (500+1 parcial, 499+2, 501 frescos, saturación histórica y recuperación)', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const tSec = Math.floor((now - 3600e3) / 1000);
  const makeEv = (eventId, cmid, extra = {}) => ({
    id: eventId, modulename: 'choice', component: 'mod_choice', eventtype: 'close',
    visible: 1, instance: cmid, timestart: tSec, timesort: tSec,
    url: `${origin}/mod/choice/view.php?id=${cmid}`, activityname: `Consulta ${cmid}`,
    course: { id: 7, fullnamedisplay: 'Curso 7' }, ...extra
  });

  // A. 500 activos previos + 1 evento positivo nuevo en respuesta parcial: CERO activos previos expulsados, 1 descartado por capacidad
  const evs500 = Array.from({ length: 500 }, (_, i) => makeEv(40001 + i, 6001 + i));
  let st = C.mergeChoiceCalendarMonth(C.emptyChoiceAcademicState(), '2026-11', evs500, {
    origin, userId: '42', now: now - 10_000, completeness: 'complete', canRetire: true, activeMonthKeys: ['2026-11']
  }).state;
  const m500Plus1 = C.mergeChoiceCalendarMonth(st, '2026-11', [makeEv(49999, 9999)], {
    origin, userId: '42', now: now - 5000, completeness: 'partial', canRetire: false, rejectedCount: 1, activeMonthKeys: ['2026-11']
  });
  assert.equal(m500Plus1.coverage, 'partial');
  assert.equal(m500Plus1.canRetire, false);
  assert.equal(m500Plus1.truncatedByLimit, true);
  assert.equal(m500Plus1.omittedByCapacity, 1);
  assert.equal(m500Plus1.membershipUncertain, true);
  assert.equal(m500Plus1.activeCount, 500);
  assert.equal(m500Plus1.totalEvents, 500);
  const cal500Plus1 = C.consolidateChoiceCalendar(m500Plus1.state.months, origin, { now: now - 5000, activeMonthKeys: ['2026-11'] });
  for (let i = 0; i < 500; i++) {
    assert.equal(cal500Plus1.activeKeys.has(`choice:${6001 + i}`), true, `Activo previo choice:${6001 + i} no puede desaparecer`);
  }
  assert.equal(cal500Plus1.activeKeys.has('choice:9999'), false, 'No fabrica membresía si excedió capacidad');
  assert.equal(cal500Plus1.capacityOmittedTotal, 1);
  assert.equal(cal500Plus1.hasCapacityUncertainty, true);
  assert.equal(cal500Plus1.uncertainMonthKeys.has('2026-11'), true);

  // B. 499 activos previos + 2 nuevos: conserva los 499, admite 1 nuevo y reporta 1 omitido por capacidad
  const evs499 = evs500.slice(0, 499);
  const st499 = C.mergeChoiceCalendarMonth(C.emptyChoiceAcademicState(), '2026-11', evs499, {
    origin, userId: '42', now: now - 10_000, completeness: 'complete', canRetire: true, activeMonthKeys: ['2026-11']
  }).state;
  const m499Plus2 = C.mergeChoiceCalendarMonth(st499, '2026-11', [makeEv(49001, 9001), makeEv(49002, 9002)], {
    origin, userId: '42', now: now - 5000, completeness: 'partial', canRetire: false, activeMonthKeys: ['2026-11']
  });
  assert.equal(m499Plus2.activeCount, 500);
  assert.equal(m499Plus2.omittedByCapacity, 1);
  assert.equal(m499Plus2.coverage, 'partial');
  const cal499Plus2 = C.consolidateChoiceCalendar(m499Plus2.state.months, origin, { now: now - 5000, activeMonthKeys: ['2026-11'] });
  assert.equal(cal499Plus2.activeKeys.has('choice:9001'), true);
  assert.equal(cal499Plus2.activeKeys.has('choice:9002'), false);
  assert.equal(cal499Plus2.activeKeys.has('choice:6499'), true);

  // C. Respuesta con 501 frescos cuando ya había activos previos con IDs altos: preserva activos previos y reporta 1 omitido
  const stHighActive = C.mergeChoiceCalendarMonth(C.emptyChoiceAcademicState(), '2026-11', [makeEv(99990, 9990)], {
    origin, userId: '42', now: now - 10_000, completeness: 'complete', canRetire: true, activeMonthKeys: ['2026-11']
  }).state;
  const evs501 = [...evs500, makeEv(99990, 9990)];
  const mFresh501 = C.mergeChoiceCalendarMonth(stHighActive, '2026-11', evs501, {
    origin, userId: '42', now: now - 5000, completeness: 'complete', canRetire: true, activeMonthKeys: ['2026-11']
  });
  assert.equal(mFresh501.coverage, 'partial');
  assert.equal(mFresh501.canRetire, false);
  assert.equal(mFresh501.omittedByCapacity, 1);
  assert.equal(C.consolidateChoiceCalendar(mFresh501.state.months, origin).activeKeys.has('choice:9990'), true, 'Activo previo de ID alto preservado en 501 frescos');

  // D. Saturación con 500 históricos retirados: admite nuevo evento activo compactando solo el histórico retirado más antiguo
  const stAllRetired = C.mergeChoiceCalendarMonth(st, '2026-11', [], {
    origin, userId: '42', now: now - 6000, completeness: 'complete', canRetire: true, activeMonthKeys: ['2026-11']
  }).state;
  assert.equal(stAllRetired.months['2026-11'].activeEventIds.length, 0);
  assert.equal(stAllRetired.months['2026-11'].events.length, 500);
  const mAdmitOverRetired = C.mergeChoiceCalendarMonth(stAllRetired, '2026-11', [makeEv(49999, 9999)], {
    origin, userId: '42', now: now - 3000, completeness: 'partial', canRetire: false, activeMonthKeys: ['2026-11']
  });
  assert.equal(mAdmitOverRetired.omittedByCapacity, 0);
  assert.equal(mAdmitOverRetired.compactedEvents, 1);
  assert.equal(C.consolidateChoiceCalendar(mAdmitOverRetired.state.months, origin).activeKeys.has('choice:9999'), true);

  // E. Recuperación de cobertura, retirada acreditada posterior y reaparición de evento previamente omitido
  const reducedWith9999 = [...evs500.slice(2), makeEv(49999, 9999)]; // 499 eventos activos (498 previos + 9999) + 1 cupo para histórico retirado
  const mRecovered = C.mergeChoiceCalendarMonth(m500Plus1.state, '2026-11', reducedWith9999, {
    origin, userId: '42', now, completeness: 'complete', canRetire: true, activeMonthKeys: ['2026-11']
  });
  assert.equal(mRecovered.coverage, 'complete');
  assert.equal(mRecovered.canRetire, true);
  assert.equal(mRecovered.omittedByCapacity, 0);
  assert.equal(mRecovered.compactedEvents, 1);
  assert.equal(mRecovered.membershipUncertain, false);
  const calRec = C.consolidateChoiceCalendar(mRecovered.state.months, origin, { now, activeMonthKeys: ['2026-11'] });
  assert.equal(calRec.activeKeys.has('choice:9999'), true, 'Evento previamente omitido reaparece al liberarse capacidad');
  assert.equal(calRec.activeKeys.has('choice:6001'), false);
  assert.equal(calRec.activeKeys.has('choice:6002'), false);
  assert.equal(calRec.retiredKeys.has('choice:6002'), true, 'Retirada acreditada tras respuesta completa');
  assert.equal(calRec.hasCapacityUncertainty, false);
});

test('P3-B3-I1-R2 (R2-05): invalidación persistente de identidad y ventana (7->8->7 sin GET, reapertura->reversión, tardías y conflictos)', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const openSec = Math.floor((now - 7200e3) / 1000);
  const closeSec1 = Math.floor((now - 1800e3) / 1000);
  const closeSec2 = Math.floor((now + 7200e3) / 1000);
  const ev = (courseId, closeSec = closeSec1, extra = {}) => ({
    id: 25001, modulename: 'choice', component: 'mod_choice', eventtype: 'close',
    visible: 1, instance: 2501, timestart: closeSec, timesort: closeSec,
    url: `${origin}/mod/choice/view.php?id=2501`, activityname: 'Consulta R2-05',
    course: { id: courseId, fullnamedisplay: `Curso ${courseId}` }, ...extra
  });
  const obs7 = makeObs({
    participation: 'answered', availability: 'closed', editable: 'locked', quality: 'confirmed',
    participationSource: 'yourselection', availabilitySource: 'calendar_window',
    identity: { origin, userId: '42', mod: 'choice', cmid: '2501', courseId: 7 }
  });

  // 1. Confirmar en curso 7 (generación 1)
  let st = C.emptyChoiceAcademicState();
  st = C.mergeChoiceCalendarMonth(st, '2026-11', [ev(7)], { origin, userId: '42', now: now - 20_000, activeMonthKeys: ['2026-11'] }).state;
  const cal7Init = C.consolidateChoiceCalendar(st.months, origin, { now: now - 20_000, activeMonthKeys: ['2026-11'] }).map.get('choice:2501');
  st = C.mergeChoiceAcademicObservation(st, cal7Init, { at: now - 19_000, observedAt: now - 19_000, result: 'confirmed', courseConfirmed: true }, obs7, { origin, userId: '42', now: now - 19_000 }).state;
  assert.equal(st.bindingEpochs['choice:2501'].generation, 1);
  assert.equal(st.items['choice:2501'].binding.generation, 1);
  assert.equal(C.projectChoiceAcademicRecord(C.inspectChoiceAcademicState(st, origin, '42', now - 18_000), cal7Init, now - 18_000).confirmedCurrent, true);

  // 2. Cambio 7 -> 8 SIN GET: avanza generación a 2, no proyecta evidencia de 7
  st = C.mergeChoiceCalendarMonth(st, '2026-11', [ev(8)], { origin, userId: '42', now: now - 15_000, activeMonthKeys: ['2026-11'] }).state;
  assert.equal(st.bindingEpochs['choice:2501'].generation, 2);
  assert.equal(st.bindingEpochs['choice:2501'].courseId, 8);
  const insp8 = C.inspectChoiceAcademicState(st, origin, '42', now - 14_000);
  const cal8 = C.consolidateChoiceCalendar(insp8.eligible.months, origin, { now: now - 14_000, activeMonthKeys: ['2026-11'] }).map.get('choice:2501');
  const proj8 = C.projectChoiceAcademicRecord(insp8, cal8, now - 14_000);
  assert.equal(proj8.confirmedCurrent, false);
  assert.equal(proj8.historicalOnly, false);

  // 3. Regreso 8 -> 7 SIN GET: avanza generación a 3; NO reaparece confirmedCurrent:true!
  st = C.mergeChoiceCalendarMonth(st, '2026-11', [ev(7)], { origin, userId: '42', now: now - 10_000, activeMonthKeys: ['2026-11'] }).state;
  assert.equal(st.bindingEpochs['choice:2501'].generation, 3);
  assert.equal(st.bindingEpochs['choice:2501'].courseId, 7);
  // Persistencia simulada (JSON round-trip tipo F5 / otra pestaña)
  const persistedRoundTrip = JSON.parse(JSON.stringify(st));
  const inspBack7 = C.inspectChoiceAcademicState(persistedRoundTrip, origin, '42', now - 9000);
  const calBack7 = C.consolidateChoiceCalendar(inspBack7.eligible.months, origin, { now: now - 9000, activeMonthKeys: ['2026-11'] }).map.get('choice:2501');
  const projBack7 = C.projectChoiceAcademicRecord(inspBack7, calBack7, now - 9000);
  assert.equal(projBack7.confirmedCurrent, false, '7 -> 8 -> 7 sin GET nunca puede resucitar confirmedCurrent');
  assert.equal(projBack7.bindingInvalidated, true);
  assert.equal(projBack7.historicalOnly, true, 'El histórico permanece vinculado a curso 7');
  assert.equal(projBack7.lastConfirmedAt, now - 19_000);
  assert.equal(projBack7.needsRevalidation, true);
  const decBack7 = C.choiceVerificationDecision({
    item: calBack7, record: inspBack7.eligible.items['choice:2501'], mode: 'normal', now: now - 9000,
    bindingInvalidated: true
  });
  assert.equal(decBack7.decision, 'check');
  assert.equal(C.planChoiceChecks([calBack7], inspBack7, { mode: 'normal', now: now - 9000 }).selected[0]?.item.key, 'choice:2501');
  assert.equal(C.planRefresh([], { auto: {}, manual: {}, failures: {}, stamps: {}, lastBatchAt: 0, now: now - 9000, choiceCandidates: [calBack7], choiceState: inspBack7 }).selected.size, 0);

  // 4. Respuesta tardía iniciada bajo generación anterior (1) es rechazada como superseded
  const lateWrite = C.mergeChoiceAcademicObservation(persistedRoundTrip, calBack7, { at: now - 8000, observedAt: now - 8000, result: 'confirmed', courseConfirmed: true }, obs7, {
    origin, userId: '42', now: now - 8000, expectedGeneration: 1
  });
  assert.equal(lateWrite.status, 'superseded');
  assert.equal(lateWrite.changed, false);

  // 5. Fallo en generación 3 NO restaura vigencia ni estampa generación 3
  const failGen3 = C.mergeChoiceAcademicObservation(persistedRoundTrip, calBack7, { at: now - 7000, observedAt: now - 7000, result: 'failure', code: 'NETWORK', attempts: 1, retryAt: now - 1000 }, null, {
    origin, userId: '42', now: now - 7000, expectedGeneration: 3
  });
  assert.equal(failGen3.status, 'written');
  assert.equal(failGen3.record.binding.generation, 1);
  assert.equal(C.projectChoiceAcademicRecord(C.inspectChoiceAcademicState(failGen3.state, origin, '42', now - 6500), calBack7, now - 6500).confirmedCurrent, false);

  // 6. Nueva observación acreditada bajo generación 3 restaura vigencia
  const okGen3 = C.mergeChoiceAcademicObservation(failGen3.state, calBack7, { at: now - 6000, observedAt: now - 6000, result: 'confirmed', courseConfirmed: true }, obs7, {
    origin, userId: '42', now: now - 6000, expectedGeneration: 3
  });
  assert.equal(okGen3.status, 'written');
  assert.equal(okGen3.record.binding.generation, 3);
  assert.equal(C.projectChoiceAcademicRecord(C.inspectChoiceAcademicState(okGen3.state, origin, '42', now - 5500), calBack7, now - 5500).confirmedCurrent, true);

  // 7. Cambio material de ventana (closeSec1 -> closeSec2 sin GET) y reversión (closeSec2 -> closeSec1 sin GET) NO recupera vigencia
  let stWin = C.mergeChoiceCalendarMonth(okGen3.state, '2026-11', [ev(7, closeSec2)], { origin, userId: '42', now: now - 4000, activeMonthKeys: ['2026-11'] }).state;
  assert.equal(stWin.bindingEpochs['choice:2501'].generation, 4);
  stWin = C.mergeChoiceCalendarMonth(stWin, '2026-11', [ev(7, closeSec1)], { origin, userId: '42', now: now - 2000, activeMonthKeys: ['2026-11'] }).state;
  assert.equal(stWin.bindingEpochs['choice:2501'].generation, 5);
  const inspWinBack = C.inspectChoiceAcademicState(stWin, origin, '42', now);
  const calWinBack = C.consolidateChoiceCalendar(inspWinBack.eligible.months, origin, { now, activeMonthKeys: ['2026-11'] }).map.get('choice:2501');
  const projWinBack = C.projectChoiceAcademicRecord(inspWinBack, calWinBack, now);
  assert.equal(projWinBack.confirmedCurrent, false, 'Reversión de ventana sin nueva observación NO recupera vigencia');
  assert.equal(projWinBack.bindingInvalidated, true);
  assert.equal(projWinBack.historicalOnly, true);

  // 8. Conflicto de calendario no reetiqueta el curso original
  const stConf = C.mergeChoiceCalendarMonth(okGen3.state, '2026-11', [
    ev(7, closeSec1, { id: 25001 }),
    ev(8, openSec, { id: 25002, eventtype: 'open' })
  ], { origin, userId: '42', now: now - 1000, activeMonthKeys: ['2026-11'] }).state;
  assert.equal(stConf.items['choice:2501'].binding.courseId, 7);
  assert.equal(stConf.bindingEpochs['choice:2501'].courseId, 7);
  assert.equal(stConf.bindingEpochs['choice:2501'].inConflict, true);
});

test('P3-B3-I1-R2 (R2-06): límite estricto <= 64 del histórico de identidades (63/64/65, antiguo/reciente, empates, protegidas y escrituras consecutivas)', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const baseT = now - 500_000;
  const makeCal = (cmid, courseId) => ({
    key: `choice:${cmid}`, mod: 'choice', cmid: String(cmid), url: `${origin}/mod/choice/view.php?id=${cmid}`,
    name: `Consulta ${cmid}`, courseId, course: `Curso ${courseId}`,
    openAt: null, closeAt: baseT - 1000, dateConflict: false, courseConflict: false, retired: false, synced: baseT
  });
  const mkObs = (cmid, courseId) => makeObs({
    participation: 'answered', availability: 'closed', editable: 'locked', quality: 'confirmed',
    participationSource: 'yourselection', availabilitySource: 'calendar_window',
    identity: { origin, userId: '42', mod: 'choice', cmid: String(cmid), courseId }
  });
  const seedHistory = (st, count, { tsFn, startCmid = 8001 } = {}) => {
    const sampleChoice = st.items['choice:7001'].choice;
    for (let i = 0; i < count; i++) {
      const ti = tsFn(i);
      const cmid = String(startCmid + i);
      st.historyByIdentity[`choice:${cmid}@10`] = {
        binding: { origin, userId: '42', mod: 'choice', cmid, key: `choice:${cmid}`, url: `${origin}/mod/choice/view.php?id=${cmid}`, courseId: 10, generation: 1 },
        attempt: { at: ti, observedAt: ti, result: 'confirmed', courseConfirmed: true },
        choice: sampleChoice
      };
    }
  };

  // 1. 63 -> 64 entradas propuestas: no expulsa ninguna
  let st63 = C.mergeChoiceAcademicObservation(C.emptyChoiceAcademicState(), makeCal(7001, 7), { at: baseT, observedAt: baseT, result: 'confirmed', courseConfirmed: true }, mkObs(7001, 7), { origin, userId: '42', now: baseT }).state;
  seedHistory(st63, 63, { tsFn: i => baseT + (i + 1) * 1000 });
  const m64 = C.mergeChoiceAcademicObservation(st63, makeCal(7001, 8), { at: now, observedAt: now, result: 'confirmed', courseConfirmed: true }, mkObs(7001, 8), { origin, userId: '42', now });
  assert.equal(m64.status, 'written');
  assert.equal(Object.keys(m64.state.historyByIdentity).length, 64);
  assert.equal(C.inspectChoiceAcademicState(m64.state, origin, '42', now).overLimit, false);

  // 2. Repro Codex exacto: 64 antecedentes + registro primario MÁS ANTIGUO cambia de curso -> 64 exactos, overLimit:false, escritura siguiente OK
  let stOlder = C.mergeChoiceAcademicObservation(C.emptyChoiceAcademicState(), makeCal(7001, 7), { at: baseT, observedAt: baseT, result: 'confirmed', courseConfirmed: true }, mkObs(7001, 7), { origin, userId: '42', now: baseT }).state;
  seedHistory(stOlder, 64, { tsFn: i => baseT + (i + 1) * 1000 });
  const m65Older = C.mergeChoiceAcademicObservation(stOlder, makeCal(7001, 8), { at: now, observedAt: now, result: 'confirmed', courseConfirmed: true }, mkObs(7001, 8), { origin, userId: '42', now });
  assert.equal(m65Older.status, 'written');
  assert.equal(Object.keys(m65Older.state.historyByIdentity).length, 64, 'Mapa persistido NUNCA puede superar 64');
  assert.equal(Object.hasOwn(m65Older.state.historyByIdentity, 'choice:7001@7'), true, 'Registro recién archivado se preserva');
  assert.equal(Object.hasOwn(m65Older.state.historyByIdentity, 'choice:8001@10'), false, 'Expulsa determinísticamente el elegible más antiguo');
  assert.equal(C.inspectChoiceAcademicState(m65Older.state, origin, '42', now).overLimit, false);
  // Escrituras consecutivas + F5 siguen operativas (nunca read_only)
  const afterF5 = JSON.parse(JSON.stringify(m65Older.state));
  const mConsec = C.mergeChoiceAcademicObservation(afterF5, makeCal(7001, 9), { at: now + 1000, observedAt: now + 1000, result: 'confirmed', courseConfirmed: true }, mkObs(7001, 9), { origin, userId: '42', now: now + 1000 });
  assert.equal(mConsec.status, 'written');
  assert.equal(Object.keys(mConsec.state.historyByIdentity).length, 64);
  assert.equal(C.inspectChoiceAcademicState(mConsec.state, origin, '42', now + 1000).overLimit, false);

  // 3. Registro primario MÁS RECIENTE + empates temporales -> compactación determinista <= 64
  let stTies = C.mergeChoiceAcademicObservation(C.emptyChoiceAcademicState(), makeCal(7001, 7), { at: baseT + 100_000, observedAt: baseT + 100_000, result: 'confirmed', courseConfirmed: true }, mkObs(7001, 7), { origin, userId: '42', now: baseT + 100_000 }).state;
  seedHistory(stTies, 64, { tsFn: () => baseT + 5000 }); // 64 empates exactos
  const mTies = C.mergeChoiceAcademicObservation(stTies, makeCal(7001, 8), { at: now, observedAt: now, result: 'confirmed', courseConfirmed: true }, mkObs(7001, 8), { origin, userId: '42', now });
  assert.equal(mTies.status, 'written');
  assert.equal(Object.keys(mTies.state.historyByIdentity).length, 64);
  assert.equal(Object.hasOwn(mTies.state.historyByIdentity, 'choice:8001@10'), false, 'Desempate lexicográfico determinista');

  // 4. Todas las 64 entradas protegidas (diferidas por reloj futuro): rechaza limpiamente con status:'full' conservando estado válido <= 64
  let stAllProt = C.mergeChoiceAcademicObservation(C.emptyChoiceAcademicState(), makeCal(7001, 7), { at: baseT, observedAt: baseT, result: 'confirmed', courseConfirmed: true }, mkObs(7001, 7), { origin, userId: '42', now: baseT }).state;
  seedHistory(stAllProt, 64, { tsFn: i => now + 60_000 + i * 1000 }); // 64 entradas diferidas protegidas
  const mProtReject = C.mergeChoiceAcademicObservation(stAllProt, makeCal(7001, 8), { at: now, observedAt: now, result: 'confirmed', courseConfirmed: true }, mkObs(7001, 8), { origin, userId: '42', now });
  assert.equal(mProtReject.status, 'full');
  assert.equal(mProtReject.changed, false);
  assert.equal(Object.keys(mProtReject.state.historyByIdentity).length, 64);
  assert.equal(C.inspectChoiceAcademicState(mProtReject.state, origin, '42', now).overLimit, false);
});

test('P3-B3-I1-R2 (R2-07): máquina de estados de rondas Reverificar todo (pausa 429, cancelación, fallo, rechazo, identidad/generación, retroceso de reloj y finalización)', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const mkCal = (cmid, courseId = 7) => ({
    key: `choice:${cmid}`, mod: 'choice', cmid: String(cmid), url: `${origin}/mod/choice/view.php?id=${cmid}`,
    name: `Consulta ${cmid}`, courseId, course: `Curso ${courseId}`,
    openAt: now - 7200e3, closeAt: now - 1000, dateConflict: false, courseConflict: false, retired: false, synced: now - 10_000
  });
  const eight = Array.from({ length: 8 }, (_, i) => mkCal(610 + i, i < 6 ? 7 : 8));
  let st = C.emptyChoiceAcademicState();
  st.policy = { academicEnabled: true, autoVerifyEnabled: true };

  // 0. Estado inicial: ronda inexistente ('none')
  const sum0 = C.computeChoiceReverifySummary(eight, C.inspectChoiceAcademicState(st, origin, '42', now), now);
  assert.equal(sum0.state, 'none');
  assert.equal(sum0.active, false);
  assert.equal(sum0.completed, false);

  // 1. Lote 1: atiende 6 de 8 -> ronda 'active' con 6 completedBindings y 2 pendientes
  const insp1 = C.inspectChoiceAcademicState(st, origin, '42', now);
  const plan1 = C.planChoiceChecks(eight, insp1, { mode: 'all', now });
  assert.equal(plan1.selected.length, 6);
  st = C.updateChoiceScheduler(st, {
    mode: 'all', plan: plan1, calendarItems: eight,
    dispatched: plan1.selected.map(s => s.item),
    succeeded: plan1.selected.map(s => ({ key: s.item.key, courseId: s.item.courseId, generation: 1 })),
    failed: [], rejected: [], cancelled: false, paused: false
  }, { origin, userId: '42', now }).state;
  assert.equal(st.scheduler.reverifyRound.state, 'active');
  assert.equal(Object.keys(st.scheduler.reverifyRound.completedBindings).length, 6);

  // 2. Repro Codex exacto: pausa HTTP 429 + clic en Reverificar todo -> 0 GET, reverifyRound CONSERVA los 6 vínculos en estado 'paused'!
  const pause429 = { active: true, deferred: false, retryAt: now + 120_000 };
  const inspPaused = C.inspectChoiceAcademicState(st, origin, '42', now + 5000);
  const planPaused = C.planChoiceChecks(eight, inspPaused, { mode: 'all', now: now + 5000, pause: pause429 });
  assert.equal(planPaused.selected.length, 0);
  assert.equal(planPaused.reverifyRound.isContinuation, true);
  st = C.updateChoiceScheduler(st, {
    mode: 'all', plan: planPaused, calendarItems: eight,
    dispatched: [], succeeded: [], failed: [], rejected: [], cancelled: false, paused: true
  }, { origin, userId: '42', now: now + 5000 }).state;
  assert.ok(st.scheduler.reverifyRound, 'Una pausa 429 nunca debe destruir reverifyRound');
  assert.equal(st.scheduler.reverifyRound.state, 'paused');
  assert.equal(Object.keys(st.scheduler.reverifyRound.completedBindings).length, 6, 'Se preservan los 6 vínculos atendidos');
  const sumPaused = C.computeChoiceReverifySummary(eight, C.inspectChoiceAcademicState(st, origin, '42', now + 5000), now + 5000, { pause: pause429 });
  assert.equal(sumPaused.state, 'paused');
  assert.equal(sumPaused.completed, false);
  assert.equal(sumPaused.attendedCount, 6);
  assert.equal(sumPaused.remainingCount, 2);

  // 3. Cancelación durante pausa/continuación y retroceso de reloj conservan la ronda sin declararla completada
  const stCancel = C.updateChoiceScheduler(st, {
    mode: 'all', plan: planPaused, calendarItems: eight,
    dispatched: [], succeeded: [], failed: [], rejected: [], cancelled: true, paused: false
  }, { origin, userId: '42', now: now + 6000 }).state;
  assert.equal(stCancel.scheduler.reverifyRound.state, 'cancelled');
  assert.equal(Object.keys(stCancel.scheduler.reverifyRound.completedBindings).length, 6);

  const stDeferred = C.updateChoiceScheduler(st, {
    mode: 'all', plan: { ...planPaused, reverifyRound: { ...planPaused.reverifyRound, temporarilyBlockedCount: 2 } },
    calendarItems: [], dispatched: [], succeeded: [], failed: [], rejected: [],
    cancelled: false, paused: false, temporarilyIneligible: true
  }, { origin, userId: '42', now: now + 7000 }).state;
  assert.equal(stDeferred.scheduler.reverifyRound.state, 'deferred');
  assert.equal(Object.keys(stDeferred.scheduler.reverifyRound.completedBindings).length, 6);

  // 4. Cambio de generación en uno de los 6 ya atendidos lo vuelve a hacer pendiente en la ronda!
  const attendedKey = plan1.selected[0].item.key;
  st.bindingEpochs = {
    [attendedKey]: {
      generation: 2, courseId: plan1.selected[0].item.courseId, url: plan1.selected[0].item.url,
      openAt: plan1.selected[0].item.openAt, closeAt: plan1.selected[0].item.closeAt, updatedAt: now + 8000
    }
  };
  const inspAfterGen = C.inspectChoiceAcademicState(st, origin, '42', now + 10_000);
  const planAfterPause = C.planChoiceChecks(eight, inspAfterGen, { mode: 'all', now: now + 10_000 });
  assert.equal(planAfterPause.selected.length, 3, '2 pendientes originales + 1 cuya generación cambió a 2');
  assert.ok(planAfterPause.selected.some(s => s.item.key === attendedKey));

  // 5. Fallo + rechazo en el lote 2 mantienen la ronda en 'failed_pending' sin completarla
  const stFail = C.updateChoiceScheduler(st, {
    mode: 'all', plan: planAfterPause, calendarItems: eight,
    dispatched: planAfterPause.selected.map(s => s.item),
    succeeded: [{ key: planAfterPause.selected[0].item.key, courseId: planAfterPause.selected[0].item.courseId, generation: planAfterPause.selected[0].plannedGeneration }],
    failed: [planAfterPause.selected[1].item],
    rejected: [planAfterPause.selected[2].item],
    cancelled: false, paused: false
  }, { origin, userId: '42', now: now + 15_000 }).state;
  assert.equal(stFail.scheduler.reverifyRound.state, 'failed_pending');
  assert.equal(stFail.scheduler.reverifyRound.failedKeys.length, 1);
  assert.equal(stFail.scheduler.reverifyRound.rejectedKeys.length, 1);

  // 6. Lote 3 completa las 2 pendientes (fallida + rechazada) -> ronda cierra en 'completed'!
  const insp3 = C.inspectChoiceAcademicState(stFail, origin, '42', now + 20_000);
  const plan3 = C.planChoiceChecks(eight, insp3, { mode: 'all', now: now + 20_000 });
  assert.equal(plan3.selected.length, 2);
  const stDone = C.updateChoiceScheduler(stFail, {
    mode: 'all', plan: plan3, calendarItems: eight,
    dispatched: plan3.selected.map(s => s.item),
    succeeded: plan3.selected.map(s => ({ key: s.item.key, courseId: s.item.courseId, generation: s.plannedGeneration })),
    failed: [], rejected: [], cancelled: false, paused: false
  }, { origin, userId: '42', now: now + 20_000 }).state;
  assert.equal(stDone.scheduler.reverifyRound, null);
  assert.ok(stDone.scheduler.lastCompletedRound);
  const sumDone = C.computeChoiceReverifySummary(eight, C.inspectChoiceAcademicState(stDone, origin, '42', now + 20_000), now + 20_000);
  assert.equal(sumDone.state, 'completed');
  assert.equal(sumDone.completed, true);
});

test('P3-B3-I1-R3-A (R2-01/R2-02): política compartida de clasificación mensual conforme a Moodle 4.5 (4 estados, initialeventsloaded, ámbito, vista, yday, padding, hasevents y separación de errores Choice)', () => {
  const ydayOf = (year, month, mday) => Math.floor((Date.UTC(year, month - 1, mday) - Date.UTC(year, 0, 1)) / 86400000);
  const buildFullMonth = (year, month, eventsByDay = {}, opts = {}) => {
    const startWday = opts.startWday ?? 0;
    const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const firstGregWday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const weeks = [];
    let mday = 1;
    let pre = (firstGregWday - startWday + 7) % 7;
    while (mday <= totalDays) {
      const count = Math.min(7 - pre, totalDays - mday + 1);
      const post = 7 - pre - count;
      weeks.push({
        prepadding: Array.from({ length: pre }, (_, i) => i),
        days: Array.from({ length: count }, (_, i) => {
          const dNum = mday + i;
          const evs = eventsByDay[dNum] ?? [];
          return {
            mday: dNum,
            wday: (firstGregWday + dNum - 1) % 7,
            year,
            yday: ydayOf(year, month, dNum),
            hours: 0, minutes: 0, seconds: 0, timestamp: Math.floor(Date.UTC(year, month - 1, dNum, 5, 0, 0) / 1000),
            hasevents: evs.length > 0,
            events: evs
          };
        }),
        postpadding: Array.from({ length: post }, (_, i) => i)
      });
      mday += count;
      pre = 0;
    }
    const payload = {
      courseid: opts.courseid !== undefined ? opts.courseid : 1,
      view: opts.view !== undefined ? opts.view : 'month',
      initialeventsloaded: opts.initialeventsloaded !== undefined ? opts.initialeventsloaded : true,
      date: {
        year,
        mon: month,
        mday: 1,
        wday: firstGregWday,
        yday: ydayOf(year, month, 1),
        hours: 0, minutes: 0, seconds: 0, timestamp: Math.floor(Date.UTC(year, month - 1, 1, 5, 0, 0) / 1000)
      },
      daynames: Array.from({ length: 7 }, (_, i) => ({ dayno: (startWday + i) % 7 })),
      weeks
    };
    if (opts.categoryid !== undefined) payload.categoryid = opts.categoryid;
    else if (opts.omitCategoryId !== true) payload.categoryid = 0;
    if (opts.omitCourseId) delete payload.courseid;
    if (opts.omitView) delete payload.view;
    if (opts.omitInitialEventsLoaded) delete payload.initialeventsloaded;
    return payload;
  };

  const tsNov = Math.floor(Date.UTC(2026, 10, 15, 18, 0, 0) / 1000);
  const ordAssign = {
    id: 91001, modulename: 'assign', eventtype: 'due', name: 'Tarea R3-A',
    url: `${origin}/mod/assign/view.php?id=91001`, timesort: tsNov, timestart: tsNov,
    course: { id: 7, fullname: 'Curso 7' }
  };
  const validChoice = {
    id: 92001, modulename: 'choice', component: 'mod_choice', eventtype: 'open', visible: 1,
    instance: 9201, timestart: tsNov, timesort: tsNov,
    url: `${origin}/mod/choice/view.php?id=9201`, activityname: 'Consulta R3-A',
    course: { id: 7, fullnamedisplay: 'Curso 7' }
  };

  // 1. Meses completos válidos (28, 29 bisiesto, 30, 31 días y cambio de año), con y sin categoryid (opcional en Moodle 4.5)
  for (const [year, month] of [[2026, 2], [2024, 2], [2024, 3], [2026, 11], [2026, 12], [2027, 1]]) {
    for (const omitCategoryId of [false, true]) {
      const emptyPayload = buildFullMonth(year, month, {}, { omitCategoryId });
      const clsEmpty = C.classifyCalendarMonthResponse(emptyPayload, { year, month });
      assert.equal(clsEmpty.classification, 'complete_empty', `${year}-${month} omitCategoryId=${omitCategoryId}`);
      assert.equal(clsEmpty.canRetire, true);
      assert.equal(clsEmpty.canRenewStamp, true);
      assert.deepEqual(clsEmpty.issues, []);

      const popPayload = buildFullMonth(year, month, { 1: [ordAssign] }, { omitCategoryId });
      const clsPop = C.classifyCalendarMonthResponse(popPayload, { year, month });
      assert.equal(clsPop.classification, 'complete_populated', `${year}-${month} populated`);
      assert.equal(clsPop.canRetire, true);
      assert.equal(clsPop.canRenewStamp, true);
      assert.equal(clsPop.rawEvents.length, 1);
    }
  }

  // 2. A1/A2: weeks:[] y initialeventsloaded:false NUNCA son complete ni permiten retirar ni renovar sello
  const wEmptyOrd = C.extractOrdinaryCalendarEvents({ weeks: [] }, { year: 2026, month: 11 });
  assert.equal(wEmptyOrd.classification, 'failed');
  assert.equal(wEmptyOrd.ok, false);
  assert.equal(wEmptyOrd.canRetire, false);
  assert.equal(wEmptyOrd.canRenewStamp, false);
  assert.equal(wEmptyOrd.reason, 'empty_weeks');

  const notLoadedPayload = buildFullMonth(2026, 11, {}, { initialeventsloaded: false });
  const notLoadedOrd = C.extractOrdinaryCalendarEvents(notLoadedPayload, { year: 2026, month: 11 });
  assert.equal(notLoadedOrd.classification, 'failed');
  assert.equal(notLoadedOrd.canRetire, false);
  assert.equal(notLoadedOrd.canRenewStamp, false);
  assert.equal(notLoadedOrd.reason, 'initialevents_not_loaded');
  const notLoadedChoice = C.analyzeChoiceCalendarMonthResponse(notLoadedPayload, origin, { year: 2026, month: 11 });
  assert.equal(notLoadedChoice.completeness, 'failed');
  assert.equal(notLoadedChoice.canRetire, false);

  // 3. Metadatos contradictorios de ámbito, vista, yday, padding, daynames y hasevents -> failed
  const contradictoryCases = [
    ['courseid distinto (curso 7)', buildFullMonth(2026, 11, {}, { courseid: 7 }), { year: 2026, month: 11 }, 'scope_courseid_mismatch'],
    ['categoryid distinto (3)', buildFullMonth(2026, 11, {}, { categoryid: 3 }), { year: 2026, month: 11 }, 'scope_categoryid_mismatch'],
    ['view day', buildFullMonth(2026, 11, {}, { view: 'day' }), { year: 2026, month: 11 }, 'view_mismatch'],
    ['view miniblock', buildFullMonth(2026, 11, {}, { view: 'miniblock' }), { year: 2026, month: 11 }, 'view_mismatch'],
    ['view monthblock', buildFullMonth(2026, 11, {}, { view: 'monthblock' }), { year: 2026, month: 11 }, 'view_mismatch'],
    ['initialeventsloaded no booleano', buildFullMonth(2026, 11, {}, { initialeventsloaded: 'true' }), { year: 2026, month: 11 }, 'invalid_initialeventsloaded'],
    ['yday contradictorio en día (2026-11)', (() => { const m = buildFullMonth(2026, 11); m.weeks[0].days[0].yday = 999; return m; })(), { year: 2026, month: 11 }, 'day_yday_mismatch'],
    ['yday no bisiesto usado en año bisiesto (2024-03-01)', (() => { const m = buildFullMonth(2024, 3); m.weeks[0].days[0].yday = 59; return m; })(), { year: 2024, month: 3 }, 'day_yday_mismatch'],
    ['yday contradictorio en date', (() => { const m = buildFullMonth(2026, 12); m.date.yday = 0; return m; })(), { year: 2026, month: 12 }, 'date_yday_mismatch'],
    ['padding con elementos fuera de rango', (() => { const m = buildFullMonth(2026, 10); m.weeks[0].prepadding = [99, 99, 99, 99]; return m; })(), { year: 2026, month: 10 }, 'incompatible_padding'],
    ['daynames con objetos vacíos sin dayno', (() => { const m = buildFullMonth(2026, 11); m.daynames = [{}, {}, {}, {}, {}, {}, {}]; return m; })(), { year: 2026, month: 11 }, 'invalid_daynames'],
    ['hasevents:false con eventos presentes', (() => { const m = buildFullMonth(2026, 11, { 1: [ordAssign] }); m.weeks[0].days[0].hasevents = false; return m; })(), { year: 2026, month: 11 }, 'hasevents_mismatch'],
    ['hasevents:true con eventos vacíos', (() => { const m = buildFullMonth(2026, 11); m.weeks[0].days[0].hasevents = true; return m; })(), { year: 2026, month: 11 }, 'hasevents_mismatch']
  ];
  for (const [label, payload, expM, expectedReason] of contradictoryCases) {
    const ord = C.extractOrdinaryCalendarEvents(payload, expM);
    assert.equal(ord.classification, 'failed', `${label}: ordinario debe fallar`);
    assert.equal(ord.ok, false, `${label}: ok debe ser false`);
    assert.equal(ord.canRetire, false, `${label}: canRetire debe ser false`);
    assert.equal(ord.canRenewStamp, false, `${label}: canRenewStamp debe ser false`);
    assert.ok(ord.fatalIssues.includes(expectedReason), `${label}: debe reportar ${expectedReason} (obtuvo ${ord.fatalIssues})`);
    const ch = C.analyzeChoiceCalendarMonthResponse(payload, origin, expM);
    assert.equal(ch.completeness, 'failed', `${label}: Choice debe fallar`);
    assert.equal(ch.canRetire, false, `${label}: Choice canRetire debe ser false`);
  }

  // 4. Respuesta parcial (semana aislada) con y sin evento positivo nuevo -> partial, canRetire:false, canRenewStamp:false
  const fullNov = buildFullMonth(2026, 11, { 2: [ordAssign, validChoice] });
  const partialOneWeekWithEv = { ...fullNov, weeks: [fullNov.weeks[0]] };
  const ordPartPos = C.extractOrdinaryCalendarEvents(partialOneWeekWithEv, { year: 2026, month: 11 });
  assert.equal(ordPartPos.classification, 'partial');
  assert.equal(ordPartPos.ok, true);
  assert.equal(ordPartPos.canRetire, false);
  assert.equal(ordPartPos.canRenewStamp, false);
  assert.equal(ordPartPos.events.length, 2);
  const chPartPos = C.analyzeChoiceCalendarMonthResponse(partialOneWeekWithEv, origin, { year: 2026, month: 11 });
  assert.equal(chPartPos.completeness, 'partial');
  assert.equal(chPartPos.canRetire, false);
  assert.equal(chPartPos.events.length, 1);

  // Metadatos faltantes (courseid/view/initialeventsloaded omitidos) nunca acreditan completitud
  for (const omitKey of ['omitCourseId', 'omitView', 'omitInitialEventsLoaded']) {
    const omitted = buildFullMonth(2026, 11, {}, { [omitKey]: true });
    const clsOmit = C.classifyCalendarMonthResponse(omitted, { year: 2026, month: 11 });
    assert.equal(clsOmit.classification, 'partial', `${omitKey}: no puede acreditar complete`);
    assert.equal(clsOmit.canRetire, false);
    assert.equal(clsOmit.canRenewStamp, false);
  }

  // 5. Error exclusivo de Choice (url:null) junto a eventos ordinarios válidos:
  //    completitud estructural compartida es complete_populated (ordinario válido), mientras Choice queda partial/canRetire:false
  const mixedPayload = buildFullMonth(2026, 11, { 15: [ordAssign, { ...validChoice, url: null }] });
  const ordMixed = C.extractOrdinaryCalendarEvents(mixedPayload, { year: 2026, month: 11 });
  assert.equal(ordMixed.classification, 'complete_populated');
  assert.equal(ordMixed.canRetire, true);
  assert.equal(ordMixed.canRenewStamp, true);
  assert.equal(ordMixed.events.map(ev => C.item(ev, origin)).filter(Boolean).length, 1);
  const chMixed = C.analyzeChoiceCalendarMonthResponse(mixedPayload, origin, { year: 2026, month: 11 });
  assert.equal(chMixed.sharedClassification, 'complete_populated');
  assert.equal(chMixed.canRetire, false);
  assert.equal(chMixed.rejectedCount, 1);
});

test('P3-B3-I1-R3-A-R1 (R3A-01): descartes semánticos ordinarios (4 módulos), módulos no soportados legítimos y aislamiento bidireccional Choice/ordinario', () => {
  const { buildMoodleMonth } = require('./moodle-month-helper.cjs');
  const m11 = { year: 2026, month: 11 };
  const ts = Math.floor(Date.UTC(2026, 10, 15, 18, 0, 0) / 1000);
  const assignEv = { id: 7701, modulename: 'assign', eventtype: 'due', name: 'T1', url: `${origin}/mod/assign/view.php?id=7701`, timesort: ts, timestart: ts, course: { id: 7, fullname: 'C7' } };
  const quizEv = { id: 7702, modulename: 'quiz', eventtype: 'close', name: 'Q1', url: `${origin}/mod/quiz/view.php?id=7702`, timesort: ts + 60, timestart: ts + 60, course: { id: 7, fullname: 'C7' } };
  const feedbackEv = { id: 7703, modulename: 'feedback', eventtype: 'close', instance: 7703, visible: 1, name: 'F1', url: `${origin}/mod/feedback/view.php?id=7703`, timesort: ts + 120, timestart: ts + 120, course: { id: 7, fullname: 'C7' } };
  const forumEv = { id: 7704, modulename: 'forum', eventtype: 'due', name: 'Fo1', url: `${origin}/mod/forum/view.php?id=7704`, timesort: ts + 180, timestart: ts + 180, course: { id: 7, fullname: 'C7' } };
  const choiceEv = { id: 8801, modulename: 'choice', component: 'mod_choice', eventtype: 'open', visible: 1, instance: 8801, timestart: ts, timesort: ts, url: `${origin}/mod/choice/view.php?id=8801`, activityname: 'Ch1', course: { id: 7, fullnamedisplay: 'C7' } };

  // 1. Eventos legítimos de módulos no soportados, tipos no rastreados y feedback oculto NO degradan completitud
  const nonOrdinaryValid = [
    { id: 9001, modulename: 'attendance', eventtype: 'attendance', name: 'Asistencia', timestart: ts, url: `${origin}/mod/attendance/view.php?id=9001`, course: { id: 7 } },
    { id: 9002, modulename: null, eventtype: 'user', name: 'Recordatorio personal', timestart: ts, url: `${origin}/calendar/view.php` },
    { id: 9003, modulename: 'assign', eventtype: 'gradingdue', name: 'Calificar entrega', timestart: ts, url: `${origin}/mod/assign/view.php?id=7701` },
    { id: 9004, modulename: 'quiz', eventtype: 'open', name: 'Quiz abre', timestart: ts, url: `${origin}/mod/quiz/view.php?id=7702` },
    { id: 9005, modulename: 'feedback', eventtype: 'close', instance: 9005, visible: 0, timestart: ts, timesort: ts, url: `${origin}/mod/feedback/view.php?id=9005` },
    choiceEv
  ];
  const repClean = C.analyzeOrdinaryCalendarMonthResponse(buildMoodleMonth(2026, 11, { 15: [assignEv, quizEv, feedbackEv, forumEv, ...nonOrdinaryValid] }), origin, m11);
  assert.equal(repClean.classification, 'complete_populated');
  assert.equal(repClean.canRetire, true);
  assert.equal(repClean.canRenewStamp, true);
  assert.equal(repClean.rejectedCount, 0);
  assert.equal(repClean.items.length, 4);

  // Mes con solo módulos no soportados -> complete_empty en ordinario (sin errores)
  const repOnlyOther = C.analyzeOrdinaryCalendarMonthResponse(buildMoodleMonth(2026, 11, { 15: nonOrdinaryValid }), origin, m11);
  assert.equal(repOnlyOther.classification, 'complete_empty');
  assert.equal(repOnlyOther.canRetire, true);
  assert.equal(repOnlyOther.canRenewStamp, true);

  // 2. Descartes de parser en los 4 módulos soportados degradan a partial (canRetire:false, canRenewStamp:false) preservando hechos válidos
  const badOrdinaryCases = [
    ['forum url:null (repro Codex)', { ...forumEv, url: null }],
    ['assign url:null', { ...assignEv, url: null }],
    ['assign origen ajeno', { ...assignEv, url: 'https://evil.example/mod/assign/view.php?id=7701' }],
    ['assign timesort/timestart 0', { ...assignEv, timesort: 0, timestart: 0 }],
    ['assign url apunta a otro módulo', { ...assignEv, url: `${origin}/mod/forum/view.php?id=7701` }],
    ['quiz sin id en url', { ...quizEv, url: `${origin}/mod/quiz/view.php` }],
    ['quiz eventtype ausente (incierto)', { ...quizEv, eventtype: undefined }],
    ['feedback timesort !== timestart', { ...feedbackEv, timesort: ts + 999 }],
    ['feedback instance contradictorio con url', { ...feedbackEv, instance: 9999 }],
    ['feedback sin instance ni url', { ...feedbackEv, instance: null, url: null }],
    ['evento sin modulename pero con url de assign', { id: 7790, modulename: null, eventtype: 'due', timestart: ts, url: `${origin}/mod/assign/view.php?id=7790` }],
    ['component mod_forum contradice modulename', { id: 7791, modulename: 'attendance', component: 'mod_forum', eventtype: 'due', timestart: ts, url: `${origin}/mod/forum/view.php?id=7791` }]
  ];
  for (const [label, badEv] of badOrdinaryCases) {
    const others = [assignEv, quizEv, feedbackEv, forumEv].filter(e => e.id !== badEv.id);
    const payload = buildMoodleMonth(2026, 11, { 15: [...others, badEv, choiceEv] });
    const ord = C.analyzeOrdinaryCalendarMonthResponse(payload, origin, m11);
    assert.equal(ord.classification, 'partial', `${label}: debe degradar a partial`);
    assert.equal(ord.canRetire, false, `${label}: canRetire debe ser false`);
    assert.equal(ord.canRenewStamp, false, `${label}: canRenewStamp debe ser false`);
    assert.ok(ord.rejectedCount >= 1, `${label}: debe contabilizar rechazo`);
    assert.equal(ord.items.length, others.length, `${label}: debe preservar los hechos positivos válidos`);
    // Aislamiento inverso: un error exclusivo ordinario NO invalida el dominio Choice cuando la cuadrícula es completa
    const ch = C.analyzeChoiceCalendarMonthResponse(payload, origin, m11);
    assert.equal(ch.completeness, 'complete', `${label}: Choice válido sigue siendo complete`);
    assert.equal(ch.canRetire, true, `${label}: Choice canRetire sigue siendo true`);
    assert.equal(ch.events.length, 1);
  }
});

test('P3-B3-I1-R3-A-R1 (R3A-02): fusión parcial segura contra colisiones de ID, repeticiones multi-día, parciales consecutivas, cruce de meses y desplazamiento de proyección', () => {
  const { buildMoodleMonth } = require('./moodle-month-helper.cjs');
  const m11 = { year: 2026, month: 11 };
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const ts = Math.floor(Date.UTC(2026, 10, 15, 18, 0, 0) / 1000);
  const assign7701 = { id: 7701, modulename: 'assign', eventtype: 'due', name: 'Tarea 7701', url: `${origin}/mod/assign/view.php?id=7701`, timesort: ts, timestart: ts, course: { id: 7, fullname: 'Curso 7' } };
  const forum7799SameId = { id: 7701, modulename: 'forum', eventtype: 'due', name: 'Foro Colisión', url: `${origin}/mod/forum/view.php?id=7799`, timesort: ts, timestart: ts, course: { id: 7, fullname: 'Curso 7' } };

  // 1. Repetición legítima del mismo evento en múltiples días -> deduplicación limpia, complete_populated, 0 conflictos
  const multiDay = buildMoodleMonth(2026, 11, { 15: [assign7701], 16: [assign7701] });
  const repMulti = C.analyzeOrdinaryCalendarMonthResponse(multiDay, origin, m11);
  assert.equal(repMulti.classification, 'complete_populated');
  assert.equal(repMulti.canRetire, true);
  assert.equal(repMulti.conflictCount, 0);
  assert.equal(repMulti.items.length, 1);

  // 2. Contradicción material intra-respuesta (mismo ID con distinta identidad o distinto due) -> partial, 0 admitidos del ID en conflicto
  const intraConflict = buildMoodleMonth(2026, 11, { 15: [assign7701], 16: [forum7799SameId] });
  const repIntra = C.analyzeOrdinaryCalendarMonthResponse(intraConflict, origin, m11);
  assert.equal(repIntra.classification, 'partial');
  assert.equal(repIntra.canRetire, false);
  assert.equal(repIntra.canRenewStamp, false);
  assert.equal(repIntra.conflictCount, 1);
  assert.equal(repIntra.items.length, 0);

  // 3. Repro exacta Codex R3A-02: persistir assign:7701 -> semana parcial con id 7701 ligado a forum:7799 -> preserva assign:7701 incluso tras clean/readState (F5)
  const cache = C.empty();
  const initPlan = C.planOrdinaryMonthMerge(cache, '2026-11', repMulti, { syncedAt: now - 10_000 });
  C.mergeMonth(cache, '2026-11', initPlan.snapshot, { partial: initPlan.partial });
  const historyChanges = [{ type: 'month', key: '2026-11', value: initPlan.snapshot }];

  const fullCol = buildMoodleMonth(2026, 11, { 1: [forum7799SameId] });
  const partialCol = { ...fullCol, weeks: [fullCol.weeks[0]] };
  const repPartCol = C.analyzeOrdinaryCalendarMonthResponse(partialCol, origin, m11);
  assert.equal(repPartCol.classification, 'partial');
  const planPartCol = C.planOrdinaryMonthMerge(cache, '2026-11', repPartCol, { syncedAt: now - 5000 });
  assert.equal(planPartCol.collisionCount, 1);
  assert.equal(planPartCol.snapshot, null, 'No debe escribir snapshot que sobrescriba assign:7701');
  assert.equal(planPartCol.canRenewStamp, false);

  // Defensa en profundidad directa sobre mergeMonth(..., { partial: true })
  C.mergeMonth(cache, '2026-11', { t: now, items: [{ ...C.item(forum7799SameId, origin), synced: now }], activeIds: ['7701'] }, { partial: true });
  assert.equal(cache.months['2026-11'].items[0].mod, 'assign');
  assert.equal(cache.months['2026-11'].items[0].cmid, '7701');
  assert.equal(cache.months['2026-11'].t, now - 10_000);

  // 4. Parciales consecutivas: parcial #1 agrega assign:7705 válida; parcial #2 intenta colisionar id 7705 con forum:7788 -> conserva assign:7705
  const assign7705 = { id: 7705, modulename: 'assign', eventtype: 'due', name: 'Tarea 7705', url: `${origin}/mod/assign/view.php?id=7705`, timesort: ts + 3600, timestart: ts + 3600, course: { id: 7, fullname: 'Curso 7' } };
  const p1Full = buildMoodleMonth(2026, 11, { 1: [assign7705] });
  const repP1 = C.analyzeOrdinaryCalendarMonthResponse({ ...p1Full, weeks: [p1Full.weeks[0]] }, origin, m11);
  const planP1 = C.planOrdinaryMonthMerge(cache, '2026-11', repP1, { syncedAt: now - 4000 });
  assert.equal(planP1.partial, true);
  assert.ok(planP1.snapshot);
  C.mergeMonth(cache, '2026-11', planP1.snapshot, { partial: true });
  historyChanges.push({ type: 'month', key: '2026-11', value: planP1.snapshot });

  const forum7788SameId = { id: 7705, modulename: 'forum', eventtype: 'due', name: 'Colisión consec.', url: `${origin}/mod/forum/view.php?id=7788`, timesort: ts + 3600, timestart: ts + 3600, course: { id: 7, fullname: 'Curso 7' } };
  const p2Full = buildMoodleMonth(2026, 11, { 1: [forum7788SameId] });
  const repP2 = C.analyzeOrdinaryCalendarMonthResponse({ ...p2Full, weeks: [p2Full.weeks[0]] }, origin, m11);
  const planP2 = C.planOrdinaryMonthMerge(cache, '2026-11', repP2, { syncedAt: now - 3000 });
  assert.equal(planP2.collisionCount, 1);
  assert.equal(planP2.snapshot, null);

  // 5. Cambio parcial compatible de nombre sí se admite; cambio parcial de due (desplazamiento temporal) se difiere
  const renamed7705 = { ...assign7705, name: 'Tarea 7705 Renombrada' };
  const pRename = C.analyzeOrdinaryCalendarMonthResponse({ ...buildMoodleMonth(2026, 11, { 1: [renamed7705] }), weeks: [buildMoodleMonth(2026, 11, { 1: [renamed7705] }).weeks[0]] }, origin, m11);
  const planRename = C.planOrdinaryMonthMerge(cache, '2026-11', pRename, { syncedAt: now - 2500 });
  assert.equal(planRename.collisionCount, 0);
  assert.equal(planRename.deferredMetadataCount, 0);
  assert.equal(planRename.snapshot.items[0].name, 'Tarea 7705 Renombrada');
  C.mergeMonth(cache, '2026-11', planRename.snapshot, { partial: true });
  historyChanges.push({ type: 'month', key: '2026-11', value: planRename.snapshot });

  const shifted7701 = { ...assign7701, timesort: ts - 86400 * 60, timestart: ts - 86400 * 60 };
  const pShiftFull = buildMoodleMonth(2026, 11, { 1: [shifted7701] });
  const repShift = C.analyzeOrdinaryCalendarMonthResponse({ ...pShiftFull, weeks: [pShiftFull.weeks[0]] }, origin, m11);
  const planShift = C.planOrdinaryMonthMerge(cache, '2026-11', repShift, { syncedAt: now - 2000 });
  assert.equal(planShift.deferredMetadataCount, 1);
  assert.equal(planShift.snapshot, null);

  // 6. Colisión entre meses (2026-11 tiene 7701->assign:7701; 2026-12 intenta 7701->forum:7799 incluso en respuesta completa)
  const repDecCollision = C.analyzeOrdinaryCalendarMonthResponse(buildMoodleMonth(2026, 12, { 1: [forum7799SameId] }), origin, { year: 2026, month: 12 });
  const planDecCol = C.planOrdinaryMonthMerge(cache, '2026-12', repDecCollision, { syncedAt: now - 1000 });
  assert.equal(planDecCol.collisionCount, 1);
  assert.equal(planDecCol.canRetire, false);
  assert.equal(planDecCol.canRenewStamp, false);
  assert.equal(planDecCol.snapshot, null);

  // 7. Reconstrucción tras F5 (readState + clean) conserva exactamente assign:7701 y assign:7705 renombrada sin sello renovado
  const prefix = `ugr2:${origin}:42:`;
  const replayed = C.readState({ [prefix + 'history']: { schema: 1, changes: historyChanges } }, prefix, origin, now);
  assert.deepEqual([...replayed.cache.months['2026-11'].activeIds].sort(), ['7701', '7705']);
  const mapAfterF5 = new Map(replayed.cache.months['2026-11'].items.map(i => [i.id, i]));
  assert.equal(mapAfterF5.get('7701').mod, 'assign');
  assert.equal(mapAfterF5.get('7701').due, ts);
  assert.equal(mapAfterF5.get('7705').mod, 'assign');
  assert.equal(mapAfterF5.get('7705').name, 'Tarea 7705 Renombrada');
  assert.equal(replayed.cache.months['2026-11'].t, now - 10_000);
});

test('A-R2-01: la identidad del evento ordinario debe concordar antes de admitirlo o ignorarlo', () => {
  const { buildMoodleMonth } = require('./moodle-month-helper.cjs');
  const month = { year: 2026, month: 11 };
  const time = Date.UTC(2026, 10, 11, 15) / 1000;
  const forum = {
    id: 7704, modulename: 'forum', component: 'mod_forum', instance: 7704,
    eventtype: 'due', url: origin + '/mod/forum/view.php?id=7704', timesort: time,
    courseid: 7, course: { id: 7 }
  };
  const valid = { ...forum, id: 7705, instance: 7705, url: origin + '/mod/forum/view.php?id=7705' };
  const conflicting = [
    { modulename: 'page', component: 'mod_page' },
    { modulename: 'choice', component: 'mod_choice' },
    { component: 'mod_assign' },
    { component: {} },
    { instance: 7799 },
    { courseid: 8 },
    { url: origin + '/?id=7704' },
    { url: origin + '/mod/forum/view.php?id=7704&id=7799' },
    { action: { url: origin + '/mod/forum/view.php?id=7799' } },
    { eventtype: 'd ue' }
  ];
  for (const fields of conflicting) {
    const payload = buildMoodleMonth(2026, 11, { 11: [{ ...forum, ...fields }, valid] });
    const report = C.analyzeOrdinaryCalendarMonthResponse(payload, origin, month);
    assert.deepEqual([report.canRetire, report.canRenewStamp, report.rejectedCount, report.items.map(e => e.id)],
      [false, false, 1, ['7705']], JSON.stringify(fields));
  }
  const ignored = [
    { ...forum, eventtype: 'gradingdue' },
    { ...forum, modulename: 'page', component: 'mod_page', url: origin + '/mod/page/view.php?id=7704' }
  ];
  const report = C.analyzeOrdinaryCalendarMonthResponse(buildMoodleMonth(2026, 11, ignored), origin, month);
  assert.deepEqual([report.canRetire, report.canRenewStamp, report.rejectedCount, report.items], [true, true, 0, []]);
});

test('A-R2-02: un evento histórico reintroducido no desplaza un plazo activo de la misma actividad', () => {
  const now = Date.UTC(2026, 10, 12);
  const prefix = 'ugr2:' + origin + ':42:';
  const active = {
    id: '7701', cmid: '7701', mod: 'assign', url: origin + '/mod/assign/view.php?id=7701',
    name: 'Plazo vigente', courseId: 7, course: 'Curso', due: now / 1000, closeAt: null, synced: now - 2000
  };
  const historical = { ...active, id: '8001', name: 'Plazo histórico', due: active.due - 30 * 86400 };
  const changes = [
    { type: 'month', key: '2026-10', value: { t: now - 3000, items: [historical], activeIds: [] } },
    { type: 'month', key: '2026-11', value: { t: now - 2000, items: [active], activeIds: ['7701'] } }
  ];
  const replay = () => C.readState({ [prefix + 'history']: { schema: 1, changes } }, prefix, origin, now);
  for (const month of ['2026-11', '2026-10', '2026-11']) {
    const offer = { items: [{ ...historical, synced: now }], canRetire: false, canRenewStamp: false };
    const plan = C.planOrdinaryMonthMerge(replay().cache, month, offer, { syncedAt: now });
    assert.equal(plan.snapshot, null, month);
    assert.ok(plan.deferredMetadataCount > 0);
  }
  const replace = C.planOrdinaryMonthMerge(replay().cache, '2026-11',
    { items: [historical], canRetire: true, canRenewStamp: true }, { syncedAt: now });
  assert.equal(replace.canRenewStamp, true);
  assert.deepEqual(replace.snapshot.activeIds, ['8001']);

  const compatible = { ...active, id: '8002', courseId: 0, course: 'Sin curso' };
  const enriched = C.planOrdinaryMonthMerge(replay().cache, '2026-11',
    { items: [compatible], canRetire: false, canRenewStamp: false }, { syncedAt: now });
  assert.deepEqual(enriched.snapshot.items.map(e => [e.id, e.courseId, e.course]), [['8002', 7, 'Curso']]);

  const open = { ...active, id: '8010', mod: 'feedback', url: origin + '/mod/feedback/view.php?id=7701',
    due: null, openAt: now - 1000 };
  const close = { ...open, id: '8011', due: now / 1000, openAt: null, closeAt: now };
  const feedback = C.empty();
  C.mergeMonth(feedback, '2026-10', { t: now - 2000, items: [open], activeIds: [open.id] });
  const paired = C.planOrdinaryMonthMerge(feedback, '2026-11',
    { items: [close], canRetire: false, canRenewStamp: false }, { syncedAt: now });
  assert.deepEqual(paired.snapshot.activeIds, [close.id]);
  const contradictory = C.planOrdinaryMonthMerge(feedback, '2026-11',
    { items: [{ ...close, openAt: null, closeAt: open.openAt }], canRetire: false, canRenewStamp: false }, { syncedAt: now });
  assert.equal(contradictory.snapshot, null);
});

test('A-R2-03: los tres componentes de hora son obligatorios y preservan positivos independientes', () => {
  const { buildMoodleMonth } = require('./moodle-month-helper.cjs');
  const month = { year: 2026, month: 11 };
  const event = { id: 1, modulename: 'assign', eventtype: 'due', timesort: Date.UTC(2026, 10, 11) / 1000,
    url: origin + '/mod/assign/view.php?id=1' };
  for (const key of ['hours', 'minutes', 'seconds']) {
    for (const location of ['date', 'day']) {
      const payload = buildMoodleMonth(2026, 11, { 11: [event] });
      const civil = location === 'date' ? payload.date : payload.weeks[0].days[0];
      for (const field of ['hours', 'minutes', 'seconds']) civil[field] = 0;
      delete civil[key];
      const ordinary = C.analyzeOrdinaryCalendarMonthResponse(payload, origin, month);
      const choice = C.analyzeChoiceCalendarMonthResponse(payload, origin, month);
      assert.deepEqual([ordinary.canRetire, ordinary.canRenewStamp, choice.canRetire, choice.canRenewStamp, ordinary.items.length],
        [false, false, false, false, 1], location + '.' + key);
    }
  }
  for (const [key, invalid] of [['hours', 24], ['minutes', '0'], ['seconds', -1]]) {
    const payload = buildMoodleMonth(2026, 11);
    payload.date[key] = invalid;
    payload.weeks[0].days[0][key] = invalid;
    const report = C.classifyCalendarMonthResponse(payload, month);
    assert.deepEqual([report.classification, report.canRetire, report.canRenewStamp], ['failed', false, false]);
  }
});

test('A-R2-04: dos representaciones de la misma medianoche deben concordar', () => {
  const { buildMoodleMonth } = require('./moodle-month-helper.cjs');
  const month = { year: 2026, month: 11 };
  const calendar = buildMoodleMonth(2026, 11);
  for (const civil of [calendar.date, ...calendar.weeks.flatMap(w => w.days)]) {
    Object.assign(civil, { hours: 0, minutes: 0, seconds: 0 });
  }
  const mismatched = structuredClone(calendar);
  mismatched.date.timestamp += 3600;
  const alternates = structuredClone(calendar);
  for (const day of alternates.weeks.flatMap(w => w.days)) if (day.mday % 2 === 0) day.timestamp += 3600;
  for (const payload of [mismatched, alternates]) {
    const report = C.classifyCalendarMonthResponse(payload, month);
    assert.deepEqual([report.canRetire, report.canRenewStamp], [false, false]);
  }
});

test('R3 A1: la secuencia mensual completa limita la acreditación de cambios de offset', () => {
  const { buildMoodleMonth } = require('./moodle-month-helper.cjs');
  const month = { year: 2026, month: 11 };
  for (const offset of [d => Math.floor((d - 1) / 2) % 2, d => Number(d === 14 || d === 15),
    d => (d < 10 ? 0 : d < 20 ? 1 : 2), d => Number(d > 1 && d < 30)]) {
    const payload = buildMoodleMonth(2026, 11);
    for (const day of payload.weeks.flatMap(w => w.days)) day.timestamp += offset(day.mday) * 3600;
    const report = C.classifyCalendarMonthResponse(payload, month);
    assert.deepEqual([report.canRetire, report.canRenewStamp], [false, false]);
  }
});

test('R3 M1: las pistas alternativas incompatibles degradan la adquisición y conservan los positivos', () => {
  const { buildMoodleMonth } = require('./moodle-month-helper.cjs');
  const time = Date.UTC(2026, 10, 11) / 1000;
  const forum = { id: 99, modulename: 'forum', component: 'mod_forum', course: { id: 7 }, instance: 88,
    eventtype: 'due', timesort: time, url: origin + '/mod/forum/view.php?id=88' };
  const valid = { ...forum, id: 100 };
  for (const fields of [{ cmid: 89 }, { cmid: [] }, { action: { url: 'https://other.invalid/x' } },
    { action: { url: origin + '/?id=999' } }, { action: { url: origin + '/mod/forum/discuss.php?d=99' } },
    { modulename: 'page', component: 'mod_page', url: origin + '/mod/forum/discuss.php?d=99' },
    { course: { id: 0 }, courseid: 7 }]) {
    const report = C.analyzeOrdinaryCalendarMonthResponse(buildMoodleMonth(2026, 11, [valid, { ...forum, ...fields }]),
      origin, { year: 2026, month: 11 });
    assert.deepEqual([report.canRetire, report.canRenewStamp, report.items.map(e => e.id)], [false, false, ['100']], JSON.stringify(fields));
  }
  const assign = { ...forum, modulename: 'assign', component: 'mod_assign',
    url: origin + '/mod/assign/view.php?id=88', action: { url: origin + '/mod/assign/view.php?id=88&action=editsubmission' } };
  assert.equal(C.analyzeOrdinaryCalendarMonthResponse(buildMoodleMonth(2026, 11, [assign]),
    origin, { year: 2026, month: 11 }).canRetire, true);
  for (const [mod, action] of [['quiz', '/mod/quiz/startattempt.php?cmid=88'],
    ['feedback', '/mod/feedback/complete.php?id=88']]) {
    const view = origin + '/mod/' + mod + '/view.php?id=88';
    const event = { ...forum, modulename: mod, component: 'mod_' + mod, url: view, eventtype: 'close',
      timestart: time, action: { url: origin + action } };
    const report = C.analyzeOrdinaryCalendarMonthResponse(buildMoodleMonth(2026, 11, [event]),
      origin, { year: 2026, month: 11 });
    assert.deepEqual([report.canRetire, report.items[0]?.url], [true, view]);
    assert.equal(C.allowsRequest(origin + action, { method: 'GET' }, origin), false);
  }
});

test('R3 M2: una hora civil incompleta no admite eventos de un día con timestamp incompatible', () => {
  const { buildMoodleMonth } = require('./moodle-month-helper.cjs');
  const month = { year: 2026, month: 11 };
  const event = { id: 9955, modulename: 'assign', eventtype: 'due', timesort: Date.UTC(2026, 10, 11) / 1000,
    url: origin + '/mod/assign/view.php?id=9955' };
  const positive = { ...event, id: 9956, url: origin + '/mod/assign/view.php?id=9956' };
  const payload = buildMoodleMonth(2026, 11, { 1: [event], 2: [positive] });
  delete payload.date.minutes;
  delete payload.weeks[0].days[0].seconds;
  for (const timestamp of [1, 0, payload.weeks[0].days[1].timestamp + 10 * 3600]) {
    payload.weeks[0].days[0].timestamp = timestamp;
    const report = C.analyzeOrdinaryCalendarMonthResponse(payload, origin, month);
    assert.deepEqual([report.canRetire, report.canRenewStamp, report.items.map(e => e.id)], [false, false, ['9956']]);
  }
});


test('R3-C F2: el helper periódico distingue preservación, reconstrucción y compactación efectiva', () => {
  const { readFileSync } = require('node:fs');
  const { join } = require('node:path');
  const { runInThisContext, runInNewContext } = require('node:vm');
  const source = readFileSync(join(__dirname, 'periodic-check.js'), 'utf8');
  const runner = runInThisContext(source, { filename: 'periodic-check.js' });
  assert.equal(typeof runner, 'function');
  const { inspectPreservedHistory, backedCalendarStamp, compareOrdinaryReplay, observedAppend, verificationPreserved } = runner;
  const now = Date.UTC(2027, 0, 12);
  const time = (key, t) => ({ type: 'month', key, value: { t, items: [] } });
  const recent = time('2027-1', now - 40);
  const other = time('2026-12', now - 30);
  const middle = time('2027-1', now - 20);
  const newer = time('2027-1', now - 10);
  const auto = { type: 'auto', key: 'assign:3', value: { t: now - 37, source: 'moodle', done: true } };
  const manual = { type: 'manual', key: 'forum:4', value: { done: false } };
  const member = { type: 'month', key: '2026-11', value: { t: now - 35, items: [], activeIds: [] } };
  const dueItem = { id: '3', due: 1794495780, mod: 'assign', url: origin + '/mod/assign/view.php?id=3' };
  const dated = { type: 'month', key: '2027-1', value: { t: now - 5, items: [dueItem], activeIds: ['3'] } };
  const failure = { type: 'failure', key: 'calendar:2027-1',
    value: { code: 'TIMEOUT', t: now - 32, retryAt: now + 10 } };
  const before = [recent, auto, other, member, middle, manual, manual, failure];
  const kept = [auto, other, member, manual, manual, failure];
  const after = [...kept, newer];
  const prefix = 'ugr2:' + origin + ':42:';
  const neighbor = 'ugr2:' + origin + ':99:history';
  const raw = changes => ({ [prefix + 'history']: { schema: 1, source: null, changes: structuredClone(changes) },
    [neighbor]: { schema: 1, changes: [structuredClone(other)] } });
  const inspect = (prior, appended, observed) => {
    const input = { before: raw(prior), appended: structuredClone(appended), after: raw(observed), prefix, origin, now };
    return inspectPreservedHistory(input, compareOrdinaryReplay(input, C));
  };
  const observed = observedAppend(before, [structuredClone([...before, newer])]);
  assert.deepEqual(observed, [newer]);
  assert.throws(() => observedAppend(before, [after]), /delta previo/);
  const accepted = inspect(before, observed, after);
  assert.deepEqual(accepted.preservation, { entries: true, replay: true, other: true });
  assert.deepEqual(accepted.compaction, { matches: true, expectedRemoved: 2, actualRemoved: 2 });
  const uncompressed = inspect(before, observed, [...before, newer]);
  assert.deepEqual(uncompressed.preservation, { entries: false, replay: true, other: true });
  assert.deepEqual(uncompressed.compaction, { matches: false, expectedRemoved: 2, actualRemoved: 0 });
  const duplicated = inspect(before, observed, [...after, structuredClone(manual)]);
  assert.deepEqual(duplicated.preservation, { entries: false, replay: true, other: true });
  assert.deepEqual(duplicated.compaction, { matches: false, expectedRemoved: 2, actualRemoved: 1 });
  const coreNoCompactor = {
    readState: C.readState,
    compactOrdinaryCalendarHistory() { throw new Error('No debe invocar el compactador productivo'); }
  };
  assert.deepEqual(inspectPreservedHistory(
    { before: raw(before), appended: observed, after: raw(after), prefix, origin, now },
    compareOrdinaryReplay({ before: raw(before), appended: observed, after: raw(after), prefix, origin, now }, coreNoCompactor)
  ), accepted);
  const zero = inspect([member, manual], [newer], [member, manual, newer]);
  assert.deepEqual(zero.compaction, { matches: true, expectedRemoved: 0, actualRemoved: 0 });
  assert.equal(inspect(after, [dated], [...kept, dated]).compaction.matches, true);
  assert.equal(inspect(before, observed, after.filter(x => x !== auto)).preservation.entries, false);
  assert.equal(inspect(before, observed, after.filter(x => x !== other)).preservation.entries, false);
  assert.equal(inspect(before, observed, after.filter(x => x !== member)).preservation.entries, false);
  assert.equal(inspect(before, observed, [auto, other, member, manual, failure, newer]).preservation.entries, false);
  assert.equal(inspect(before, observed, [other, auto, member, manual, manual, failure, newer]).preservation.entries, false);
  assert.equal(inspect(before, observed, [...kept, time('2027-2', now - 1)]).compaction.matches, false);
  assert.equal(inspect(before, observed, [...kept, time('2027-1', now + 1)]).preservation.replay, false);
  const changedDue = { ...dated, value: { ...dated.value, items: [{ ...dueItem, due: dueItem.due + 10 }] } };
  assert.equal(inspect(after, [dated], [...kept, changedDue]).preservation.entries, false);
  const changedManual = { ...manual, value: { done: true } };
  assert.equal(inspect(before, observed, [auto, other, member, manual, changedManual, failure, newer]).preservation.replay, false);

  const input = { before: raw(before), appended: observed, after: raw(after), prefix, origin, now };
  const callback = runInNewContext('(' + compareOrdinaryReplay.toString() + ')', { UGCore: C, structuredClone });
  assert.deepEqual(inspectPreservedHistory(input, callback(input)), accepted);
  input.after[neighbor].changes.length = 0;
  assert.equal(inspectPreservedHistory(input, compareOrdinaryReplay(input, C)).preservation.other, false);
  const calendarKey = prefix + 'verification';
  const month = '2027-1';
  const at = dated.value.t;
  const data = { ...raw([...kept, dated]),
    [calendarKey]: { schema: 1, records: {}, calendar: { [month]: at }, lastPeriodicRun: now } };
  const replay = C.readState(data, prefix, origin, now);
  assert.equal(backedCalendarStamp(data, prefix, month, now, replay, middle.value.t), true);
  assert.equal(backedCalendarStamp({ ...data, ...raw(after) }, prefix, month, now, replay), false);
  assert.equal(backedCalendarStamp(data, 'ugr2:' + origin + ':99:', month, now, replay), false);
  assert.equal(backedCalendarStamp(data, prefix, month, now, replay, now), false);
  const earlier = time(month, now - 60);
  assert.equal(inspect(before, [earlier], [...kept, earlier]).compaction.matches, true);
  const regressed = { ...raw([...kept, earlier]),
    [calendarKey]: { schema: 1, records: {}, calendar: { [month]: earlier.value.t }, lastPeriodicRun: now } };
  const regressedReplay = C.readState(regressed, prefix, origin, now);
  assert.equal(backedCalendarStamp(regressed, prefix, month, now, regressedReplay, middle.value.t), false);
  const previousData = { ...raw(before),
    [calendarKey]: { schema: 1, records: {}, calendar: { [month]: middle.value.t }, lastPeriodicRun: now - 100 } };
  assert.equal(verificationPreserved(previousData, data, prefix, now, replay), true);
  assert.equal(verificationPreserved(previousData, regressed, prefix, now, regressedReplay), false);
  const activityFailure = { ...failure, key: 'assign:4' };
  const withObservation = { ...data, ...raw([...kept, dated, activityFailure]),
    [calendarKey]: { ...data[calendarKey], records: { 'assign:4': {
      t: 0, stateAt: 0, closedAt: null, observedAt: now,
    } } } };
  assert.equal(verificationPreserved(previousData, withObservation, prefix, now,
    C.readState(withObservation, prefix, origin, now)), true);
  const unsupportedObservation = { ...withObservation, ...raw([...kept, dated]) };
  assert.equal(verificationPreserved(previousData, unsupportedObservation, prefix, now,
    C.readState(unsupportedObservation, prefix, origin, now)), false);
  assert.equal(verificationPreserved(previousData, {
    ...data, [calendarKey]: { ...data[calendarKey], exhaustiveAt: now },
  }, prefix, now, replay), false);
  const future = time(month, now + 1);
  const futureData = { ...raw([...kept, future]),
    [calendarKey]: { schema: 1, records: {}, calendar: { [month]: future.value.t } } };
  assert.equal(backedCalendarStamp(futureData, prefix, month, now, C.readState(futureData, prefix, origin, now)), false);
});

test('R3 M3: compactar respaldos intercalados conserva la reconstrucción en ambos sentidos del reloj', () => {
  const prefix = 'ugr2:' + origin + ':42:';
  const make = (key, t, items = [], activeIds) => ({ type: 'month', key,
    value: { t, items, ...(activeIds === undefined ? {} : { activeIds }) } });
  const item = { id: '21', cmid: '21', mod: 'assign', url: origin + '/mod/assign/view.php?id=21',
    due: 300, synced: 100 };
  const membership = make('2026-11', 100, [item], ['21']);
  const partial = make('2026-11', 200, [{ ...item, id: '22' }], ['21', '22']);
  const retired = make('2026-11', 300, [], []);
  const manual = { type: 'manual', key: 'forum:20', value: { done: true } };
  const history = [make('2026-10', 100), membership, make('2026-11', 200), manual, partial,
    make('2026-10', 200), make('2026-11', 220), retired, make('2026-11', 320), make('2026-11', 340)];
  const compacted = C.compactOrdinaryCalendarHistory(history);
  assert.deepEqual(compacted, [membership, manual, partial, history[5], retired, history[9]]);
  for (const now of [90, 150, 250, 330, 450]) {
    const read = changes => {
      const { cache, failures, manual } = C.readState({ [prefix + 'history']: { schema: 1, changes } }, prefix, origin, now);
      return { cache, failures, manual };
    };
    assert.deepEqual(read(compacted), read(history));
  }
  assert.deepEqual(C.compactOrdinaryCalendarHistory(compacted), compacted);
});

test('P3-B3-I1-R3-A-R1 (R3A-03 y R3A-04): metadatos obligatorios Moodle 4.5, secuencia oficial de padding, y zonas horarias UTC-12..UTC+14 + DST', () => {
  const { buildMoodleMonth } = require('./moodle-month-helper.cjs');
  const m11 = { year: 2026, month: 11 };
  const m10 = { year: 2026, month: 10 };

  // 1. Cada campo obligatorio ausente individualmente impide complete_empty / canRetire / canRenewStamp
  const omitChecks = [
    ['daynames', m => { delete m.daynames; }],
    ['date', m => { delete m.date; }],
    ['date.mday', m => { delete m.date.mday; }],
    ['date.wday', m => { delete m.date.wday; }],
    ['date.yday', m => { delete m.date.yday; }],
    ['date.timestamp', m => { delete m.date.timestamp; }],
    ['day.wday', m => { delete m.weeks[0].days[0].wday; }],
    ['day.year', m => { delete m.weeks[0].days[0].year; }],
    ['day.yday', m => { delete m.weeks[0].days[0].yday; }],
    ['day.timestamp', m => { delete m.weeks[0].days[0].timestamp; }],
    ['day.hasevents', m => { delete m.weeks[0].days[0].hasevents; }],
    ['courseid', m => { delete m.courseid; }],
    ['view', m => { delete m.view; }],
    ['initialeventsloaded', m => { delete m.initialeventsloaded; }]
  ];
  for (const [label, mutator] of omitChecks) {
    const payload = buildMoodleMonth(2026, 11);
    mutator(payload);
    const cls = C.classifyCalendarMonthResponse(payload, m11);
    assert.equal(cls.classification, 'partial', `Omitir ${label} debe degradar a partial`);
    assert.equal(cls.canRetire, false, `Omitir ${label} no puede retirar`);
    assert.equal(cls.canRenewStamp, false, `Omitir ${label} no puede renovar sello`);
    const ch = C.analyzeChoiceCalendarMonthResponse(payload, origin, m11);
    assert.equal(ch.canRetire, false, `Choice: omitir ${label} no puede retirar`);
  }

  // categoryid sigue siendo opcional conforme a Moodle 4.5 month_exporter.php
  const noCat = buildMoodleMonth(2026, 11, [], { omitCategoryId: true });
  assert.equal(C.classifyCalendarMonthResponse(noCat, m11).classification, 'complete_empty');

  // 2. Padding repetido, fuera de orden o con inicio distinto -> failed (secuencia oficial 0..n-1)
  const badPaddingCases = [
    ['prepadding repetido [0,0,0,0]', () => { const m = buildMoodleMonth(2026, 10); m.weeks[0].prepadding = [0, 0, 0, 0]; return [m, m10]; }],
    ['postpadding repetido [2,2,2,2,2]', () => { const m = buildMoodleMonth(2026, 11); m.weeks[m.weeks.length - 1].postpadding = [2, 2, 2, 2, 2]; return [m, m11]; }],
    ['prepadding fuera de orden [0,2,1,3]', () => { const m = buildMoodleMonth(2026, 10); m.weeks[0].prepadding = [0, 2, 1, 3]; return [m, m10]; }],
    ['prepadding inicio 1 [1,2,3,4]', () => { const m = buildMoodleMonth(2026, 10); m.weeks[0].prepadding = [1, 2, 3, 4]; return [m, m10]; }]
  ];
  for (const [label, make] of badPaddingCases) {
    const [payload, expM] = make();
    const cls = C.classifyCalendarMonthResponse(payload, expM);
    assert.equal(cls.classification, 'failed', `${label} debe fallar`);
    assert.ok(cls.fatalIssues.includes('incompatible_padding'), `${label} debe reportar incompatible_padding`);
  }

  // 3. R3A-04: Zonas horarias reales UTC-12..UTC+14 (incl. UTC+13, UTC+14, UTC-12, UTC-05, UTC+05:30, UTC+13:45)
  for (const offsetHours of [-12, -5, 0, 5.5, 12.75, 13, 13.75, 14]) {
    const payload = buildMoodleMonth(2026, 11, [], { tzOffsetSec: offsetHours * 3600 });
    const cls = C.classifyCalendarMonthResponse(payload, m11);
    assert.equal(cls.classification, 'complete_empty', `UTC${offsetHours >= 0 ? '+' : ''}${offsetHours} debe acreditarse complete_empty`);
    assert.equal(cls.canRetire, true);
    assert.equal(cls.canRenewStamp, true);
  }

  // 4. R3A-04: Cambios de horario (DST spring-forward 23h, fall-back 25h, Lord Howe 23.5h, NZ +12 -> +13)
  const buildDstMonth = (year, month, offsetForDay) => {
    const m = buildMoodleMonth(year, month);
    for (const w of m.weeks) {
      for (const d of w.days) {
        d.timestamp = Math.floor(Date.UTC(year, month - 1, d.mday, 0, 0, 0) / 1000) - offsetForDay(d.mday);
      }
    }
    m.date.timestamp = m.weeks[0].days[0].timestamp;
    return m;
  };
  assert.equal(C.classifyCalendarMonthResponse(buildDstMonth(2026, 3, d => (d < 8 ? -5 : -4) * 3600), { year: 2026, month: 3 }).classification, 'complete_empty', 'DST spring-forward UTC-5 -> UTC-4');
  assert.equal(C.classifyCalendarMonthResponse(buildDstMonth(2026, 11, d => (d < 1 ? -4 : -5) * 3600), m11).classification, 'complete_empty', 'DST fall-back en día 1');
  assert.equal(C.classifyCalendarMonthResponse(buildDstMonth(2026, 10, d => (d < 4 ? 10.5 : 11) * 3600), m10).classification, 'complete_empty', 'DST Lord Howe +10:30 -> +11:00');
  assert.equal(C.classifyCalendarMonthResponse(buildDstMonth(2026, 9, d => (d < 27 ? 12 : 13) * 3600), { year: 2026, month: 9 }).classification, 'complete_empty', 'DST NZ +12 -> +13');

  // 5. R3A-04: Contradicciones de zona horaria / fecha SÍ son rechazadas
  assert.equal(C.classifyCalendarMonthResponse(buildMoodleMonth(2026, 11, [], { tzOffsetSec: 15 * 3600 }), m11).classification, 'failed', 'UTC+15 fuera de rango IANA');
  assert.equal(C.classifyCalendarMonthResponse(buildMoodleMonth(2026, 11, [], { tzOffsetSec: -13 * 3600 }), m11).classification, 'failed', 'UTC-13 fuera de rango IANA');
  // Mezcla imposible UTC+14 y UTC-12 en el mismo mes
  assert.equal(C.classifyCalendarMonthResponse(buildDstMonth(2026, 11, d => (d < 15 ? 14 : -12) * 3600), m11).classification, 'failed', 'Deriva de zona horaria > 2h dentro del mes');
  // date.timestamp correspondiente a otro día (día anterior)
  const badDateTs = buildMoodleMonth(2026, 11, [], { tzOffsetSec: 14 * 3600 });
  badDateTs.date.timestamp -= 86400;
  assert.equal(C.classifyCalendarMonthResponse(badDateTs, m11).classification, 'failed', 'date.timestamp de día anterior contradice day[1].timestamp');
  // date.timestamp con hora local válida del día 1 (15:30 local en UTC+14) SÍ se admite
  const midDayDateTs = buildMoodleMonth(2026, 11, [], { tzOffsetSec: 14 * 3600 });
  midDayDateTs.date.timestamp += 15 * 3600 + 1800;
  Object.assign(midDayDateTs.date, { hours: 15, minutes: 30 });
  assert.equal(C.classifyCalendarMonthResponse(midDayDateTs, m11).classification, 'complete_empty', 'date.timestamp dentro del día local 1 en UTC+14');

  // 6. Combinaciones de defectos y casos combinados válidos
  const tsNov = Math.floor(Date.UTC(2026, 10, 15, 18, 0, 0) / 1000);
  const ordOk = { id: 9401, modulename: 'assign', eventtype: 'due', name: 'A9401', url: `${origin}/mod/assign/view.php?id=9401`, timesort: tsNov, timestart: tsNov, course: { id: 7, fullname: 'C7' } };
  const ordBad = { id: 9402, modulename: 'forum', eventtype: 'due', name: 'FoBad', url: null, timesort: tsNov, timestart: tsNov, course: { id: 7, fullname: 'C7' } };
  const unsup = { id: 9403, modulename: 'bigbluebuttonbn', eventtype: 'session', name: 'BBB', timestart: tsNov, url: `${origin}/mod/bigbluebuttonbn/view.php?id=9403` };
  // Combinación válida: UTC+14 + categoryid omitido + módulo no soportado + repetición legítima en 2 días -> complete_populated
  const comboValid = buildMoodleMonth(2026, 11, { 15: [ordOk, unsup], 16: [ordOk] }, { tzOffsetSec: 14 * 3600, omitCategoryId: true });
  const repComboValid = C.analyzeOrdinaryCalendarMonthResponse(comboValid, origin, m11);
  assert.equal(repComboValid.classification, 'complete_populated');
  assert.equal(repComboValid.canRetire, true);
  assert.equal(repComboValid.items.length, 1);

  // Combinación de defectos: sin daynames + forum url:null + evento positivo nuevo + colisión parcial contra persistido
  const comboCache = C.empty();
  C.mergeMonth(comboCache, '2026-11', { t: tsNov * 1000, items: [{ ...C.item(ordOk, origin), synced: tsNov * 1000 }], activeIds: ['9401'] });
  const colliding9401 = { id: 9401, modulename: 'forum', eventtype: 'due', name: 'Col', url: `${origin}/mod/forum/view.php?id=9999`, timesort: tsNov, timestart: tsNov, course: { id: 7, fullname: 'C7' } };
  const newValid9405 = { id: 9405, modulename: 'quiz', eventtype: 'close', name: 'Q9405', url: `${origin}/mod/quiz/view.php?id=9405`, timesort: tsNov + 60, timestart: tsNov + 60, course: { id: 7, fullname: 'C7' } };
  const comboBad = buildMoodleMonth(2026, 11, { 15: [colliding9401, ordBad, newValid9405] });
  delete comboBad.daynames;
  const repComboBad = C.analyzeOrdinaryCalendarMonthResponse(comboBad, origin, m11);
  assert.equal(repComboBad.classification, 'partial');
  assert.equal(repComboBad.canRetire, false);
  assert.equal(repComboBad.rejectedCount, 1);
  const planComboBad = C.planOrdinaryMonthMerge(comboCache, '2026-11', repComboBad, { syncedAt: tsNov * 1000 + 5000 });
  assert.equal(planComboBad.partial, true);
  assert.equal(planComboBad.canRenewStamp, false);
  assert.equal(planComboBad.collisionCount, 1);
  C.mergeMonth(comboCache, '2026-11', planComboBad.snapshot, { partial: true });
  const byIdCombo = new Map(comboCache.months['2026-11'].items.map(i => [i.id, i]));
  assert.equal(byIdCombo.get('9401').mod, 'assign', '9401 sigue siendo assign tras combinación de defectos');
  assert.equal(byIdCombo.get('9405').mod, 'quiz', 'hecho positivo independiente 9405 sí se incorpora');
  assert.equal(comboCache.months['2026-11'].t, tsNov * 1000, 'sello completo intacto');
});


function choiceGenerationFixture(cmid, now) {
  const key = 'choice:' + cmid;
  const month = '2026-11';
  const scope = { origin, userId: '42' };
  const at = Math.floor((now - 60000) / 1000);
  const event = {
    id: cmid, instance: cmid, modulename: 'choice', component: 'mod_choice',
    eventtype: 'close', visible: 1, timestart: at, timesort: at,
    url: origin + '/mod/choice/view.php?id=' + cmid, activityname: 'Consulta de prueba',
    course: { id: 7, fullnamedisplay: 'Curso sintético' }
  };
  const merge = (state, events, time, options = {}) => C.mergeChoiceCalendarMonth(state, month, events, {
    ...scope, now: time, activeMonthKeys: [month], ...options
  });
  const reload = state => JSON.parse(JSON.stringify(state));
  const view = (state, time) => {
    const inspected = C.inspectChoiceAcademicState(state, origin, '42', time);
    const item = C.consolidateChoiceCalendar(inspected.eligible.months, origin, {
      now: time, activeMonthKeys: [month]
    }).map.get(key);
    return { item, inspected, projection: C.projectChoiceAcademicRecord(inspected, item, time) };
  };
  const confirm = (state, time, generation) => C.mergeChoiceAcademicObservation(
    state, view(state, time).item, { at: time, observedAt: time, result: 'confirmed', courseConfirmed: true },
    makeObs({
      participation: 'answered', availability: 'closed', editable: 'locked', quality: 'confirmed',
      participationSource: 'yourselection', availabilitySource: 'calendar_window',
      identity: { ...scope, mod: 'choice', cmid: String(cmid), courseId: 7 }
    }), { ...scope, now: time, expectedGeneration: generation }
  );
  const initial = confirm(merge(C.emptyChoiceAcademicState(), [event], now - 20000).state, now - 19000, 1).state;
  return { key, event, merge, view, confirm, reload, initial };
}

for (const [name, transition] of [
  ['baja acreditada', () => []],
  ['conflicto material de fechas', event => [event, { ...event, id: event.id + 1, timestart: event.timestart + 60, timesort: event.timesort + 60 }]]
]) {
  test('R3B-01: ' + name + ' invalida evidencia y respuestas tardías tras recarga', () => {
    const now = Date.UTC(2026, 10, 20, 15, 0, 0);
    const f = choiceGenerationFixture(7501, now);
    assert.equal(f.view(f.initial, now - 18000).projection.confirmedCurrent, true);
    const interrupted = f.reload(f.merge(f.initial, transition(f.event), now - 15000).state);
    assert.equal(f.view(interrupted, now - 14000).projection.confirmedCurrent, false);
    const restored = f.reload(f.merge(interrupted, [f.event], now - 10000).state);
    const { projection, inspected } = f.view(restored, now);
    assert.equal(projection.confirmedCurrent, false);
    assert.equal(projection.historicalOnly, true);
    assert.equal(projection.lastConfirmedAt, now - 19000);
    assert.equal(f.confirm(restored, now, 1).status, 'superseded');
    const current = f.confirm(restored, now, inspected.eligible.bindingEpochs[f.key].generation);
    assert.equal(current.status, 'written');
    assert.equal(f.view(f.reload(current.state), now).projection.confirmedCurrent, true);
  });
}

test('R3B-02: capacidad protegida conserva el estado y la invalidación tras recarga', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const f = choiceGenerationFixture(7501, now);
  const mk = '2026-11';
  const active = Array.from({ length: 300 }, (_, i) => ({
    ...f.event, id: 8000 + i, instance: 8000 + i, url: origin + '/mod/choice/view.php?id=' + (8000 + i)
  }));
  for (const size of [299, 300]) {
    const state = f.merge(f.initial, [f.event, ...active.slice(0, size)], now - 17000).state;
    const prior = state.bindingEpochs[f.key];
    delete state.bindingEpochs[f.key]; // Registro legado con observación y sin una entrada de generación.
    for (const event of active.slice(0, size)) {
      state.bindingEpochs['choice:' + event.instance] = { ...prior, url: event.url };
    }
    const retired = f.reload(f.merge(state, active.slice(0, size), now - 15000).state);
    const restored = f.reload(f.merge(retired, [f.event, ...active.slice(0, size)], now - 12000).state);
    const view = f.view(restored, now - 11000);
    assert.equal(Object.keys(restored.bindingEpochs).length <= 300, true);
    assert.equal(view.inspected.overLimit, false);
    assert.equal(view.projection.confirmedCurrent, false);
    assert.equal(view.projection.lastConfirmedAt, now - 19000);
    assert.equal(f.confirm(restored, now - 10000, 1).changed, false);
    assert.ok(restored.months[mk]);
    const reduced = f.merge(restored, [f.event, ...active.slice(0, 298)], now - 8000).state;
    const free = f.reload(f.merge(reduced, [f.event, ...active.slice(0, 298)], now - 7000).state);
    const generation = f.view(free, now).inspected.eligible.bindingEpochs[f.key].generation;
    assert.equal(f.view(free, now).projection.confirmedCurrent, false);
    const verified = f.confirm(free, now, generation);
    assert.equal(verified.changed, true);
    assert.equal(f.view(verified.state, now).projection.confirmedCurrent, true);
  }
});

test('R3B-01: ausencia parcial y omisión por capacidad conservan un vínculo acreditado', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const f = choiceGenerationFixture(7501, now);
  const partial = f.merge(f.initial, [], now - 12000, { completeness: 'partial', canRetire: false });
  const crowded = Array.from({ length: 501 }, (_, i) => ({
    ...f.event, id: 8000 + i, instance: 8000 + i, url: origin + '/mod/choice/view.php?id=' + (8000 + i)
  }));
  const omitted = f.merge(partial.state, crowded, now - 10000);
  assert.ok(omitted.omittedByCapacity > 0);
  assert.equal(f.view(omitted.state, now).item.retired, false);
  assert.equal(omitted.state.bindingEpochs[f.key].generation, 1);
  assert.equal(omitted.state.items[f.key].choice.lastConfirmedAt, now - 19000);
});

function saturatedChoiceEpochs(f, now, count = 300) {
  const at = f.event.timestart;
  const events = Array.from({ length: count }, (_, index) => {
    const cmid = 8000 + index;
    return { ...f.event, id: cmid, instance: cmid, url: origin + '/mod/choice/view.php?id=' + cmid };
  });
  const bindingEpochs = Object.fromEntries(events.map(event => [
    'choice:' + event.instance, {
      generation: 7, courseId: 7, url: event.url, openAt: null, closeAt: at * 1000, updatedAt: now - 30000
    }
  ]));
  return { events, bindingEpochs };
}

test('R3B-F1: generación histórica sin época difiere cambios de identidad antes del despacho', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const f = choiceGenerationFixture(8861, now);
  const { events, bindingEpochs } = saturatedChoiceEpochs(f, now);
  let state = { ...f.initial, bindingEpochs };
  const variations = [
    { courseId: 8, offset: 0 },
    { courseId: 9, offset: 90 },
    { courseId: 7, offset: 90 },
    { courseId: 7, offset: 0, retired: true },
    { courseId: 7, offset: 0 },
    { courseId: 7, offset: 0, conflict: true },
    { courseId: 7, offset: 0 },
    { courseId: 8, offset: 0 }
  ];
  for (const [index, variation] of variations.entries()) {
    const { courseId, offset, retired, conflict } = variation;
    const time = now + index;
    const start = f.event.timestart + offset;
    const changed = { ...f.event, timestart: start, timesort: start, course: { ...f.event.course, id: courseId } };
    const fresh = retired ? [] : [changed];
    if (conflict) fresh.push({ ...changed, id: changed.id + 1, timestart: start + 120, timesort: start + 120 });
    state = f.reload(f.merge(state, [...events, ...fresh], time).state);
    const { item, inspected, projection } = f.view(state, time);
    const resolved = C.resolveChoiceAcademicRecord(inspected, item, time);
    const selected = C.planChoiceChecks([item], inspected, { mode: 'all', now: time }).selected;
    assert.deepEqual([state.items[f.key].binding.generation, resolved.slotDeferred, selected.length,
      projection.confirmedCurrent, Object.keys(state.bindingEpochs).length], [0, true, 0, false, 300]);
    assert.equal(state.items[f.key].choice.lastConfirmedAt, now - 19000);
  }
});

test('R3B-F2: una actividad nueva recupera una época desalojable y persiste', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const f = choiceGenerationFixture(7604, now);
  const { bindingEpochs } = saturatedChoiceEpochs(f, now);
  const state = f.merge({ ...C.emptyChoiceAcademicState(), bindingEpochs }, [f.event], now).state;
  const { item, inspected } = f.view(state, now);
  const plan = C.planChoiceChecks([item], inspected, { mode: 'all', now });
  assert.equal(plan.selected.length, 1);
  const saved = f.confirm(state, now, plan.selected[0].plannedGeneration);
  assert.equal(saved.status, 'written');
  assert.equal(Object.keys(saved.state.bindingEpochs).length, 300);
  assert.equal(saved.state.bindingEpochs['choice:8000'], undefined);
  assert.equal(f.view(f.reload(saved.state), now).projection.confirmedCurrent, true);
});

test('R3B-F3: el plan y la ronda distinguen retirada definitiva de capacidad aplazada', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const f = choiceGenerationFixture(7801, now);
  const { events, bindingEpochs } = saturatedChoiceEpochs(f, now, 299);
  const retired = { ...f.event, id: 7802, instance: 7802, url: origin + '/mod/choice/view.php?id=7802' };
  const pending = { ...f.event, id: 7803, instance: 7803, url: origin + '/mod/choice/view.php?id=7803' };
  const seed = f.merge({ ...C.emptyChoiceAcademicState(), bindingEpochs }, [retired, ...events], now - 10).state;
  const state = f.merge(seed, [f.event, pending, ...events], now).state;
  const { inspected } = f.view(state, now);
  const cal = C.consolidateChoiceCalendar(inspected.eligible.months, origin, { now, activeMonthKeys: ['2026-11'] });
  const work = [f.key, 'choice:7802', 'choice:7803'].map(key => cal.map.get(key));
  const plan = C.planChoiceChecks(work, inspected, { mode: 'all', now });
  assert.deepEqual(plan.selected.map(entry => entry.item.key), [f.key]);
  const saved = f.confirm(state, now, plan.selected[0].plannedGeneration);
  const succeeded = [{ key: f.key, courseId: 7, generation: saved.state.bindingEpochs[f.key].generation }];
  const scheduled = C.updateChoiceScheduler(saved.state, { mode: 'all', plan, calendarItems: work, succeeded }, { origin, userId: '42', now });
  const summary = C.computeChoiceReverifySummary(work, f.view(scheduled.state, now).inspected, now);
  assert.deepEqual([summary.state, summary.attendedCount, summary.remainingCount, summary.deferredCount], ['deferred', 1, 0, 1]);
});

test('R3B-F2: promoción usa solo la víctima elegible y mantiene los 64 antecedentes', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const f = choiceGenerationFixture(7604, now);
  const { events, bindingEpochs } = saturatedChoiceEpochs(f, now);
  const victim = 'choice:8299';
  const active = events.slice(64, -1);
  bindingEpochs['choice:8000'].updatedAt = now + 60000;
  const template = f.initial.items[f.key];
  const historyByIdentity = Object.fromEntries(events.slice(0, 64).map(event => {
    const cmid = String(event.instance);
    const key = 'choice:' + cmid;
    return [key + '@7', { ...template, binding: { ...template.binding, cmid, key, url: event.url } }];
  }));
  const state = f.merge({ ...C.emptyChoiceAcademicState(), bindingEpochs, historyByIdentity }, [f.event, ...active], now).state;
  const { item, inspected } = f.view(state, now);
  const compBind = C.discoveredBinding({ mod: 'choice', cmid: '7604', url: f.event.url, courseId: 7, discoveredAt: now - 4000 }, origin, now);
  const comp = C.mergeDiscoveredEvidence(undefined, compBind, { at: now, observedAt: now, result: 'confirmed', courseConfirmed: true },
    undefined, origin, now, { userId: '42', observation: makeObs({
      participation: 'answered', availability: 'closed', editable: 'locked', quality: 'confirmed',
      participationSource: 'yourselection', availabilitySource: 'calendar_window',
      identity: { origin, userId: '42', mod: 'choice', cmid: '7604', courseId: 7 }
    }) }).state;
  assert.equal(C.choiceAcademicAdmission(inspected, item, now).victim, victim);
  const promoted = C.promoteComplementaryChoice(state, item, comp, { origin, userId: '42', now });
  assert.equal(promoted.changed, true);
  assert.equal(promoted.state.bindingEpochs[victim], undefined);
  assert.equal(Object.keys(promoted.state.bindingEpochs).length, 300);
  assert.deepEqual(promoted.state.historyByIdentity, inspected.persisted.historyByIdentity);
  assert.ok(promoted.state.bindingEpochs['choice:8000'].updatedAt > now);
  assert.equal(f.view(promoted.state, now).projection.confirmedCurrent, false);
});

test('R3B-F2: una observación antigua no adquiere vigencia al reutilizar un número de generación', () => {
  const now = Date.UTC(2026, 10, 20, 15, 0, 0);
  const f = choiceGenerationFixture(7604, now);
  const { events, bindingEpochs } = saturatedChoiceEpochs(f, now);
  const last = events[0];
  const oldEpoch = { ...bindingEpochs['choice:8000'], generation: 1 };
  bindingEpochs['choice:8000'] = oldEpoch;
  const state = f.merge({ ...C.emptyChoiceAcademicState(), bindingEpochs }, [f.event], now).state;
  const admitted = f.confirm(state, now, 1);
  assert.equal(admitted.state.bindingEpochs['choice:8000'], undefined);
  const later = f.merge(admitted.state, [last], now + 1000).state;
  const cal = C.consolidateChoiceCalendar(later.months, origin, { now: now + 1000, activeMonthKeys: ['2026-11'] });
  const item = cal.map.get('choice:8000');
  const attempt = { at: now + 1000, observedAt: now + 1000, result: 'confirmed', courseConfirmed: true };
  const observation = makeObs({
    participation: 'answered', availability: 'closed', editable: 'locked', quality: 'confirmed',
    participationSource: 'yourselection', availabilitySource: 'calendar_window',
    identity: { origin, userId: '42', mod: 'choice', cmid: '8000', courseId: 7 }
  });
  const options = { origin, userId: '42', now: now + 1000, expectedGeneration: 1 };
  const late = C.mergeChoiceAcademicObservation(later, item, attempt, observation, { ...options, expectedEpoch: oldEpoch });
  assert.equal(late.status, 'superseded');
  assert.equal(late.changed, false);
  assert.equal(C.mergeChoiceAcademicObservation(later, item, attempt, observation, { ...options, expectedEpoch: null }).status, 'written');
});

function createContentJsHarness({
  releaseEnabled = false,
  initialStorage = {},
  now: initialNow = Date.UTC(2026, 10, 20, 15, 0, 0),
  userId = 42,
  onCalendar,
  onActivity,
  onMy,
  storageHooks = {}
} = {}) {
  const { readFileSync } = require('node:fs');
  const { join } = require('node:path');
  const { runInNewContext } = require('node:vm');

  const host = origin;
  const scopePrefix = `ugr2:${host}:${userId}:`;
  let currentNow = initialNow;
  let currentUserId = userId;
  let perfMs = 1000;
  const store = new Map(Object.entries(structuredClone(initialStorage)));
  const storageListeners = new Set();
  const windowListeners = new Map();
  const timers = new Set();
  const httpLog = [];

  function emitStorageChanged(changes) {
    const payload = structuredClone(changes);
    for (const listener of [...storageListeners]) {
      listener(payload, 'local');
    }
  }

  function makeEl(tag = 'div') {
    const attrs = new Map();
    const children = new Map();
    const el = {
      tagName: String(tag).toUpperCase(),
      id: '',
      className: '',
      hidden: false,
      disabled: false,
      open: false,
      value: '',
      textContent: '',
      innerHTML: '',
      tabIndex: 0,
      scrollTop: 0,
      dataset: {},
      style: {
        display: 'block',
        visibility: 'visible',
        setProperty() {},
        removeProperty() {}
      },
      classList: {
        contains() { return false; },
        toggle() {},
        add() {},
        remove() {},
        [Symbol.iterator]() { return [][Symbol.iterator](); }
      },
      children: [],
      childElementCount: 0,
      parentElement: null,
      parentNode: null,
      nextElementSibling: null,
      previousElementSibling: null,
      firstElementChild: null,
      isConnected: true,
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); },
      toggleAttribute(k, force) {
        if (force === undefined) { if (attrs.has(k)) attrs.delete(k); else attrs.set(k, ''); }
        else if (force) attrs.set(k, '');
        else attrs.delete(k);
      },
      querySelector(sel) {
        if (!children.has(sel)) children.set(sel, makeEl('div'));
        return children.get(sel);
      },
      querySelectorAll() { return []; },
      addEventListener() {},
      removeEventListener() {},
      before() {},
      after() {},
      prepend() {},
      append() {},
      insertBefore() {},
      replaceWith() {},
      remove() {},
      focus() {},
      closest() { return null; },
      matches() { return false; },
      contains() { return false; },
      getClientRects() { return [{ width: 10, height: 10 }]; }
    };
    if (tag === 'template') el.content = { firstElementChild: makeEl('li') };
    return el;
  }

  function parseSyntheticHtml(html) {
    const scripts = [];
    for (const m of String(html).matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
      scripts.push({ textContent: m[1] });
    }
    const bodyMatch = /<body\b([^>]*)>/i.exec(html);
    const bodyAttrs = bodyMatch ? bodyMatch[1] : '';
    const bodyId = (/id="([^"]+)"/i.exec(bodyAttrs) || [])[1] || '';
    const bodyClasses = ((/class="([^"]+)"/i.exec(bodyAttrs) || [])[1] || '').split(/\s+/).filter(Boolean);
    const hasLogin = /id="page-login-index"|form#login|<form[^>]*id="login"/i.test(html);
    const hasAssignSubmitted = /submissionstatussubmitted/i.test(html);
    const hasAssignNew = /submissionstatusnew/i.test(html);

    const makeNode = (text, classes = [], parent = null, extra = {}) => {
      const textChild = text ? { nodeType: 3, nodeValue: text, textContent: text, nextSibling: null } : null;
      return {
        nodeType: 1,
        textContent: text,
        innerHTML: text,
        parentElement: parent,
        style: { display: 'block', visibility: 'visible' },
        classList: {
          contains: c => classes.includes(c),
          [Symbol.iterator]: () => classes[Symbol.iterator]()
        },
        children: [],
        firstChild: textChild,
        childNodes: textChild ? [textChild] : [],
        closest: () => null,
        matches: sel => classes.some(c => sel.includes('.' + c)),
        getAttribute: () => null,
        hasAttribute: () => false,
        querySelector: () => null,
        querySelectorAll: () => [],
        contains: () => false,
        ...extra
      };
    };

    const assignStatusNode = hasAssignSubmitted
      ? makeNode('Enviado para calificar', ['submissionstatussubmitted'])
      : hasAssignNew
        ? makeNode('Sin entrega', ['submissionstatusnew'])
        : null;
    // Only the flat selection and form markup used by the Choice fixtures is adapted.
    const mainHtml = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html)?.[1] ?? '';
    const formPattern = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
    const attributes = source => new Map(Array.from(
      source.matchAll(/(?:^|\s)([a-z][\w:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?/gi),
      ([, name, doubleQuoted, singleQuoted, bare]) => [name.toLowerCase(), doubleQuoted ?? singleQuoted ?? bare ?? '']
    ));
    function choiceNode(tagName, attrs, text = '') {
      const classes = (attrs.get('class') ?? '').split(/\s+/).filter(Boolean);
      const node = makeNode(text, classes, null, {
        tagName, id: attrs.get('id') ?? '',
        name: attrs.get('name') ?? '', value: attrs.get('value') ?? '',
        type: (attrs.get('type') ?? '').toLowerCase(), disabled: attrs.has('disabled'),
        getAttribute: attr => attrs.get(attr) ?? null,
        hasAttribute: attr => attrs.has(attr)
      });
      for (const [, property, value] of (attrs.get('style') ?? '').matchAll(/\b(display|visibility)\s*:\s*([a-z-]+)/gi)) {
        node.style[property.toLowerCase()] = value.toLowerCase();
      }
      node.matches = sel => sel === ':disabled' ? node.disabled :
        sel === 'input[type="hidden"]:not(:disabled)' && tagName === 'INPUT' && node.type === 'hidden' && !node.disabled;
      node.closest = sel => {
        for (let parent = node; parent; parent = parent.parentElement) {
          if (sel.startsWith('[hidden],') && (parent.hasAttribute('hidden') || parent.hasAttribute('inert') ||
              parent.getAttribute('aria-hidden') === 'true' ||
              ['d-none', 'hidden', 'visually-hidden', 'sr-only'].some(name => parent.classList?.contains(name)))) return parent;
          if (sel.startsWith('[disabled],') && (parent.hasAttribute('disabled') || parent.getAttribute('aria-disabled') === 'true')) {
            return parent;
          }
        }
        return null;
      };
      return node;
    }

    const selectionNodes = [];
    for (const [, rawAttrs, text] of mainHtml.replace(formPattern, '').matchAll(/<div\b([^>]*)>([^<]*)<\/div>/gi)) {
      const attrs = attributes(rawAttrs);
      if (attrs.get('id') === 'yourselection') selectionNodes.push(choiceNode('DIV', attrs, text));
    }
    const forms = [], choiceNodes = new Set(selectionNodes);
    for (const [, formAttrs, formBody] of mainHtml.matchAll(formPattern)) {
      const formNode = choiceNode('FORM', attributes(formAttrs));
      const listMatch = Array.from(formBody.matchAll(/<ul\b([^>]*)>[\s\S]*?<\/ul>/gi))
        .find(([, rawAttrs]) => (attributes(rawAttrs).get('class') ?? '').split(/\s+/).includes('choices'));
      const listNode = listMatch ? choiceNode('UL', attributes(listMatch[1])) : null;
      const answers = [], elements = [];
      const answerSelector = 'input[type="radio"], input[type="checkbox"]';
      if (listNode) {
        listNode.parentElement = formNode;
        listNode.querySelectorAll = sel => sel === answerSelector ? answers : [];
        choiceNodes.add(listNode);
      }
      for (const input of formBody.matchAll(/<input\b([^>]*)>/gi)) {
        const node = choiceNode('INPUT', attributes(input[1]));
        const inList = listMatch && input.index > listMatch.index && input.index < listMatch.index + listMatch[0].length;
        node.parentElement = inList ? listNode : formNode;
        if (inList && ['radio', 'checkbox'].includes(node.type)) answers.push(node);
        elements.push(node);
        choiceNodes.add(node);
      }
      formNode.elements = elements;
      formNode.querySelector = sel => sel === 'ul.choices' ? listNode : null;
      formNode.querySelectorAll = sel => {
        if (sel === 'ul.choices input[type="radio"], ul.choices input[type="checkbox"]') return answers;
        if (sel === 'input[type="submit"], button[type="submit"]') return elements.filter(node => node.type === 'submit');
        return [];
      };
      forms.push(formNode);
      choiceNodes.add(formNode);
    }

    const mainNode = {
      nodeType: 1,
      id: 'region-main',
      style: { display: 'block', visibility: 'visible' },
      parentElement: null,
      closest: () => null,
      matches: () => false,
      getAttribute: () => null,
      hasAttribute: () => false,
      contains: n => n === assignStatusNode || choiceNodes.has(n),
      querySelector(sel) {
        if (sel === '#yourselection' || sel === '[id="yourselection"]') return selectionNodes[0] ?? null;
        return null;
      },
      querySelectorAll(sel) {
        if (sel === '#yourselection' || sel === '[id="yourselection"]') return selectionNodes;
        if (sel === 'form') return forms;
        if (sel.includes('.submissionstatus') && assignStatusNode) return [assignStatusNode];
        return [];
      }
    };
    for (const node of [...selectionNodes, ...forms]) node.parentElement = mainNode;
    if (assignStatusNode) assignStatusNode.parentElement = mainNode;

    return {
      baseURI: 'about:blank',
      defaultView: null,
      location: null,
      body: {
        id: bodyId,
        className: bodyClasses.join(' '),
        classList: {
          contains: c => bodyClasses.includes(c),
          [Symbol.iterator]: () => bodyClasses[Symbol.iterator]()
        },
        querySelector: mainNode.querySelector,
        querySelectorAll: mainNode.querySelectorAll
      },
      querySelector(sel) {
        if (sel.includes('form#login')) return hasLogin ? {} : null;
        if (sel.includes('input[type="password"]')) return hasLogin ? {} : null;
        if (sel.includes('#region-main') || sel.includes('main')) return mainNode;
        return null;
      },
      querySelectorAll(sel) {
        if (sel === 'script:not([src])') return scripts;
        if (sel === '#region-main' || sel === 'main, [role="main"]') return [mainNode];
        if (sel.includes('.submissionstatus') && assignStatusNode) return [assignStatusNode];
        return [];
      }
    };
  }

  const locksHeld = new Map();
  const lockQueues = new Map();
  const navigatorLocks = {
    async request(name, optsOrFn, maybeFn) {
      const fn = typeof optsOrFn === 'function' ? optsOrFn : maybeFn;
      const opts = typeof optsOrFn === 'object' && optsOrFn ? optsOrFn : {};
      if (opts.signal?.aborted) throw new Error('AbortError');
      if (opts.mode === 'shared') {
        const entry = { name, mode: 'shared' };
        locksHeld.set(entry, true);
        try { return await fn(entry); } finally { locksHeld.delete(entry); }
      }
      const prev = lockQueues.get(name) || Promise.resolve();
      let release;
      const current = new Promise(r => { release = r; });
      lockQueues.set(name, prev.then(() => current));
      await prev;
      if (opts.signal?.aborted) { release(); throw new Error('AbortError'); }
      const entry = { name, mode: 'exclusive' };
      locksHeld.set(entry, true);
      try { return await fn(entry); } finally { locksHeld.delete(entry); release(); }
    },
    async query() {
      return { held: [...locksHeld.keys()], pending: [] };
    }
  };

  const rawStorage = {
    async getKeys() { return [...store.keys()]; },
    async get(keys) {
      let list;
      if (keys === null || keys === undefined) list = [...store.keys()];
      else if (typeof keys === 'string') list = [keys];
      else if (Array.isArray(keys)) list = keys;
      else list = Object.keys(keys);
      const out = {};
      for (const k of list) if (store.has(k)) out[k] = structuredClone(store.get(k));
      return out;
    },
    async set(values) {
      const changes = {};
      for (const [k, v] of Object.entries(values)) {
        const hadOld = store.has(k);
        const oldValue = hadOld ? structuredClone(store.get(k)) : undefined;
        const normalized = JSON.parse(JSON.stringify(v));
        store.set(k, normalized);
        changes[k] = hadOld
          ? { oldValue, newValue: structuredClone(normalized) }
          : { newValue: structuredClone(normalized) };
      }
      return changes;
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      const changes = {};
      for (const k of list) {
        if (!store.has(k)) continue;
        const oldValue = structuredClone(store.get(k));
        store.delete(k);
        changes[k] = { oldValue };
      }
      return changes;
    }
  };

  const chromeStorageLocal = {
    getKeys: () => rawStorage.getKeys(),
    async get(keys) {
      if (storageHooks.beforeGet) await storageHooks.beforeGet(keys);
      const data = await rawStorage.get(keys);
      if (storageHooks.afterGet) await storageHooks.afterGet(keys, data);
      return data;
    },
    async set(values) {
      if (storageHooks.beforeSet) {
        const override = await storageHooks.beforeSet(values, rawStorage, emitStorageChanged);
        if (override === 'handled') return;
      }
      const changes = await rawStorage.set(values);
      if (storageHooks.onSetChanges) {
        await storageHooks.onSetChanges(values, changes, emitStorageChanged);
      } else {
        emitStorageChanged(changes);
      }
    },
    async remove(keys) {
      const changes = await rawStorage.remove(keys);
      if (Object.keys(changes).length) emitStorageChanged(changes);
    }
  };

  const regionMain = makeEl('main');
  const documentListeners = new Map();
  const rootDocument = {
    hidden: false,
    referrer: '',
    activeElement: null,
    documentElement: makeEl('html'),
    head: makeEl('head'),
    body: makeEl('body'),
    getElementById(id) { return id === 'ugr-panel' ? null : id === 'region-main' ? regionMain : null; },
    createElement(tag) { return makeEl(tag); },
    querySelector(sel) {
      if (sel.includes('#region-main') || sel === 'main') return regionMain;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === 'script:not([src])') {
        return [{ textContent: JSON.stringify({ userId: currentUserId, sesskey: 'fixtureSesskey' }) }];
      }
      return [];
    },
    addEventListener(type, fn) {
      if (!documentListeners.has(type)) documentListeners.set(type, new Set());
      documentListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { documentListeners.get(type)?.delete(fn); }
  };

  const makeResponse = ({ status = 200, url, body = '', headers = {} }) => ({
    ok: status >= 200 && status < 300,
    status,
    type: 'basic',
    redirected: false,
    url,
    headers: { get: name => headers[name] ?? headers[name.toLowerCase()] ?? null },
    text: async () => body
  });

  async function fakeFetch(url, options = {}) {
    const parsed = new URL(url);
    const method = options.method || 'GET';
    httpLog.push({ method, path: parsed.pathname + parsed.search });
    if (parsed.pathname === '/my/' && method === 'GET') {
      if (onMy) {
        const custom = await onMy(url, options);
        if (custom) return makeResponse({ url, ...custom });
      }
      return makeResponse({
        url,
        body: `<html><body><script>{"userId":${currentUserId},"sesskey":"fixtureSesskey"}</script><main id="region-main"></main></body></html>`
      });
    }
    if (parsed.pathname === '/lib/ajax/service.php' && method === 'POST') {
      const call = JSON.parse(options.body)[0];
      const resp = onCalendar ? await onCalendar(call.args, options) : null;
      if (resp?.status && resp.status !== 200) return makeResponse({ url, ...resp });
      const { buildMoodleMonth } = require('./moodle-month-helper.cjs');
      const data = resp?.data ?? buildMoodleMonth(call.args.year, call.args.month, resp?.events ?? []);
      return makeResponse({ url, body: JSON.stringify([{ data }]) });
    }
    const act = /^\/mod\/(assign|quiz|feedback|choice)\/view\.php$/.exec(parsed.pathname);
    if (act && method === 'GET') {
      const mod = act[1], cmid = parsed.searchParams.get('id');
      const custom = onActivity ? await onActivity({ mod, cmid, key: `${mod}:${cmid}`, url }) : null;
      if (custom?.status && custom.status !== 200) return makeResponse({ url, ...custom });
      const courseId = custom?.courseId ?? 7;
      const body = custom?.body ?? (mod === 'choice'
        ? `<body id="page-mod-choice-view" class="cmid-${cmid} cm-type-choice course-${courseId}"><script>{"userId":${currentUserId}}</script><main id="region-main"><div id="yourselection">Su elección: A</div></main></body>`
        : `<body id="page-mod-${mod}-view" class="cmid-${cmid} cm-type-${mod} course-${courseId}"><script>{"userId":${currentUserId}}</script><main id="region-main"><div class="submissionstatussubmitted">Enviado para calificar</div></main></body>`);
      return makeResponse({ url, body });
    }
    throw new Error('Unexpected fetch URL: ' + url);
  }

  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [currentNow])); }
    static now() { return currentNow; }
  }

  const sandbox = {
    UGCore: C,
    URL,
    Intl,
    AbortController,
    structuredClone,
    Date: FakeDate,
    location: { origin: host, reload() {} },
    document: rootDocument,
    window: {
      confirm: () => true,
      addEventListener(type, fn) {
        if (!windowListeners.has(type)) windowListeners.set(type, []);
        windowListeners.get(type).push(fn);
      },
      getSelection: () => ({ removeAllRanges() {}, addRange() {} })
    },
    navigator: { locks: navigatorLocks, clipboard: { writeText: async () => {} } },
    performance: {
      get timeOrigin() { return currentNow; },
      now() { return perfMs; },
      getEntriesByType() { return []; }
    },
    chrome: {
      runtime: { getManifest: () => ({ version: '2.6.0' }) },
      storage: {
        local: chromeStorageLocal,
        onChanged: {
          addListener(fn) { storageListeners.add(fn); },
          removeListener(fn) { storageListeners.delete(fn); }
        }
      }
    },
    DOMParser: class { parseFromString(html) { return parseSyntheticHtml(html); } },
    MutationObserver: class { observe() {} disconnect() {} },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({
      backgroundColor: 'rgb(255, 255, 255)', color: 'rgb(0, 0, 0)', colorScheme: 'light',
      filter: 'none', backgroundImage: 'none', borderTopStyle: 'none', borderTopWidth: '0px',
      display: 'block', visibility: 'visible', getPropertyValue: () => '#000000'
    }),
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: fakeFetch,
    setTimeout(fn, ms) {
      const id = setTimeout(() => { timers.delete(id); fn(); }, Math.min(ms || 0, 10));
      timers.add(id);
      return id;
    },
    clearTimeout(id) { timers.delete(id); clearTimeout(id); },
    setInterval(fn, ms) {
      const id = setInterval(fn, Math.max(ms || 60000, 60000));
      timers.add(id);
      return id;
    },
    clearInterval(id) { timers.delete(id); clearInterval(id); },
    console
  };
  sandbox.globalThis = sandbox;

  const rawCore = readFileSync(join(__dirname, '..', 'core.js'), 'utf8');
  const rawContent = readFileSync(join(__dirname, '..', 'content.js'), 'utf8');
  const gateMarker = 'const CHOICE_ACADEMIC_RELEASE_ENABLED=false;';
  const hookMarker = '  systemDark.addEventListener';
  assert.ok(rawContent.includes(gateMarker), 'content.js debe mantener la compuerta OFF en disco');
  assert.ok(rawContent.includes(hookMarker));
  let fixtureContent = rawContent;
  if (storageHooks.afterAppendWritten) {
    const writtenMarker = '      for(const token of tokens)ownWriteScope?.written(token);';
    assert.equal(rawContent.split(writtenMarker).length, 2, 'W2 necesita un único punto de barrera en append()');
    sandbox.afterAppendWritten = storageHooks.afterAppendWritten;
    fixtureContent = rawContent.replace(writtenMarker,
      writtenMarker + '\n      await globalThis.afterAppendWritten(ownWriteScope);');
  }

  assert.equal(releaseEnabled,false);
  const patched = fixtureContent
    .replace(hookMarker,
      '  globalThis.__testHooks={load,readCache,append,persistAcademicChoicePause,choiceContextVersion,stop,coverageSummary,' +
      'setLastRun:next=>{lastRun=next;},' +
      'canonicalStorageValue,canonicalStorageJSON,sameChoiceState,createOwnStorageWriteTracker,ownStorageWrites,readFreshChoicePause,' +
      'getState:()=>({lastRun,lastPeriodicResult,periodicInterrupted,diagnosticData,academicInvalidated,choiceAcademicInvalidated,discoveredEvidenceInvalidated,lastRefreshBatchAt,stopped,' +
      'progress:state.progress,noteText:ui(\'.ugr-note\').textContent,coverageText:ui(\'[data-coverage-summary]\').textContent})};\n' +
      hookMarker);

  delete sandbox.UGCore;
  sandbox.self = sandbox;
  runInNewContext(rawCore, sandbox, { filename: 'core.js' });
  runInNewContext(patched, sandbox, { filename: 'content.js' });

  async function waitIdle() {
    for (let i = 0; i < 80; i++) {
      await new Promise(r => setImmediate(r));
      const st = sandbox.__testHooks.getState();
      if (st.stopped || st.lastRun?.durationMs !== undefined) break;
    }
    await new Promise(r => setImmediate(r));
  }

  function cleanup() {
    for (const fn of windowListeners.get('pagehide') || []) fn();
    for (const id of timers) { clearTimeout(id); clearInterval(id); }
    timers.clear();
  }

  return {
    scopePrefix,
    keys: {
      history: scopePrefix + 'history',
      verification: scopePrefix + 'verification',
      choiceState: scopePrefix + 'choiceState',
      discoveredEvidence: scopePrefix + 'discoveredEvidence',
      presentation: scopePrefix + 'presentation'
    },
    store,
    httpLog,
    emitStorageChanged,
    rawStorage,
    setNow(t) { currentNow = t; },
    advanceNow(ms) { currentNow += ms; perfMs += ms; },
    setDocumentHidden(hidden) {
      rootDocument.hidden = hidden;
      for (const fn of documentListeners.get('visibilitychange') || []) fn();
    },
    setUserId(id) { currentUserId = id; },
    hooks: () => sandbox.__testHooks,
    waitIdle,
    cleanup
  };
}

function seedExtraordinaryFixture(now, { withChoiceInStorage = false, withCachedAssign = false, withExtraChoiceCached = false } = {}) {
  const scopePrefix = `ugr2:${origin}:42:`;
  const months = C.calendarMonths(now);
  const target = months.find(m => !m.historical);
  const other = months.find(m => !m.historical && m.key !== target.key);
  const stamp = now - 120_000;
  const dueSec = Math.floor((now + 86400e3) / 1000);
  const assign55 = {
    id: 55, modulename: 'assign', eventtype: 'due', name: 'Tarea ordinaria 55',
    url: `${origin}/mod/assign/view.php?id=55`, timesort: dueSec, timestart: dueSec,
    course: { id: 7, fullname: 'Curso sintético' }
  };
  const assign56 = {
    id: 56, modulename: 'assign', eventtype: 'due', name: 'Tarea provisional 56',
    url: `${origin}/mod/assign/view.php?id=56`, timesort: dueSec, timestart: dueSec,
    course: { id: 7, fullname: 'Curso sintético' }
  };
  const choiceCloseSec = Math.floor((now + 7200e3) / 1000);
  const choiceOpenSec = choiceCloseSec - 10800;
  const choice8991 = {
    id: 89910, instance: 8991, modulename: 'choice', component: 'mod_choice',
    eventtype: 'close', visible: 1, activityname: 'Consulta extraordinaria 8991',
    name: 'Consulta extraordinaria 8991 cierra', timestart: choiceCloseSec, timesort: choiceCloseSec,
    url: `${origin}/mod/choice/view.php?id=8991`, course: { id: 7, fullnamedisplay: 'Curso sintético' }
  };
  const choice7701 = {
    id: 77010, instance: 7701, modulename: 'choice', component: 'mod_choice',
    eventtype: 'close', visible: 1, activityname: 'Consulta ordinaria 7701',
    name: 'Consulta ordinaria 7701 cierra', timestart: choiceCloseSec, timesort: choiceCloseSec,
    url: `${origin}/mod/choice/view.php?id=7701`, course: { id: 7, fullnamedisplay: 'Curso sintético' }
  };

  const historyChanges = months.map(m => ({
    type: 'month',
    key: m.key,
    value: {
      t: stamp,
      items: m.key === target.key ? [{ ...C.item(assign55, origin), synced: stamp }] : [],
      activeIds: m.key === target.key ? ['55'] : []
    }
  }));
  const records = {};
  if (withCachedAssign) {
    historyChanges.push({ type: 'auto', key: 'assign:55', value: { done: false, source: 'moodle', t: stamp } });
    records['assign:55'] = { t: stamp, stateAt: stamp, closedAt: null, observedAt: stamp };
  }

  let choiceState = {
    ...C.emptyChoiceAcademicState(),
    policy: { academicEnabled: true, autoVerifyEnabled: true }
  };
  for (const m of months.filter(m => m.key !== target.key)) {
    choiceState.months[m.key] = {
      t: stamp, coverage: 'empty', ordinaryRefAt: stamp, completeAt: stamp,
      lastAttemptAt: stamp, events: [], activeEventIds: []
    };
  }
  const makeUpdatableObs = cmid => makeObs({
    participation: 'answered', availability: 'available', editable: 'updatable',
    quality: 'confirmed', participationSource: 'yourselection_and_delchoice_form',
    availabilitySource: 'choice_form',
    identity: { origin, userId: '42', mod: 'choice', cmid: String(cmid), courseId: 7 }
  });
  let discoveredEvidence;
  if (withChoiceInStorage) {
    const merged = C.mergeChoiceCalendarMonth(choiceState, other.key, [choice7701], {
      origin, userId: '42', now: stamp, syncedAt: stamp, ordinaryRefAt: stamp,
      activeMonthKeys: months.map(m => m.key), dispatched: true
    });
    choiceState = merged.state;
    const insp = C.inspectChoiceAcademicState(choiceState, origin, '42', stamp);
    const calItem = C.consolidateChoiceCalendar(insp.eligible.months, origin, { now: stamp, activeMonthKeys: months.map(m => m.key) }).map.get('choice:7701');
    choiceState = C.mergeChoiceAcademicObservation(choiceState, calItem,
      { at: stamp, observedAt: stamp, result: 'confirmed', courseConfirmed: true },
      makeUpdatableObs(7701), { origin, userId: '42', now: stamp, expectedGeneration: 1 }).state;
  }
  if (withExtraChoiceCached) {
    // Academic cached updatable record for choice:8991 (decision === 'cache' in normal mode),
    // WITHOUT placing choice:8991 in choiceState.months (so it is discovered ONLY by the extraordinary POST).
    const tempMerged = C.mergeChoiceCalendarMonth(choiceState, target.key, [choice8991], {
      origin, userId: '42', now: stamp, syncedAt: stamp, ordinaryRefAt: stamp,
      activeMonthKeys: months.map(m => m.key), dispatched: true
    }).state;
    const tempInsp = C.inspectChoiceAcademicState(tempMerged, origin, '42', stamp);
    const tempItem = C.consolidateChoiceCalendar(tempInsp.eligible.months, origin, { now: stamp, activeMonthKeys: months.map(m => m.key) }).map.get('choice:8991');
    const withRec = C.mergeChoiceAcademicObservation(tempMerged, tempItem,
      { at: stamp, observedAt: stamp, result: 'confirmed', courseConfirmed: true },
      makeUpdatableObs(8991), { origin, userId: '42', now: stamp, expectedGeneration: 1 }).state;
    choiceState = {
      ...choiceState,
      items: { ...choiceState.items, 'choice:8991': withRec.items['choice:8991'] },
      bindingEpochs: { ...choiceState.bindingEpochs, 'choice:8991': withRec.bindingEpochs['choice:8991'] }
    };
  }

  const initialStorage = {
    [scopePrefix + 'presentation']: { schema: 1, autoRefreshMinutes: 0, mode: 'tabs' },
    [scopePrefix + 'history']: { schema: 1, changes: historyChanges },
    [scopePrefix + 'verification']: {
      schema: 1, records,
      calendar: Object.fromEntries(months.map(m => [m.key, stamp])),
      calendarRefreshes: Object.fromEntries(months.filter(m => !m.historical).map(m => [m.key, stamp]))
    },
    [scopePrefix + 'choiceState']: choiceState,
    ...(discoveredEvidence ? { [scopePrefix + 'discoveredEvidence']: discoveredEvidence } : {})
  };
  return { months, target, other, stamp, assign55, assign56, choice8991, choice7701, choiceOpenSec, choiceCloseSec, initialStorage };
}

test('H-F1-01 / H-F1-02: compuerta de producción OFF mantiene cero POST extraordinarios, cero GET Choice y cero escrituras de choiceState', async () => {
  const baseNow = Date.UTC(2026, 10, 20, 15, 0, 0);
  const fx = seedExtraordinaryFixture(baseNow, { withCachedAssign: true, withExtraChoiceCached: true });
  const beforeChoice = JSON.stringify(fx.initialStorage[`ugr2:${origin}:42:choiceState`]);
  const h = createContentJsHarness({
    releaseEnabled: false,
    initialStorage: fx.initialStorage,
    now: baseNow,
    onCalendar: ({ year, month }) => ({ events: `${year}-${month}` === fx.target.key ? [fx.assign55, fx.choice8991] : [] })
  });
  try {
    await h.waitIdle();
    assert.equal(h.httpLog.filter(r => r.path.includes('/mod/choice/')).length, 0);
    assert.equal(h.httpLog.filter(r => r.method === 'POST').length, 0);
    assert.equal(JSON.stringify(h.store.get(h.keys.choiceState)), beforeChoice);
    // En modo OFF no hay ámbito de escrituras propias abierto; classify devuelve conjunto vacío.
    const ownOff = h.hooks().ownStorageWrites.classify(
      { [h.keys.choiceState]: { oldValue: { a: 1 }, newValue: { a: 2 } } },
      [h.keys.history, h.keys.verification, h.keys.choiceState]
    );
    assert.equal(ownOff.size, 0, 'en modo OFF ownStorageWrites no debe reconocer escrituras propias');
  } finally {
    h.cleanup();
  }
});


test('S1 / H-F1-03 (8): compuerta académica OFF mantiene CHOICE_ACADEMIC_RELEASE_ENABLED=false y conserva intacta la ruta ordinaria', async () => {
  const { readFileSync } = require('node:fs');
  const { join } = require('node:path');
  const rawContent = readFileSync(join(__dirname, '..', 'content.js'), 'utf8');
  assert.equal(rawContent.includes('const CHOICE_ACADEMIC_RELEASE_ENABLED=false;'), true, 'la compuerta productiva debe permanecer false');
  assert.equal(rawContent.includes('const CHOICE_ACADEMIC_RELEASE_ENABLED=' + 'true;'), false, 'la compuerta productiva nunca debe activarse');

  const baseNow = Date.UTC(2026, 10, 20, 15, 0, 0);
  const fx = seedExtraordinaryFixture(baseNow, { withChoiceInStorage: true, withCachedAssign: true, withExtraChoiceCached: true });
  const beforeChoice = JSON.stringify(fx.initialStorage[`ugr2:${origin}:42:choiceState`]);
  // Hacer stale target.key para validar alta ordinaria y refresh ordinario con compuerta OFF.
  fx.initialStorage[`ugr2:${origin}:42:verification`].calendar[fx.target.key] = baseNow - 3_600_000;
  for (const entry of fx.initialStorage[`ugr2:${origin}:42:history`].changes) {
    if (entry.type === 'month' && entry.key === fx.target.key) entry.value.t = baseNow - 3_600_000;
  }
  const h = createContentJsHarness({
    releaseEnabled: false,
    initialStorage: fx.initialStorage,
    now: baseNow,
    onCalendar: ({ year, month }) => {
      const mk = `${year}-${month}`;
      if (mk === fx.target.key) return { events: [fx.assign55, fx.assign56, fx.choice8991] };
      return { events: mk === fx.other.key ? [fx.choice7701] : [] };
    }
  });
  try {
    await h.waitIdle();
    const st1 = h.hooks().getState();
    assert.equal(st1.lastRun.academicChoice, undefined, 'con compuerta OFF no se adjunta academicChoice');
    assert.equal(st1.lastRun.newActivities, 1, 'alta ordinaria de assign:56 contabilizada normalmente');
    assert.ok(st1.progress.startsWith('Actualización finalizada.'));
    assert.ok(st1.progress.includes('1 actividades nuevas'));
    assert.equal(st1.noteText, st1.progress);
    assert.ok(st1.coverageText.startsWith('Actividades conocidas'));
    assert.equal(h.httpLog.filter(r => r.path.includes('/mod/choice/')).length, 0);

    // Refresh ordinario con 1 check ordinario (assign:56 sin auto) + 1 advance ordinario (assign:55 cacheada > 60s).
    const freshAt = baseNow + 10_000;
    const ver = structuredClone(h.store.get(h.keys.verification));
    const hist = structuredClone(h.store.get(h.keys.history));
    ver.calendar[fx.target.key] = freshAt;
    ver.calendarRefreshes = Object.fromEntries(fx.months.filter(m => !m.historical).map(m => [m.key, freshAt]));
    delete ver.lastRefreshBatchAt;
    ver.records['assign:55'] = { t: fx.stamp, stateAt: fx.stamp, closedAt: null, observedAt: fx.stamp };
    delete ver.records['assign:56'];
    hist.changes = hist.changes.filter(c => c.key !== 'assign:55' && c.key !== 'assign:56');
    for (const entry of hist.changes) {
      if (entry.type === 'month' && entry.key === fx.target.key) entry.value.t = freshAt;
    }
    hist.changes.push({ type: 'auto', key: 'assign:55', value: { done: false, source: 'moodle', t: fx.stamp } });
    h.store.set(h.keys.verification, ver);
    h.store.set(h.keys.history, hist);
    h.setNow(freshAt);
    await h.hooks().readCache();

    h.httpLog.length = 0;
    await h.hooks().load('refresh', undefined, freshAt - 100);
    const st2 = h.hooks().getState();
    assert.equal(st2.lastRun.academicChoice, undefined);
    assert.equal(h.httpLog.filter(r => r.method === 'POST').length, 0, 'sin meses vencidos ni extraordinarios en OFF');
    assert.equal(h.httpLog.filter(r => r.path === '/mod/assign/view.php?id=55').length, 1);
    assert.equal(h.httpLog.filter(r => r.path === '/mod/assign/view.php?id=56').length, 1);
    assert.equal(st2.lastRun.checked, 2);
    assert.equal(st2.lastRun.refreshChecked, 1);
    assert.equal(st2.lastRun.ordinaryChecked, 1, 'con compuerta OFF ordinaryChecked conserva exactamente la paridad histórica checked - refreshChecked');
    assert.ok(st2.coverageText.startsWith('Actividades conocidas'));
    assert.equal(h.httpLog.filter(r => r.path.includes('/mod/choice/')).length, 0);
    assert.equal(JSON.stringify(h.store.get(h.keys.choiceState)), beforeChoice);
  } finally {
    h.cleanup();
  }
});

function replayS1CalendarEvents(h, now, history = h.store.get(h.keys.history)) {
  const replay = C.readState({ [h.keys.history]: history }, h.scopePrefix, origin, now);
  return Object.values(replay.cache.months)
    .flatMap(month => month.items.map(({ mod, cmid, id }) => mod + ':' + cmid + '@' + id))
    .sort();
}


for (const { title, interrupt, reject } of [
  { title: 'T-MSG-1: ocultar el documento durante un guardado confirmado interrumpe el cierre', interrupt: true, reject: false },
  { title: 'T-MSG-2: el mismo guardado sin interrupción conserva el cierre normal', interrupt: false, reject: false },
  { title: 'T-MSG-3: el fallo de guardado conserva la precedencia durante la interrupción', interrupt: true, reject: true }
]) {
  test('S1A-R2 ' + title, async () => {
    const baseNow = Date.UTC(2026, 10, 20, 15, 0, 0);
    const now = baseNow + 1000;
    const fx = seedExtraordinaryFixture(baseNow, { withCachedAssign: true });
    fx.initialStorage['ugr2:' + origin + ':42:presentation'].autoRefreshMinutes = 10;
    let armed = false, rejected = false;
    let run, enterSave, releaseSave;
    const waitingForSave = new Promise(resolve => { enterSave = resolve; });
    const saveBarrier = new Promise(resolve => { releaseSave = resolve; });
    const h = createContentJsHarness({
      releaseEnabled: false,
      initialStorage: fx.initialStorage,
      now: baseNow,
      onCalendar: ({ year, month }) => ({
        events: year + '-' + month === fx.target.key ? (armed ? [fx.assign55, fx.assign56] : [fx.assign55]) : []
      }),
      storageHooks: {
        async beforeSet(values) {
          if (!armed || !Object.hasOwn(values, h.keys.history) || !Object.hasOwn(values, h.keys.verification)) return;
          enterSave(values[h.keys.history]);
          await saveBarrier;
          if (reject) {
            rejected = true;
            throw new Error('QuotaExceededError sintético');
          }
        }
      }
    });
    try {
      await h.waitIdle();
      const startup = h.hooks().getState().lastRun;
      assert.equal(startup.trigger, 'startup');
      assert.equal(typeof startup.durationMs, 'number');
      h.setNow(now);
      armed = true;
      run = h.hooks().load('periodic', undefined, undefined, 'visible');
      assert.ok(run, 'el arnés debe iniciar la actualización periódica');
      const candidate = await Promise.race([waitingForSave, run.then(() => null)]);
      assert.ok(candidate, 'el guardado de historial y sellos debe alcanzar la barrera');
      assert.deepEqual(replayS1CalendarEvents(h, now, candidate), ['assign:55@55', 'assign:56@56']);
      assert.deepEqual(replayS1CalendarEvents(h, now), ['assign:55@55']);
      const waiting = h.hooks().getState();
      assert.equal(waiting.progress, 'Guardando los resultados…');
      assert.equal(waiting.periodicInterrupted, false);
      assert.equal(waiting.lastPeriodicResult, null);
      if (interrupt) h.setDocumentHidden(true);
      const beforeRelease = h.hooks().getState();
      assert.equal(beforeRelease.periodicInterrupted, interrupt);
      assert.equal(beforeRelease.lastPeriodicResult, null);
      assert.deepEqual(replayS1CalendarEvents(h, now), ['assign:55@55']);

      releaseSave();
      await run;
      const st = h.hooks().getState();
      assert.equal(rejected, reject);
      assert.equal(st.lastRun.mode, 'periodic');
      assert.equal(st.lastRun.academicChoice, undefined);
      assert.equal(st.lastPeriodicResult.interrupted, interrupt);
      assert.equal(st.lastRun.persistFailed, reject ? true : undefined);
      assert.equal(st.lastPeriodicResult.persistFailed, reject ? true : undefined);
      assert.equal(st.noteText, st.progress);
      if (interrupt) assert.doesNotMatch(st.progress, /Actualización periódica finalizada/);
      if (reject) {
        assert.deepEqual(replayS1CalendarEvents(h, now), ['assign:55@55']);
        assert.equal(st.lastRun.newActivities, 0);
        assert.equal(st.lastPeriodicResult.newActivities, 0);
        assert.equal(st.progress, 'Sincronización incompleta. No se guardaron los resultados.');
        assert.equal(st.coverageText, 'Sincronización incompleta · No se guardaron los resultados');
      } else {
        assert.deepEqual(replayS1CalendarEvents(h, now), ['assign:55@55', 'assign:56@56']);
        assert.equal(st.lastRun.newActivities, 1);
        assert.equal(st.lastPeriodicResult.newActivities, 1);
        const heading = interrupt ? 'Actualización periódica interrumpida.' : 'Actualización periódica finalizada.';
        assert.ok(st.progress.startsWith(heading), st.progress);
        assert.match(st.progress, /\b1 actividades nuevas\b/);
      }
    } finally {
      releaseSave();
      try { await run; } finally { h.cleanup(); }
    }
  });
}

function reorderS3Properties(value) {
  if (Array.isArray(value)) return value.map(reorderS3Properties);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).reverse().map(([key, child]) => [key, reorderS3Properties(child)]));
}

test('S3 EQ-1/EQ-2/EQ-4: igualdad canónica de registros, diferencias materiales y valores admitidos', () => {
  const h = createContentJsHarness({ releaseEnabled: false });
  try {
    const { sameChoiceState } = h.hooks();
    const base = { policy: { academicEnabled: true, autoVerifyEnabled: false },
      scope: { generation: 1, records: [{ id: '12', t: 1 }, { id: '13', t: 2 }] } };
    const reordered = { scope: { records: [{ t: 1, id: '12' }, { t: 2, id: '13' }], generation: 1 },
      policy: { autoVerifyEnabled: false, academicEnabled: true } };
    const before = [JSON.stringify(base), JSON.stringify(reordered)];
    assert.equal(sameChoiceState(base, reordered), true, 'el orden de las claves no constituye una diferencia');
    assert.deepEqual([JSON.stringify(base), JSON.stringify(reordered)], before);
    for (const scope of [
      { ...base.scope, generation: 2 },
      { ...base.scope, generation: '1' },
      { records: base.scope.records },
      { ...base.scope, records: [...base.scope.records].reverse() },
      { ...base.scope, records: base.scope.records.slice(0, 1) },
      { ...base.scope, records: [{ id: '12', t: 3 }, base.scope.records[1]] }
    ]) assert.equal(sameChoiceState(base, { ...base, scope }), false);
    assert.equal(sameChoiceState(base, { ...base, policy: { ...base.policy, academicEnabled: false } }), false);
    assert.equal(sameChoiceState(undefined, undefined), true);
    assert.equal(sameChoiceState(null, null), true);
    assert.equal(sameChoiceState(null, undefined), false);
    assert.equal(sameChoiceState({ pause429: undefined }, {}), true);
    assert.equal(sameChoiceState({ pause429: null }, {}), false);
    assert.equal(sameChoiceState(Object.assign(Object.create(null), { id: '12' }), { id: '12' }), true);
    const cyclic = {};
    cyclic.self = cyclic;
    for (const value of [cyclic, Object.create(Object.create(null)), new Date(0), NaN, Infinity,
      Symbol('fuera de Storage'), 1n, [undefined], Array(1), new (class extends Array {})(), { bad: () => 1 }]) {
      assert.equal(sameChoiceState(value, value), false);
    }
    let accessed = false;
    assert.equal(sameChoiceState({ get bad() { accessed = true; return undefined; } }, {}), false);
    assert.equal(accessed, false);
  } finally {
    h.cleanup();
  }
});

