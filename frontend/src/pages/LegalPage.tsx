import { Link } from 'react-router-dom';
import { PolicyBody } from '../components/Legal';
import { Async } from '../components/ui';
import { useEvent } from '../context/EventContext';
import { useFetch } from '../hooks/useFetch';
import type { Legal, PolicyType } from '../types';

export default function LegalPage({ type }: { type: PolicyType }) {
  const { event } = useEvent();
  const { data, loading, error, reload } = useFetch<Legal>('/legal');
  return (
    <div className="container-x max-w-3xl py-10 sm:py-14">
      <Async loading={loading} error={error} retry={reload}>
        {data && (
          <>
            <p className="eyebrow">Legal</p>
            <h1 className="h-section mb-6">{data.policies[type].title}</h1>
            <article className="glass p-5 sm:p-8">
              <PolicyBody policy={data.policies[type]} paid={data.paidRegistrationEnabled} />
              <p className="mt-8 border-t border-white/10 pt-4 text-sm text-soft">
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
  );
}
