// Local copy of each band's data, a queue of unsent changes, and the sync loop.
import * as api from './api.js';

const K = 'setlist.';
const read = (k, d) => { try { const v = localStorage.getItem(K + k); return v ? JSON.parse(v) : d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(K + k, JSON.stringify(v)); } catch (e) { console.warn('save failed', e); } };

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
    (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

// ---------- Bands on this device ----------
export const devicePrefs = read('prefs', { theme: 'auto', playView: 'info', lyricsSize: 22, scrollSpeed: 3 });
export function saveDevicePrefs() { write('prefs', devicePrefs); }

let bands = read('bands', []);          // [{ code, name }]
let currentCode = read('current', null);
let cur = null;                          // { band, records, rev, outbox, lastSync, gone }

export const myBands = () => bands;
export const current = () => cur;
export const band = () => cur?.band;

function saveBands() { write('bands', bands); write('current', currentCode); }
function saveCur() { if (cur) write('band.' + cur.band.code, { ...cur, outbox: cur.outbox }); }

export function openBand(code) {
  const data = read('band.' + code, null);
  if (!data) return false;
  cur = { outbox: [], records: {}, rev: 0, ...data };
  currentCode = code;
  saveBands();
  emit('data');
  setStatus();
  sync();
  return true;
}

export function addBand(b) {
  if (!read('band.' + b.code, null)) {
    write('band.' + b.code, { band: b, records: {}, rev: 0, outbox: [], lastSync: null });
  }
  bands = bands.filter((x) => x.code !== b.code).concat({ code: b.code, name: b.name });
  saveBands();
  openBand(b.code);
}

export function leaveBand(code) {
  localStorage.removeItem(K + 'band.' + code);
  bands = bands.filter((x) => x.code !== code);
  if (currentCode === code) { cur = null; currentCode = null; }
  saveBands();
  if (!cur && bands[0]) openBand(bands[0].code);
  emit('data');
}

export function init() {
  if (currentCode && openBand(currentCode)) return;
  if (bands[0]) openBand(bands[0].code);
}

// ---------- Records ----------
export function list(kind, { deleted = false } = {}) {
  if (!cur) return [];
  return Object.values(cur.records)
    .filter((r) => r.kind === kind && !!r.deleted_at === deleted)
    .map((r) => ({ id: r.id, ...r.data, _deleted_at: r.deleted_at }));
}
export function get(id) {
  const r = cur?.records[id];
  return r ? { id: r.id, ...r.data, _deleted_at: r.deleted_at } : null;
}
export const exists = (id) => !!cur?.records[id];

function enqueue(change) {
  cur.outbox = cur.outbox.filter((c) => c.id !== change.id);
  cur.outbox.push(change);
  saveCur();
  setStatus();
  scheduleSync();
}

export function put(kind, id, data) {
  const clean = {};
  for (const [k, v] of Object.entries(data)) if (k !== 'id' && !k.startsWith('_')) clean[k] = v;
  const prev = cur.records[id];
  cur.records[id] = { id, kind, data: clean, deleted_at: prev?.deleted_at || null, rev: prev?.rev || 0 };
  enqueue({ id, kind, data: clean, deleted: !!prev?.deleted_at });
}

export function patch(id, changes) {
  const r = cur.records[id];
  if (!r) return;
  put(r.kind, id, { ...r.data, ...changes });
}

export function remove(id) {
  const r = cur.records[id];
  if (!r) return;
  r.deleted_at = new Date().toISOString();
  enqueue({ id, kind: r.kind, data: r.data, deleted: true });
  emit('data');
}

export function restore(id) {
  const r = cur.records[id];
  if (!r) return;
  r.deleted_at = null;
  enqueue({ id, kind: r.kind, data: r.data, deleted: false });
  emit('data');
}

export function updateBand(changes) {
  const b = cur.band;
  if (changes.name !== undefined) b.name = changes.name;
  if (changes.prefs) b.prefs = { ...(b.prefs || {}), ...changes.prefs };
  bands = bands.map((x) => (x.code === b.code ? { ...x, name: b.name } : x));
  saveBands();
  enqueue({ id: 'band', kind: 'band', data: { name: b.name, prefs: b.prefs || {} } });
}

// ---------- Sync ----------
let syncing = false, again = false, timer = null;
export const status = { state: 'idle', pending: 0, error: '', lastSync: null };

function setStatus(state) {
  if (state) status.state = state;
  status.pending = cur?.outbox.length || 0;
  status.lastSync = cur?.lastSync || null;
  emit('status');
}

function scheduleSync(ms = 800) {
  clearTimeout(timer);
  timer = setTimeout(sync, ms);
}

export async function sync() {
  if (!cur || cur.gone) return;
  if (syncing) { again = true; return; }
  if (!navigator.onLine) { setStatus('offline'); return; }
  syncing = true;
  setStatus('syncing');
  const sent = cur.outbox.slice();
  const target = cur;
  try {
    const res = await api.syncBand(target.band.code, sent, target.rev || 0);
    if (target !== cur) return;
    cur.outbox = cur.outbox.filter((c) => !sent.includes(c));
    const pending = new Set(cur.outbox.map((c) => c.id));
    let changed = false;
    for (const r of res.records) {
      if (pending.has(r.id)) continue;
      const old = cur.records[r.id];
      if (!old || JSON.stringify(old.data) !== JSON.stringify(r.data) || !!old.deleted_at !== !!r.deleted_at) changed = true;
      cur.records[r.id] = r;
    }
    if (!pending.has('band')) {
      if (JSON.stringify(cur.band) !== JSON.stringify(res.band)) changed = true;
      cur.band = res.band;
      bands = bands.map((x) => (x.code === res.band.code ? { ...x, name: res.band.name } : x));
      saveBands();
    }
    // Drop Bin items the server has purged (older than 30 days).
    const cutoff = Date.now() - 30 * 864e5;
    for (const [id, r] of Object.entries(cur.records)) {
      if (r.deleted_at && Date.parse(r.deleted_at) < cutoff && !pending.has(id)) delete cur.records[id];
    }
    cur.rev = res.rev;
    cur.lastSync = new Date().toISOString();
    saveCur();
    status.error = '';
    setStatus(cur.outbox.length ? 'pending' : 'synced');
    if (changed) emit('remote');
  } catch (e) {
    if (e instanceof api.BandNotFound) {
      cur.gone = true;
      status.error = 'This band code no longer exists on the server.';
      setStatus('error');
    } else {
      status.error = navigator.onLine ? e.message : '';
      setStatus(navigator.onLine ? 'error' : 'offline');
    }
  } finally {
    syncing = false;
    if (again) { again = false; scheduleSync(100); }
  }
}

addEventListener('online', () => sync());
addEventListener('offline', () => setStatus('offline'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
setInterval(() => { if (!document.hidden) sync(); }, 20000);

// ---------- Events ----------
const listeners = {};
export function on(evt, fn) { (listeners[evt] ||= []).push(fn); }
function emit(evt) { (listeners[evt] || []).forEach((fn) => fn()); }
