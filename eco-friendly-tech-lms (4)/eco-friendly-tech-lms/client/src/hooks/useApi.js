import { useCallback, useEffect, useRef, useState } from 'react';
import { getSocket } from '../socket/socket.js';

/** Loads data and exposes reload(); optional socket events trigger a silent refetch (real-time sync with MongoDB as the source of truth). */
export function useApi(fn, deps = [], { events = [] } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const seq = useRef(0);

  const load = useCallback(async (silent = false) => {
    const n = ++seq.current;
    if (!silent) setLoading(true);
    try {
      const r = await fnRef.current();
      if (n === seq.current) { setData(r); setError(''); }
    } catch (e) {
      if (n === seq.current) setError(e.message || 'Failed to load');
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => { load(false); }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  const evKey = events.join('|');
  useEffect(() => {
    const s = getSocket();
    if (!s || !events.length) return undefined;
    let t;
    const h = () => { clearTimeout(t); t = setTimeout(() => load(true), 250); };
    events.forEach((e) => s.on(e, h));
    s.on('connect', h); // refetch after a reconnect so nothing missed while offline
    return () => { clearTimeout(t); events.forEach((e) => s.off(e, h)); s.off('connect', h); };
  }, [evKey, load]); // eslint-disable-line react-hooks/exhaustive-deps

  return { data, setData, error, loading, reload: () => load(false), refresh: () => load(true) };
}

export function useSocketEvent(event, handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const s = getSocket();
    if (!s) return undefined;
    const h = (p) => ref.current(p);
    s.on(event, h);
    return () => s.off(event, h);
  }, [event]);
}

export function useDebounce(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
