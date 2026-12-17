import axios from 'axios';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { forgetBooking, get, preferBooking, savedBookings, tokenHeader } from '../services/api';
import type { Booking } from '../types';

/**
 * Who is signed in on this device. A saved booking only counts once the server confirms it is
 * approved, so the header never relies on what is merely stored in the browser.
 */
export interface ParticipantState { status: 'none' | 'checking' | 'approved'; id: string; name: string }
const NONE: ParticipantState = { status: 'none', id: '', name: '' };

const Ctx = createContext<{ participant: ParticipantState; logout: () => void }>({ participant: NONE, logout: () => {} });
export const useParticipant = () => useContext(Ctx);

export function ParticipantProvider({ children }: { children: ReactNode }) {
  // With a saved booking we start in "checking" so that the header does not flash the wrong buttons.
  const [participant, setParticipant] = useState<ParticipantState>(() => (Object.keys(savedBookings()).length ? { ...NONE, status: 'checking' } : NONE));
  const run = useRef(0);

  const verify = useCallback(async () => {
    const n = ++run.current;
    const entries = Object.entries(savedBookings()).reverse(); // newest first
    if (!entries.length) {
      setParticipant(NONE);
      return;
    }
    setParticipant((s) => (s.status === 'approved' ? s : { ...s, status: 'checking' }));
    let unreachable = false;
    for (const [id, token] of entries) {
      try {
        const booking = await get<Booking>(`/registrations/${id}`, tokenHeader(token));
        if (n !== run.current) return;
        if (booking.confirmed && booking.registrationStatus === 'approved') {
          preferBooking(id);
          setParticipant({ status: 'approved', id, name: booking.fullName });
          return;
        }
      } catch (e) {
        if (!axios.isAxiosError(e) || !e.response) unreachable = true;
      }
    }
    if (n !== run.current) return;
    // If the server could not be reached, keep what was already verified instead of logging the person out.
    setParticipant((s) => (unreachable && s.status === 'approved' ? s : NONE));
  }, []);

  useEffect(() => {
    verify();
    const again = () => { if (document.visibilityState !== 'hidden') verify(); };
    window.addEventListener('summit:bookings', verify); // registered, or logged out, in this tab
    window.addEventListener('storage', verify); // ... or in another tab
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('summit:bookings', verify);
      window.removeEventListener('storage', verify);
      document.removeEventListener('visibilitychange', again);
    };
  }, [verify]);

  const logout = useCallback(() => {
    Object.keys(savedBookings()).forEach(forgetBooking);
    setParticipant(NONE);
  }, []);

  const value = useMemo(() => ({ participant, logout }), [participant, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
