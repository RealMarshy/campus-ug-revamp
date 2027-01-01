'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const C = require('../core.js');
const { buildMoodleMonth } = require('./moodle-month-helper.cjs');

const RAW_CORE = readFileSync(join(__dirname, '..', 'core.js'), 'utf8');
const RAW_CONTENT = readFileSync(join(__dirname, '..', 'content.js'), 'utf8');
const GATE_MARKER = 'const CHOICE_ACADEMIC_RELEASE_ENABLED=false;';
const HOOK_MARKER = '  systemDark.addEventListener';

assert.ok(RAW_CONTENT.includes(GATE_MARKER), 'content.js debe mantener CHOICE_ACADEMIC_RELEASE_ENABLED=false en disco');
assert.ok(RAW_CONTENT.includes(HOOK_MARKER), 'content.js debe mantener el punto de anclaje del listener systemDark');

const DEFAULT_ORIGIN = 'https://campus.example.invalid';
const ALT_ORIGIN = 'https://campus-other.example.invalid';

function makeDeferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function makeFakeElement(tag) {
  const attrs = new Map();
  const listeners = new Map();
  const classes = new Set();
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    dataset: {},
    hidden: false,
    open: false,
    value: '',
    checked: false,
    disabled: false,
    tabIndex: 0,
    scrollTop: 0,
    childElementCount: 0,
    children: [],
    parentNode: null,
    parentElement: null,
    nextElementSibling: null,
    previousElementSibling: null,
    firstElementChild: null,
    isConnected: true,
    validity: { valid: true },
    style: { display: 'block', visibility: 'visible', setProperty() {}, removeProperty() {} },
    _text: '',
    _html: '',
    get textContent() { return this._text; },
    set textContent(v) { this._text = String(v ?? ''); },
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = String(v ?? ''); },
    classList: {
      add(...cs) { cs.forEach(c => classes.add(c)); },
      remove(...cs) { cs.forEach(c => classes.delete(c)); },
      toggle(c, force) {
        if (force === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); return classes.has(c); }
        if (force) classes.add(c); else classes.delete(c);
        return Boolean(force);
      },
      contains(c) { return classes.has(c); },
      [Symbol.iterator]() { return classes[Symbol.iterator](); }
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    hasAttribute(k) { return attrs.has(k); },
    toggleAttribute(k, force) {
      if (force === undefined) { if (attrs.has(k)) attrs.delete(k); else attrs.set(k, ''); return attrs.has(k); }
      if (force) attrs.set(k, ''); else attrs.delete(k);
      return Boolean(force);
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    dispatchEvent(ev) {
      for (const fn of [...(listeners.get(ev.type) || [])]) fn(ev);
    },
    querySelector(sel) {
      if (!this._qs) this._qs = new Map();
      if (!this._qs.has(sel)) this._qs.set(sel, makeFakeElement('div'));
      return this._qs.get(sel);
    },
    querySelectorAll() { return []; },
    closest() { return null; },
    matches() { return false; },
    append(...nodes) {
      for (const n of nodes) {
        if (n && typeof n === 'object') { n.parentNode = this; n.parentElement = this; }
        this.children.push(n);
      }
      this.childElementCount = this.children.length;
    },
    prepend(...nodes) { this.append(...nodes); },
    insertBefore() {},
    replaceWith() {},
    before() {},
    after() {},
    remove() {},
    focus() {},
    click() {},
    contains() { return false; },
    getClientRects() { return [{ width: 10, height: 10 }]; },
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  };
  if (tag === 'template') el.content = { firstElementChild: makeFakeElement('li') };
  return el;
}

function parseSyntheticHtml(html) {
  const text = String(html || '');
  const bodyTag = /<body\b([^>]*)>/i.exec(text)?.[1] || '';
  const bodyId = /\bid=["']([^"']+)["']/i.exec(bodyTag)?.[1] || '';
  const bodyClasses = (/\bclass=["']([^"']+)["']/i.exec(bodyTag)?.[1] || '').split(/\s+/).filter(Boolean);
  const scripts = [...text.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(m => ({ textContent: m[1] }));
  const hasLogin = /form#login|id=["']login["']|id=["']page-login-index["']|name=["']username["']/i.test(text) &&
    /type=["']password["']|id=["']page-login-index["']/i.test(text);
  const assignMatch = /<div\b[^>]*class=["'][^"']*(submissionstatus\w*)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(text);
  const assignStatusNode = assignMatch ? {
    nodeType: 1,
    className: assignMatch[1],
    textContent: assignMatch[2].replace(/<[^>]+>/g, '').trim(),
    classList: {
      contains: c => assignMatch[1].split(/\s+/).includes(c),
      [Symbol.iterator]: () => assignMatch[1].split(/\s+/)[Symbol.iterator]()
    },
    matches: sel => assignMatch[1].split(/\s+/).some(c => sel.includes('.' + c)),
    getAttribute: () => null,
    hasAttribute: () => false,
    closest: () => null,
    style: { display: 'block', visibility: 'visible' },
    parentElement: null
  } : null;

  const selectionNodes = [];
  for (const m of text.matchAll(/<div\b[^>]*\bid=["']yourselection["'][^>]*>([\s\S]*?)<\/div>/gi)) {
    const cleanText = m[1].replace(/<[^>]+>/g, '').trim();
    selectionNodes.push({
      nodeType: 1,
      id: 'yourselection',
      textContent: cleanText,
      innerText: cleanText,
      firstChild: { nodeType: 3, nodeValue: cleanText },
      closest: () => null,
      matches: s => s === '#yourselection' || s === '[id="yourselection"]',
      getAttribute: a => a === 'id' ? 'yourselection' : null,
      hasAttribute: a => a === 'id',
      style: { display: 'block', visibility: 'visible' },
      parentElement: null
    });
  }

  const forms = [];
  for (const m of text.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)) {
    const body = m[2];
    const inputs = [...body.matchAll(/<input\b([^>]*)>/gi)].map(im => {
      const attrs = im[1];
      const type = (/\btype=["']([^"']+)["']/i.exec(attrs)?.[1] || 'text').toLowerCase();
      const name = /\bname=["']([^"']+)["']/i.exec(attrs)?.[1] || '';
      const value = /\bvalue=["']([^"']+)["']/i.exec(attrs)?.[1] || '';
      const disabled = /\bdisabled\b/i.test(attrs);
      const checked = /\bchecked\b/i.test(attrs);
      return {
        nodeType: 1, tagName: 'INPUT', type, name, value, disabled, checked,
        closest: () => null, matches: () => false,
        getAttribute: a => a === 'type' ? type : a === 'name' ? name : a === 'value' ? value : null,
        hasAttribute: a => (a === 'disabled' && disabled) || (a === 'checked' && checked),
        style: { display: 'block', visibility: 'visible' }, parentElement: null
      };
    });
    const answers = inputs.filter(i => i.type === 'radio' || i.type === 'checkbox');
    const submits = inputs.filter(i => i.type === 'submit');
    const hasChoicesList = /<ul\b[^>]*class=["'][^"']*\bchoices\b[^"']*["']/i.test(body);
    const listNode = hasChoicesList ? {
      nodeType: 1, tagName: 'UL', className: 'choices',
      closest: () => null, style: { display: 'block', visibility: 'visible' }, parentElement: null
    } : null;
    forms.push({
      nodeType: 1, tagName: 'FORM', elements: inputs,
      closest: () => null, matches: s => s === 'form',
      getAttribute: () => null, hasAttribute: () => false,
      querySelector: sel => sel === 'ul.choices' ? listNode : null,
      querySelectorAll: sel => {
        if (sel.includes('ul.choices')) return hasChoicesList ? answers : [];
        if (sel.includes('submit')) return submits;
        return [];
      },
      style: { display: 'block', visibility: 'visible' }, parentElement: null
    });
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
    contains: n => n === assignStatusNode || selectionNodes.includes(n) || forms.includes(n),
    querySelector: sel => (sel === '#yourselection' || sel === '[id="yourselection"]') ? (selectionNodes[0] ?? null) : null,
    querySelectorAll: sel => {
      if (sel === '#yourselection' || sel === '[id="yourselection"]') return selectionNodes;
      if (sel === 'form') return forms;
      if (sel.includes('.submissionstatussubmitted') && assignStatusNode) return [assignStatusNode];
      return [];
    }
  };
  for (const n of [...selectionNodes, ...forms]) n.parentElement = mainNode;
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
      if (sel.includes('form#login') || sel.includes('input[type="password"]')) return hasLogin ? {} : null;
      if (sel.includes('#region-main') || sel.includes('main')) return mainNode;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === 'script:not([src])') return scripts;
      if (sel === '#region-main' || sel === 'main, [role="main"]') return [mainNode];
      if (sel.includes('.submissionstatussubmitted') && assignStatusNode) return [assignStatusNode];
      return [];
    }
  };
}

/**
 * Shared origin-scoped Web Locks coordinator for Node synthetic tests.
 * Models exclusive/shared mutual exclusion, FIFO queue, ifAvailable, AbortSignal, and query().
 * NOTE: This is a faithful Node model of lock queuing, NOT a test of Chromium's native Web Locks engine.
 */
function createLockManager() {
  const byOrigin = new Map();
  function forOrigin(origin) {
    if (!byOrigin.has(origin)) {
      const held = new Set(); // { name, mode, owner }
      const queues = new Map(); // name -> Array<req>
      const history = [];

      function canGrant(name, mode) {
        const active = [...held].filter(h => h.name === name);
        if (active.length === 0) return true;
        if (mode === 'shared') return active.every(h => h.mode === 'shared');
        return false;
      }

      function pump(name) {
        const q = queues.get(name);
        if (!q || !q.length) return;
        while (q.length) {
          const next = q[0];
          if (next.aborted) { q.shift(); continue; }
          if (!canGrant(name, next.mode)) break;
          q.shift();
          next.grant();
          if (next.mode === 'exclusive') break;
        }
        if (!q.length) queues.delete(name);
      }

      const apiForOwner = owner => ({
        request(name, optsOrFn, maybeFn) {
          const fn = typeof optsOrFn === 'function' ? optsOrFn : maybeFn;
          const opts = typeof optsOrFn === 'object' && optsOrFn ? optsOrFn : {};
          const mode = opts.mode || 'exclusive';
          const signal = opts.signal;
          const ifAvailable = Boolean(opts.ifAvailable);

          if (signal?.aborted) return Promise.reject(Object.assign(new Error('AbortError'), { name: 'AbortError' }));

          return new Promise((resolve, reject) => {
            const req = {
              name, mode, owner, aborted: false,
              grant() {
                if (signal) signal.removeEventListener('abort', onAbort);
                const token = { name, mode, owner };
                held.add(token);
                history.push({ event: 'acquire', name, mode, owner });
                Promise.resolve().then(() => fn(token)).then(
                  val => {
                    held.delete(token);
                    history.push({ event: 'release', name, mode, owner });
                    pump(name);
                    resolve(val);
                  },
                  err => {
                    held.delete(token);
                    history.push({ event: 'release', name, mode, owner });
                    pump(name);
                    reject(err);
                  }
                );
              }
            };
            const onAbort = () => {
              req.aborted = true;
              const q = queues.get(name);
              if (q) {
                const idx = q.indexOf(req);
                if (idx >= 0) q.splice(idx, 1);
              }
              reject(Object.assign(new Error('AbortError'), { name: 'AbortError' }));
            };

            const q = queues.get(name) || [];
            if (q.length === 0 && canGrant(name, mode)) {
              req.grant();
              return;
            }
            if (ifAvailable) {
              history.push({ event: 'unavailable', name, mode, owner });
              Promise.resolve().then(() => fn(null)).then(resolve, reject);
              return;
            }
            if (signal) signal.addEventListener('abort', onAbort, { once: true });
            q.push(req);
            queues.set(name, q);
          });
        },
        async query() {
          const pending = [];
          for (const q of queues.values()) {
            for (const r of q) if (!r.aborted) pending.push({ name: r.name, mode: r.mode });
          }
          return {
            held: [...held].map(h => ({ name: h.name, mode: h.mode })),
            pending
          };
        }
      });

      byOrigin.set(origin, { apiForOwner, held, queues, history });
    }
    return byOrigin.get(origin);
  }
  return { forOrigin };
}

/**
 * Shared chrome.storage.local model with per-tab listeners, deep-clone isolation,
 * JSON serialization semantics, controllable delivery/delay/reordering/duplication,
 * and uncoordinated external write injection.
 */
function createSharedStorage(initial = {}, { abortOnListenerError = false, dispatchLog = null } = {}) {
  const map = new Map();
  for (const [k, v] of Object.entries(initial)) {
    map.set(k, JSON.parse(JSON.stringify(v)));
  }
  const tabListeners = new Map(); // tabId -> Map<callback registrado, callback de entrega>
  const opLog = [];
  const writeOpByChanges = dispatchLog ? new WeakMap() : null;
  const dispatchByPayload = dispatchLog ? new WeakMap() : null;

  function cloneChanges(changes) {
    const out = {};
    for (const [k, ch] of Object.entries(changes)) {
      const entry = {};
      if (Object.hasOwn(ch, 'oldValue') && ch.oldValue !== undefined) entry.oldValue = structuredClone(ch.oldValue);
      if (Object.hasOwn(ch, 'newValue') && ch.newValue !== undefined) entry.newValue = structuredClone(ch.newValue);
      out[k] = entry;
    }
    return out;
  }

  function deliverChanges(changes, { area = 'local', targetTabs = null } = {}) {
    if (!changes || !Object.keys(changes).length) return [];
    const dispatch = dispatchLog && {
      writeOpIndex: writeOpByChanges.get(changes),
      area,
      targetTabs: targetTabs ? [...targetTabs] : null,
      changes: cloneChanges(changes)
    };
    if (dispatch) dispatchLog.push(dispatch);
    const errors = [];
    for (const [tabId, listeners] of tabListeners.entries()) {
      if (targetTabs && !targetTabs.includes(tabId)) continue;
      for (const fn of [...listeners.values()]) {
        try {
          const payload = cloneChanges(changes);
          dispatchByPayload?.set(payload, dispatch);
          fn(payload, area);
        } catch (err) {
          errors.push({ tabId, error: err });
          if (abortOnListenerError) return errors;
        }
      }
    }
    return errors;
  }

  async function rawGetKeys() {
    return [...map.keys()];
  }

  async function rawGet(keys) {
    let list;
    if (keys === null || keys === undefined) list = [...map.keys()];
    else if (typeof keys === 'string') list = [keys];
    else if (Array.isArray(keys)) list = keys;
    else list = Object.keys(keys);
    const out = {};
    for (const k of list) {
      if (map.has(k)) out[k] = structuredClone(map.get(k));
    }
    return out;
  }

  async function rawSet(values) {
    const changes = {};
    for (const [k, v] of Object.entries(values)) {
      if (v === undefined) continue;
      const hadOld = map.has(k);
      const oldValue = hadOld ? structuredClone(map.get(k)) : undefined;
      const normalized = JSON.parse(JSON.stringify(v));
      map.set(k, normalized);
      changes[k] = hadOld
        ? { oldValue, newValue: structuredClone(normalized) }
        : { newValue: structuredClone(normalized) };
    }
    return changes;
  }

  async function rawRemove(keys) {
    const list = Array.isArray(keys) ? keys : [keys];
    const changes = {};
    for (const k of list) {
      if (!map.has(k)) continue;
      const oldValue = structuredClone(map.get(k));
      map.delete(k);
      changes[k] = { oldValue };
    }
    return changes;
  }

  async function externalWrite(values, { emit = true, targetTabs = null } = {}) {
    const opIndex = opLog.length;
    opLog.push({ tabId: 'external', op: 'set', keys: Object.keys(values) });
    const changes = await rawSet(values);
    writeOpByChanges?.set(changes, opIndex);
    if (emit && Object.keys(changes).length) deliverChanges(changes, { targetTabs });
    return changes;
  }

  async function externalRemove(keys, { emit = true, targetTabs = null } = {}) {
    const list = Array.isArray(keys) ? keys : [keys];
    opLog.push({ tabId: 'external', op: 'remove', keys: list });
    const changes = await rawRemove(list);
    if (emit && Object.keys(changes).length) deliverChanges(changes, { targetTabs });
    return changes;
  }

  function forTab(tabId, hooks = {}) {
    if (!tabListeners.has(tabId)) tabListeners.set(tabId, new Map());
    const listeners = tabListeners.get(tabId);
    return {
      local: {
        async getKeys() {
          opLog.push({ tabId, op: 'getKeys' });
          if (hooks.beforeGetKeys) await hooks.beforeGetKeys();
          const keys = await rawGetKeys();
          if (hooks.afterGetKeys) await hooks.afterGetKeys(keys);
          return keys;
        },
        async get(keys) {
          opLog.push({ tabId, op: 'get', keys: Array.isArray(keys) ? [...keys] : keys });
          if (hooks.beforeGet) await hooks.beforeGet(keys);
          const data = await rawGet(keys);
          if (hooks.afterGet) await hooks.afterGet(keys, data);
          return data;
        },
        async set(values) {
          opLog.push({ tabId, op: 'set', keys: Object.keys(values) });
          if (hooks.beforeSet) {
            const res = await hooks.beforeSet(values, { rawSet, deliverChanges });
            if (res === 'handled') return;
          }
          const changes = await rawSet(values);
          if (hooks.onSetChanges) {
            await hooks.onSetChanges(values, changes, (ch = changes, opts) => deliverChanges(ch, opts));
          } else if (Object.keys(changes).length) {
            deliverChanges(changes);
          }
        },
        async remove(keys) {
          const list = Array.isArray(keys) ? keys : [keys];
          opLog.push({ tabId, op: 'remove', keys: list });
          if (hooks.beforeRemove) await hooks.beforeRemove(list);
          const changes = await rawRemove(list);
          if (hooks.onRemoveChanges) {
            await hooks.onRemoveChanges(list, changes, (ch = changes, opts) => deliverChanges(ch, opts));
          } else if (Object.keys(changes).length) {
            deliverChanges(changes);
          }
        }
      },
      onChanged: {
        addListener(fn) {
          if (listeners.has(fn)) return;
          if (!hooks.onChangedCalls) {
            listeners.set(fn, fn);
            return;
          }
          // La fachada de la extensión registra la llamada en su propio límite de recepción.
          listeners.set(fn, (changes, area) => {
            hooks.onChangedCalls.push({
              listener: fn,
              tabId,
              dispatch: dispatchByPayload?.get(changes),
              area,
              changes: structuredClone(changes)
            });
            return fn(changes, area);
          });
        },
        removeListener(fn) { listeners.delete(fn); }
      }
    };
  }

  return {
    map,
    opLog,
    rawGet,
    rawSet,
    rawRemove,
    deliverChanges,
    externalWrite,
    externalRemove,
    forTab
  };
}

function createClock(startMs = Date.UTC(2026, 10, 20, 15, 0, 0)) {
  let wallMs = startMs;
  let monoMs = 1000;
  return {
    get wallMs() { return wallMs; },
    get monoMs() { return monoMs; },
    setWall(ms) { wallMs = ms; },
    setMono(ms) { monoMs = ms; },
    advance(ms) { wallMs += ms; monoMs += ms; },
    advanceMonoOnly(ms) { monoMs += ms; }
  };
}

function createTabContext({
  tabId = 'tabA',
  origin = DEFAULT_ORIGIN,
  userId = '42',
  sesskey = 'fixtureSesskey',
  releaseEnabled = false,
  sharedStorage,
  lockManager,
  clock,
  storageHooks = {},
  onMy = null,
  onCalendar = null,
  onActivity = null,
  mutateContent = null
}) {
  let currentUserId = userId;
  let currentSesskey = sesskey;
  const httpLog = [];
  const windowListeners = new Map();
  const documentListeners = new Map();
  const timers = new Set();

  const regionMain = makeFakeElement('main');
  const rootDocument = {
    hidden: false,
    referrer: '',
    activeElement: null,
    documentElement: makeFakeElement('html'),
    head: makeFakeElement('head'),
    body: makeFakeElement('body'),
    getElementById(id) { return id === 'ugr-panel' ? null : id === 'region-main' ? regionMain : null; },
    createElement(tag) { return makeFakeElement(tag); },
    querySelector(sel) {
      if (sel.includes('#region-main') || sel === 'main') return regionMain;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === 'script:not([src])') {
        if (currentUserId === null) return [{ textContent: '{}' }];
        return [{ textContent: JSON.stringify({ userId: currentUserId, sesskey: currentSesskey }) }];
      }
      return [];
    },
    addEventListener(type, fn) {
      if (!documentListeners.has(type)) documentListeners.set(type, new Set());
      documentListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { documentListeners.get(type)?.delete(fn); }
  };

  const makeResponse = ({ status = 200, url, body = '', headers = {}, redirected = false, type = 'basic' }) => ({
    ok: status >= 200 && status < 300,
    status,
    type,
    redirected,
    url,
    headers: { get: name => headers[name] ?? headers[name.toLowerCase()] ?? null },
    text: async () => body
  });

  async function fakeFetch(url, options = {}) {
    const parsed = new URL(url);
    const method = options.method || 'GET';
    httpLog.push({ tabId, method, path: parsed.pathname + parsed.search });
    if (options.signal?.aborted) {
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    }
    if (parsed.pathname === '/my/' && method === 'GET') {
      if (onMy) {
        const custom = await onMy({ url, options, tabId, currentUserId });
        if (custom) return makeResponse({ url, ...custom });
      }
      if (currentUserId === null) {
        return makeResponse({ url, body: '<body id="page-login-index"><form id="login"><input name="username"><input type="password"></form></body>' });
      }
      return makeResponse({
        url,
        body: `<html><body><script>{"userId":${currentUserId},"sesskey":"${currentSesskey}"}</script><main id="region-main"></main></body></html>`
      });
    }
    if (parsed.pathname === '/lib/ajax/service.php' && method === 'POST') {
      const call = JSON.parse(options.body)[0];
      const resp = onCalendar ? await onCalendar(call.args, { options, tabId, currentUserId }) : null;
      if (resp?.status && resp.status !== 200) return makeResponse({ url, ...resp });
      const data = resp?.data ?? buildMoodleMonth(call.args.year, call.args.month, resp?.events ?? []);
      return makeResponse({ url, body: JSON.stringify([{ data }]) });
    }
    const act = /^\/mod\/(assign|quiz|feedback|choice)\/view\.php$/.exec(parsed.pathname);
    if (act && method === 'GET') {
      const mod = act[1], cmid = parsed.searchParams.get('id');
      const custom = onActivity ? await onActivity({ mod, cmid, key: `${mod}:${cmid}`, url, options, tabId, currentUserId }) : null;
      if (custom?.status && custom.status !== 200) return makeResponse({ url, ...custom });
      const courseId = custom?.courseId ?? 7;
      const uid = custom?.userId ?? currentUserId;
      const body = custom?.body ?? (mod === 'choice'
        ? `<body id="page-mod-choice-view" class="cmid-${cmid} cm-type-choice course-${courseId}"><script>{"userId":${uid}}</script><main id="region-main"><div id="yourselection">Su elección: A</div></main></body>`
        : `<body id="page-mod-${mod}-view" class="cmid-${cmid} cm-type-${mod} course-${courseId}"><script>{"userId":${uid}}</script><main id="region-main"><div class="submissionstatussubmitted">Enviado para calificar</div></main></body>`);
      return makeResponse({ url, body });
    }
    throw new Error(`Unexpected synthetic fetch URL in ${tabId}: ${url}`);
  }

  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [clock.wallMs])); }
    static now() { return clock.wallMs; }
  }

  const originLocks = lockManager.forOrigin(origin);
  const tabStorage = sharedStorage.forTab(tabId, storageHooks);

  const sandbox = {
    URL,
    Intl,
    AbortController,
    structuredClone,
    Date: FakeDate,
    location: { origin, reload() {} },
    document: rootDocument,
    window: {
      confirm: () => true,
      addEventListener(type, fn) {
        if (!windowListeners.has(type)) windowListeners.set(type, []);
        windowListeners.get(type).push(fn);
      },
      getSelection: () => ({ removeAllRanges() {}, addRange() {} })
    },
    navigator: {
      locks: originLocks.apiForOwner(tabId),
      clipboard: { writeText: async () => {} }
    },
    performance: {
      get timeOrigin() { return clock.wallMs - clock.monoMs; },
      now() { return clock.monoMs; },
      getEntriesByType() { return []; }
    },
    chrome: {
      runtime: { getManifest: () => ({ version: '2.6.0' }) },
      storage: tabStorage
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
  sandbox.self = sandbox;

  assert.equal(releaseEnabled, false);
  let contentSrc = RAW_CONTENT;
  if (mutateContent) contentSrc = mutateContent(contentSrc);

  assert.ok(contentSrc.includes(GATE_MARKER));
  const injectedHooks =
    '  globalThis.__s2Hooks={' +
    'panel,ui,discoveredNodes,navigator,manualNotices:()=>[ui(".ugr-error").textContent,ui("[data-minimal-warning]").textContent],' +
    'load,readCache,append,changeManual,persistAcademicChoicePause,readFreshChoicePause,verifyAcademicChoice,verifyDiscoveredActivity,' +
    'reconcileStorage,runPeriodic,schedulePeriodic,stop,sessionIsCurrent,choiceContextVersion,' +
    'canonicalStorageValue,canonicalStorageJSON,sameChoiceState,createOwnStorageWriteTracker,ownStorageWrites,' +
    'cancelAll:()=>{if(runningMode==="all"&&!cancelled&&!stopped){cancelled=true;cancelSerial++;waitingLock?.abort();controllers.forEach(c=>c.abort());}},' +
    'getState:()=>({stopped,running:Boolean(running),runningMode,cancelled,periodicInterrupted,lastRun,lastPeriodicResult,lastPeriodicRun,' +
    'lastRefreshBatchAt,exhaustiveAt,refreshSessionAt,sessionFailedAt,sessionFailureStreak,visitCleanup,' +
    'academicInvalidated,academicApplied,choiceAcademicInvalidated,choiceAcademicApplied,discoveredInvalidated,discoveredApplied,' +
    'discoveredEvidenceInvalidated,discoveredEvidenceViewInvalidated,discoveredEvidenceApplied,reconcileAttempts,' +
    'persistedHistoryJSON,persistedVerificationJSON,persistedChoiceJSON,persistedDiscoveredEvidenceJSON,' +
    'choiceAcademicState,choiceAcademicCalendar,discoveredCatalog,discoveredSummary,discoveredChoiceSummary:computeDiscoveredChoiceSummary(Date.now()),discoveredEvidence,' +
    'discoveredPause,choiceAcademicPause,discoveredUiStateSize:discoveredUiState.size,' +
    'cache,failures,history,stamps,calendarTimes,calendarRefreshes,visitHints,auto:state.store.auto,manual:state.store.manual,items:state.items,' +
    'retiredModules:[...retiredModules].sort(),plainTitles:Object.fromEntries([...plainTitles.entries()].sort((a,b)=>a[0].localeCompare(b[0]))),' +
    'progress:state.progress,error:state.error,prefix,lockName})' +
    '};\n';
  contentSrc = contentSrc.replace(HOOK_MARKER, injectedHooks + HOOK_MARKER);

  runInNewContext(RAW_CORE, sandbox, { filename: `core.${tabId}.js` });
  assert.equal(contentSrc.includes('CHOICE_ACADEMIC_RELEASE_ENABLED=true'),false);
  runInNewContext(contentSrc, sandbox, { filename: `content.${tabId}.js` });

  const scopePrefix = `ugr2:${origin}:${userId}:`;
  const keys = {
    history: scopePrefix + 'history',
    verification: scopePrefix + 'verification',
    choiceState: scopePrefix + 'choiceState',
    discovered: scopePrefix + 'discovered',
    discoveredEvidence: scopePrefix + 'discoveredEvidence',
    visits: scopePrefix + 'visits',
    presentation: scopePrefix + 'presentation'
  };

  async function waitIdle(maxTicks = 120) {
    for (let i = 0; i < maxTicks; i++) {
      await new Promise(r => setImmediate(r));
      const st = sandbox.__s2Hooks.getState();
      if (st.stopped || (!st.running && st.lastRun?.durationMs !== undefined)) break;
    }
    await new Promise(r => setImmediate(r));
  }

  function cleanup() {
    for (const fn of windowListeners.get('pagehide') || []) fn();
    for (const id of timers) { clearTimeout(id); clearInterval(id); }
    timers.clear();
  }

  return {
    tabId,
    origin,
    scopePrefix,
    keys,
    httpLog,
    setUserId(nextId) { currentUserId = nextId; },
    setHidden(hidden) {
      rootDocument.hidden = Boolean(hidden);
      for (const fn of [...(documentListeners.get('visibilitychange') || [])]) fn();
    },
    hooks: () => sandbox.__s2Hooks,
    waitIdle,
    cleanup
  };
}

function seedAccountStorage({
  origin = DEFAULT_ORIGIN,
  userId = '42',
  now = Date.UTC(2026, 10, 20, 15, 0, 0),
  autoRefreshMinutes = 0,
  academicEnabled = true,
  autoVerifyEnabled = true,
  withCachedAssign = true,
  missingTargetChoiceMonth = true,
  withChoice7701 = false,
  withChoice7702 = false
} = {}) {
  const scopePrefix = `ugr2:${origin}:${userId}:`;
  const months = C.calendarMonths(now);
  const target = months.find(m => !m.historical);
  const other = months.find(m => !m.historical && m.key !== target.key);
  const stamp = now - 120_000;
  const dueSec = Math.floor((now + 86400e3) / 1000);
  const choiceCloseSec = Math.floor((now + 7200e3) / 1000);

  const assign55 = {
    id: 55, modulename: 'assign', eventtype: 'due', name: 'Tarea 55',
    url: `${origin}/mod/assign/view.php?id=55`, timesort: dueSec, timestart: dueSec,
    course: { id: 7, fullname: 'Curso sintético' }
  };
  const assign56 = {
    id: 56, modulename: 'assign', eventtype: 'due', name: 'Tarea 56',
    url: `${origin}/mod/assign/view.php?id=56`, timesort: dueSec, timestart: dueSec,
    course: { id: 7, fullname: 'Curso sintético' }
  };
  const forum60 = {
    id: 60, modulename: 'forum', eventtype: 'due', name: 'Foro 60',
    url: `${origin}/mod/forum/view.php?id=60`, timesort: dueSec, timestart: dueSec,
    course: { id: 7, fullname: 'Curso sintético' }
  };
  const choice8991 = {
    id: 89910, instance: 8991, modulename: 'choice', component: 'mod_choice',
    eventtype: 'close', visible: 1, activityname: 'Consulta 8991',
    name: 'Consulta 8991 cierra', timestart: choiceCloseSec, timesort: choiceCloseSec,
    url: `${origin}/mod/choice/view.php?id=8991`, course: { id: 7, fullnamedisplay: 'Curso sintético' }
  };
  const choice7701 = {
    id: 77010, instance: 7701, modulename: 'choice', component: 'mod_choice',
    eventtype: 'close', visible: 1, activityname: 'Consulta 7701',
    name: 'Consulta 7701 cierra', timestart: choiceCloseSec, timesort: choiceCloseSec,
    url: `${origin}/mod/choice/view.php?id=7701`, course: { id: 7, fullnamedisplay: 'Curso sintético' }
  };
  const choice7702 = {
    id: 77020, instance: 7702, modulename: 'choice', component: 'mod_choice',
    eventtype: 'close', visible: 1, activityname: 'Consulta 7702',
    name: 'Consulta 7702 cierra', timestart: choiceCloseSec, timesort: choiceCloseSec,
    url: `${origin}/mod/choice/view.php?id=7702`, course: { id: 7, fullnamedisplay: 'Curso sintético' }
  };

  const historyChanges = months.map(m => ({
    type: 'month',
    key: m.key,
    value: {
      t: stamp,
      items: m.key === target.key
        ? [{ ...C.item(assign55, origin), synced: stamp }, { ...C.item(forum60, origin), synced: stamp }]
        : [],
      activeIds: m.key === target.key ? ['55', '60'] : []
    }
  }));
  const records = {};
  if (withCachedAssign) {
    historyChanges.push({ type: 'auto', key: 'assign:55', value: { done: false, source: 'moodle', t: stamp } });
    records['assign:55'] = { t: stamp, stateAt: stamp, closedAt: null, observedAt: stamp };
  }

  let choiceState = {
    ...C.emptyChoiceAcademicState(),
    policy: { academicEnabled, autoVerifyEnabled }
  };
  for (const m of months) {
    if (missingTargetChoiceMonth && m.key === target.key) continue;
    choiceState.months[m.key] = {
      t: stamp, coverage: 'empty', ordinaryRefAt: stamp, completeAt: stamp,
      lastAttemptAt: stamp, events: [], activeEventIds: []
    };
  }
  const otherEvents = [];
  if (withChoice7701) otherEvents.push(choice7701);
  if (withChoice7702) otherEvents.push(choice7702);
  if (otherEvents.length) {
    choiceState = C.mergeChoiceCalendarMonth(choiceState, other.key, otherEvents, {
      origin, userId, now: stamp, syncedAt: stamp, ordinaryRefAt: stamp,
      activeMonthKeys: months.map(m => m.key), dispatched: true
    }).state;
  }

  const initialStorage = {
    [scopePrefix + 'presentation']: { schema: 1, autoRefreshMinutes, mode: 'tabs' },
    [scopePrefix + 'history']: { schema: 1, changes: historyChanges },
    [scopePrefix + 'verification']: {
      schema: 1,
      records,
      calendar: Object.fromEntries(months.map(m => [m.key, stamp])),
      calendarRefreshes: Object.fromEntries(months.filter(m => !m.historical).map(m => [m.key, stamp]))
    },
    [scopePrefix + 'choiceState']: choiceState
  };

  return {
    scopePrefix, months, target, other, stamp,
    assign55, assign56, forum60, choice8991, choice7701, choice7702,
    initialStorage
  };
}
test('A10 OFF sin ámbitos automáticos', async()=>{
  // A10 estático: verificar que openScope() solo se invoca en synchronize(), llamado solo dentro de lockName.
  const openScopeCalls = RAW_CONTENT.match(/\.openScope\(/g) || [];
  assert.equal(openScopeCalls.length, 1, 'A10: openScope() debe tener un único llamador en producción');
  const syncCalls = RAW_CONTENT.match(/(?<!function )\bsynchronize\(/g) || [];
  assert.equal(syncCalls.length, 1, 'A10: synchronize() debe tener un único llamador en producción (bajo lockName en load())');

  // A10 OFF: con compuerta OFF de producción, openScope() jamás se invoca.
  {
    const clock = createClock();
    const fx = seedAccountStorage({ now: clock.wallMs });
    const storage = createSharedStorage(fx.initialStorage);
    const locks = createLockManager();
    const tab = createTabContext({ tabId: 'offTab', releaseEnabled: false, sharedStorage: storage, lockManager: locks, clock });
    let opens = 0;
    try {
      const orig = tab.hooks().ownStorageWrites.openScope;
      tab.hooks().ownStorageWrites.openScope = function(...args) { opens++; return orig.apply(this, args); };
      await tab.waitIdle();
      clock.advance(1000);
      await tab.hooks().load('refresh');
      assert.equal(opens, 0, 'A10: con compuerta OFF, openScope() no se invoca nunca');
    } finally {
      tab.cleanup();
    }
  }
});
test('B01-04 y B09-12 directamente sobre la función de producción',async()=>{
  const clock = createClock();
  const fx = seedAccountStorage({ now: clock.wallMs });
  const storage = createSharedStorage(fx.initialStorage);
  const locks = createLockManager();
  const tab = createTabContext({ tabId: 'ttlTab', releaseEnabled: false, sharedStorage: storage, lockManager: locks, clock });
  try {
    await tab.waitIdle();
    const { createOwnStorageWriteTracker, canonicalStorageJSON } = tab.hooks();
    const j = v => canonicalStorageJSON(v);
    const kH = tab.keys.history, kV = tab.keys.verification, kC = tab.keys.choiceState;

    // B01: observe y confirm a 9.999 ms -> aceptado.
    {
      let t = 5000;
      const tr = createOwnStorageWriteTracker(canonicalStorageJSON, () => t);
      const sc = tr.openScope();
      const tok = sc.expect(kH, j({ v: 1 }), j({ v: 2 }));
      sc.written(tok);
      t = 5000 + 9_999;
      assert.equal(tr.classify({ [kH]: { oldValue: { v: 1 }, newValue: { v: 2 } } }, [kH]).has(kH), true, 'B01: 9.999 ms debe aceptarse en observe');
      assert.equal(sc.confirm({ [kH]: { v: 2 } }, { [kH]: j({ v: 2 }) }), true, 'B01: 9.999 ms debe confirmarse');
      sc.close();
    }

    // B02: exactamente a 10.000 ms -> expirado en observe y confirm.
    {
      let t = 5000;
      const tr = createOwnStorageWriteTracker(canonicalStorageJSON, () => t);
      const sc = tr.openScope();
      const tokObs = sc.expect(kH, j({ v: 1 }), j({ v: 2 }));
      const tokConf = sc.expect(kV, j({ v: 1 }), j({ v: 2 }));
      sc.written(tokObs);
      sc.written(tokConf);
      assert.equal(tr.classify({ [kV]: { oldValue: { v: 1 }, newValue: { v: 2 } } }, [kV]).has(kV), true);
      t = 5000 + 10_000;
      assert.equal(tr.classify({ [kH]: { oldValue: { v: 1 }, newValue: { v: 2 } } }, [kH]).size, 0, 'B02: 10.000 ms exactos debe expirar en observe');
      assert.equal(tokObs.state, 'expired');
      assert.equal(sc.confirm({ [kV]: { v: 2 } }, { [kV]: j({ v: 2 }) }), false, 'B02: 10.000 ms exactos debe expirar en confirm');
      sc.close();
    }

    // B03: a 10.001 ms -> expirado.
    {
      let t = 5000;
      const tr = createOwnStorageWriteTracker(canonicalStorageJSON, () => t);
      const sc = tr.openScope();
      const tok = sc.expect(kH, j({ v: 1 }), j({ v: 2 }));
      sc.written(tok);
      t = 5000 + 10_001;
      assert.equal(tr.classify({ [kH]: { oldValue: { v: 1 }, newValue: { v: 2 } } }, [kH]).size, 0, 'B03: 10.001 ms debe rechazarse');
      assert.equal(tok.state, 'expired');
      sc.close();
    }

    // B04: evento llega antes del TTL (9.999 ms), confirm() después (10.000 ms) -> confirm() false y close() reporta clave pendiente.
    {
      let t = 5000;
      const tr = createOwnStorageWriteTracker(canonicalStorageJSON, () => t);
      const sc = tr.openScope();
      const tok = sc.expect(kH, j({ v: 1 }), j({ v: 2 }));
      sc.written(tok);
      t = 5000 + 9_999;
      assert.equal(tr.classify({ [kH]: { oldValue: { v: 1 }, newValue: { v: 2 } } }, [kH]).has(kH), true);
      t = 5000 + 10_000;
      assert.equal(sc.confirm({ [kH]: { v: 2 } }, { [kH]: j({ v: 2 }) }), false, 'B04: confirmación tras TTL debe fallar');
      assert.deepEqual([...sc.close()], [kH], 'B04: clave no confirmada debe reportarse al cerrar');
    }

    // B09 + B10: evento duplicado antes/después del TTL y evento externo con misma clave pero valores distintos.
    {
      let t = 1000;
      const tr = createOwnStorageWriteTracker(canonicalStorageJSON, () => t);
      const sc = tr.openScope();
      const tok = sc.expect(kH, j({ v: 1 }), j({ v: 2 }));
      sc.written(tok);
      // B10: evento externo con misma clave pero distinto newValue NO consume el token.
      assert.equal(tr.classify({ [kH]: { oldValue: { v: 1 }, newValue: { v: 99 } } }, [kH]).size, 0, 'B10: evento ajeno no debe aceptarse');
      assert.equal(tok.state, 'open');
      // B09: primero se acepta antes del TTL; duplicado antes del TTL y duplicado tras TTL se rechazan.
      t = 6000;
      assert.equal(tr.classify({ [kH]: { oldValue: { v: 1 }, newValue: { v: 2 } } }, [kH]).has(kH), true);
      assert.equal(tr.classify({ [kH]: { oldValue: { v: 1 }, newValue: { v: 2 } } }, [kH]).size, 0, 'B09: duplicado antes de TTL debe rechazarse');
      t = 12_000;
      assert.equal(tr.classify({ [kH]: { oldValue: { v: 1 }, newValue: { v: 2 } } }, [kH]).size, 0, 'B09: duplicado tras TTL debe rechazarse');
      sc.close();
    }

    // B12: múltiples scopes secuenciales y expectativas escalonadas independientes.
    {
      let t = 1000;
      const tr = createOwnStorageWriteTracker(canonicalStorageJSON, () => t);
      const sc = tr.openScope();
      const tok1 = sc.expect(kH, j({ s: 1 }), j({ s: 2 })); // expira en 11_000
      sc.written(tok1);
      t = 5000;
      const tok2 = sc.expect(kV, j({ s: 1 }), j({ s: 2 })); // expira en 15_000
      sc.written(tok2);
      t = 11_000; // tok1 expirado, tok2 aún vigente
      assert.equal(tr.classify({ [kH]: { oldValue: { s: 1 }, newValue: { s: 2 } } }, [kH, kV]).size, 0, 'B12: tok1 expirado');
      assert.equal(tr.classify({ [kV]: { oldValue: { s: 1 }, newValue: { s: 2 } } }, [kH, kV]).has(kV), true, 'B12: tok2 aún vigente');
      assert.equal(sc.confirm({ [kV]: { s: 2 } }, { [kV]: j({ s: 2 }) }), true);
      sc.close();
      // Segundo scope independiente con misma huella después de cerrar el primero.
      const sc2 = tr.openScope();
      const tok3 = sc2.expect(kH, j({ s: 1 }), j({ s: 2 }));
      sc2.written(tok3);
      assert.equal(tr.classify({ [kH]: { oldValue: { s: 1 }, newValue: { s: 2 } } }, [kH]).has(kH), true, 'B12: nuevo scope independiente acepta nueva expectativa');
      sc2.close();
    }
  } finally {
    tab.cleanup();
  }
});
test('E10b cola y control de sensibilidad',async()=>{
  // E10b (S2-ARN-03): cancelación de una solicitud ya en cola mientras load('all') permanece en una barrera.
  // Comprueba que la solicitud antigua no se ejecuta al liberarse la activa, que una solicitud nueva válida sí se ejecuta,
  // y que un mutante en memoria que elimina únicamente la guarda serial===cancelSerial detona el oráculo.
  {
    async function runQueuedCancelScenario(mutateContent = null) {
      const clock = createClock();
      const fx = seedAccountStorage({ now: clock.wallMs, withCachedAssign: true, missingTargetChoiceMonth: false });
      const storage = createSharedStorage(fx.initialStorage);
      const locks = createLockManager();
      const activeEntered = makeDeferred();
      const releaseActive = makeDeferred();
      const activityHits = [];
      let armed = false;
      let heldOnce = false;

      const tab = createTabContext({
        tabId: mutateContent ? 'tabQueueMut' : 'tabQueueClean',
        releaseEnabled: false,
        sharedStorage: storage,
        lockManager: locks,
        clock,
        mutateContent,
        onMy: async () => {
          if (armed && !heldOnce) {
            heldOnce = true;
            activeEntered.resolve();
            await releaseActive.promise;
          }
          return null;
        },
        onActivity: async ({ key }) => {
          activityHits.push(key);
          return null;
        }
      });

      try {
        await tab.waitIdle();
        assert.equal(tab.hooks().getState().running, false, 'S2-ARN-03: arranque debe completarse');
        assert.ok(Number.isFinite(tab.hooks().getState().lastRun?.durationMs));

        clock.advance(2000);
        tab.httpLog.length = 0;
        activityHits.length = 0;
        armed = true;

        // 1. Mantener load('all') activo en barrera explícita.
        const pAll = tab.hooks().load('all');
        await activeEntered.promise;
        assert.equal(tab.hooks().getState().running, true);
        assert.equal(tab.hooks().getState().runningMode, 'all');

        // 2. Encolar una solicitud concreta (mode='one', target='assign:55') antes de cancelar.
        const pQueuedOld = tab.hooks().load('one', 'assign:55');
        assert.notEqual(pQueuedOld, pAll, 'S2-ARN-03: la solicitud debe encolarse separada de la promesa running activa');

        // 3. Cancelar después de encolarla y solo entonces liberar la ejecución activa.
        tab.hooks().cancelAll();
        assert.equal(tab.hooks().getState().cancelled, true);
        releaseActive.resolve();
        await Promise.all([pAll, pQueuedOld]);

        // 4. La solicitud antigua encolada antes de cancelAll() no debe haberse ejecutado.
        assert.equal(activityHits.includes('assign:55'), false,
          'S2-ARN-03: la solicitud antigua en cola antes de cancelAll() no debe ejecutarse al liberarse la activa');
        assert.equal(tab.httpLog.filter(r => r.path.includes('/mod/assign/view.php?id=55')).length, 0,
          'S2-ARN-03: cero GET HTTP para la solicitud antigua cancelada en cola');
        const stAfterCancel = tab.hooks().getState();
        assert.equal(stAfterCancel.lastRun.mode, 'all',
          'S2-ARN-03: lastRun debe conservar el modo all cancelado y no el de la solicitud en cola descartada');
        assert.equal(stAfterCancel.lastRun.cancelled, true);
        assert.equal(stAfterCancel.running, false);

        // 5. Una solicitud nueva válida posterior a la cancelación debe ejecutarse normalmente.
        armed = false;
        clock.advance(1000);
        tab.httpLog.length = 0;
        activityHits.length = 0;
        await tab.hooks().load('one', 'assign:55');
        assert.deepEqual(activityHits, ['assign:55'],
          'S2-ARN-03: una solicitud nueva válida posterior a cancelAll() debe ejecutarse');
        assert.equal(tab.httpLog.filter(r => r.path.includes('/mod/assign/view.php?id=55')).length, 1);
        const stAfterNew = tab.hooks().getState();
        assert.equal(stAfterNew.lastRun.mode, 'one');
        assert.equal(stAfterNew.lastRun.cancelled, false);
        assert.equal(stAfterNew.lastRun.checked, 1);
        assert.equal(stAfterNew.running, false);
      } finally {
        activeEntered.resolve();
        releaseActive.resolve();
        tab.cleanup();
      }
    }

    // Control positivo sobre producción real.
    await runQueuedCancelScenario(null);

    // Control negativo en memoria: eliminar únicamente la guarda serial===cancelSerial debe detonar el oráculo.
    const cancelSerialAnchor = 'if(serial===cancelSerial)return load(mode,target,requestedAt,trigger,interrupts||queuedManual);';
    assert.equal(RAW_CONTENT.split(cancelSerialAnchor).length, 2, 'S2-ARN-03: anclaje único para la guarda cancelSerial');
    const mutateDropCancelSerial = src => src.replace(
      cancelSerialAnchor,
      'if(true)return load(mode,target,requestedAt,trigger,interrupts||queuedManual);'
    );
    let caught = null;
    try {
      await runQueuedCancelScenario(mutateDropCancelSerial);
    } catch (err) {
      caught = err;
    }
    assert.ok(caught instanceof assert.AssertionError,
      `S2-ARN-03 negativo: eliminar cancelSerial debe fallar por AssertionError (recibido: ${caught?.name}: ${caught?.message})`);
    assert.match(caught.message, /S2-ARN-03: la solicitud antigua en cola antes de cancelAll\(\) no debe ejecutarse/,
      'S2-ARN-03 negativo: el mutante sin cancelSerial debe detonar específicamente la aserción de ejecución bloqueada en cola');
  }
});
test('S2 F11 identidad de la ejecución y control de sensibilidad',async()=>{
  async function expectMutantFails(id, mutateContent, runCheck, expectedAssertion = null) {
    // 1. Control limpio sin mutación DEBE pasar (evita falsos verdes por fallos del arnés).
    await runCheck(null);
    // 2. Verificar que la mutación efectivamente modifica el código en memoria.
    const sample = mutateContent(RAW_CONTENT);
    assert.notEqual(sample, RAW_CONTENT, `${id}: la mutación en memoria no alteró content.js`);
    // 3. Ejecutar con mutación y exigir fallo por AssertionError del oráculo.
    let caught = null;
    try {
      await runCheck(mutateContent);
    } catch (err) {
      caught = err;
    }
    assert.ok(caught instanceof assert.AssertionError,
      `${id}: el mutante negativo DEBE fallar por AssertionError del oráculo (recibido: ${caught?.name}: ${caught?.message})`);
    assert.equal(caught.code, 'ERR_ASSERTION',
      `${id}: el mutante negativo DEBE exponer code=ERR_ASSERTION (recibido: ${caught?.code})`);
    if (expectedAssertion) {
      if (typeof expectedAssertion.exactMessage === 'string') {
        const firstLine = String(caught.message || '').split(/\r?\n/)[0];
        assert.equal(firstLine, expectedAssertion.exactMessage,
          `${id}: la primera línea del mensaje debe coincidir exactamente sin prefijo ni sufijo (recibido: ${JSON.stringify(firstLine)})`);
      }
      if (typeof expectedAssertion.operator === 'string') {
        assert.equal(caught.operator, expectedAssertion.operator,
          `${id}: operador de aserción inesperado (recibido: ${caught.operator}, esperado: ${expectedAssertion.operator})`);
      }
      if (typeof expectedAssertion.exactMessage === 'string') {
        assert.equal(caught.message, expectedAssertion.exactMessage,
          `${id}: el mensaje completo debe coincidir exactamente sin prefijo ni sufijo (recibido: ${JSON.stringify(caught.message)})`);
      }
      if (typeof expectedAssertion.originFunction === 'string') {
        const firstStackFrame = String(caught.stack || '')
          .split(/\r?\n/)
          .map(line => line.trim())
          .find(line => line.startsWith('at ')) || '';
        assert.equal(firstStackFrame.startsWith(`at ${expectedAssertion.originFunction} (`), true,
          `${id}: la ubicación/origen de la aserción debe ser ${expectedAssertion.originFunction} (frame: ${firstStackFrame})`);
      }
      if (expectedAssertion.oracleId !== undefined) {
        assert.equal(caught[expectedAssertion.oracleId], true,
          `${id}: la aserción capturada no posee el identificador estable del oráculo esperado`);
      }
    }
  }
  // F11 (canario de regresión S2-01): eliminar el reintento por invalidación durante readCache() vuelve a romper C26 y S2-01b.
  const F11_ORACLE_ID = Symbol('F11_S2_01_LAST_RUN_IDENTITY');
  const F11_IDENTITY_MESSAGE = 'F11: lastRun debe pertenecer a la ejecución actual de refresh, sin reutilizar el arranque previo';
  function assertF11LastRunIdentity(actualLastRun, previousLastRun) {
    try {
      assert.notEqual(actualLastRun, previousLastRun, F11_IDENTITY_MESSAGE);
    } catch (err) {
      if (err instanceof assert.AssertionError) {
        Object.defineProperty(err, F11_ORACLE_ID, { value: true, enumerable: false });
      }
      throw err;
    }
  }
  await expectMutantFails(
    'F11_S2_01',
    src => src.replace('if(attempt===0&&cacheInvalidatedSeq()>readSeq)continue;', 'if(false)continue;'),
    async mutate => {
      const clock = createClock();
      const fx = seedAccountStorage({ now: clock.wallMs, missingTargetChoiceMonth: false });
      const storage = createSharedStorage(fx.initialStorage);
      const locks = createLockManager();
      let injectOnce = false, injected = false;
      const tab = createTabContext({
        tabId: 'mF11', releaseEnabled: false, sharedStorage: storage, lockManager: locks, clock, mutateContent: mutate,
        storageHooks: {
          async afterGet(keys) {
            if (injectOnce && !injected && Array.isArray(keys) && keys.includes(tab.keys.history)) {
              injected = true;
              const cur = structuredClone(storage.map.get(tab.keys.history));
              cur.changes.push({ type: 'manual', key: 'forum:60', value: { participation: 'yes', done: true, t: clock.wallMs + 500 } });
              await storage.externalWrite({ [tab.keys.history]: cur });
            }
          }
        }
      });
      try {
        await tab.waitIdle();
        const prevLastRun = tab.hooks().getState().lastRun;
        assert.equal(prevLastRun.mode, 'normal', 'F11 precondición: el arranque debe concluir en modo normal');
        injectOnce = true;
        clock.advance(1000);
        await tab.hooks().load('refresh');
        const st = tab.hooks().getState();
        assert.equal(injected, true, 'F11: debe ocurrir la invalidación durante get()');
        assertF11LastRunIdentity(st.lastRun, prevLastRun);
        assert.equal(st.lastRun.mode, 'refresh',
          'F11: una sola invalidación debe permitir completar el refresh tras releer');
        assert.equal(st.error, '', 'F11: el retry exitoso no debe dejar error de almacenamiento');
        const replay = C.readState(await storage.rawGet(null), tab.scopePrefix, DEFAULT_ORIGIN, clock.wallMs + 2000);
        assert.equal(replay.manual['forum:60'], 'yes', 'F11: sin reintento en readCache() se pierde la escritura concurrente');
      } finally {
        injectOnce = false;
        tab.cleanup();
        await locks.forOrigin(DEFAULT_ORIGIN).apiForOwner('f11FinallyDrain').request(tab.hooks().getState().lockName, () => {});
      }
    },
    {
      oracleId: F11_ORACLE_ID,
      operator: 'notStrictEqual',
      exactMessage: F11_IDENTITY_MESSAGE,
      originFunction: 'assertF11LastRunIdentity'
    }
  );
});

// S2 ordinario. El reloj de la pestaña es independiente de los plazos de node:test.
async function withOrdinaryTabs(run) {
  const clock = createClock();
  const fx = seedAccountStorage({ now: clock.wallMs, academicEnabled: false, autoRefreshMinutes: 10 });
  const other = seedAccountStorage({ now: clock.wallMs, userId: '43', academicEnabled: false });
  const storage = createSharedStorage({ ...fx.initialStorage, ...other.initialStorage });
  const lockManager = createLockManager();
  const locks = lockManager.forOrigin(DEFAULT_ORIGIN);
  const controls = { rejectSave: false, rejectReadback: false, savesRejected: 0, readsRejected: 0 };
  const receipts = [];
  let readback = false;
  const tabs = [];
  async function open(tabId) {
    const tab = createTabContext({
      tabId, clock, lockManager, sharedStorage: storage, releaseEnabled: false,
      onCalendar: ({ year, month }) => ({
        events: year + '-' + month === fx.target.key ? [fx.assign55, fx.forum60] : []
      }),
      storageHooks: {
        onChangedCalls: receipts,
        beforeSet(values) {
          if (controls.rejectSave && Object.hasOwn(values, fx.scopePrefix + 'history')) {
            controls.savesRejected++;
            readback = controls.rejectReadback;
            throw new Error('Guardado sintético rechazado');
          }
        },
        beforeGet(keys) {
          if (readback && Array.isArray(keys) && keys.includes(fx.scopePrefix + 'history')) {
            readback = false;
            controls.readsRejected++;
            throw new Error('Relectura sintética rechazada');
          }
        }
      }
    });
    tabs.push(tab);
    await tab.waitIdle();
    return tab;
  }
  async function snapshot() {
    // Un cambio propio en OFF también encola una reconciliación. Esperar su liberación.
    for (let i = 0; i < 80; i++) {
      await new Promise(resolve => setImmediate(resolve));
      if (!locks.held.size && !locks.queues.size && tabs.every(tab => !tab.hooks().getState().running)) {
        const data = await storage.rawGet(null);
        for (const [key, value] of Object.entries(other.initialStorage)) assert.deepEqual(data[key], value);
        for (const tab of tabs) assert.equal(tab.httpLog.some(r => r.path.startsWith('/mod/choice/')), false);
        return data;
      }
    }
    assert.fail('El turno ordinario no liberó el bloqueo');
  }
  try {
    const first = await open('primera');
    const second = await open('segunda');
    await snapshot();
    await run({ clock, first, second, controls, snapshot, receipts });
  } finally {
    for (const tab of tabs) tab.cleanup();
  }
}

test('S2 OFF · un reintento confirmado retira el aviso manual y conserva una sola decisión nueva', async () => {
  await withOrdinaryTabs(async ({ first, second, controls, snapshot, receipts }) => {
    const id = 'forum:60';
    const { history, verification } = first.keys;
    await second.hooks().changeManual(id, 'no');
    const baseline = await snapshot();
    const count = receipts.length;
    controls.rejectSave = true;
    await first.hooks().changeManual(id, 'yes');
    assert.deepEqual(await snapshot(), baseline);
    assert.equal(controls.savesRejected, 1);
    assert.equal(receipts.length, count);
    assert.match(first.hooks().getState().error, /guardar el estado manual/);
    for (const tab of [first, second]) assert.equal(tab.hooks().getState().manual[id], 'no');

    controls.rejectSave = false;
    await first.hooks().changeManual(id, 'yes');
    const saved = await snapshot();
    assert.deepEqual(saved[history].changes.slice(0, -1), baseline[history].changes);
    assert.equal(saved[history].changes.at(-1).key, id);
    assert.equal(saved[history].changes.at(-1).value.participation, 'yes');
    assert.deepEqual(saved[verification], baseline[verification]);
    assert.deepEqual(receipts.slice(count).map(e => [e.tabId, e.area, Object.keys(e.changes)]),
      [['primera', 'local', [history]], ['segunda', 'local', [history]]]);
    for (const tab of [first, second]) assert.equal(tab.hooks().getState().manual[id], 'yes');
    assert.equal(first.hooks().getState().error, '', 'el reintento confirmado debe retirar el aviso manual');
    assert.deepEqual([...first.hooks().manualNotices()], ['', '']);
  });
});

for (const rejectReadback of [false, true]) {
  const label = rejectReadback ? 'fallida' : 'válida';
  test('S2 OFF · hora del intento y última marca confirmada con relectura ' + label, async () => {
    await withOrdinaryTabs(async ({ clock, first, second, controls, snapshot }) => {
      const { history, verification } = first.keys;
      const state = () => first.hooks().getState();
      async function cycle() {
        clock.advance(600_000);
        first.hooks().runPeriodic('timer');
        return snapshot();
      }
      await second.hooks().changeManual('forum:60', 'no');
      await snapshot();
      // Solo la primera pestaña agenda el turno. La segunda sigue escuchando cambios.
      second.setHidden(true);
      const prior = await cycle();
      const committed = clock.wallMs;
      assert.equal(prior[verification].lastPeriodicRun, committed);
      const previousStamps = structuredClone(state().stamps);
      controls.rejectSave = true;
      controls.rejectReadback = rejectReadback;
      const failed = await cycle();
      assert.equal(controls.savesRejected, 1);
      assert.equal(controls.readsRejected, Number(rejectReadback));
      assert.equal(state().lastPeriodicResult.persistFailed, true);
      assert.deepEqual(failed[history], prior[history]);
      assert.deepEqual(failed[verification], prior[verification]);
      assert.deepEqual(structuredClone(state().stamps), previousStamps);
      assert.equal(state().lastPeriodicRun, committed, 'la marca conserva el último guardado');
      assert.equal(state().lastPeriodicResult.startedAt, clock.wallMs, 'el diagnóstico identifica el intento');
      controls.rejectSave = false;
      const next = await cycle();
      assert.equal(next[verification].lastPeriodicRun, clock.wallMs);
      assert.equal(state().lastPeriodicResult.startedAt, clock.wallMs);
      assert.equal(state().lastPeriodicResult.persistFailed, undefined);
      for (const tab of [first, second]) assert.equal(tab.hooks().getState().manual['forum:60'], 'no');
    });
  });
}

test('H-UC-02 OFF · fila, diagnóstico y copia recuperan la evidencia al alcanzar observedAt sin F5', async () => {
  const clock = createClock(), t = clock.wallMs, origin = DEFAULT_ORIGIN;
  const key = 'choice:531', prefix = 'ugr2:' + origin + ':42:';
  const item = {
    mod: 'choice', cmid: '531', name: 'Consulta sintética', url: origin + '/mod/choice/view.php?id=531',
    courseId: 7, courseConfirmed: true, source: 'jump', discoveredAt: t - 60000, lastSeenAt: t - 60000
  };
  const observation = {
    participation: 'answered', availability: 'available', editable: 'updatable',
    evidence: { quality: 'confirmed', signals: ['yourselection', 'delchoice_form'], provenance: {
      viewConfirmed: true, cmidConfirmed: true, originConfirmed: true, courseConfirmed: true,
      identity: { origin, userId: '42', mod: 'choice', cmid: '531', courseId: 7 },
      originSource: 'transport', participationSource: 'yourselection_and_delchoice_form',
      availabilitySource: 'choice_form', openAtSource: 'none', closeAtSource: 'none'
    }}
  };
  const attempt = { at: t - 1000, observedAt: t, result: 'confirmed', courseConfirmed: true };
  const saved = C.mergeDiscoveredEvidence(undefined, C.discoveredBinding(item, origin, t),
    attempt, undefined, origin, t, { observation, userId: '42' });
  assert.equal(saved.status, 'written');
  const storage = createSharedStorage({
    [prefix + 'discovered']: { schema: 1, items: { [key]: item } },
    [prefix + 'discoveredEvidence']: saved.state
  });
  clock.setWall(t + 50);
  const tab = createTabContext({ sharedStorage: storage, clock, lockManager: createLockManager(), releaseEnabled: false });
  try {
    await tab.waitIdle();
    const { panel, ui, discoveredNodes, navigator, getState } = tab.hooks();
    const click = selector => panel.dispatchEvent({ type: 'click', target: { closest: s => s === selector ? ui(s) : null } });
    const diagnostic = ui('#ugr-diagnostic'), pre = ui('#ugr-diagnostics');
    const toggle = open => { diagnostic.open = open; diagnostic.dispatchEvent({ type: 'toggle' }); };
    let copy;
    navigator.clipboard.writeText = async text => { copy = text; };
    click('[data-discovered-toggle]');
    toggle(true);
    const read = json => {
      const data = JSON.parse(json);
      assert.equal(data.academicChoice, undefined);
      const counts = data.discoveredChoice;
      return [counts.catalogCount, counts.checkedCount, counts.confirmedCurrent];
    };
    const snapshot = () => [discoveredNodes.get(key).className.includes('ugr-discovered-confirmed'), ...read(pre.textContent)];
    const positive = [true, 1, 1, 1], deferred = [false, 1, 0, 0];
    assert.deepEqual(snapshot(), positive);
    // Relectura durante un retroceso sostenido, con una pausa compartida ya registrada.
    clock.setWall(t - 500);
    const paused = { ...saved.state, pause429: { at: t - 500, retryAt: t + 120000 } };
    await storage.externalWrite({ [tab.keys.discoveredEvidence]: paused });
    await tab.waitIdle();
    assert.ok(getState().discoveredEvidence.deferred.items[key]);
    assert.deepEqual(snapshot(), deferred);
    const before = await storage.rawGet(null);
    const traffic = () => [tab.httpLog.length, storage.opLog.length];
    const initial = traffic();
    for (const delta of [-1, 0, 200, -1, 0]) {
      clock.setWall(t + delta);
      const expected = delta < 0 ? deferred : positive;
      click('[data-discovered-toggle]');
      click('[data-discovered-toggle]');
      assert.deepEqual(snapshot(), expected, 'fila y diagnóstico abierto a T' + delta);
      toggle(false);
      assert.equal(pre.textContent, '');
      toggle(true);
      assert.deepEqual(snapshot(), expected, 'reapertura a T' + delta);
      copy = undefined;
      click('[data-copy-diagnostic]');
      await Promise.resolve();
      assert.equal(copy, pre.textContent);
      assert.deepEqual(read(copy), expected.slice(1));
    }
    // La reapertura por sí sola debe sincronizar una fila que quedó visible.
    for (const delta of [-1, 0]) {
      toggle(false);
      clock.setWall(t + delta);
      toggle(true);
      assert.deepEqual(snapshot(), delta < 0 ? deferred : positive, 'solo reapertura a T' + delta);
    }
    assert.deepEqual(traffic(), initial, 'proyectar, abrir y copiar no consulta HTTP ni Storage');
    assert.deepEqual(await storage.rawGet(null), before);
    assert.equal(tab.httpLog.some(r => r.path.startsWith('/mod/choice/')), false);
    tab.setUserId('43');
    assert.equal(tab.hooks().sessionIsCurrent(), false);
    assert.equal(JSON.parse(pre.textContent).discoveredChoice, undefined);
  } finally {
    tab.cleanup();
  }
});
