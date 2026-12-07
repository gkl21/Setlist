import { UG_SEARCH } from './config.js';

const q = (song) => [song.title, song.artist].filter(Boolean).join(' ').trim();

export function spotifySearchUrl(song) {
  return 'https://open.spotify.com/search/' + encodeURIComponent(q(song));
}

export function ugSearchUrl(song, mode = 'official') {
  const tpl = UG_SEARCH[mode] || UG_SEARCH.community;
  return tpl.replace('{q}', encodeURIComponent(q(song)));
}

// Returns { type, id } for a Spotify track/album/playlist link, or null.
export function parseSpotify(url) {
  if (!url) return null;
  const m = String(url).match(/(?:open\.spotify\.com\/(?:intl-[a-z]+\/)?|spotify:)(track|album|playlist)[/:]([A-Za-z0-9]{10,})/);
  return m ? { type: m[1], id: m[2] } : null;
}

export function spotifyEmbedUrl(url) {
  const s = parseSpotify(url);
  return s ? `https://open.spotify.com/embed/${s.type}/${s.id}` : null;
}

export function cleanUrl(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^spotify:/.test(u)) {
    const s = parseSpotify(u);
    return s ? `https://open.spotify.com/${s.type}/${s.id}` : u;
  }
  return /^https?:\/\//i.test(u) ? u : 'https://' + u;
}

// Reads artist and title from a UG song link, e.g.
// tabs.ultimate-guitar.com/tab/oasis/dont-look-back-in-anger-chords-6097 -> Oasis / Don't Look Back in Anger.
const SMALL = new Set(['a', 'an', 'and', 'the', 'of', 'in', 'on', 'to', 'for', 'at', 'by', 'or', 'with', 'from']);
const FIX = { dont: "Don't", cant: "Can't", wont: "Won't", im: "I'm", ive: "I've", ill: "I'll", id: "I'd", youre: "You're",
  isnt: "Isn't", aint: "Ain't", doesnt: "Doesn't", didnt: "Didn't", thats: "That's", its: "It's", lets: "Let's", i: 'I' };
const words = (slug, title) => slug.split('-').filter(Boolean).map((w, i) => {
  if (FIX[w] && !(w === 'its' || w === 'ill' || w === 'id')) return FIX[w];
  if (title && i > 0 && SMALL.has(w)) return w;
  return w.charAt(0).toUpperCase() + w.slice(1);
}).join(' ');

export function parseUgUrl(url) {
  const m = String(url || '').match(/ultimate-guitar\.com\/tab\/([a-z0-9-]+)\/([a-z0-9-]+?)(?:-(?:ver-\d+-)?)?(?:-(?:chords|tabs?|ukulele-chords|ukulele|bass|drums|power|official|guitar-pro|video)(?:-ver-\d+)?)?-\d+(?:$|[/?#])/i);
  if (!m) return null;
  return { artist: words(m[1].toLowerCase(), false), title: words(m[2].toLowerCase(), true) };
}
