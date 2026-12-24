import { HttpException } from '@nestjs/common';

/**
 * Sign-in session: kept in an HttpOnly cookie, so page scripts (and injected ones) can never read it.
 * SameSite=Strict + the Origin check in main.ts stop other websites from acting in the user's name.
 */
export const COOKIE = 'tm_session';
export const SESSION_HOURS = 12;
export const allowedOrigins = () => (process.env.CORS_ORIGIN || 'http://localhost:3000').split(',').map(x => x.trim()).filter(Boolean);
const cookieOpts = () => ({ httpOnly: true, sameSite: 'strict' as const, secure: allowedOrigins().every(o => o.startsWith('https://')), path: '/' });
export const readSession = (req: any): string => /(?:^|;\s*)tm_session=([^;]+)/.exec(req.headers?.cookie || '')?.[1] || '';
export const setSession = (res: any, token: string) => res.cookie(COOKIE, token, { ...cookieOpts(), maxAge: SESSION_HOURS * 3600_000 });
export const clearSession = (res: any) => res.clearCookie(COOKIE, cookieOpts());

/** passwords printed in the README / demo files, and the most guessed ones: must be changed at the next login */
const KNOWN = ['admin123', 'demo123', 'admin', 'password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'qwertyuiop', '1q2w3e4r5t', 'takykmetal', 'takykmetal123'];
export const isKnownPassword = (p: string) => KNOWN.includes(p.toLowerCase());
/** null = good, otherwise the reason */
export function passwordProblem(p: any, username = ''): string | null {
  if (typeof p !== 'string' || p.length < 10) return 'Parol azyndan 10 harp bolmaly';
  if (Buffer.byteLength(p) > 72) return 'Parol gaty uzyn (iň köp 72 baýt)';
  if (isKnownPassword(p) || (username && p.toLowerCase().includes(username.toLowerCase()) && p.length < username.length + 6) || new Set(p).size < 5) return 'Bu parol aňsat tapylýar, başgasyny ýazyň';
  return null;
}

/** Attempt counter. An attempt is counted BEFORE it is checked, so many requests at once cannot slip through. */
const WINDOW = 15 * 60_000;
const tries = new Map<string, { n: number; until: number }>();
export function take(key: string, max: number) {
  const now = Date.now();
  if (tries.size > 5000) for (const [k, v] of tries) if (v.until <= now) tries.delete(k);
  const t = tries.get(key);
  if (!t || t.until <= now) { tries.set(key, { n: 1, until: now + WINDOW }); return; }
  if (t.n >= max) throw new HttpException('Köp synanyşyk. 15 minutdan soň gaýtalaň.', 429);
  t.n++;
}
export const giveBack = (key: string) => { const t = tries.get(key); if (t && --t.n <= 0) tries.delete(key); };
export const forget = (key: string) => { tries.delete(key); };
