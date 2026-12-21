import { useEffect, useRef, useState } from 'react';
import { assetUrl } from '../../services/api';

// Paints the server's description of a ticket. The same steps make the emailed PDF, so every copy matches.

export type TicketFont = 'sans' | 'serif' | 'mono';
export type Op =
  | { t: 'gradient'; x: number; y: number; w: number; h: number; colors: string[] }
  | { t: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; lw?: number }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string; lw: number; dash?: number[] }
  | { t: 'text'; x: number; y: number; text: string; size: number; color: string; font: TicketFont; spacing: number; max: number }
  | { t: 'qr'; x: number; y: number; cell: number; size: number; bits: string }
  | { t: 'image'; x: number; y: number; w: number; h: number; src: string };
export interface Drawing { width: number; height: number; ops: Op[] }

const FAMILY: Record<TicketFont, string> = { sans: 'Arial, Helvetica, sans-serif', serif: '"Times New Roman", Times, serif', mono: '"Courier New", Courier, monospace' };

const loadImage = (src: string) => new Promise<HTMLImageElement | null>((resolve) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = assetUrl(src);
});

export async function drawTicket(drawing: Drawing, canvas: HTMLCanvasElement = document.createElement('canvas')) {
  const images = new Map<string, HTMLImageElement | null>();
  for (const op of drawing.ops) if (op.t === 'image') images.set(op.src, await loadImage(op.src));
  canvas.width = drawing.width;
  canvas.height = drawing.height;
  const ctx = canvas.getContext('2d')!;
  ctx.textBaseline = 'alphabetic';
  for (const op of drawing.ops) {
    ctx.save();
    if (op.t === 'gradient') {
      const g = ctx.createLinearGradient(op.x, op.y, op.x + op.w, op.y + op.h);
      op.colors.forEach((c, i) => g.addColorStop([0, 0.55, 1][i] ?? 1, c));
      ctx.fillStyle = g;
      ctx.fillRect(op.x, op.y, op.w, op.h);
    } else if (op.t === 'rect') {
      if (op.fill) { ctx.fillStyle = op.fill; ctx.fillRect(op.x, op.y, op.w, op.h); }
      if (op.stroke) { ctx.strokeStyle = op.stroke; ctx.lineWidth = op.lw ?? 1; ctx.strokeRect(op.x, op.y, op.w, op.h); }
    } else if (op.t === 'line') {
      ctx.strokeStyle = op.stroke; ctx.lineWidth = op.lw; ctx.setLineDash(op.dash ?? []);
      ctx.beginPath(); ctx.moveTo(op.x1, op.y1); ctx.lineTo(op.x2, op.y2); ctx.stroke();
    } else if (op.t === 'text') {
      ctx.fillStyle = op.color;
      ctx.font = `700 ${op.size}px ${FAMILY[op.font]}`;
      const chars = [...op.text];
      const natural = ctx.measureText(op.text).width + op.spacing * Math.max(0, chars.length - 1);
      // Never cut off: anything wider than its space is squeezed to fit.
      ctx.translate(op.x, op.y);
      if (natural > op.max) ctx.scale(op.max / natural, 1);
      if (!op.spacing) ctx.fillText(op.text, 0, 0);
      else { let x = 0; for (const ch of chars) { ctx.fillText(ch, x, 0); x += ctx.measureText(ch).width + op.spacing; } }
    } else if (op.t === 'qr') {
      ctx.fillStyle = '#000000';
      for (let i = 0; i < op.bits.length; i += 1) if (op.bits[i] === '1') ctx.fillRect(op.x + (i % op.size) * op.cell, op.y + Math.floor(i / op.size) * op.cell, op.cell, op.cell);
    } else if (op.t === 'image') {
      const img = images.get(op.src);
      if (img) {
        const scale = Math.min(op.w / img.naturalWidth, op.h / img.naturalHeight);
        ctx.drawImage(img, op.x, op.y + (op.h - img.naturalHeight * scale) / 2, img.naturalWidth * scale, img.naturalHeight * scale);
      } else {
        ctx.fillStyle = '#FFFFFF'; ctx.font = `700 56px ${FAMILY.sans}`; ctx.fillText('BigBets.AI', op.x, op.y + 64);
      }
    }
    ctx.restore();
  }
  return canvas;
}

/** The ticket on screen. It scales with its box and always keeps the horizontal shape. */
export default function TicketCanvas({ drawing, label, className = '' }: { drawing: Drawing; label: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (ref.current) drawTicket(drawing, ref.current).then(() => setFailed(false), () => setFailed(true));
  }, [drawing]);
  return (
    <>
      <canvas ref={ref} role="img" aria-label={label} width={drawing.width} height={drawing.height} className={`block h-auto w-full rounded-xl shadow-[var(--shadow-lift)] ${className}`} />
      {failed && <p role="alert" className="mt-2 text-sm text-red-700">The ticket could not be drawn. Please refresh the page.</p>}
    </>
  );
}
