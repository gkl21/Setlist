-- Sets (or changes) the passcode needed to create a new band.
-- 1. Replace CHANGE-ME below with your passcode (keep the quote marks).
-- 2. Paste into Supabase > SQL Editor > New query, then click Run.
-- Only a scrambled (bcrypt) copy is stored. Don't share the passcode in chat or in the code.

set search_path = public, extensions;

do $$
declare new_passcode text := 'CHANGE-ME';
begin
  if new_passcode = 'CHANGE-ME' or length(new_passcode) < 6 then
    raise exception 'Put your own passcode (6+ characters) in place of CHANGE-ME first.';
  end if;
  insert into app_settings (id, create_hash) values (1, crypt(new_passcode, gen_salt('bf')))
  on conflict (id) do update set create_hash = excluded.create_hash;
end $$;
