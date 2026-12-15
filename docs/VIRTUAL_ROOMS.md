# Virtual rooms: Main AI Room

The attendee page is `/virtual-rooms?tab=main|qa|experts|networking`. Organisers manage everything in
**Admin → Virtual Room Management**.

## What is real-time, and how
The site runs on Vercel, which has no long-lived WebSocket connections. Updates therefore use short polling
(stage 8 s, room list 6 s, in-room 4 s, admin 5–10 s, only while the tab is visible). Room status, seat counts,
chat, hand raising, announcements and join requests all reach the other side within a few seconds without a refresh.
Moving to WebSockets later needs a host with a persistent process or a service such as Ably/Pusher.

## Database (no migration to run)
Collections are created automatically on the first start: `stagesessions`, `virtualrooms`, `roomparticipants`,
`roomrequests`, `roommessages`, `stagequestions`, `announcements`, `stagepresences`, `stats`.
The existing `speakers` collection gains optional fields (`category`, `industry`, `networkPublished`,
`profileViews`, `linkedinClicks`). Existing speakers default to `networkPublished: true`, category `Speaker`.
Nothing existing is renamed or removed. Admin actions are written to the existing audit log.

Seat capacity is enforced by one atomic update (`participantCount < capacity`), and a unique partial index
allows a person only one active room, so simultaneous joins cannot overbook (covered by `tests/virtual.test.ts`).
Seats are released on Leave, when the room closes, when an organiser removes someone, and when a browser stops
checking in for 2 minutes.

## Video provider
Each room uses one of:

* **External link** (Zoom, Google Meet, Teams): paste the link in the room. People inside the room see an
  "Open the meeting" button; the link is never sent to anyone else.
* **Jitsi (embedded)**: set `JITSI_DOMAIN` on the backend (Vercel → Environment Variables), for example
  `meet.yourdomain.com`. The server generates an unguessable room name per room. With a self-hosted Jitsi that uses
  JWT authentication also set `JITSI_APP_ID` and `JITSI_APP_SECRET`; the server then signs a short-lived,
  non-moderator token per attendee. The secret never reaches the browser.
  Without `JITSI_DOMAIN`, a Jitsi room shows a clear "video is not configured" message.

The public `meet.jit.si` service is not suitable for an event: embedded use is time-limited and needs a moderator
login. Use your own Jitsi server or a hosted Jitsi (e.g. 8x8 JaaS, which signs tokens with RS256 and is not
supported by the built-in HS256 signing).

Attendees join muted with the camera off. "Microphone allowed" and "Camera allowed" on a room control the browser
permissions given to the embedded call, and the toolbar buttons shown. Strict server-side moderation (forcing
mute, removing from the call) needs moderator tooling on your Jitsi server.

## Main AI Stage
Set the **Live stream or meeting URL** on a stage session to an embeddable https address (YouTube Live embed,
Vimeo, a Jitsi URL...). Only confirmed attendees receive it, and the player runs sandboxed. Volume and mute are
the player's own controls; the page adds fullscreen. A speaker's microphone/camera are not part of this page:
broadcasting happens in your streaming tool.

## Roles
Existing roles are used: **Super Admin** creates, edits, publishes, duplicates, deletes rooms and changes capacity;
**Manager** opens/starts/pauses/closes rooms, handles join requests, removes participants, runs the stage and posts
announcements; **Viewer** is read-only. Every permission is checked on the server.
Separate login accounts for guests and moderators are not built: moderators are a name on the room.

## Environment variables
`JITSI_DOMAIN`, `JITSI_APP_ID`, `JITSI_APP_SECRET` (all optional). Nothing else is new.
