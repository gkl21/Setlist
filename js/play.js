// Play mode: one song at a time, swipe through the set list.
import * as store from './store.js';
import { esc, icon, setSequence, toast } from './app.js';
import { spotifySearchUrl, ugSearchUrl, cleanUrl } from './links.js';
import { songInstruments, joinInstruments } from './music.js';
import { formatLyrics } from './chords.js';

let wakeLock = null;
let scrollRaf = null;
let cleanup = [];

async function keepAwake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.onrelease = () => (wakeLock = null); } } catch {}
}
function onVisible() { if (!document.hidden && location.hash.startsWith('#/play')) keepAwake(); }
document.addEventListener('visibilitychange', onVisible);

function stopScroll() { cancelAnimationFrame(scrollRaf); scrollRaf = null; }

export function leavePlay() {
  stopScroll();
  cleanup.forEach((fn) => fn());
  cleanup = [];
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

export function renderPlay(el, setId, idx) {
  leavePlay();
  const set = store.get(setId);
  const seq = set ? setSequence(set) : [];
  if (!seq.length) { location.replace('#/sets'); return; }
  let i = Math.min(Math.max(0, parseInt(idx, 10) || 0), seq.length - 1);
  const { song: s, label } = seq[i];
  const next = seq[i + 1];
  const prefs = store.devicePrefs;
  const mode = prefs.playView === 'lyrics' ? 'lyrics' : 'info';
  const ugMode = store.band().prefs?.ug || 'official';
  const members = new Map(store.list('member').map((m) => [m.id, m]));
  const lineup = (s.lineup || []).filter((l) => members.has(l.member_id))
    .map((l) => ({ name: members.get(l.member_id).name, role: joinInstruments(songInstruments(l, members.get(l.member_id))) }));
  const facts = [['Key', s.key], ['Tuning', s.tuning], ['Capo', Number(s.capo) > 0 ? s.capo : ''], ['BPM', s.bpm]].filter(([, v]) => v);
  const strip = facts.length ? `<div class="fact-strip">${facts.map(([k, v]) => `<span class="${k === 'Key' ? 'is-key' : ''}"><small>${k}</small>${esc(v)}</span>`).join('')}</div>` : '';
  const ugHref = s.ug_url ? cleanUrl(s.ug_url) : ugSearchUrl(s, ugMode);
  const spHref = s.spotify_url ? cleanUrl(s.spotify_url) : spotifySearchUrl(s);
  const ly = formatLyrics(s.lyrics);

  el.innerHTML = `<div class="play ${mode}">
    <header class="play-top">
      <a class="icon-btn" href="#/set/${setId}" aria-label="Close">${icon.close}</a>
      <div class="play-pos">${label ? esc(label) + ' · ' : ''}${i + 1} / ${seq.length}</div>
      <div class="seg small" id="mode"><button data-v="info" class="${mode === 'info' ? 'on' : ''}">Info</button><button data-v="lyrics" class="${mode === 'lyrics' ? 'on' : ''}">Lyrics</button></div>
    </header>
    <div class="play-body" id="pbody">
      <div class="play-title"><h1>${esc(s.title)}</h1>${s.artist ? `<p>${esc(s.artist)}</p>` : ''}</div>
      ${mode === 'info' ? `
        ${s.notes ? `<div class="play-notes">${esc(s.notes)}</div>` : ''}
        ${strip}
        <div class="play-links">
          <a class="btn big" href="${esc(ugHref)}" target="_blank" rel="noopener">${s.ug_url ? 'Chords on UG' : 'Find on UG'} ${icon.ext}</a>
          <a class="btn big" href="${esc(spHref)}" target="_blank" rel="noopener">${s.spotify_url ? 'Spotify' : 'Find on Spotify'} ${icon.ext}</a>
        </div>
        ${lineup.length ? `<div class="play-lineup">${lineup.map((l) => `<div><b>${esc(l.name)}</b><span>${esc(l.role)}</span></div>`).join('')}</div>` : ''}
      ` : `
        ${strip}
        ${s.notes ? `<p class="notes-line">${esc(s.notes.split('\n')[0])}</p>` : ''}
        ${s.lyrics ? `<pre class="lyrics-text${ly.hasChords ? ' mono' : ''}" style="font-size:${prefs.lyricsSize}px">${ly.html}</pre>`
          : `<div class="empty">No lyrics yet. <a href="#/song/${s.id}">Add them to the song</a> or use <a href="${esc(ugHref)}" target="_blank" rel="noopener">UG</a>.</div>`}
        <div class="lyrics-pad"></div>
      `}
    </div>
    ${mode === 'lyrics' && s.lyrics ? `<div class="scroll-bar">
        <button class="icon-btn" id="ss" aria-label="Start autoscroll">${icon.play}</button>
        <input type="range" id="speed" min="1" max="10" value="${prefs.scrollSpeed}" aria-label="Scroll speed">
        <button class="icon-btn txt" id="fminus" aria-label="Smaller text">A−</button>
        <button class="icon-btn txt" id="fplus" aria-label="Bigger text">A+</button>
      </div>` : ''}
    <footer class="play-nav">
      <button class="btn" id="prev" ${i === 0 ? 'disabled' : ''}>${icon.back}</button>
      <div class="up-next">${next ? `<small>Next${next.label !== label ? ' · ' + esc(next.label) : ''}</small><b>${esc(next.song.title)}</b>${next.song.key ? `<span class="key">${esc(next.song.key)}</span>` : ''}${next.song.tuning && next.song.tuning !== s.tuning ? `<span class="tag back">${esc(next.song.tuning)}</span>` : ''}` : '<small>Last song</small><b>That\'s the set</b>'}</div>
      <button class="btn primary" id="next" ${next ? '' : 'disabled'} aria-label="Next song"><span class="flip">${icon.back}</span></button>
    </footer>
  </div>`;

  const goTo = (n) => { if (n >= 0 && n < seq.length) location.replace(`#/play/${setId}/${n}`); };
  el.querySelector('#prev').onclick = () => goTo(i - 1);
  el.querySelector('#next').onclick = () => goTo(i + 1);
  el.querySelectorAll('#mode button').forEach((b) => b.onclick = () => {
    prefs.playView = b.dataset.v; store.saveDevicePrefs(); renderPlay(el, setId, i);
  });

  // Swipe left/right to change song.
  let sx = 0, sy = 0, t0 = 0;
  const ts = (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; t0 = Date.now(); };
  const te = (e) => {
    // Sideways scrolling of a wide chord sheet is not a swipe to the next song.
    const pre = e.target.closest?.('.lyrics-text');
    if (pre && pre.scrollWidth > pre.clientWidth + 2) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - t0 < 800) goTo(dx < 0 ? i + 1 : i - 1);
  };
  const keys = (e) => {
    if (e.target.matches('input')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') goTo(i + 1);
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') goTo(i - 1);
  };
  el.addEventListener('touchstart', ts, { passive: true });
  el.addEventListener('touchend', te, { passive: true });
  addEventListener('keydown', keys);
  cleanup.push(() => { el.removeEventListener('touchstart', ts); el.removeEventListener('touchend', te); removeEventListener('keydown', keys); });

  // Autoscroll for lyrics.
  const body = el.querySelector('#pbody');
  const ss = el.querySelector('#ss');
  if (ss) {
    let acc = 0, last = 0;
    const step = (t) => {
      if (last) {
        acc += ((t - last) / 1000) * prefs.scrollSpeed * 8; // px per second
        const whole = Math.floor(acc);
        if (whole) { body.scrollTop += whole; acc -= whole; }
        if (body.scrollTop + body.clientHeight >= body.scrollHeight - 1) { toggle(false); return; }
      }
      last = t;
      scrollRaf = requestAnimationFrame(step);
    };
    const toggle = (on) => {
      if (on) { last = 0; scrollRaf = requestAnimationFrame(step); ss.innerHTML = '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>'; ss.classList.add('on'); }
      else { stopScroll(); ss.innerHTML = icon.play; ss.classList.remove('on'); }
    };
    ss.onclick = () => toggle(!scrollRaf);
    el.querySelector('#speed').oninput = (e) => { prefs.scrollSpeed = +e.target.value; store.saveDevicePrefs(); };
    const size = (d) => {
      prefs.lyricsSize = Math.min(44, Math.max(14, prefs.lyricsSize + d));
      store.saveDevicePrefs();
      fit();
    };
    el.querySelector('#fminus').onclick = () => size(-2);
    el.querySelector('#fplus').onclick = () => size(2);
    // Touching the lyrics pauses autoscroll, so you can drag back up.
    body.addEventListener('touchstart', () => scrollRaf && toggle(false), { passive: true });
  }
  // Chord sheets: shrink the text until the widest line fits, so chords stay over the words.
  const pre = el.querySelector('.lyrics-text');
  function fit() {
    if (!pre) return;
    if (!pre.classList.contains('mono')) { pre.style.fontSize = prefs.lyricsSize + 'px'; return; }
    let px = Math.round(prefs.lyricsSize * 0.85);
    pre.style.fontSize = px + 'px';
    if (pre.scrollWidth > pre.clientWidth) px = Math.max(10, Math.floor(px * pre.clientWidth / pre.scrollWidth));
    pre.style.fontSize = px + 'px';
  }
  fit();
  addEventListener('resize', fit);
  cleanup.push(() => removeEventListener('resize', fit));
  body.scrollTop = 0;
  keepAwake();
}
