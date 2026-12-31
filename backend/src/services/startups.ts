import { ShowcaseSettings, Startup } from '../models';

// What the AI Startup Showcase shows, and where. Used by its own routes and by the "what is on screen" answer.
export const PUBLIC_STARTUP = { status: 'published', active: true, archived: false } as const;
export const showcaseSettings = async () => (await ShowcaseSettings.findOne({ key: 'main' }).lean()) ?? new ShowcaseSettings().toObject();
export const shownOn = (s: { enabled: boolean; hiddenEvents: unknown[] }, eventId: unknown) => s.enabled && !s.hiddenEvents.some((id) => String(id) === String(eventId));

/** Whether the event's website has a showcase to show: it is switched on and at least one startup is public. */
export async function showcaseOn(eventId: unknown) {
  return shownOn(await showcaseSettings(), eventId) && Boolean(await Startup.exists(PUBLIC_STARTUP));
}
