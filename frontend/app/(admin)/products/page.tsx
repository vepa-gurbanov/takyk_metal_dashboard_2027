'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import DataTable from '@/components/DataTable';
import Icon from '@/components/Icon';
import { api, fmt } from '@/lib/api';
import { useLookups } from '@/lib/lookups';
import { Money, moneyText } from '@/lib/period';
import { usePeriodBar } from '@/lib/periodbar';

export default function Products() {
  const pb = usePeriodBar('year'); const lk = useLookups(['workshops']); const [ws, setWs] = useState(''); const [onlyLow, setOnlyLow] = useState(false);
  const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('');
  useEffect(() => { setRows(null); api('/products' + pb.query({ workshopId: ws })).then(setRows).catch(e => setErr(e.message)); }, [pb.from, pb.to, ws]);
  const all = rows || []; const list = all.filter(r => (!onlyLow || r.low) && (r.times > 0 || r.tracked));
  const mt = (k: 'avgPrice' | 'lastPrice') => (r: any) => (['Manat', 'USD'] as const).filter(c => r[k][c]).map(c => `${fmt(r[k][c])} ${c}`).join(' / ');
  return (
    <div>
      <div className="head"><h1>Harytlar</h1></div>
      <p className="muted">Ähli satyn alnan harytlar ady boýunça toparlanýar. Haryda basyp, onuň aýratyn sahypasyny açyň (haýsy üpjünçiden näçe alnan, baha üýtgemegi we ş.m.).</p>
      <div className="row" style={{ marginBottom: 8 }}>{pb.bar}
        <select value={ws} onChange={e => setWs(e.target.value)} aria-label="Seh"><option value="">Ähli sehler</option>{lk.workshops?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        <button className={'toggle' + (onlyLow ? ' on' : '')} onClick={() => setOnlyLow(!onlyLow)}>Diňe azalanlar ({all.filter(r => r.low).length})</button></div>
      {err && <div className="error">{err}</div>}
      <div className="cards">
        <div className="card kpi"><div>Haryt görnüşi<div className="stat">{list.length}</div></div></div>
        <div className="card kpi"><div>Satyn alyş (setir)<div className="stat">{fmt(list.reduce((s, r) => s + r.times, 0))}</div></div></div>
        <div className="card kpi"><div>Jemi sarp<div className="stat"><Money v={list.reduce((t, r) => ({ Manat: t.Manat + r.spent.Manat, USD: t.USD + r.spent.USD }), { Manat: 0, USD: 0 })} /></div></div></div>
        <div className="card kpi"><div>Ammarda azalan<div className={'stat ' + (all.some(r => r.low) ? 'neg' : '')}>{all.filter(r => r.low).length}</div></div></div>
      </div>
      {!rows ? <p className="muted">...</p> : <DataTable title="Harytlar" subtitle={`Döwür: ${pb.label}`} rows={list} rowKey={r => r.key} rowClass={r => (r.low ? 'lowrow' : '')}
        exportSummary={rs => [['Jemi sarp', moneyText(rs.reduce((t, r) => ({ Manat: t.Manat + r.spent.Manat, USD: t.USD + r.spent.USD }), { Manat: 0, USD: 0 }))]]}
        cols={[{ key: 'codes', label: 'Kod' }, { key: 'name', label: 'Ady', render: r => <Link className="link" href={`/products/${encodeURIComponent(r.key)}`}>{r.name}</Link> }, { key: 'unit', label: 'Birlik' },
          { key: 'times', label: 'Näçe gezek alyndy', num: true }, { key: 'qty', label: 'Jemi mukdar', num: true }, { key: 'spent', label: 'Sarp edilen', text: r => moneyText(r.spent), render: r => <Money v={r.spent} />, noFilter: true },
          { key: 'avgPrice', label: 'Ort. baha', text: mt('avgPrice'), noFilter: true }, { key: 'lastPrice', label: 'Soňky baha', text: mt('lastPrice'), noFilter: true }, { key: 'suppliers', label: 'Üpjünçi', num: true },
          { key: 'lastDate', label: 'Soňky alnan' }, { key: 'stock', label: 'Ammarda', num: true, text: r => (r.stock === null ? '—' : fmt(r.stock)) }, { key: 'minQty', label: 'Iň az', num: true, text: r => (r.tracked ? fmt(r.minQty) : '—') },
          { key: 'low', label: 'Ýagdaýy', text: r => (r.low ? 'Azaldy' : r.tracked ? 'Bolýar' : '—'), render: r => (r.low ? <span className="chip bad">Azaldy: almaly</span> : r.tracked ? <span className="chip ok">Bolýar</span> : <span className="muted">—</span>) }]}
        actions={r => <Link className="btn" href={`/products/${encodeURIComponent(r.key)}`}><Icon name="next" size={14} />Aç</Link>} />}
    </div>);
}
