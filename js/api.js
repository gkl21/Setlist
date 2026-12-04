// Talks to the Supabase database functions (see supabase/schema.sql).
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export class BandNotFound extends Error {}

async function rpc(fn, args) {
  const headers = { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY };
  // Legacy anon keys are JWTs and also go in Authorization. New publishable keys do not.
  if (SUPABASE_ANON_KEY.startsWith('eyJ')) headers.Authorization = 'Bearer ' + SUPABASE_ANON_KEY;
  const res = await fetch(SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/rpc/' + fn, {
    method: 'POST', headers, body: JSON.stringify(args),
  });
  if (!res.ok) {
    let msg = 'Server error ' + res.status;
    try { msg = (await res.json()).message || msg; } catch {}
    if (/band code not found/i.test(msg)) throw new BandNotFound(msg);
    if (/wrong passcode/i.test(msg)) msg = 'Wrong passcode.';
    if (/could not find the function|schema cache/i.test(msg)) msg = 'Database not set up yet. Run supabase/schema.sql in the Supabase SQL Editor.';
    throw new Error(msg);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export const createBand = (name, passcode) => rpc('create_band', { p_name: name, p_passcode: passcode });
export const joinBand = (code) => rpc('join_band', { p_code: code });
export const syncBand = (code, changes, since) =>
  rpc('sync', { p_code: code, p_changes: changes, p_since: since });
