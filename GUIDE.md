# Put Alfaisal Atlas online with Supabase

Two parts: set up the database (Supabase), then put the site on a web address (hosting). Do them in this order.

## Part 1: Supabase

1. **Create the project.** Sign in at supabase.com, press New project, pick a name, a strong database password and the nearest region. Wait about two minutes. This gives you a Postgres database, user login, file storage and live updates.
2. **Run `supabase/01_schema.sql`.** Open SQL Editor, New query, paste the file, press Run. It creates the tables: profiles (one row per account, with a role), buildings, map_versions (each uploaded plan), nav_nodes and nav_edges (the path graph), rooms, and traversal_data (anonymous trip times). It also adds a trigger that makes a student profile whenever someone signs up.
3. **Run `supabase/02_security.sql`.** This turns on row level security. Signed-in users can read buildings, rooms, paths and plans. Only admins can change them. Anyone signed in can add a trip, and only admins can read trips. This is what lets the public key sit safely in the website.
4. **Run `supabase/03_storage_realtime.sql`.** It creates a private storage bucket called `maps` for the SVG plans, with the same read and write rules, and turns on live updates for trips and plan versions.
5. **Turn on email sign-in.** Authentication, Providers, Email should be on. For a demo, under Authentication, Sign In / Providers (or Settings), switch off Confirm email so new accounts can sign in at once. Leave it on for real use.
6. **Copy your keys.** Project Settings, API. Copy the Project URL and the anon public key. Never copy the service_role key.
7. **Edit `config.js`.** Put the URL and the anon key between the quotes:

       var SUPABASE_URL = 'https://xxxx.supabase.co';
       var SUPABASE_ANON_KEY = 'eyJ...';

   Once these are filled in, the app stops using demo mode and talks to your project.
8. **Create your account.** Open the app (Part 2, or locally), press Create account, and register with your email.
9. **Make yourself admin.** Back in SQL Editor, run `supabase/04_make_admin.sql`. It promotes the first account that registered, so run it before anyone else signs up. Sign out and back in.
10. **Load the campus.** Sign in, open Admin, Data, press Load sample campus. This writes the Business wing (both floors, rooms, paths, stairs) and uploads both plans into storage.
11. **Check it.** Sign in as a student on a phone (new account), search a room, get a route. In Admin, Live trips shows finished routes as they happen.

## Part 2: Put the site online (so you do not need the files)

Supabase does not serve web pages, so the site goes on a free static host. The app has no build step, so any of these works. You need to upload the folder once; after that it lives on the host.

**Easiest, Netlify Drop**
1. Finish Part 1 step 7 first so `config.js` has your keys.
2. Go to app.netlify.com/drop and drag the whole `alfaisal-atlas` folder onto the page.
3. You get an https address like `https://random-name.netlify.app`. Open it on any phone or computer. You can rename it under Site settings.

**GitHub Pages**
1. Make a GitHub repository and upload the files.
2. Settings, Pages, deploy from the main branch, root folder.
3. Your address is `https://yourname.github.io/repo-name/`.

**Cloudflare Pages or Vercel** also work: create a project, upload the folder, no build command, output folder is the root.

Then tell Supabase the address: Authentication, URL Configuration, set Site URL to your https address. This makes sign-up emails link back to your site.

Why https matters: phones only allow the offline service worker on https, and the free hosts above give it to you.

## Showing it off without Supabase

If you leave `config.js` empty and host the folder, the site runs in demo mode: Continue as student, or sign in as admin with `admin@alfaisal.edu` and `atlas-admin`. It works on any device, but data is saved per browser and nothing is shared between devices. Use this for a quick show and the Supabase setup for the real thing.

## Phone tips

- Open the https address, then Share or the browser menu, Add to Home Screen. It opens like an app.
- Open it once online. After that it opens offline and shows Saved copy.

## If something fails

- Sign in says invalid: confirm the account exists in Authentication, Users, and that confirm-email is off or the link was clicked.
- Rooms or plans are blank after signing in: run step 10 as the admin.
- Admin tab missing: step 9 did not apply. Check Table Editor, profiles, role = admin.
- You see an old version after updating: reload twice, or clear the site data.
