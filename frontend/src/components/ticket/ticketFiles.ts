// The ticket's downloadable files and the calendar entry. No dependencies.

export const ticketFileName = (id: string, ext: string, brand = 'BEYOND') => `${brand}-Ticket-${id.replace(/[^A-Za-z0-9-]/g, '')}.${ext}`;

// ---------------------------------------------------------------------------------- files

export const canvasToBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the file'))), type, quality));

/** A one-page PDF holding the ticket picture as a JPEG, written by hand. */
export async function pdfFromCanvas(canvas: HTMLCanvasElement) {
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
