import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../services/api';

export function useFetch<T>(url: string, params?: Record<string, unknown>) {
  const [data, setData] = useState<T | null>(null);
  const [meta, setMeta] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);
  const key = JSON.stringify(params ?? {});

  const reload = useCallback(async () => {
    const id = ++latest.current; // ignore responses that arrive out of order
    setLoading(true);
    try {
      const res = await api.get(url, { params: JSON.parse(key) });
      if (id !== latest.current) return;
      setData(res.data.data);
      setMeta(res.data.meta);
      setError('');
    } catch (e) {
      if (id === latest.current) setError(errorMessage(e));
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [url, key]);

  // Picks up changes in the background, without showing the loading state again.
  const refresh = useCallback(async () => {
    const id = ++latest.current;
    try {
      const res = await api.get(url, { params: JSON.parse(key) });
      if (id !== latest.current) return;
      setData(res.data.data);
      setMeta(res.data.meta);
      setError('');
    } catch {
      /* keep showing what we have */
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [url, key]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, meta, error, loading, reload, refresh };
}
