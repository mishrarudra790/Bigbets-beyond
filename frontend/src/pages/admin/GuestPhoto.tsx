import { useEffect, useRef, useState } from 'react';
import { Alert } from '../../components/ui';
import { api, assetUrl, errorMessage } from '../../services/api';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const START = { x: 0.5, y: 0.35 };

/** The guest's photograph: choose it or take the saved one, drag and zoom until it sits well in the card's 4:3 frame, then keep that cut, shrunk for the web. */
export default function GuestPhoto({ value, onChange, name, role, organization, label = 'Guest profile photo' }: { value: string; onChange: (url: string) => void; name?: string; role?: string; organization?: string; label?: string }) {
  const [picture, setPicture] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [at, setAt] = useState(START); // where the photograph sits in the frame, from left/top to right/bottom
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const view = useRef<HTMLCanvasElement>(null);
  const held = useRef<{ x: number; y: number } | null>(null);

  /** How far out it can go: the whole photograph in the frame, and a little more for room above the head. */
  const widest = (img: HTMLImageElement) => {
    const a = 4 / img.naturalWidth;
    const b = 3 / img.naturalHeight;
    return Math.min(a, b) / Math.max(a, b);
  };
  const size = (img: HTMLImageElement, width: number, height: number) => {
    const by = Math.max(width / img.naturalWidth, height / img.naturalHeight) * zoom;
    return { w: img.naturalWidth * by, h: img.naturalHeight * by };
  };
  /** Draws the 4:3 picture that will be kept. Any space around the photograph takes the colour of its corner. */
  function paint(ctx: CanvasRenderingContext2D, img: HTMLImageElement, width: number, height: number) {
    ctx.clearRect(0, 0, width, height);
    const { w, h } = size(img, width, height);
    if (w < width - 1 || h < height - 1) ctx.drawImage(img, 0, 0, 1, 1, 0, 0, width, height);
    ctx.drawImage(img, (width - w) * at.x, (height - h) * at.y, w, h);
  }
  useEffect(() => {
    const ctx = view.current?.getContext('2d');
    if (!ctx || !picture) return;
    paint(ctx, picture, 640, 480);
  });

  function open(source: Blob) {
    const img = new Image();
    img.onload = () => { setZoom(1); setAt(START); setPicture(img); URL.revokeObjectURL(img.src); };
    img.onerror = () => setError('That file could not be opened as a picture.');
    img.src = URL.createObjectURL(source);
  }

  async function adjust() {
    setError('');
    try {
      const res = await fetch(assetUrl(value), { cache: 'reload' });
      if (!res.ok) throw new Error();
      open(await res.blob());
    } catch {
      setError('This photograph cannot be adjusted here. Choose the file again above.');
    }
  }

  function choose(file?: File) {
    if (!file) return;
    setError('');
    if (!TYPES.includes(file.type)) return setError('Choose a JPG, PNG or WebP photograph.');
    if (file.size > 5 * 1024 * 1024) return setError('The photograph is larger than 5 MB.');
    open(file);
  }

  async function keep() {
    setBusy(true);
    setError('');
    try {
      const out = document.createElement('canvas');
      // As many pixels as the photograph has across the frame, up to 1200.
      out.width = Math.round(Math.min(1200, (640 * picture!.naturalWidth) / size(picture!, 640, 480).w));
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
      <p className="label">{label}</p>
      <input type="file" accept={TYPES.join(',')} aria-label={label} className="block w-full text-sm" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }} />
      <p className="mt-1 text-xs text-soft">JPG, PNG or WebP, up to 5 MB. Without one, the card shows the guest’s initials.</p>
      {picture ? (
        <div className="mt-3 max-w-sm">
          <p className="mb-2 text-xs text-soft">Preview of the guest card. Drag the photo to move it, and use Zoom to make it larger or smaller.</p>
          <div className="overflow-hidden rounded-2xl border border-line">
            <canvas
              ref={view} width={640} height={480} aria-label="Photo preview" className="block w-full cursor-grab touch-none"
              onPointerDown={(e) => { held.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerUp={() => { held.current = null; }}
              onPointerCancel={() => { held.current = null; }}
              onPointerMove={(e) => {
                if (!held.current) return;
                const scale = 640 / e.currentTarget.clientWidth;
                const dx = (e.clientX - held.current.x) * scale;
                const dy = (e.clientY - held.current.y) * scale;
                held.current = { x: e.clientX, y: e.clientY };
                const { w, h } = size(picture, 640, 480);
                setAt((o) => ({ x: Math.abs(640 - w) < 1 ? o.x : clamp(o.x + dx / (640 - w)), y: Math.abs(480 - h) < 1 ? o.y : clamp(o.y + dy / (480 - h)) }));
              }}
            />
            <div className="border-t border-line p-3">
              <p className="break-words font-semibold">{name?.trim() || 'Guest name'}</p>
              <p className="break-words text-xs text-soft">{[role, organization].filter((t) => t?.trim()).join(' · ') || 'Designation · Company'}</p>
            </div>
          </div>
          <div role="group" aria-label="Quick fit" className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-sm" onClick={() => { setZoom(1); setAt(START); }}>Fill the frame</button>
            <button type="button" className="btn-sm" onClick={() => { setZoom(widest(picture)); setAt({ x: 0.5, y: 1 }); }}>Show whole photo</button>
          </div>
          {([['Zoom', zoom, widest(picture) * 0.7, 3, setZoom], ['Left / right', at.x, 0, 1, (x: number) => setAt((o) => ({ ...o, x }))], ['Up / down', at.y, 0, 1, (y: number) => setAt((o) => ({ ...o, y }))]] as const).map(([label, val, min, max, set]) => (
            <label key={label} className="mt-2 flex items-center gap-3 text-xs text-soft"><span className="w-20">{label}</span><input type="range" className="flex-1" min={min} max={max} step="any" value={val} onChange={(e) => set(Number(e.target.value))} /></label>
          ))}
          <div className="mt-3 flex gap-2"><button type="button" className="btn-primary" disabled={busy} onClick={keep}>{busy ? 'Uploading…' : 'Use this photo'}</button><button type="button" className="btn-sm" onClick={() => setPicture(null)}>Cancel photo</button></div>
        </div>
      ) : value && (
        <div className="mt-3 flex flex-wrap items-end gap-3"><img src={assetUrl(value)} alt="Current photograph" className="aspect-[4/3] w-40 rounded-xl object-cover" /><button type="button" className="btn-sm" onClick={adjust}>Adjust photo</button><button type="button" className="btn-sm" onClick={() => onChange('')}>Remove photo</button></div>
      )}
      {error && <div className="mt-2"><Alert>{error}</Alert></div>}
    </div>
  );
}
