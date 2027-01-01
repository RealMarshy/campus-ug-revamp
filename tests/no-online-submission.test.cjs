'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const origin = 'http://127.0.0.1:8765';
const now = Date.UTC(2026, 9, 28, 12, 0, 0);

test('clean() normaliza y conserva noOnlineSubmission válido en assign con y sin evaluationGrade', () => {
  const cleaned = C.clean({
    schema: 2,
    updated: now,
    months: {},
    auto: {
      'assign:10': { done: false, source: 'moodle', t: now - 1000, noOnlineSubmission: true },
      'assign:11': {
        done: false,
        source: 'moodle',
        t: now - 1000,
        noOnlineSubmission: true,
        evaluationGrade: '9,50 / 10,00'
      },
      // Campo ausente en datos antiguos sigue siendo assign normal.
      'assign:12': { done: false, source: 'moodle', t: now - 1000, assignAvailability: 'add_submission' }
    }
  }, origin, now);
  assert.equal(cleaned.auto['assign:10'].source, 'moodle');
  assert.equal(cleaned.auto['assign:10'].done, false);
  assert.equal(cleaned.auto['assign:10'].noOnlineSubmission, true);
  assert.equal(cleaned.auto['assign:10'].evaluationGrade, undefined);
  assert.equal(cleaned.auto['assign:10'].assignAvailability, undefined);

  assert.equal(cleaned.auto['assign:11'].source, 'moodle');
  assert.equal(cleaned.auto['assign:11'].done, false);
  assert.equal(cleaned.auto['assign:11'].noOnlineSubmission, true);
  assert.equal(cleaned.auto['assign:11'].evaluationGrade, '9,50 / 10,00');
  assert.equal(cleaned.auto['assign:11'].assignAvailability, undefined);

  assert.equal(cleaned.auto['assign:12'].source, 'moodle');
  assert.equal(cleaned.auto['assign:12'].assignAvailability, 'add_submission');
  assert.equal(C.explicitNegativeEvidence({ mod: 'assign', cmid: '12' }, cleaned.auto['assign:12']), true);

  // Idempotencia de clean().
  assert.deepEqual(C.clean(cleaned, origin, now), cleaned);
});

test('B5: clean() degrada combinaciones corruptas a done=false/source=unknown preservando calificaciones válidas independientes', () => {
  const cleaned = C.clean({
    schema: 2,
    updated: now,
    months: {},
    auto: {
      'assign:20': { done: false, source: 'moodle', t: now - 1000, noOnlineSubmission: 'yes' },
      'assign:21': { done: true, source: 'moodle', t: now - 1000, noOnlineSubmission: true },
      'assign:22': { done: false, source: 'moodle', t: now - 1000, noOnlineSubmission: null },
      'assign:23': { done: false, source: 'moodle', t: now - 1000, noOnlineSubmission: false },
      'assign:24': {
        done: false, source: 'moodle', t: now - 1000,
        noOnlineSubmission: true, assignAvailability: 'add_submission'
      },
      'assign:25': {
        done: false, source: 'moodle', t: now - 1000,
        noOnlineSubmission: true, assignAvailability: 'no_submission_option', evaluationGrade: '8,50 / 10,00'
      },
      'assign:26': {
        done: true, source: 'moodle', t: now - 1000,
        noOnlineSubmission: true, evaluationGrade: '7,00 / 10,00'
      },
      'quiz:27': { done: false, source: 'moodle', t: now - 1000, noOnlineSubmission: true },
      'feedback:28': { done: false, source: 'moodle', t: now - 1000, noOnlineSubmission: true },
      'forum:29': { done: true, t: now - 1000 } // histórico legítimo sin corrupción
    }
  }, origin, now);

  for (const key of ['assign:20', 'assign:21', 'assign:22', 'assign:23', 'assign:24', 'quiz:27', 'feedback:28']) {
    const [mod, cmid] = key.split(':');
    assert.deepEqual(cleaned.auto[key], { done: false, t: now - 1000, source: 'unknown' }, `falló degradación en ${key}`);
    assert.equal(C.explicitNegativeEvidence({ mod, cmid }, cleaned.auto[key]), false);
    assert.deepEqual(C.completion({ mod, cmid }, undefined, cleaned.auto[key]), { done: false, source: 'unknown' });
  }

  // Calificación válida independiente se preserva con estado degradado sin generar entrega ni evidencia negativa.
  assert.deepEqual(cleaned.auto['assign:25'], { done: false, t: now - 1000, source: 'unknown', evaluationGrade: '8,50 / 10,00' });
  assert.deepEqual(cleaned.auto['assign:26'], { done: false, t: now - 1000, source: 'unknown', evaluationGrade: '7,00 / 10,00' });
  assert.equal(C.explicitNegativeEvidence({ mod: 'assign', cmid: '25' }, cleaned.auto['assign:25']), false);
  assert.deepEqual(C.completion({ mod: 'assign', cmid: '26' }, undefined, cleaned.auto['assign:26']), { done: false, source: 'unknown' });

  // Datos históricos válidos no corruptos se preservan intactos.
  assert.deepEqual(cleaned.auto['forum:29'], { done: true, t: now - 1000, source: 'unknown' });
  assert.deepEqual(C.completion({ mod: 'forum', cmid: '29' }, undefined, cleaned.auto['forum:29']), { done: true, source: 'historical_unknown' });

  // Idempotencia estricta tras degradación.
  assert.deepEqual(C.clean(cleaned, origin, now), cleaned);
});

test('R2-03: clean(), readState() y explicitNegativeEvidence() rechazan available incompatible preservando quiz legítimo y notas independientes', () => {
  const prefix = 'ugr2:' + origin + ':42:';
  const cleaned = C.clean({
    schema: 2,
    updated: now,
    months: {},
    auto: {
      'assign:60': { done: false, source: 'moodle', t: now - 1000, noOnlineSubmission: true, available: true },
      'assign:61': { done: false, source: 'moodle', t: now - 1000, noOnlineSubmission: true, available: false },
      'assign:62': { done: false, source: 'moodle', t: now - 1000, noOnlineSubmission: true, available: null, evaluationGrade: '8,25 / 10,00' },
      'assign:63': { done: false, source: 'moodle', t: now - 1000, available: true },
      'assign:64': { done: false, source: 'moodle', t: now - 1000, noOnlineSubmission: true }, // control válido (available ausente)
      'quiz:65': { done: false, source: 'moodle', t: now - 1000, absence: 'quiz_no_attempts', available: true }, // control válido quiz
      'quiz:66': { done: false, source: 'moodle', t: now - 1000, absence: 'quiz_unavailable', available: true },
      'quiz:67': { done: false, source: 'moodle', t: now - 1000, available: true },
      'quiz:68': { done: false, source: 'moodle', t: now - 1000, absence: 'quiz_no_attempts', available: false }
    }
  }, origin, now);

  for (const key of ['assign:60', 'assign:61', 'assign:63', 'quiz:66', 'quiz:67', 'quiz:68']) {
    const [mod, cmid] = key.split(':');
    assert.deepEqual(cleaned.auto[key], { done: false, t: now - 1000, source: 'unknown' }, `falló R2-03 en ${key}`);
    assert.equal(C.explicitNegativeEvidence({ mod, cmid }, cleaned.auto[key]), false);
    assert.deepEqual(C.completion({ mod, cmid }, undefined, cleaned.auto[key]), { done: false, source: 'unknown' });
  }
  assert.deepEqual(cleaned.auto['assign:62'], { done: false, t: now - 1000, source: 'unknown', evaluationGrade: '8,25 / 10,00' });
  assert.equal(C.explicitNegativeEvidence({ mod: 'assign', cmid: '62' }, cleaned.auto['assign:62']), false);
  // Controles válidos intactos.
  assert.deepEqual(cleaned.auto['assign:64'], { done: false, t: now - 1000, source: 'moodle', noOnlineSubmission: true });
  assert.deepEqual(cleaned.auto['quiz:65'], { done: false, t: now - 1000, source: 'moodle', absence: 'quiz_no_attempts', available: true });
  assert.equal(C.explicitNegativeEvidence({ mod: 'quiz', cmid: '65' }, cleaned.auto['quiz:65']), true);
  // Llamada directa a explicitNegativeEvidence sin pasar por clean().
  assert.equal(C.explicitNegativeEvidence({ mod: 'assign', cmid: '63' }, { done: false, source: 'moodle', available: true }), false);
  assert.equal(C.explicitNegativeEvidence({ mod: 'quiz', cmid: '67' }, { done: false, source: 'moodle', available: true }), false);
  // Idempotencia.
  assert.deepEqual(C.clean(cleaned, origin, now), cleaned);

  // Reconstrucción desde cache.auto y history.changes conservando declaraciones manuales.
  const reconstructed = C.readState({
    [prefix + 'cache']: {
      schema: 2,
      updated: now,
      months: {},
      auto: {
        'assign:70': { done: false, source: 'moodle', t: now - 5000, noOnlineSubmission: true, available: true, evaluationGrade: '9 / 10' }
      }
    },
    [prefix + 'history']: {
      schema: 1,
      changes: [
        { type: 'auto', key: 'assign:71', value: { done: false, source: 'moodle', t: now - 2000, noOnlineSubmission: true, available: true } },
        { type: 'manual', key: 'assign:70', value: { participation: 'yes', done: true, t: now - 1000 } }
      ]
    }
  }, prefix, origin, now);
  assert.deepEqual(reconstructed.cache.auto['assign:70'], { done: false, t: now - 5000, source: 'unknown', evaluationGrade: '9 / 10' });
  assert.equal(reconstructed.manual['assign:70'], 'yes');
  assert.deepEqual(reconstructed.cache.auto['assign:71'], { done: false, t: now - 2000, source: 'unknown' });
});

test('explicitNegativeEvidence() excluye assign con noOnlineSubmission o campo presente corrupto', () => {
  const assignItem = { mod: 'assign', cmid: '30' };
  for (const auto of [
    { done: false, source: 'moodle', noOnlineSubmission: true },
    { done: false, source: 'moodle', noOnlineSubmission: true, evaluationGrade: '8 / 10' },
    { done: false, source: 'moodle', noOnlineSubmission: null },
    { done: false, source: 'moodle', noOnlineSubmission: 'yes' },
    { done: false, source: 'moodle', assignAvailability: 'edit_submission' }
  ]) {
    assert.equal(C.explicitNegativeEvidence(assignItem, auto), false);
  }
  // Tarea normal sin entrega (campo ausente) sigue siendo evidencia negativa explícita.
  assert.equal(
    C.explicitNegativeEvidence(assignItem, { done: false, source: 'moodle' }),
    true
  );
});

test('completion() con noOnlineSubmission preserva declaraciones manuales y no atribuye entrega por calificación', () => {
  const item = { mod: 'assign', cmid: '35' };
  const noOnline = { done: false, source: 'moodle', t: now - 1000, noOnlineSubmission: true };
  const noOnlineGraded = { ...noOnline, evaluationGrade: '10 / 10' };

  assert.deepEqual(C.completion(item, undefined, noOnline), { done: false, source: 'moodle' });
  assert.deepEqual(C.completion(item, undefined, noOnlineGraded), { done: false, source: 'moodle' });
  assert.deepEqual(C.completion(item, 'yes', noOnlineGraded), { done: true, source: 'manual' });
  assert.deepEqual(C.completion(item, 'no', noOnlineGraded), { done: false, source: 'manual' });
  assert.deepEqual(C.completion(item, true, noOnline), { done: true, source: 'manual' });
  assert.deepEqual(C.completion(item, false, noOnline), { done: false, source: 'manual' });
});

test('readState() reconstruye noOnlineSubmission, degrada corruptos en caché/historial y preserva declaraciones manuales', () => {
  const prefix = 'ugr2:' + origin + ':42:';
  const raw = {
    [prefix + 'cache']: {
      schema: 2,
      updated: now,
      months: {},
      auto: {
        'assign:40': { done: false, source: 'moodle', t: now - 5000, noOnlineSubmission: true },
        'assign:41': {
          done: false,
          source: 'moodle',
          t: now - 5000,
          noOnlineSubmission: true,
          evaluationGrade: '9 / 10'
        },
        'assign:43': { done: true, source: 'moodle', t: now - 5000, noOnlineSubmission: true }
      }
    },
    [prefix + 'history']: {
      schema: 1,
      changes: [
        {
          type: 'auto',
          key: 'assign:42',
          value: { done: false, source: 'moodle', t: now - 2000, noOnlineSubmission: true, evaluationGrade: '7,50 / 10,00' }
        },
        {
          type: 'auto',
          key: 'assign:44',
          value: { done: false, source: 'moodle', t: now - 2000, noOnlineSubmission: null }
        },
        { type: 'manual', key: 'assign:41', value: { participation: 'yes', done: true, t: now - 1000 } },
        { type: 'manual', key: 'assign:43', value: { participation: 'no', done: false, t: now - 1000 } }
      ]
    }
  };
  const state = C.readState(raw, prefix, origin, now);
  assert.equal(state.cache.auto['assign:40'].noOnlineSubmission, true);
  assert.equal(state.cache.auto['assign:41'].noOnlineSubmission, true);
  assert.equal(state.cache.auto['assign:41'].evaluationGrade, '9 / 10');
  assert.equal(state.manual['assign:41'], 'yes');
  assert.equal(state.cache.auto['assign:42'].noOnlineSubmission, true);
  assert.equal(state.cache.auto['assign:42'].evaluationGrade, '7,50 / 10,00');
  // Corruptos degradados preservando declaración manual independiente.
  assert.deepEqual(state.cache.auto['assign:43'], { done: false, t: now - 5000, source: 'unknown' });
  assert.equal(state.manual['assign:43'], 'no');
  assert.deepEqual(state.cache.auto['assign:44'], { done: false, t: now - 2000, source: 'unknown' });
  assert.equal(C.explicitNegativeEvidence({ mod: 'assign', cmid: '44' }, state.cache.auto['assign:44']), false);
});

test('P1d-A termPresentation() no cuenta tareas sin entrega online en desconocidas como overdueOutside ni urgent', () => {
  const cut = '2026-10-20';
  const pastDue = Math.floor(Date.UTC(2026, 9, 15, 23, 59, 0) / 1000);
  const rows = [
    {
      it: { id: '50', cmid: '50', mod: 'assign', name: 'Sin entrega online vencida', due: pastDue, courseId: 1 },
      b: 'desconocidas',
      awaitingConfirmation: false
    }
  ];
  const pendingRes = C.termPresentation(rows, ['pendientes'], { secondTermStart: cut, termFocus: 'p2' }, now);
  assert.equal(pendingRes.total, 0);
  assert.equal(pendingRes.overdueOutside ?? 0, 0);
  assert.equal(pendingRes.list.length, 0);

  const unknownRes = C.termPresentation(rows, ['desconocidas'], { secondTermStart: cut, termFocus: 'p2' }, now);
  assert.equal(unknownRes.total, 1);
  assert.equal(unknownRes.overdueOutside ?? 0, 0);
});
