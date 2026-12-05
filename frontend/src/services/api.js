import axios from 'axios';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api' });

api.interceptors.request.use((c) => {
  const t = localStorage.getItem('token');
  if (t) c.headers.Authorization = `Bearer ${t}`;
  return c;
});
api.interceptors.response.use(
  (r) => r,
  (e) => {
    if (e.response?.status === 401 && !location.pathname.startsWith('/login')) {
      clearSession();
      location.href = '/login';
    }
    return Promise.reject(e);
  }
);

export const getUser = () => { try { return JSON.parse(localStorage.getItem('user')); } catch { return null; } };
export const saveSession = (token, user) => { localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(user)); };
export const clearSession = () => { localStorage.removeItem('token'); localStorage.removeItem('user'); };
export const errMsg = (e) => e.response?.data?.message || e.message || 'Something went wrong';
export const homeFor = (role) => ({ admin: '/admin', examiner: '/examiner', student: '/student' }[role] || '/login');
export const fmt = (d) => (d ? new Date(d).toLocaleString() : '-');

export default api;
