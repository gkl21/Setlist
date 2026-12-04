// Example data for a new, empty band. Used by "Add starter data" in Settings. Rename or delete in the app.
import * as store from './store.js';

export const MEMBERS = [
  ['Singer', ['Lead Vox']],
  ['Guitarist', ['E Gtr']],
  ['Bassist', ['Bass']],
  ['Drummer', ['Drums']],
  ['Keys player', ['Keys']],
];

export const SONGS = [
  { title: 'Example song', artist: 'Example artist', key: 'G', tuning: 'Standard', status: 'doing' },
  { title: 'Jam in A', artist: 'Original', key: 'Am', tuning: 'Standard', status: 'back' },
];

export function addStarterData() {
  const ids = MEMBERS.map(([name, instruments], i) => {
    const id = store.uuid();
    store.put('member', id, { name, instruments, roles: instruments.join(' · '), sort: i });
    return id;
  });
  const songIds = SONGS.map((s) => {
    const id = store.uuid();
    store.put('song', id, { ...s, capo: '', bpm: '', spotify_url: '', ug_url: '', lyrics: '', notes: '',
      lineup: ids.map((member_id) => ({ member_id, instruments: [] })) });
    return id;
  });
  const today = new Date().toISOString().slice(0, 10);
  store.put('setlist', store.uuid(), { name: 'First rehearsal', date: today, venue: '', notes: '',
    items: songIds.map((song_id) => ({ song_id })) });
}
