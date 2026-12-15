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
`roomrequests`, `roommessages`, `stagequestions`, `announcements`, `stagepresences`, `stats`, `stagebanners`.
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
The stage is a clickable banner, not an embedded player. In **Admin → Virtual Room Management → Main Stage Settings**
the Super Admin uploads a 16:9 image (PNG/JPG/WebP, up to 5 MB, 1920 x 1080 recommended), picks the platform
(YouTube Live, Zoom, Riverside, Google Meet, Microsoft Teams or another https link), pastes the link, chooses the
status (Upcoming / Live / Completed), the button text and play icon, then saves and publishes. A preview shows what a
confirmed attendee will see. The link opens in a new tab on that platform.

* No published image: the default "not live yet" message is shown.
* Image but no active link: the image is shown, not clickable (Upcoming also says access opens later).
* Image and link switched on: the whole banner is a link for logged-in, confirmed attendees; visitors are sent to log in.
* The link itself is only sent by the server to confirmed attendees, and only while "Make the banner clickable" is on.
  Links must be public https addresses (no localhost, no embedded passwords).
* Managers can edit and save; only the Super Admin can publish or unpublish.
Stage sessions (title, speaker, schedule, questions, announcements, recordings) still work under "Main AI Stage".

## Roles
Existing roles are used: **Super Admin** creates, edits, publishes, duplicates, deletes rooms and changes capacity;
**Manager** opens/starts/pauses/closes rooms, handles join requests, removes participants, edits the stage banner and sessions and posts
announcements; **Viewer** is read-only. Every permission is checked on the server.
Separate login accounts for guests and moderators are not built: moderators are a name on the room.

## Environment variables
`JITSI_DOMAIN`, `JITSI_APP_ID`, `JITSI_APP_SECRET` (all optional). Nothing else is new.
