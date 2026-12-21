'use client';
import { useEffect, useState } from 'react';
import { api, can, fmt, today } from '@/lib/api';
import Icon from './Icon';

/** one workshop's current debt to the supplier, per currency */
export type WsDebt = { workshopId: number; Manat: number; USD: number };
type Props = { supplierId: number; supplierName: string; debts?: WsDebt[]; onDone: () => void; big?: boolean };
type Line = { workshopId: number; currency: 'Manat' | 'USD'; debt: number };

/** "Töle" button: pays the supplier's debt from a workshop (writes a supplier payment). */
export default function SupplierPay({ supplierId, supplierName, debts, onDone, big }: Props) {
  const lines: Line[] = (debts || []).flatMap(d => (['Manat', 'USD'] as const).filter(c => d[c] > 0.004).map(c => ({ workshopId: d.workshopId, currency: c, debt: Math.round(d[c] * 100) / 100 })));
  const [f, setF] = useState<any | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [ws, setWs] = useState<any[]>([]); const [users, setUsers] = useState<any[]>([]);
  useEffect(() => { if (!f) return; api('/workshops').then(setWs).catch(() => {}); api('/users').then(setUsers).catch(() => {}); }, [!!f]);
  if (!lines.length || !can('supplier-payments', 'add')) return null;
  const wsName = (id: number) => ws.find(w => w.id === id)?.name || `Seh #${id}`;
  const key = (l: Line) => `${l.workshopId}|${l.currency}`;
  const cur = f ? lines.find(l => key(l) === f.line) : undefined;
  function open(e: React.MouseEvent) {
    e.stopPropagation(); e.preventDefault(); setErr('');
    const first = [...lines].sort((a, b) => b.debt - a.debt)[0];
    setF({ line: key(first), amount: String(first.debt), date: today(), personId: '', account: 'Iş', method: 'Nagt', note: '' });
  }
  async function save() {
    if (!cur) return; const amount = +f.amount;
    if (!(amount > 0)) { setErr('Mukdary ýazyň'); return; }
    if (amount > cur.debt + 0.004 && !confirm(`Tölegi (${fmt(amount)} ${cur.currency}) bergiden (${fmt(cur.debt)} ${cur.currency}) köp. Dowam etmelimi?`)) return;
    setBusy(true); setErr('');
    try {
      await api('/supplier-payments', { method: 'POST', body: { date: f.date, supplierId, workshopId: cur.workshopId, amount, currency: cur.currency, personId: f.personId ? +f.personId : null, account: f.account, method: f.method || null, note: f.note || null } });
      setF(null); onDone();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return <>
    <button className={big ? 'primary' : 'ok'} title={`${supplierName}: bergini töle`} onClick={open}><Icon name="money" size={big ? 16 : 14} />Töle</button>
    {f && (
      <div className="modal" onClick={() => setF(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
        <h2>Töleg: {supplierName}</h2>
        <div className="grid2">
          <label className="full">Haýsy sehiň bergisi *
            <select value={f.line} onChange={e => { const l = lines.find(x => key(x) === e.target.value)!; setF({ ...f, line: e.target.value, amount: String(l.debt) }); }}>
              {lines.map(l => <option key={key(l)} value={key(l)}>{wsName(l.workshopId)}: {fmt(l.debt)} {l.currency} bergi</option>)}</select></label>
          <label>Mukdary ({cur?.currency}) *<input type="number" step="any" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} autoFocus />
            <span className="row" style={{ gap: 6 }}><button type="button" onClick={() => setF({ ...f, amount: String(cur!.debt) })}>Hemmesi</button><button type="button" onClick={() => setF({ ...f, amount: String(Math.round(cur!.debt * 50) / 100) })}>Ýarysy</button></span></label>
          <label>Sene<input type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></label>
          <label>Töleg beren adam<select value={f.personId} onChange={e => setF({ ...f, personId: e.target.value })}><option value="">— (sehiň kassasy)</option>{users.map(u => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></label>
          <label>Adamyň hasaby<select value={f.account} onChange={e => setF({ ...f, account: e.target.value })}><option value="Iş">Iş</option><option value="Şahsy">Şahsy</option></select></label>
          <label>Töleg usuly<input value={f.method} onChange={e => setF({ ...f, method: e.target.value })} /></label>
          <label>Bellik<input value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></label>
        </div>
        {cur && +f.amount > 0 && <p className="muted">Tölegden soň galýan bergi: <b>{fmt(Math.max(0, cur.debt - +f.amount))} {cur.currency}</b></p>}
        {err && <div className="error">{err}</div>}
        <div className="row end"><button onClick={() => setF(null)}>Ýatyr</button><button className="primary" disabled={busy} onClick={save}>Töle</button></div>
      </div></div>)}
  </>;
}
