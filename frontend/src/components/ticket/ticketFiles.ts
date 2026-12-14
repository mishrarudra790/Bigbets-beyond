// Builds the downloadable ticket (PNG and PDF), the calendar file and the share text.
// Everything is drawn from the same data as the on-screen ticket, so it never contains
// website navigation or buttons. No dependencies.
import { bars, barcodeText } from './code128';

export interface TicketData {
  name: string;
  ticketType: string;
  status: string;
  registrationId: string;
  eventName: string;
  tagline: string;
  dateLabel: string;
}

export const QUOTE = ['The best time to learn, build,', 'and lead with AI '] as const;
export const QUOTE_ACCENT = 'is now.';

/** Icon outlines (24x24 grid), shared by the page and the downloaded image. */
export const ICONS = {
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20c0-3.5 3.6-6 8-6s8 2.5 8 6',
  ticket: 'M3 8a2 2 0 0 0 0 4v0a2 2 0 0 1 0 4v2h18v-2a2 2 0 0 1 0-4v0a2 2 0 0 0 0-4V6H3v2ZM14 6v12',
  calendar: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM4 10h16M8 3v4M16 3v4',
  shield: 'M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3ZM9 12l2.2 2.2L15.5 10',
  id: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM9 9h6M9 13h6M9 17h3',
  check: 'm5 12.5 4.5 4.5L19 7.5',
} as const;

const W = 1200;
const H = 480;
const MAIN = 840; // 70 : 30
const SCALE = 2;
const NAVY = '#0B0F1E';
const CYAN = '#00D9FF';
const SOFT = '#AAB6CC';
const GREEN = '#34D399';

export const ticketFileName = (id: string, ext: string) => `BEYOND-Ticket-${id.replace(/[^A-Za-z0-9-]/g, '')}.${ext}`;

// ---------------------------------------------------------------------------------- drawing

function seeded(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number, align: 'left' | 'center' = 'left') {
  const widths = Array.from(text, (c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1);
  let cx = align === 'center' ? x - total / 2 : x;
  Array.from(text).forEach((c, i) => { ctx.fillText(c, cx, y); cx += widths[i] + gap; });
  return total;
}

function fit(ctx: CanvasRenderingContext2D, text: string, width: number, weight: string, size: number, min: number, family: string) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > width && s > min) { s -= 1; ctx.font = `${weight} ${s}px ${family}`; }
  return s;
}

/** Splits into at most two lines that fit, shortening with an ellipsis if it still does not. */
function twoLines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  if (ctx.measureText(text).width <= width) return [text];
  const words = text.split(/\s+/);
  let first = '';
  let i = 0;
  while (i < words.length && ctx.measureText(`${first} ${words[i]}`.trim()).width <= width) first = `${first} ${words[i++]}`.trim();
  if (!first) { // one very long word
    let n = text.length;
    while (n > 1 && ctx.measureText(text.slice(0, n)).width > width) n--;
    first = text.slice(0, n); i = 0;
    const rest = text.slice(n);
    return [first, ellipsis(ctx, rest, width)];
  }
  return [first, ellipsis(ctx, words.slice(i).join(' '), width)];
}

function ellipsis(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  let n = text.length;
  while (n > 1 && ctx.measureText(`${text.slice(0, n)}…`).width > width) n--;
  return `${text.slice(0, n)}…`;
}

function icon(ctx: CanvasRenderingContext2D, d: string, x: number, y: number, size: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(d));
  ctx.restore();
}

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('The logo could not be loaded'));
  img.src = src;
});

export async function renderTicket(data: TicketData, options: { background?: string } = {}): Promise<HTMLCanvasElement> {
  const display = '"Space Grotesk", Inter, "Segoe UI", sans-serif';
  const body = 'Inter, "Segoe UI", Arial, sans-serif';
  await Promise.all([
    document.fonts?.load(`700 40px ${display}`), document.fonts?.load(`600 16px ${body}`), document.fonts?.load(`400 14px ${body}`),
  ].filter(Boolean)).catch(() => {});
  const logo = await loadImage('/logo-mark.png');

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);
  if (options.background) { ctx.fillStyle = options.background; ctx.fillRect(0, 0, W, H); }

  // shape
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, W, H, 28);
  ctx.clip();

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, NAVY); bg.addColorStop(1, '#15112E');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glowA = ctx.createRadialGradient(660, 200, 10, 660, 200, 340);
  glowA.addColorStop(0, 'rgba(121,40,255,0.38)'); glowA.addColorStop(1, 'rgba(121,40,255,0)');
  ctx.fillStyle = glowA; ctx.fillRect(0, 0, MAIN, H);
  const glowB = ctx.createRadialGradient(300, 480, 10, 300, 480, 320);
  glowB.addColorStop(0, 'rgba(0,102,255,0.30)'); glowB.addColorStop(1, 'rgba(0,102,255,0)');
  ctx.fillStyle = glowB; ctx.fillRect(0, 0, MAIN, H);

  // network pattern
  const rnd = seeded(2027);
  const pts = Array.from({ length: 64 }, () => [rnd() * MAIN, rnd() * H]);
  ctx.lineWidth = 0.7;
  pts.forEach(([x, y], i) => pts.slice(i + 1).forEach(([x2, y2]) => {
    const d = Math.hypot(x - x2, y - y2);
    if (d < 105) { ctx.strokeStyle = `rgba(90,160,255,${0.2 * (1 - d / 105)})`; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke(); }
  }));
  pts.forEach(([x, y]) => { ctx.fillStyle = 'rgba(0,217,255,0.35)'; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill(); });

  // waves
  for (let k = 0; k < 3; k++) {
    const g = ctx.createLinearGradient(0, 0, MAIN, 0);
    g.addColorStop(0, 'rgba(121,40,255,0)'); g.addColorStop(0.5, `rgba(0,217,255,${0.16 - k * 0.04})`); g.addColorStop(1, 'rgba(0,102,255,0)');
    ctx.strokeStyle = g; ctx.lineWidth = 1.2; ctx.beginPath();
    for (let x = 0; x <= MAIN; x += 6) {
      const y = 405 + k * 11 + Math.sin(x / 95 + k) * 14;
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // stub panel
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  ctx.fillRect(MAIN, 0, W - MAIN, H);

  // ---- branding
  ctx.textBaseline = 'alphabetic';
  ctx.drawImage(logo, 52, 38, 78, 50);
  ctx.fillStyle = '#F5F7FF';
  ctx.font = `700 24px ${display}`;
  spaced(ctx, 'BEYOND', 142, 62, 5);
  ctx.fillStyle = SOFT;
  ctx.font = `600 10px ${body}`;
  spaced(ctx, 'VIRTUAL AI SUMMIT', 142, 82, 3.2);

  ctx.strokeStyle = 'rgba(0,217,255,0.45)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(56, 118, 226, 30, 15); ctx.stroke();
  ctx.fillStyle = CYAN; ctx.font = `600 11px ${body}`;
  spaced(ctx, 'GLOBAL VIRTUAL EVENT', 72, 137, 2.4);

  const words = data.eventName.split(/\s+/);
  const split = words.length >= 4 ? words.length - 2 : words.length;
  const lines = split < words.length ? [words.slice(0, split).join(' '), words.slice(split).join(' ')] : [data.eventName];
  const grad = (x0: number, x1: number) => { const g = ctx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, '#A56BFF'); g.addColorStop(0.55, '#3A9BFF'); g.addColorStop(1, CYAN); return g; };
  let ty = 218;
  lines.forEach((line, li) => {
    const size = fit(ctx, line, 470, '700', 54, 30, display);
    let x = 52;
    line.split(' ').forEach((word) => {
      const accent = (li === 0 && word === 'AI') || (li === lines.length - 1 && lines.length > 1 && word === lines[li].split(' ')[0]);
      const w = ctx.measureText(word).width;
      ctx.fillStyle = accent ? grad(x, x + w) : '#F5F7FF';
      ctx.fillText(word, x, ty);
      x += w + ctx.measureText(' ').width;
    });
    ty += size * 1.1;
  });
  ctx.fillStyle = SOFT; ctx.font = `400 16px ${body}`;
  ctx.fillText(ellipsis(ctx, data.tagline, 440), 52, ty + 12);
  ctx.fillStyle = CYAN; ctx.font = `700 22px ${display}`;
  spaced(ctx, data.dateLabel.toUpperCase(), 52, 392, 3.4);

  // big logo with glow
  ctx.save();
  ctx.shadowColor = 'rgba(121,40,255,0.9)'; ctx.shadowBlur = 50;
  ctx.drawImage(logo, 540, 62, 270, 174);
  ctx.restore();
  ctx.drawImage(logo, 540, 62, 270, 174);

  // quote
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F5F7FF'; ctx.font = `500 15px ${body}`;
  ctx.fillText(QUOTE[0], 675, 292);
  const second = QUOTE[1]; const accent = QUOTE_ACCENT;
  const w1 = ctx.measureText(second).width; const w2 = ctx.measureText(accent).width;
  const x0 = 675 - (w1 + w2) / 2;
  ctx.textAlign = 'left';
  ctx.fillText(second, x0, 314);
  ctx.font = `700 15px ${body}`;
  const ag = ctx.createLinearGradient(x0 + w1, 0, x0 + w1 + w2, 0); ag.addColorStop(0, '#3A9BFF'); ag.addColorStop(1, CYAN);
  ctx.fillStyle = ag; ctx.fillText(accent, x0 + w1, 314);

  // BEYOND line
  ctx.textAlign = 'left'; ctx.fillStyle = '#F5F7FF'; ctx.font = `600 16px ${display}`;
  const bw = spaced(ctx, 'BEYOND', 420, 446, 15, 'center');
  [[-1, 'left'], [1, 'right']].forEach(([dir]) => {
    const x1 = 420 + (dir as number) * (bw / 2 + 22); const x2 = x1 + (dir as number) * 190;
    const g = ctx.createLinearGradient(x1, 0, x2, 0); g.addColorStop(0, 'rgba(0,217,255,0.9)'); g.addColorStop(1, 'rgba(0,217,255,0)');
    ctx.save(); ctx.shadowColor = CYAN; ctx.shadowBlur = 8; ctx.strokeStyle = g; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x1, 441); ctx.lineTo(x2, 441); ctx.stroke(); ctx.restore();
  });
  ctx.fillStyle = 'rgba(170,182,204,0.75)'; ctx.font = `500 10px ${body}`;
  spaced(ctx, 'ORGANIZED BY BIGBETS.AI', 420, 466, 2.6, 'center');

  // ---- stub
  const sx = MAIN + 34; const sw = W - MAIN - 68;
  ctx.textAlign = 'left';
  ctx.font = `700 32px ${display}`;
  const ah = ctx.createLinearGradient(sx, 0, sx + sw, 0); ah.addColorStop(0, '#9B5CFF'); ah.addColorStop(0.5, '#3A8DFF'); ah.addColorStop(1, CYAN);
  ctx.fillStyle = ah; spaced(ctx, 'ADMIT ONE', sx, 66, 5);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(sx, 84); ctx.lineTo(sx + sw, 84); ctx.stroke();

  const rows: [string, string, string, string?][] = [
    ['ATTENDEE NAME', data.name, ICONS.user],
    ['TICKET TYPE', data.ticketType, ICONS.ticket],
    ['EVENT DATE', data.dateLabel, ICONS.calendar],
    ['REGISTRATION STATUS', data.status, ICONS.shield, GREEN],
    ['REGISTRATION ID', data.registrationId, ICONS.id],
  ];
  let ry = 112;
  rows.forEach(([label, value, ic, color]) => {
    ctx.strokeStyle = 'rgba(0,217,255,0.4)'; ctx.fillStyle = 'rgba(0,217,255,0.08)';
    ctx.beginPath(); ctx.arc(sx + 15, ry + 12, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    icon(ctx, ic, sx + 6, ry + 3, 18, color ?? CYAN);
    ctx.fillStyle = SOFT; ctx.font = `600 9.5px ${body}`;
    spaced(ctx, label, sx + 44, ry + 6, 1.8);
    ctx.fillStyle = color ?? '#F5F7FF';
    const tw = sw - 44 - (color ? 22 : 0);
    fit(ctx, value, tw, '600', 15, 11, body);
    const parts = label === 'ATTENDEE NAME' ? twoLines(ctx, value, tw) : [ellipsis(ctx, value, tw)];
    parts.forEach((p, i) => ctx.fillText(p, sx + 44, ry + 24 + i * 16));
    if (color) icon(ctx, ICONS.check, sx + 44 + ctx.measureText(value).width + 6, ry + 11, 16, color);
    ry += 47 + (parts.length > 1 ? 16 : 0);
  });

  // barcode on a light panel so that scanners can read it
  const by = Math.max(ry + 4, 350); const bh = H - 28 - by;
  ctx.fillStyle = '#F5F7FF'; ctx.beginPath(); ctx.roundRect(sx, by, sw, bh, 10); ctx.fill();
  const { bars: b, modules } = bars(data.registrationId);
  const quiet = 10; const unit = (sw - 24) / (modules + quiet * 2);
  ctx.fillStyle = NAVY;
  b.forEach(([x, w]) => ctx.fillRect(sx + 12 + (x + quiet) * unit, by + 9, w * unit, bh - 28));
  ctx.fillStyle = '#3A4256'; ctx.font = `500 10px ui-monospace, Consolas, monospace`; ctx.textAlign = 'center';
  ctx.fillText(barcodeText(data.registrationId), sx + sw / 2, by + bh - 7);
  ctx.textAlign = 'left';
  ctx.restore();

  // divider
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 2; ctx.setLineDash([7, 8]);
  ctx.beginPath(); ctx.moveTo(MAIN, 34); ctx.lineTo(MAIN, H - 34); ctx.stroke();
  ctx.restore();

  // border
  const border = ctx.createLinearGradient(0, 0, W, H);
  border.addColorStop(0, '#7928FF'); border.addColorStop(0.5, '#0066FF'); border.addColorStop(1, CYAN);
  ctx.save();
  ctx.strokeStyle = border; ctx.lineWidth = 3; ctx.shadowColor = 'rgba(121,40,255,0.8)'; ctx.shadowBlur = 14;
  ctx.beginPath(); ctx.roundRect(2, 2, W - 4, H - 4, 27); ctx.stroke();
  ctx.restore();
  // the semicircle notches are real holes, cut after everything else so that nothing tints them
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  [0, H].forEach((y) => { ctx.beginPath(); ctx.arc(MAIN, y, 19, 0, Math.PI * 2); ctx.fill(); });
  ctx.restore();
  // a thin clean rim around each notch
  ctx.save();
  ctx.strokeStyle = border; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(MAIN, 0, 20, 0, Math.PI); ctx.stroke();
  ctx.beginPath(); ctx.arc(MAIN, H, 20, Math.PI, Math.PI * 2); ctx.stroke();
  ctx.restore();
  return canvas;
}

// ---------------------------------------------------------------------------------- files

export const canvasToBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the file'))), type, quality));

export async function ticketPng(data: TicketData) {
  return canvasToBlob(await renderTicket(data), 'image/png');
}

/** A one-page PDF holding the ticket as a JPEG, written by hand. */
export async function ticketPdf(data: TicketData) {
  const canvas = await renderTicket(data, { background: '#080D1C' });
  const jpeg = new Uint8Array(await (await canvasToBlob(canvas, 'image/jpeg', 0.95)).arrayBuffer());
  const pageW = 842;
  const pageH = Math.round((pageW * canvas.height) / canvas.width);
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const push = (part: string | Uint8Array) => { const u = typeof part === 'string' ? enc.encode(part) : part; chunks.push(u); pos += u.length; };
  const obj = (n: number, text: string) => { offsets[n] = pos; push(`${n} 0 obj\n${text}\nendobj\n`); };
  push('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  offsets[4] = pos;
  push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
  push(jpeg);
  push('\nendstream\nendobj\n');
  const content = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`;
  obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  const xref = pos;
  push(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => `${String(offsets[n]).padStart(10, '0')} 00000 n \n`).join('')}`);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

const icsDate = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const fold = (line: string) => (line.match(/.{1,73}/g) ?? ['']).join('\r\n ');

/** An .ics calendar entry for the event. It holds the event details and the attendee's own booking page. */
export function calendarFile(args: { eventName: string; start: string; end?: string; registrationId: string; origin: string }) {
  const startOk = !Number.isNaN(new Date(args.start).getTime());
  const endOk = args.end && !Number.isNaN(new Date(args.end).getTime());
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BEYOND Virtual AI Summit//Ticket//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${args.registrationId}@beyond-virtual-ai-summit`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    startOk ? `DTSTART:${icsDate(args.start)}` : '',
    startOk ? (endOk ? `DTEND:${icsDate(args.end!)}` : `DTEND:${icsDate(new Date(new Date(args.start).getTime() + 3 * 3600_000).toISOString())}`) : '',
    `SUMMARY:${icsText(args.eventName)}`,
    `DESCRIPTION:${icsText(`Your seat is confirmed. Join from your booking page: ${args.origin}/booking/${args.registrationId}`)}`,
    'LOCATION:Online (global virtual event)',
    `URL:${args.origin}/`,
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).map(fold);
  return new Blob([`${lines.join('\r\n')}\r\n`], { type: 'text/calendar;charset=utf-8' });
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
