# Event Mode

Admin → **Event Management → Event Mode** (Super Admin only). It decides which event the public website shows, without a deployment.

| Mode | Visitors see |
|---|---|
| Normal Website | Opening text, About, Contact, policies, login, existing bookings |
| BEYOND – Global AI Summit | The summit website as set up in the rest of the admin (the default) |
| Temporary Event | One published temporary event, plus About, Contact, policies, login, existing bookings |

## How a temporary event looks
While one is live the public site uses the light champagne and royal blue colours, shows the organiser's name in place of the BEYOND logo, and has its own sections: live updates, speakers, guest list, agenda and registration. Choose "Listed under" on each person to put them among the speakers or on the guest list.

## How it is built
- Three new collections: `eventmodes` (one document), `tempevents`, `tempregistrations`. No existing collection is changed or migrated.
- `backend/src/services/eventMode.ts` holds the rules. `summitPart(...)` in `routes/index.ts` closes summit routes on the server while they are hidden; administrators keep access. Login, bookings, PayU's return, ticket checks, legal pages and contact are never closed.
- Schedules are stored as absolute moments and applied by the next request after they are due (and by the existing daily cron on Vercel), so no process has to stay awake.
- The meeting link is never in a public answer or an email. Only `POST /api/events/:slug/registrations/:code/join` returns it, after checking the personal key, the access rule and the time.
- Every change is recorded in the audit log.

## One participant login
The same email and password work for the summit and for temporary events (`backend/src/services/account.ts`).
- A summit booking keeps its own password, which is then used everywhere. Someone who has only registered for events has it in the `accounts` collection.
- Registering with an email that already has an account needs that account's password.
- Login, "Forgot your password?" and reset are the same pages for both. While an event is live, logging in opens the person's registration for it.
- Administrator accounts are separate.

## Rolling back
1. **The event shown:** Event Mode → *Restore previous mode*. Nothing is deleted by switching.
2. **The code:** the git tag `before-event-mode` holds the project as it was. That version ignores the three new collections, so it runs on the same database.
3. **The database:** in `backend`, `npm run backup-db` copies the database in `MONGODB_URI` to `backups/` (it only reads). `npm run restore-db -- <folder> <address of an EMPTY database>` puts a copy back; it refuses a database that holds data. Take a backup of production before deploying. The folder contains personal data: keep it private.
