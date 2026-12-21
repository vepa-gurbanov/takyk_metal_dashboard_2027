'use client';
import { useState } from 'react';
import { fmt, MONTHS, today } from './api';

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

/** Period picker: chosen month, this year, last 12 months or all time. */
export function usePeriod() {
  const now = new Date();
  const [mode, setMode] = useState('year'); const [month, setMonth] = useState(today().slice(0, 7));
  const y = now.getFullYear();
  const [my, mm] = (month || today().slice(0, 7)).split('-').map(Number);
  const [from, to] = mode === 'month' ? [iso(my, mm - 1, 1), iso(my, mm, 0)]
    : mode === 'year' ? [iso(y, 0, 1), iso(y, 11, 31)]
    : mode === '12m' ? [iso(y, now.getMonth() - 11, 1), today()] : ['', ''];
  const label = mode === 'month' ? `${MONTHS[mm - 1]} ${my}` : mode === 'year' ? `${y} ý.` : mode === '12m' ? 'soňky 12 aý' : 'ähli döwür';
  const picker = (
    <div className="row">
      {[['month', 'Aý'], ['year', 'Şu ýyl'], ['12m', '12 aý'], ['all', 'Hemmesi']].map(([k, t]) => <button key={k} className={'toggle' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}>{t}</button>)}
      {mode === 'month' && <input type="month" value={month} onChange={e => setMonth(e.target.value)} style={{ width: 170 }} />}
    </div>);
  return { query: from ? `?from=${from}&to=${to}` : '', label, picker };
}

/** Manat and USD are never added together. */
export function Money({ v, bad }: { v?: { Manat: number; USD: number }; bad?: boolean }) {
  if (!v || (!v.Manat && !v.USD)) return <span className="muted">0</span>;
  return <>{(['Manat', 'USD'] as const).filter(c => v[c]).map(c => <div key={c} className={bad ? (v[c] > 0 ? 'neg' : 'pos') : ''}>{fmt(v[c])} {c}</div>)}</>;
}

/** the same as <Money> but as plain text (filters and PDF) */
export const moneyText = (v?: { Manat: number; USD: number }) => (['Manat', 'USD'] as const).filter(c => v?.[c]).map(c => `${fmt(v![c])} ${c}`).join(' / ');
