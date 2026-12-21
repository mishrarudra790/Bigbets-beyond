import zlib from 'zlib';
import { Upload } from '../models';
import { Op, TICKET_H, TICKET_W, TicketFont, textWidth } from './ticketDesign';

// Paints the ticket's drawing steps into a one-page PDF for the email attachment.
// It uses the standard PDF fonts, so it needs no font files on the server.

const FONTS: Record<TicketFont, string> = { sans: 'Helvetica-Bold', serif: 'Times-Bold', mono: 'Courier-Bold' };
const FONT_KEYS: TicketFont[] = ['sans', 'serif', 'mono'];

/** The standard fonts hold Latin letters only. A ticket with other letters is not attached; the website draws it instead. */
export const printable = (s: string) => /^[\x20-\x7e\xa0-\xff]*$/.test(s);

const rgb = (hex: string) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);

interface Picture { width: number; height: number; color: Buffer; alpha: Buffer }

/** Reads the kind of PNG a browser canvas writes (8-bit RGB or RGBA). Anything else returns null. */
export function decodePng(file: Buffer): Picture | null {
  if (file.length < 33 || file.readUInt32BE(0) !== 0x89504e47) return null;
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20);
  const [depth, type, , , interlace] = file.subarray(24, 29);
  if (depth !== 8 || (type !== 2 && type !== 6) || interlace || !width || !height || width * height > 4_000_000) return null;
  const data: Buffer[] = [];
  for (let at = 8; at + 8 <= file.length; ) {
    const length = file.readUInt32BE(at);
    if (file.toString('latin1', at + 4, at + 8) === 'IDAT') data.push(file.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  let raw: Buffer;
  try {
    raw = zlib.inflateSync(Buffer.concat(data), { maxOutputLength: height * (width * 4 + 1) });
  } catch {
    return null;
  }
  const n = type === 6 ? 4 : 3;
  const stride = width * n;
  if (raw.length < height * (stride + 1)) return null;
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const i = y * stride + x;
      const a = x >= n ? pixels[i - n] : 0;
      const b = y ? pixels[i - stride] : 0;
      const c = x >= n && y ? pixels[i - stride - n] : 0;
      let predict = 0;
      if (filter === 1) predict = a;
      else if (filter === 2) predict = b;
      else if (filter === 3) predict = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        predict = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      pixels[i] = (raw[y * (stride + 1) + 1 + x] + predict) & 255;
    }
  }
  const color = Buffer.alloc(width * height * 3);
  const alpha = Buffer.alloc(width * height, 255);
  for (let p = 0; p < width * height; p += 1) {
    pixels.copy(color, p * 3, p * n, p * n + 3);
    if (n === 4) alpha[p] = pixels[p * n + 3];
  }
  return { width, height, color, alpha };
}

async function uploadedPicture(src: string) {
  const id = /\/api\/uploads\/([a-f0-9]{24})$/i.exec(src)?.[1];
  const file = id ? (await Upload.findById(id))?.data : null;
  return file ? decodePng(Buffer.from(file)) : null;
}

export async function ticketPdfFile(ops: Op[]): Promise<Buffer> {
  const Y = (y: number) => TICKET_H - y;
  const body: string[] = ['0.5 0 0 0.5 0 0 cm'];
  const shadings: string[] = [];
  const pictures: Picture[] = [];

  for (const op of ops) {
    if (op.t === 'gradient') {
      const [a, b, c] = op.colors.map(rgb);
      const fn = (from: string, to: string) => `<< /FunctionType 2 /Domain [0 1] /C0 [${from}] /C1 [${to}] /N 1 >>`;
      shadings.push(`<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [${op.x} ${Y(op.y)} ${op.x + op.w} ${Y(op.y + op.h)}] /Extend [true true] /Function << /FunctionType 3 /Domain [0 1] /Functions [${fn(a, b)} ${fn(b, c)}] /Bounds [0.55] /Encode [0 1 0 1] >> >>`);
      body.push(`q ${op.x} ${Y(op.y + op.h)} ${op.w} ${op.h} re W n /S${shadings.length - 1} sh Q`);
    } else if (op.t === 'rect') {
      const shape = `${op.x} ${Y(op.y + op.h)} ${op.w} ${op.h} re`;
      if (op.fill) body.push(`${rgb(op.fill)} rg ${shape} f`);
      if (op.stroke) body.push(`q ${rgb(op.stroke)} RG ${op.lw ?? 1} w ${shape} S Q`);
    } else if (op.t === 'line') {
      body.push(`q ${rgb(op.stroke)} RG ${op.lw} w ${op.dash ? `[${op.dash.join(' ')}] 0 d` : ''} ${op.x1} ${Y(op.y1)} m ${op.x2} ${Y(op.y2)} l S Q`);
    } else if (op.t === 'text') {
      const width = textWidth(op.text, op.size, op.font, op.spacing);
      const squeeze = width > op.max ? ((op.max / width) * 100).toFixed(1) : '100';
      body.push(`BT ${rgb(op.color)} rg /F${FONT_KEYS.indexOf(op.font)} ${op.size} Tf ${op.spacing} Tc ${squeeze} Tz ${op.x} ${Y(op.y)} Td (${esc(op.text)}) Tj ET`);
    } else if (op.t === 'qr') {
      const cells: string[] = [];
      for (let i = 0; i < op.bits.length; i += 1) {
        if (op.bits[i] === '1') cells.push(`${op.x + (i % op.size) * op.cell} ${Y(op.y + (Math.floor(i / op.size) + 1) * op.cell)} ${op.cell} ${op.cell} re`);
      }
      body.push(`0 0 0 rg ${cells.join(' ')} f`);
    } else if (op.t === 'image') {
      const picture = await uploadedPicture(op.src);
      if (!picture) {
        body.push(`BT 1 1 1 rg /F0 56 Tf 0 Tc 100 Tz ${op.x} ${Y(op.y + 64)} Td (BigBets.AI) Tj ET`);
        continue;
      }
      const scale = Math.min(op.w / picture.width, op.h / picture.height);
      const w = picture.width * scale, h = picture.height * scale;
      body.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${op.x} ${(Y(op.y + op.h) + (op.h - h) / 2).toFixed(2)} cm /I${pictures.length} Do Q`);
      pictures.push(picture);
    }
  }

  // Objects: catalog, pages, page, content, three fonts, then two per picture (image and its transparency).
  const objects: (string | Buffer)[] = [];
  const stream = (dict: string, data: Buffer) => Buffer.concat([Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`, 'latin1'), data, Buffer.from('\nendstream', 'latin1')]);
  const xobjects = pictures.map((_, i) => `/I${i} ${8 + i * 2} 0 R`).join(' ');
  objects.push('<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${TICKET_W / 2} ${TICKET_H / 2}] /Contents 4 0 R /Resources << /Font << /F0 5 0 R /F1 6 0 R /F2 7 0 R >> /Shading << ${shadings.map((s, i) => `/S${i} ${s}`).join(' ')} >> /XObject << ${xobjects} >> >> >>`);
  objects.push(stream('', Buffer.from(body.join('\n'), 'latin1')));
  for (const key of FONT_KEYS) objects.push(`<< /Type /Font /Subtype /Type1 /BaseFont /${FONTS[key]} /Encoding /WinAnsiEncoding >>`);
  pictures.forEach((p, i) => {
    const image = `/Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /BitsPerComponent 8 /Filter /FlateDecode`;
    objects.push(stream(`${image} /ColorSpace /DeviceRGB /SMask ${9 + i * 2} 0 R`, zlib.deflateSync(p.color)));
    objects.push(stream(`${image} /ColorSpace /DeviceGray`, zlib.deflateSync(p.alpha)));
  });

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n', 'latin1')];
  let length = chunks[0].length;
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(length);
    const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), typeof o === 'string' ? Buffer.from(o, 'latin1') : o, Buffer.from('\nendobj\n', 'latin1')]);
    chunks.push(chunk);
    length += chunk.length;
  });
  chunks.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF`, 'latin1'));
  return Buffer.concat(chunks);
}
