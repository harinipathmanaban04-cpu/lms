import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, session, setAuthLostHandler } from '../services/api.js';
import { connectSocket, disconnectSocket } from '../socket/socket.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(Boolean(session.token));
  const [notice, setNotice] = useState('');

  const drop = useCallback((msg = '') => { session.clear(); disconnectSocket(); setUser(null); if (msg) setNotice(msg); }, []);

  useEffect(() => {
    const handler = (err) => drop(err.code === 'ACCOUNT_INACTIVE' ? err.message : 'Your session has ended. Please sign in again.');
    setAuthLostHandler(handler);
    if (typeof window !== 'undefined') window.__onAuthLost = handler;
    if (!session.token) return;
    api.get('/auth/me', null, { silent: true })
      .then((r) => { session.setMedia(r.mediaToken); setUser(r.user); })
      .catch((e) => drop(e.code === 'ACCOUNT_INACTIVE' ? e.message : ''))
      .finally(() => setBooting(false));
  }, [drop]);

  // Synchronize authentication and handle multi-tab role switches
  useEffect(() => {
    const syncUser = () => {
      if (!session.token) {
        drop();
      } else {
        api.get('/auth/me', null, { silent: true })
          .then((r) => { session.setMedia(r.mediaToken); setUser(r.user); })
          .catch(() => drop());
      }
    };
    const onStorage = (e) => {
      if (e.key === 'lms.token') syncUser();
    };
    window.addEventListener('storage', onStorage);
    window.__onRoleConflict = syncUser;
    return () => {
      window.removeEventListener('storage', onStorage);
      window.__onRoleConflict = null;
    };
  }, [drop]);

  // Real-time: connect once signed in; react to forced deactivation immediately.
  useEffect(() => {
    if (!user) return undefined;
    const s = connectSocket();
    const onDeactivated = (p) => drop(p?.message || 'Your account has been deactivated.');
    const onErr = (e) => { if (e.message === 'inactive') drop('Your account is inactive. Please contact the administrator.'); else if (e.message === 'unauthorized') drop('Your session has ended. Please sign in again.'); };
    s.on('account:deactivated', onDeactivated);
    s.on('connect_error', onErr);
    return () => { s.off('account:deactivated', onDeactivated); s.off('connect_error', onErr); };
  }, [user?._id, drop]); // eslint-disable-line react-hooks/exhaustive-deps

  const login = useCallback(async (email, password, portal) => {
    const r = await api.post('/auth/login', { email, password, portal }, { silent: true });
    session.set(r.token, r.mediaToken);
    setNotice('');
    setUser(r.user);
    return r.user;
  }, []);

  const logout = useCallback(async () => {
    try { await api.post('/auth/logout', {}, { silent: true }); } catch { /* ignore */ }
    drop();
  }, [drop]);

  const value = useMemo(() => ({ user, setUser, booting, login, logout, notice, clearNotice: () => setNotice('') }), [user, booting, login, logout, notice]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
