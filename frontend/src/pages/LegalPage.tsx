import { Link, NavLink } from 'react-router-dom';
import { PolicyBody } from '../components/Legal';
import { Async } from '../components/ui';
import { useEvent } from '../context/EventContext';
import { useSite } from '../context/SiteContext';
import { useFetch } from '../hooks/useFetch';
import type { Legal, PolicyType } from '../types';

const PAGES = [['/terms', 'Terms & Conditions'], ['/privacy', 'Privacy Policy'], ['/refund-policy', 'Cancellation & Refunds'], ['/disclaimer', 'Disclaimer']];

export default function LegalPage({ type }: { type: PolicyType }) {
  const { event } = useEvent();
  const heading = useSite().site.mode === 'event' ? 'Event policies' : 'Summit policies';
  const { data, loading, error, reload } = useFetch<Legal>('/legal');
  return (
    <div className="container-x grid gap-8 py-12 sm:py-20 lg:grid-cols-[1fr_2.3fr] lg:gap-14">
      <aside>
        <nav aria-label={heading} className="lg:sticky lg:top-[calc(var(--header)+3rem)]">
          <p className="eyebrow">{heading}</p>
          <ul className="flex flex-wrap gap-x-6 lg:block">
            {PAGES.map(([to, name]) => <li key={to}><NavLink to={to} className={({ isActive }) => `inline-flex min-h-[44px] items-center transition hover:text-neon ${isActive ? 'text-neon' : 'text-ice'}`}>{name}</NavLink></li>)}
          </ul>
        </nav>
      </aside>
      <div className="max-w-[760px]">
        <Async loading={loading} error={error} retry={reload}>
          {data && (
            <>
              <h1 className="h-section mb-8 border-b border-[#b8d6ff30] pb-8">{data.policies[type].title}</h1>
              <article className="leading-relaxed">
                <PolicyBody policy={data.policies[type]} paid={data.paidRegistrationEnabled} />
                <p className="mt-10 border-t border-[#b8d6ff30] pt-5 text-soft">
                  Queries:{' '}
                  {event?.contactEmail ? (
                    <a className="text-neon underline" href={`mailto:${event.contactEmail}`}>{event.contactEmail}</a>
                  ) : (
                    <Link className="text-neon underline" to="/#contact">use the contact form</Link>
                  )}
                </p>
              </article>
            </>
          )}
        </Async>
      </div>
    </div>
  );
}
