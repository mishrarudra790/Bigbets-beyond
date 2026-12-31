import { assetUrl } from '../../services/api';
import styles from './startups.module.css';

export interface Startup {
  id: string; name: string; founder: string; logo: string; banner: string; website: string; videoUrl: string; category: string; description: string; duration: string;
  likes?: number; liked?: boolean;
}

const Heart = ({ full }: { full: boolean }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill={full ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
    <path d="M12 20s-7.5-4.6-9.2-9.2C1.7 7.6 3.9 4.5 7.1 4.5c2 0 3.7 1.1 4.9 2.9 1.2-1.8 2.9-2.9 4.9-2.9 3.2 0 5.4 3.1 4.3 6.3C19.5 15.4 12 20 12 20z" />
  </svg>
);

/** One startup. The admin's preview uses the same card, without the clicks being counted or the like button working. */
export default function StartupCard({ startup: s, onClick, onLike, busy }: { startup: Startup; onClick?: (kind: 'video' | 'website') => void; onLike?: () => void; busy?: boolean }) {
  return (
    <article className={styles.card}>
      <a className={styles.banner} href={s.videoUrl || undefined} target="_blank" rel="noopener noreferrer" aria-label={`Watch ${s.name || 'startup'} pitch video`} onClick={() => onClick?.('video')}>
        {s.banner && <img src={assetUrl(s.banner)} alt="" width={1280} height={720} loading="lazy" decoding="async" />}
        <span className={styles.over}>
          <span className={styles.play}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden fill="currentColor"><path d="M8 5v14l11-7z" /></svg></span>
          Watch Startup Pitch
        </span>
        {s.duration && <span className={styles.duration}>{s.duration}</span>}
      </a>
      <div className={styles.body}>
        <div className={styles.head}>
          {s.logo && <img className={styles.logo} src={assetUrl(s.logo)} alt="" width={44} height={44} loading="lazy" />}
          <div className="min-w-0">
            <h3 className={styles.name}>{s.name || 'Company name'}</h3>
            <p className="text-sm text-soft">{s.founder || 'Founder name'}</p>
          </div>
        </div>
        {s.category && <p className="self-start rounded-full border border-line px-3 py-1 text-xs font-semibold text-neon">{s.category}</p>}
        <p className="whitespace-pre-line text-sm text-soft">{s.description}</p>
        <div className={styles.foot}>
          {s.website && (
            <a href={s.website} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-neon hover:underline" onClick={() => onClick?.('website')}>
              {s.website.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')} <span aria-hidden>↗</span>
            </a>
          )}
          {s.likes !== undefined && <p className="text-sm text-soft">{s.likes} {s.likes === 1 ? 'like' : 'likes'}</p>}
          {onLike && (
            <button type="button" className={`${s.liked ? 'btn-primary' : 'btn-ghost'} w-full`} aria-pressed={s.liked} disabled={busy} onClick={onLike}>
              <Heart full={Boolean(s.liked)} />{s.liked ? 'Liked' : 'Like Startup'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
