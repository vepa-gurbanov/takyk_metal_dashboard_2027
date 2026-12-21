'use client';
import { useEffect, useState } from 'react';
import { api, fmt, MONTHS } from '@/lib/api';
import DataTable from '@/components/DataTable';
import { printReport } from '@/lib/pdf';
import Icon from '@/components/Icon';

export default function Reports() {
  const now = new Date(); const [year, setYear] = useState(now.getFullYear()); const [month, setMonth] = useState(now.getMonth() + 1);
  const [set, setSet] = useState<any>(null); const [per, setPer] = useState<any[]>([]); const [err, setErr] = useState('');
  useEffect(() => { api('/reports/settlements').then(setSet).catch(e => setErr(e.message)); }, []);
  useEffect(() => { api(`/reports/persons?year=${year}&month=${month}`).then(setPer).catch(e => setErr(e.message)); }, [year, month]);
  return (
    <div>
      <div className="head"><h1>Hasabatlar</h1><div className="row">
        <select value={month} onChange={e => setMonth(+e.target.value)}>{MONTHS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}</select>
        <input type="number" value={year} onChange={e => setYear(+e.target.value)} style={{ width: 90 }} /></div></div>
      {err && <div className="error">{err}</div>}
      <h2>Adamlaryň hasaplary</h2>
      <DataTable title="Adamlaryň hasaplary" subtitle={`${MONTHS[month - 1]} ${year}`} rows={per}
        cols={[{ key: 'name', label: 'Adam' },
          ...(['Manat', 'USD'] as const).flatMap(c => [
            { key: c + 'r', label: `Alnan (aý) ${c}`, num: true, text: (p: any) => fmt(p[c].received) }, { key: c + 's', label: `Sarp (aý) ${c}`, num: true, text: (p: any) => fmt(p[c].spent) },
            { key: c + 'b', label: `Galan ${c}`, num: true, text: (p: any) => fmt(p[c].balance), render: (p: any) => <span className={p[c].balance < 0 ? 'neg' : 'pos'}>{fmt(p[c].balance)}</span> }])]} />
      <p className="muted">Galan: minus (−) = adam öz pulundan harçlapdyr.</p>
      {set && (['Manat', 'USD'] as const).map(c => (
        <div key={c}><div className="head"><h2>Sehler arasy hasaplaşyk ({c})</h2><button onClick={() => printReport({ title: `Sehler arasy hasaplaşyk (${c})`, subtitle: 'Setirdäki seh sütündäki sehe bergili', head: ['Bergili seh', ...set.workshops.map((w: any) => w.name)], numCols: set.workshops.map((_: any, i: number) => i + 1), rows: (set.rows || set.workshops).map((d: any) => [d.name, ...set.workshops.map((cr: any) => (d.id === cr.id ? '' : fmt(set.matrix[c][d.id][cr.id])))]) })}><Icon name="file" size={16} />PDF</button></div>
          <div className="card tablewrap"><table><thead><tr><th>Bergili seh ↓ / Alyjy seh →</th>{set.workshops.map((w: any) => <th key={w.id} className="num">{w.name}</th>)}</tr></thead>
            <tbody>{(set.rows || set.workshops).map((d: any) => (<tr key={d.id}><td><b>{d.name}</b></td>
              {set.workshops.map((cr: any) => { const v = d.id === cr.id ? null : set.matrix[c][d.id][cr.id]; return <td key={cr.id} className={'num ' + (v > 0 ? 'neg' : v < 0 ? 'pos' : '')}>{v === null ? '' : fmt(v)}</td>; })}</tr>))}</tbody></table></div>
          <p className="muted">Položitel san = setirdäki seh sütündäki sehe bergili (harytlar − tölenen pul).</p></div>))}
    </div>);
}
