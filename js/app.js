import * as store from './store.js';
import * as api from './api.js';
import { spotifySearchUrl, ugSearchUrl, spotifyEmbedUrl, cleanUrl, parseUgUrl } from './links.js';
import { renderPlay, leavePlay } from './play.js';
import { addStarterData } from './seed.js';
import { NOTES, parseKey, formatKey, stepKey, bandInstruments, usualInstruments, songInstruments, joinInstruments } from './music.js';

// ---------- Helpers ----------
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const view = $('#view');
const go = (hash, replace = false) => (replace ? location.replace(hash) : (location.hash = hash));

const TUNINGS = ['Standard', 'Half step down', 'Full step down', 'Drop D', 'Drop C#', 'Drop C', 'Open G', 'Open D', 'Open E', 'DADGAD'];
export const STATUS = { doing: 'Doing', back: 'Back burner', no: 'Not doing' };

const debouncers = {};
const later = (key, fn, ms = 400) => { clearTimeout(debouncers[key]); debouncers[key] = setTimeout(fn, ms); };

let toastTimer;
export function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button type="button">${esc(action.label)}</button>` : '');
  if (action) $('button', t).onclick = () => { action.fn(); t.classList.remove('show'); };
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), action ? 5000 : 2500);
}

function sheet(html, onOpen) {
  const s = $('#sheet');
  s.innerHTML = `<div class="sheet-backdrop" data-close></div><div class="sheet-panel" role="dialog">${html}</div>`;
  s.classList.add('open');
  s.onclick = (e) => { if (e.target.closest('[data-close]')) closeSheet(); };
  onOpen?.($('.sheet-panel', s));
}
function closeSheet() { $('#sheet').classList.remove('open'); $('#sheet').innerHTML = ''; }

async function shareOrCopy(text, title) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title, text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(text); toast('Copied'); }
  catch { prompt('Copy this:', text); }
}

export const joinLink = (code) => `${location.origin}${location.pathname}#/join/${code}`;

const members = () => store.list('member').sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name));
const songs = () => store.list('song').sort((a, b) => (a.title || '').localeCompare(b.title || ''));
const fmtDate = (d) => d ? new Date(d + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';

const icon = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  drag: '<svg viewBox="0 0 24 24"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};
export { icon };

// ---------- Theme ----------
export function applyTheme() {
  const t = store.devicePrefs.theme;
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('meta[name="theme-color"]').setAttribute('content', dark ? '#111113' : '#f6f6f4');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// ---------- Chrome (top bar, tabs, status) ----------
function renderStatus() {
  const s = store.status, el = $('#sync');
  if (!store.current()) { el.textContent = ''; return; }
  let txt = 'Synced', cls = 'ok';
  if (s.state === 'offline') { txt = s.pending ? `Offline · ${s.pending} waiting` : 'Offline'; cls = 'warn'; }
  else if (s.state === 'syncing') { txt = 'Syncing…'; cls = 'busy'; }
  else if (s.state === 'error') { txt = s.pending ? `Not synced · ${s.pending} waiting` : 'Not synced'; cls = 'bad'; }
  else if (s.pending) { txt = 'Saving…'; cls = 'busy'; }
  el.className = 'sync ' + cls;
  el.innerHTML = `<i></i>${esc(txt)}`;
  el.title = s.error || (s.lastSync ? 'Last synced ' + new Date(s.lastSync).toLocaleString() : '');
}

function renderChrome(route) {
  const b = store.band();
  $('#band-name').textContent = b ? b.name : 'Setlist';
  $$('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.tab === route));
  renderStatus();
}

$('#band-btn').onclick = () => {
  const list = store.myBands();
  sheet(`<h2>Your bands</h2>
    <div class="list">${list.map((b) => `<button class="row" data-code="${esc(b.code)}">
      <span class="grow"><b>${esc(b.name)}</b><small>${esc(b.code)}</small></span>
      ${store.band()?.code === b.code ? `<span class="tick">${icon.check}</span>` : ''}</button>`).join('')}</div>
    <div class="btn-row"><a class="btn" href="#/welcome" data-close>Create or join a band</a></div>`, (p) => {
    $$('[data-code]', p).forEach((el) => el.onclick = () => { store.openBand(el.dataset.code); closeSheet(); go('#/songs'); });
  });
};

// ---------- Router ----------
let lastRoute = '';
export function render() {
  const [route, ...args] = location.hash.replace(/^#\/?/, '').split('/');
  if (lastRoute === 'play' && route !== 'play') leavePlay();
  lastRoute = route;
  document.body.classList.toggle('full', route === 'play' || route === 'print');
  const needsBand = !['welcome', 'join'].includes(route);
  if (needsBand && !store.current()) return go('#/welcome', true);
  renderChrome(route === 'song' ? 'songs' : route === 'set' ? 'sets' : route);
  const screens = { songs: renderSongs, song: renderSong, sets: renderSets, set: renderSet, play: renderPlay, print: renderPrint,
    members: renderMembers, settings: renderSettings, bin: renderBin, welcome: renderWelcome, join: renderJoin };
  const fn = screens[route];
  if (!fn) return go('#/songs', true);
  fn(view, ...args.map(decodeURIComponent));
  if (route !== 'play') view.scrollTop = 0;
}

// ---------- Welcome / join ----------
function renderWelcome(el) {
  const has = store.myBands().length > 0;
  el.innerHTML = `<div class="welcome">
    ${has ? `<a class="link-back" href="#/settings">${icon.back}Back</a>` : ''}
    <div class="brand"><div class="logo">${icon.play}</div><h1>Setlist</h1>
      <p>Songs, line-ups and set lists for your band. Works offline.</p></div>
    <form class="card" id="join-form"><h2>Join a band</h2>
      <p class="muted">Enter the code your bandmate sent you.</p>
      <input name="code" placeholder="e.g. WILD-FERN-4821" autocapitalize="characters" autocomplete="off" required>
      <button class="btn primary">Join</button></form>
    <form class="card" id="new-form"><h2>Start a new band</h2>
      <p class="muted">You'll get a code and a link to send to the others.</p>
      <input name="name" placeholder="Band name" maxlength="80" required>
      <input name="passcode" type="password" placeholder="Create passcode" autocomplete="off" required>
      <p class="muted small">Ask the app owner for the passcode.</p>
      <button class="btn">Create band</button></form>
  </div>`;
  $('#join-form', el).onsubmit = async (e) => {
    e.preventDefault();
    await doJoin(e.target.code.value, e.target.querySelector('button'));
  };
  $('#new-form', el).onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    try {
      const b = await api.createBand(e.target.name.value, e.target.passcode.value);
      store.addBand(b);
      go('#/settings');
      toast('Band created. Send the code to your bandmates.');
    } catch (err) { toast(navigator.onLine ? err.message : 'You need signal to create a band.'); }
    btn.disabled = false;
  };
}

async function doJoin(code, btn) {
  code = String(code || '').trim().toUpperCase();
  if (!code) return;
  if (btn) btn.disabled = true;
  try {
    const b = await api.joinBand(code);
    if (!b) { toast('No band with that code. Check it and try again.'); }
    else { store.addBand(b); go('#/songs', true); toast(`You're in ${b.name}.`); }
  } catch (err) { toast(navigator.onLine ? err.message : 'You need signal to join a band.'); }
  if (btn) btn.disabled = false;
}

function renderJoin(el, code) {
  const known = store.myBands().find((b) => b.code === String(code).toUpperCase());
  if (known) { store.openBand(known.code); return go('#/songs', true); }
  el.innerHTML = `<div class="welcome"><div class="brand"><div class="logo">${icon.play}</div><h1>Setlist</h1>
    <p>Joining band <b>${esc(code)}</b>…</p></div></div>`;
  doJoin(code).then(() => { if (location.hash.startsWith('#/join')) go('#/welcome', true); });
}

// ---------- Songs ----------
const filters = { q: '', status: 'all', key: '', member: '' };

function renderSongs(el) {
  const ms = members();
  const all = songs();
  const keys = [...new Set(all.map((s) => s.key).filter(Boolean))].sort();
  el.innerHTML = `<div class="page">
    <div class="page-head"><h1>Songs</h1><a class="btn primary small" href="#/song/new">${icon.plus}Add song</a></div>
    <label class="search">${icon.search}<input id="q" type="search" placeholder="Search songs or artists" value="${esc(filters.q)}"></label>
    <div class="chips">${[['all', 'All'], ...Object.entries(STATUS)].map(([v, l]) =>
      `<button class="chip ${filters.status === v ? 'on' : ''}" data-status="${v}">${l}</button>`).join('')}
      <select id="fkey" class="chip-select"><option value="">Any key</option>${keys.map((k) => `<option ${filters.key === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
      <select id="fmember" class="chip-select"><option value="">Anyone</option>${ms.map((m) => `<option value="${m.id}" ${filters.member === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
    </div>
    <div id="song-list" class="list"></div></div>`;
  const draw = () => {
    const q = filters.q.toLowerCase();
    const shown = all.filter((s) =>
      (!q || `${s.title} ${s.artist}`.toLowerCase().includes(q)) &&
      (filters.status === 'all' || (s.status || 'doing') === filters.status) &&
      (!filters.key || s.key === filters.key) &&
      (!filters.member || (s.lineup || []).some((l) => l.member_id === filters.member)));
    $('#song-list', el).innerHTML = shown.length ? shown.map(songRow).join('')
      : `<div class="empty">${all.length ? 'No songs match.' : 'No songs yet. Add your first one.'}</div>`;
  };
  draw();
  $('#q', el).oninput = (e) => { filters.q = e.target.value; draw(); };
  $$('[data-status]', el).forEach((b) => b.onclick = () => { filters.status = b.dataset.status; renderSongs(el); });
  $('#fkey', el).onchange = (e) => { filters.key = e.target.value; draw(); };
  $('#fmember', el).onchange = (e) => { filters.member = e.target.value; draw(); };
}

function songRow(s) {
  const st = s.status || 'doing';
  return `<a class="row" href="#/song/${s.id}">
    <span class="grow"><b>${esc(s.title || 'Untitled')}</b><small>${esc(s.artist || '')}</small></span>
    ${st !== 'doing' ? `<span class="tag ${st}">${STATUS[st]}</span>` : ''}
    ${s.key ? `<span class="key">${esc(s.key)}</span>` : ''}</a>`;
}

function renderSong(el, id) {
  if (id === 'new') return go('#/song/' + store.uuid() + '/new', true);
  const isNew = !store.exists(id);
  const s = store.get(id) || { title: '', artist: '', key: '', tuning: 'Standard', capo: '', bpm: '', status: 'doing',
    spotify_url: '', ug_url: '', lyrics: '', notes: '', lineup: members().map((m) => ({ member_id: m.id, instruments: [] })) };
  const ms = members();
  const ugMode = store.band().prefs?.ug || 'official';
  const pk = parseKey(s.key);
  const oddKey = s.key && !pk ? s.key : '';
  const tuningOther = s.tuning && !TUNINGS.includes(s.tuning);

  el.innerHTML = `<div class="page song-page">
    <div class="page-head"><a class="icon-btn" href="#/songs" aria-label="Back">${icon.back}</a>
      <span class="grow"></span>
      ${isNew ? '' : `<button class="icon-btn danger" id="del" aria-label="Delete song">${icon.trash}</button>`}</div>
    <input class="title-input" name="title" placeholder="Song title" value="${esc(s.title)}" ${isNew ? 'autofocus' : ''}>
    <input class="artist-input" name="artist" placeholder="Artist (or 'Original')" value="${esc(s.artist)}">
    <div class="seg" id="status">${Object.entries(STATUS).map(([v, l]) =>
      `<button type="button" data-v="${v}" class="${(s.status || 'doing') === v ? 'on' : ''}">${l}</button>`).join('')}</div>

    <textarea class="notes-box" name="notes" rows="2" placeholder="Notes: intro is 4 bars, Stuart counts in, end on the chorus…">${esc(s.notes)}</textarea>

    <div class="facts-row">
      <div class="ctl"><small>Key</small>
        <div class="key-line"><div class="stepper">
          <button type="button" data-k="-1" aria-label="Key down">−</button>
          <select id="key-note" aria-label="Key">
            <option value="">–</option>${oddKey ? `<option value="${esc(oddKey)}" selected>${esc(oddKey)}</option>` : ''}
            ${NOTES.map((n) => `<option ${pk?.note === n ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
          <button type="button" data-k="1" aria-label="Key up">+</button>
        </div>
        <div class="mini-seg" id="key-mode"><button type="button" data-v="maj" class="${pk?.minor ? '' : 'on'}">maj</button><button type="button" data-v="min" class="${pk?.minor ? 'on' : ''}">min</button></div></div>
      </div>
      <div class="ctl"><small>Tuning</small>
        <select id="tuning" aria-label="Tuning">${TUNINGS.map((t) => `<option ${s.tuning === t || (!s.tuning && t === 'Standard') ? 'selected' : ''}>${t}</option>`).join('')}
          <option value="__other" ${tuningOther ? 'selected' : ''}>Other…</option></select>
        <input id="tuning-other" placeholder="e.g. Eb Drop Db" value="${tuningOther ? esc(s.tuning) : ''}" ${tuningOther ? '' : 'hidden'}>
      </div>
      <div class="ctl"><small>Capo</small>
        <div class="stepper"><button type="button" data-c="-1" aria-label="Capo down">−</button><span id="capo">${Number(s.capo) > 0 ? esc(s.capo) : '–'}</span><button type="button" data-c="1" aria-label="Capo up">+</button></div>
      </div>
      <div class="ctl"><small>BPM</small><input class="bpm" name="bpm" type="number" min="20" max="300" inputmode="numeric" value="${esc(s.bpm)}" placeholder="–"></div>
    </div>

    <section class="card">
      <h3>Chords</h3>
      <div class="link-row">
        <input name="ug_url" type="url" inputmode="url" placeholder="Paste Ultimate Guitar link" value="${esc(s.ug_url)}">
        <a class="btn small" id="ug-open" target="_blank" rel="noopener"></a>
      </div>
      <h3>Listen</h3>
      <div class="link-row">
        <input name="spotify_url" type="url" inputmode="url" placeholder="Paste Spotify link" value="${esc(s.spotify_url)}">
        <a class="btn small" id="sp-open" target="_blank" rel="noopener"></a>
      </div>
      <div id="embed"></div>
    </section>

    <section class="card">
      <h3>Who plays what</h3>
      ${ms.length ? `<div class="lineup" id="lineup"></div>` : `<p class="muted">Add band members first, under <a href="#/members">Members</a>.</p>`}
    </section>

    <section class="card">
      <h3>Lyrics / chords</h3>
      <textarea class="mono" name="lyrics" rows="8" spellcheck="false" placeholder="Paste lyrics, or a chord progression for jams, e.g.&#10;Verse: G  D  Em  C&#10;Chorus: C  G  D">${esc(s.lyrics)}</textarea>
    </section>
    ${isNew ? `<p class="muted center">Saves automatically once it has a title.</p>` : ''}
  </div>`;

  const data = { ...s, lineup: [...(s.lineup || [])] };
  const save = () => {
    if (!data.title?.trim() && !store.exists(id)) return;
    store.put('song', id, data);
    if (isNew) history.replaceState(null, '', '#/song/' + id);
  };
  const refreshLinks = () => {
    const ug = $('#ug-open', el), sp = $('#sp-open', el);
    const hasQ = (data.title || '').trim();
    ug.href = data.ug_url ? cleanUrl(data.ug_url) : ugSearchUrl(data, ugMode);
    ug.innerHTML = data.ug_url ? `Open UG ${icon.ext}` : `Find on UG ${icon.search}`;
    ug.classList.toggle('disabled', !data.ug_url && !hasQ);
    sp.href = data.spotify_url ? cleanUrl(data.spotify_url) : spotifySearchUrl(data);
    sp.innerHTML = data.spotify_url ? `Open ${icon.ext}` : `Find on Spotify ${icon.search}`;
    sp.classList.toggle('disabled', !data.spotify_url && !hasQ);
    const embed = spotifyEmbedUrl(data.spotify_url);
    const box = $('#embed', el);
    if (box.dataset.src !== (embed || '')) {
      box.dataset.src = embed || '';
      box.innerHTML = embed && navigator.onLine ? `<iframe src="${embed}?theme=0" height="80" loading="lazy" allow="encrypted-media; clipboard-write" title="Spotify player"></iframe>` : '';
    }
  };
  refreshLinks();

  $$('input[name], textarea[name]', el).forEach((inp) => {
    inp.addEventListener('input', () => {
      data[inp.name] = inp.value;
      if (['title', 'artist', 'ug_url', 'spotify_url'].includes(inp.name)) refreshLinks();
      later('song-' + id, save);
    });
    if (inp.type === 'url') inp.addEventListener('change', () => {
      inp.value = data[inp.name] = cleanUrl(inp.value);
      // A pasted UG song link fills an empty title and artist.
      const ug = inp.name === 'ug_url' && parseUgUrl(data.ug_url);
      if (ug) for (const f of ['title', 'artist']) {
        if (!(data[f] || '').trim()) { data[f] = ug[f]; $(`input[name=${f}]`, el).value = ug[f]; }
      }
      refreshLinks(); save();
    });
  });
  $$('#status button', el).forEach((b) => b.onclick = () => {
    data.status = b.dataset.v;
    $$('#status button', el).forEach((x) => x.classList.toggle('on', x === b));
    save();
  });

  // Key
  const keySel = $('#key-note', el);
  const setKey = (k) => {
    data.key = k;
    const p = parseKey(k);
    if (p) { keySel.value = p.note; $$('#key-mode button', el).forEach((x) => x.classList.toggle('on', (x.dataset.v === 'min') === p.minor)); }
    else keySel.value = k || '';
    save();
  };
  keySel.onchange = () => {
    const minor = $('#key-mode .on', el)?.dataset.v === 'min';
    setKey(keySel.value && NOTES.includes(keySel.value) ? formatKey(keySel.value, minor) : keySel.value);
  };
  $$('[data-k]', el).forEach((b) => b.onclick = () => setKey(stepKey(data.key, +b.dataset.k)));
  $$('#key-mode button', el).forEach((b) => b.onclick = () => {
    const p = parseKey(data.key) || { note: 'C' };
    setKey(formatKey(p.note, b.dataset.v === 'min'));
  });

  // Tuning
  const tSel = $('#tuning', el), tOther = $('#tuning-other', el);
  tSel.onchange = () => {
    tOther.hidden = tSel.value !== '__other';
    if (tSel.value === '__other') { tOther.focus(); data.tuning = tOther.value.trim(); }
    else data.tuning = tSel.value;
    save();
  };
  tOther.oninput = () => { data.tuning = tOther.value.trim(); later('song-' + id, save); };

  // Capo
  $$('[data-c]', el).forEach((b) => b.onclick = () => {
    const c = Math.min(12, Math.max(0, (Number(data.capo) || 0) + +b.dataset.c));
    data.capo = c ? String(c) : '';
    $('#capo', el).textContent = c || '–';
    save();
  });

  // Line-up
  const drawLineup = () => {
    const box = $('#lineup', el);
    if (!box) return;
    const byId = new Map(data.lineup.map((l) => [l.member_id, l]));
    box.innerHTML = ms.map((m) => {
      const entry = byId.get(m.id);
      const list = entry ? songInstruments(entry, m) : [];
      return `<div class="lineup-row"><span class="who">${esc(m.name)}</span>
        <button type="button" class="pill ${entry ? '' : 'off'}" data-pill="${m.id}">${entry ? esc(joinInstruments(list) || 'Usual') : 'Not playing'}<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button></div>`;
    }).join('');
    $$('[data-pill]', box).forEach((b) => b.onclick = () => {
      const m = ms.find((x) => x.id === b.dataset.pill);
      const entry = data.lineup.find((l) => l.member_id === m.id);
      const usual = usualInstruments(m);
      instrumentSheet({
        title: `${m.name} on this song`,
        selected: entry ? songInstruments(entry, m) : [],
        usual,
        onChange: (list) => {
          data.lineup = data.lineup.filter((l) => l.member_id !== m.id);
          if (list.length) {
            const same = list.length === usual.length && list.every((x) => usual.includes(x));
            data.lineup.push({ member_id: m.id, instruments: same ? [] : list });
            data.lineup.sort((x, y) => ms.findIndex((q) => q.id === x.member_id) - ms.findIndex((q) => q.id === y.member_id));
          }
          save(); drawLineup();
        },
      });
    });
  };
  drawLineup();

  $('#del', el)?.addEventListener('click', () => {
    store.remove(id);
    go('#/songs');
    toast('Song moved to Bin', { label: 'Undo', fn: () => { store.restore(id); go('#/song/' + id); } });
  });
}

// Pick instruments from the band's list. Calls onChange on every tap.
function instrumentSheet({ title, selected, usual, onChange }) {
  let picked = [...selected];
  sheet(`<div class="sheet-head"><h2>${esc(title)}</h2><button class="btn small primary" data-close>Done</button></div>
    ${usual ? `<div class="btn-row">
      ${usual.length ? `<button class="btn small" id="i-usual">Usual: ${esc(joinInstruments(usual))}</button>` : ''}
      <button class="btn small" id="i-none">Not on this song</button></div>` : ''}
    <div class="pills" id="i-list"></div>
    <form class="add-inst" id="i-add"><input name="n" placeholder="Add another instrument" maxlength="30"><button class="icon-btn primary" aria-label="Add">${icon.plus}</button></form>`, (p) => {
    const draw = () => {
      const all = [...new Set([...bandInstruments(), ...picked])];
      $('#i-list', p).innerHTML = all.map((n) => `<button type="button" class="pill big ${picked.includes(n) ? 'on' : ''}" data-n="${esc(n)}">${esc(n)}</button>`).join('');
      $$('[data-n]', p).forEach((b) => b.onclick = () => {
        const n = b.dataset.n;
        picked = picked.includes(n) ? picked.filter((x) => x !== n) : [...picked, n];
        draw(); onChange(picked);
      });
    };
    draw();
    $('#i-usual', p)?.addEventListener('click', () => { picked = [...usual]; draw(); onChange(picked); });
    $('#i-none', p)?.addEventListener('click', () => { picked = []; onChange(picked); closeSheet(); });
    $('#i-add', p).onsubmit = (e) => {
      e.preventDefault();
      const n = e.target.n.value.trim();
      if (!n) return;
      if (!bandInstruments().some((x) => x.toLowerCase() === n.toLowerCase())) store.updateBand({ prefs: { instruments: [...bandInstruments(), n] } });
      const name = bandInstruments().find((x) => x.toLowerCase() === n.toLowerCase()) || n;
      if (!picked.includes(name)) picked.push(name);
      e.target.n.value = '';
      draw(); onChange(picked);
    };
  });
}

// ---------- Set lists ----------
function renderSets(el) {
  const sets = store.list('setlist').sort((a, b) => (b.date || '').localeCompare(a.date || '') || (a.name || '').localeCompare(b.name || ''));
  el.innerHTML = `<div class="page">
    <div class="page-head"><h1>Set lists</h1><button class="btn primary small" id="new-set">${icon.plus}New set list</button></div>
    <div class="list">${sets.length ? sets.map((s) => {
      const n = (s.items || []).filter((i) => i.song_id && store.get(i.song_id) && !store.get(i.song_id)._deleted_at).length;
      return `<a class="row" href="#/set/${s.id}"><span class="grow"><b>${esc(s.name || 'Untitled')}</b>
        <small>${esc([fmtDate(s.date), s.venue].filter(Boolean).join(' · '))}</small></span>
        <span class="count">${n} song${n === 1 ? '' : 's'}</span></a>`;
    }).join('') : '<div class="empty">No set lists yet.</div>'}</div></div>`;
  $('#new-set', el).onclick = () => {
    const id = store.uuid();
    store.put('setlist', id, { name: 'Rehearsal', date: new Date().toISOString().slice(0, 10), venue: '', notes: '', items: [] });
    go('#/set/' + id);
  };
}

export function setSequence(set) {
  // Songs in play order, skipping deleted songs, with their set label.
  const seq = [];
  let label = (set.items || []).some((i) => i.break !== undefined) ? 'Set 1' : '';
  for (const it of set.items || []) {
    if (it.break !== undefined) { label = it.break || 'Break'; continue; }
    const s = store.get(it.song_id);
    if (s && !s._deleted_at) seq.push({ song: s, label });
  }
  return seq;
}

function setText(set) {
  const head = [set.name, fmtDate(set.date), set.venue].filter(Boolean).join(' · ');
  const lines = [head, ''];
  let n = 0;
  for (const it of set.items || []) {
    if (it.break !== undefined) { lines.push('', `— ${it.break || 'Break'} —`); continue; }
    const s = store.get(it.song_id);
    if (!s || s._deleted_at) continue;
    const extra = [s.key && `(${s.key})`, s.capo && Number(s.capo) > 0 && `capo ${s.capo}`, s.tuning && s.tuning !== 'Standard' && s.tuning]
      .filter(Boolean).join(' ');
    lines.push(`${++n}. ${s.title}${s.artist ? ' – ' + s.artist : ''}${extra ? ' ' + extra : ''}`);
  }
  if (set.notes) lines.push('', set.notes);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function renderSet(el, id) {
  const set = store.get(id);
  if (!set || set._deleted_at) { el.innerHTML = `<div class="page"><div class="empty">Set list not found. <a href="#/sets">Back</a></div></div>`; return; }
  const data = { ...set, items: [...(set.items || [])] };
  const save = () => store.put('setlist', id, data);
  const hasSongs = setSequence(data).length > 0;

  el.innerHTML = `<div class="page">
    <div class="page-head"><a class="icon-btn" href="#/sets" aria-label="Back">${icon.back}</a><span class="grow"></span>
      <button class="icon-btn danger" id="del" aria-label="Delete set list">${icon.trash}</button></div>
    <input class="title-input" name="name" placeholder="Set list name" value="${esc(data.name)}">
    <div class="grid2">
      <label>Date<input name="date" type="date" value="${esc(data.date)}"></label>
      <label>Venue<input name="venue" placeholder="Where" value="${esc(data.venue)}"></label>
    </div>
    <button class="btn primary big ${hasSongs ? '' : 'disabled'}" id="play">${icon.play}Play</button>
    <div class="btn-row">
      <button class="btn small" id="add">${icon.plus}Songs</button>
      <button class="btn small" id="add-break">${icon.plus}Set break</button>
      <button class="btn small" id="share">Share</button>
      <button class="btn small" id="copy">Copy</button>
      <a class="btn small" href="#/print/${id}">Print</a>
    </div>
    <div class="list set-items" id="items"></div>
    <section class="card"><h3>Session notes</h3>
      <textarea name="notes" rows="3" placeholder="e.g. Rhys away, try Wonderwall in G">${esc(data.notes)}</textarea></section>
  </div>`;

  const drawItems = () => {
    let n = 0;
    $('#items', el).innerHTML = data.items.length ? data.items.map((it, i) => {
      if (it.break !== undefined) {
        return `<div class="row set-break" data-i="${i}"><span class="drag">${icon.drag}</span>
          <input class="break-input grow" data-break="${i}" value="${esc(it.break)}" placeholder="Set 2">
          <button class="icon-btn" data-rm="${i}" aria-label="Remove">${icon.close}</button></div>`;
      }
      const s = store.get(it.song_id);
      if (!s || s._deleted_at) return `<div class="row gone" data-i="${i}"><span class="drag">${icon.drag}</span><span class="grow muted">Deleted song</span><button class="icon-btn" data-rm="${i}">${icon.close}</button></div>`;
      return `<div class="row" data-i="${i}"><span class="drag">${icon.drag}</span><span class="num">${++n}</span>
        <a class="grow" href="#/play/${id}/${n - 1}"><b>${esc(s.title)}</b><small>${esc(s.artist || '')}</small></a>
        ${s.key ? `<span class="key">${esc(s.key)}</span>` : ''}
        <button class="icon-btn" data-rm="${i}" aria-label="Remove">${icon.close}</button></div>`;
    }).join('') : '<div class="empty">No songs yet. Tap <b>+ Songs</b> to pick from your library.</div>';
    $$('[data-rm]', el).forEach((b) => b.onclick = () => { data.items.splice(+b.dataset.rm, 1); save(); drawItems(); updatePlay(); });
    $$('[data-break]', el).forEach((inp) => inp.oninput = () => { data.items[+inp.dataset.break].break = inp.value; later('set-' + id, save); });
  };
  const updatePlay = () => $('#play', el).classList.toggle('disabled', !setSequence(data).length);
  drawItems();

  if (window.Sortable) {
    Sortable.create($('#items', el), {
      handle: '.drag', animation: 150, ghostClass: 'ghost',
      onEnd: () => {
        data.items = $$('#items [data-i]', el).map((r) => data.items[+r.dataset.i]);
        save(); drawItems();
      },
    });
  }

  $$('input[name], textarea[name]', el).forEach((inp) => inp.addEventListener('input', () => { data[inp.name] = inp.value; later('set-' + id, save); }));
  $('#play', el).onclick = () => hasSongs || setSequence(data).length ? go(`#/play/${id}/0`) : null;
  $('#add-break', el).onclick = () => {
    const breaks = data.items.filter((i) => i.break !== undefined).length;
    data.items.push({ break: `Set ${breaks + 2}` }); save(); drawItems();
  };
  $('#share', el).onclick = () => shareOrCopy(setText(data), data.name);
  $('#copy', el).onclick = () => {
    const nid = store.uuid();
    store.put('setlist', nid, { ...data, name: (data.name || 'Set list') + ' (copy)', date: new Date().toISOString().slice(0, 10), notes: '' });
    go('#/set/' + nid);
    toast('Copied. This is the new set list.');
  };
  $('#del', el).onclick = () => {
    store.remove(id); go('#/sets');
    toast('Set list moved to Bin', { label: 'Undo', fn: () => { store.restore(id); go('#/set/' + id); } });
  };
  $('#add', el).onclick = () => pickSongs(data, () => { save(); drawItems(); updatePlay(); });
}

function pickSongs(data, done) {
  const all = songs();
  let q = '', st = 'doing';
  const inSet = () => new Set(data.items.map((i) => i.song_id).filter(Boolean));
  sheet(`<div class="sheet-head"><h2>Add songs</h2><button class="btn small primary" data-close>Done</button></div>
    <label class="search">${icon.search}<input id="pq" type="search" placeholder="Search"></label>
    <div class="chips">${[['doing', 'Doing'], ['all', 'All']].map(([v, l]) => `<button class="chip ${v === st ? 'on' : ''}" data-st="${v}">${l}</button>`).join('')}</div>
    <div class="list pick-list" id="plist"></div>`, (p) => {
    const draw = () => {
      const has = inSet();
      const shown = all.filter((s) => (st === 'all' || (s.status || 'doing') === 'doing') && (!q || `${s.title} ${s.artist}`.toLowerCase().includes(q)));
      $('#plist', p).innerHTML = shown.length ? shown.map((s) => `<button class="row ${has.has(s.id) ? 'picked' : ''}" data-id="${s.id}">
        <span class="tick">${icon.check}</span><span class="grow"><b>${esc(s.title)}</b><small>${esc(s.artist || '')}</small></span>
        ${s.key ? `<span class="key">${esc(s.key)}</span>` : ''}</button>`).join('')
        : `<div class="empty">${all.length ? 'No songs match.' : 'Your song library is empty.'}</div>`;
      $$('[data-id]', p).forEach((b) => b.onclick = () => {
        const sid = b.dataset.id;
        const i = data.items.findIndex((x) => x.song_id === sid);
        if (i >= 0) data.items.splice(i, 1); else data.items.push({ song_id: sid });
        b.classList.toggle('picked', i < 0);
        done();
      });
    };
    draw();
    $('#pq', p).oninput = (e) => { q = e.target.value.toLowerCase(); draw(); };
    $$('[data-st]', p).forEach((b) => b.onclick = () => { st = b.dataset.st; $$('[data-st]', p).forEach((x) => x.classList.toggle('on', x === b)); draw(); });
  });
}

function renderPrint(el, id) {
  const set = store.get(id);
  if (!set) return go('#/sets', true);
  let n = 0;
  el.innerHTML = `<div class="print-page">
    <div class="print-bar no-print"><a class="btn small" href="#/set/${id}">${icon.back}Back</a><button class="btn primary small" onclick="print()">Print</button></div>
    <h1>${esc(set.name)}</h1><p class="muted">${esc([fmtDate(set.date), set.venue].filter(Boolean).join(' · '))}</p>
    <ol class="print-list">${(set.items || []).map((it) => {
      if (it.break !== undefined) return `<li class="pbreak">${esc(it.break || 'Break')}</li>`;
      const s = store.get(it.song_id);
      if (!s || s._deleted_at) return '';
      n++;
      return `<li><span class="pn">${n}</span><span class="pt">${esc(s.title)}</span><span class="pk">${esc([s.key, s.capo > 0 ? 'capo ' + s.capo : '', s.tuning && s.tuning !== 'Standard' ? s.tuning : ''].filter(Boolean).join(' · '))}</span></li>`;
    }).join('')}</ol></div>`;
}

// ---------- Members ----------
function renderMembers(el) {
  const ms = members();
  el.innerHTML = `<div class="page">
    <div class="page-head"><h1>Members</h1></div>
    <p class="muted">Each person's usual instruments. You can change them per song.</p>
    <div class="list members" id="mlist">${ms.map((m) => {
      const inst = usualInstruments(m);
      return `<div class="row member" data-id="${m.id}">
      <input class="m-name" value="${esc(m.name)}" placeholder="Name">
      <span class="grow"><button type="button" class="pill ${inst.length ? '' : 'off'}" data-pill>${esc(joinInstruments(inst) || 'Instruments')}<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button></span>
      <button class="icon-btn danger" data-del aria-label="Remove ${esc(m.name)}">${icon.trash}</button></div>`;
    }).join('')}</div>
    <form class="row member add" id="add-m">
      <input name="name" class="grow" placeholder="Add a member" required>
      <button class="icon-btn primary" aria-label="Add member">${icon.plus}</button>
    </form></div>`;
  const editInstruments = (id) => {
    const m = store.get(id);
    instrumentSheet({
      title: `${m.name || 'Member'} usually plays`,
      selected: usualInstruments(m),
      onChange: (list) => { store.patch(id, { instruments: list, roles: joinInstruments(list) }); },
    });
    const obs = new MutationObserver(() => { if (!$('#sheet').classList.contains('open')) { obs.disconnect(); renderMembers(el); } });
    obs.observe($('#sheet'), { attributes: true });
  };
  $$('.member[data-id]', el).forEach((row) => {
    const id = row.dataset.id;
    $('.m-name', row).oninput = (e) => later('m-' + id, () => store.patch(id, { name: e.target.value.trim() }));
    $('[data-pill]', row).onclick = () => editInstruments(id);
    $('[data-del]', row).onclick = () => {
      store.remove(id); renderMembers(el);
      toast('Member moved to Bin', { label: 'Undo', fn: () => { store.restore(id); renderMembers(el); } });
    };
  });
  $('#add-m', el).onsubmit = (e) => {
    e.preventDefault();
    const id = store.uuid();
    store.put('member', id, { name: e.target.name.value.trim(), instruments: [], roles: '', sort: ms.length });
    renderMembers(el);
    editInstruments(id);
  };
}

// ---------- Settings ----------
function renderSettings(el) {
  const b = store.band();
  const binCount = ['song', 'setlist', 'member'].reduce((n, k) => n + store.list(k, { deleted: true }).length, 0);
  const t = store.devicePrefs.theme, ug = b.prefs?.ug || 'official';
  const empty = !store.list('member').length && !store.list('song').length;
  el.innerHTML = `<div class="page">
    <div class="page-head"><h1>Settings</h1></div>
    <section class="card">
      <h3>Band</h3>
      <input class="title-input small" id="bname" value="${esc(b.name)}" maxlength="80">
      <p class="muted">Anyone with this code can view and edit the band.</p>
      <div class="code">${esc(b.code)}</div>
      <div class="btn-row"><button class="btn small primary" id="share-link">Share join link</button>
        <button class="btn small" id="copy-code">Copy code</button></div>
    </section>
    <section class="card">
      <h3>Appearance</h3>
      <div class="seg" id="theme">${[['auto', 'Device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button data-v="${v}" class="${t === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      <h3>Ultimate Guitar search</h3>
      <div class="seg" id="ug">${[['official', 'Official'], ['community', 'Community']].map(([v, l]) => `<button data-v="${v}" class="${ug === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      <p class="muted">Used by "Find on UG" when a song has no UG link yet. Applies to the whole band.</p>
    </section>
    <section class="card">
      <h3>Instruments</h3>
      <p class="muted">The list everyone picks from on members and songs.</p>
      <div class="pills" id="inst">${bandInstruments().map((n, i) => `<span class="pill on">${esc(n)}<button type="button" data-rmi="${i}" aria-label="Remove ${esc(n)}">${icon.close}</button></span>`).join('')}</div>
      <form class="add-inst" id="inst-add"><input name="n" placeholder="Add an instrument" maxlength="30"><button class="icon-btn primary" aria-label="Add">${icon.plus}</button></form>
    </section>
    <section class="card">
      <a class="row plain" href="#/bin"><span class="grow"><b>Bin</b><small>Deleted items stay for 30 days</small></span><span class="count">${binCount}</span></a>
      <button class="row plain" id="sync-now"><span class="grow"><b>Sync now</b><small id="last-sync"></small></span></button>
      ${empty ? `<button class="row plain" id="starter"><span class="grow"><b>Add starter data</b><small>Example members, 2 songs, 1 set list</small></span></button>` : ''}
    </section>
    <section class="card">
      <h3>Bands on this device</h3>
      <div class="list">${store.myBands().map((x) => `<button class="row plain" data-code="${esc(x.code)}"><span class="grow"><b>${esc(x.name)}</b><small>${esc(x.code)}</small></span>${x.code === b.code ? `<span class="tick">${icon.check}</span>` : ''}</button>`).join('')}</div>
      <div class="btn-row"><a class="btn small" href="#/welcome">Create or join a band</a>
        <button class="btn small danger" id="leave">Remove this band from device</button></div>
    </section>
    <p class="muted center small">Setlist v1.3.1</p>
  </div>`;
  const ls = store.status.lastSync;
  $('#last-sync', el).textContent = store.status.error || (ls ? 'Last synced ' + new Date(ls).toLocaleString() : 'Not synced yet');
  $('#bname', el).oninput = (e) => later('bname', () => { if (e.target.value.trim()) { store.updateBand({ name: e.target.value.trim() }); renderChrome('settings'); } });
  $('#share-link', el).onclick = () => shareOrCopy(`Join ${b.name} on Setlist: ${joinLink(b.code)}\nCode: ${b.code}`, b.name);
  $('#copy-code', el).onclick = () => navigator.clipboard.writeText(b.code).then(() => toast('Code copied'), () => prompt('Copy this:', b.code));
  $$('#theme button', el).forEach((x) => x.onclick = () => { store.devicePrefs.theme = x.dataset.v; store.saveDevicePrefs(); applyTheme(); renderSettings(el); });
  $$('#ug button', el).forEach((x) => x.onclick = () => { store.updateBand({ prefs: { ug: x.dataset.v } }); renderSettings(el); });
  $$('[data-rmi]', el).forEach((x) => x.onclick = () => {
    const list = bandInstruments().filter((_, i) => i !== +x.dataset.rmi);
    store.updateBand({ prefs: { instruments: list } }); renderSettings(el);
  });
  $('#inst-add', el).onsubmit = (e) => {
    e.preventDefault();
    const n = e.target.n.value.trim();
    if (n && !bandInstruments().some((x) => x.toLowerCase() === n.toLowerCase())) store.updateBand({ prefs: { instruments: [...bandInstruments(), n] } });
    renderSettings(el);
  };
  $('#sync-now', el).onclick = async () => { await store.sync(); renderSettings(el); toast(store.status.error || (store.status.state === 'offline' ? 'Offline. Changes will sync when you have signal.' : 'Up to date')); };
  $('#starter', el)?.addEventListener('click', () => { addStarterData(); toast('Starter data added'); go('#/songs'); });
  $$('[data-code]', el).forEach((x) => x.onclick = () => { store.openBand(x.dataset.code); render(); });
  $('#leave', el).onclick = () => {
    const pending = store.status.pending;
    if (!confirm(`Remove ${b.name} from this device?${pending ? `\n\n${pending} change(s) haven't synced yet and will be lost.` : ''}\n\nThe band stays online. Rejoin any time with ${b.code}.`)) return;
    store.leaveBand(b.code);
    go(store.current() ? '#/songs' : '#/welcome');
  };
}

function renderBin(el) {
  const items = ['song', 'setlist', 'member'].flatMap((k) => store.list(k, { deleted: true }).map((x) => ({ ...x, _kind: k })))
    .sort((a, b) => (b._deleted_at || '').localeCompare(a._deleted_at || ''));
  const label = { song: 'Song', setlist: 'Set list', member: 'Member' };
  el.innerHTML = `<div class="page">
    <div class="page-head"><a class="icon-btn" href="#/settings" aria-label="Back">${icon.back}</a><h1>Bin</h1></div>
    <p class="muted">Anything deleted stays here for 30 days, then it's gone for good.</p>
    <div class="list">${items.length ? items.map((x) => {
      const days = Math.max(0, 30 - Math.floor((Date.now() - Date.parse(x._deleted_at)) / 864e5));
      return `<div class="row"><span class="grow"><b>${esc(x.title || x.name || 'Untitled')}</b>
        <small>${label[x._kind]} · ${days} day${days === 1 ? '' : 's'} left</small></span>
        <button class="btn small" data-restore="${x.id}">Restore</button></div>`;
    }).join('') : '<div class="empty">The Bin is empty.</div>'}</div></div>`;
  $$('[data-restore]', el).forEach((b) => b.onclick = () => { store.restore(b.dataset.restore); renderBin(el); toast('Restored'); });
}

// ---------- Start ----------
store.on('status', renderStatus);
store.on('remote', () => {
  // Another bandmate changed something. Redraw unless you're typing.
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
  if ($('#sheet').classList.contains('open')) return;
  if (location.hash.startsWith('#/play')) return; // play mode refreshes on next swipe
  render();
});
addEventListener('hashchange', () => { closeSheet(); render(); });

applyTheme();
store.init();
render();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => {});
  // A new version took over: reload once so it shows straight away (not mid-typing).
  if (navigator.serviceWorker.controller) {
    let done = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (done) return; done = true;
      const typing = document.activeElement?.matches('input, textarea, select');
      if (typing) addEventListener('hashchange', () => location.reload(), { once: true });
      else location.reload();
    });
  }
}
