import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage, get, post } from '../../services/api';
import { AccessNotice, Decision, noticeTitle } from '../experience';
import { Alert, Modal, Fancy, Reveal } from '../ui';
import { usePoll } from '../virtual/shared';
import { AdRenderer } from '../ads/AdView';
import { useAdSlot, useAds } from '../ads/AdsProvider';
import Auditorium from './Auditorium';
import StageCarousel from './StageCarousel';
import type { StageView } from './types';

/** "Enter Main Stage": the server checks the ticket (or Elite Guest link) and only then hands over the destination. Also used by the 3D venue. */
export function useEnterStage(preview = false) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<Decision | null>(null);

  async function enter() {
    if (preview) return;
    setBusy(true);
    setError('');
    try {
      const d = await post<Decision>('/main-stage/enter');
      if (!d.allowed || !d.url) return setNotice(d);
      if (/^https:/i.test(d.url)) window.location.assign(d.url);
      else navigate(d.url);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const popup = notice && (
    <Modal title={noticeTitle(notice)} onClose={() => setNotice(null)}>
      <AccessNotice decision={notice} sectionKey="stage" onRetry={() => { setNotice(null); enter(); }} />
    </Modal>
  );
  return { enter, busy, error, popup };
}

function EnterButton({ label, preview }: { label: string; preview: boolean }) {
  const { enter, busy, error, popup } = useEnterStage(preview);
  return (
    <div className="flex flex-col items-center gap-3">
      <button type="button" onClick={enter} disabled={busy} title={preview ? 'Preview only' : undefined}
        className="btn-primary min-h-[54px] rounded-full px-10 text-base tracking-wide shadow-[0_14px_34px_-14px_rgba(32,87,166,0.85)] sm:px-14 sm:text-lg">
        {busy ? 'Checking your access…' : label}
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
      </button>
      {error && <Alert>{error}</Alert>}
      {popup}
    </div>
  );
}

/** The Main Stage auditorium with the rotating Elite Guest gallery. Shown publicly, for promotion. */
export function MainStageView({ stage, preview = false }: { stage: StageView; preview?: boolean }) {
  const left = useAdSlot('stage-left');
  const right = useAdSlot('stage-right');
  const side = (slot: typeof left, placement: string) => slot && <AdRenderer placement={placement} ads={slot.ads} rotationSec={slot.rotationSec} />;
  const { blank } = useAds();
  const panel = (slot: typeof left, placement: 'stage-left' | 'stage-right') => {
    if (!slot && (preview || !blank.includes(placement))) return null;
    return <div className="hidden lg:block lg:w-[18%] lg:shrink-0">{slot ? side(slot, placement) : <div aria-hidden className="h-full rounded-2xl bg-black" />}</div>;
  };

  return (
    <section id="main-stage" aria-labelledby="main-stage-title" className="relative scroll-mt-20 overflow-hidden border-t border-[#b8d6ff1c] py-16 sm:py-24">
      <Reveal className="container-x mb-8 sm:mb-12">
        <p className="eyebrow">{stage.eyebrow}</p>
        <h2 id="main-stage-title" className="h-section"><Fancy text={stage.heading} /></h2>
      </Reveal>

      {/* Ad, Main Stage, ad. An empty side shows a black panel unless the admin hides it; on phones only real ads show, below. */}
      <div className="mx-auto w-full max-w-[1440px] px-3 sm:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch lg:justify-center">
          {panel(left, 'stage-left')}
          <div className="min-w-0 flex-1 overflow-hidden rounded-3xl lg:max-w-[1100px] border border-line/70 shadow-[var(--shadow-lift)]">
            <Auditorium background={stage.background} title={stage.screenTitle} subtitle={stage.screenSubtitle}>
              <div className="relative z-10 mx-auto -mt-4 w-full px-2 sm:-mt-2 sm:px-4">
                <StageCarousel guests={stage.guests} autoRotate={stage.autoRotate} intervalSec={stage.intervalSec} direction={stage.direction} />
              </div>
              <div className="relative z-10 pb-10 pt-8 sm:pb-12 sm:pt-10">
                <EnterButton label={stage.buttonText} preview={preview} />
                {!stage.open && <p className="mt-3 text-center text-sm font-medium text-soft">Coming soon. The Main Stage is not open yet.</p>}
              </div>
            </Auditorium>
          </div>
          {panel(right, 'stage-right')}
          {(left || right) && (
            <div className={`grid gap-3 lg:hidden ${left && right ? 'grid-cols-2' : 'mx-auto w-1/2 min-w-[12rem] grid-cols-1'}`}>
              {left && <div className="min-h-[18rem]">{side(left, 'stage-left')}</div>}
              {right && <div className="min-h-[18rem]">{side(right, 'stage-right')}</div>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** Fetches the published Main Stage; new guests and published changes appear without a reload or redeployment. */
export default function MainStage() {
  const [stage, setStage] = useState<StageView | null>(null);
  usePoll(() => get<StageView>('/main-stage').then(setStage, () => undefined), 30_000);
  // If it cannot be loaded, or the Super Admin has switched it off, the rest of the homepage is unaffected.
  if (!stage?.enabled) return null;
  return <MainStageView stage={stage} />;
}
