import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { AccessNotice, noticeTitle, useOpenSection } from '../components/experience';
import { AdSlot } from '../components/ads/AdView';
import { Alert, Spinner } from '../components/ui';
import { keepInvite } from '../services/api';

/** /experience/:key: where invitation links and sign-in lead. Checks access, then goes to the destination. */
export default function Experience() {
  const { key = '' } = useParams();
  const { hash } = useLocation();
  const { open, error, notice } = useOpenSection();
  // Read once: the token is kept on this device and leaves the address bar with the redirect.
  const [invite] = useState(() => (hash.startsWith('#invite=') ? hash.slice(8) : ''));
  useEffect(() => {
    if (invite) keepInvite(invite);
    open(key, true);
  }, [key, invite, open]);

  return (
    <div className="container-x max-w-md py-16 sm:py-24">
      {error ? <Alert>{error}</Alert> : !notice ? <Spinner /> : (
        <div className="glass p-6 text-center sm:p-8">
          <h1 className="mb-4 font-display text-2xl font-semibold">{noticeTitle(notice.decision)}</h1>
          <AccessNotice decision={notice.decision} sectionKey={key} />
          <Link to="/#featured" className="mt-5 inline-block text-sm text-neon underline">Back to the experiences</Link>
        </div>
      )}
      {key === 'awards' && <AdSlot placement="awards" className="mt-6" />}
    </div>
  );
}
