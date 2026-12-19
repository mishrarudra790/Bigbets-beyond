import { ReactNode } from 'react';

export type ZoneState = 'live' | 'waiting' | 'empty' | 'off';
export interface ZoneInfo { state: ZoneState; total: number; live: number }

const STYLE: Record<ZoneState, string> = {
  live: 'border-emerald-500 bg-emerald-50 text-emerald-900 hover:bg-emerald-100',
  waiting: 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100',
  empty: 'border-dashed border-electric/60 bg-electric/[0.05] text-electric hover:bg-electric/10',
  off: 'border-line bg-ice/[0.04] text-soft hover:bg-ice/[0.07]',
};
const CHIP: Record<ZoneState, (z: ZoneInfo) => string> = {
  live: (z) => `● Live · ${z.live} ad${z.live > 1 ? 's' : ''}`,
  waiting: (z) => `Not live yet · ${z.total}`,
  empty: () => '＋ Add',
  off: () => 'Switched off',
};

interface Props { zones: Record<string, ZoneInfo>; labels: Record<string, string>; onPick: (key: string) => void }

/** A drawing of the website. Every ad area is a button: click it to add or change what shows there. */
export default function AdLayoutMap({ zones, labels, onPick }: Props) {
  const Zone = ({ k, className = '', tall = false, short }: { k: string; className?: string; tall?: boolean; short?: string }) => {
    const z = zones[k] ?? { state: 'empty', total: 0, live: 0 };
    return (
      <button type="button" onClick={() => onPick(k)} aria-label={`${labels[k] ?? k}: ${CHIP[z.state](z)}. Click to edit.`}
        className={`group flex ${className.includes('w-[') ? '' : 'w-full'} min-w-0 flex-col items-center justify-center gap-1 rounded-lg border-2 px-2 py-2 text-center text-[11px] font-semibold leading-tight transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neon sm:text-xs ${STYLE[z.state]} ${tall ? 'min-h-[11rem] sm:min-h-[15rem]' : 'min-h-[3.25rem]'} ${className}`}>
        <span className="line-clamp-2">{short ?? labels[k] ?? k}</span>
        <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold">{CHIP[z.state](z)}</span>
      </button>
    );
  };
  const Faux = ({ children, className = '' }: { children?: ReactNode; className?: string }) => (
    <div aria-hidden className={`flex items-center justify-center rounded-lg bg-ice/[0.06] text-center text-[10px] font-medium uppercase tracking-wider text-soft ${className}`}>{children}</div>
  );

  return (
    <div className="space-y-6">
      <section aria-label="Homepage layout">
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-soft">Homepage</h3>
        <div className="space-y-2 rounded-2xl border border-line bg-navy p-3 sm:p-4">
          <Faux className="h-7">Navigation</Faux>
          <div className="grid grid-cols-[1.2fr_1fr] gap-2">
            <Faux className="h-20 flex-col gap-1.5 px-3 normal-case"><span className="h-2 w-4/5 rounded bg-ice/20" /><span className="h-2 w-3/5 rounded bg-neon/30" /><span className="h-2 w-2/3 rounded bg-ice/10" /></Faux>
            <Faux className="h-20"><span className="h-14 w-14 rounded-full bg-ice/20" /></Faux>
          </div>
          <Faux className="mx-auto h-8 w-4/5">Countdown</Faux>
          <Zone k="presenting" short="Presenting & Diamond Partners (logos)" />
          <div className="flex gap-2">
            <Zone k="stage-left" tall className="w-[22%] shrink-0" short="Main Stage · left ad" />
            <Faux className="min-h-[11rem] flex-1 flex-col gap-2 bg-gradient-to-b from-electric/20 to-ice/10 sm:min-h-[15rem]"><span>Main Stage</span><span className="flex gap-1">{[0, 1, 2, 3, 4].map((i) => <span key={i} className={`h-10 rounded bg-white/70 ${i === 2 ? 'w-8' : 'w-5'}`} />)}</span><span className="rounded-full bg-electric px-3 py-1 text-[10px] text-white">Enter Main Stage</span></Faux>
            <Zone k="stage-right" tall className="w-[22%] shrink-0" short="Main Stage · right ad" />
          </div>
          <Zone k="banner" short="Horizontal banner" />
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5 rounded-lg bg-ice/[0.06] p-2"><Faux className="h-8 bg-transparent">Small Rooms</Faux><Zone k="rooms" short="“Powered by” sponsor" /></div>
            <div className="space-y-1.5 rounded-lg bg-ice/[0.06] p-2"><Faux className="h-8 bg-transparent">Startup Zone</Faux><Zone k="startup-zone" short="“In Partnership with”" /></div>
          </div>
          <Zone k="ticker" short="Live News ticker (sponsored messages)" />
          <Zone k="partners" short="Official Partners (logos)" />
          <Faux className="h-9">About · Guests & Speakers</Faux>
          <div className="space-y-1.5 rounded-lg bg-ice/[0.06] p-2"><Faux className="h-6 bg-transparent">Event Agenda</Faux><Zone k="agenda" short="Agenda advertisement" /></div>
          <Faux className="h-7">FAQs · Contact</Faux>
          <Zone k="footer" short="Footer logos" />
        </div>
      </section>

      <section aria-label="Other pages">
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-soft">Other pages</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {([['startup-fair', 'Startup Fair page'], ['guest-rooms', 'Guest & Investor rooms page'], ['small-room', 'Each small room (sponsor badge)'], ['session-break', 'Live session breaks (Main Stage page)'], ['awards', 'Awards & Prize Distribution'], ['booking', 'Booking confirmation page']] as const).map(([k, name]) => (
            <div key={k} className="space-y-1.5 rounded-2xl border border-line bg-navy p-3">
              <Faux className="h-6">{name}</Faux>
              <Zone k={k} short="Advertisement" />
            </div>
          ))}
        </div>
      </section>

      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-soft" aria-label="Legend">
        <li><span className="mr-1 inline-block h-3 w-3 rounded border-2 border-emerald-500 bg-emerald-50 align-middle" />Live on the website</li>
        <li><span className="mr-1 inline-block h-3 w-3 rounded border-2 border-amber-400 bg-amber-50 align-middle" />Added, not live yet</li>
        <li><span className="mr-1 inline-block h-3 w-3 rounded border-2 border-dashed border-electric/60 align-middle" />Empty: click to add</li>
        <li><span className="mr-1 inline-block h-3 w-3 rounded border-2 border-line bg-ice/[0.04] align-middle" />Switched off</li>
      </ul>
    </div>
  );
}
