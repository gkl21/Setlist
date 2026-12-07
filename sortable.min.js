// Keys and instruments.
import * as store from './store.js';

// ---------- Keys ----------
export const NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const ALIAS = { Db: 'C#', 'D#': 'Eb', Gb: 'F#', 'G#': 'Ab', 'A#': 'Bb', Cb: 'B', 'B#': 'C', Fb: 'E', 'E#': 'F' };

export function parseKey(k) {
  const m = String(k || '').trim().match(/^([A-Ga-g])([#b♯♭]?)\s*(m|min|minor|maj|major)?$/);
  if (!m) return null;
  let note = m[1].toUpperCase() + m[2].replace('♯', '#').replace('♭', 'b');
  note = ALIAS[note] || note;
  return { note, minor: !!m[3] && m[3].startsWith('m') && !m[3].startsWith('maj') };
}

export const formatKey = (note, minor) => (note ? note + (minor ? 'm' : '') : '');

export function stepKey(key, by) {
  const p = parseKey(key);
  if (!p) return 'C';
  const i = NOTES.indexOf(p.note);
  return formatKey(NOTES[(i + by + 12) % 12], p.minor);
}

// ---------- Instruments ----------
export const DEFAULT_INSTRUMENTS = ['Lead Vox', 'BV', 'Acoustic Gtr', 'E Gtr', 'Lead Gtr', 'Rhythm Gtr', 'Bass', 'Drums',
  'Percussion', 'Keys', 'Synth', 'Harmonica', 'Sax', 'Trumpet'];

export const bandInstruments = () => {
  const list = store.band()?.prefs?.instruments;
  return Array.isArray(list) ? list : DEFAULT_INSTRUMENTS;
};

export const splitRoles = (s) => String(s || '').split(/\s*(?:\/|,|\+|&|·)\s*/).map((x) => x.trim()).filter(Boolean);

// A member's usual instruments (older data kept them as text in "roles").
export const usualInstruments = (m) => (Array.isArray(m?.instruments) ? m.instruments : splitRoles(m?.roles));

// What a member plays on a song. An empty list means "their usual".
export const songInstruments = (entry, member) => {
  const own = Array.isArray(entry?.instruments) ? entry.instruments : splitRoles(entry?.role);
  return own.length ? own : usualInstruments(member);
};

export const joinInstruments = (list) => list.join(' · ');
