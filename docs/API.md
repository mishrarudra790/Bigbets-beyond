# API reference

Base path `/api`. JSON in and out.

```json
{ "success": true, "data": {}, "meta": {} }
{ "success": false, "error": { "code": "VALIDATION", "message": "…", "details": [] } }
```

Status codes: 200, 201, 400, 401, 403, 404, 409 (conflict, sold out, room full), 413, 422 (validation), 429, 500.

**Auth levels**
- **Public**
- **Participant**: header `X-Access-Token` (from registration or the emailed link)
- **Admin**: cookie from login; every write also needs `X-CSRF-Token`. Roles in brackets; superadmin always passes.

While the event is unpublished, speakers, agenda, rooms and tickets return empty to the public.

## Authentication
| Method | Path | Auth | Body |
|---|---|---|---|
| POST | /auth/login | Public | `email, password` → `csrfToken` |
| POST | /auth/logout | Admin | |
| GET | /auth/me | Admin | |
| POST | /auth/forgot-password | Public | `email` |
| POST | /auth/reset-password | Public | `token, password` |

## Registrations
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | /registrations | Public | `fullName, email, mobile, country, organization, designation, linkedin?, category, ticketId, password` (8+ characters) |
| POST | /registrations/login | Public | `email, password` → `registrationId, accessToken` |
| GET | /registrations/:id | Participant (public ID) or Admin | |
| GET | /registrations/:id/join | Participant | confirmed and assigned only |
| POST | /registrations/access-link | Public | `email`; sends the private link |
| GET | /registrations | Admin | `search, country, ticketId, status, unassigned=true, page, limit` |
| PATCH | /registrations/:id/status | Admin [manager] | `status: approved \| rejected` (`:id` is the database id) |

`category`: Senior Professional, Founder / Entrepreneur, AI Expert / Researcher, Student, Other.

## Speakers, agenda, rooms, tickets
| Method | Path | Auth |
|---|---|---|
| GET | /speakers, /speakers/:id | Public |
| POST, PUT, DELETE | /speakers, /speakers/:id | Admin [manager] |
| POST | /uploads (multipart `image`, ≤2 MB JPG/PNG/WebP) | Admin [manager] |
| GET | /uploads/:id | Public |
| GET | /agenda | Public |
| POST, PUT, DELETE | /agenda, /agenda/:id | Admin [manager] |
| GET | /rooms, /rooms/:id | Public (participants and meeting link only for admins) |
| POST, PUT | /rooms, /rooms/:id | Admin [manager]; `capacity` 20–25 |
| POST | /rooms/:id/assign | Admin [manager]; `registrationId` (database id), `remove?` |
| GET | /tickets | Public |
| POST, PUT, DELETE | /tickets, /tickets/:id | Admin [manager]; delete refused if used |

- Speaker: `name, designation, organization, country, image, biography, linkedin, order, sessionIds[]`
- Session: `title, description, category, speakerId, roomId, startTime, endTime` (ISO 8601)
- Room: `name, description, qaInfo, leaderId, capacity, sessionId, meetingUrl`
- Ticket: `name, benefits[], capacity, bookingDeadline, enabled, order`

## Table cards
| Method | Path | Auth |
|---|---|---|
| GET | /tables | Participant (`X-Registration-Id` and `X-Access-Token`); no meeting links |
| GET | /tables/:id/join | Participant; returns `meetingUrl` |
| GET | /admin/tables | Admin |
| POST, PUT, DELETE | /admin/tables, /admin/tables/:id | Admin [manager] |

Card: `name, designation, organization, description, image, meetingUrl, enabled, order`

## Legal and consent
| Method | Path | Auth |
|---|---|---|
| GET | /legal | Public: current policies |
| POST | /registrations/:id/consent | Participant: accept current versions |
| PATCH | /registrations/:id/consent | Participant: change optional consents |
| GET | /admin/policies | Admin: all versions |
| POST | /admin/policies/:type (`terms, privacy, refund, disclaimer`) | Admin [manager] |
| PUT | /admin/paid-registration | Admin [superadmin] |
| GET | /admin/consents, /admin/reports?type=consents | Admin |

`POST /registrations` also requires `acceptTerms, acceptPrivacy, termsVersion, privacyVersion`, and takes optional `communicationConsent, recordingConsent`.

## Event and contact
| Method | Path | Auth |
|---|---|---|
| GET | /event | Public |
| PUT | /event | Admin [manager] |
| POST | /contact | Public: `name, email, subject, message` |

## Admin
| Method | Path | Auth |
|---|---|---|
| GET | /admin/dashboard | Admin |
| GET | /admin/reports?type=registrations\|countries\|rooms&format=json\|csv\|xlsx | Admin |
| GET | /admin/activity (audit, email and contact logs) | Admin |
| POST | /admin/broadcast `type: event_reminder \| joining_instructions` | Admin [manager] |
| POST | /admin/users | Admin [superadmin] |

`GET /health` is the liveness check.
