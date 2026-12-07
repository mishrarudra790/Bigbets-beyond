# Deployment (Vercel)

One Vercel project serves both the website and the API from the same address. These files have been run locally but not yet deployed.

## 1. Import the project
Import the repository in Vercel. Leave **Root Directory** as the repository root; `vercel.json` sets the install, build and output settings.

## 2. Environment variables

| Name | Value |
|---|---|
| `NODE_ENV` | `production` |
| `MONGODB_URI` | Atlas connection string (the same one as `backend/.env` keeps existing data) |
| `CLIENT_URL` | `https://beyond.bigbets.ai` |
| `JWT_SECRET` | random, 32+ characters |
| `LINK_SECRET` | a different random value, 32+ characters |
| `CRON_SECRET` | a third random value |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `CONTACT_EMAIL` | optional; no email is sent without SMTP |

Generate a random value with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Leave `VITE_API_URL` unset.

## 3. Database access
Vercel has no fixed outbound addresses, so Atlas **Network Access** must allow `0.0.0.0/0`. Use a long random database password, and turn on backups. In Vercel **Settings → Functions**, pick the region closest to the Atlas cluster.

## 4. Domain
Vercel **Settings → Domains**: add `beyond.bigbets.ai`. In Hostinger DNS add a `CNAME` named `beyond` with the target Vercel shows.

## Limits of this hosting
- The event reminder is checked twice a day by Vercel Cron and sends within the 24 hours before the start.
- Bulk emails must finish within the function's 300 seconds. With several hundred participants, check the email log afterwards.
- Request rate limits are counted per function instance, so they are weaker than on a single server.
- Vercel's Hobby plan is for non-commercial use.

## Before opening registration
- [ ] Admin password is long and unique
- [ ] Emails arrive and their links open the site
- [ ] Sample data absent; real speakers, tickets, deadlines and meeting links entered
- [ ] Privacy policy and terms reviewed
