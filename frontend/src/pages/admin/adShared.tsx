import { useState } from 'react';
import type { AdItem } from '../../components/ads/AdsProvider';
import { api, assetUrl, errorMessage } from '../../services/api';

/** Admin scheduling times are in India Standard Time. */
export const IST = 'Asia/Kolkata';

export const FORMATS: { value: string; label: string; help: string }[] = [
  { value: 'image', label: 'Image banner (JPG, PNG, WebP)', help: 'A static banner.' },
  { value: 'gif', label: 'Animated banner (GIF)', help: 'An animated GIF banner.' },
  { value: 'video', label: 'Promotional video (MP4, WebM)', help: 'Uploaded or linked video file.' },
  { value: 'external-video', label: 'Approved external video link', help: 'A YouTube or Vimeo link.' },
  { value: 'card', label: 'Clickable promotional card', help: 'Logo, headline, text and button.' },
  { value: 'offer', label: 'Promotional offer with button', help: 'An offer with a call-to-action button.' },
  { value: 'text', label: 'Text advertisement', help: 'Headline and text only.' },
];

export interface AdminAd {
  _id: string; name: string; format: string; thumbnail: string; videoDurationSec: number; autoplay: boolean; muted: boolean; approval: 'pending' | 'approved' | 'rejected'; sponsorStatus?: string; placement: string; sponsorId: string; sponsor?: { name: string; logo: string; website: string; active: boolean };
  title: string; description: string; image: string; mobileImage: string; video: string; linkUrl: string; buttonText: string;
  durationSec: number; priority: number; order: number; startsAt: string | null; endsAt: string | null; active: boolean;
  status: 'draft' | 'published' | 'paused'; publishMode: 'auto' | 'manual'; roomId: string | null; state: string;
}
export interface PlacementMeta { key: string; label: string; group: string; size: string; kind: string; rotationSec: number; defaultRotationSec: number; enabled: boolean }
export interface AdminSponsor {
  _id: string; name: string; company: string; logo: string; website: string; contactEmail: string; tier: string; categoryName?: string; active: boolean; order: number; adCount: number;
  startsAt: string | null; endsAt: string | null; paymentStatus: 'pending' | 'paid' | 'complimentary' | 'refunded'; paymentAmount: number; paymentRef: string; paymentVerifiedAt: string | null;
  registrationRef: string; placements: string[]; notes: string; status?: string;
}

/** The body the server expects when saving an ad. */
export const adBody = (a: Partial<AdminAd>) => ({
  name: a.name ?? '', format: a.format ?? 'image', thumbnail: a.thumbnail ?? '', videoDurationSec: Number(a.videoDurationSec) || 0, autoplay: a.autoplay !== false, muted: a.muted !== false, approval: a.approval ?? 'approved',
  placement: a.placement, sponsorId: a.sponsorId, title: a.title ?? '', description: a.description ?? '', image: a.image ?? '', mobileImage: a.mobileImage ?? '', video: a.video ?? '',
  linkUrl: a.linkUrl ?? '', buttonText: a.buttonText ?? '', durationSec: Number(a.durationSec) || 0, priority: Number(a.priority) || 0, order: Number(a.order) || 0,
  startsAt: a.startsAt || '', endsAt: a.endsAt || '', active: a.active !== false, publishMode: a.publishMode ?? 'auto', roomId: a.roomId || null,
});

/** The same shape visitors receive, so the admin can preview an ad exactly as it will look. */
export const toPublicAd = (a: AdminAd): AdItem => ({
  format: a.format, thumbnail: a.thumbnail, autoplay: a.autoplay, muted: a.muted,
  id: a._id, placement: a.placement, sponsor: { name: a.sponsor?.name ?? 'Sponsor', logo: a.sponsor?.logo ?? '', website: a.sponsor?.website ?? '', tier: 'partner' },
  title: a.title, description: a.description, image: a.image, mobileImage: a.mobileImage, video: a.video, linkUrl: a.linkUrl || a.sponsor?.website || '',
  buttonText: a.buttonText, durationSec: a.durationSec, roomId: a.roomId,
});

const TONE: Record<string, string> = {
  live: 'border-emerald-300 bg-emerald-50 text-emerald-800', scheduled: 'border-blue-300 bg-blue-50 text-blue-800', draft: 'border-amber-300 bg-amber-50 text-amber-800',
  paused: 'border-amber-300 bg-amber-50 text-amber-800', 'awaiting-approval': 'border-amber-300 bg-amber-50 text-amber-800', 'awaiting-payment': 'border-amber-300 bg-amber-50 text-amber-800', rejected: 'border-red-200 bg-red-50 text-red-700', 'sponsor-off': 'border-line bg-ice/[0.05] text-soft', 'sponsor-scheduled': 'border-blue-300 bg-blue-50 text-blue-800', 'sponsor-ended': 'border-line bg-ice/[0.05] text-soft', unpaid: 'border-amber-300 bg-amber-50 text-amber-800', ok: 'border-emerald-300 bg-emerald-50 text-emerald-800', 'not-started': 'border-blue-300 bg-blue-50 text-blue-800', ended: 'border-line bg-ice/[0.05] text-soft', expired: 'border-line bg-ice/[0.05] text-soft', inactive: 'border-line bg-ice/[0.05] text-soft',
};
export const StateBadge = ({ state }: { state: string }) => <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${TONE[state] ?? TONE.inactive}`}>{state.replace(/-/g, ' ')}</span>;

/** Uploads a banner, GIF, logo or short video and returns its address. */
export async function uploadAdMedia(file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error('The file must be 5 MB or smaller.');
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
    try { onChange(await uploadAdMedia(file)); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return (
    <div>
      <p className="label">{label}</p>
      {value && (kind === 'video' ? <video src={assetUrl(value)} muted controls className="mb-2 max-h-32 rounded-lg" /> : <img src={assetUrl(value)} alt="" className="mb-2 max-h-28 rounded-lg border border-line/60 object-contain" />)}
      <input type="file" accept={accept} aria-label={`${value ? 'Replace' : 'Upload'} ${label}`} disabled={busy} className="block w-full text-sm" onChange={(e) => pick(e.target.files?.[0])} />
      {kind === 'video' && <input className="input mt-2" placeholder="…or paste an https link to an .mp4 or .webm file, or a YouTube or Vimeo link" value={value.startsWith('/api/') ? '' : value} onChange={(e) => onChange(e.target.value.trim())} />}
      <p className="mt-1 text-xs text-soft">{hint}</p>
      {value && <button type="button" className="btn-sm mt-2" onClick={() => onChange('')}>Remove</button>}
      {busy && <p className="mt-1 text-xs text-soft">Uploading…</p>}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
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

/** The body the server expects when saving a sponsor. */
export const sponsorBody = (s: Partial<AdminSponsor>) => ({
  name: s.name, company: s.company ?? '', logo: s.logo ?? '', website: s.website ?? '', contactEmail: s.contactEmail ?? '', tier: s.tier ?? 'community-partner',
  order: Number(s.order) || 0, active: s.active !== false, startsAt: s.startsAt || '', endsAt: s.endsAt || '', paymentStatus: s.paymentStatus ?? 'pending',
  paymentAmount: Number(s.paymentAmount) || 0, paymentRef: s.paymentRef ?? '', registrationRef: s.registrationRef ?? '', placements: s.placements ?? [], notes: s.notes ?? '',
});

/** What an ad's state means, and what to do about it. */
export const STATE_HELP: Record<string, string> = {
  live: 'It is live on the website now.',
  scheduled: 'It will go live automatically at its start time.',
  draft: 'It is saved as a draft. Press Publish to put it on the website.',
  paused: 'It is paused. Press Resume to show it again.',
  expired: 'Its end time has passed, so it was removed from the website.',
  inactive: 'It is switched off.',
  'awaiting-payment': "Waiting for the sponsor's payment. Mark the sponsor paid and it goes live.",
  'awaiting-approval': 'Its material is waiting for your approval.',
  rejected: 'Its material was rejected, so it is not shown.',
  'sponsor-off': 'The sponsor is switched off.',
  'sponsor-scheduled': "The sponsorship hasn't started yet.",
  'sponsor-ended': 'The sponsorship has ended.',
};
