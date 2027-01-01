'use strict';

const origin = 'https://periodic.example.invalid';
const prefix = 'r2-fiction:';
const historyKey = prefix + 'history';
const verificationKey = prefix + 'verification';
const siblingKey = 'r2-fiction-neighbor:history';
const month = '2036-5';
const otherMonth = '2036-6';
const now = Date.UTC(2036, 4, 20, 12);
const due = Date.UTC(2036, 4, 20, 11) / 1000;
const initialAt = now - 5000;
const backupAt = now - 3000;
const renewedAt = now - 1000;
const neighboringAt = now - 4000;

function freezeTree(value) {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(freezeTree);
    Object.freeze(value);
  }
  return value;
}

function createCase29Fixture({ redundant = true } = {}) {
  const quiz = {
    id: '61', cmid: '701', mod: 'quiz', courseId: 2, course: 'Curso ficticio',
    name: 'Cuestionario ficticio', due, closeAt: due * 1000, synced: initialAt,
    url: origin + '/mod/quiz/view.php?id=701',
  };
  const forum = {
    id: '62', cmid: '702', mod: 'forum', courseId: 3, course: 'Otro curso ficticio',
    name: 'Foro ficticio', due, synced: neighboringAt, url: origin + '/mod/forum/view.php?id=702',
  };
  const emptyMembership = {
    type: 'month', key: month, value: { t: now - 7000, items: [], activeIds: [] },
  };
  const originalMonth = {
    type: 'month', key: month, value: { t: initialAt, items: [quiz], activeIds: ['61'] },
  };
  const other = {
    type: 'month', key: otherMonth, value: { t: neighboringAt, items: [forum], activeIds: ['62'] },
  };
  const manual = { type: 'manual', key: 'forum:702', value: { done: false, note: 'Dato sustantivo' } };
  const failureValue = { code: 'TIMEOUT', t: neighboringAt, retryAt: now + 1000, attempts: 2, details: {} };
  const failure = { type: 'failure', key: 'calendar:' + otherMonth, value: failureValue };
  const backup = { type: 'month', key: month, value: { t: backupAt, items: [] } };
  const update = {
    type: 'month', key: month,
    value: { t: renewedAt, items: [{ ...quiz, name: 'Cuestionario actualizado', synced: renewedAt }] },
  };
  const automatic = {
    type: 'auto', key: 'quiz:701', value: { done: true, source: 'moodle', t: renewedAt },
  };

  const prior = [emptyMembership, originalMonth, manual, other, failure, structuredClone(manual)];
  const before = {
    [historyKey]: { schema: 1, marker: 'fixture-ordinario', changes: redundant ? [...prior, backup] : prior },
    [verificationKey]: {
      schema: 1, records: {}, calendar: { [month]: redundant ? backupAt : initialAt, [otherMonth]: neighboringAt },
      lastPeriodicRun: initialAt,
    },
    [siblingKey]: { schema: 1, changes: [{ type: 'manual', key: 'forum:702', value: { done: true } }] },
  };
  const appended = [update, automatic];

  // The expected sequence is explicit. Empty membership and duplicate manual
  // rows are required. The optional second stamp has no independent facts.
  const expectedAfter = {
    [historyKey]: {
      schema: 1, marker: 'fixture-ordinario',
      changes: [emptyMembership, originalMonth, manual, other, failure, structuredClone(manual), update, automatic],
    },
    [verificationKey]: {
      schema: 1, records: {}, calendar: { [month]: renewedAt, [otherMonth]: neighboringAt }, lastPeriodicRun: now,
    },
    [siblingKey]: { schema: 1, changes: [{ type: 'manual', key: 'forum:702', value: { done: true } }] },
  };
  const expectedLogic = {
    time: renewedAt, neighboringTime: neighboringAt, activeIds: ['61'], neighboringActiveIds: ['62'],
    title: 'Cuestionario actualizado', closeAt: due * 1000,
    automatic: { 'quiz:701': { done: true, source: 'moodle', t: renewedAt } },
    manual: { 'forum:702': false }, failures: { ['calendar:' + otherMonth]: failureValue },
  };
  return freezeTree({
    prefix, origin, now, historyKey, verificationKey, siblingKey, month, otherMonth,
    before: structuredClone(before), appended: structuredClone(appended),
    expectedAfter: structuredClone(expectedAfter), expectedLogic: structuredClone(expectedLogic),
    expectedRemoved: redundant ? 1 : 0,
  });
}

module.exports = { createCase29Fixture };
