import { useSyncExternalStore } from 'react';

export const IST = 'Asia/Kolkata';
/** Some browsers still report the old names of these zones. */
const RENAMED: Record<string, string> = { 'Asia/Calcutta': IST, 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Europe/Kiev': 'Europe/Kyiv', 'Asia/Rangoon': 'Asia/Yangon' };
const canonical = (zone: string) => RENAMED[zone] ?? zone;
/** Taken from the browser or device: no location permission is involved. */
export const localZone = canonical(Intl.DateTimeFormat().resolvedOptions().timeZone || IST);

const isZone = (zone: string) => { try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; } };
const KEY = 'time-zone';
const saved = () => { try { const z = localStorage.getItem(KEY) ?? ''; return z && isZone(z) ? z : ''; } catch { return ''; } };

let chosen = saved(); // empty: follow the visitor's own zone
let primary = IST; // the event's primary zone, set by the Super Admin
let clockOffset = 0; // server time minus this device's time
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const viewZone = () => chosen || localZone;
export const eventZone = () => primary;
export function chooseZone(zone: string) {
  chosen = zone;
  try { if (zone) localStorage.setItem(KEY, zone); else localStorage.removeItem(KEY); } catch { /* storage blocked: the choice lasts for this visit */ }
  changed();
}
export function syncEvent(zone?: string, serverTime?: string) {
  if (serverTime) clockOffset = new Date(serverTime).getTime() - Date.now();
  if (zone && canonical(zone) !== primary) { primary = canonical(zone); changed(); }
}
/** The time now according to the server, so every visitor's countdown agrees. */
export const now = () => Date.now() + clockOffset;

/** Re-renders the component when the zone being shown changes. */
export const useZone = () => useSyncExternalStore(subscribe, () => `${chosen || localZone}|${chosen}|${primary}`).split('|')[0];

type When = string | number;
const format = (value: When, locale: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, options).format(new Date(value));
export const time = (iso: When, zone = viewZone()) => format(iso, 'en-IN', { hour: 'numeric', minute: '2-digit', timeZone: zone });
export const day = (iso: When, zone = viewZone()) => format(iso, 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: zone });
export const shortDay = (iso: When, zone = viewZone()) => format(iso, 'en-GB', { day: 'numeric', month: 'short', timeZone: zone });

/** Short name of a zone on a given date (IST, BST, EDT...), so daylight saving is reflected. */
export function zoneName(iso: When, zone = viewZone()) {
  if (canonical(zone) === IST) return 'IST';
  const name = (locale: string) => new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: 'short' }).formatToParts(new Date(iso)).find((p) => p.type === 'timeZoneName')?.value ?? zone;
  const us = name('en-US');
  return us.startsWith('GMT') ? name('en-GB') : us;
}

/** "6:00 pm – 8:00 pm EST", naming the end date too when it falls on another day in that zone. */
export function timeRange(start: When, end: When, zone = viewZone()) {
  const sameDay = day(start, zone) === day(end, zone);
  return `${time(start, zone)} – ${sameDay ? '' : `${shortDay(end, zone)}, `}${time(end, zone)} ${zoneName(start, zone)}`;
}

/** Admin screens: always the event's primary zone, and say so. */
export const dateTime = (iso: string) => `${day(iso, primary)}, ${time(iso, primary)} ${zoneName(iso, primary)}`;
export const label = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/** How far the zone's wall clock is ahead of UTC at that moment. */
function offsetAt(ms: number, zone: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}

// datetime-local inputs are read and written in the event's zone, whatever the admin's own time zone.
export const toZoneInput = (iso?: string, zone = primary) => (iso ? new Date(new Date(iso).getTime() + offsetAt(new Date(iso).getTime(), zone)).toISOString().slice(0, 16) : '');
export function fromZoneInput(value: string, zone = primary) {
  if (!value) return '';
  const wall = Date.parse(`${value}:00Z`);
  // Second pass corrects dates next to a daylight saving change.
  return new Date(wall - offsetAt(wall - offsetAt(wall, zone), zone)).toISOString();
}

export function allZones() {
  const list: string[] = (Intl as any).supportedValuesOf?.('timeZone') ?? [];
  return [...new Set([...list.map(canonical), IST, 'UTC', localZone])].sort();
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(-2).map((p) => p[0]).join('').toUpperCase();
