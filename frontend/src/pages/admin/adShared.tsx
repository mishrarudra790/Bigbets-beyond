import { useState } from 'react';
import type { AdItem } from '../../components/ads/AdsProvider';
import { api, assetUrl, errorMessage } from '../../services/api';

/** Admin scheduling times are in India Standard Time. */
export const IST = 'Asia/Kolkata';

export interface AdminAd {
  _id: string; name: string; format: string; thumbnail: string; videoDurationSec: number; autoplay: boolean; muted: boolean; placement: string; sponsorId: string | null; sponsor?: { name: string; logo: string; website: string } | null;
  title: string; description: string; image: string; mobileImage: string; video: string; linkUrl: string; buttonText: string;
  durationSec: number; priority: number; order: number; startsAt: string | null; endsAt: string | null; active: boolean;
  status: 'draft' | 'published' | 'paused'; publishMode: 'auto' | 'manual'; roomId: string | null; state: string;
}
export interface PlacementMeta { key: string; label: string; group: string; size: string; kind: string; rotationSec: number; defaultRotationSec: number; enabled: boolean; showBlank?: boolean }
/** The body the server expects when saving an ad. */
export const adBody = (a: Partial<AdminAd>) => ({
  name: a.name ?? '', format: a.format ?? 'image', thumbnail: a.thumbnail ?? '', videoDurationSec: Number(a.videoDurationSec) || 0, autoplay: a.autoplay !== false, muted: a.muted !== false,
  placement: a.placement, sponsorId: a.sponsorId || null, title: a.title ?? '', description: a.description ?? '', image: a.image ?? '', mobileImage: a.mobileImage ?? '', video: a.video ?? '',
  linkUrl: a.linkUrl ?? '', buttonText: a.buttonText ?? '', durationSec: Number(a.durationSec) || 0, priority: Number(a.priority) || 0, order: Number(a.order) || 0,
  startsAt: a.startsAt || '', endsAt: a.endsAt || '', active: a.active !== false, publishMode: a.publishMode ?? 'auto', roomId: a.roomId || null,
});

/** The same shape visitors receive, so the admin can preview an ad exactly as it will look. */
export const toPublicAd = (a: AdminAd): AdItem => ({
  format: a.format, thumbnail: a.thumbnail, autoplay: a.autoplay, muted: a.muted,
  id: a._id, placement: a.placement, sponsor: { name: a.name || a.sponsor?.name || '', logo: (/^(presenting|partners|footer|rooms|startup-zone|small-room)$/.test(a.placement) && a.image) || a.sponsor?.logo || '', website: a.sponsor?.website ?? '', tier: '' },
  title: a.title, description: a.description, image: a.image, mobileImage: a.mobileImage, video: a.video, linkUrl: a.linkUrl || a.sponsor?.website || '',
  buttonText: a.buttonText, durationSec: a.durationSec, roomId: a.roomId,
});

const TONE: Record<string, string> = {
  live: 'border-emerald-300 bg-emerald-50 text-emerald-800', scheduled: 'border-blue-300 bg-blue-50 text-blue-800', draft: 'border-amber-300 bg-amber-50 text-amber-800',
  paused: 'border-amber-300 bg-amber-50 text-amber-800', expired: 'border-line bg-ice/[0.05] text-soft', inactive: 'border-line bg-ice/[0.05] text-soft',
};
export const StateBadge = ({ state }: { state: string }) => <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${TONE[state] ?? TONE.inactive}`}>{state.replace(/-/g, ' ')}</span>;

const UPLOAD_LIMIT = 4 * 1024 * 1024; // the hosting refuses anything much above this

/**
 * Makes a large picture small enough to upload: scaled to at most 1600 px and saved as WebP.
 * GIFs are left alone so they stay animated, and videos cannot be shrunk in the browser.
 */
async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  const accepted = /^image\/(jpeg|png|webp)$/.test(file.type);
  if (accepted && file.size <= 1024 * 1024) return file;
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return file;
  const scale = Math.min(1, 1600 / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.88));
  if (!blob || (accepted && blob.size >= file.size)) return file;
  return new File([blob], file.name.replace(/\.\w+$/, '') + (blob.type === 'image/webp' ? '.webp' : '.png'), { type: blob.type });
}

/** Uploads a banner, GIF, logo or short video and returns its address. */
export async function uploadAdMedia(picked: File): Promise<string> {
  const file = await shrinkImage(picked);
  if (file.size > UPLOAD_LIMIT) {
    throw new Error(file.type.startsWith('video/') ? 'This video is larger than 4 MB. Paste a link to it instead (YouTube, Vimeo or a direct .mp4 link).' : 'This file is larger than 4 MB. Please choose a smaller one.');
  }
  const form = new FormData();
  form.append('file', file);
  return (await api.post('/admin/ads/media', form)).data.data.url;
}

export function MediaPicker({ label, hint, value, onChange, kind }: { label: string; hint: string; value: string; onChange: (url: string) => void; kind: 'image' | 'video' | 'both' }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const accept = kind === 'image' ? 'image/jpeg,image/png,image/webp,image/gif' : kind === 'video' ? 'video/mp4,video/webm' : 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm';
  async function pick(file?: File) {
    if (!file) return;
    setBusy(true);
    setError('');
    try { onChange(await uploadAdMedia(file)); } catch (e: any) { setError(e?.isAxiosError ? errorMessage(e) : e.message); } finally { setBusy(false); }
  }
  return (
    <div>
      <p className="label">{label}</p>
      {value && (kind === 'video' ? <video src={assetUrl(value)} muted controls className="mb-2 max-h-32 rounded-lg" /> : <img src={assetUrl(value)} alt="" className="mb-2 max-h-28 rounded-lg border border-line/60 object-contain" />)}
      <input type="file" accept={kind === 'image' ? 'image/*' : accept} aria-label={`${value ? 'Replace' : 'Upload'} ${label}`} disabled={busy} className="block w-full text-sm" onChange={(e) => pick(e.target.files?.[0])} />
      {kind === 'video' && <input className="input mt-2" placeholder="…or paste an https link to an .mp4 or .webm file, or a YouTube or Vimeo link" value={value.startsWith('/api/') ? '' : value} onChange={(e) => onChange(e.target.value.trim())} />}
      <p className="mt-1 text-xs text-soft">{hint}</p>
      {value && <button type="button" className="btn-sm mt-2" onClick={() => onChange('')}>Remove</button>}
      {busy && <p className="mt-1 text-xs text-soft">Uploading…</p>}
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-red-700">{error}</p>}
    </div>
  );
}

export async function downloadFile(url: string, params: Record<string, string>, filename: string) {
  const res = await api.get(url, { params, responseType: 'blob' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(res.data);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}
