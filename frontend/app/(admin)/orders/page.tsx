'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import DataTable, { Col } from '@/components/DataTable';
import Icon from '@/components/Icon';
import { api, can, fmt } from '@/lib/api';
import { moneyText } from '@/lib/period';
import { ORDER_STATES, STATUS_CHIP } from '@/lib/orders';

const ORDER = ORDER_STATES;

export default function Orders() {
  const [rows, setRows] = useState<any[]>([]); const [err, setErr] = useState(''); const [wsList, setWs] = useState<any[]>([]);
  const load = () => api('/orders').then(setRows).catch(e => setErr(e.message));
  useEffect(() => { load(); api('/workshops').then(setWs).catch(() => {}); }, []);
  const wname = (id: number) => wsList.find(w => w.id === id)?.name || '';
  const decide = can('orders', 'confirm');
  async function bulk(o: any, what: 'confirm' | 'deny') {
    let reason = '';
    if (what === 'deny') { const r = prompt(`${o.code}: ret etmegiň sebäbi (hökman däl)`, ''); if (r === null) return; reason = r; }
    else if (!confirm(`${o.code}: garaşýan ${o.pending} haryt tassyklansynmy?`)) return;
    try { await api(`/orders/${o.id}/${what}`, { method: 'POST', body: { reason } }); load(); } catch (e: any) { setErr(e.message); }
  }
  const counts = useMemo(() => Object.fromEntries(ORDER.map(s => [s, rows.filter(r => r.status === s).length])), [rows]);
  const cols: Col[] = useMemo(() => [
    { key: 'code', label: 'Talap №', render: (r: any) => <Link className="link" href={`/orders/${r.id}`}>{r.code}</Link> },
    { key: 'date', label: 'Sene' }, { key: 'person', label: 'Talap ýazan' }, { key: 'workshopId', label: 'Seh', text: (r: any) => wname(r.workshopId) },
    { key: 'names', label: 'Harytlar', noExport: false }, { key: 'items', label: 'Haryt sany', num: true },
    { key: 'pending', label: 'Garaşýar', num: true }, { key: 'confirmed', label: 'Tassykl.', num: true }, { key: 'bought', label: 'Alyndy', num: true }, { key: 'denied', label: 'Ret', num: true },
    { key: 'status', label: 'Ýagdaýy', render: (r: any) => <span className={'chip ' + (STATUS_CHIP[r.status] || '')}>{r.status}</span> },
    { key: 'spent', label: 'Satyn alnan', num: true, text: (r: any) => moneyText(r.spent) },
  ], [wsList]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div>
      <div className="head"><h1>Talaplar (sargytlar)</h1><div className="row">{can('orders', 'add') && <Link href="/orders/new" className="btn primary"><Icon name="plus" />Talap ýaz</Link>}</div></div>
      <p className="muted">{decide ? 'Ähli adamlaryň talaplary: talaba basyp içine giriň; ýa-da bu ýerden birbada tassyklaň / ret ediň.' : 'Diňe sizüň ýazan talaplaryňyz görünýär.'}</p>
      <div className="cards">{ORDER.map(s => <div key={s} className="card kpi"><span className={'chip ' + (STATUS_CHIP[s] || '')}>{s}</span><div className="stat">{counts[s]}</div></div>)}</div>
      {err && <div className="error">{err}</div>}
      <DataTable title="Talaplar" rows={rows} cols={cols} wsKey="workshopId" dateKey="date"
        actions={r => decide && r.pending > 0 ? (<>
          <button className="primary" title="Garaşýan ähli harytlary tassykla" onClick={() => bulk(r, 'confirm')}><Icon name="check" size={16} />Tassykla</button>
          <button className="danger" title="Garaşýan ähli harytlary ret et" onClick={() => bulk(r, 'deny')}><Icon name="x" size={16} />Ret</button></>) : null}
        empty="Entek talap ýok. 'Talap ýaz' düwmesine basyň." />
    </div>);
}
