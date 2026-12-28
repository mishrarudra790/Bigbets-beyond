import ExcelJS from 'exceljs';
import { Ad, AdStat, AdViewer, AdSettings, AuditLog, AD_PLACEMENTS, AdPlacement, Sponsor, Upload } from '../models';
import { audit } from '../middleware';
import { BLANK_PLACEMENTS, PLACEMENTS, adAnalytics, adState, dayOf, placementSettings, readRange } from '../services/ads';
import { fullVisibility, siteFor } from '../services/eventMode';
import { buildPdf } from '../services/pdf';
import { AppError, handler, notFound, ok } from '../utils';

// ---------- Public ----------
/**
 * Who an ad is for. Ads made before sponsor management was removed keep their company's name and logo;
 * newer ads carry their own: the uploaded image is the logo in logo and badge areas.
 */
function ownerOf(a: any, sponsor?: any) {
  const logoArea = ['logos', 'badge'].includes(PLACEMENTS[a.placement as AdPlacement]?.kind);
  return {
    name: a.name || sponsor?.name || '',
    logo: (logoArea && a.image) || sponsor?.logo || '',
    website: a.linkUrl || sponsor?.website || '',
    tier: '',
  };
}

/** Every advertisement showing right now, grouped by placement: saved, not paused and inside its dates. */
export const publicAds = handler(async (req, res) => {
  // Event Mode: the summit's switch, or the temporary event's own.
  const site = await siteFor(req);
  if (!(site.mode === 'summit' ? site.visibility.ads : site.event && fullVisibility(site.event.visibility).ads)) return ok(res, { placements: {}, blank: [] });
  const now = new Date();
  const [settings, ads, sponsors] = await Promise.all([
    placementSettings(),
    Ad.find({ status: 'published', active: true, $and: [{ $or: [{ startsAt: null }, { startsAt: { $lte: now } }] }, { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] }] }).sort({ priority: -1, order: 1, createdAt: 1 }).lean(),
    Sponsor.find().select('name logo website').lean(),
  ]);
  const byId = new Map(sponsors.map((s) => [String(s._id), s]));
  const placements: Record<string, { rotationSec: number; ads: unknown[] }> = {};
  for (const a of ads) {
    const set = settings[a.placement as AdPlacement];
    if (!set?.enabled) continue;
    const owner = ownerOf(a, byId.get(String(a.sponsorId)));
    (placements[a.placement] ??= { rotationSec: set.rotationSec, ads: [] }).ads.push({
      id: String(a._id), placement: a.placement, format: a.format, sponsor: owner, title: a.title, description: a.description,
      image: a.image, mobileImage: a.mobileImage, video: a.video, thumbnail: a.thumbnail, autoplay: a.autoplay, muted: a.muted,
      linkUrl: owner.website, buttonText: a.buttonText,
      durationSec: a.durationSec || (a.video ? a.videoDurationSec : 0), roomId: a.roomId ? String(a.roomId) : null,
    });
  }
  res.set('Cache-Control', 'no-store');
  const blank = BLANK_PLACEMENTS.filter((k) => !placements[k] && settings[k].enabled && settings[k].showBlank);
  ok(res, { placements, blank });
});

/** Counts views, clicks and video plays. The viewer is a random id from the visitor's own browser. */
export const trackAds = handler(async (req, res) => {
  const { viewer, events } = req.body as { viewer: string; events: { adId: string; type: string }[] };
  const known = new Set((await Ad.find({ _id: { $in: [...new Set(events.map((e) => e.adId))] } }).select('_id').lean()).map((a) => String(a._id)));
  const day = dayOf();
  const inc = new Map<string, Record<string, number>>();
  const field: Record<string, string> = { impression: 'impressions', click: 'clicks', video_start: 'videoStarts', video_complete: 'videoCompletes' };
  const seen = new Set<string>();
  for (const e of events) {
    if (!known.has(e.adId)) continue;
    const c = inc.get(e.adId) ?? {};
    c[field[e.type]] = (c[field[e.type]] ?? 0) + 1;
    inc.set(e.adId, c);
    if (e.type === 'impression') seen.add(e.adId);
  }
  if (inc.size) {
    await AdStat.bulkWrite([...inc].map(([adId, c]) => ({ updateOne: { filter: { adId, day }, update: { $inc: c }, upsert: true } })));
  }
  if (seen.size) {
    await AdViewer.bulkWrite([...seen].map((adId) => ({ updateOne: { filter: { adId, viewer }, update: { $set: { lastAt: new Date() } }, upsert: true } })));
  }
  ok(res, { counted: inc.size });
});

// ---------- Super Admin: media ----------
function mediaType(b: Buffer) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (b.subarray(0, 4).toString() === 'GIF8') return 'image/gif';
  if (b.subarray(4, 8).toString() === 'ftyp') return 'video/mp4';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm';
  return null;
}

/** Banners, GIFs, logos and short videos. The file's own signature decides the type, not what the browser says. */
export const uploadAdMedia = handler(async (req, res) => {
  if (!req.file) throw new AppError(400, 'Choose a file to upload', 'NO_FILE');
  const type = mediaType(req.file.buffer);
  if (!type) throw new AppError(400, 'Use a JPG, PNG, WebP or GIF image, or an MP4 or WebM video', 'INVALID_FILE');
  const upload = await Upload.create({ data: req.file.buffer, contentType: type });
  await audit(req, 'ad.media', upload.id, { type });
  ok(res, { url: `/api/uploads/${upload.id}`, type: type.startsWith('video') ? 'video' : 'image' }, 201);
});

/** The fields worth showing in the history, compared before and after a change. */
const WATCH = ['name', 'format', 'placement', 'sponsorId', 'title', 'description', 'image', 'mobileImage', 'video', 'thumbnail', 'linkUrl', 'buttonText', 'durationSec', 'priority', 'order', 'startsAt', 'endsAt', 'active', 'status', 'publishMode', 'approval', 'autoplay', 'muted', 'roomId',
  ];
const changed = (before: any, after: any) => WATCH.filter((k) => JSON.stringify(before?.[k] ?? null) !== JSON.stringify(after?.[k] ?? null));

// ---------- Super Admin: advertisements ----------
const withState = (ads: any[]) => ads.map((a) => ({ ...a, state: adState(a) }));

export const adMeta = handler(async (_req, res) => {
  const settings = await placementSettings();
  ok(res, AD_PLACEMENTS.map((k) => ({ key: k, ...PLACEMENTS[k], defaultRotationSec: PLACEMENTS[k].rotationSec, ...settings[k] })));
});

export const savePlacement = handler(async (req, res) => {
  const key = req.params.key as AdPlacement;
  if (!AD_PLACEMENTS.includes(key)) throw notFound('Placement');
  await AdSettings.updateOne({ key: 'main' }, { $set: { [`placements.${key}`]: req.body } }, { upsert: true });
  await audit(req, 'ad.placement', key, req.body);
  ok(res, { key, ...req.body });
});

export const listAds = handler(async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (typeof req.query.placement === 'string' && AD_PLACEMENTS.includes(req.query.placement as AdPlacement)) filter.placement = req.query.placement;
  if (req.query.video === 'true') filter.video = { $ne: '' };
  const ads = await Ad.find(filter).sort({ priority: -1, order: 1, createdAt: 1 }).populate('sponsorId', 'name logo website active').lean();
  ok(res, withState(ads).map((a: any) => ({ ...a, sponsor: a.sponsorId ?? null, sponsorId: a.sponsorId ? String(a.sponsorId._id ?? a.sponsorId) : null })));
});

/** Saving is enough: there is no separate approval or payment step. */
function checked(body: any) {
  if (body.placement !== 'small-room') body.roomId = null;
  if (body.format === 'video' || body.format === 'external-video') body.format = /^\/api\/uploads\//.test(body.video) ? 'video' : 'external-video';
  body.approval = 'approved';
  return body;
}

export const createAd = handler(async (req, res) => {
  const body = checked(req.body);
  const ad = await Ad.create({ ...body, status: body.publishMode === 'auto' ? 'published' : 'draft' });
  await audit(req, 'ad.create', ad.id, { placement: ad.placement, name: ad.name || ad.title });
  ok(res, withState([ad.toObject()])[0], 201);
});

export const updateAd = handler(async (req, res) => {
  const body = checked(req.body);
  const before = await Ad.findById(req.params.id).lean();
  if (!before) throw notFound('Advertisement');
  const ad = await Ad.findByIdAndUpdate(req.params.id, body, { new: true });
  if (ad!.publishMode === 'auto' && ad!.status === 'draft') { ad!.status = 'published'; await ad!.save(); }
  await audit(req, 'ad.update', ad!.id, { changed: changed(before, ad!.toObject()) });
  ok(res, withState([ad!.toObject()])[0]);
});

export const adAction = handler(async (req, res) => {
  const action = req.body.action as 'publish' | 'pause' | 'resume';
  const ad = await Ad.findByIdAndUpdate(req.params.id, { status: action === 'pause' ? 'paused' : 'published' }, { new: true });
  if (!ad) throw notFound('Advertisement');
  await audit(req, `ad.${action}`, ad.id);
  ok(res, withState([ad.toObject()])[0]);
});

/** A copy of an ad, kept as a draft so it cannot go live by accident. Its statistics start from zero. */
export const duplicateAd = handler(async (req, res) => {
  const src = await Ad.findById(req.params.id).lean();
  if (!src) throw notFound('Advertisement');
  const { _id, createdAt: _c, updatedAt: _u, __v, ...rest } = src as any;
  const copy = await Ad.create({ ...rest, name: `${src.name || src.title || 'Advertisement'} (copy)`, status: 'draft', publishMode: 'manual' });
  await audit(req, 'ad.duplicate', copy.id, { from: String(src._id) });
  ok(res, withState([copy.toObject()])[0], 201);
});

export const deleteAd = handler(async (req, res) => {
  const ad = await Ad.findByIdAndDelete(req.params.id);
  if (!ad) throw notFound('Advertisement');
  await Promise.all([AdStat.deleteMany({ adId: ad._id }), AdViewer.deleteMany({ adId: ad._id })]);
  await audit(req, 'ad.delete', ad.id, { name: ad.name || ad.title, placement: ad.placement });
  ok(res, { deleted: true });
});

/** Who changed what and when, for advertisements, sponsors and categories. */
export const adHistory = handler(async (_req, res) => {
  const rows = await AuditLog.find({ action: { $regex: /^(ad|sponsor)\./ } }).sort({ createdAt: -1 }).limit(300).lean();
  ok(res, rows.map((r) => ({ _id: r._id, at: (r as any).createdAt, admin: r.adminEmail, action: r.action, target: r.target, detail: r.detail })));
});

// ---------- Super Admin: analytics and reports ----------
export const analytics = handler(async (req, res) => ok(res, await adAnalytics(readRange(req.query.from, req.query.to))));

/** Cells beginning with these characters would be run as formulas by spreadsheets. */
const safeCell = (v: unknown) => (typeof v === 'number' ? v : /^[=+\-@\t\r]/.test(String(v ?? '')) ? `'${v}` : String(v ?? ''));

export const report = handler(async (req, res) => {
  const range = readRange(req.query.from, req.query.to);
  const data = await adAnalytics(range);
  const format = String(req.query.format ?? 'xlsx');
  const t = data.totals;
  const tables = [
    { heading: 'Summary', columns: ['Measure', 'Value'], rows: [['Period', `${range.from} to ${range.to}`], ['Live advertisements', t.activeAds], ['Impressions', t.impressions], ['Unique viewers', t.uniqueViewers], ['Clicks', t.clicks], ['Click-through rate (%)', t.ctr], ['Video views', t.videoStarts], ['Video completion rate (%)', t.completionRate]] as (string | number)[][] },
    { heading: 'Placement performance', columns: ['Placement', 'Ads', 'Live ads', 'Impressions', 'Clicks', 'CTR %', 'Video views', 'Completion %'], rows: data.placements.map((p) => [p.name, p.ads, p.liveAds, p.impressions, p.clicks, p.ctr, p.videoStarts, p.completionRate]) },
    { heading: 'Advertisement performance', columns: ['Advertisement', 'Placement', 'Status', 'Impressions', 'Unique', 'Clicks', 'CTR %', 'Video views', 'Completion %'], rows: data.ads.map((a) => [a.title, a.placementLabel, a.state, a.impressions, a.uniqueViewers, a.clicks, a.ctr, a.videoStarts, a.completionRate]) },
  ];
  await audit(req, 'ad.report', 'all', { format });
  const filename = `beyond-advertisement-report-${range.from}-to-${range.to}`;
  if (format === 'pdf') {
    res.attachment(`${filename}.pdf`).type('application/pdf').send(buildPdf('BEYOND 2027 - Advertisement performance report', `${range.from} to ${range.to}`, tables));
    return;
  }
  if (format !== 'xlsx') throw new AppError(400, 'Format must be xlsx or pdf', 'BAD_REQUEST');
  const book = new ExcelJS.Workbook();
  for (const tb of tables) {
    const sheet = book.addWorksheet(tb.heading.slice(0, 30));
    sheet.addRow(tb.columns).font = { bold: true };
    sheet.addRows(tb.rows.map((r) => r.map(safeCell)));
    sheet.columns.forEach((c) => (c.width = 24));
  }
  res.attachment(`${filename}.xlsx`);
  await book.xlsx.write(res);
  res.end();
});
