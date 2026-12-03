export const IST = 'Asia/Kolkata';
export const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

export const money = (amount: number, currency = 'INR') =>
  amount === 0 ? 'Free' : new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency, maximumFractionDigits: amount % 1 ? 2 : 0 }).format(amount);

export const time = (iso: string, zone = IST) => new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: zone }).format(new Date(iso));
export const day = (iso: string, zone = IST) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: zone }).format(new Date(iso));
export const shortDay = (iso: string, zone = IST) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: zone }).format(new Date(iso));
export const dateTime = (iso: string) => `${day(iso)}, ${time(iso)} IST`;
export const label = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

// datetime-local inputs are always read and written as IST, whatever the admin's own timezone.
export const toIstInput = (iso?: string) => (iso ? new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 16) : '');
export const fromIstInput = (value: string) => (value ? new Date(`${value}:00+05:30`).toISOString() : '');

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(-2).map((p) => p[0]).join('').toUpperCase();
