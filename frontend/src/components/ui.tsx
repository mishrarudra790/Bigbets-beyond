import { motion } from 'framer-motion';
import { ReactNode, useEffect, useRef } from 'react';
import { assetUrl } from '../services/api';
import { initials } from '../utils/format';

export const Spinner = ({ label = 'Loading' }: { label?: string }) => (
  <div role="status" className="flex items-center justify-center gap-3 py-10 text-sm text-soft">
    <span className="h-5 w-5 animate-spin rounded-full border-2 border-neon border-t-transparent" />
    {label}…
  </div>
);

export const Alert = ({ children, tone = 'error' }: { children: ReactNode; tone?: 'error' | 'success' | 'info' }) => (
  <div
    role={tone === 'error' ? 'alert' : 'status'}
    className={`rounded-lg border px-4 py-3 text-sm ${tone === 'error' ? 'border-red-300 bg-red-50 text-red-700' : tone === 'success' ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-neon/40 bg-neon/[0.06] text-ice'}`}
  >
    {children}
  </div>
);

/** A heading whose last word is set in italics, the site's signature. */
export function Fancy({ text, dot = true }: { text: string; dot?: boolean }) {
  const words = text.trim().split(/\s+/);
  const last = words.pop() ?? '';
  return <>{words.length > 0 && `${words.join(' ')} `}<em>{last}{dot && !/[.!?…]$/.test(last) ? '.' : ''}</em></>;
}
export const ArrowOut = () => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 17 17 7M8 7h9v9" /></svg>
);

/** Shared loading, error and empty states. */
export function Async({ loading, error, empty, retry, emptyText, children }: { loading: boolean; error: string; empty?: boolean; retry?: () => void; emptyText?: string; children: ReactNode }) {
  if (error) {
    return (
      <Alert>
        {error} {retry && <button className="ml-2 underline" onClick={retry}>Retry</button>}
      </Alert>
    );
  }
  if (loading && empty !== false) return <Spinner />;
  if (empty) return <p className="glass px-6 py-10 text-center text-sm text-soft">{emptyText}</p>;
  return <>{children}</>;
}

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-red-700">{error}</span> : hint ? <span className="mt-1 block text-xs text-soft">{hint}</span> : null}
    </label>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    document.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', key);
      document.body.style.overflow = '';
      previous?.focus();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center scrim backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-line/70 bg-slate2 p-5 shadow-[var(--shadow-lift)] outline-none sm:rounded-3xl sm:p-7"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <h3 className="text-xl font-semibold">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="-mr-2 -mt-2 h-11 w-11 shrink-0 text-2xl text-soft hover:text-neon">×</button>
        </div>
        {children}
      </motion.div>
    </div>
  );
}

export const Avatar = ({ name, image, className = '' }: { name: string; image?: string; className?: string }) =>
  image ? (
    <img src={assetUrl(image)} alt={name} width={640} height={480} loading="lazy" decoding="async" className={`object-cover ${className}`} />
  ) : (
    <div aria-hidden className={`flex items-center justify-center bg-gradient-to-br from-neon/15 to-line/40 font-display text-3xl text-neon ${className}`}>{initials(name)}</div>
  );

export const Reveal = ({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) => (
  <motion.div className={className} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }} transition={{ duration: 0.45, delay }}>
    {children}
  </motion.div>
);

export const SectionHead = ({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) => (
  <Reveal className="mb-10 max-w-4xl sm:mb-14">
    <p className="eyebrow">{eyebrow}</p>
    <h2 className="h-section"><Fancy text={title} /></h2>
    {text && <p className="mt-5 max-w-2xl whitespace-pre-line break-words text-soft">{text}</p>}
  </Reveal>
);

const TONES: Record<string, string> = {
  approved: 'text-emerald-700 border-emerald-400/30', sent: 'text-emerald-700 border-emerald-400/30',
  rejected: 'text-red-700 border-red-400/30', failed: 'text-red-700 border-red-400/30', cancelled: 'text-red-700 border-red-400/30',
  pending: 'text-violet-700 border-violet-400/30', 
};
export const Badge = ({ value }: { value: string }) => (
  <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs capitalize ${TONES[value] ?? 'border-line/80 text-soft'}`}>{value.replace(/_/g, ' ')}</span>
);
