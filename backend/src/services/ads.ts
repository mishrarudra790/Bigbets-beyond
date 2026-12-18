import { Ad, AdSettings, AdStat, AdViewer, Registration, Sponsor, SponsorCategory, AD_PLACEMENTS, AdPlacement } from '../models';

/** Every place an advertisement can appear, with its built-in rotation speed. */
export const PLACEMENTS: Record<AdPlacement, { label: string; group: string; rotationSec: number; size: string; kind: 'logos' | 'vertical' | 'banner' | 'badge' | 'ticker' | 'inline' }> = {
  presenting: { label: 'Homepage – Presenting & Diamond Partners', group: 'Homepage', rotationSec: 5, size: 'Sponsor logos in a row (the sponsor logo is used)', kind: 'logos' },
  'stage-left': { label: 'Main Stage – Left side banner', group: 'Homepage', rotationSec: 8, size: '300 × 600 px (vertical)', kind: 'vertical' },
  'stage-right': { label: 'Main Stage – Right side banner', group: 'Homepage', rotationSec: 8, size: '300 × 600 px (vertical)', kind: 'vertical' },
  banner: { label: 'Virtual Lobby – Horizontal advertisement', group: 'Homepage', rotationSec: 8, size: '1200 × 200 px (image, GIF or video)', kind: 'banner' },
  rooms: { label: 'Small Rooms', group: 'Homepage', rotationSec: 8, size: 'Sponsor logo shown as “Powered by”', kind: 'badge' },
  'startup-zone': { label: 'Startup Zone', group: 'Homepage', rotationSec: 8, size: 'Sponsor logo shown as “In Partnership with”', kind: 'badge' },
  ticker: { label: 'Live News Ticker', group: 'Homepage', rotationSec: 0, size: 'Title text and link (shown in the Live Updates strip)', kind: 'ticker' },
  partners: { label: 'Partners & Sponsors section', group: 'Homepage', rotationSec: 5, size: 'Sponsor logos in a row (the sponsor logo is used)', kind: 'logos' },
  footer: { label: 'Website footer', group: 'Everywhere', rotationSec: 5, size: 'Sponsor logos in the footer (the sponsor logo is used)', kind: 'logos' },
  'startup-fair': { label: 'Startup Fair', group: 'Other pages', rotationSec: 8, size: '1200 × 200 px', kind: 'inline' },
  'guest-rooms': { label: 'Exclusive Guest & Investor Interaction Rooms', group: 'Other pages', rotationSec: 8, size: '1200 × 200 px', kind: 'inline' },
  'small-room': { label: 'Individual Small Rooms', group: 'Other pages', rotationSec: 8, size: 'Sponsor logo on a room card; choose one room or all', kind: 'badge' },
  'session-break': { label: 'Live Session Breaks', group: 'Other pages', rotationSec: 10, size: '1200 × 200 px, or a promotional video', kind: 'inline' },
  awards: { label: 'Awards & Prize Distribution Ceremony', group: 'Other pages', rotationSec: 8, size: '1200 × 200 px', kind: 'inline' },
  agenda: { label: 'Event Agenda', group: 'Other pages', rotationSec: 8, size: '1200 × 200 px', kind: 'inline' },
  booking: { label: 'Booking Confirmation page', group: 'Other pages', rotationSec: 8, size: '1200 × 200 px', kind: 'inline' },
};

export type PlacementSetting = { rotationSec: number; enabled: boolean };

export async function placementSettings(): Promise<Record<AdPlacement, PlacementSetting>> {
  const saved = ((await AdSettings.findOne({ key: 'main' }))?.placements ?? {}) as Partial<Record<AdPlacement, Partial<PlacementSetting>>>;
  return Object.fromEntries(AD_PLACEMENTS.map((k) => [k, { rotationSec: saved[k]?.rotationSec ?? PLACEMENTS[k].rotationSec, enabled: saved[k]?.enabled ?? true }])) as Record<AdPlacement, PlacementSetting>;
}

type AdLike = { active?: boolean; status?: string; startsAt?: Date | null; endsAt?: Date | null };
/** Showing on the website right now: switched on, published and inside its dates. */
export function adState(a: AdLike, now = Date.now()): 'live' | 'draft' | 'paused' | 'inactive' | 'scheduled' | 'expired' {
  if (a.status === 'draft') return 'draft';
  if (a.status === 'paused') return 'paused';
  if (!a.active) return 'inactive';
  if (a.startsAt && a.startsAt.getTime() > now) return 'scheduled';
  if (a.endsAt && a.endsAt.getTime() <= now) return 'expired';
  return 'live';
}

// ---------- Sponsorship categories ----------
export const BUILT_IN_CATEGORIES = [
  ['title-sponsor', 'Title Sponsor'], ['presenting-partner', 'Presenting Partner'], ['diamond-partner', 'Diamond Partner'], ['technology-partner', 'Technology Partner'],
  ['media-partner', 'Media Partner'], ['startup-ecosystem-partner', 'Startup Ecosystem Partner'], ['awards-partner', 'Awards Partner'], ['community-partner', 'Community Partner'],
] as const;
export const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
export async function allCategories() {
  const custom = await SponsorCategory.find().sort({ order: 1, name: 1 }).lean();
  return [...BUILT_IN_CATEGORIES.map(([key, name]) => ({ key, name, custom: false })), ...custom.map((c) => ({ key: c.key, name: c.name, custom: true }))];
}

// ---------- Who may advertise ----------
export type SponsorStatus = 'ok' | 'inactive' | 'unpaid' | 'not-started' | 'ended';
type SponsorLike = { _id: unknown; active?: boolean; startsAt?: Date | null; endsAt?: Date | null; paymentStatus?: string; registrationRef?: string };

/**
 * Whether each sponsor may advertise now: switched on, inside the sponsorship dates, and paid.
 * Payment counts when the organisers marked it paid (or complimentary), or when the sponsor's own Sponsorship Pass booking is approved and paid.
 */
export async function sponsorStatuses(sponsors: SponsorLike[], now = Date.now()): Promise<Map<string, SponsorStatus>> {
  const refs = [...new Set(sponsors.map((s) => s.registrationRef).filter(Boolean) as string[])];
  const paidPass = new Set<string>(refs.length ? (await Registration.find({ registrationId: { $in: refs }, registrationStatus: 'approved', 'payment.status': 'paid' }).select('registrationId').lean()).map((r) => r.registrationId) : []);
  return new Map(sponsors.map((s) => {
    const status: SponsorStatus = !s.active ? 'inactive'
      : s.startsAt && s.startsAt.getTime() > now ? 'not-started'
      : s.endsAt && s.endsAt.getTime() <= now ? 'ended'
      : !(s.paymentStatus === 'paid' || s.paymentStatus === 'complimentary' || (s.registrationRef && paidPass.has(s.registrationRef))) ? 'unpaid'
      : 'ok';
    return [String(s._id), status];
  }));
}

export type AdStatus = ReturnType<typeof adState> | 'awaiting-approval' | 'rejected' | 'awaiting-payment' | 'sponsor-off' | 'sponsor-scheduled' | 'sponsor-ended';
/** The ad's state including the sponsor's payment and the approval of its material. Only 'live' ads are shown. */
export function adStatus(a: AdLike & { approval?: string }, sponsor: SponsorStatus | undefined, now = Date.now()): AdStatus {
  const state = adState(a, now);
  if (state !== 'live') return state;
  if (a.approval && a.approval !== 'approved') return a.approval === 'rejected' ? 'rejected' : 'awaiting-approval';
  if (!sponsor) return 'sponsor-off';
  return sponsor === 'ok' ? 'live' : sponsor === 'unpaid' ? 'awaiting-payment' : sponsor === 'inactive' ? 'sponsor-off' : sponsor === 'not-started' ? 'sponsor-scheduled' : 'sponsor-ended';
}

export const dayOf = (d = new Date()) => d.toISOString().slice(0, 10);

// ---------- Analytics ----------
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 10000) / 100 : 0);

export interface Range { from: string; to: string }
export function readRange(from?: unknown, to?: unknown): Range {
  const ok = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
  const end = ok(to) || dayOf();
  return { from: ok(from) || dayOf(new Date(Date.parse(end) - 29 * 86400000)), to: end };
}

export async function adAnalytics(range: Range, sponsorId?: string) {
  const [sponsors, allAds] = await Promise.all([Sponsor.find().lean(), Ad.find(sponsorId ? { sponsorId } : {}).lean()]);
  const sstatus = await sponsorStatuses(sponsors as SponsorLike[]);
  const sponsorName = new Map(sponsors.map((s) => [String(s._id), s.name]));
  const ids = allAds.map((a) => a._id);
  const inRange = { adId: { $in: ids }, day: { $gte: range.from, $lte: range.to } };
  const [byAd, daily, viewers] = await Promise.all([
    AdStat.aggregate([{ $match: inRange }, { $group: { _id: '$adId', impressions: { $sum: '$impressions' }, clicks: { $sum: '$clicks' }, videoStarts: { $sum: '$videoStarts' }, videoCompletes: { $sum: '$videoCompletes' } } }]),
    AdStat.aggregate([{ $match: inRange }, { $group: { _id: '$day', impressions: { $sum: '$impressions' }, clicks: { $sum: '$clicks' } } }, { $sort: { _id: 1 } }]),
    AdViewer.aggregate([{ $match: { adId: { $in: ids }, lastAt: { $gte: new Date(`${range.from}T00:00:00Z`), $lt: new Date(Date.parse(range.to) + 86400000) } } }, { $group: { _id: { adId: '$adId' }, n: { $sum: 1 } } }]),
  ]);
  const stat = new Map(byAd.map((r) => [String(r._id), r]));
  const unique = new Map(viewers.map((r) => [String(r._id.adId), r.n as number]));
  const distinctViewers = ids.length
    ? (await AdViewer.distinct('viewer', { adId: { $in: ids }, lastAt: { $gte: new Date(`${range.from}T00:00:00Z`), $lt: new Date(Date.parse(range.to) + 86400000) } })).length
    : 0;

  const empty = { impressions: 0, clicks: 0, videoStarts: 0, videoCompletes: 0 };
  const row = (r: typeof empty) => ({ ...r, ctr: pct(r.clicks, r.impressions), completionRate: pct(r.videoCompletes, r.videoStarts) });
  const sum = (rows: (typeof empty)[]) => rows.reduce((t, r) => ({ impressions: t.impressions + r.impressions, clicks: t.clicks + r.clicks, videoStarts: t.videoStarts + r.videoStarts, videoCompletes: t.videoCompletes + r.videoCompletes }), { ...empty });

  const ads = allAds.map((a) => {
    const s = stat.get(String(a._id)) ?? empty;
    return {
      id: String(a._id), title: a.title || '(no title)', placement: a.placement, placementLabel: PLACEMENTS[a.placement as AdPlacement]?.label ?? a.placement,
      sponsorId: String(a.sponsorId), sponsor: sponsorName.get(String(a.sponsorId)) ?? 'Deleted sponsor', state: adStatus(a as AdLike & { approval?: string }, sstatus.get(String(a.sponsorId))),
      impressions: s.impressions, clicks: s.clicks, videoStarts: s.videoStarts, videoCompletes: s.videoCompletes,
      uniqueViewers: unique.get(String(a._id)) ?? 0, ctr: pct(s.clicks, s.impressions), completionRate: pct(s.videoCompletes, s.videoStarts),
    };
  }).sort((a, b) => b.impressions - a.impressions);

  const group = (key: 'sponsorId' | 'placement') => {
    const map = new Map<string, typeof ads>();
    for (const a of ads) map.set(a[key], [...(map.get(a[key]) ?? []), a]);
    return [...map.entries()].map(([k, list]) => ({ key: k, ads: list.length, liveAds: list.filter((a) => a.state === 'live').length, ...row(sum(list)) }));
  };
  const sponsorRows = group('sponsorId').map((g) => ({ ...g, name: sponsorName.get(g.key) ?? 'Deleted sponsor' })).sort((a, b) => b.impressions - a.impressions);
  const placementRows = group('placement').map((g) => ({ ...g, name: PLACEMENTS[g.key as AdPlacement]?.label ?? g.key })).sort((a, b) => b.impressions - a.impressions);

  const total = sum(ads);
  const liveAds = ads.filter((a) => a.state === 'live');
  const liveSponsorIds = new Set(liveAds.map((a) => a.sponsorId));
  return {
    range,
    totals: {
      totalSponsors: sponsors.filter((s) => !sponsorId || String(s._id) === sponsorId).length,
      activeSponsors: sponsors.filter((s) => sstatus.get(String(s._id)) === 'ok' && (!sponsorId || String(s._id) === sponsorId)).length,
      scheduledAds: ads.filter((a) => a.state === 'scheduled').length,
      expiredAds: ads.filter((a) => a.state === 'expired').length,
      sponsorsWithLiveAds: liveSponsorIds.size,
      activeAds: liveAds.length,
      ...row(total),
      uniqueViewers: distinctViewers,
    },
    ads, sponsors: sponsorRows, placements: placementRows,
    daily: daily.map((d) => ({ day: d._id as string, impressions: d.impressions as number, clicks: d.clicks as number })),
  };
}
