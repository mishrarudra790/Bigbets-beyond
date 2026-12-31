import QRCode from 'qrcode';
import { SiteConfig, getEvent } from '../models';
import { clientUrls } from '../utils';
import { categoryOf, ensureTicketCode, qrToken } from './security';
import { TIERS, Tier } from './passes';

// The ticket is described once, as a list of drawing steps. The website paints the steps on a canvas
// (view, PNG, PDF) and the server paints the same steps into the PDF it emails, so every copy matches.

export const TICKET_W = 1800;
export const TICKET_H = 600;
const MAIN = 1350; // left 75%, QR section 25%

export type TicketFont = 'sans' | 'serif' | 'mono';
export interface TierStyle { label: string; colors: [string, string, string]; labelColor: string; font: TicketFont }
export interface TicketSettings {
  logo: string;
  /** Empty means: take the day and month from the event date. */
  dateText: string;
  supportPhone: string;
  website: string;
  tiers: Record<Tier, TierStyle>;
}

const style = (label: string, colors: [string, string, string], labelColor = '#FFFFFF'): TierStyle => ({ label, colors, labelColor, font: 'sans' });
export const TICKET_DEFAULTS: TicketSettings = {
  logo: '',
  dateText: '',
  supportPhone: '',
  website: 'abtalks.in/event',
  tiers: {
    free: style('FREE ENTRY PASS', ['#101820', '#536878', '#A7BAC7']),
    'main-stage': style('MAIN STAGE PASS', ['#141F38', '#174A89', '#168DBD'], '#F3CB6B'),
    exhibitor: style('STARTUP EXHIBITOR PASS', ['#190C2C', '#542487', '#9864D8']),
    platinum: style('PREMIUM PLATINUM PASS', ['#111111', '#363940', '#A6ABB2']),
    diamond: style('DIAMOND PARTNER | ALL-ACCESS PASS', ['#071F1C', '#075A4E', '#BAA064'], '#E6CE8E'),
  },
};

export async function ticketSettings(): Promise<TicketSettings> {
  const saved = (await SiteConfig.findOne({ key: 'ticket-templates' }))?.published as Partial<TicketSettings> | undefined;
  const tiers = Object.fromEntries(TIERS.map((t) => [t, { ...TICKET_DEFAULTS.tiers[t], ...(saved?.tiers?.[t] ?? {}) }])) as Record<Tier, TierStyle>;
  return { ...TICKET_DEFAULTS, ...(saved ?? {}), tiers };
}
export async function saveTicketSettings(s: TicketSettings) {
  await SiteConfig.updateOne({ key: 'ticket-templates' }, { published: s, publishedAt: new Date() }, { upsert: true });
}

// ---------- Text widths (the standard bold faces; Arial and Times New Roman share these measurements) ----------
const list = (s: string) => s.split(' ').map(Number);
const digits = (w: number) => Array(10).fill(w).join(' ');
const WIDTHS = {
  sans: list(`278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 ${digits(556)} 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584`),
  serif: list(`250 333 555 500 500 1000 833 278 333 333 500 570 250 333 250 278 ${digits(500)} 333 333 570 570 570 500 930 722 667 722 722 667 611 778 778 389 500 778 667 944 722 778 611 778 722 556 667 722 722 1000 722 722 667 333 278 333 581 500 333 500 556 444 556 444 333 500 556 278 333 556 278 833 556 500 556 556 444 389 333 556 500 722 500 500 444 394 220 394 520`),
};
export function textWidth(text: string, size: number, font: TicketFont, spacing = 0) {
  let units = 0;
  for (const ch of text) {
    const code = (ch.normalize('NFD')[0] ?? ch).charCodeAt(0);
    units += font === 'mono' ? 600 : WIDTHS[font][code - 32] ?? 667;
  }
  return (units * size) / 1000 + spacing * Math.max(0, [...text].length - 1);
}

export type Op =
  | { t: 'gradient'; x: number; y: number; w: number; h: number; colors: string[] }
  | { t: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; lw?: number }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string; lw: number; dash?: number[] }
  | { t: 'text'; x: number; y: number; text: string; size: number; color: string; font: TicketFont; spacing: number; max: number }
  | { t: 'qr'; x: number; y: number; cell: number; size: number; bits: string }
  | { t: 'image'; x: number; y: number; w: number; h: number; src: string };

/** The largest size at which the text fits the width, never below `min`. */
const fitSize = (text: string, width: number, size: number, min: number, font: TicketFont, spacing = 0) => {
  let s = size;
  while (s > min && textWidth(text, s, font, spacing) > width) s -= 1;
  return s;
};

/** A long name is made smaller, then wrapped on to two lines; it is never cut off. */
export function nameLines(name: string, width: number, font: TicketFont): { lines: string[]; size: number } {
  const text = name.trim().replace(/\s+/g, ' ').toUpperCase();
  const one = fitSize(text, width, 66, 44, font);
  if (textWidth(text, one, font) <= width) return { lines: [text], size: one };
  const words = text.split(' ');
  let best: string[] = [text];
  for (let i = 1; i < words.length; i += 1) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    if (best.length === 1 || Math.max(...pair.map((p) => p.length)) < Math.max(...best.map((p) => p.length))) best = pair;
  }
  if (best.length === 1) best = [text.slice(0, Math.ceil(text.length / 2)), text.slice(Math.ceil(text.length / 2))];
  return { lines: best, size: Math.min(...best.map((l) => fitSize(l, width, 46, 16, font))) };
}

/** The words of a temporary event's ticket, in place of the summit's. */
export interface TicketWords { brand: string; title: string; subtitle: string; label: string; footer: string; stub: string; scan: string }
export interface TicketContent { tier: Tier; name: string; ticketId: string; qrUrl: string; dateText: string; words?: TicketWords }

export function ticketLayout(settings: TicketSettings, c: TicketContent): Op[] {
  const s = settings.tiers[c.tier];
  const font = s.font;
  const ops: Op[] = [];
  const text = (x: number, y: number, value: string, size: number, o: { color?: string; spacing?: number; max?: number; align?: 'center' | 'right' } = {}) => {
    const spacing = o.spacing ?? 0;
    const max = o.max ?? MAIN - 140;
    const fitted = fitSize(value, max, size, 10, font, spacing);
    const width = Math.min(max, textWidth(value, fitted, font, spacing));
    const left = o.align === 'center' ? x - width / 2 : o.align === 'right' ? x - width : x;
    ops.push({ t: 'text', x: Math.round(left), y, text: value, size: fitted, color: o.color ?? '#FFFFFF', font, spacing, max });
  };

  ops.push({ t: 'gradient', x: 0, y: 0, w: MAIN, h: TICKET_H, colors: s.colors });
  if (c.tier === 'diamond') {
    // Champagne gold accents.
    ops.push({ t: 'rect', x: 24, y: 24, w: MAIN - 48, h: TICKET_H - 48, stroke: '#BAA064', lw: 3 });
    ops.push({ t: 'rect', x: 34, y: 34, w: MAIN - 68, h: TICKET_H - 68, stroke: '#BAA064', lw: 1 });
  }

  const w = c.words;
  if (!w && settings.logo) ops.push({ t: 'image', x: 72, y: 56, w: 420, h: 84, src: settings.logo });
  else text(72, 120, w ? w.brand : 'BigBets.AI', 56, { max: 600 });
  text(72, 236, w ? w.title : 'BEYOND 2027', 92, { spacing: 4 });
  text(72, 280, w ? w.subtitle : 'VIRTUAL GLOBAL AI SUMMIT', 30, { spacing: 7 });
  text(MAIN - 72, 120, c.dateText, 40, { spacing: 4, align: 'right', max: 600 });

  const { lines, size } = nameLines(c.name, MAIN - 144, font);
  if (lines.length === 1) ops.push({ t: 'text', x: 72, y: 400, text: lines[0], size, color: '#FFFFFF', font, spacing: 0, max: MAIN - 144 });
  else lines.forEach((l, i) => ops.push({ t: 'text', x: 72, y: 366 + i * Math.round(size * 1.15), text: l, size, color: '#FFFFFF', font, spacing: 0, max: MAIN - 144 }));
  text(72, 480, w ? w.label : s.label, 40, { color: s.labelColor, spacing: 3 });

  ops.push({ t: 'line', x1: 72, y1: 515, x2: MAIN - 72, y2: 515, stroke: '#FFFFFF', lw: 1 });
  text(72, 558, w ? w.footer : settings.website, 26, { max: 700 });
  if (!w && settings.supportPhone) text(MAIN - 72, 558, `SUPPORT ${settings.supportPhone}`, 24, { align: 'right', max: 500 });

  // The QR section: black, with a thin white border.
  ops.push({ t: 'rect', x: MAIN, y: 0, w: TICKET_W - MAIN, h: TICKET_H, fill: '#000000' });
  ops.push({ t: 'rect', x: MAIN + 16, y: 16, w: TICKET_W - MAIN - 32, h: TICKET_H - 32, stroke: '#FFFFFF', lw: 2 });
  ops.push({ t: 'line', x1: MAIN, y1: 20, x2: MAIN, y2: TICKET_H - 20, stroke: '#FFFFFF', lw: 4, dash: [16, 12] });
  const mid = MAIN + (TICKET_W - MAIN) / 2;
  text(mid, 72, w ? w.stub : 'BEYOND 2027', 34, { align: 'center', spacing: 3, max: 380 });

  const qr = QRCode.create(c.qrUrl, { errorCorrectionLevel: 'M' });
  const modules = qr.modules.size;
  const box = 320; // white, including a margin of at least four modules on every side
  const cell = Math.floor(box / (modules + 8));
  const inset = Math.round((box - cell * modules) / 2);
  ops.push({ t: 'rect', x: mid - box / 2, y: 98, w: box, h: box, fill: '#FFFFFF' });
  ops.push({ t: 'qr', x: mid - box / 2 + inset, y: 98 + inset, cell, size: modules, bits: Array.from(qr.modules.data as ArrayLike<number>, (b) => (b ? '1' : '0')).join('') });

  text(mid, 458, w ? w.scan : 'SCAN TO VERIFY', 24, { align: 'center', spacing: 3, max: 380 });
  text(mid, 504, 'UNIQUE TICKET ID', 17, { align: 'center', spacing: 3, max: 380, color: '#B8C0CC' });
  text(mid, 544, c.ticketId, 28, { align: 'center', spacing: 1, max: 390 });
  return ops;
}

/** "30 JANUARY", from the admin's own text or the event's date. */
export async function ticketDate(settings: TicketSettings) {
  if (settings.dateText.trim()) return settings.dateText.trim().toUpperCase();
  const { startTime, timeZone } = await getEvent();
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: timeZone || 'Asia/Kolkata' }).format(startTime).toUpperCase();
}

export const scanUrl = (token: string) => `${clientUrls[0]}/scan?t=${encodeURIComponent(token)}`;

/** A temporary event registration's ticket: the free pass design with that event's words. */
/** What a temporary event's ticket says, apart from the holder. The website, the PDF and the email all use this. */
export function eventTicketWords(event: { name: string; organizer?: string | null; platform?: string | null; startTime: Date; timeZone?: string | null }) {
  const zone = event.timeZone || 'Asia/Kolkata';
  const format = (o: Intl.DateTimeFormatOptions, locale = 'en-GB') => new Intl.DateTimeFormat(locale, { ...o, timeZone: zone }).format(event.startTime).toUpperCase();
  // The last word of the name goes on the small line under the large one.
  const name = event.name.trim().toUpperCase().split(/\s+/);
  const last = name.length > 2 ? name.pop()! : '';
  const words: TicketWords = {
    brand: event.organizer || name[0],
    title: name.join(' '),
    subtitle: [last, event.platform?.toUpperCase()].filter(Boolean).join(' · '),
    label: 'FREE ENTRY PASS',
    footer: `${format({ day: 'numeric', month: 'long', year: 'numeric' })} · ${format({ hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short' }, 'en-IN')}`, // en-IN writes IST where en-GB writes GMT+5:30
    stub: name[name.length - 1],
    scan: 'SCAN FOR EVENT',
  };
  return { words, dateText: format({ day: 'numeric', month: 'long' }) };
}

export async function eventTicket(event: { slug: string; name: string; organizer?: string | null; platform?: string | null; startTime: Date; timeZone?: string | null }, reg: { code: string; fullName: string }) {
  const settings = await ticketSettings();
  const content: TicketContent = { tier: 'free', name: reg.fullName, ticketId: reg.code, qrUrl: eventUrl(event.slug), ...eventTicketWords(event) };
  return { width: TICKET_W, height: TICKET_H, ops: ticketLayout(settings, content) };
}

/** Where the code on a temporary event's ticket leads. */
export const eventUrl = (slug: string) => `${clientUrls[0]}/events/${slug}`;

/** A confirmed booking's own ticket. Returns null until the booking is confirmed. Asking again never changes the ticket ID. */
export async function ticketFor(reg: any) {
  const ticketId = await ensureTicketCode(reg);
  if (!ticketId) return null;
  const settings = await ticketSettings();
  const tier = (await categoryOf(reg)) as Tier;
  const content: TicketContent = { tier, name: reg.fullName, ticketId, qrUrl: scanUrl(qrToken(reg)), dateText: await ticketDate(settings) };
  return { ticketId, tier, label: settings.tiers[tier].label, settings, ops: ticketLayout(settings, content) };
}
