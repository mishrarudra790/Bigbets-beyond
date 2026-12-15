import { KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AsYouType, CountryCode, getCountries, getCountryCallingCode, parsePhoneNumberFromString } from 'libphonenumber-js/max';

export const DEFAULT_COUNTRY: CountryCode = 'IN';

interface Option { code: CountryCode; name: string; dial: string }

const names = new Intl.DisplayNames(['en'], { type: 'region' });
const OPTIONS: Option[] = getCountries()
  .map((code) => ({ code, name: names.of(code) ?? code, dial: `+${getCountryCallingCode(code)}` }))
  .sort((a, b) => a.name.localeCompare(b.name));
const BY_CODE = new Map(OPTIONS.map((o) => [o.code, o]));

/** Calling codes shared by several countries, and the one people mean by default. */
const MAIN: Record<string, CountryCode> = { '1': 'US', '7': 'RU', '39': 'IT', '44': 'GB', '47': 'NO', '61': 'AU', '212': 'MA', '262': 'RE', '358': 'FI', '590': 'GP', '599': 'CW' };

export const flagUrl = (code: string) => `/flags/${code.toLowerCase()}.svg`;

/** The number to store: E.164 when it parses (+919876543210), otherwise the raw "+code digits" so validation can reject it. */
export function toE164(country: CountryCode, digits: string) {
  if (!digits) return '';
  const parsed = parsePhoneNumberFromString(digits, country);
  return parsed?.number ?? `+${getCountryCallingCode(country)}${digits}`;
}

/** True only for a complete number that is valid for its country. */
export function isValidMobile(e164: string) {
  const p = parsePhoneNumberFromString(e164);
  // A mobile field: complete, valid for its country, and not a landline or special-rate number.
  return Boolean(p?.isValid()) && !['FIXED_LINE', 'TOLL_FREE', 'PREMIUM_RATE', 'SHARED_COST', 'PAGER'].includes(p!.getType() ?? '');
}

/** Splits a stored number back into country and national digits (for example when the form is restored). */
function split(value: string): { country: CountryCode; digits: string } {
  const p = value ? parsePhoneNumberFromString(value) : undefined;
  if (p?.country) return { country: p.country, digits: p.nationalNumber };
  return { country: DEFAULT_COUNTRY, digits: '' };
}

function Flag({ code, className = 'h-4 w-6' }: { code: string; className?: string }) {
  return <img src={flagUrl(code)} alt="" loading="lazy" decoding="async" width={24} height={16} className={`${className} shrink-0 rounded-[3px] object-cover ring-1 ring-white/15`} />;
}

interface Props {
  value: string;
  onChange: (e164: string) => void;
  onBlur?: () => void;
  error?: string;
  label?: string;
  id?: string;
}

/** International mobile field: flag + dialling code selector with search, and a number box that formats as you type. */
export default function PhoneInput({ value, onChange, onBlur, error, label = 'Mobile number', id }: Props) {
  const uid = useId();
  const inputId = id ?? `${uid}-tel`;
  const listId = `${uid}-list`;
  const initial = useMemo(() => split(value), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [country, setCountry] = useState<CountryCode>(initial.country);
  const [digits, setDigits] = useState(initial.digits);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const current = BY_CODE.get(country)!;

  const results = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\+/, '');
    if (!q) return OPTIONS;
    // Best matches first: names that start with the search, then words that start with it, then anything containing it.
    const rank = (o: Option) => {
      const n = o.name.toLowerCase();
      if (o.code.toLowerCase() === q || o.dial.slice(1) === q) return 0;
      if (n.startsWith(q)) return 1;
      if (n.split(/[\s(),-]+/).some((w) => w.startsWith(q)) || o.dial.slice(1).startsWith(q)) return 2;
      return n.includes(q) ? 3 : 9;
    };
    return OPTIONS.map((o) => [o, rank(o)] as const).filter(([, r]) => r < 9).sort((a, b) => a[1] - b[1]).map(([o]) => o);
  }, [query]);

  // A value restored from outside (for example a form reset) is shown as it is.
  useEffect(() => {
    if (!value && digits) { setDigits(''); }
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    setActive(Math.max(0, results.findIndex((o) => o.code === country)));
    search.current?.focus();
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => { list.current?.children[active]?.scrollIntoView({ block: 'nearest' }); }, [active, open]);

  const emit = (c: CountryCode, d: string) => onChange(toE164(c, d));

  function type(raw: string) {
    // Pasting a full international number (+44 7911 123456, or 0044...) picks the country and drops the code, so it is never doubled.
    const trimmed = raw.trim();
    if (trimmed.startsWith('+') || trimmed.startsWith('00')) {
      const p = parsePhoneNumberFromString(trimmed.startsWith('00') ? `+${trimmed.slice(2)}` : trimmed);
      if (p?.country) {
        // Some codes are shared (+44, +1, +7...). Keep the chosen country when it uses the same code, otherwise pick the main one.
        const same = getCountryCallingCode(country) === p.countryCallingCode;
        const next = same ? country : MAIN[p.countryCallingCode] ?? p.country;
        setCountry(next); setDigits(p.nationalNumber); emit(next, p.nationalNumber); return;
      }
    }
    const d = raw.replace(/\D/g, '').slice(0, 15);
    setDigits(d);
    emit(country, d);
  }

  function choose(o: Option) {
    setCountry(o.code); // the typed digits are kept
    setOpen(false);
    setQuery('');
    emit(o.code, digits);
    document.getElementById(inputId)?.focus();
  }

  function onSearchKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(results.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(results.length - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (results[active]) choose(results[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    else if (e.key === 'Tab') setOpen(false);
  }

  // Formats as you type using the country's own rules, shown without the calling code (it is already in the selector).
  const dial = getCountryCallingCode(country);
  const shown = digits ? new AsYouType().input(`+${dial}${digits}`).replace(new RegExp(`^\\+${dial}\\s*`), '') || digits : '';

  return (
    <div ref={root} className="relative">
      <label htmlFor={inputId} className="label">{label}</label>
      <div className={`flex min-h-[44px] items-stretch rounded-xl border bg-navy/80 transition focus-within:border-transparent focus-within:shadow-[0_0_0_2px_rgba(123,44,255,0.55),0_0_18px_rgba(8,123,255,0.35)] ${error ? 'border-red-400/60' : 'border-soft/25'}`}>
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={`Country code: ${current.name} ${current.dial}. Change country`}
          onClick={() => setOpen((o) => !o)}
          onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); } }}
          className="flex shrink-0 items-center gap-2 rounded-l-xl border-r border-soft/20 px-3 text-sm text-ice transition hover:bg-white/5 focus:outline-none focus-visible:bg-white/10"
        >
          <Flag code={country} />
          <span className="tabular-nums">{current.dial}</span>
          <svg viewBox="0 0 20 20" aria-hidden className={`h-4 w-4 text-soft transition ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m5 8 5 5 5-5" /></svg>
        </button>
        <input
          id={inputId}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="Enter your mobile number"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${inputId}-err` : undefined}
          value={shown}
          onChange={(e) => type(e.target.value)}
          onBlur={onBlur}
          className="min-w-0 flex-1 rounded-r-xl bg-transparent px-3 py-2 text-base text-ice placeholder:text-soft/60 focus:outline-none sm:text-sm"
        />
      </div>

      {open && (
        <div className="absolute left-0 z-40 mt-2 w-full min-w-[16rem] max-w-[24rem] overflow-hidden rounded-xl border border-soft/25 bg-[#0f1730] shadow-2xl">
          <div className="border-b border-white/10 p-2">
            <input
              ref={search}
              type="search"
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={results[active] ? `${listId}-${results[active].code}` : undefined}
              aria-label="Search country or dialling code"
              placeholder="Search country or code"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
              className="min-h-[40px] w-full rounded-lg border border-soft/25 bg-navy/80 px-3 text-base text-ice placeholder:text-soft/60 focus:border-neon focus:outline-none sm:text-sm"
            />
          </div>
          <ul ref={list} id={listId} role="listbox" aria-label="Countries" className="max-h-64 overflow-y-auto py-1">
            {results.length === 0 && <li className="px-4 py-3 text-sm text-soft">No country found</li>}
            {results.map((o, i) => (
              <li
                key={o.code}
                id={`${listId}-${o.code}`}
                role="option"
                aria-selected={o.code === country}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(o)}
                className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-sm ${i === active ? 'bg-purple2/25' : ''} ${o.code === country ? 'text-neon' : 'text-ice'}`}
              >
                <Flag code={o.code} />
                <span className="min-w-0 flex-1 truncate">{o.name}</span>
                <span className="tabular-nums text-soft">{o.dial}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && <span id={`${inputId}-err`} className="mt-1 block text-xs text-red-300">{error}</span>}
    </div>
  );
}
