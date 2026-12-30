import { useEffect, useRef, useState } from 'react';
import { Alert } from '../../components/ui';
import { api, assetUrl, errorMessage } from '../../services/api';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** The guest's photograph: choose it, drag and zoom until the face sits well, then keep the 4:3 cut, shrunk for the web. */
export default function GuestPhoto({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const [picture, setPicture] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [whole, setWhole] = useState(false); // fit all of the photograph inside the frame, or fill the frame and cut the edges
  const [at, setAt] = useState({ x: 0.5, y: 0.35 }); // where the frame sits, from left/top to right/bottom
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const view = useRef<HTMLCanvasElement>(null);
  const held = useRef<{ x: number; y: number } | null>(null);

  const frame = (img: HTMLImageElement) => {
    const w = Math.min(img.naturalWidth, (img.naturalHeight * 4) / 3) / zoom;
    const h = (w * 3) / 4;
    return { x: (img.naturalWidth - w) * at.x, y: (img.naturalHeight - h) * at.y, w, h };
  };
  /** Draws the 4:3 picture that will be kept. Around a whole photograph goes the colour of its own corner. */
  function paint(ctx: CanvasRenderingContext2D, img: HTMLImageElement, width: number, height: number) {
    ctx.clearRect(0, 0, width, height);
    if (!whole) {
      const f = frame(img);
      return ctx.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, 1, 1, 0, 0, width, height);
    const by = Math.min(width / img.naturalWidth, height / img.naturalHeight);
    const w = img.naturalWidth * by;
    const h = img.naturalHeight * by;
    ctx.drawImage(img, (width - w) / 2, height - h, w, h);
  }
  useEffect(() => {
    const ctx = view.current?.getContext('2d');
    if (!ctx || !picture) return;
    paint(ctx, picture, 640, 480);
  });

  function choose(file?: File) {
    if (!file) return;
    setError('');
    if (!TYPES.includes(file.type)) return setError('Choose a JPG, PNG or WebP photograph.');
    if (file.size > 5 * 1024 * 1024) return setError('The photograph is larger than 5 MB.');
    const img = new Image();
    img.onload = () => { setWhole(false); setZoom(1); setAt({ x: 0.5, y: 0.35 }); setPicture(img); URL.revokeObjectURL(img.src); };
    img.onerror = () => setError('That file could not be opened as a picture.');
    img.src = URL.createObjectURL(file);
  }

  async function keep() {
    setBusy(true);
    setError('');
    try {
      const source = whole ? Math.max(picture!.naturalWidth, (picture!.naturalHeight * 4) / 3) : frame(picture!).w;
      const out = document.createElement('canvas');
      out.width = Math.round(Math.min(1200, source));
      out.height = Math.round((out.width * 3) / 4);
      const ctx = out.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      paint(ctx, picture!, out.width, out.height);
      const blob = await new Promise<Blob>((ok, no) => out.toBlob((b) => (b ? ok(b) : no(new Error())), 'image/webp', 0.9));
      const body = new FormData();
      body.append('image', blob, 'guest.webp');
      onChange((await api.post('/admin/event-mode/image', body)).data.data.url);
      setPicture(null);
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  }

  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  return (
    <div>
      <p className="label">Guest profile photo</p>
      <input type="file" accept={TYPES.join(',')} aria-label="Guest profile photo" className="block w-full text-sm" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }} />
      <p className="mt-1 text-xs text-soft">JPG, PNG or WebP, up to 5 MB. Without one, the card shows the guest’s initials.</p>
      {picture ? (
        <div className="mt-3 max-w-sm">
          <div role="group" aria-label="How the photo fits the frame" className="mb-2 flex flex-wrap gap-2">
            {([['Fill the frame', false], ['Show whole photo', true]] as const).map(([name, v]) => <button key={name} type="button" aria-pressed={whole === v} className={`btn-sm ${whole === v ? '!border-neon !text-neon' : ''}`} onClick={() => setWhole(v)}>{name}</button>)}
          </div>
          <canvas
            ref={view} width={640} height={480} className="w-full cursor-grab touch-none rounded-xl border border-line"
            onPointerDown={(e) => { held.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerUp={() => { held.current = null; }}
            onPointerMove={(e) => {
              if (!held.current || whole) return;
              const f = frame(picture);
              const scale = f.w / e.currentTarget.clientWidth;
              const dx = (e.clientX - held.current.x) * scale;
              const dy = (e.clientY - held.current.y) * scale;
              held.current = { x: e.clientX, y: e.clientY };
              setAt((o) => ({ x: clamp(o.x - dx / Math.max(1, picture.naturalWidth - f.w)), y: clamp(o.y - dy / Math.max(1, picture.naturalHeight - f.h)) }));
            }}
          />
          {!whole && ([['Zoom', zoom, 1, 3, setZoom], ['Left / right', at.x, 0, 1, (x: number) => setAt((o) => ({ ...o, x }))], ['Up / down', at.y, 0, 1, (y: number) => setAt((o) => ({ ...o, y }))]] as const).map(([name, val, min, max, set]) => (
            <label key={name} className="mt-2 flex items-center gap-3 text-xs text-soft"><span className="w-20">{name}</span><input type="range" className="flex-1" min={min} max={max} step={0.01} value={val} onChange={(e) => set(Number(e.target.value))} /></label>
          ))}
          <div className="mt-3 flex gap-2"><button type="button" className="btn-primary" disabled={busy} onClick={keep}>{busy ? 'Uploading…' : 'Use this photo'}</button><button type="button" className="btn-sm" onClick={() => setPicture(null)}>Cancel photo</button></div>
        </div>
      ) : value && (
        <div className="mt-3 flex items-end gap-3"><img src={assetUrl(value)} alt="Current photograph" className="aspect-[4/3] w-40 rounded-xl object-cover" /><button type="button" className="btn-sm" onClick={() => onChange('')}>Remove photo</button></div>
      )}
      {error && <div className="mt-2"><Alert>{error}</Alert></div>}
    </div>
  );
}
