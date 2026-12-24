'use client';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import DataTable from '@/components/DataTable';
import Icon from '@/components/Icon';
import { api, fmt } from '@/lib/api';
import { moneyText } from '@/lib/period';
import { Bal, usePeriodBar } from '@/lib/periodbar';

const KIND: Record<string, string> = { received: 'Boss pul berdi', income: 'Müşderi tölegi', transfer: 'Seh töleg', purchase: 'Satyn alyş', payment: 'Üpjünçä töleg', expense: 'Goşmaça / hyzmat' };

export default function WorkshopCash() { const params = useParams<{ id: string }>();
  const pb = usePeriodBar('month'); const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [tab, setTab] = useState<'items' | 'ledger'>('items');
  useEffect(() => { setD(null); api(`/cashboxes/workshop/${params.id}` + pb.query()).then(setD).catch(e => setErr(e.message)); }, [params.id, pb.from, pb.to]);
  if (err && !d) return <div className="error">{err}</div>;
  const st = (t: string, k: 'opening' | 'received' | 'spent' | 'balance') => d && <div key={t}><span className="muted">{t}</span><div className="stat" style={{ fontSize: 18 }}><Bal v={{ Manat: d.summary.Manat[k], USD: d.summary.USD[k] }} /></div></div>;
  const tot = (rs: any[]) => { const t = { Manat: 0, USD: 0 }; for (const r of rs) t[r.currency as 'Manat'] += r.total; return moneyText(t); };
  return (
    <div>
      <div className="head"><div className="row"><Link href="/cashboxes" className="back" title="Yza"><Icon name="back" /></Link><h1>{d ? `${d.name}: kassa` : '...'}</h1></div></div>
      {pb.bar}
      {!d ? <p className="muted">...</p> : <>
        <div className="card"><div className="cards" style={{ marginBottom: 0 }}>{st('Başdaky galan', 'opening')}{st('Alnan pul', 'received')}{st('Sarp edilen', 'spent')}{st('Galan', 'balance')}</div></div>
        <div className="row" style={{ margin: '8px 0' }}>
          <button className={'toggle' + (tab === 'items' ? ' on' : '')} onClick={() => setTab('items')}>Alnan harytlar ({d.purchases.length})</button>
          <button className={'toggle' + (tab === 'ledger' ? ' on' : '')} onClick={() => setTab('ledger')}>Pul hereketi ({d.ledger.length})</button></div>
        {tab === 'items' && <DataTable title={`${d.name}: alnan harytlar`} subtitle={`Döwür: ${pb.label}`} rows={d.purchases} dateKey="date" exportSummary={rs => [['Jemi', tot(rs)]]}
          cols={[{ key: 'date', label: 'Sene' }, { key: 'itemName', label: 'Haryt', render: r => <Link className="link" href={`/products/${encodeURIComponent(r.productKey)}`}>{r.itemName}</Link> }, { key: 'qty', label: 'Mukdary', num: true, text: r => `${fmt(r.qty)} ${r.unit || ''}` }, { key: 'price', label: 'Baha', num: true },
            { key: 'total', label: 'Jemi', num: true, text: r => `${fmt(r.total)} ${r.currency}` }, { key: 'supplierName', label: 'Üpjünçi', text: r => (r.foreign ? 'Daşary ýurt ' + r.invoice : r.supplierName) }, { key: 'buyerName', label: 'Alan adam', render: r => (r.buyerId ? <Link className="link" href={`/cashboxes/person/${r.buyerId}`}>{r.buyerName}</Link> : '') },
            { key: 'projectName', label: 'Proýekt', render: r => (r.projectId ? <Link className="link" href={`/projects/${r.projectId}`}>{r.projectName}</Link> : '') }, { key: 'orderCode', label: 'Talap', render: r => (r.orderId ? <Link className="link" href={`/orders/${r.orderId}`}>{r.orderCode}</Link> : '') }]}
          actions={r => <Link className="btn" href={`/products/${encodeURIComponent(r.productKey)}`}><Icon name="next" size={14} />Haryt</Link>} />}
        {tab === 'ledger' && <DataTable title={`${d.name}: pul hereketi`} subtitle={`Döwür: ${pb.label}`} rows={d.ledger.map((e: any, i: number) => ({ ...e, id: i, kindText: KIND[e.kind] || e.kind }))} dateKey="date"
          cols={[{ key: 'date', label: 'Sene' }, { key: 'kindText', label: 'Görnüşi' }, { key: 'text', label: 'Düşündiriş' }, { key: 'person', label: 'Adam' }, { key: 'amount', label: 'Mukdary', num: true, text: r => `${r.dir === 'in' ? '+' : '−'}${fmt(r.amount)} ${r.currency}`, render: r => <span className={r.dir === 'in' ? 'pos' : 'neg'}>{r.dir === 'in' ? '+' : '−'}{fmt(r.amount)} {r.currency}</span> }]} />}
      </>}
    </div>);
}
