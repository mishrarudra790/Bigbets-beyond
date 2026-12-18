import { SiteConfig } from '../models';
import { audit } from '../middleware';
import { AppError, handler, ok } from '../utils';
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

export const getHomepage = handler(async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  ok(res, (await view()).published);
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
