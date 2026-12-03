# Deployment

These files are prepared for deployment but have not been deployed or run against live services.

## 1. MongoDB Atlas
Create a cluster (a replica set, which Atlas always is), a database user, and allow your API host's outbound IPs. Use the `mongodb+srv://…/ai_summit` string as `MONGODB_URI`. Turn on backups.

## 2. API on Render (or Railway)
Render: **New → Blueprint** and select the repository; `render.yaml` is used. Fill in the unset variables (see `backend/.env.example`). `CLIENT_URL` is the Vercel URL. The API refuses to start in production with weak secrets.

Railway: root directory `backend`, build `npm ci --include=dev && npm run build`, start `npm start`, same variables.

Create the first admin once, from the service shell, with `ADMIN_EMAIL` and `ADMIN_PASSWORD` set for that command only:

```bash
ADMIN_EMAIL=you@yourdomain.com ADMIN_PASSWORD='a-long-unique-password' npm run init-admin:prod
```

## 3. Frontend on Vercel
Root directory `frontend`, framework Vite. **Edit `frontend/vercel.json`** and replace `REPLACE-WITH-YOUR-API` with your API host. Leave `VITE_API_URL` empty: the rewrite keeps the admin cookie first-party.

If you call the API cross-origin instead, set `VITE_API_URL`, `COOKIE_SAMESITE=none` and `TRUST_PROXY=1`. Some browsers block that cookie, so the rewrite is preferred.

After deploying, check that rate limiting sees real client IPs; adjust `TRUST_PROXY` if all visitors share one limit.

## 4. Email
Set the SMTP variables, and configure SPF and DKIM for the sending domain.

## Before opening registration
- [ ] Emails arrive and their links open the site
- [ ] Sample data absent; real speakers, tickets, deadlines and meeting links entered
- [ ] Privacy policy and terms published
