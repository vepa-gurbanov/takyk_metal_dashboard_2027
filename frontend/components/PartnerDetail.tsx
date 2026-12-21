'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, fmt } from '@/lib/api';
import { Money, usePeriod } from '@/lib/period';
import Icon from './Icon';
import DataTable from './DataTable';
import SupplierPay from './SupplierPay';

type Props = { kind: 'suppliers' | 'clients'; id: string; boughtLabel: string; debtLabel: string; rowsTitle: string };
export default function PartnerDetail({ kind, id, boughtLabel, debtLabel, rowsTitle }: Props) {
  const { query, label, picker } = usePeriod();
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [tick, setTick] = useState(0);
  useEffect(() => { api(`/reports/partners/${kind}/${id}${query}`).then(setD).catch(e => setErr(e.message)); }, [kind, id, query, tick]);
  const [ws, setWs] = useState<any[]>([]); useEffect(() => { api('/workshops').then(setWs).catch(() => {}); }, []);
  const wsName = (i: number) => ws.find(w => w.id === i)?.name || `Seh #${i}`;
  if (err) return <div className="error">{err}</div>;
  if (!d) return <p className="muted">...</p>;
  const goods = kind === 'suppliers';
  return (
    <div>
      <div className="head"><div className="row"><Link href={'/' + kind} className="back" title="Yza"><Icon name="back" /></Link><h1>{d.info.name}</h1></div>{picker}</div>
      <p className="muted">{[d.info.contact, d.info.phone, d.info.address, d.info.goods, d.info.note].filter(Boolean).join(' · ')}</p>
      <div className="cards">
        <div className="card kpi"><span className="kpiicon blue"><Icon name="cart" size={22} /></span><div>{boughtLabel} ({label})<div className="stat"><Money v={d.bought} /></div></div></div>
        <div className="card kpi"><span className="kpiicon green"><Icon name="money" size={22} /></span><div>Tölenen ({label})<div className="stat"><Money v={d.paid} /></div></div></div>
        <div className="card kpi"><span className="kpiicon amber"><Icon name="wallet" size={22} /></span><div>{debtLabel}<div className="stat"><Money v={d.debt} bad /></div>{goods && d.debtByWorkshop?.length > 0 && <span className="muted">{d.debtByWorkshop.map((w: any) => `${wsName(w.workshopId)}: ${['Manat', 'USD'].filter(c => Math.abs(w[c]) > 0.004).map(c => `${fmt(w[c])} ${c}`).join(', ')}`).join(' · ')}</span>}</div>{goods && <SupplierPay supplierId={d.info.id} supplierName={d.info.name} debts={d.debtByWorkshop} onDone={() => setTick(t => t + 1)} />}</div>
      </div>
      <h2>{rowsTitle}</h2>
      <DataTable title={`${d.info.name}: ${rowsTitle}`} subtitle={label} rows={d.rows} dateKey="date" noSearch
        cols={[{ key: 'date', label: 'Sene' }, { key: 'name', label: 'Ady' },
          ...(goods ? [{ key: 'qty', label: 'Mukdary', num: true, text: (r: any) => `${fmt(r.qty)} ${r.unit || ''}` }, { key: 'price', label: 'Bahasy', num: true }] : []),
          { key: 'total', label: 'Jemi', num: true, text: (r: any) => `${fmt(r.total)} ${r.currency}` }, { key: 'note', label: goods ? 'Töleg' : 'Ýagdaýy' }]} />
      <h2>Tölegler</h2>
      <DataTable title={`${d.info.name}: tölegler`} subtitle={label} rows={d.payments} dateKey="date" noSearch
        cols={[{ key: 'date', label: 'Sene' }, { key: 'amount', label: 'Mukdary', num: true, text: (r: any) => `${fmt(r.amount)} ${r.currency}` }, { key: 'method', label: 'Usuly' }]} />
    </div>);
}
