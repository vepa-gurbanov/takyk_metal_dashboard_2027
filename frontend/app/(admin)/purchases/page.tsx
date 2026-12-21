'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import DataTable, { Col } from '@/components/DataTable';
import Icon from '@/components/Icon';
import { api, can, fmt } from '@/lib/api';
import { useLookups } from '@/lib/lookups';

/** Everything that was really bought. New purchases are written inside an order (Talaplar). */
export default function Purchases() {
  const [rows, setRows] = useState<any[]>([]); const [err, setErr] = useState('');
  const lk = useLookups(['workshops', 'suppliers', 'projects']);
  const load = () => api('/purchases').then(setRows).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  const nm = (list: any[] | undefined, v: any) => list?.find(o => o.value === v)?.label || '';
  async function remove(r: any) { if (!confirm('Bu satyn alnan ýazgy pozulsynmy? Ammar hem üýtgeýär.')) return; try { await api('/purchases/' + r.id, { method: 'DELETE' }); load(); } catch (e: any) { setErr(e.message); } }
  const cols: Col[] = useMemo(() => [
    { key: 'purchaseDate', label: 'Alnan sene' },
    { key: 'orderCode', label: 'Talap №', render: (r: any) => (r.orderId ? <Link className="link" href={`/orders/${r.orderId}`}>{r.orderCode}</Link> : <span className="muted">ammardan</span>), text: (r: any) => r.orderCode || 'ammardan' },
    { key: 'workshopId', label: 'Seh', text: (r: any) => nm(lk.workshops, r.workshopId) }, { key: 'supplierId', label: 'Üpjünçi', text: (r: any) => (r.sourceWorkshopId ? 'Seh: ' + nm(lk.workshops, r.sourceWorkshopId) : nm(lk.suppliers, r.supplierId)) },
    { key: 'invoice', label: 'Faktura' }, { key: 'itemCode', label: 'Kod' }, { key: 'itemName', label: 'Haryt' }, { key: 'unit', label: 'Ölçeg' },
    { key: 'qty', label: 'Mukdary', num: true }, { key: 'price', label: 'Bahasy', num: true }, { key: 'currency', label: 'Walýuta' },
    { key: 'total', label: 'Jemi', num: true }, { key: 'payType', label: 'Töleg' }, { key: 'debt', label: 'Bergi', num: true, render: (r: any) => <span className={r.debt > 0 ? 'neg' : ''}>{fmt(r.debt)}</span> },
    { key: 'projectId', label: 'Proýekt', text: (r: any) => nm(lk.projects, r.projectId) },
    { key: 'warehouseQty2', label: 'Ammara', num: true, text: (r: any) => (r.mealProductId ? 'Nahar' : fmt(r.warehouseQty2)), render: (r: any) => (r.mealProductId ? <Link className="link" href="/meals">🍲 Nahar</Link> : fmt(r.warehouseQty2)) },
  ], [lk]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div>
      <div className="head"><h1>Satyn alyşlar</h1><div className="row">{can('orders', 'add') && <Link href="/orders/new" className="btn primary"><Icon name="plus" />Talap ýaz</Link>}</div></div>
      <p className="muted">Hakyky satyn alnan ähli harytlar (talaplaryň satyn alyşlary we başga sehden alnanlar). Täze satyn alyş talabyň içinde 'Satyn alyş goş' bilen ýazylýar. 🍲 Nahar = aşhana üçin azyk: «Harytlar»-a däl, «Nahar → Ammar»-a goşulýar.</p>
      {err && <div className="error">{err}</div>}
      <DataTable title="Satyn alyşlar" rows={rows} cols={cols} wsKey="workshopId" dateKey="purchaseDate"
        exportSummary={rs => ['Manat', 'USD'].map(c => [`Jemi (${c})`, fmt(rs.filter((r: any) => r.currency === c && !r.sourceWorkshopId).reduce((s: number, r: any) => s + r.total, 0))] as [string, string])}
        actions={can('purchases', 'delete') ? (r: any) => <button className="icon danger" title="Poz" onClick={() => remove(r)}><Icon name="trash" size={16} /></button> : undefined} />
    </div>);
}
