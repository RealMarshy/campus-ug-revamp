'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const origin = 'https://campus.example.test';
const now = Date.UTC(2026, 10, 26, 12, 0, 0);

function fakeDoc({ bodyId = 'page-mod-assign-view', classes = ['course-101', 'cmid-201', 'cm-type-assign'], selects = [] } = {}) {
  const rawClass = Array.isArray(classes) ? classes.join(' ') : String(classes ?? '');
  const dedupedClassList = [...new Set(rawClass.trim() ? rawClass.trim().split(/\s+/) : [])];
  const makeOption = entry => {
    const [value, textContent, opts = {}] = entry;
    const parent = opts.optgroupDisabled || opts.optgroupHidden
      ? { disabled: Boolean(opts.optgroupDisabled), hidden: Boolean(opts.optgroupHidden), parentElement: null }
      : null;
    return {
      value,
      textContent,
      disabled: Boolean(opts.disabled),
      hidden: Boolean(opts.hidden),
      parentElement: parent,
      hasAttribute: attr => (attr === 'disabled' && Boolean(opts.disabled)) || (attr === 'hidden' && Boolean(opts.hidden)),
      closest: sel => {
        if (opts.hidden && /\[hidden\]/.test(sel)) return {};
        if (opts.optgroupHidden && /\[hidden\]/.test(sel)) return {};
        if ((opts.disabled || opts.optgroupDisabled) && /\[disabled\]|optgroup\[disabled\]/.test(sel)) return {};
        return null;
      }
    };
  };
  const makeSelect = ({ options = [], insideBusy = false, hidden = false, disabled = false }) => ({
    hidden,
    disabled,
    parentElement: null,
    hasAttribute: attr => (attr === 'hidden' && hidden) || (attr === 'disabled' && disabled),
    closest: sel => {
      if (insideBusy && /aria-busy|template|noscript/.test(sel)) return {};
      if (hidden && /\[hidden\]/.test(sel)) return {};
      if (disabled && /\[disabled\]/.test(sel)) return {};
      return null;
    },
    querySelectorAll: sel => (sel === 'option' ? options.map(makeOption) : [])
  });
  return {
    body: {
      id: bodyId,
      classList: dedupedClassList,
      getAttribute: attr => (attr === 'class' ? rawClass : null)
    },
    querySelectorAll: sel => (sel === 'select#jump-to-activity' ? selects.map(makeSelect) : [])
  };
}

test('extractCourseCatalog extrae assign, quiz, feedback y choice válidos, elimina forceview=1, deduplica y excluye la actividad actual', () => {
  const doc = fakeDoc({
    selects: [{
      options: [
        ['', 'Ir a...'],
        ['/mod/assign/view.php?id=201&forceview=1', 'Actividad actual'],
        ['/mod/assign/view.php?id=202&forceview=1', '  Tarea   sintética  '],
        [`${origin}/mod/quiz/view.php?id=203`, 'Cuestionario sintético'],
        ['/mod/feedback/view.php?id=204&forceview=1', 'Encuesta sintética'],
        ['/mod/assign/view.php?id=202', 'Duplicada sin forceview'],
        ['/mod/assign/view.php?id=210', 'Opción deshabilitada', { disabled: true }],
        ['/mod/assign/view.php?id=211', 'En optgroup deshabilitado', { optgroupDisabled: true }],
        ['/mod/assign/view.php?id=212', 'Opción oculta', { hidden: true }],
        ['/mod/forum/view.php?id=205&forceview=1', 'Foro excluido'],
        ['/mod/choice/view.php?id=206&forceview=1', 'Consulta sintética'],
        ['/mod/choicegroup/view.php?id=213&forceview=1', 'Elección de grupo excluida'],
        ['/mod/url/view.php?id=207', 'Enlace excluido'],
        ['/mod/resource/view.php?id=208', 'Recurso excluido'],
        ['/mod/page/view.php?id=209', 'Página excluida']
      ]
    }]
  });
  const ctx = { origin, expectedMod: 'assign', expectedCmid: '201', expectedCourseId: 101 };
  const beforeCtx = structuredClone(ctx);
  const res = C.extractCourseCatalog(doc, ctx);
  assert.deepEqual(ctx, beforeCtx);
  assert.equal(res.ok, true);
  assert.equal(res.status, 'ok');
  assert.equal(res.truncated, false);
  assert.equal(res.capped, false);
  assert.deepEqual(res.items, [
    { mod: 'assign', cmid: '202', url: `${origin}/mod/assign/view.php?id=202`, name: 'Tarea sintética', courseId: 101, courseConfirmed: false, source: 'jump' },
    { mod: 'quiz', cmid: '203', url: `${origin}/mod/quiz/view.php?id=203`, name: 'Cuestionario sintético', courseId: 101, courseConfirmed: false, source: 'jump' },
    { mod: 'feedback', cmid: '204', url: `${origin}/mod/feedback/view.php?id=204`, name: 'Encuesta sintética', courseId: 101, courseConfirmed: false, source: 'jump' },
    { mod: 'choice', cmid: '206', url: `${origin}/mod/choice/view.php?id=206`, name: 'Consulta sintética', courseId: 101, courseConfirmed: false, source: 'jump' }
  ]);
  for (const it of res.items) assert.equal(C.allowsRequest(it.url, {}, origin), true);
});

test('extractCourseCatalog trata conservadoramente selector ausente, vacío, duplicado, oculto, deshabilitado o en contexto inválido', () => {
  const ctx = { origin, expectedMod: 'assign', expectedCmid: '201', expectedCourseId: 101 };
  assert.deepEqual(C.extractCourseCatalog(fakeDoc({ selects: [] }), ctx),
    { ok: true, status: 'missing_selector', items: [], examined: 0, truncated: false, capped: false });
  assert.deepEqual(C.extractCourseCatalog(fakeDoc({ selects: [{ options: [['', 'Ir a...']] }] }), ctx),
    { ok: true, status: 'empty_selector', items: [], examined: 1, truncated: false, capped: false });
  assert.deepEqual(C.extractCourseCatalog(fakeDoc({ selects: [{ options: [] }, { options: [] }] }), ctx),
    { ok: false, status: 'ambiguous_selector', items: [], examined: 0, truncated: false, capped: false });
  for (const invalidSelect of [
    { options: [['/mod/assign/view.php?id=202', 'X']], insideBusy: true },
    { options: [['/mod/assign/view.php?id=202', 'X']], hidden: true },
    { options: [['/mod/assign/view.php?id=202', 'X']], disabled: true }
  ]) {
    assert.deepEqual(C.extractCourseCatalog(fakeDoc({ selects: [invalidSelect] }), ctx),
      { ok: false, status: 'invalid_selector_context', items: [], examined: 0, truncated: false, capped: false });
  }
});

test('extractCourseCatalog rechaza identidad de página, curso, cmid o módulo incorrecta, ambigua o con tokens repetidos', () => {
  const validSelect = [{ options: [['/mod/assign/view.php?id=202', 'Tarea']] }];
  const ctx = { origin, expectedMod: 'assign', expectedCmid: '201', expectedCourseId: 101 };
  const dupDoc = fakeDoc({ classes: ['course-101', 'cmid-201', 'cmid-201', 'cm-type-assign'], selects: validSelect });
  // Comprueba que el simulador reproduce la deduplicación de classList pero extractCourseCatalog lee los tokens crudos.
  assert.deepEqual(dupDoc.body.classList, ['course-101', 'cmid-201', 'cm-type-assign']);
  for (const doc of [
    dupDoc,
    fakeDoc({ classes: ['course-101', 'course-101', 'cmid-201'], selects: validSelect }),
    fakeDoc({ classes: ['course-101', 'cmid-201', 'cm-type-assign', 'cm-type-assign'], selects: validSelect }),
    fakeDoc({ bodyId: 'page-mod-quiz-view', selects: validSelect }),
    fakeDoc({ classes: ['course-101', 'cmid-999'], selects: validSelect }),
    fakeDoc({ classes: ['course-101', 'cmid-201', 'cmid-202'], selects: validSelect }),
    fakeDoc({ classes: ['course-999', 'cmid-201'], selects: validSelect }),
    fakeDoc({ classes: ['course-101', 'course-102', 'cmid-201'], selects: validSelect }),
    fakeDoc({ classes: ['course-101', 'cmid-201', 'cm-type-quiz'], selects: validSelect }),
    fakeDoc({ classes: ['cmid-201'], selects: validSelect })
  ]) {
    const res = C.extractCourseCatalog(doc, ctx);
    assert.equal(res.ok, false);
    assert.equal(res.status, 'invalid_page_identity');
    assert.deepEqual(res.items, []);
  }
  assert.equal(C.extractCourseCatalog(fakeDoc({ selects: validSelect }), { ...ctx, expectedMod: 'forum' }).status, 'invalid_context');
  assert.equal(C.extractCourseCatalog(fakeDoc({ selects: validSelect }), { ...ctx, origin: 'javascript:alert(1)' }).status, 'invalid_context');

  // R2-01: separadores ASCII HTML válidos aceptados; espacios Unicode (U+00A0, U+2003, U+3000, U+FEFF) rechazados.
  const asciiDoc = fakeDoc({ classes: ' \tcourse-101\n\fcmid-201\r cm-type-assign ', selects: validSelect });
  assert.equal(C.extractCourseCatalog(asciiDoc, ctx).status, 'ok');
  for (const unicodeSpace of ['\u00A0', '\u2003', '\u3000', '\uFEFF']) {
    const badSepDoc = fakeDoc({ classes: `course-101 cmid-201${unicodeSpace}cm-type-assign`, selects: validSelect });
    assert.equal(C.extractCourseCatalog(badSepDoc, ctx).status, 'invalid_page_identity');
    const badLeadDoc = fakeDoc({ classes: `course-101 ${unicodeSpace}cmid-201 cm-type-assign`, selects: validSelect });
    assert.equal(C.extractCourseCatalog(badLeadDoc, ctx).status, 'invalid_page_identity');
  }
});

test('canonicalizeDiscoveredUrl rechaza representaciones no canónicas, codificadas, fragmentos vacíos, límites de enteros y externas', () => {
  for (const bad of [
    '',
    'https://evil.test/mod/assign/view.php?id=202',
    'https://user:pass@campus.example.test/mod/assign/view.php?id=202',
    '//campus.example.test/mod/assign/view.php?id=202',
    '/mod/assign/view.php?id=202#section',
    '/mod/assign/view.php?id=202#',
    '/mod/assign/view.php?%69%64=202',
    '/mod/assign/view.php?id=%32%30%32',
    '/mod/assign/view.php?id=202&forceview=%31',
    '/mod/assign/../assign/view.php?id=202',
    '/mod/assign/./view.php?id=202',
    '//mod/assign/view.php?id=202',
    '\\mod\\assign\\view.php?id=202',
    '/mod/assign/view.php?id=0',
    '/mod/assign/view.php?id=0202',
    '/mod/assign/view.php?id=-5',
    '/mod/assign/view.php?id=9007199254740992',
    '/mod/assign/view.php?id=9007199254740993',
    '/mod/assign/view.php?id=202&',
    '/mod/assign/view.php?id=202&&forceview=1',
    '/mod/assign/view.php?id=202&id=202',
    '/mod/assign/view.php?id=202&id=203',
    '/mod/assign/view.php?id=202&action=editsubmission',
    '/mod/assign/view.php?id=202&forceview=0',
    '/mod/assign/view.php?id=202&forceview=1&forceview=1',
    '/mod/feedback/complete.php?id=204',
    '/mod/forum/view.php?id=205',
    'javascript:alert(1)'
  ]) {
    assert.equal(C.canonicalizeDiscoveredUrl(bad, origin), null, `debió rechazar: ${bad}`);
  }
  assert.deepEqual(C.canonicalizeDiscoveredUrl('/mod/feedback/view.php?id=204&forceview=1', origin), {
    mod: 'feedback', cmid: '204', key: 'feedback:204', url: `${origin}/mod/feedback/view.php?id=204`
  });
  assert.deepEqual(C.canonicalizeDiscoveredUrl('/mod/assign/view.php?forceview=1&id=202', origin), {
    mod: 'assign', cmid: '202', key: 'assign:202', url: `${origin}/mod/assign/view.php?id=202`
  });
  assert.deepEqual(C.canonicalizeDiscoveredUrl(`${origin}/mod/quiz/view.php?id=9007199254740991`, origin), {
    mod: 'quiz', cmid: '9007199254740991', key: 'quiz:9007199254740991', url: `${origin}/mod/quiz/view.php?id=9007199254740991`
  });
  assert.equal(C.allowsRequest(`${origin}/mod/quiz/view.php?id=9007199254740991`, {}, origin), true);
});

test('títulos maliciosos, vacíos, largos o con espacio en posición 300 se normalizan de forma idempotente', () => {
  const longTitle = 'A'.repeat(500);
  const spaceAt300 = 'B'.repeat(299) + ' C';
  const doc = fakeDoc({
    selects: [{
      options: [
        ['/mod/assign/view.php?id=202', '  <script>alert(1)</script>  \n\t  '],
        ['/mod/quiz/view.php?id=203', '   '],
        ['/mod/feedback/view.php?id=204', longTitle],
        ['/mod/assign/view.php?id=205', spaceAt300]
      ]
    }]
  });
  const res = C.extractCourseCatalog(doc, { origin, expectedMod: 'assign', expectedCmid: '201', expectedCourseId: 101 });
  assert.equal(res.items[0].name, '<script>alert(1)</script>');
  assert.equal(res.items[1].name, 'Cuestionario');
  assert.equal(res.items[2].name.length, C.DISCOVERED_LIMITS.maxTitleLength);
  assert.equal(res.items[3].name, 'B'.repeat(299));

  // Idempotencia de objeto completo tras dos normalizaciones sucesivas con espacio en carácter 300.
  const raw = {
    schema: 1,
    items: {
      'assign:205': {
        mod: 'assign', cmid: '205', url: `${origin}/mod/assign/view.php?id=205`,
        name: spaceAt300, courseId: 101, courseConfirmed: false, source: 'jump',
        discoveredAt: now - 1000, lastSeenAt: now
      }
    }
  };
  const once = C.cleanDiscovered(raw, origin, now);
  const twice = C.cleanDiscovered(once, origin, now);
  assert.deepEqual(twice, once);
  assert.equal(once.items['assign:205'].name, 'B'.repeat(299));
});

test('extractCourseCatalog respeta límites de opciones examinadas (250) y registros por curso (100)', () => {
  const options = Array.from({ length: 260 }, (_, i) => [`/mod/assign/view.php?id=${1000 + i}&forceview=1`, `Tarea ${i}`]);
  const res = C.extractCourseCatalog(fakeDoc({ selects: [{ options }] }), { origin, expectedMod: 'assign', expectedCmid: '201', expectedCourseId: 101 });
  assert.equal(res.ok, true);
  assert.equal(res.examined, C.DISCOVERED_LIMITS.maxOptions);
  assert.equal(res.truncated, true);
  assert.equal(res.capped, true);
  assert.equal(res.items.length, C.DISCOVERED_LIMITS.maxPerCourse);
});

test('cleanDiscovered es idempotente, descarta corruptos/campos extra, protege __proto__ real y respeta esquemas futuros', () => {
  // JSON.parse con literal de texto crea una propiedad propia enumerable "__proto__" (prueba no vacua).
  const raw = JSON.parse(`{
    "schema": 1,
    "items": {
      "assign:202": {
        "mod": "assign", "cmid": "202", "url": "${origin}/mod/assign/view.php?id=202",
        "name": "Tarea válida", "courseId": 101, "courseConfirmed": false, "source": "jump",
        "discoveredAt": ${now - 1000}, "lastSeenAt": ${now}, "html": "<div>privado</div>", "grade": "10/10", "sesskey": "secret"
      },
      "forum:205": { "mod": "forum", "cmid": "205", "url": "${origin}/mod/forum/view.php?id=205", "name": "Foro", "courseId": 101, "source": "jump" },
      "__proto__": { "polluted": true },
      "constructor": { "polluted": true },
      "assign:bad": { "mod": "assign", "cmid": "bad", "url": "${origin}/mod/assign/view.php?id=bad", "courseId": 101, "source": "jump" },
      "quiz:203": { "mod": "quiz", "cmid": "203", "url": "https://evil.test/mod/quiz/view.php?id=203", "courseId": 101, "source": "jump" }
    }
  }`);
  assert.equal(Object.hasOwn(raw.items, '__proto__'), true, 'La entrada debe contener propiedad propia __proto__');
  const snapshot = JSON.stringify(raw);
  const once = C.cleanDiscovered(raw, origin, now);
  const twice = C.cleanDiscovered(once, origin, now);
  assert.equal(JSON.stringify(raw), snapshot);
  assert.deepEqual(twice, once);
  assert.deepEqual(Object.keys(once.items), ['assign:202']);
  assert.equal(Object.hasOwn(once.items, '__proto__'), false);
  assert.equal(({}).polluted, undefined);
  assert.equal(once.items['assign:202'].html, undefined);
  assert.equal(once.items['assign:202'].grade, undefined);
  assert.equal(once.items['assign:202'].sesskey, undefined);

  // Esquemas corruptos -> vacío seguro
  for (const bad of [null, undefined, [], { schema: 0, items: {} }, { schema: 1, items: [] }]) {
    assert.deepEqual(C.cleanDiscovered(bad, origin, now), C.emptyDiscovered());
  }

  // Esquema futuro -> no se sobrescribe
  const future = { schema: 9, items: { 'assign:202': { futureField: true } } };
  const futureCopy = structuredClone(future);
  const cleanedFuture = C.cleanDiscovered(future, origin, now);
  assert.equal(cleanedFuture.unsupportedFutureSchema, true);
  assert.equal(cleanedFuture.schema, 9);
  const mergedFuture = C.mergeDiscovered(future, [{
    mod: 'assign', cmid: '202', url: `${origin}/mod/assign/view.php?id=202`, name: 'Nueva', courseId: 101, source: 'jump'
  }], { origin, now });
  assert.equal(mergedFuture.preservedFutureSchema, true);
  assert.equal(mergedFuture.changed, false);
  assert.deepEqual(future, futureCopy);
});

test('mergeDiscovered conserva registros ante ausencias, respeta calendario, evita changed falso en conflictos repetidos y aplica topes sin purgar', () => {
  const itemA = { mod: 'assign', cmid: '202', url: `${origin}/mod/assign/view.php?id=202`, name: 'Tarea A', courseId: 101, source: 'jump' };
  const itemCal = { mod: 'quiz', cmid: '203', url: `${origin}/mod/quiz/view.php?id=203`, name: 'Quiz en calendario', courseId: 101, source: 'jump' };

  const m1 = C.mergeDiscovered(null, [itemA, itemCal], { origin, now, knownCalendarKeys: new Set(['quiz:203']) });
  assert.equal(m1.added, 1);
  assert.equal(m1.skippedKnown, 1);
  assert.deepEqual(Object.keys(m1.state.items), ['assign:202']);
  assert.equal(m1.state.items['assign:202'].courseConfirmed, false);

  // Ausencia posterior del selector no borra registros existentes
  const mEmpty = C.mergeDiscovered(m1.state, [], { origin, now: now + 5000 });
  assert.equal(mEmpty.changed, false);
  assert.deepEqual(mEmpty.state, m1.state);

  // Conflicto entre cursos distintos sobre registro provisional
  const mConflict = C.mergeDiscovered(m1.state, [{ ...itemA, courseId: 202 }], { origin, now: now + 10000 });
  assert.equal(mConflict.conflicts, 1);
  assert.equal(mConflict.changed, true);
  assert.equal(mConflict.state.items['assign:202'].courseConflict, true);
  assert.equal(mConflict.state.items['assign:202'].courseId, null);
  assert.equal(mConflict.state.items['assign:202'].courseConfirmed, false);

  // A4: repetir observación conflictiva con el mismo now o anterior NO genera changed: true
  const mConflictSameNow = C.mergeDiscovered(mConflict.state, [{ ...itemA, courseId: 303 }], { origin, now: now + 10000 });
  assert.equal(mConflictSameNow.conflicts, 1);
  assert.equal(mConflictSameNow.changed, false);
  assert.deepEqual(mConflictSameNow.state, mConflict.state);

  const mConflictNewerNow = C.mergeDiscovered(mConflict.state, [{ ...itemA, courseId: 303 }], { origin, now: now + 15000 });
  assert.equal(mConflictNewerNow.conflicts, 1);
  assert.equal(mConflictNewerNow.changed, true);
  assert.equal(mConflictNewerNow.state.items['assign:202'].lastSeenAt, now + 15000);
  assert.equal(mConflictNewerNow.state.items['assign:202'].courseId, null);
  assert.equal(mConflictNewerNow.state.items['assign:202'].courseConflict, true);

  // Un curso ya confirmado no se sobreescribe por un avistamiento provisional de otro curso
  const confirmedState = {
    schema: 1,
    items: { 'assign:202': { ...m1.state.items['assign:202'], courseConfirmed: true } }
  };
  const mProtected = C.mergeDiscovered(confirmedState, [{ ...itemA, courseId: 999 }], { origin, now: now + 20000 });
  assert.equal(mProtected.conflicts, 1);
  assert.equal(mProtected.changed, false);
  assert.equal(mProtected.state.items['assign:202'].courseId, 101);
  assert.equal(mProtected.state.items['assign:202'].courseConfirmed, true);

  // Tope por curso (100) y total por cuenta (300) preservan existentes sin eliminar
  let state = C.emptyDiscovered();
  for (let courseId = 1; courseId <= 4; courseId++) {
    const batch = Array.from({ length: 105 }, (_, i) => ({
      mod: 'assign', cmid: String(courseId * 1000 + i),
      url: `${origin}/mod/assign/view.php?id=${courseId * 1000 + i}`,
      name: `Actividad ${courseId}-${i}`, courseId, source: 'jump'
    }));
    const res = C.mergeDiscovered(state, batch, { origin, now: now + courseId * 1000 });
    state = res.state;
    if (courseId <= 3) {
      assert.equal(res.added, 100);
      assert.equal(res.skippedByLimit, 5);
    } else {
      assert.equal(res.added, 0);
      assert.equal(res.skippedByLimit, 105);
    }
  }
  assert.equal(Object.keys(state.items).length, C.DISCOVERED_LIMITS.maxTotal);
  assert.ok(Object.hasOwn(state.items, 'assign:1000'), 'Registro inicial preservado al alcanzar el tope');
});

test('A5: catálogos sobredimensionados preservan registros confirmados y existentes sin saneamiento destructivo', () => {
  // 100 provisionales + 1 confirmado en el mismo curso + 1 corrupto
  const overCourse = { schema: 1, items: {} };
  for (let i = 1; i <= 100; i++) {
    overCourse.items[`assign:${i}`] = {
      mod: 'assign', cmid: String(i), url: `${origin}/mod/assign/view.php?id=${i}`,
      name: `Provisional ${i}`, courseId: 10, courseConfirmed: false, source: 'jump',
      discoveredAt: now - 10000 + i, lastSeenAt: now - 1000
    };
  }
  overCourse.items['assign:101'] = {
    mod: 'assign', cmid: '101', url: `${origin}/mod/assign/view.php?id=101`,
    name: 'Confirmada', courseId: 10, courseConfirmed: true, source: 'jump',
    discoveredAt: now - 500, lastSeenAt: now - 500
  };
  overCourse.items['forum:999'] = {
    mod: 'forum', cmid: '999', url: `${origin}/mod/forum/view.php?id=999`,
    name: 'Corrupto', courseId: 10, source: 'jump'
  };

  const cleanedCourse = C.cleanDiscovered(overCourse, origin, now);
  assert.equal(cleanedCourse.overLimit, true);
  assert.equal(Object.keys(cleanedCourse.items).length, 101);
  assert.equal(Object.hasOwn(cleanedCourse.items, 'assign:101'), true);
  assert.equal(cleanedCourse.items['assign:101'].courseConfirmed, true);
  assert.equal(Object.hasOwn(cleanedCourse.items, 'forum:999'), false);
  // Prioridad determinista: confirmado primero.
  assert.equal(Object.keys(cleanedCourse.items)[0], 'assign:101');
  // Idempotencia exacta.
  assert.deepEqual(C.cleanDiscovered(cleanedCourse, origin, now), cleanedCourse);

  // mergeDiscovered sobre catálogo sobredimensionado bloquea escrituras y nuevas incorporaciones sin consolidar pérdidas.
  const mergedOverCourse = C.mergeDiscovered(overCourse, [
    { mod: 'assign', cmid: '900', url: `${origin}/mod/assign/view.php?id=900`, name: 'Nueva', courseId: 20, source: 'jump' }
  ], { origin, now });
  assert.equal(mergedOverCourse.overLimit, true);
  assert.equal(mergedOverCourse.changed, false);
  assert.equal(mergedOverCourse.added, 0);
  assert.equal(mergedOverCourse.skippedByLimit, 1);
  assert.equal(Object.keys(mergedOverCourse.state.items).length, 101);
  assert.equal(Object.hasOwn(mergedOverCourse.state.items, 'assign:101'), true);

  // 301 registros válidos por cuenta (4 cursos con <= 76 cada uno), el último confirmado.
  const overAccount = { schema: 1, items: {} };
  for (let i = 1; i <= 300; i++) {
    const cid = (i % 4) + 1;
    overAccount.items[`assign:${i}`] = {
      mod: 'assign', cmid: String(i), url: `${origin}/mod/assign/view.php?id=${i}`,
      name: `Cuenta ${i}`, courseId: cid, courseConfirmed: false, source: 'jump',
      discoveredAt: now - 50000 + i, lastSeenAt: now - 1000
    };
  }
  overAccount.items['quiz:301'] = {
    mod: 'quiz', cmid: '301', url: `${origin}/mod/quiz/view.php?id=301`,
    name: 'Quiz confirmado', courseId: 1, courseConfirmed: true, source: 'jump',
    discoveredAt: now - 100, lastSeenAt: now - 100
  };
  const cleanedAccount = C.cleanDiscovered(overAccount, origin, now);
  assert.equal(cleanedAccount.overLimit, true);
  assert.equal(Object.keys(cleanedAccount.items).length, 301);
  assert.equal(Object.keys(cleanedAccount.items)[0], 'quiz:301');
  assert.deepEqual(C.cleanDiscovered(cleanedAccount, origin, now), cleanedAccount);

  const mergedOverAccount = C.mergeDiscovered(overAccount, [
    { mod: 'feedback', cmid: '901', url: `${origin}/mod/feedback/view.php?id=901`, name: 'Extra', courseId: 2, source: 'jump' }
  ], { origin, now });
  assert.equal(mergedOverAccount.overLimit, true);
  assert.equal(mergedOverAccount.changed, false);
  assert.equal(mergedOverAccount.skippedByLimit, 1);
  assert.equal(Object.keys(mergedOverAccount.state.items).length, 301);
  assert.equal(Object.hasOwn(mergedOverAccount.state.items, 'quiz:301'), true);
});

test('C3-B1-R1 (R1-04): cleanDiscovered y mergeDiscovered preservan generaciones temporalmente inelegibles sin clobber a 0', () => {
  const first = C.mergeDiscovered(null, [
    { mod: 'assign', cmid: '901', url: `${origin}/mod/assign/view.php?id=901`, name: 'Tarea 901', courseId: 7, source: 'jump' }
  ], { origin, now });
  assert.equal(first.state.items['assign:901'].discoveredAt, now);

  // Retroceso del reloj: incorporar otra actividad NO debe destruir discoveredAt ni lastSeenAt de assign:901.
  const rolled = C.mergeDiscovered(first.state, [
    { mod: 'assign', cmid: '902', url: `${origin}/mod/assign/view.php?id=902`, name: 'Tarea 902', courseId: 7, source: 'jump' }
  ], { origin, now: now - 1 });
  assert.equal(rolled.changed, true);
  assert.equal(rolled.state.items['assign:901'].discoveredAt, now);
  assert.equal(rolled.state.items['assign:901'].lastSeenAt, now);
  assert.equal(rolled.state.items['assign:902'].discoveredAt, now - 1);

  // Mientras el reloj esté atrasado, discoveredBinding rechaza la generación futura.
  assert.equal(C.discoveredBinding(rolled.state.items['assign:901'], origin, now - 1), null);
  // Al restaurar el reloj, la vinculación original se recupera intacta sin crear nueva generación.
  const restored = C.discoveredBinding(rolled.state.items['assign:901'], origin, now + 1000);
  assert.equal(restored?.discoveredAt, now);
  assert.equal(restored?.key, 'assign:901');

  // Reobservar la misma actividad con reloj atrasado conserva lastSeenAt sin marcar changed falso.
  const reseen = C.mergeDiscovered(rolled.state, [
    { mod: 'assign', cmid: '901', url: `${origin}/mod/assign/view.php?id=901`, name: 'Tarea 901', courseId: 7, source: 'jump' }
  ], { origin, now: now - 5 });
  assert.equal(reseen.changed, false);
  assert.equal(reseen.state.items['assign:901'].discoveredAt, now);
  assert.equal(reseen.state.items['assign:901'].lastSeenAt, now);

  // Sellos estructuralmente corruptos siguen normalizándose a 0.
  const corrupt = {
    schema: 1,
    items: {
      'assign:903': {
        mod: 'assign', cmid: '903', url: `${origin}/mod/assign/view.php?id=903`,
        name: 'Corrupta', courseId: 7, courseConfirmed: false, source: 'jump',
        discoveredAt: 99999999999999, lastSeenAt: 99999999999999
      }
    }
  };
  const cleanedCorrupt = C.cleanDiscovered(corrupt, origin, now);
  assert.equal(cleanedCorrupt.items['assign:903'].discoveredAt, 0);
  assert.equal(C.discoveredBinding(cleanedCorrupt.items['assign:903'], origin, now), null);
});
