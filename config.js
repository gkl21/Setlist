// Formats lyrics pasted from Ultimate Guitar: chord lines, [Section] headers and plain lyric lines.

const CHORD = /^\(?[A-G](?:#|b)?(?:maj|min|m|M|dim|aug|sus|add|\+|°|ø)?\d*(?:(?:sus|add|maj|M|b|#)\d+|sus|\+|-)*(?:\/[A-G](?:#|b)?)?\)?\*?$/;
const EXTRA = /^(?:N\.?C\.?|\(?x\d+\)?|\(?\d+x\)?|-+|%|\/|\(|\)|\.{2,}|:)$/i;
const SECTION = /^\s*\[[^\]]+\]\s*$/;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function isChordLine(line) {
  // Bar lines like "|Dm7 | |Am7 |G | x4" split on bars too. A note in brackets
  // after the chords, e.g. "A (Intro lick x2)", is allowed.
  const body = line.replace(/\([^)]*[a-z][^)]*\s[^)]*\)\s*$/i, '');
  const tokens = body.split(/[\s|]+/).filter(Boolean);
  if (!tokens.length) return false;
  let chords = 0;
  for (const t of tokens) {
    if (CHORD.test(t)) chords++;
    else if (!EXTRA.test(t)) return false;
  }
  return chords > 0;
}

// Returns { html, hasChords }. html is safe to put inside a <pre>.
export function formatLyrics(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  let hasChords = false;
  const html = lines.map((line) => {
    if (SECTION.test(line)) return `<span class="sec">${esc(line.trim().slice(1, -1))}</span>`;
    if (isChordLine(line)) { hasChords = true; return `<span class="ch">${esc(line)}</span>`; }
    return esc(line);
  }).join('\n');
  return { html, hasChords };
}
