import { EventSettings, Registration, getEvent } from '../models';
import { notifyEvent, queueMail } from './email';
import { currentState } from './eventMode';

/** Emails every confirmed participant who has not declined event updates. Returns the number queued. */
export async function broadcast(type: 'event_reminder' | 'joining_instructions') {
  const regs = await Registration.find({ registrationStatus: 'approved', 'consent.communication': { $ne: false } }).populate<{ roomId: any }>('roomId', 'name');
  queueMail(async () => {
    // Sequential on purpose to stay within SMTP rate limits.
    for (const reg of regs) await notifyEvent(type, reg, reg.roomId?.name);
  });
  return regs.length;
}

/** Sends the reminder once, within 24 hours of the start. The atomic claim stops duplicate sends. */
export async function sendDueReminder(now = new Date()) {
  const event = await getEvent();
  const msLeft = event.startTime.getTime() - now.getTime();
  if (!event.published || msLeft <= 0 || msLeft > 24 * 3600_000) return false;
  const claimed = await EventSettings.findOneAndUpdate({ key: 'main', reminderSentAt: null }, { reminderSentAt: now });
  if (!claimed) return false;
  await broadcast('event_reminder');
  return true;
}

export function startScheduler() {
  const tick = () => {
    sendDueReminder().catch((e) => console.error('Reminder failed', e));
    currentState().catch((e) => console.error('Scheduled Event Mode change failed', e));
  };
  tick();
  return setInterval(tick, 60_000);
}
