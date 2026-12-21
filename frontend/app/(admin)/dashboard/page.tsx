'use client';
import { useEffect, useState } from 'react';
import { api, can, fmt, MONTHS } from '@/lib/api';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { printReport } from '@/lib/pdf';
import { useFx } from '@/lib/fx';

const ROWS: [string, string][] = [
  ['purchasesTotal', 'Satyn alnan (daşardan)'], ['spent', 'Sarp edilen pul'], ['newDebt', 'Täze bergi'], ['income', 'Müşderi tölegleri (girdeji)'],
  ['kassaFromBoss', 'Bossdan alnan pul'], ['monthNet', 'Aýyň netijesi'], ['kassaBalance', 'KASSA galyndysy'], ['warehouseValue', 'Ammardaky harytlar'], ['assetsValue', 'Esbaplar'], ['pendingMoney', 'Tassyk garaşýan pul'],
];
export default function Dashboard() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear()); const [month, setMonth] = useState(now.getMonth() + 1);
  const fx = useFx(); const cur = fx.unit;   // currency shown; combined view converts with the typed rate
  const [picked, setPicked] = useState<number[]>([]);
  const [s, setS] = useState<any>(null); const [yr, setYr] = useState<any[]>([]); const [err, setErr] = useState('');
  useEffect(() => { api(`/reports/summary?year=${year}&month=${month}`).then(setS).catch(e => setErr(e.message)); }, [year, month]);
  useEffect(() => { api(`/reports/yearly?year=${year}&workshops=${picked.join(',')}`).then(setYr).catch(() => {}); }, [year, picked]);
  const shown: any[] = s ? s.workshops.filter((w: any) => !picked.length || picked.includes(w.id)) : [];
  const toggle = (id: number) => setPicked(picked.includes(id) ? picked.filter(x => x !== id) : [...picked, id]);
  const val = (w: any, k: string) => fx.conv({ Manat: s.data.Manat[w.id][k] || 0, USD: s.data.USD[w.id][k] || 0 });
  const tot = (k: string) => s ? shown.reduce((a: number, w: any) => a + val(w, k), 0) : 0;
  const yv = (r: any, k: string) => fx.conv({ Manat: r[k + 'Manat'] || 0, USD: r[k + 'USD'] || 0 });
  const max = Math.max(1, ...yr.map(r => yv(r, 'purchases')));
  return (
    <div>
      <div className="head"><h1>Dolandyryş paneli</h1><div className="row">
        {can('orders', 'add') && <Link href="/orders/new" className="btn primary"><Icon name="plus" />Talap ýaz</Link>}
        <select value={month} onChange={e => setMonth(+e.target.value)}>{MONTHS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}</select>
        <input type="number" value={year} onChange={e => setYear(+e.target.value)} style={{ width: 90 }} />
        {s && <button onClick={() => printReport({ title: 'Dolandyryş paneli', subtitle: `${MONTHS[month - 1]} ${year} · ${fx.note} · ${picked.length ? shown.map((w: any) => w.name).join(', ') : 'Ähli sehler'}`,
          head: [`Görkeziji (${cur})`, ...shown.map((w: any) => w.name), 'JEMI'], numCols: shown.map((_: any, i: number) => i + 1).concat(shown.length + 1),
          rows: ROWS.map(([k, label]) => [label, ...shown.map((w: any) => fmt(val(w, k))), fmt(tot(k))]),
          sections: [{ title: `Aýlar boýunça satyn alyş (${cur}, ${year})`, head: ['Aý', 'Satyn alyş', 'Girdeji'], numCols: [1, 2], rows: yr.map(r => [MONTHS[r.month - 1], fmt(yv(r, 'purchases')), fmt(yv(r, 'income'))]) }] })}><Icon name="file" size={16} />PDF</button>}</div></div>
      <div style={{ marginBottom: 8 }}>{fx.bar}</div>
      {err && <div className="error">{err}</div>}
      {s && <>
        <div className="filters">
          <button className={picked.length ? 'toggle' : 'toggle on'} onClick={() => setPicked([])}>Ähli sehler</button>
          {s.workshops.map((w: any) => <button key={w.id} className={'toggle' + (picked.includes(w.id) ? ' on' : '')} aria-pressed={picked.includes(w.id)} onClick={() => toggle(w.id)}><Icon name="factory" size={16} />{w.name}</button>)}
        </div>
        <div className="cards">
          {([
            ['clock', 'amber', 'Tassyk garaşýan talaplar', shown.reduce((a: number, w: any) => a + (s.data.Manat[w.id].pendingPurchases || 0), 0)],
            ['cart', 'blue', `Satyn alyş (${cur})`, fmt(tot('purchasesTotal'))],
            ['money', 'green', `Girdeji (${cur})`, fmt(tot('income'))],
            ['wallet', 'violet', `Kassa galyndysy (${cur})`, fmt(tot('kassaBalance'))],
            ['box', 'teal', `Ammardaky harytlar (${cur})`, fmt(tot('warehouseValue'))],
          ] as [string, string, string, string | number][]).map(([icon, color, label, value]) => (
            <div className="card kpi" key={label}><span className={'kpiicon ' + color}><Icon name={icon} size={22} /></span><div>{label}<div className="stat">{value}</div></div></div>))}
        </div>
        <div className="card tablewrap"><table>
          <thead><tr><th>Görkeziji ({cur})</th>{shown.map((w: any) => <th key={w.id} className="num">{w.name}</th>)}<th className="num">JEMI</th></tr></thead>
          <tbody>{ROWS.map(([k, label]) => (
            <tr key={k}><td>{label}</td>
              {shown.map((w: any) => { const v = val(w, k); return <td key={w.id} className={'num ' + (k === 'kassaBalance' || k === 'monthNet' ? (v < 0 ? 'neg' : v > 0 ? 'pos' : '') : '')}>{fmt(v)}</td>; })}
              <td className="num"><b>{fmt(tot(k))}</b></td></tr>))}</tbody></table></div>
        <div className="card" style={{ marginTop: 16 }}><b>Aýlar boýunça satyn alyş ({cur}, {year})</b>
          <div className="bars" style={{ marginTop: 12 }}>{yr.map(r => (
            <div className="bar" key={r.month}><span>{fmt(yv(r, 'purchases'))}</span><i style={{ height: `${(yv(r, 'purchases') / max) * 120}px` }} /><span>{MONTHS[r.month - 1].slice(0, 3)}</span></div>))}</div></div>
      </>}
    </div>);
}
