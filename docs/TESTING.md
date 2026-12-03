# Testing

## Automated
```powershell
cd backend; npm test
```
Runs against a temporary real MongoDB replica set (downloaded on first run). Covers: admin sign-in, route protection and CSRF; creating ticket, speaker, session and room; publishing; approval-based booking, assignment, join and emails; instant confirmation and seat release on rejection; 12 concurrent registrations for 3 seats; concurrent room assignment; reports and CSV safety; injection, upload and logout checks.

Not covered by automated tests: the real SMTP service, and the frontend.

```powershell
cd frontend; npm run build
```

## Manual walkthrough
1. Sign in at `/admin/login`.
2. **Tickets**: create one that needs approval and one that does not. **Speakers**: add one with a photo. **Rooms**: create one with a meeting link.
3. **Event & Agenda**: add a session, tick Published, save.
4. In a private window open `/register` and choose the approval ticket. Confirm it stays pending.
5. Email text and links are printed in the API console when SMTP is not configured.
6. Admin **Registrations**: open the participant, approve, assign the room.
7. Participant booking page: **Join room**.
8. **Reports**: export CSV and Excel.
9. Register another email with the other ticket and confirm it is confirmed at once.
