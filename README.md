# Setlist

Songs, line-ups and set lists for your band. Runs in any browser, installs to a phone home screen, and works with no signal.

## Set up (once)

1. **Supabase** (free database)
   - Sign up at supabase.com and create a project (Sydney region).
   - Open SQL Editor > New query, paste in everything from `supabase/schema.sql`, and click Run.
   - Go to Project Settings > API. Copy the Project URL and the anon / publishable key into `js/config.js`.
   - Never use the `service_role` / secret key in this app.

2. **GitHub Pages** (free hosting)
   - Create a public repo called `setlist`.
   - Add file > Upload files, then drag in everything in this folder.
   - Settings > Pages > Source: Deploy from a branch > `main` / root > Save.
   - After a minute the app is live at `https://<your-username>.github.io/setlist/`.

3. **Start the band**
   - Open the link, tap "Start a new band", then Settings > Share join link and post it in the group chat.
   - On a new band, Settings > Add starter data loads example members and two example songs.

## Install on a phone

- iPhone: open the link in Safari > Share > Add to Home Screen.
- Android: open it in Chrome > menu > Install app (or Add to Home screen).

## Updating

Upload the changed files to GitHub. Also change `VERSION` in `sw.js` (e.g. `setlist-v2`) so phones pick up the new version. It appears on the second open.

## Ultimate Guitar search

`js/config.js` holds the UG search links. To check the Official one: search UG in a browser, turn on the Official filter, and copy the address bar into `UG_SEARCH.official` with the search words replaced by `{q}`.
