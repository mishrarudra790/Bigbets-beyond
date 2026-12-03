import { createContext, ReactNode, useContext } from 'react';
import { useFetch } from '../hooks/useFetch';
import type { EventDetails } from '../types';

const Ctx = createContext<{ event: EventDetails | null; error: string; reload: () => void }>({ event: null, error: '', reload: () => {} });
export const useEvent = () => useContext(Ctx);

export function EventProvider({ children }: { children: ReactNode }) {
  const { data, error, reload } = useFetch<EventDetails>('/event');
  return <Ctx.Provider value={{ event: data, error, reload }}>{children}</Ctx.Provider>;
}
