# Alfaisal Atlas

Indoor campus navigation for students, with an admin panel for maintaining the map.
Plain HTML, CSS and JavaScript. No build step. Backend: Supabase.

See GUIDE.md for the full step-by-step setup and hosting.

## Try it with no setup

Serve the folder and open it. Leave `config.js` empty and the app runs in demo mode with sample data stored in your browser.

    cd alfaisal-atlas
    python3 -m http.server 8000

Open http://localhost:8000 and choose Student or Admin.

## Connect Supabase

1. Create a project at supabase.com.
2. In the SQL editor, run these files in order:
   - `supabase/01_schema.sql`
   - `supabase/02_security.sql`
   - `supabase/03_storage_realtime.sql`
3. In Authentication, enable email sign-in. To limit sign-ups to university addresses, add a check on `auth.users.email` in a `before insert` trigger.
4. In Project Settings, API, copy the project URL and the anon public key into `config.js`.
5. Open the app and create your account.
6. Make yourself admin by running `supabase/04_make_admin.sql` in the SQL editor. It promotes the first account that registered, so run it right after step 5.
7. Sign in, open Admin, Data, and press Load sample campus. Or build your own: upload SVG plans, add rooms, draw paths.

Never put the service role key in `config.js`. The anon key is safe because row level security decides what each account can do.

## What each role can do

| Action | Student | Admin |
| --- | --- | --- |
| Search, view plans, get routes | yes | yes |
| Record an anonymous trip time | yes | yes |
| Edit rooms, paths, plans | no | yes |
| See the live trip feed | no | yes |

Trips store only the two room codes, the duration and the time. No user id.

## Adding your real floor plans

1. Export each floor as SVG. Give every room shape an id (for example `room-B-1-05`).
2. Use presentation attributes such as `fill` and `stroke`. `<style>` blocks, scripts and event handlers are removed on purpose.
3. Admin, Plans: pick the building and floor, upload the file.
4. Admin, Rooms: select a room, set its SVG element id (Pick shape), place its door, save.
5. Admin, Paths: add points along corridors, link them, and add stairs, lift and entrance points. Stairs and lift points on different floors join when they share a link key. Entrance points join across buildings when they share a key.

Rooms flagged with ! on the Rooms tab have no matching shape on the current plan.

Each upload is a new version. Plans > Make live rolls back.

## Files

| File | Job |
| --- | --- |
| `index.html`, `style.css` | page and look |
| `config.js` | Supabase URL and anon key |
| `business.js` | the Business wing (two floors: BG.01 to BG.35 on the ground floor, B1.01 to B1.10 on the first, five along each curved wall and kept out of the marked red area) drawn from your plan |
| `data.js` | builds the campus used by demo mode and Load sample campus |
| `api.js` | all Supabase calls, offline cache, demo store |
| `route.js` | path graph and shortest route |
| `map.js` | SVG loading, cleaning, pan and zoom, overlay |
| `admin.js` | admin panel |
| `app.js` | login, search, route screen |
| `sw.js` | lets the app open offline |
| `supabase/*.sql` | database, security rules, storage, realtime |

## Offline

The service worker keeps the app files. After one online visit the app also keeps the campus data, every plan it has loaded, and any trips it could not send. Offline it shows "Saved copy" and sends queued trips when the connection returns. Admin edits need a connection.

## Known limits

- Supabase calls were tested against a stand-in, not a live project. Run the setup once and check each admin action.
- No camera AR and no automatic positioning. Students press I am here on a room to set their start.
- Offline storage is browser storage and a service worker, not SQLite.
- Supabase hashes passwords with bcrypt, not Argon2.
- The API returns at most 1000 rows per query by default. A campus with more than 1000 rooms or path points needs paging in `fetchCampus`.
- Routes use the shortest walk. Lifts are avoided unless Step-free is on or nothing else works.
