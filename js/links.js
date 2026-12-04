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
