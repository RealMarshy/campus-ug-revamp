'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInThisContext } = require('node:vm');
const test = require('node:test');
const core = require('../core.js');
const { createCase29Fixture } = require('./r2-f2-case29-fixture.cjs');

const filename = join(__dirname, 'periodic-check.js');
const {
  compareOrdinaryReplay,
  inspectPreservedHistory,
  independentRequiredHistory,
  prepareOrdinaryCycle,
  prepareCase29Control,
  installCase29Gate,
  verifyOrdinaryCycle,
  backedCalendarStamp,
  verificationPreserved,
  observedAppend,
  resolveCycleReferenceNow,
  validPeriodicRunStamp,
} = runInThisContext(readFileSync(filename, 'utf8'), { filename });

// Proves the Case 29 replay oracle never calls the production compactor.
const coreWithoutCompactor = {
  readState: core.readState,
  compactOrdinaryCalendarHistory() {
    throw new Error('El oráculo no debe invocar core.compactOrdinaryCalendarHistory');
  },
};

function fullInput(fixture) {
  return [...structuredClone(fixture.before[fixture.historyKey].changes), ...structuredClone(fixture.appended)];
}

// Exercise M3 (or a mutant compactor) in memory. This does not invoke the periodic runner or write storage.
function compactedSnapshot(fixture, compactor = core.compactOrdinaryCalendarHistory) {
  const { historyKey, verificationKey, month, now } = fixture;
  const after = structuredClone(fixture.before);
  after[historyKey].changes = compactor(fullInput(fixture));
  const [renewal] = fixture.appended;
  after[verificationKey].calendar[month] = renewal.value.t;
  after[verificationKey].lastPeriodicRun = now;
  return after;
}

function assertIndependentOracle(fixture, actual) {
  const { historyKey, expectedAfter, expectedRemoved } = fixture;
  assert.deepEqual(actual[historyKey], expectedAfter[historyKey], 'orden, contenido y multiplicidad del historial');
  assert.equal(fullInput(fixture).length - actual[historyKey].changes.length, expectedRemoved, 'eliminaciones');
  assert.deepEqual(actual, expectedAfter, 'sellos, metadatos y ámbito vecino');
}

function runSharedCase29Oracle(fixture, after, { requireReduction = fixture.expectedRemoved > 0, expectedRemoved = fixture.expectedRemoved } = {}) {
  const { prefix, origin, now } = fixture;
  const input = { before: fixture.before, after, appended: fixture.appended, prefix, origin, now };
  const reads = compareOrdinaryReplay(input, coreWithoutCompactor);
  const verdict = verifyOrdinaryCycle(input, reads, { requireReduction, expectedRemoved });
  return { input, reads, verdict };
}

function assertReconstruction(fixture, after) {
  const { historyKey, prefix, origin, now, month, otherMonth, expectedLogic } = fixture;
  const uncompressed = structuredClone(fixture.before);
  uncompressed[historyKey].changes = fullInput(fixture);
  const raw = core.readState(uncompressed, prefix, origin, now);
  const replay = core.readState(after, prefix, origin, now);
  const { cache, manual, failures } = replay;
  assert.deepEqual({ cache, manual, failures }, { cache: raw.cache, manual: raw.manual, failures: raw.failures });
  assert.deepEqual({
    time: cache.months[month].t, neighboringTime: cache.months[otherMonth].t,
    activeIds: cache.months[month].activeIds, neighboringActiveIds: cache.months[otherMonth].activeIds,
    title: cache.months[month].items[0].name, closeAt: cache.months[month].items[0].closeAt,
    automatic: cache.auto, manual, failures,
  }, expectedLogic);
  const { reads, verdict } = runSharedCase29Oracle(fixture, after);
  assert.deepEqual(verdict, {
    preservation: { entries: true, replay: true, other: true },
    compaction: { matches: true, expectedRemoved: fixture.expectedRemoved, actualRemoved: fixture.expectedRemoved },
  });
  assert.equal(verificationPreserved(fixture.before, after, prefix, now, reads.replay), true);
  assert.equal(backedCalendarStamp(after, prefix, month, now, replay), true);
  assert.equal(backedCalendarStamp(after, prefix, otherMonth, now, replay), true);
}

function reportUnitResult(context, fixture, actual) {
  const beforeEntries = fixture.before[fixture.historyKey].changes.length;
  const appendedEntries = fixture.appended.length;
  const observedEntries = actual[fixture.historyKey].changes.length;
  context.diagnostic(JSON.stringify({
    scope: 'in-memory M3',
    beforeEntries, appendedEntries, observedEntries,
    expectedRemoved: fixture.expectedRemoved,
    actualRemoved: beforeEntries + appendedEntries - observedEntries,
    reconstructed: ['cache', 'manual', 'failures'],
  }));
}

test('F2 oráculo: elimina solo un respaldo temporal y preserva el estado ordinario explícito', context => {
  const fixture = createCase29Fixture();
  const witness = structuredClone(fixture);
  const actual = compactedSnapshot(fixture);
  assert.ok(fixture.expectedRemoved > 0);
  assertIndependentOracle(fixture, actual);
  assertReconstruction(fixture, actual);
  assert.deepEqual(fixture, witness);
  reportUnitResult(context, fixture, actual);
});

test('F2 oráculo: conserva todas las entradas cuando la entrada anterior es sustantiva', context => {
  const fixture = createCase29Fixture({ redundant: false });
  const actual = compactedSnapshot(fixture);
  assert.equal(fixture.expectedRemoved, 0);
  assertIndependentOracle(fixture, actual);
  assertReconstruction(fixture, actual);
  reportUnitResult(context, fixture, actual);
});

test('F2 oráculo compartido: detecta pérdida, alteración, orden, multiplicidad, manual, activeIds: [], failures y metadatos', () => {
  const fixture = createCase29Fixture();
  const { historyKey, expectedAfter, prefix, origin, now } = fixture;
  const edits = [
    ['pérdida de activeIds: []', s => { s[historyKey].changes.splice(0, 1); }],
    ['alteración de campo manual no leído por readState', s => { s[historyKey].changes[2].value.note = 'Otro dato'; }],
    ['alteración de manual.done', s => { s[historyKey].changes[5].value.done = true; }],
    ['pérdida de failure', s => { s[historyKey].changes.splice(4, 1); }],
    ['cambio de orden', s => {
      const c = s[historyKey].changes;
      [c[3], c[4]] = [c[4], c[3]];
    }],
    ['multiplicidad extra (duplicador)', s => {
      const c = s[historyKey].changes;
      c.splice(5, 0, structuredClone(c[2]));
    }],
    ['multiplicidad reducida', s => { s[historyKey].changes.splice(5, 1); }],
    ['metadato de historial alterado', s => { s[historyKey].marker = 'alterado'; }],
  ];
  for (const [label, edit] of edits) {
    const wrong = structuredClone(expectedAfter);
    edit(wrong);
    assert.throws(() => assertIndependentOracle(fixture, wrong), /orden, contenido y multiplicidad|sellos, metadatos/, label);
    const input = { before: fixture.before, after: wrong, appended: fixture.appended, prefix, origin, now };
    const reads = compareOrdinaryReplay(input, coreWithoutCompactor);
    const { preservation } = inspectPreservedHistory(input, reads);
    assert.equal(Object.values(preservation).every(Boolean), false, `oráculo compartido debe rechazar: ${label}`);
    assert.throws(() => verifyOrdinaryCycle(input, reads, { requireReduction: true, expectedRemoved: fixture.expectedRemoved }),
      { code: 'CASE29_PRESERVATION' }, `verifyOrdinaryCycle debe fallar en: ${label}`);
  }
});

test('F2 oráculo compartido: rechaza mutante no-op, mutante duplicador, sello sin respaldo, ámbito vecino y delta inferido desde after', () => {
  const fixture = createCase29Fixture();
  const { historyKey, verificationKey, siblingKey, month, expectedAfter, prefix, origin, now } = fixture;

  // 1. Mutante no-op: devuelve combined sin compactar -> el mismo oráculo del Caso 29 debe fallar.
  const noop = compactedSnapshot(fixture, changes => changes);
  assert.throws(() => assertIndependentOracle(fixture, noop), /orden, contenido y multiplicidad/);
  const noopInput = { before: fixture.before, after: noop, appended: fixture.appended, prefix, origin, now };
  const noopReads = compareOrdinaryReplay(noopInput, coreWithoutCompactor);
  const noopInspection = inspectPreservedHistory(noopInput, noopReads);
  assert.deepEqual(noopInspection.preservation, { entries: false, replay: true, other: true });
  assert.deepEqual(noopInspection.compaction, { matches: false, expectedRemoved: 1, actualRemoved: 0 });
  assert.throws(() => verifyOrdinaryCycle(noopInput, noopReads, { requireReduction: true, expectedRemoved: 1 }),
    { code: 'CASE29_COMPACTION' });

  // Wrong removal with the correct total must still be diagnosed as preservation loss.
  const wrongRemoval = compactedSnapshot(fixture, changes => changes.slice(1));
  assert.equal(fullInput(fixture).length - wrongRemoval[historyKey].changes.length, fixture.expectedRemoved);
  assert.throws(() => runSharedCase29Oracle(fixture, wrongRemoval), { code: 'CASE29_PRESERVATION' });

  const invalidReference = { ...noopInput, now: NaN };
  assert.throws(() => verifyOrdinaryCycle(invalidReference, noopReads, { requireReduction: true, expectedRemoved: 1 }),
    { code: 'CASE29_PRECONDITION' });

  // 2. Mutante duplicador/inserción sobrante: compacta y añade un sobrante -> el mismo oráculo debe fallar.
  const duplicator = compactedSnapshot(fixture, changes => {
    const compacted = core.compactOrdinaryCalendarHistory(changes);
    return [...compacted, structuredClone(compacted[2])];
  });
  const dupInput = { before: fixture.before, after: duplicator, appended: fixture.appended, prefix, origin, now };
  const dupReads = compareOrdinaryReplay(dupInput, coreWithoutCompactor);
  const dupInspection = inspectPreservedHistory(dupInput, dupReads);
  assert.equal(dupInspection.preservation.entries, false);
  assert.equal(dupInspection.compaction.matches, false);
  assert.throws(() => verifyOrdinaryCycle(dupInput, dupReads, { requireReduction: true, expectedRemoved: 1 }),
    { code: 'CASE29_PRESERVATION' });

  // 3. Control sin respaldo redundante: exigir 0 eliminaciones y rechazar requireReduction: true.
  const noRedundant = createCase29Fixture({ redundant: false });
  const noRedundantActual = compactedSnapshot(noRedundant);
  const nrInput = { before: noRedundant.before, after: noRedundantActual, appended: noRedundant.appended, prefix, origin, now };
  const nrReads = compareOrdinaryReplay(nrInput, coreWithoutCompactor);
  assert.deepEqual(verifyOrdinaryCycle(nrInput, nrReads, { requireReduction: false, expectedRemoved: 0 }).compaction,
    { matches: true, expectedRemoved: 0, actualRemoved: 0 });
  assert.throws(() => verifyOrdinaryCycle(nrInput, nrReads, { requireReduction: true }),
    err => err?.code === 'CASE29_REDUCTION_REQUIRED' && /Precondición antes de compactar/.test(err.message));

  // 4. Sello sin respaldo -> falla verificationPreserved y verifyOrdinaryCycle.
  const invalidStamp = structuredClone(expectedAfter);
  invalidStamp[verificationKey].calendar[month]++;
  assert.throws(() => assertIndependentOracle(fixture, invalidStamp), /sellos, metadatos y ámbito vecino/);
  assert.throws(() => runSharedCase29Oracle(fixture, invalidStamp),
    err => err?.code === 'CASE29_VERIFICATION');

  // 5. Cambio en ámbito vecino -> falla preservation.other y verifyOrdinaryCycle.
  const changedSibling = structuredClone(expectedAfter);
  changedSibling[siblingKey].changes[0].value.done = false;
  assert.throws(() => assertIndependentOracle(fixture, changedSibling), /sellos, metadatos y ámbito vecino/);
  assert.throws(() => runSharedCase29Oracle(fixture, changedSibling),
    err => err?.code === 'CASE29_PRESERVATION');

  // 6. No inferir delta desde after: observedAppend rechaza una entrada ya compactada.
  assert.throws(() => observedAppend(fixture.before[historyKey].changes, [expectedAfter[historyKey].changes]),
    err => err?.code === 'CASE29_PRECONDITION');
});

test('F2 H-F2-03: alineación de independentRequiredHistory con core.js para propiedades adicionales en entrada y valor', () => {
  const fixture = createCase29Fixture();
  const { month, now } = fixture;
  const later = { type: 'month', key: month, value: { t: now - 500, items: [] } };
  const extraTopLevel = { type: 'month', key: month, value: { t: now - 3000, items: [] }, extraMeta: 'ignored-by-core' };
  const extraInValue = { type: 'month', key: month, value: { t: now - 2000, items: [], extraField: true } };
  const combined = [extraTopLevel, extraInValue, later];
  const required = independentRequiredHistory(combined, true);
  const actual = core.compactOrdinaryCalendarHistory(combined);
  assert.deepEqual(required, [extraInValue, later], 'propiedad extra en entry es compactable; propiedad extra en value se preserva');
  assert.deepEqual(actual, required, 'predicado independiente coincide exactamente con la semántica real de core.js');
});

test('F2 AUD-F2-01 / AUD-F2-05: prepareCase29Control y prepareOrdinaryCycle cubren control cero y ciclo positivo de dos meses (2026-11 y 2027-1)', () => {
  const origin = 'http://127.0.0.1:8765';
  const prefix = 'ugr2:' + origin + ':42:';
  const hKey = prefix + 'history';
  const vKey = prefix + 'verification';
  const t0 = Date.UTC(2026, 10, 11, 15, 0, 0);
  const t1 = t0 + 600_000;
  const t2 = t1 + 600_000;
  const due = Math.floor(t0 / 1000) + 86400;
  const item3 = {
    id: '3', cmid: '3', mod: 'assign', courseId: 2, course: 'Curso ficticio 2',
    name: 'Actividad ficticia 3', due, synced: t0, url: origin + '/mod/assign/view.php?id=3'
  };
  const startup = {
    [hKey]: {
      schema: 1,
      changes: [
        { type: 'month', key: '2026-11', value: { t: t0, items: [item3], activeIds: ['3'] } },
        { type: 'month', key: '2026-12', value: { t: t0, items: [] } },
        { type: 'month', key: '2027-1', value: { t: t0, items: [] } },
        { type: 'auto', key: 'assign:3', value: { done: false, source: 'moodle', t: t0 } }
      ]
    },
    [vKey]: {
      schema: 1,
      records: { 'assign:3': { t: t0, stateAt: t0, closedAt: null, observedAt: t0 } },
      calendar: { '2026-11': t0, '2026-12': t0, '2027-1': t0 },
      lastPeriodicRun: t0 - 1000
    }
  };

  // 1. prepareCase29Control explicita activeIds: [] y garantiza 0 redundancias previas.
  const preparedControl = prepareCase29Control(startup, prefix, '2027-1');
  const janEntry = preparedControl[hKey].changes.find(e => e.type === 'month' && e.key === '2027-1');
  assert.deepEqual(janEntry.value.activeIds, []);
  assert.equal(independentRequiredHistory(preparedControl[hKey].changes, true).length, preparedControl[hKey].changes.length);

  // Si el arranque ya trae una entrada redundante previa, falla como precondición.
  const redundantStartup = structuredClone(startup);
  redundantStartup[hKey].changes.splice(1, 0, { type: 'month', key: '2026-12', value: { t: t0 - 500, items: [] } });
  assert.throws(() => prepareCase29Control(redundantStartup, prefix, '2027-1'),
    err => err?.code === 'CASE29_PRECONDITION');

  // 2. Ciclo de control (failedCycle): emite dos respaldos temporales (2026-11 y 2027-1) con 0 eliminaciones.
  const failedAppended = [
    { type: 'month', key: '2026-11', value: { t: t1, items: [] } },
    { type: 'failure', key: 'calendar:2026-12', value: { code: 'HTTP', t: t1, retryAt: t1 + 1_200_000, attempts: 1, details: { http: 429 } } },
    { type: 'month', key: '2027-1', value: { t: t1, items: [] } }
  ];
  const controlPlan = prepareOrdinaryCycle(
    { before: preparedControl, appended: failedAppended, prefix, origin, now: t1 },
    { requireReduction: false, expectedRemoved: 0 }
  );
  assert.equal(controlPlan.expectedRemoved, 0);
  assert.deepEqual(controlPlan.removed, []);
  assert.throws(
    () => prepareOrdinaryCycle({ before: preparedControl, appended: failedAppended, prefix, origin, now: t1 }, { requireReduction: true }),
    err => err?.code === 'CASE29_REDUCTION_REQUIRED'
  );

  const failedAfter = structuredClone(preparedControl);
  failedAfter[hKey].changes = core.compactOrdinaryCalendarHistory([...preparedControl[hKey].changes, ...failedAppended]);
  failedAfter[vKey].calendar['2026-11'] = t1;
  failedAfter[vKey].calendar['2027-1'] = t1;
  failedAfter[vKey].lastPeriodicRun = t1;
  const failedInput = { before: preparedControl, appended: failedAppended, after: failedAfter, prefix, origin, now: t1 };
  const failedReads = compareOrdinaryReplay(failedInput, coreWithoutCompactor);
  assert.deepEqual(verifyOrdinaryCycle(failedInput, failedReads, { requireReduction: false, expectedRemoved: 0 }).compaction,
    { matches: true, expectedRemoved: 0, actualRemoved: 0 });

  // 3. Ciclo positivo (recoveredCycle): renueva 2026-11 y 2027-1 -> elimina exactamente 2 respaldos.
  const recoveredAppended = [
    { type: 'month', key: '2026-11', value: { t: t2, items: [{ ...item3, name: 'Metadatos ficticios modificados', due: due + 3600, synced: t2 }] } },
    { type: 'month', key: '2027-1', value: { t: t2, items: [] } }
  ];
  // Exigir 1 cuando la entrada real tiene 2 respaldos redundantes debe fallar como precondición.
  assert.throws(
    () => prepareOrdinaryCycle({ before: failedAfter, appended: recoveredAppended, prefix, origin, now: t2 }, { requireReduction: true, expectedRemoved: 1 }),
    err => err?.code === 'CASE29_PRECONDITION'
  );
  const positivePlan = prepareOrdinaryCycle(
    { before: failedAfter, appended: recoveredAppended, prefix, origin, now: t2 },
    { requireReduction: true, expectedRemoved: 2 }
  );
  assert.equal(positivePlan.expectedRemoved, 2);
  const removedByMonth = new Map(positivePlan.removed.map(entry => [entry.key, entry]));
  assert.deepEqual([...removedByMonth.keys()].sort(), ['2026-11', '2027-1']);
  for (const mk of ['2026-11', '2027-1']) {
    const r = removedByMonth.get(mk);
    const backup = failedAppended.findLast(e => e.type === 'month' && e.key === mk);
    const renewal = recoveredAppended.findLast(e => e.type === 'month' && e.key === mk);
    assert.deepEqual(r.entry, backup);
    assert.ok(r.index < failedAfter[hKey].changes.length);
    assert.ok(r.replacementIndex >= failedAfter[hKey].changes.length);
    assert.deepEqual(positivePlan.combined[r.replacementIndex], renewal);
  }

  const positiveAfter = structuredClone(failedAfter);
  positiveAfter[hKey].changes = core.compactOrdinaryCalendarHistory([...failedAfter[hKey].changes, ...recoveredAppended]);
  positiveAfter[vKey].calendar['2026-11'] = t2;
  positiveAfter[vKey].calendar['2027-1'] = t2;
  positiveAfter[vKey].lastPeriodicRun = t2;
  const posInput = { before: failedAfter, appended: recoveredAppended, after: positiveAfter, prefix, origin, now: t2 };
  const posReads = compareOrdinaryReplay(posInput, coreWithoutCompactor);
  assert.deepEqual(verifyOrdinaryCycle(posInput, posReads, { requireReduction: true, expectedRemoved: 2 }),
    { preservation: { entries: true, replay: true, other: true }, compaction: { matches: true, expectedRemoved: 2, actualRemoved: 2 } });

  // Mutante no-op y mutante duplicador deben fallar con el mismo oráculo compartido en el escenario de 2 bajas.
  const noopAfter = structuredClone(positiveAfter);
  noopAfter[hKey].changes = [...failedAfter[hKey].changes, ...recoveredAppended];
  const noopInput = { before: failedAfter, appended: recoveredAppended, after: noopAfter, prefix, origin, now: t2 };
  assert.throws(() => verifyOrdinaryCycle(noopInput, compareOrdinaryReplay(noopInput, coreWithoutCompactor), { requireReduction: true, expectedRemoved: 2 }),
    { code: 'CASE29_COMPACTION' });
  const incompleteAfter = structuredClone(positiveAfter);
  incompleteAfter[hKey].changes.splice(positivePlan.removed[0].index, 0, positivePlan.removed[0].entry);
  const incompleteInput = { ...posInput, after: incompleteAfter };
  assert.throws(() => verifyOrdinaryCycle(incompleteInput, compareOrdinaryReplay(incompleteInput, coreWithoutCompactor), { requireReduction: true, expectedRemoved: 2 }),
    { code: 'CASE29_COMPACTION' });

  const dupAfter = structuredClone(positiveAfter);
  dupAfter[hKey].changes = [...positiveAfter[hKey].changes, structuredClone(positiveAfter[hKey].changes[0])];
  const dupInput = { before: failedAfter, appended: recoveredAppended, after: dupAfter, prefix, origin, now: t2 };
  assert.throws(() => verifyOrdinaryCycle(dupInput, compareOrdinaryReplay(dupInput, coreWithoutCompactor), { requireReduction: true, expectedRemoved: 2 }),
    err => err?.code === 'CASE29_PRESERVATION');
});

test('F2 AUD-F2-01 / AUD-F2-03: installCase29Gate preserva this/argumentos, exige 1 llamada, propaga errores y restaura en finally', () => {
  const fixture = createCase29Fixture();
  const { prefix, origin, historyKey } = fixture;
  const observed = [];
  const original = function(changes, extraArg) {
    observed.push({ self: this, length: changes.length, extraArg });
    return core.compactOrdinaryCalendarHistory(changes);
  };
  const mockCore = { compactOrdinaryCalendarHistory: original };
  const mockHost = {};
  const gate = installCase29Gate(mockCore, mockHost);
  assert.equal(mockHost.fixturePeriodicHistory, gate);
  assert.notEqual(mockCore.compactOrdinaryCalendarHistory, original);

  try {
    gate.cycle = { before: fixture.before, prefix, origin, options: { requireReduction: true, expectedRemoved: 1 } };
    const inputChanges = fullInput(fixture);
    const out = mockCore.compactOrdinaryCalendarHistory(inputChanges, 'extra-token');
    assert.equal(gate.attempts, 1);
    assert.equal(gate.error, null);
    assert.equal(gate.plan.expectedRemoved, 1);
    assert.deepEqual(out, fixture.expectedAfter[historyKey].changes);
    assert.equal(observed.length, 1);
    assert.equal(observed[0].self, mockCore);
    assert.equal(observed[0].extraArg, 'extra-token');

    // Segunda llamada en el mismo ciclo debe fallar como precondición.
    assert.throws(() => mockCore.compactOrdinaryCalendarHistory(inputChanges),
      err => err?.code === 'CASE29_PRECONDITION');
    assert.match(gate.error, /una sola llamada/);
  } finally {
    gate.restore();
  }
  assert.equal(mockCore.compactOrdinaryCalendarHistory, original, 'restore() en finally debe dejar el compactador original');

  // Error lanzado por el compactador interno debe propagarse y restore() en finally debe limpiar el wrapper.
  const failingOriginal = function() { throw new Error('fallo_interno_compactador'); };
  const failCore = { compactOrdinaryCalendarHistory: failingOriginal };
  const failHost = {};
  const failGate = installCase29Gate(failCore, failHost);
  try {
    failGate.cycle = { before: fixture.before, prefix, origin, options: { requireReduction: true, expectedRemoved: 1 } };
    assert.throws(() => failCore.compactOrdinaryCalendarHistory(fullInput(fixture)), /fallo_interno_compactador/);
    assert.equal(failGate.error, 'fallo_interno_compactador');
  } finally {
    failGate.restore();
  }
  assert.equal(failCore.compactOrdinaryCalendarHistory, failingOriginal);
});

test('F2 AUD-F2-02: sellos sin cambios (calendar, records, calendarRefreshes) exigen respaldo real y fallan sin él', () => {
  const fixture = createCase29Fixture();
  const { prefix, origin, now, historyKey, verificationKey, month, otherMonth } = fixture;
  const tAuto = now - 4000;
  const tFail = now - 3500;
  const baseBefore = structuredClone(fixture.before);
  baseBefore[historyKey].changes.push(
    { type: 'auto', key: 'assign:91', value: { done: false, source: 'moodle', t: tAuto } },
    { type: 'failure', key: 'assign:92', value: { code: 'HTTP', t: tFail, retryAt: now + 60_000, attempts: 1, details: { http: 503 } } }
  );
  baseBefore[verificationKey].records['assign:91'] = { t: tAuto, stateAt: tAuto, closedAt: null, observedAt: tAuto };
  baseBefore[verificationKey].records['assign:92'] = { t: 0, stateAt: 0, closedAt: null, observedAt: tFail };
  baseBefore[verificationKey].calendarRefreshes = { [month]: now - 3000, [otherMonth]: now - 4000 };

  const baseAfter = structuredClone(baseBefore);
  baseAfter[historyKey].changes = core.compactOrdinaryCalendarHistory([...baseBefore[historyKey].changes, ...fixture.appended]);
  baseAfter[verificationKey].calendar[month] = fixture.appended[0].value.t;
  baseAfter[verificationKey].calendarRefreshes[month] = fixture.appended[0].value.t;
  baseAfter[verificationKey].lastPeriodicRun = now;
  const replay = core.readState(baseAfter, prefix, origin, now);

  // Control positivo: sellos iguales a before (otherMonth, assign:91, assign:92, calendarRefreshes[otherMonth]) con respaldo pasan.
  assert.equal(verificationPreserved(baseBefore, baseAfter, prefix, now, replay), true);

  // 1. Sello calendar sin cambios (otherMonth) sin respaldo en historial -> debe fallar.
  const unbackedCal = structuredClone(baseAfter);
  unbackedCal[historyKey].changes = unbackedCal[historyKey].changes.filter(e => !(e.type === 'month' && e.key === otherMonth));
  assert.equal(verificationPreserved(baseBefore, unbackedCal, prefix, now, core.readState(unbackedCal, prefix, origin, now)), false);

  // 2. Sello records['assign:91'] sin cambios pero sin respaldo auto en replay -> debe fallar.
  const unbackedRec = structuredClone(baseAfter);
  unbackedRec[historyKey].changes = unbackedRec[historyKey].changes.filter(e => !(e.type === 'auto' && e.key === 'assign:91'));
  assert.equal(verificationPreserved(baseBefore, unbackedRec, prefix, now, core.readState(unbackedRec, prefix, origin, now)), false);

  // 3. Sello records['assign:92'] (primer fallo fallido t:0/stateAt:0) sin respaldo de fallo activo -> debe fallar.
  const unbackedFailRec = structuredClone(baseAfter);
  unbackedFailRec[historyKey].changes = unbackedFailRec[historyKey].changes.filter(e => !(e.type === 'failure' && e.key === 'assign:92'));
  assert.equal(verificationPreserved(baseBefore, unbackedFailRec, prefix, now, core.readState(unbackedFailRec, prefix, origin, now)), false);

  // 4. Sello calendarRefreshes sin cambios cuya entrada de calendar fue omitida -> debe fallar.
  const unbackedRef = structuredClone(baseAfter);
  const beforeWithExtraRef = structuredClone(baseBefore);
  beforeWithExtraRef[verificationKey].calendarRefreshes['2036-7'] = now - 4000;
  unbackedRef[verificationKey].calendarRefreshes['2036-7'] = now - 4000;
  assert.equal(verificationPreserved(beforeWithExtraRef, unbackedRef, prefix, now, replay), false);
});

test('F2 AUD-F2-03: contenedores ausentes, null o de tipo incorrecto producen errores de precondición controlados (sin TypeError)', () => {
  assert.throws(() => observedAppend(null, [[]]), err => err?.code === 'CASE29_PRECONDITION');
  assert.throws(() => observedAppend([], null), err => err?.code === 'CASE29_PRECONDITION');
  assert.throws(() => prepareOrdinaryCycle(null), err => err?.code === 'CASE29_PRECONDITION');
  assert.throws(() => prepareOrdinaryCycle({ before: { 'p:history': null }, appended: [], prefix: 'p:' }),
    err => err?.code === 'CASE29_PRECONDITION');
  assert.throws(() => prepareCase29Control(null, 'p:', '2027-1'), err => err?.code === 'CASE29_PRECONDITION');
  assert.throws(() => prepareCase29Control({ 'p:history': { changes: 'invalid' } }, 'p:', '2027-1'),
    err => err?.code === 'CASE29_PRECONDITION');
  assert.throws(() => inspectPreservedHistory({ before: {}, after: { 'p:history': null }, appended: [], prefix: 'p:' },
    { baseline: {}, replay: {} }), err => err?.code === 'CASE29_PRECONDITION');
  assert.throws(() => installCase29Gate(null, {}), err => err?.code === 'CASE29_PRECONDITION');
  assert.equal(backedCalendarStamp(null, 'p:', '2027-1', Date.now(), null), false);
  assert.equal(verificationPreserved(null, null, 'p:', Date.now(), null), false);
  assert.equal(verificationPreserved({ 'p:verification': null }, { 'p:verification': null }, 'p:', Date.now(), { cache: { auto: {} } }), false);
});

test('F2 AUD-F2-03: referencia temporal independiente impide que lastPeriodicRun futuro se autovalide y falla antes de otras equivalencias', () => {
  const fixture = createCase29Fixture();
  const { prefix, origin, now: independentNow, historyKey, verificationKey, month, otherMonth } = fixture;
  const planNow = independentNow - 500;
  const cycleNow = resolveCycleReferenceNow(independentNow, planNow);
  assert.equal(cycleNow, independentNow, 'resolveCycleReferenceNow debe usar exclusivamente la referencia temporal independiente');
  assert.equal(resolveCycleReferenceNow(independentNow), independentNow);

  // Precondiciones inválidas de la referencia temporal independiente (sin elevar el límite).
  for (const badArgs of [
    [NaN, planNow],
    [0, planNow],
    [-10, planNow],
    [Infinity, planNow],
    [String(independentNow), planNow],
    [null, planNow],
    [independentNow, independentNow + 1],
    [independentNow, NaN],
    [independentNow, 0],
  ]) {
    assert.throws(() => resolveCycleReferenceNow(...badArgs), err => err?.code === 'CASE29_PRECONDITION');
  }

  // 1. Control positivo: sello válido, respaldado y no futuro, validado con el mismo now independiente en replay y recarga simulada.
  const validAfter = compactedSnapshot(fixture);
  assert.equal(validPeriodicRunStamp(fixture.before, validAfter, prefix, cycleNow), true);
  const validInput = { before: fixture.before, after: validAfter, appended: fixture.appended, prefix, origin, now: cycleNow };
  const validReads = compareOrdinaryReplay(validInput, coreWithoutCompactor);
  assert.deepEqual(verifyOrdinaryCycle(validInput, validReads, { requireReduction: true, expectedRemoved: 1 }), {
    preservation: { entries: true, replay: true, other: true },
    compaction: { matches: true, expectedRemoved: 1, actualRemoved: 1 },
  });
  assert.equal(verificationPreserved(fixture.before, validAfter, prefix, cycleNow, validReads.replay), true);
  assert.equal(backedCalendarStamp(validAfter, prefix, month, cycleNow, validReads.replay), true);
  assert.equal(backedCalendarStamp(validAfter, prefix, otherMonth, cycleNow, validReads.replay), true);
  // Recarga simulada reutilizando exactamente la misma referencia temporal independiente.
  const simulatedReload = JSON.parse(JSON.stringify(validAfter));
  const reloadInput = { before: fixture.before, after: simulatedReload, appended: fixture.appended, prefix, origin, now: cycleNow };
  const reloadReads = compareOrdinaryReplay(reloadInput, coreWithoutCompactor);
  assert.deepEqual(verifyOrdinaryCycle(reloadInput, reloadReads, { requireReduction: true, expectedRemoved: 1 }), {
    preservation: { entries: true, replay: true, other: true },
    compaction: { matches: true, expectedRemoved: 1, actualRemoved: 1 },
  });
  assert.equal(verificationPreserved(fixture.before, simulatedReload, prefix, cycleNow, reloadReads.replay), true);

  // 2. Negativo de sello futuro: lastPeriodicRun > cycleNow NO puede elevar el límite y falla con CASE29_VERIFICATION
  //    ANTES de evaluar preservación o equivalencias de replay.
  for (const futureStamp of [cycleNow + 1, cycleNow + 60_000]) {
    const futureAfter = structuredClone(validAfter);
    futureAfter[verificationKey].lastPeriodicRun = futureStamp;
    const futureInput = { before: fixture.before, after: futureAfter, appended: fixture.appended, prefix, origin, now: cycleNow };
    const futureReads = compareOrdinaryReplay(futureInput, coreWithoutCompactor);
    assert.equal(validPeriodicRunStamp(fixture.before, futureAfter, prefix, cycleNow), false);
    assert.equal(verificationPreserved(fixture.before, futureAfter, prefix, cycleNow, futureReads.replay), false);
    assert.throws(
      () => verifyOrdinaryCycle(futureInput, futureReads, { requireReduction: true, expectedRemoved: 1 }),
      err => err?.code === 'CASE29_VERIFICATION' && /lastPeriodicRun/.test(err.message)
    );

    // Incluso si además existe una discrepancia de preservación (p. ej. metadato alterado), debe fallar PRIMERO
    // por la condición temporal CASE29_VERIFICATION antes de evaluar equivalencias de preservación.
    const futureAndMutated = structuredClone(futureAfter);
    futureAndMutated[historyKey].marker = 'alterado-secundario';
    const mixedInput = { before: fixture.before, after: futureAndMutated, appended: fixture.appended, prefix, origin, now: cycleNow };
    const mixedReads = compareOrdinaryReplay(mixedInput, coreWithoutCompactor);
    assert.throws(
      () => verifyOrdinaryCycle(mixedInput, mixedReads, { requireReduction: true, expectedRemoved: 1 }),
      err => err?.code === 'CASE29_VERIFICATION' && /lastPeriodicRun/.test(err.message),
      'el fallo temporal de lastPeriodicRun futuro debe dispararse antes de evaluar otras equivalencias'
    );
  }

  // 3. Negativos de lastPeriodicRun no finito, no numérico, nulo o no creciente respecto a priorRun.
  const priorRun = fixture.before[verificationKey].lastPeriodicRun;
  for (const invalidRun of [NaN, Infinity, -Infinity, 0, -1, null, undefined, String(cycleNow), priorRun, priorRun - 1]) {
    const badRunAfter = structuredClone(validAfter);
    badRunAfter[verificationKey].lastPeriodicRun = invalidRun;
    const badInput = { before: fixture.before, after: badRunAfter, appended: fixture.appended, prefix, origin, now: cycleNow };
    const badReads = compareOrdinaryReplay(badInput, coreWithoutCompactor);
    assert.equal(validPeriodicRunStamp(fixture.before, badRunAfter, prefix, cycleNow), false, `debe rechazar lastPeriodicRun=${String(invalidRun)}`);
    assert.equal(verificationPreserved(fixture.before, badRunAfter, prefix, cycleNow, badReads.replay), false);
    assert.throws(
      () => verifyOrdinaryCycle(badInput, badReads, { requireReduction: true, expectedRemoved: 1 }),
      err => err?.code === 'CASE29_VERIFICATION'
    );
  }

  // 4. Una fecha futura en otro campo (calendar, calendarRefreshes o records) tampoco puede contaminar cycleNow y falla.
  const futureCal = structuredClone(validAfter);
  const futureTs = cycleNow + 10_000;
  futureCal[historyKey].changes.at(-2).value.t = futureTs;
  futureCal[verificationKey].calendar[month] = futureTs;
  const futureCalReplay = core.readState(futureCal, prefix, origin, cycleNow);
  assert.equal(backedCalendarStamp(futureCal, prefix, month, cycleNow, futureCalReplay), false);
  assert.equal(verificationPreserved(fixture.before, futureCal, prefix, cycleNow, futureCalReplay), false);

  const futureRef = structuredClone(validAfter);
  futureRef[verificationKey].calendarRefreshes = { [month]: futureTs };
  assert.equal(verificationPreserved(fixture.before, futureRef, prefix, cycleNow, validReads.replay), false);

  const futureRec = structuredClone(validAfter);
  futureRec[verificationKey].records['quiz:701'] = { t: futureTs, stateAt: futureTs, closedAt: null, observedAt: futureTs };
  assert.equal(verificationPreserved(fixture.before, futureRec, prefix, cycleNow, validReads.replay), false);
});

