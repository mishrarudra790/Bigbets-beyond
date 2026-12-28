import { SiteConfig } from '../models';
import { audit } from '../middleware';
import { AppError, handler, ok } from '../utils';
import { siteView } from '../services/eventMode';
import { HOME_SECTIONS, homepageSchema } from '../validators';

/** What the homepage shows until the Super Admin publishes something else. */
export const HOMEPAGE_DEFAULTS = {
  hero: {
    kicker: 'BEYOND 2027',
    subKicker: 'VIRTUAL GLOBAL AI SUMMIT',
    line1: 'One Global Stage.',
    line2: 'Infinite Possibilities.',
    description: 'Bringing together the brightest minds in AI, technology, entrepreneurship and investment.',
    registerText: 'Register Now',
    registerUrl: '/register',
    exploreText: 'Explore Speakers',
    exploreUrl: '/#speakers',
    countdownLabel: 'Countdown to BEYOND 2027',
    animation: true,
  },
  sections: HOME_SECTIONS.map((key) => ({ key, visible: true })),
};
type Homepage = typeof HOMEPAGE_DEFAULTS;

/** Saved settings merged over the defaults; a section added later is appended instead of vanishing. */
function merge(saved: Partial<Homepage> | undefined): Homepage {
  const sections = [...(saved?.sections ?? [])];
  for (const key of HOME_SECTIONS) if (!sections.some((s) => s.key === key)) sections.push({ key, visible: true });
  return { hero: { ...HOMEPAGE_DEFAULTS.hero, ...(saved?.hero ?? {}) }, sections };
}

async function view() {
  const doc = await SiteConfig.findOne({ key: 'homepage' });
  const published = merge(doc?.published);
  return { draft: doc?.draft ? merge(doc.draft) : published, published, publishedAt: doc?.publishedAt ?? null };
}

/** The 3D venue at the top of the homepage. It is on until the Super Admin closes it. */
async function venueView() {
  const doc = await SiteConfig.findOne({ key: 'venue3d' });
  return { enabled: doc?.published?.enabled !== false, changedBy: String(doc?.published?.by ?? ''), changedAt: doc?.publishedAt ?? null };
}
export const adminGetVenue = handler(async (_req, res) => ok(res, await venueView()));
export const adminSaveVenue = handler(async (req, res) => {
  const { enabled } = req.body as { enabled: boolean };
  await SiteConfig.updateOne({ key: 'venue3d' }, { published: { enabled, by: req.admin!.email }, publishedAt: new Date() }, { upsert: true });
  await audit(req, enabled ? 'venue3d.activate' : 'venue3d.close', 'homepage');
  ok(res, await venueView());
});

export const getHomepage = handler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const [{ published }, venue, site] = await Promise.all([view(), venueView(), siteView(req)]);
  // The venue belongs to the summit's opening, so nothing of it is loaded while that is hidden.
  // It walks through the guests, the stage and the networking floors, so it steps aside when one of them is hidden.
  const opening = site.mode === 'summit' && (['homepage', 'hero', 'speakers', 'stage', 'qa', 'experts', 'startups', 'networking'] as const).every((p) => site.visibility![p]);
  ok(res, { ...published, venue3d: venue.enabled && opening, site });
});
export const adminGetHomepage = handler(async (_req, res) => ok(res, await view()));

export const adminSaveHomepage = handler(async (req, res) => {
  const parsed = homepageSchema.safeParse(req.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new AppError(422, `${issue.path.join('.')}: ${issue.message}`, 'VALIDATION_ERROR');
  }
  const publish = req.query.publish === 'true';
  await SiteConfig.updateOne({ key: 'homepage' }, { draft: parsed.data, ...(publish ? { published: parsed.data, publishedAt: new Date() } : {}) }, { upsert: true });
  await audit(req, publish ? 'homepage.publish' : 'homepage.draft', 'homepage');
  ok(res, await view());
});
