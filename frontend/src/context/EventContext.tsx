import { createContext, ReactNode, useContext, useEffect, useMemo } from 'react';
import { useFetch } from '../hooks/useFetch';
import type { EventDetails } from '../types';
import { syncEvent } from '../utils/format';

const Ctx = createContext<{ event: EventDetails | null; error: string; reload: () => void }>({ event: null, error: '', reload: () => {} });
export const useEvent = () => useContext(Ctx);

export function EventProvider({ children }: { children: ReactNode }) {
  const { data, error, reload, refresh } = useFetch<EventDetails>('/event');

  // Changes published in the admin reach open pages within a minute.
  useEffect(() => {
    const run = () => { if (document.visibilityState !== 'hidden') refresh(); };
    const id = window.setInterval(run, 60_000);
    document.addEventListener('visibilitychange', run);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', run); };
  }, [refresh]);
  useEffect(() => { if (data) syncEvent(data.timeZone, data.serverTime); }, [data]);

  // The same object until something really changes, so admin forms are not reset by a refresh.
  const fingerprint = data ? JSON.stringify({ ...data, serverTime: undefined }) : '';
  const event = useMemo(() => data, [fingerprint]); // eslint-disable-line react-hooks/exhaustive-deps

  return <Ctx.Provider value={{ event, error, reload }}>{children}</Ctx.Provider>;
}
