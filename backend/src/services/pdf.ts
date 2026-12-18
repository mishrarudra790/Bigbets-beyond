// A small PDF writer for report tables (no dependencies). Landscape A4, Helvetica, Latin-1 text only.
export interface PdfTable { heading: string; columns: string[]; rows: (string | number)[][] }

const W = 842, H = 595, M = 36, ROW = 15, SIZE = 8;
const clean = (v: unknown) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const fit = (s: string, width: number) => {
  const max = Math.max(2, Math.floor((width - 8) / (SIZE * 0.5)));
  return s.length > max ? `${s.slice(0, max - 3)}...` : s;
};

export function buildPdf(title: string, subtitle: string, tables: PdfTable[]): Buffer {
  const pages: string[] = [];
  let ops: string[] = [];
  let y = H - M;
  const text = (x: number, yy: number, s: string, bold = false, size = SIZE) => ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${yy} Td (${esc(clean(s))}) Tj ET`);
  const newPage = () => {
    if (ops.length) pages.push(ops.join('\n'));
    ops = [];
    y = H - M;
  };
  const room = (need: number) => { if (y - need < M + 14) newPage(); };

  text(M, y - 14, title, true, 16);
  text(M, y - 30, subtitle, false, 9);
  y -= 52;

  for (const t of tables) {
    room(60);
    text(M, y - 10, t.heading, true, 11);
    y -= 20;
    const avail = W - 2 * M;
    const weights = t.columns.map((c, i) => Math.min(30, Math.max(c.length, ...t.rows.slice(0, 80).map((r) => clean(r[i]).length), 4)));
    const total = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => (w / total) * avail);
    const header = () => {
      ops.push(`0.89 0.92 0.97 rg ${M} ${y - ROW + 3} ${avail} ${ROW} re f 0 g`);
      let x = M;
      t.columns.forEach((c, i) => { text(x + 4, y - 8, fit(clean(c), widths[i]), true); x += widths[i]; });
      y -= ROW;
    };
    header();
    if (!t.rows.length) { text(M + 4, y - 8, 'No data in this period.'); y -= ROW; }
    for (const r of t.rows) {
      if (y - ROW < M + 14) { newPage(); header(); }
      let x = M;
      r.forEach((c, i) => { text(x + 4, y - 8, fit(clean(c), widths[i])); x += widths[i]; });
      ops.push(`0.85 0.78 0.7 RG 0.4 w ${M} ${y - ROW + 3} m ${W - M} ${y - ROW + 3} l S`);
      y -= ROW;
    }
    y -= 14;
  }
  newPage();

  // Objects: 1 catalog, 2 pages, 3 and 4 fonts, then a page and its content for each page.
  const objects: string[] = [];
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ');
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  pages.forEach((content, i) => {
    const footer = `BT /F1 7 Tf ${W - M - 40} 20 Td (Page ${i + 1} of ${pages.length}) Tj ET`;
    const stream = `${content}\n${footer}`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
