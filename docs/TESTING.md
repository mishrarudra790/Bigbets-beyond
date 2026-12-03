# Testing

## Automated
```powershell
cd backend; npm test
```
Runs against a temporary real MongoDB replica set (downloaded on first run). Covers: admin sign-in, route protection and CSRF; creating ticket, speaker, session and room; publishing; paid booking through verification, webhook replay and bad signatures, approval, room assignment, join and emails; free applications; 12 concurrent buyers for 3 seats; hold expiry; late payment; failed payment, wrong amount and refund; concurrent room assignment; reports and CSV safety; injection, upload and logout checks.

Not covered by automated tests: the real Razorpay, Stripe and SMTP services, and the frontend.

```powershell
cd frontend; npm run build
```

## Manual walkthrough (sandbox payments)
1. Sign in at `/admin/login`.
2. **Tickets**: create a paid ticket. **Speakers**: add one with a photo. **Rooms**: create one with a meeting link.
3. **Event & Agenda**: add a session, tick Published, save.
4. In a private window open `/register`, choose the paid ticket, then **Simulate failure**, then pay again successfully.
5. Note the confirmation. Email text and links are printed in the API console when SMTP is not configured.
6. Admin **Registrations**: open the participant, approve if pending, assign the room.
7. Participant booking page: **Join room**.
8. **Payments**: refund it. **Reports**: export CSV and Excel.
9. Register with a free ticket and confirm it stays pending until approved.
