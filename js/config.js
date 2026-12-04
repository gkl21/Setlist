// Setlist settings. The only file you should need to edit.

// From Supabase: Project Settings > API (or Data API / API Keys).
export const SUPABASE_URL = 'https://hivutdiqymuvmgwcfudm.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_-Z_rAkrTCrFil6ANcA68Lw_7iZruJTj';

// Ultimate Guitar search links. {q} is replaced with "title artist".
// Official currently uses the plain search too. To fix it: search UG in a browser,
// turn on the Official filter, and paste the address bar here with the search words swapped for {q}.
export const UG_SEARCH = {
  community: 'https://www.ultimate-guitar.com/search.php?search_type=title&value={q}',
  official: 'https://www.ultimate-guitar.com/search.php?search_type=title&value={q}',
};
