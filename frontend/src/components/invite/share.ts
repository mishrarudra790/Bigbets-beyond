// Sharing links and the invitation text. Nothing here ever includes a personal detail.

/** The public address of the event site. Set VITE_PUBLIC_URL to change it; it is never taken from the visitor's address bar. */
export const DEFAULT_PUBLIC_URL = 'https://www.abtalks.in/event';

export function publicSiteUrl(): string {
  const configured = String(import.meta.env.VITE_PUBLIC_URL ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s/]+\.[^\s/]+/i.test(configured) && !/localhost|127\.0\.0\.1/i.test(configured) ? configured : DEFAULT_PUBLIC_URL;
}

export const REGISTER_LINE = (url: string) => `Register here: ${url}`;

export function inviteMessage(dateLabel: string, url: string) {
  return [
    '🚀 The future of AI is waiting for you!',
    "I'm joining BEYOND – Virtual AI Summit 2027, where AI leaders, innovators and curious minds come together to explore the future of artificial intelligence.",
    `${dateLabel ? `📅 ${dateLabel}\n` : ''}🌐 Global Virtual Event`,
    'Join me and be part of the next wave of AI innovation.',
    REGISTER_LINE(url),
    "Let's learn, innovate and grow BEYOND together!",
  ].join('\n\n');
}

export const EMAIL_SUBJECT = 'Join me at BEYOND – Virtual AI Summit 2027';
export const COPIED_MESSAGE = 'Link copied! Invite someone to be part of the future.';

export type ShareKey = 'whatsapp' | 'linkedin' | 'email' | 'telegram' | 'x';
export interface ShareLink { key: ShareKey; label: string; href: string }

const q = encodeURIComponent;

export function shareLinks(dateLabel: string, url: string): ShareLink[] {
  const message = inviteMessage(dateLabel, url);
  // Telegram adds the link itself, so it is left out of the text.
  const telegramText = message.replace(`${REGISTER_LINE(url)}\n\n`, '');
  // X allows 280 characters, so it gets a short version of the message plus the link.
  const tweet = `🚀 I'm joining BEYOND – Virtual AI Summit 2027${dateLabel ? ` on ${dateLabel}` : ''}, a global virtual event on the future of AI. Join me!`;
  return [
    { key: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${q(message)}` },
    // LinkedIn only accepts the link; it ignores any prefilled text.
    { key: 'linkedin', label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${q(url)}` },
    { key: 'email', label: 'Email', href: `mailto:?subject=${q(EMAIL_SUBJECT)}&body=${q(message)}` },
    { key: 'telegram', label: 'Telegram', href: `https://t.me/share/url?url=${q(url)}&text=${q(telegramText)}` },
    { key: 'x', label: 'X (Twitter)', href: `https://twitter.com/intent/tweet?text=${q(tweet)}&url=${q(url)}` },
  ];
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers and non-secure pages: fall back to a temporary text box.
    try {
      const box = document.createElement('textarea');
      box.value = text;
      box.setAttribute('readonly', '');
      box.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(box);
      box.select();
      const ok = document.execCommand('copy');
      box.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export const canNativeShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

// Icons on a 24x24 grid. Line icons are drawn with a stroke; the X and LinkedIn marks are filled shapes.
export interface IconShape { d: string; fill?: boolean; extra?: string }
export const ICON: Record<string, IconShape> = {
  userPlus: { d: 'M15 19c0-3-2.7-5-6-5s-6 2-6 5M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM19 8v6M16 11h6' },
  mail: { d: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm0 .8 8 6 8-6' },
  link: { d: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1' },
  share: { d: 'M12 3v12M8 7l4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7' },
  check: { d: 'm5 12.5 4.5 4.5L19 7.5' },
  logout: { d: 'M10 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M15 8l4 4-4 4M19 12H9' },
  ticket: { d: 'M3 8a2 2 0 0 0 0 4v0a2 2 0 0 1 0 4v2h18v-2a2 2 0 0 1 0-4v0a2 2 0 0 0 0-4V6H3v2ZM14 6v12' },
  telegram: { d: 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z' },
  whatsapp: {
    d: 'M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z',
    extra: 'M9.6 8.6c.2 2.4 2.200 4.500 4.600 5.100l.9-1.100-1.500-.8-.6.600c-.9-.3-1.500-1-1.800-1.800l.6-.6-.8-1.500-1.400 1.100Z',
  },
  linkedin: { d: 'M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9.5h4V21H3V9.5Zm6.5 0h3.8v1.6h.1c.5-.9 1.8-1.9 3.7-1.9 4 0 4.7 2.6 4.7 6V21h-4v-5.1c0-1.2 0-2.8-1.7-2.8s-2 1.3-2 2.7V21h-4V9.5Z', fill: true },
  x: { d: 'M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z', fill: true },
};
