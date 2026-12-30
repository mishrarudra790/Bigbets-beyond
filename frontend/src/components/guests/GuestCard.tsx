import { assetUrl } from '../../services/api';
import styles from './guests.module.css';

export interface Guest {
  kind?: 'speaker' | 'guest'; name: string; role: string; organization: string; biography: string; image: string; linkedin: string;
  location?: string; website?: string; category?: string; published?: boolean; featured?: boolean;
}
const initials = (name: string) => { const w = name.trim().split(/\s+/); return `${w[0]?.[0] ?? ''}${w.length > 1 ? w[w.length - 1][0] : ''}`.toUpperCase(); };

/** One guest. Also used, unchanged, for the preview in Guest Management. */
export default function GuestCard({ guest: g, copy }: { guest: Guest; copy?: boolean }) {
  const tab = copy ? -1 : undefined; // the slider's repeats are skipped by the keyboard
  const profile = g.website || g.linkedin;
  return (
    <article className={styles.card}>
      <div className={styles.photo}>
        {g.image
          ? <img src={assetUrl(g.image)} alt={g.name} width={1200} height={900} loading="lazy" decoding="async" />
          : <div aria-hidden className={styles.initials}>{initials(g.name)}</div>}
      </div>
      <div className={styles.body}>
        <div className={styles.head}>
          <h3 className={styles.name}>{g.name}</h3>
          {g.linkedin && (
            <a className={styles.linkedin} tabIndex={tab} href={g.linkedin} target="_blank" rel="noopener noreferrer" title="View LinkedIn Profile" aria-label={`View LinkedIn Profile of ${g.name}`}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden><path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.42v1.56h.05c.47-.9 1.63-1.85 3.36-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.8 0 0 .77 0 1.73v20.54C0 23.23.8 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" /></svg>
            </a>
          )}
        </div>
        {g.role && <p className="text-sm text-soft">{g.role}</p>}
        {g.organization && <p className="text-sm font-semibold text-neon">{g.organization}</p>}
        {g.location && (
          <p className="mt-3 flex items-center gap-1.5 text-sm text-soft">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
            {g.location}
          </p>
        )}
        {g.biography && <p className="mt-3 line-clamp-3 whitespace-pre-line text-sm text-soft">{g.biography}</p>}
        {profile && <a className={styles.view} tabIndex={tab} href={profile} target="_blank" rel="noopener noreferrer" aria-label={`View profile of ${g.name}`}>View Profile</a>}
      </div>
    </article>
  );
}
