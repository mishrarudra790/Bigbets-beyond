# Virtual AI Event Summit 2027

Full-stack event site for ABTalksOnAI × ABTech: public website, approval-based registration, seat holds, Razorpay / Stripe payments, virtual rooms, email notifications and an admin dashboard.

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

`npm run seed` adds placeholder speakers, rooms, sessions and tickets for development. Every record is named "Sample…" (tickets are flagged `isSample`) and the script refuses to run with `NODE_ENV=production`. Ticket prices in the seed are placeholders. `npm run seed:clear` removes the sample content.

## How bookings work

| Case | On submit | Seat | Becomes confirmed when |
|---|---|---|---|
| Free application | `pending` | taken on approval | an admin approves |
| Paid ticket | `pending_payment`, 15-minute hold | taken immediately | payment is verified |
| Paid ticket with "needs approval" | same | same | payment is verified **and** an admin approves |

- Unpaid holds expire and release their seat.
- A payment that arrives after expiry is honoured if a seat remains, otherwise marked `refund_due` and the participant is emailed.
- Rejecting a paid registration marks it `refund_due`. **Refunds are never automatic**: issue them in Payments.
- One active registration per email address.

## Admin roles

`superadmin` everything · `manager` content, registrations, rooms, tickets, broadcasts · `finance` refunds · `viewer` read only. There is no public admin sign-up; the first account comes from `npm run init-admin`, further ones from **Activity → Add admin user**.

## Security summary

bcrypt password hashes; JWT in an HTTP-only cookie with server-side revocation on logout; CSRF header on admin writes; role checks; Zod validation; Mongo operator sanitising; rate limits; Helmet; CORS allow-list; signature checks for payments and raw-body webhooks; amounts taken only from the database; CSV formula-injection guard; image uploads checked by file signature; audit log. Card data never touches this application.

Participants have no password. Their booking page is opened with a private link sent by email, so anyone holding the link can view that booking and join its room.

## Current limits

- Email is sent from the API process with no retry queue. Failures appear in **Activity → Email log**.
- Hold expiry and the 24-hour reminder run inside the API, so use an always-on instance.
- Admin users can be added but not edited or removed from the dashboard (`init-admin` resets a super admin).
- No privacy policy, terms or refund policy pages. Add them before going live; payment providers require them.
