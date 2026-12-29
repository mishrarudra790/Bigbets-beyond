import { ReactNode, createContext, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { api, get } from '../../services/api';

/** The website that is live. The admin shows that one's menu, numbers and registrations; only the Super Admin can switch it. */
export interface AdminSite {
  ready: boolean;
  key: string; // 'summit', 'normal' or a temporary event's id
  name: string;
  options: { key: string; name: string }[];
  /** Makes another website the live one, for every visitor. */
  goLive: (key: string) => Promise<void>;
}
const SUMMIT_NAME = 'BEYOND – Global AI Summit';
const fixed = [{ key: 'summit', name: SUMMIT_NAME }, { key: 'normal', name: 'Normal website' }];
interface State { mode: string; eventId: string | null; version: number; events: { _id: string; name: string; status: string }[] }

const Ctx = createContext<AdminSite>({ ready: true, key: 'summit', name: SUMMIT_NAME, options: fixed, goLive: async () => undefined });
export const useAdminSite = () => useContext(Ctx);
/** Told by the Live website page after it changes something, so the menu follows at once. */
export const siteChanged = () => window.dispatchEvent(new Event('admin:site'));

export function AdminSiteProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const owner = user?.role === 'superadmin'; // only the Super Admin runs other events; everybody else works on the summit
  const { pathname } = useLocation();
  const [state, setState] = useState<State | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const again = () => setTick((n) => n + 1);
    window.addEventListener('admin:site', again);
    return () => window.removeEventListener('admin:site', again);
  }, []);
  useEffect(() => {
    if (owner) get<State>('/admin/event-mode').then((s) => { setState(s); setFailed(false); }, () => setFailed(true));
  }, [owner, pathname, tick]);

  const key = !state ? 'summit' : state.mode === 'event' && state.eventId ? state.eventId : state.mode;
  // Only a published event can go live; the one already live is always listed.
  const events = (state?.events ?? []).filter((e) => e.status === 'published' || e._id === key).map((e) => ({ key: e._id, name: e.name }));
  const options = [...events, ...fixed];
  const name = options.find((o) => o.key === key)?.name ?? SUMMIT_NAME;
  const goLive = async (next: string) => {
    const to = next === 'summit' || next === 'normal' ? { mode: next, eventId: null } : { mode: 'event', eventId: next };
    try {
      await api.post('/admin/event-mode/switch', { ...to, version: state!.version, confirm: true });
    } finally {
      setTick((n) => n + 1);
    }
  };
  return <Ctx.Provider value={{ ready: !owner || Boolean(state) || failed, key, name, options, goLive }}>{children}</Ctx.Provider>;
}
