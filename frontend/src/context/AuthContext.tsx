import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, get, post, setCsrf } from '../services/api';
import type { AdminUser } from '../types';

interface Auth {
  user: AdminUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  can: (role: 'manager' | 'finance' | 'superadmin') => boolean;
}
const Ctx = createContext<Auth>(null!);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);

  const accept = useCallback((u: AdminUser | null) => {
    setCsrf(u?.csrfToken ?? '');
    setUser(u);
  }, []);

  useEffect(() => {
    get<AdminUser>('/auth/me').then(accept, () => accept(null)).finally(() => setLoading(false));
    // An expired session anywhere in the dashboard returns the user to sign-in.
    const id = api.interceptors.response.use(undefined, (err) => {
      if (err.response?.status === 401 && err.response.data?.error?.code === 'UNAUTHENTICATED') accept(null);
      return Promise.reject(err);
    });
    return () => api.interceptors.response.eject(id);
  }, [accept]);

  const value: Auth = {
    user,
    loading,
    login: async (email, password) => accept(await post<AdminUser>('/auth/login', { email, password })),
    logout: async () => {
      try {
        await post('/auth/logout');
      } finally {
        accept(null);
      }
    },
    can: (role) => user?.role === 'superadmin' || user?.role === role,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
