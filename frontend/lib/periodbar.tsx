'use client';
import { useMemo, useState } from 'react';
import { MONTHS, today } from './api';

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const MODES: [string, string][] = [['all', 'Hemmesi'], ['day', 'Gün'], ['week', 'Hepde'], ['month', 'Aý'], ['year', 'Ýyl'], ['range', 'Aralyk']];

/** Period chooser for pages that ask the server for a period: day / week / month / year / range / all. */
export function usePeriodBar(initial = 'month') {
  const t = today();
  const [mode, setMode] = useState(initial); const [day, setDay] = useState(t); const [month, setMonth] = useState(t.slice(0, 7)); const [year, setYear] = useState(+t.slice(0, 4));
  const [rf, setRf] = useState(t.slice(0, 8) + '01'); const [rt, setRt] = useState(t);
  const [from, to] = useMemo<[string, string]>(() => {
    if (mode === 'day') return [day, day];
    if (mode === 'week') { const ms = Date.parse(day + 'T00:00:00Z'); const dow = (new Date(ms).getUTCDay() + 6) % 7; return [iso(ms - dow * 86400000), iso(ms + (6 - dow) * 86400000)]; }
    if (mode === 'month') { const [y, m] = month.split('-').map(Number); return [iso(Date.UTC(y, m - 1, 1)), iso(Date.UTC(y, m, 0))]; }
    if (mode === 'year') return [`${year}-01-01`, `${year}-12-31`];
    if (mode === 'range') return [rf, rt];
    return ['', ''];
  }, [mode, day, month, year, rf, rt]);
  const label = mode === 'all' ? 'ähli döwür' : mode === 'month' ? `${MONTHS[+month.slice(5) - 1]} ${month.slice(0, 4)}` : mode === 'year' ? `${year} ý.` : from === to ? from : `${from} — ${to}`;
  const query = (extra: Record<string, string | number | undefined | null> = {}) => {
    const p = new URLSearchParams(); if (from) p.set('from', from); if (to) p.set('to', to);
    for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
    const s = p.toString(); return s ? '?' + s : '';
  };
  const bar = (
    <div className="filters">
      {MODES.map(([k, tx]) => <button key={k} className={'toggle' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}>{tx}</button>)}
      {(mode === 'day' || mode === 'week') && <input type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} style={{ width: 160 }} />}
      {mode === 'month' && <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} style={{ width: 160 }} />}
      {mode === 'year' && <input type="number" value={year} onChange={e => +e.target.value > 2000 && setYear(+e.target.value)} style={{ width: 100 }} />}
      {mode === 'range' && <><input type="date" value={rf} onChange={e => setRf(e.target.value)} style={{ width: 160 }} /><input type="date" value={rt} onChange={e => setRt(e.target.value)} style={{ width: 160 }} /></>}
      <span className="muted">Döwür: <b>{label}</b></span>
    </div>);
  return { from, to, label, query, bar };
}

type M = { Manat: number; USD: number };
/** balance colour: below zero is red */
export function Bal({ v }: { v?: M }) {
  if (!v || (!v.Manat && !v.USD)) return <span className="muted">0</span>;
  return <>{(['Manat', 'USD'] as const).filter(c => v[c]).map(c => <div key={c} className={v[c] < 0 ? 'neg' : ''}>{new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(v[c])} {c}</div>)}</>;
}
/** {Manat,USD} for one account out of the per-account summary */
export const pick = (acc: any, key: 'received' | 'spent' | 'opening' | 'balance'): M => ({ Manat: acc?.Manat?.[key] || 0, USD: acc?.USD?.[key] || 0 });
export const addM = (a: M, b: M): M => ({ Manat: a.Manat + b.Manat, USD: a.USD + b.USD });
