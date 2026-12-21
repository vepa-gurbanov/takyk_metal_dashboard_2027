'use client';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { fmt } from '@/lib/api';
import { printReport } from '@/lib/pdf';
import { useLookups } from '@/lib/lookups';
import Icon from './Icon';

export type Col = { key: string; label: string; num?: boolean; text?: (r: any) => string; render?: (r: any) => ReactNode; noFilter?: boolean; noExport?: boolean; sortVal?: (r: any) => number | string; noSort?: boolean };
type Props = {
  title: string; rows: any[]; cols: Col[]; rowKey?: (r: any) => any; rowClass?: (r: any) => string; actions?: (r: any) => ReactNode;
  wsKey?: string; wsMatch?: (r: any, wsId: number) => boolean;   // workshop filter: a row field holding the workshop id, or a custom test
  dateKey?: string;                                               // enables the day / week / month / range filter on this date field
  toolbar?: ReactNode; empty?: string; pageSize?: number; subtitle?: string; noSearch?: boolean; noExport?: boolean;
  exportSummary?: (rows: any[]) => [string, string][];   // totals printed above the PDF table
};
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const SIZES = [10, 25, 50, 100];
const norm = (s: string) => s.toLowerCase().replace(/\s/g, '');   // so "1500" finds "1 500"
const PERIODS: [string, string][] = [['all', 'Hemmesi'], ['day', 'Gün'], ['week', 'Hepde'], ['month', 'Aý'], ['range', 'Aralyk']];

/** Common table: search, header filters, workshop filter, period filter, pagination and PDF export. */
export default function DataTable({ title, rows, cols, rowKey, rowClass, actions, wsKey, wsMatch, dateKey, toolbar, empty, pageSize = 25, subtitle, noSearch, noExport, exportSummary }: Props) {
  const lk = useLookups(wsKey || wsMatch ? ['workshops'] : []);
  const [q, setQ] = useState(''); const [cf, setCf] = useState<Record<string, string>>({}); const [ws, setWs] = useState('');
  const now = new Date().toISOString().slice(0, 10);
  const [mode, setMode] = useState('all'); const [day, setDay] = useState(now); const [month, setMonth] = useState(now.slice(0, 7)); const [from, setFrom] = useState(now.slice(0, 8) + '01'); const [to, setTo] = useState(now);
  const [size, setSize] = useState(pageSize); const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);   // click a header: ascending, again: descending, again: off
  const val = (c: Col, r: any) => (c.text ? c.text(r) : c.num ? fmt(r[c.key]) : String(r[c.key] ?? ''));

  // the date range of the chosen period
  const [pf, pt] = useMemo<[string, string]>(() => {
    if (mode === 'day') return [day, day];
    if (mode === 'week') { const t = Date.parse(day + 'T00:00:00Z'); const dow = (new Date(t).getUTCDay() + 6) % 7; return [iso(t - dow * 86400000), iso(t + (6 - dow) * 86400000)]; }
    if (mode === 'month') { const [y, m] = month.split('-').map(Number); return [iso(Date.UTC(y, m - 1, 1)), iso(Date.UTC(y, m, 0))]; }
    if (mode === 'range') return [from, to];
    return ['', ''];
  }, [mode, day, month, from, to]);
  const periodLabel = mode === 'all' ? '' : pf === pt ? pf : `${pf} — ${pt}`;

  // low-cardinality text columns get a drop-down filter, the others a text box
  const choices = useMemo(() => {
    const o: Record<string, string[]> = {};
    for (const c of cols) { if (c.num || c.noFilter) continue; const s = new Set<string>(); for (const r of rows) { const v = val(c, r); if (v) s.add(v); if (s.size > 20) break; } if (s.size > 0 && s.size <= 20) o[c.key] = [...s].sort((a, b) => a.localeCompare(b)); }
    return o;
  }, [rows, cols]);   // eslint-disable-line react-hooks/exhaustive-deps

  const unsorted = useMemo(() => rows.filter(r => {
    if (q && !norm(cols.map(c => val(c, r)).join(' ')).includes(norm(q))) return false;
    for (const c of cols) { const f = cf[c.key]; if (f && (choices[c.key] ? val(c, r) !== f : !norm(val(c, r)).includes(norm(f)))) return false; }
    if (ws) { if (wsMatch ? !wsMatch(r, +ws) : String(r[wsKey as string]) !== ws) return false; }
    if (dateKey && mode !== 'all') { const d = String(r[dateKey] || '').slice(0, 10); if (!d || d < pf || d > pt) return false; }
    return true;
  }), [rows, q, cf, ws, mode, pf, pt, choices]);   // eslint-disable-line react-hooks/exhaustive-deps
  const filtered = useMemo(() => {
    if (!sort) return unsorted; const c = cols.find(x => x.key === sort.key); if (!c) return unsorted;
    const parse = (t: string) => { const m = t.replace(/[\s\u00a0]/g, '').replace(',', '.').match(/^[-+−]?\d+(\.\d+)?/); return m ? parseFloat(m[0].replace('−', '-')) : NaN; };
    const key = (r: any): number | string | null => {
      if (c.sortVal) return c.sortVal(r);
      const raw = r[c.key]; if (typeof raw === 'number') return raw;
      const t = val(c, r); if (t === '' || t == null) return null;
      if (c.num) { const n = parse(t); return Number.isNaN(n) ? t : n; }
      return t;
    };
    const keyed = unsorted.map((r, i) => ({ r, i, k: key(r) }));
    keyed.sort((a, b) => {
      if (a.k === null && b.k === null) return a.i - b.i; if (a.k === null) return 1; if (b.k === null) return -1;   // empty cells always last
      const d = typeof a.k === 'number' && typeof b.k === 'number' ? a.k - b.k : String(a.k).localeCompare(String(b.k), undefined, { numeric: true, sensitivity: 'base' });
      return d ? d * sort.dir : a.i - b.i;
    });
    return keyed.map(x => x.r);
  }, [unsorted, sort, cols]);   // eslint-disable-line react-hooks/exhaustive-deps
  const clickSort = (key: string) => setSort(!sort || sort.key !== key ? { key, dir: 1 } : sort.dir === 1 ? { key, dir: -1 } : null);

  const pages = Math.max(1, Math.ceil(filtered.length / size));
  useEffect(() => { setPage(1); }, [q, cf, ws, mode, pf, pt, size, rows.length, sort]);
  const cur = Math.min(page, pages); const slice = filtered.slice((cur - 1) * size, cur * size);

  function exportPdf() {
    const ec = cols.filter(c => !c.noExport);
    const wsName = ws ? lk.workshops?.find(o => String(o.value) === ws)?.label : '';
    const bits = [subtitle, wsName && `Seh: ${wsName}`, periodLabel && `Döwür: ${periodLabel}`, ...cols.filter(c => cf[c.key]).map(c => `${c.label}: ${cf[c.key]}`), q && `Gözleg: ${q}`].filter(Boolean);
    printReport({ title, subtitle: bits.join(' · '), head: ec.map(c => c.label), rows: filtered.map(r => ec.map(c => val(c, r))), numCols: ec.map((c, i) => (c.num ? i : -1)).filter(i => i >= 0),
      summary: [['Ýazgy sany', String(filtered.length)], ...(exportSummary ? exportSummary(filtered) : [])] });
  }
  const filtering = q || ws || mode !== 'all' || Object.values(cf).some(Boolean);
  return (
    <div>
      <div className="toolbar">
        {!noSearch && <input className="tsearch" placeholder="Gözleg..." value={q} onChange={e => setQ(e.target.value)} />}
        {(wsKey || wsMatch) && <select value={ws} onChange={e => setWs(e.target.value)} aria-label="Seh"><option value="">Ähli sehler</option>{lk.workshops?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>}
        {dateKey && <div className="row" style={{ gap: 4 }}>
          {PERIODS.map(([k, t]) => <button key={k} className={'toggle' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}>{t}</button>)}
          {(mode === 'day' || mode === 'week') && <input type="date" value={day} onChange={e => setDay(e.target.value)} style={{ width: 150 }} />}
          {mode === 'month' && <input type="month" value={month} onChange={e => setMonth(e.target.value)} style={{ width: 150 }} />}
          {mode === 'range' && <><input type="date" value={from} onChange={e => setFrom(e.target.value)} style={{ width: 150 }} />—<input type="date" value={to} onChange={e => setTo(e.target.value)} style={{ width: 150 }} /></>}
        </div>}
        {toolbar}
        {filtering && <button onClick={() => { setQ(''); setCf({}); setWs(''); setMode('all'); setSort(null); }}>Filtrleri arassala</button>}
        {!noExport && <button onClick={exportPdf} title="Çap et / PDF hökmünde sakla"><Icon name="file" size={16} />PDF</button>}
      </div>
      <div className="card tablewrap"><table>
        <thead>
          <tr>{cols.map(c => c.noSort ? <th key={c.key} className={c.num ? 'num' : ''}>{c.label}</th> : <th key={c.key} className={(c.num ? 'num ' : '') + 'sortable'} onClick={() => clickSort(c.key)} aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'} title="Sortirowka: basyň">{c.label}<span className="sorti">{sort?.key === c.key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ' ↕'}</span></th>)}{actions && <th />}</tr>
          <tr className="frow">{cols.map(c => <th key={c.key}>{c.noFilter ? null : choices[c.key]
            ? <select value={cf[c.key] || ''} onChange={e => setCf({ ...cf, [c.key]: e.target.value })} aria-label={`Filtr: ${c.label}`}><option value="">Hemmesi</option>{choices[c.key].map(v => <option key={v}>{v}</option>)}</select>
            : <input value={cf[c.key] || ''} placeholder="Filtr" onChange={e => setCf({ ...cf, [c.key]: e.target.value })} aria-label={`Filtr: ${c.label}`} />}</th>)}{actions && <th />}</tr>
        </thead>
        <tbody>
          {slice.map((r, i) => (
            <tr key={rowKey ? rowKey(r) : r.id ?? i} className={rowClass?.(r) || ''}>
              {cols.map(c => <td key={c.key} className={c.num ? 'num' : ''}>{c.render ? c.render(r) : val(c, r)}</td>)}
              {actions && <td className="actions">{actions(r)}</td>}
            </tr>))}
          {!slice.length && <tr><td colSpan={cols.length + (actions ? 1 : 0)} className="muted">{empty || 'Maglumat ýok'}</td></tr>}
        </tbody></table></div>
      <div className="pager">
        <span className="muted">{filtered.length ? `${(cur - 1) * size + 1}–${Math.min(cur * size, filtered.length)} / ${filtered.length}` : '0'}{filtered.length !== rows.length ? ` (jemi ${rows.length})` : ''}</span>
        <div className="row" style={{ gap: 4 }}>
          <select value={size} onChange={e => setSize(+e.target.value)} aria-label="Sahypada ýazgy sany" style={{ width: 'auto' }}>{SIZES.map(s => <option key={s} value={s}>{s} / sahypa</option>)}</select>
          <button disabled={cur <= 1} onClick={() => setPage(1)} title="Birinji">«</button>
          <button disabled={cur <= 1} onClick={() => setPage(cur - 1)} title="Öňki"><Icon name="back" size={16} /></button>
          <span className="pgno">{cur} / {pages}</span>
          <button disabled={cur >= pages} onClick={() => setPage(cur + 1)} title="Indiki"><Icon name="next" size={16} /></button>
          <button disabled={cur >= pages} onClick={() => setPage(pages)} title="Soňky">»</button>
        </div>
      </div>
    </div>);
}
