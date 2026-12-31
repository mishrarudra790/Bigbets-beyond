import { useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { AdminSiteProvider, useAdminSite } from '../pages/admin/adminSite';
import { Confirm } from '../pages/admin/eventModeShared';

interface Group { title: string; items: Item[]; open?: boolean }
/** One line in the menu. `words` are what the search box also finds it by. */
interface Item { path: string; name: string; words?: string; only?: 'superadmin' | 'staff'; hash?: string }
// The few things used every day are always in view; everything else is filed by subject.
const DAILY: Item[] = [
  { path: '', name: 'Home' },
  { path: 'messages', name: 'Messages', words: 'contact questions reply' },
  { path: 'registrations', name: 'Registrations', words: 'people attendees' },
];
const GROUPS: Group[] = [
  { title: 'Summit details', items: [
    { path: 'event-time', name: 'Date & time', only: 'superadmin' },
    { path: 'event', name: 'Event & agenda', words: 'schedule sessions' },
    { path: 'speakers', name: 'Guests & speakers' },
    { path: 'partners', name: 'Partners & sponsors', words: 'logos' },
  ] },
  { title: 'Website pages', items: [
    { path: 'homepage', name: 'Homepage', words: 'text buttons sections', only: 'superadmin' },
    { path: 'registration-form', name: 'Registration form', words: 'fields questions', only: 'superadmin' },
    { path: 'lobby-news', name: 'Live news', words: 'ticker updates', only: 'superadmin' },
    { path: 'ads', name: 'Advertisements', words: 'ads banner', only: 'superadmin' },
    { path: 'lobby-price', name: 'Price section', only: 'superadmin' },
    { path: '3d-design', name: '3D design on / off', words: 'venue', only: 'superadmin' },
    { path: 'legal', name: 'Terms & privacy', words: 'legal consent refund policy' },
  ] },
  { title: 'Tickets', items: [
    { path: 'tickets', name: 'Passes & prices', words: 'ticket management' },
    { path: 'tickets/design', name: 'Ticket design', words: 'template', only: 'staff' },
    { path: 'tickets/security', name: 'Ticket security', words: 'authentication scan verify', only: 'staff' },
  ] },
  { title: 'Rooms & stage', items: [
    { path: 'main-stage', name: 'Main stage', only: 'superadmin' },
    { path: 'virtual', name: 'Virtual rooms' },
    { path: 'lobby-rooms', name: 'Small rooms', only: 'superadmin' },
    { path: 'lobby-startup', name: 'Startup zone', only: 'superadmin' },
    { path: 'experience', name: 'Who can access what', words: 'summit experience access management', only: 'superadmin' },
  ] },
  { title: 'Reports', items: [
    { path: 'reports', name: 'Download reports', words: 'export excel csv' },
    { path: 'activity', name: 'Emails & activity', words: 'log audit admin user reminder' },
  ] },
];

/** A temporary event's own menu: every part of it, and only the few shared pages it uses. */
function eventMenu(id: string): { daily: Item[]; groups: Group[] } {
  const base = `event-mode/events/${id}`;
  const part = (hash: string, name: string, words = ''): Item => ({ path: base, hash, name, words });
  return {
    daily: [{ path: '', name: 'Home' }, { path: 'registrations', name: 'Registrations', words: 'people attendees' }, { path: 'guests', name: 'Guest Management', words: 'guests leaders photos' }, { path: 'startups', name: 'AI Startup Management', words: 'startups showcase pitch likes analytics', only: 'superadmin' }, { path: 'messages', name: 'Messages', words: 'contact questions reply' }],
    groups: [
      { title: 'This event', open: true, items: [
        part('event', 'Name & description', 'title'), part('date-time-and-place', 'Date, time & place'), part('meeting-or-livestream-link', 'Meeting link', 'zoom'),
        part('registration', 'Registration form', 'fields questions seats'), part('speakers-and-guests', 'Speakers'), part('agenda', 'Agenda', 'schedule'), part('stage-screen', 'Stage screen', 'image picture join'),
        part('sponsors', 'Sponsors', 'logos'), part('news-ticker', 'Live updates', 'ticker news'), part('ways-to-take-part', 'Ways to take part'), part('what-this-event-shows', 'Show / hide parts'),
      ] },
      { title: 'Website settings', items: [
        { path: 'ads', name: 'Advertisements', words: 'ads banner' },
        { path: 'legal', name: 'Terms & privacy', words: 'legal consent' },
        { path: 'activity', name: 'Emails & activity', words: 'log audit admin user' },
      ] },
    ],
  };
}
const SWITCH: Item = { path: 'event-mode', name: 'Live website & events', words: 'event mode switch temporary', only: 'superadmin' };
const NORMAL = { daily: [{ path: '', name: 'Home' }, { path: 'messages', name: 'Messages' }] as Item[], groups: [{ title: 'Website settings', open: true, items: [{ path: 'legal', name: 'Terms & privacy', words: 'legal' }, { path: 'ads', name: 'Advertisements' }, { path: 'activity', name: 'Emails & activity' }] }] as Group[] };

const isHere = (i: Item, here: string, hash: string) => (i.path === 'event-mode' ? here === i.path : i.path === here && (i.hash ? `#${i.hash}` : '') === hash);

function MenuLink({ item, onPick }: { item: Item; onPick: () => void }) {
  const { pathname, hash } = useLocation();
  const active = isHere(item, pathname.replace(/^\/admin\/dashboard\/?/, ''), hash);
  return (
    <Link to={`/admin/dashboard${item.path ? `/${item.path}` : ''}${item.hash ? `#${item.hash}` : ''}`} onClick={onPick} aria-current={active ? 'page' : undefined}
      className={`block rounded-lg px-3 py-2.5 text-sm ${active ? 'bg-electric font-semibold text-white' : 'text-soft hover:bg-ice/[0.04]'}`}>
      {item.name}
    </Link>
  );
}

function Shell() {
  const { user, loading, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState('');
  const [ask, setAsk] = useState(''); // the website waiting to be confirmed
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const { pathname, hash } = useLocation();
  const site = useAdminSite();
  const navigate = useNavigate();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/admin/login" replace />;
  const allowed = (i: Item) => !i.only || (i.only === 'superadmin' ? user.role === 'superadmin' : user.role !== 'viewer');
  const here = pathname.replace(/^\/admin\/dashboard\/?/, '');
  const pick = () => { setOpen(false); setFind(''); };
  const term = find.trim().toLowerCase();
  const menu = site.key === 'summit' ? { daily: DAILY, groups: GROUPS } : site.key === 'normal' ? NORMAL : eventMenu(site.key);
  const found = term ? [...menu.daily, SWITCH, ...menu.groups.flatMap((g) => g.items)].filter((i) => allowed(i) && `${i.name} ${i.words ?? ''}`.toLowerCase().includes(term)) : [];
  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 z-30 border-b border-line/60 bg-slate2 lg:h-screen lg:w-60 lg:shrink-0 lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <div className="flex h-16 items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2 font-display font-semibold">{site.key === 'summit' && <img src="/logo-mark.webp" alt="" width={320} height={206} className="h-8 w-auto" />}{site.key === 'summit' && 'BEYOND '}<span className="text-neon">Admin</span></Link>
          <button className="btn-sm lg:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Menu'}</button>
        </div>
        <div className={`${open ? 'block' : 'hidden'} max-h-[calc(100dvh-4rem)] overflow-y-auto px-3 pb-4 lg:block lg:max-h-none`}>
          {user.role === 'superadmin' && (
            <label className="mb-3 block">
              <span className="mb-1 block px-1 text-xs font-semibold text-soft">Live website</span>
              <select className="input font-semibold" value={site.key} disabled={!site.ready} onChange={(e) => setAsk(e.target.value)}>
                {site.options.map((o) => <option key={o.key} value={o.key}>{o.name}</option>)}
              </select>
            </label>
          )}
          {ask && (
            <Confirm title="Switch the live website?" action="Switch" onClose={() => setAsk('')} onConfirm={async () => { await site.goLive(ask); setShown({}); setFind(''); setOpen(false); navigate('/admin/dashboard'); }}>
              <p className="text-sm text-soft">Visitors see <b>{site.name}</b> now. After this they see <b>{site.options.find((o) => o.key === ask)?.name}</b>, and registrations go there.</p>
            </Confirm>
          )}
          <input type="search" className="input mb-3" placeholder="Find a setting…" aria-label="Find a setting" value={find} onChange={(e) => setFind(e.target.value)} />
          <nav aria-label="Admin" className="space-y-1">
            {term ? (
              <>
                {found.map((i) => <MenuLink key={i.path + i.name} item={i} onPick={pick} />)}
                {!found.length && <p className="px-3 py-2 text-sm text-soft">Nothing found. Try another word.</p>}
              </>
            ) : (
              <>
                {menu.daily.filter(allowed).map((i) => <MenuLink key={i.path + i.name} item={i} onPick={pick} />)}
                <div className="my-2 border-t border-line/60" />
                {menu.groups.map((g) => {
                  const items = g.items.filter(allowed);
                  if (!items.length) return null;
                  // The group holding the page on screen is open until it is closed by hand.
                  const on = shown[g.title] ?? (g.open || items.some((i) => isHere(i, here, hash)));
                  return (
                    <div key={g.title}>
                      <button type="button" aria-expanded={on} onClick={() => setShown((x) => ({ ...x, [g.title]: !on }))} className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold text-ice hover:bg-ice/[0.04]">
                        {g.title}<span aria-hidden className="text-soft">{on ? '−' : '+'}</span>
                      </button>
                      {on && <div className="ml-2 border-l border-line/60 pl-2">{items.map((i) => <MenuLink key={i.path + i.name} item={i} onPick={pick} />)}</div>}
                    </div>
                  );
                })}
                {allowed(SWITCH) && <div className="mt-2 border-t border-line/60 pt-2"><MenuLink item={SWITCH} onPick={pick} /></div>}
              </>
            )}
          </nav>
          <div className="mt-6 border-t border-line/60 px-3 pt-4 text-sm">
            <p className="truncate">{user.name}</p>
            <p className="mb-3 text-xs capitalize text-soft">{user.role}</p>
            <button className="btn-sm w-full" onClick={logout}>Log out</button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-6 xl:p-8">
        {site.ready ? <Outlet key={site.key} /> : <Spinner />}
      </main>
    </div>
  );
}

export default function AdminLayout() {
  return <AdminSiteProvider><Shell /></AdminSiteProvider>;
}
