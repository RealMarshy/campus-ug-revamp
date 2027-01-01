'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const origin = 'https://campus.example.test';
const now = Date.UTC(2026, 10, 26, 12, 0, 0);

function makeCatalog(entries) {
  return {
    schema: 1,
    items: Object.fromEntries(entries.map(e => {
      const mod = e.mod || 'assign';
      const cmid = String(e.cmid);
      const key = `${mod}:${cmid}`;
      return [key, {
        mod,
        cmid,
        url: e.url ?? `${origin}/mod/${mod}/view.php?id=${cmid}`,
        name: e.name ?? `Actividad ${cmid}`,
        courseId: e.courseConflict ? null : (e.courseId ?? 101),
        courseConfirmed: e.courseConflict ? false : Boolean(e.courseConfirmed),
        ...(e.courseConflict ? { courseConflict: true } : {}),
        source: 'jump',
        discoveredAt: e.discoveredAt ?? now - 2000,
        lastSeenAt: e.lastSeenAt ?? now - 1000
      }];
    }))
  };
}

test('projectDiscovered respeta precedencia calendario activo > retirado > catálogo sin mutar entrada', () => {
  const catalog = makeCatalog([
    { cmid: 10, mod: 'assign', courseId: 7, name: 'Activa en calendario' },
    { cmid: 11, mod: 'quiz', courseId: 7, name: 'Retirada en calendario' },
    { cmid: 12, mod: 'feedback', courseId: 7, name: 'Solo descubierta' }
  ]);
  const snapshot = JSON.stringify(catalog);
  const known = new Set(['assign:10', 'quiz:11']);
  const courseNames = new Map([[7, 'Ingeniería de Software']]);

  const res = C.projectDiscovered(catalog, { origin, knownCalendarKeys: known, courseNames, now });
  assert.equal(JSON.stringify(catalog), snapshot, 'No debe mutar el catálogo de entrada');
  assert.equal(res.status, 'ready');
  assert.equal(res.totalEligible, 1);
  assert.deepEqual(res.items, [{
    key: 'feedback:12',
    mod: 'feedback',
    cmid: '12',
    name: 'Solo descubierta',
    url: `${origin}/mod/feedback/view.php?id=12`,
    actionable: true,
    courseId: 7,
    courseName: 'Ingeniería de Software',
    courseConfirmed: false,
    courseConflict: false,
    verified: false,
    dueConfirmed: false
  }]);

  // Promoción posterior de feedback:12 al calendario la excluye inmediatamente sin borrarla del catálogo.
  known.add('feedback:12');
  const promoted = C.projectDiscovered(catalog, { origin, knownCalendarKeys: known, courseNames, now });
  assert.equal(promoted.totalEligible, 0);
  assert.deepEqual(promoted.items, []);
  assert.equal(Object.hasOwn(catalog.items, 'feedback:12'), true);
});

test('projectDiscovered aplica filtros de curso, tipo y fecha sin inventar vencimientos ni nombres de curso', () => {
  const catalog = makeCatalog([
    { cmid: 21, mod: 'assign', courseId: 7, name: 'Tarea C7' },
    { cmid: 22, mod: 'quiz', courseId: 8, name: 'Quiz C8' },
    { cmid: 23, mod: 'feedback', courseId: 9, name: 'Encuesta curso sin nombre' },
    { cmid: 24, mod: 'assign', courseConflict: true, name: 'Tarea en conflicto' }
  ]);
  const courseNames = new Map([[7, 'Redes'], [8, 'Sin curso']]);

  const all = C.projectDiscovered(catalog, { origin, courseNames, now });
  assert.equal(all.items.length, 4);
  assert.equal(all.items.find(i => i.key === 'assign:21').courseName, 'Redes');
  assert.equal(all.items.find(i => i.key === 'quiz:22').courseName, null, 'No usa "Sin curso" como nombre válido');
  assert.equal(all.items.find(i => i.key === 'feedback:23').courseName, null, 'No inventa nombre de curso desconocido');

  const conflictItem = all.items.find(i => i.key === 'assign:24');
  assert.equal(conflictItem.courseConflict, true);
  assert.equal(conflictItem.actionable, false);
  assert.equal(conflictItem.url, null, 'Conflicto de curso no habilita enlace accionable');
  assert.equal(conflictItem.courseName, null);

  // Filtro de curso específico excluye otros cursos y conflictos de curso.
  const onlyC7 = C.projectDiscovered(catalog, { origin, courseNames, course: '7', now });
  assert.deepEqual(onlyC7.items.map(i => i.key), ['assign:21']);

  // Filtro de tipos de actividad.
  const onlyQuiz = C.projectDiscovered(catalog, { origin, courseNames, activityTypes: ['quiz'], now });
  assert.deepEqual(onlyQuiz.items.map(i => i.key), ['quiz:22']);
  const onlyForum = C.projectDiscovered(catalog, { origin, courseNames, activityTypes: ['forum'], now });
  assert.deepEqual(onlyForum.items, []);
  assert.equal(onlyForum.totalEligible, 4);

  // Filtro de fecha activo: registros sin vencimiento confirmado NO se incluyen como si cumplieran el rango.
  const withPresetBounds = C.projectDiscovered(catalog, {
    origin,
    courseNames,
    dateBounds: C.dateBounds({ preset: 'next-week' }, new Date(now)),
    now
  });
  assert.deepEqual(withPresetBounds.items, []);
  assert.equal(withPresetBounds.totalEligible, 4);

  const withCustomBounds = C.projectDiscovered(catalog, {
    origin,
    courseNames,
    dateBounds: C.dateBounds({ from: '2026-11-01', to: '2026-12-31' }, new Date(now)),
    now
  });
  assert.deepEqual(withCustomBounds.items, []);
});

test('projectDiscovered maneja catálogo corrupto, futuro, sobredimensionado y títulos/URLs maliciosos en solo lectura', () => {
  // Esquema futuro
  const future = { schema: 5, items: { 'assign:1': { future: true } } };
  assert.deepEqual(C.projectDiscovered(future, { origin, now }), {
    items: [], totalEligible: 0, status: 'future_schema'
  });

  // Origen inválido
  assert.deepEqual(C.projectDiscovered(makeCatalog([{ cmid: 1 }]), { origin: 'javascript:alert(1)', now }), {
    items: [], totalEligible: 0, status: 'unavailable'
  });

  // Corrupción parcial + __proto__ + URL maliciosa + título con HTML
  const raw = JSON.parse(`{
    "schema": 1,
    "items": {
      "__proto__": { "polluted": true },
      "assign:31": {
        "mod": "assign", "cmid": "31", "url": "${origin}/mod/assign/view.php?id=31&forceview=1",
        "name": "<img src=x onerror=alert(1)> &lt;script&gt;",
        "courseId": 7, "courseConfirmed": false, "source": "jump",
        "discoveredAt": ${now - 1000}, "lastSeenAt": ${now}
      },
      "assign:32": {
        "mod": "assign", "cmid": "32", "url": "javascript:alert(1)",
        "name": "Mala URL", "courseId": 7, "courseConfirmed": false, "source": "jump",
        "discoveredAt": ${now - 1000}, "lastSeenAt": ${now}
      },
      "forum:33": {
        "mod": "forum", "cmid": "33", "url": "${origin}/mod/forum/view.php?id=33",
        "name": "Foro", "courseId": 7, "courseConfirmed": false, "source": "jump",
        "discoveredAt": ${now - 1000}, "lastSeenAt": ${now}
      }
    }
  }`);
  const projected = C.projectDiscovered(raw, { origin, now });
  assert.equal(projected.status, 'ready');
  assert.equal(projected.items.length, 1);
  assert.equal(projected.items[0].key, 'assign:31');
  assert.equal(projected.items[0].url, `${origin}/mod/assign/view.php?id=31`);
  assert.equal(projected.items[0].name, '<img src=x onerror=alert(1)> &lt;script&gt;');
  assert.equal(({}).polluted, undefined);

  // Sobredimensionado (301 entradas válidas): conserva todas en solo lectura con status over_limit
  const oversized = { schema: 1, items: {} };
  for (let i = 1; i <= 301; i++) {
    oversized.items[`assign:${i}`] = {
      mod: 'assign', cmid: String(i), url: `${origin}/mod/assign/view.php?id=${i}`,
      name: `Actividad ${i}`, courseId: 10 + Math.floor((i - 1) / 100),
      courseConfirmed: i === 301, source: 'jump',
      discoveredAt: now - 5000 + i, lastSeenAt: now - 1000
    };
  }
  const overRes = C.projectDiscovered(oversized, { origin, now });
  assert.equal(overRes.status, 'over_limit');
  assert.equal(overRes.totalEligible, 301);
  assert.equal(overRes.items.length, 301);
  assert.equal(overRes.items[0].key, 'assign:301', 'Confirmada conserva prioridad determinista');
  assert.equal(overRes.items[0].courseConfirmed, true);
});

test('projectDiscovered escala deterministamente en 50, 150 y 300 registros sin fechas ni verificación', () => {
  for (const size of [50, 150, 300]) {
    const entries = Array.from({ length: size }, (_, idx) => ({
      cmid: 1000 + idx,
      mod: ['assign', 'quiz', 'feedback'][idx % 3],
      courseId: 10 + Math.floor(idx / 100),
      name: `Actividad complementaria ${idx}`,
      discoveredAt: now - 10000 + idx,
      lastSeenAt: now - 500
    }));
    const catalog = makeCatalog(entries);
    const first = C.projectDiscovered(catalog, { origin, now });
    const second = C.projectDiscovered(catalog, { origin, now });
    assert.deepEqual(second, first);
    assert.equal(first.items.length, size);
    assert.equal(first.items.every(i => i.verified === false && i.dueConfirmed === false && i.actionable === true), true);
  }
});
