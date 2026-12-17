import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { useEvent } from '../../context/EventContext';
import { day } from '../../utils/format';
import Icon from './Icon';
import { canNativeShare, copyText, COPIED_MESSAGE, EMAIL_SUBJECT, inviteMessage, publicSiteUrl, shareLinks, ShareKey } from './share';

const TILE = 'group flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-2 py-3 text-center text-xs font-medium text-ice transition duration-200 hover:-translate-y-0.5 hover:border-neon/60 hover:bg-white/[0.07] hover:shadow-[0_10px_28px_-12px_rgba(0,217,255,0.55)] focus-visible:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0';
const BADGE: Record<string, string> = {
  whatsapp: 'from-[#25D366] to-[#128C7E]', linkedin: 'from-[#0A66C2] to-[#004182]', email: 'from-[#7B2CFF] to-[#087BFF]',
  telegram: 'from-[#2AABEE] to-[#229ED9]', x: 'from-[#2B2F3A] to-[#000000]', copy: 'from-[#087BFF] to-[#00D9FF]', share: 'from-[#7B2CFF] to-[#00D9FF]',
};
const Badge = ({ name, tone }: { name: Parameters<typeof Icon>[0]['name']; tone: string }) => (
  <span className={`flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br text-white shadow-lg ring-1 ring-white/15 transition duration-200 group-hover:scale-110 motion-reduce:group-hover:scale-100 ${BADGE[tone]}`}>
    <Icon name={name} className="h-[22px] w-[22px]" />
  </span>
);

/** The invitation dialog. Shares the public event page only, never a personal booking page. */
export default function InviteModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { event } = useEvent();
  const dateLabel = event ? day(event.startTime, event.timeZone) : '';
  const url = publicSiteUrl();
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  // Focus, Escape, Tab trapping and page scroll while the dialog is open.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close.current();
      if (e.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled])')];
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', key);
      document.body.style.overflow = '';
      previous?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => { if (!open) setToast(null); }, [open]);

  async function copy() {
    const ok = await copyText(url);
    setToast(ok ? { ok, text: COPIED_MESSAGE } : { ok, text: 'We could not copy the link. Please copy it from the box below.' });
  }
  async function nativeShare() {
    try {
      await navigator.share({ title: EMAIL_SUBJECT, text: inviteMessage(dateLabel, url) });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') copy(); // sharing failed: fall back to copying the link
    }
  }

  const links = shareLinks(dateLabel, url);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="invite-title"
            initial={{ opacity: 0, y: 36, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 24, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-transparent p-6 text-center outline-none sm:rounded-3xl sm:p-8"
            style={{
              background: 'linear-gradient(160deg,#0f1530,#0a0e20 60%,#120c2c) padding-box, linear-gradient(135deg,#7B2CFF,#087BFF 55%,#00D9FF) border-box',
              boxShadow: '0 0 60px -12px rgba(123,44,255,0.65), 0 0 0 1px rgba(0,217,255,0.12)',
            }}
          >
            <div aria-hidden className="pointer-events-none absolute -left-16 -top-16 h-52 w-52 rounded-full bg-purple2/30 blur-3xl" />
            <div aria-hidden className="pointer-events-none absolute -bottom-20 -right-16 h-52 w-52 rounded-full bg-neon/15 blur-3xl" />
            <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full text-2xl text-soft transition hover:bg-white/10 hover:text-neon">×</button>

            <div className="relative">
              <img src="/logo-mark.png" alt="BEYOND lotus logo" width={320} height={206} className="mx-auto h-20 w-auto drop-shadow-[0_0_24px_rgba(123,44,255,0.8)]" />
              <h2 id="invite-title" className="mt-4 text-3xl font-bold leading-tight sm:text-[2rem]">Great Minds Grow <span className="text-gradient">Together.</span></h2>
              <p className="mx-auto mt-3 max-w-sm text-sm text-soft sm:text-base">
                You&apos;ve secured your seat at BEYOND Virtual AI Summit 2027. Now invite your friends, colleagues and connections to be part of the future of AI.
              </p>
              <p className="mx-auto mt-4 inline-block rounded-full border border-neon/40 bg-neon/5 px-4 py-1.5 text-xs font-semibold tracking-[0.16em] text-neon">
                {dateLabel ? `${dateLabel.toUpperCase()} | ` : ''}GLOBAL VIRTUAL EVENT
              </p>

              <ul className="mt-6 grid grid-cols-3 gap-3 sm:grid-cols-4">
                {links.map((l) => (
                  <li key={l.key}>
                    <a href={l.href} target={l.key === 'email' ? undefined : '_blank'} rel="noopener noreferrer" className={TILE} aria-label={`Share on ${l.label}${l.key === 'email' ? '' : ' (opens in a new tab)'}`}>
                      <Badge name={l.key === 'email' ? 'mail' : l.key} tone={l.key} />
                      {l.label}
                    </a>
                  </li>
                ))}
                <li>
                  <button type="button" onClick={copy} className={`${TILE} w-full`}>
                    <Badge name="link" tone="copy" />
                    Copy Link
                  </button>
                </li>
                {canNativeShare() && (
                  <li>
                    <button type="button" onClick={nativeShare} className={`${TILE} w-full`}>
                      <Badge name="share" tone="share" />
                      More…
                    </button>
                  </li>
                )}
              </ul>

              <div className="mt-6 flex items-center gap-2 rounded-xl border border-white/10 bg-navy/70 py-1.5 pl-4 pr-1.5 text-left">
                <input readOnly value={url} aria-label="Link to share" onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 bg-transparent text-sm text-soft outline-none" />
                <button type="button" onClick={copy} className="btn-sm !min-h-[40px] shrink-0 !px-4">Copy</button>
              </div>
              <p className="mt-3 text-xs text-soft/70">Only the public event page is shared. Your booking details stay private.</p>
            </div>
          </motion.div>

          <AnimatePresence>
            {toast && (
              <motion.div
                role="status" aria-live="polite"
                initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}
                className={`pointer-events-none fixed inset-x-4 bottom-6 z-[60] mx-auto flex max-w-md items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-2xl backdrop-blur-md ${toast.ok ? 'border-emerald-400/50 bg-emerald-950/90 text-emerald-100' : 'border-red-400/50 bg-red-950/90 text-red-100'}`}
              >
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${toast.ok ? 'bg-emerald-400 text-emerald-950' : 'bg-red-400 text-red-950'}`}>{toast.ok ? <Icon name="check" className="h-4 w-4" /> : '!'}</span>
                {toast.text}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
