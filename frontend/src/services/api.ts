import { BASE } from './base';
import axios from 'axios';

// Leave VITE_API_URL empty to use same-origin /api (Vite proxy locally, Vercel rewrite in production).
export const API_ORIGIN = (import.meta.env.VITE_API_URL || BASE).replace(/\/$/, '');
export const api = axios.create({ baseURL: `${API_ORIGIN}/api`, withCredentials: true, timeout: 30_000 });

let csrfToken = '';
export const setCsrf = (t: string) => (csrfToken = t);
api.interceptors.request.use((config) => {
  if (csrfToken && config.method !== 'get') config.headers.set('X-CSRF-Token', csrfToken);
  return config;
});

// ---------- Event Mode preview ----------
// The Super Admin opens the site with ?preview=normal, summit or event:<id>. It lasts for this tab; the server ignores it from anybody else.
const PREVIEW = 'event-preview';
export const previewing = () => { try { return location.pathname.startsWith(`${BASE}/admin`) ? '' : sessionStorage.getItem(PREVIEW) ?? ''; } catch { return ''; } };
export const stopPreview = () => { try { sessionStorage.removeItem(PREVIEW); } catch { /* nothing stored */ } };
try {
  const asked = new URLSearchParams(location.search).get('preview');
  if (asked && !location.pathname.startsWith(`${BASE}/admin`) && /^(normal|summit|event:[a-f0-9]{24})$/.test(asked)) sessionStorage.setItem(PREVIEW, asked);
} catch { /* storage blocked: no preview */ }
api.interceptors.request.use((config) => {
  const p = previewing();
  if (p && !/^\/(admin|auth)\b/.test(config.url ?? '')) config.headers.set('X-Event-Preview', p);
  return config;
});

// The server refused something because Event Mode hides it now: the page checks at once what is being shown.
api.interceptors.response.use(undefined, (err) => {
  if (err?.response?.data?.error?.code === 'EVENT_HIDDEN') window.dispatchEvent(new Event('event-mode:check'));
  return Promise.reject(err);
});

// ---------- Registrations for temporary events ----------
// Kept apart from the summit's bookings below.
const PASSES = 'event-passes';
export interface EventPassKey { code: string; token: string }
export const eventPass = (slug: string): EventPassKey | null => stored<Record<string, EventPassKey>>(PASSES, {})[slug] ?? null;
// The header shows whether somebody is signed in, so it is told when that changes. Later, because a page may keep a pass while it is being drawn.
const passesChanged = () => queueMicrotask(() => window.dispatchEvent(new Event('event-pass')));
export const onEventPass = (changed: () => void) => { window.addEventListener('event-pass', changed); return () => window.removeEventListener('event-pass', changed); };
export const keepEventPass = (slug: string, pass: EventPassKey) => { store(PASSES, { ...stored<Record<string, EventPassKey>>(PASSES, {}), [slug]: { code: pass.code, token: pass.token } }); passesChanged(); };
/** Log out of a temporary event: this browser forgets the personal key. The registration itself stays. */
export const dropEventPass = (slug: string) => { const { [slug]: _, ...rest } = stored<Record<string, EventPassKey>>(PASSES, {}); store(PASSES, rest); passesChanged(); };

// ---------- Summit experience access ----------
const INVITES = 'invite-tokens';
const VISITOR = 'visitor-pass';
let confirmedId = ''; // the booking the header has verified, preferred over others saved here
export const preferBooking = (id: string) => (confirmedId = id);

const stored = <T>(key: string, fallback: T): T => {
  try { return JSON.parse(localStorage.getItem(key) ?? '') as T; } catch { return fallback; }
};
const store = (key: string, value: unknown) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked: lasts for this page only */ }
};
let invites = stored<string[]>(INVITES, []);
let visitorToken = stored<string>(VISITOR, '');
// The secret from an Elite Guest's personal edit link: lets them enter the Main Stage from this browser.
const GUEST_KEY = 'elite-guest-key';
let guestKey = stored<string>(GUEST_KEY, '');
export const keepGuestKey = (key: string) => store(GUEST_KEY, (guestKey = key));
export const keepInvite = (token: string) => store(INVITES, (invites = [token, ...invites.filter((t) => t !== token)].slice(0, 10)));
export const keepVisitor = (token: string) => store(VISITOR, (visitorToken = token));

/** Proof of who is asking. The server verifies every part; nothing here grants access by itself. */
export function accessHeaders(): Record<string, string> {
  const bookings = savedBookings();
  const id = bookings[confirmedId] ? confirmedId : Object.keys(bookings).pop();
  return {
    ...(id ? { 'X-Registration-Id': id, 'X-Access-Token': bookings[id] } : {}),
    ...(invites.length ? { 'X-Invite-Token': invites.join(',') } : {}),
    ...(visitorToken ? { 'X-Visitor-Token': visitorToken } : {}),
  };
}
// ---------- This tab's place in the event ----------
// Kept per tab (not per browser): a second tab opened by the same person is a second device as far as admission goes.
const EVENT_SESSION = 'event-session';
export const eventSessionKey = () => { try { return sessionStorage.getItem(EVENT_SESSION) ?? ''; } catch { return ''; } };
export const keepEventSession = (key: string) => { try { sessionStorage.setItem(EVENT_SESSION, key); } catch { /* private mode: the key lasts for this page only */ } };
export const clearEventSession = () => { try { sessionStorage.removeItem(EVENT_SESSION); } catch { /* nothing stored */ } };
api.interceptors.request.use((config) => {
  const key = eventSessionKey();
  if (key && /^\/(virtual|experience|main-stage|event)/.test(config.url ?? '') && !config.headers.has('X-Event-Session')) config.headers.set('X-Event-Session', key);
  return config;
});
// Whenever the server admits this tab it hands back the key for it.
api.interceptors.response.use((res) => {
  const key = res.headers?.['x-event-session'];
  if (typeof key === 'string' && key) keepEventSession(key);
  return res;
});

api.interceptors.request.use((config) => {
  if (/^\/(virtual|experience|main-stage)\b/.test(config.url ?? '')) {
    for (const [name, value] of Object.entries(accessHeaders())) if (!config.headers.has(name)) config.headers.set(name, value);
  }
  if (guestKey && /^\/main-stage\b/.test(config.url ?? '')) config.headers.set('X-Guest-Edit-Key', guestKey);
  return config;
});

export const get = async <T>(url: string, config = {}) => (await api.get<{ data: T }>(url, config)).data.data;
export const post = async <T>(url: string, body?: unknown, config = {}) => (await api.post<{ data: T }>(url, body, config)).data.data;

export const assetUrl = (path: string) => (path.startsWith('/api/') ? `${API_ORIGIN}${path}` : path);

export interface FieldError { field: string; message: string }
export function errorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const e = err.response?.data?.error;
    if (e?.code === 'VALIDATION' && Array.isArray(e.details)) return e.details.map((d: FieldError) => `${d.field}: ${d.message}`).join('; ');
    if (e?.message) return e.message;
    return 'We could not reach the server. Check your connection and try again.';
  }
  return err instanceof Error ? err.message : 'Something went wrong';
}

const KEY = 'summit.bookings';
export function savedBookings(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}
// Tells the header (and other tabs' listeners) that the saved bookings changed.
const changed = () => window.dispatchEvent(new Event('summit:bookings'));
export function saveBooking(id: string, token: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...savedBookings(), [id]: token }));
  } catch {
    /* private browsing: the emailed link still works */
  }
  changed();
}
export function forgetBooking(id: string) {
  // Signing out gives this device's place in the event back at once.
  const key = eventSessionKey();
  const token = savedBookings()[id];
  if (key && token) fetch(`${API_ORIGIN}/api/event/session/leave`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Registration-Id': id, 'X-Access-Token': token }, body: JSON.stringify({ key }), keepalive: true }).catch(() => undefined);
  clearEventSession();
  try {
    const { [id]: _removed, ...rest } = savedBookings();
    localStorage.setItem(KEY, JSON.stringify(rest));
  } catch {
    /* nothing was stored */
  }
  changed();
}
export const tokenHeader = (token: string) => ({ headers: { 'X-Access-Token': token } });
