export const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
export const getToken = () => (typeof window !== 'undefined' ? localStorage.getItem('token') : null);
export type Me = { id: number; fullName: string; role: string; roles?: string[]; roleName?: string; perms?: Record<string, string[]>; workshops?: number[] | null };   // workshops: null = all
export const getUser = (): Me | null => {
  try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; }
};
/** may the signed-in user do this on this page? (the server checks again) */
export function can(page: string, action: 'view' | 'add' | 'edit' | 'delete' | 'confirm' = 'view') {
  const u = typeof window !== 'undefined' ? getUser() : null;
  return !!u && (u.role === 'admin' || !!u.perms?.[page]?.includes(action));
}
/** first page the user may open (the dashboard if allowed) */
export function homePath() {
  if (can('dashboard')) return '/dashboard';
  const order = ['reports', 'orders', 'purchases', 'money-requests', 'warehouse', 'projects', 'employees', 'supplier-payments', 'workshop-payments', 'expenses', 'meals', 'suppliers', 'assets', 'products', 'cashboxes', 'foreign'];
  const p = order.find(x => can(x)); return p ? '/' + p : '/orders';
}
export function logout() { localStorage.removeItem('token'); localStorage.removeItem('user'); window.location.href = '/login'; }

export async function api<T = any>(path: string, init: { method?: string; body?: any } = {}): Promise<T> {
  const res = await fetch(API + path, {
    method: init.method || (init.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(getToken() ? { Authorization: 'Bearer ' + getToken() } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  // a wrong password / code on the login steps is not a lost session
  const loginStep = path.startsWith('/auth/') && path !== '/auth/me' && !path.startsWith('/auth/security');
  if (res.status === 401 && !loginStep) { logout(); throw new Error('Sessiýa gutardy'); }
  const text = await res.text(); const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error((Array.isArray(data?.message) ? data.message.join(', ') : data?.message) || 'Ýalňyşlyk');
  return data as T;
}
export const fmt = (n: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(n || 0);
export const today = () => new Date().toISOString().slice(0, 10);
export const MONTHS = ['Ýanwar', 'Fewral', 'Mart', 'Aprel', 'May', 'Iýun', 'Iýul', 'Awgust', 'Sentýabr', 'Oktýabr', 'Noýabr', 'Dekabr'];

/** Pictures are protected, so they are fetched with the token and shown from a blob. */
export async function apiBlobUrl(path: string): Promise<string> {
  const res = await fetch(API + path, { headers: getToken() ? { Authorization: 'Bearer ' + getToken() } : {} });
  if (!res.ok) throw new Error('Surat açylmady');
  return URL.createObjectURL(await res.blob());
}
