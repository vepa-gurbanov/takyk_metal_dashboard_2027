import { createHmac, randomBytes, randomInt } from 'crypto';

/** RFC 6238 one-time codes, as used by Google Authenticator, Duo Mobile and Microsoft Authenticator (SHA-1, 6 digits, 30 s). */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function b32encode(buf: Buffer) {
  let bits = 0, value = 0, out = '';
  for (const b of buf) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function b32decode(s: string) {
  const clean = s.replace(/=+$/, '').replace(/\s+/g, '').toUpperCase(); let bits = 0, value = 0; const out: number[] = [];
  for (const ch of clean) { const i = B32.indexOf(ch); if (i < 0) continue; value = (value << 5) | i; bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
export const newSecret = () => b32encode(randomBytes(20));

export function totpAt(secret: string, step: number) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', b32decode(secret)).update(msg).digest();
  const off = h[h.length - 1] & 15;
  const n = ((h[off] & 127) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(n % 1_000_000).padStart(6, '0');
}
export const currentStep = (t = Date.now()) => Math.floor(t / 30000);

/** the matching time step (±1 step for clock drift), or null. Steps at or before `lastStep` are refused (a code works once). */
export function verifyTotp(secret: string, code: string, lastStep?: number | null) {
  const c = String(code || '').replace(/\D/g, ''); if (c.length !== 6) return null;
  const now = currentStep();
  for (const s of [now, now - 1, now + 1]) if (totpAt(secret, s) === c && (lastStep == null || s > lastStep)) return s;
  return null;
}
export const otpauthUrl = (secret: string, account: string, issuer = 'Takyk Metal') =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

/** 6-digit code for e-mail */
export const sixDigits = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
/** one-time backup codes like "7KQ2-M9XD" */
export function backupCodes(n = 8) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: n }, () => Array.from({ length: 8 }, (_, i) => (i === 4 ? '-' : '') + A[randomInt(0, A.length)]).join(''));
}
export const normBackup = (s: string) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
