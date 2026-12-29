import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
const Ctx = createContext();
export const useAuth = () => useContext(Ctx);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const refresh = async () => {
    try { if (localStorage.getItem('token')) setUser((await api('/auth/me')).data); }
    catch { localStorage.removeItem('token'); setUser(null); }
    finally { setLoading(false); }
  };
  useEffect(() => { refresh(); }, []);
  const login = async (body) => {
    localStorage.setItem('token', (await api('/auth/login', 'POST', body)).data.token);
    await refresh();
  };
  const logout = () => { localStorage.removeItem('token'); setUser(null); };
  return <Ctx.Provider value={{ user, loading, login, logout, refresh }}>{children}</Ctx.Provider>;
}
