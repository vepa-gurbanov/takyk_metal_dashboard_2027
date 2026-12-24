'use client';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import DataTable from '@/components/DataTable';
import Icon from '@/components/Icon';
import { api, fmt } from '@/lib/api';
import { moneyText } from '@/lib/period';
import { Bal, pick, usePeriodBar } from '@/lib/periodbar';

const KIND: Record<string, string> = { received: 'Pul alyndy', purchase: 'Satyn alyş', payment: 'Üpjünçä töleg', advance: 'Awans', expense: 'Goşmaça / hyzmat' };

export default function BuyerPage() { const params = useParams<{ id: string }>();
  const pb = usePeriodBar('month'); const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [tab, setTab] = useState<'items' | 'ledger'>('items');
  useEffect(() => { setD(null); api(`/cashboxes/person/${params.id}` + pb.query()).then(setD).catch(e => setErr(e.message)); }, [params.id, pb.from, pb.to]);
  if (err && !d) return <div className="error">{err}</div>;
  const acc = (name: string) => d && (
    <div className="card" key={name}><h3 style={{ marginTop: 0 }}>{name === 'Iş' ? 'Iş hasaby' : 'Şahsy hasap'}</h3>
      <div className="cards" style={{ marginBottom: 0 }}>
        {([['Başdaky galan', 'opening'], ['Alnan pul', 'received'], ['Sarp edilen', 'spent'], ['Galan', 'balance']] as const).map(([t, k]) => <div key={t}><span className="muted">{t}</span><div className="stat" style={{ fontSize: 18 }}><Bal v={pick(d.accounts[name], k)} /></div></div>)}
      </div>
      {name === 'Şahsy' && <p className="muted" style={{ marginBottom: 0 }}>Minus = adam öz pulundan tölän, kompaniýa oňa bergili.</p>}
    </div>);
  const sumLines = (rs: any[]) => { const t = { Manat: 0, USD: 0 }; for (const r of rs) t[r.currency as 'Manat'] += r.total; return moneyText(t); };
  return (
    <div>
      <div className="head"><div className="row"><Link href="/cashboxes" className="back" title="Yza"><Icon name="back" /></Link><h1>{d ? d.name : '...'}</h1></div></div>
      {pb.bar}
      {err && <div className="error">{err}</div>}
      {!d ? <p className="muted">...</p> : <>
        <div className="grid2" style={{ marginBottom: 12 }}>{acc('Iş')}{acc('Şahsy')}</div>
        <div className="row" style={{ marginBottom: 8 }}>
          <button className={'toggle' + (tab === 'items' ? ' on' : '')} onClick={() => setTab('items')}>Alan harytlary ({d.purchases.length})</button>
          <button className={'toggle' + (tab === 'ledger' ? ' on' : '')} onClick={() => setTab('ledger')}>Pul hereketi ({d.ledger.length})</button></div>
        {tab === 'items' && <DataTable title={`${d.name}: alan harytlary`} subtitle={`Döwür: ${pb.label}`} rows={d.purchases} wsKey="workshopId" dateKey="date" exportSummary={rs => [['Jemi', sumLines(rs)]]}
          cols={[{ key: 'date', label: 'Sene' }, { key: 'itemName', label: 'Haryt', render: r => <Link className="link" href={`/products/${encodeURIComponent(r.productKey)}`}>{r.itemName}</Link> },
            { key: 'qty', label: 'Mukdary', num: true, text: r => `${fmt(r.qty)} ${r.unit || ''}` }, { key: 'price', label: 'Baha', num: true }, { key: 'total', label: 'Jemi', num: true, text: r => `${fmt(r.total)} ${r.currency}` },
            { key: 'supplierName', label: 'Üpjünçi' }, { key: 'workshopName', label: 'Seh' }, { key: 'projectName', label: 'Proýekt' }, { key: 'account', label: 'Hasap' }, { key: 'orderCode', label: 'Talap', render: r => r.orderId ? <Link className="link" href={`/orders/${r.orderId}`}>{r.orderCode}</Link> : '' }]}
          actions={r => <Link className="btn" href={`/products/${encodeURIComponent(r.productKey)}`} title="Harydyň sahypasy"><Icon name="next" size={14} />Haryt</Link>} />}
        {tab === 'ledger' && <DataTable title={`${d.name}: pul hereketi`} subtitle={`Döwür: ${pb.label}`} rows={d.ledger.map((e: any, i: number) => ({ ...e, id: i, signed: e.dir === 'in' ? e.amount : -e.amount, kindText: KIND[e.kind] }))} wsKey="workshopId" dateKey="date"
          cols={[{ key: 'date', label: 'Sene' }, { key: 'kindText', label: 'Görnüşi' }, { key: 'account', label: 'Hasap' }, { key: 'text', label: 'Düşündiriş' }, { key: 'signed', label: 'Mukdary', num: true, text: r => `${r.dir === 'in' ? '+' : '−'}${fmt(r.amount)} ${r.currency}`, render: r => <span className={r.dir === 'in' ? 'pos' : 'neg'}>{r.dir === 'in' ? '+' : '−'}{fmt(r.amount)} {r.currency}</span> }]} />}
      </>}
    </div>);
}
