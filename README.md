# Virtual AI Event Summit 2027

Full-stack event site for ABTalksOnAI × ABTech: public website, instant registration, free ticketing, virtual rooms, email notifications and an admin dashboard.

- `frontend/` React, Vite, TypeScript, Tailwind CSS, React Router, Framer Motion
- `backend/` Express, TypeScript, MongoDB (Mongoose), JWT, Nodemailer
- `docs/` [API](docs/API.md) · [Deployment](docs/DEPLOYMENT.md) · [Testing](docs/TESTING.md)

## Run locally

Needs Node 20 or newer. No MongoDB install is needed: `dev:db` downloads and runs one on first use.

```powershell
cd backend; npm install; Copy-Item .env.example .env
```

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (10+ characters) in `backend/.env`. Blank secrets fall back to built-in development values; production refuses to start without real ones.

Run these in three terminals, from `backend`, `backend` and `frontend`:

```powershell
npm run dev:db
```

```powershell
npm run init-admin; npm run seed; npm run dev
```

```powershell
npm install; npm run dev
```

Site: http://localhost:5173 · Admin: http://localhost:5173/admin/login

The event starts **unpublished**. Sign in, open **Event & Agenda**, tick **Published** and save.

## Sample data versus live data

`npm run seed` adds placeholder speakers, rooms, sessions and tickets for development. Every record is named "Sample…" (tickets are flagged `isSample`) and the script refuses to run with `NODE_ENV=production`. `npm run seed:clear` removes the sample content.

## How bookings work

All tickets are free; the site takes no payments. There is no approval step: registering takes a seat and confirms it at once. Participants set a password (8+ characters) and log in at `/login`.

- Rejecting a registration releases its seat and room.
- One active registration per email address.

## Admin roles

`superadmin` everything · `manager` content, registrations, rooms, tickets, broadcasts · `viewer` read only. There is no public admin sign-up; the first account comes from `npm run init-admin`, further ones from **Activity → Add admin user**.

## Security summary

bcrypt password hashes; JWT in an HTTP-only cookie with server-side revocation on logout; CSRF header on admin writes; role checks; Zod validation; Mongo operator sanitising; rate limits; Helmet; CORS allow-list; CSV formula-injection guard; image uploads checked by file signature; audit log.

Participants log in with email and password, or open the private link sent by email; anyone holding that link can view the booking and join its room.

## Current limits

- Email is sent from the API process with no retry queue. Failures appear in **Activity → Email log**.
- The 24-hour reminder runs inside the API, so use an always-on instance.
- Admin users can be added but not edited or removed from the dashboard (`init-admin` resets a super admin).
- The policy pages ship with draft text. Have it reviewed, then publish your own versions in **Admin → Legal** before going live.
