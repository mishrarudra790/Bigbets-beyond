import { useEffect } from 'react';
import { useParticipant } from '../context/ParticipantContext';
import { accessHeaders, clearEventSession, eventSessionKey, post } from '../services/api';

const EVERY_MS = 30_000;

/**
 * Keeps this tab's place in the event alive with a heartbeat every 30 seconds, and brings it back after an internet interruption.
 * It does nothing for visitors and for tickets that are not limited to one device.
 */
export default function EventSessionKeeper() {
  const { participant } = useParticipant();
  useEffect(() => {
    if (participant.status !== 'approved') return;
    let stopped = false;
    const beat = async () => {
      const key = eventSessionKey();
      if (stopped || !key || document.visibilityState === 'hidden') return;
      try {
        await post('/event/session/heartbeat', { key }, { headers: accessHeaders() });
      } catch (e: any) {
        const status = e?.response?.status;
        if (!status) return; // offline: try again at the next beat or when the connection returns
        if (status !== 409) return;
        // The place timed out while the connection was down. If nobody else took it, this tab is let straight back in.
        try {
          await post('/event/session', { sessionKey: key }, { headers: accessHeaders() });
        } catch {
          clearEventSession(); // another device holds the ticket now
        }
      }
    };
    const id = window.setInterval(beat, EVERY_MS);
    const wake = () => { if (document.visibilityState === 'visible') beat(); };
    window.addEventListener('online', beat);
    document.addEventListener('visibilitychange', wake);
    return () => { stopped = true; window.clearInterval(id); window.removeEventListener('online', beat); document.removeEventListener('visibilitychange', wake); };
  }, [participant.status]);
  return null;
}
