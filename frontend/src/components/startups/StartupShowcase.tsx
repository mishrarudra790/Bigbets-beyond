import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useParticipant } from '../../context/ParticipantContext';
import { api, errorMessage, eventPass, get, onEventPass, post, savedBookings, tokenHeader } from '../../services/api';
import { Alert, Modal, SectionHead } from '../ui';
import StartupCard, { Startup } from './StartupCard';
import styles from './startups.module.css';

interface Showcase { enabled: boolean; heading?: string; description?: string; likesEnabled?: boolean; signedIn?: boolean; startups: Startup[] }

/** The AI Startup Showcase of the event on screen. With nothing published, or switched off, there is no section. */
export default function StartupShowcase({ slug, registerOpen }: { slug: string; registerOpen: boolean }) {
  // Signing in or out, to the event or to a booking, asks again so the hearts are right.
  const code = useSyncExternalStore(onEventPass, () => eventPass(slug)?.code ?? '');
  const { participant } = useParticipant();
  const { hash } = useLocation();
  const [data, setData] = useState<Showcase | null>(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  // Who is asking: this event's personal link, or a booking saved on this browser. The server checks it.
  const proof = () => {
    const pass = eventPass(slug);
    if (pass) return { who: { code: pass.code }, token: pass.token };
    const [booking] = Object.entries(savedBookings());
    return booking ? { who: { registrationId: booking[0] }, token: booking[1] } : { who: {}, token: '' };
  };

  useEffect(() => {
    let live = true;
    const { who, token } = proof();
    get<Showcase>(`/events/${slug}/startups`, { params: who, ...tokenHeader(token) }).then((d) => live && setData(d), () => undefined);
    return () => { live = false; };
  }, [slug, code, participant.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // Coming back from logging in, or from the menu: the section arrives after the page, so scroll once it is there.
  const ready = Boolean(data?.startups.length);
  useEffect(() => {
    if (ready && hash === '#startups') document.getElementById('startups')?.scrollIntoView();
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data?.enabled || !data.startups.length) return null;

  const change = (id: string, patch: Partial<Startup>) => setData((d) => d && { ...d, startups: d.startups.map((s) => (s.id === id ? { ...s, ...patch } : s)) });

  async function like(s: Startup) {
    setError('');
    const { who, token } = proof();
    if (!token) return setAsk(true);
    setBusy(s.id);
    try {
      change(s.id, (await api.put(`/events/${slug}/startups/${s.id}/like`, { liked: !s.liked, ...who }, tokenHeader(token))).data.data);
    } catch (e: any) {
      if (e?.response?.status === 401) setAsk(true);
      else setError(errorMessage(e));
    }
    setBusy('');
  }

  const count = (id: string, kind: 'video' | 'website') => { post(`/events/${slug}/startups/${id}/click`, { kind }).catch(() => undefined); };
  const back = () => { try { sessionStorage.setItem('after-sign-in', '/#startups'); } catch { /* storage blocked: the visitor lands on their pass */ } };

  return (
    <section id="startups" className="section section-alt">
      <div className="container-x">
        <SectionHead eyebrow="Meet the founders" title={data.heading ?? ''} text={data.description || undefined} />
        {error && <div className="mb-4"><Alert>{error}</Alert></div>}
        <ul className={styles.grid}>
          {data.startups.map((s) => (
            <li key={s.id}><StartupCard startup={s} busy={busy === s.id} onClick={(kind) => count(s.id, kind)} onLike={data.likesEnabled ? () => like(s) : undefined} /></li>
          ))}
        </ul>
      </div>
      {ask && (
        <Modal title="Join the Community" onClose={() => setAsk(false)}>
          <p className="text-soft">Sign in or register to support your favourite AI startups.</p>
          <div className="mt-6 flex flex-col gap-3">
            <Link className="btn-primary" to="/login" onClick={back}>Login</Link>
            {registerOpen && <Link className="btn-ghost" to="/#register" state={{ keepScroll: true }} onClick={() => { back(); setAsk(false); }}>Register</Link>}
            <button type="button" className="btn-ghost" onClick={() => setAsk(false)}>Continue Exploring</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
