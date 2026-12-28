import { useState } from 'react';
import { Link, Navigate, NavLink, Outlet } from 'react-router-dom';
import { Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';

const NAV = [
  ['', 'Overview'], ['registrations', 'Registrations'], ['speakers', 'Guests & Speakers'], ['partners', 'Partners & Sponsors'], ['event', 'Event & Agenda'],
  ['virtual', 'Virtual Room Management'], ['tickets', 'Ticket Management'], ['legal', 'Legal & consent'], ['reports', 'Reports'], ['activity', 'Activity'],
];

// Homepage event lobby: shown to the Super Admin only (the server enforces the same).
const LOBBY_NAV = [
  ['homepage', 'Homepage Management'],
  ['3d-design', '3D Design (On / Off)'],
  ['registration-form', 'Registration Form Settings'],
  ['event-time', 'Event Date & Time'],
  ['experience', 'Summit Experience & Access Management'],
  ['main-stage', 'Main Stage Management'], ['lobby-rooms', 'Manage Small Rooms'], ['lobby-startup', 'Manage Startup Zone'],
  ['lobby-price', 'Manage Price Section'], ['lobby-news', 'Manage Live News'],
  ['ads', 'Advertisements'],
];

export default function AdminLayout() {
  const { user, loading, logout } = useAuth();
  const [open, setOpen] = useState(false);
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/admin/login" replace />;
  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 z-30 border-b border-line/60 bg-slate2 lg:h-screen lg:w-60 lg:shrink-0 lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <div className="flex h-16 items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2 font-display font-semibold"><img src="/logo-mark.webp" alt="" width={320} height={206} className="h-8 w-auto" />BEYOND <span className="text-neon">Admin</span></Link>
          <button className="btn-sm lg:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Menu'}</button>
        </div>
        <div className={`${open ? 'block' : 'hidden'} max-h-[calc(100dvh-4rem)] overflow-y-auto px-3 pb-4 lg:block lg:max-h-none`}>
          <nav className="space-y-1">
            {user.role === 'superadmin' && (
              <div className="mb-2 border-b border-line/60 pb-2">
                <p className="px-3 pb-1 pt-2 text-xs font-semibold text-soft">Event Management</p>
                <NavLink to="/admin/dashboard/event-mode" onClick={() => setOpen(false)} className={({ isActive }) => `block rounded-lg px-3 py-2.5 text-sm ${isActive ? 'bg-electric font-semibold text-white' : 'text-soft hover:bg-ice/[0.04]'}`}>Event Mode</NavLink>
              </div>
            )}
            {[...NAV.flatMap((n) => (n[0] === 'tickets' && user.role !== 'viewer' ? [n, ['tickets/design', 'Ticket Design & Templates'], ['tickets/security', 'Authentication & Security']] : [n])), ...(user.role === 'superadmin' ? LOBBY_NAV : [])].map(([path, name]) => (
              <NavLink key={path} to={path ? `/admin/dashboard/${path}` : '/admin/dashboard'} end onClick={() => setOpen(false)}
                className={({ isActive }) => `block rounded-lg px-3 py-2.5 text-sm ${isActive ? 'bg-electric font-semibold text-white' : 'text-soft hover:bg-ice/[0.04]'}`}>
                {name}
              </NavLink>
            ))}
          </nav>
          <div className="mt-6 border-t border-line/60 px-3 pt-4 text-sm">
            <p className="truncate">{user.name}</p>
            <p className="mb-3 text-xs capitalize text-soft">{user.role}</p>
            <button className="btn-sm w-full" onClick={logout}>Log out</button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-6 xl:p-8">
        <Outlet />
      </main>
    </div>
  );
}
