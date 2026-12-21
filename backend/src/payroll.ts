import { Attendance, Employee } from './entities';

export const pad2 = (n: number) => String(n).padStart(2, '0');
export const todayStr = () => new Date().toISOString().slice(0, 10);
export const monthRange = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${y}-${pad2(m)}-01`, to: `${y}-${pad2(m)}-${pad2(last)}`, days: last, y, m };
};
const MS = 86400000;
const toMs = (d: string) => Date.parse(d + 'T00:00:00Z');
export const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const eachDay = (from: string, to: string) => { const out: string[] = []; for (let t = toMs(from); t <= toMs(to); t += MS) out.push(isoOf(t)); return out; };

export const daysInMonth = (d?: string) => { const [y, m] = (d || todayStr()).slice(0, 7).split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
/** daily pay in Manat: Aýlyk = salary / norm days (empty norm = real days of that month, 28-31), Sagatlyk = hourly * norm hours, Günlük = as typed */
export const dailyRate = (e: Employee, date?: string) => {
  const r = e.rate || 0;
  return e.payType === 'Aýlyk' ? r / (e.normDays || daysInMonth(date)) : e.payType === 'Sagatlyk' ? r * (e.normHours || 10) : r;
};
export const hourlyRate = (e: Employee, date?: string) => dailyRate(e, date) / (e.normHours || 10);
export const r2 = (n: number) => Math.round((n || 0) * 100) / 100;

/**
 * Per-day pay between from and to. A day with no attendance row counts as worked (1 day), the same as the Excel
 * "blank day = worked" setting, but only from the start date up to today (and the end date, if the person left).
 */
export function perDay(e: Employee, atts: Attendance[], from: string, to: string, firstSeen?: string) {
  const start = [from, e.startDate || firstSeen || from].sort().pop() as string;
  const end = [to, todayStr(), e.endDate || '9999-12-31'].sort()[0];
  const map = new Map(atts.filter(a => a.employeeId === e.id).map(a => [a.date, a]));
  const coef = e.otCoef || 1;
  const out: { date: string; days: number; ot: number; earned: number; projectId: number | null }[] = [];
  if (start > end) return out;
  for (const d of eachDay(start, end)) {
    const a = map.get(d);
    const days = a ? (a.days ?? 1) : 1, ot = a ? a.overtime || 0 : 0;
    out.push({ date: d, days, ot, earned: days * dailyRate(e, d) + ot * hourlyRate(e, d) * coef, projectId: a?.projectId ?? null });
  }
  return out;
}
export const sumDays = (rows: { days: number; ot: number; earned: number }[]) => ({
  days: rows.reduce((s, x) => s + x.days, 0), overtime: rows.reduce((s, x) => s + x.ot, 0), earned: r2(rows.reduce((s, x) => s + x.earned, 0)),
});
