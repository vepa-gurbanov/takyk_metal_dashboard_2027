'use client';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import DataTable from '@/components/DataTable';
import Icon from '@/components/Icon';
import ProjectSelect from '@/components/ProjectSelect';
import { api, can, fmt, today } from '@/lib/api';
import { F_STATUS_CLASS } from '@/lib/foreign';
import { useLookups } from '@/lib/lookups';
import { Money, moneyText } from '@/lib/period';
import { Bal } from '@/lib/periodbar';
import { printReport } from '@/lib/pdf';

export default function ForeignOrder() { const params = useParams<{ id: string }>();
  const id = params.id; const lk = useLookups(['workshops', 'projects', 'users']);
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [facs, setFacs] = useState<any[]>([]);
  const [line, setLine] = useState<any | null>(null); const [pay, setPay] = useState<any | null>(null); const [al, setAl] = useState<any | null>(null); const [head, setHead] = useState<any | null>(null);
  const load = () => api('/foreign-orders/' + id).then(setD).catch(e => setErr(e.message));
  useEffect(() => { load(); api('/foreign-factories').then(setFacs).catch(() => {}); }, [id]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (err && !d) return <div className="error">{err}</div>;
  if (!d) return <p className="muted">...</p>;
  const o = d.order; const edit = can('foreign', 'edit'); const add = can('foreign', 'add'); const del = can('foreign', 'delete'); const arrived = ['Geldi', 'Paýlandy'].includes(o.status);
  const run = async (f: () => Promise<any>, after?: () => void) => { setErr(''); try { await f(); after?.(); load(); } catch (e: any) { setErr(e.message); } };
  const sendLine = () => run(() => api(line.id ? `/foreign-orders/${id}/items/${line.id}` : `/foreign-orders/${id}/items`, { method: line.id ? 'PUT' : 'POST', body: line }), () => setLine(null));
  const sendPay = () => run(() => api(pay.id ? `/foreign-orders/${id}/payments/${pay.id}` : `/foreign-orders/${id}/payments`, { method: pay.id ? 'PUT' : 'POST', body: pay }), () => setPay(null));
  const sendAl = () => run(() => api(`/foreign-orders/${id}/allocations`, { method: 'POST', body: { itemId: al.itemId, qty: al.qty, workshopId: al.target === 'ws' ? al.workshopId : null, projectId: al.target === 'prj' ? al.projectId : null, date: al.date, note: al.note } }), () => setAl(null));
  const sendHead = () => run(() => api('/foreign-orders/' + id, { method: 'PUT', body: head }), () => setHead(null));
  const setStatus = (status: string) => run(() => api('/foreign-orders/' + id, { method: 'PUT', body: { status } }));
  const openAlloc = (l: any) => setAl({ itemId: l.id, name: l.name, left: l.left, qty: String(l.left), target: l.projectId ? 'prj' : 'ws', workshopId: l.destWorkshopId || '', projectId: l.projectId || '', date: today(), note: '' });
  const sumRows = [['Harytlaryň bahasy (sargyt)', o.goods], ['Zawoda tölenen', o.paidGoods], ['Zawoda galan bergi', o.owed], ['Goşmaça çykdajylar', o.extras], ['Jemi bahasy (harytlar + goşmaça)', o.totalCost], ['Jemi tölenen (kassadan çykan)', o.totalPaid]] as const;
  function pdf() {
    printReport({ title: `Daşary ýurt sargydy ${o.code}`, subtitle: `${o.factoryName} ${o.country ? '(' + o.country + ')' : ''} · jogapkär: ${o.responsible} · ${o.status}`, head: ['Haryt', 'Mukdar', 'Baha', 'Jemi', 'Paýlanan'], numCols: [1, 2, 3, 4],
      rows: d.lines.map((l: any) => [l.name, `${fmt(l.qty)} ${l.unit || ''}`, `${fmt(l.price)} ${o.currency}`, fmt(l.total), fmt(l.allocated)]),
      summary: [...sumRows.map(([t, v]) => [t, moneyText(v as any) || '0'] as [string, string]), ['Sargyt senesi', o.date], ['Gelen sene', o.arrivalDate || '—'], ['Näçe günde', String(o.days)]],
      sections: [{ title: 'Tölegler', head: ['Sene', 'Görnüşi', 'Mukdary', 'Bellik'], numCols: [2], rows: d.payments.map((p: any) => [p.date, p.kind, `${fmt(p.amount)} ${p.currency}`, p.note || '']) }] });
  }
  return (
    <div>
      <div className="head"><div className="row"><Link href="/foreign" className="back" title="Yza"><Icon name="back" /></Link><h1>{o.code}</h1><span className={'chip ' + F_STATUS_CLASS[o.status]}>{o.status}</span></div>
        <div className="row"><button onClick={pdf}><Icon name="file" size={16} />PDF</button>
          {edit && <select value={o.status} onChange={e => setStatus(e.target.value)} aria-label="Ýagdaýy">{d.statuses.map((s: string) => <option key={s}>{s}</option>)}</select>}
          {edit && <button onClick={() => setHead({ factoryId: o.factoryId || '', responsibleId: o.responsibleId || '', date: o.date, expectedDate: o.expectedDate || '', arrivalDate: o.arrivalDate || '', note: o.note || '' })}><Icon name="edit" size={16} />Üýtget</button>}
          {del && <button className="danger" onClick={() => confirm('Sargyt pozulsynmy?') && run(() => api('/foreign-orders/' + id, { method: 'DELETE' }), () => { window.location.href = '/foreign'; })}><Icon name="trash" size={16} /></button>}</div></div>
      {err && <div className="error">{err}</div>}
      <p className="muted">Zawod: <b>{o.factoryName || '—'}</b>{o.country ? ` (${o.country})` : ''} · Jogapkär: <b>{o.responsible || '—'}</b> · Sargyt: {o.date} · Garaşylýar: {o.expectedDate || '—'} · Geldi: {o.arrivalDate || '—'} · <b>{o.arrived ? `${o.days} günde geldi` : `${o.days} gün geçdi`}</b>{o.note ? ` · ${o.note}` : ''}</p>
      <div className="cards">{sumRows.map(([t, v]) => <div className="card kpi" key={t}><div>{t}<div className="stat">{t.includes('galan') ? <Bal v={v as any} /> : <Money v={v as any} />}</div></div></div>)}</div>
      {Object.keys(o.byKind).length > 0 && <p className="muted">Töleg görnüşleri boýunça: {Object.entries(o.byKind).map(([k, v]) => `${k}: ${moneyText(v as any)}`).join(' · ')}</p>}
      <p className="muted">Goşmaça çykdajylar (ýol, gümrük, içerki gatnaw) sargyt walýutasynda bolsa, harytlar paýlananda hasaplanan bahasyna (öz bahasy + paýy) goşulýar.</p>

      <div className="head"><h2>Sargyt edilen harytlar</h2>{add && <button className="primary" onClick={() => setLine({ name: '', unit: '', qty: '', price: '', destWorkshopId: '', projectId: '' })}><Icon name="plus" size={16} />Haryt goş</button>}</div>
      <DataTable title={`${o.code}: harytlar`} rows={d.lines} noSearch rowKey={l => l.id}
        cols={[{ key: 'name', label: 'Haryt' }, { key: 'qty', label: 'Mukdar', num: true, text: l => `${fmt(l.qty)} ${l.unit || ''}` }, { key: 'price', label: `Baha (${o.currency})`, num: true }, { key: 'total', label: 'Jemi', num: true },
          { key: 'destName', label: 'Niýetlenen seh' }, { key: 'projectName', label: 'Niýetlenen proýekt' }, { key: 'allocated', label: 'Paýlanan', num: true }, { key: 'left', label: 'Galan', num: true }]}
        actions={l => (<>{add && arrived && l.left > 0 && <button className="ok" onClick={() => openAlloc(l)}>Paýla</button>}
          {edit && <button className="icon" onClick={() => setLine({ ...l, destWorkshopId: l.destWorkshopId || '', projectId: l.projectId || '', unit: l.unit || '' })}><Icon name="edit" size={16} /></button>}
          {del && <button className="icon danger" onClick={() => confirm('Pozmalymy?') && run(() => api(`/foreign-orders/${id}/items/${l.id}`, { method: 'DELETE' }))}><Icon name="trash" size={16} /></button>}</>)} />
      {!arrived && <p className="muted">Harytlar gelenden soň ýagdaýy "Geldi" ediň, soň sehlere ýa-da proýektlere paýlap bolýar.</p>}

      <div className="head"><h2>Tölegler (daşary ýurt kassasyndan)</h2>{add && <button className="primary" onClick={() => setPay({ date: today(), kind: d.payKinds[0], amount: '', currency: o.currency, note: '' })}><Icon name="plus" size={16} />Töleg goş</button>}</div>
      <DataTable title={`${o.code}: tölegler`} rows={d.payments} noSearch dateKey="date"
        cols={[{ key: 'date', label: 'Sene' }, { key: 'kind', label: 'Görnüşi' }, { key: 'amount', label: 'Mukdary', num: true, text: p => `${fmt(p.amount)} ${p.currency}` }, { key: 'note', label: 'Bellik' }]}
        actions={p => (<>{edit && <button className="icon" onClick={() => setPay({ ...p, note: p.note || '' })}><Icon name="edit" size={16} /></button>}{del && <button className="icon danger" onClick={() => confirm('Pozmalymy?') && run(() => api(`/foreign-orders/${id}/payments/${p.id}`, { method: 'DELETE' }))}><Icon name="trash" size={16} /></button>}</>)} />

      {d.allocations.length > 0 && <><h2>Paýlanyşy</h2>
        <DataTable title={`${o.code}: paýlanyş`} rows={d.allocations} noSearch dateKey="date" cols={[{ key: 'date', label: 'Sene' }, { key: 'itemName', label: 'Haryt' }, { key: 'qty', label: 'Mukdar', num: true }, { key: 'workshopName', label: 'Seh (ammar)' }, { key: 'projectName', label: 'Proýekt' }, { key: 'note', label: 'Bellik' }]}
          actions={a => del && <button className="icon danger" title="Paýlanyşy poz" onClick={() => confirm('Paýlanyş pozulsynmy? Ammardan aýrylýar.') && run(() => api(`/foreign-orders/${id}/allocations/${a.id}`, { method: 'DELETE' }))}><Icon name="trash" size={16} /></button>} /></>}

      {line && (<div className="modal" onClick={() => setLine(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}><h2>{line.id ? 'Üýtget' : 'Täze'}: haryt</h2>
        <div className="grid2"><label className="full">Ady *<input value={line.name} onChange={e => setLine({ ...line, name: e.target.value })} autoFocus /></label>
          <label>Birlik<input value={line.unit} onChange={e => setLine({ ...line, unit: e.target.value })} /></label><label>Mukdar *<input type="number" step="any" value={line.qty} onChange={e => setLine({ ...line, qty: e.target.value })} /></label>
          <label>Baha ({o.currency}) *<input type="number" step="any" value={line.price} onChange={e => setLine({ ...line, price: e.target.value })} /></label><span />
          <label>Niýetlenen seh<select value={line.destWorkshopId} onChange={e => setLine({ ...line, destWorkshopId: e.target.value })}><option value="">—</option>{lk.workshops?.map(w => <option key={w.value} value={w.value}>{w.label}</option>)}</select></label>
          <label>Niýetlenen proýekt<ProjectSelect options={lk.projects} value={line.projectId} onChange={v => setLine({ ...line, projectId: v })} /></label></div>
        {err && <div className="error">{err}</div>}<div className="row end"><button onClick={() => setLine(null)}>Ýatyr</button><button className="primary" onClick={sendLine}>Ýatda sakla</button></div></div></div>)}
      {pay && (<div className="modal" onClick={() => setPay(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}><h2>{pay.id ? 'Üýtget' : 'Täze'}: töleg</h2>
        <div className="grid2"><label>Görnüşi<select value={pay.kind} onChange={e => setPay({ ...pay, kind: e.target.value })}>{d.payKinds.map((k: string) => <option key={k}>{k}</option>)}</select></label><label>Sene<input type="date" value={pay.date} onChange={e => setPay({ ...pay, date: e.target.value })} /></label>
          <label>Mukdary *<input type="number" step="any" value={pay.amount} onChange={e => setPay({ ...pay, amount: e.target.value })} autoFocus /></label><label>Walýuta<select value={pay.currency} onChange={e => setPay({ ...pay, currency: e.target.value })}><option>USD</option><option>Manat</option></select></label>
          <label className="full">Bellik<input value={pay.note} onChange={e => setPay({ ...pay, note: e.target.value })} /></label></div>
        {err && <div className="error">{err}</div>}<div className="row end"><button onClick={() => setPay(null)}>Ýatyr</button><button className="primary" onClick={sendPay}>Ýatda sakla</button></div></div></div>)}
      {al && (<div className="modal" onClick={() => setAl(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}><h2>Paýlamak: {al.name}</h2>
        <div className="grid2"><label>Mukdar (iň köp {fmt(al.left)})<input type="number" step="any" value={al.qty} onChange={e => setAl({ ...al, qty: e.target.value })} /></label><label>Sene<input type="date" value={al.date} onChange={e => setAl({ ...al, date: e.target.value })} /></label>
          <label>Nirä<select value={al.target} onChange={e => setAl({ ...al, target: e.target.value })}><option value="ws">Sehiň ammaryna</option><option value="prj">Proýekte</option></select></label>
          {al.target === 'ws' ? <label>Seh *<select value={al.workshopId} onChange={e => setAl({ ...al, workshopId: e.target.value })}><option value="">—</option>{lk.workshops?.map(w => <option key={w.value} value={w.value}>{w.label}</option>)}</select></label>
            : <label>Proýekt *<ProjectSelect options={lk.projects} value={al.projectId} onChange={v => setAl({ ...al, projectId: v })} /></label>}
          <label className="full">Bellik<input value={al.note} onChange={e => setAl({ ...al, note: e.target.value })} /></label></div>
        {err && <div className="error">{err}</div>}<div className="row end"><button onClick={() => setAl(null)}>Ýatyr</button><button className="primary" onClick={sendAl}>Paýla</button></div></div></div>)}
      {head && (<div className="modal" onClick={() => setHead(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}><h2>Sargydy üýtgetmek</h2>
        <div className="grid2"><label>Zawod<select value={head.factoryId} onChange={e => setHead({ ...head, factoryId: e.target.value })}>{facs.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label><label>Jogapkär<select value={head.responsibleId} onChange={e => setHead({ ...head, responsibleId: e.target.value })}>{lk.users?.map(u => <option key={u.value} value={u.value}>{u.label}</option>)}</select></label>
          <label>Sargyt senesi<input type="date" value={head.date} onChange={e => setHead({ ...head, date: e.target.value })} /></label><label>Gelmeli sene<input type="date" value={head.expectedDate} onChange={e => setHead({ ...head, expectedDate: e.target.value })} /></label>
          <label>Gelen sene<input type="date" value={head.arrivalDate} onChange={e => setHead({ ...head, arrivalDate: e.target.value })} /></label><label>Bellik<input value={head.note} onChange={e => setHead({ ...head, note: e.target.value })} /></label></div>
        {err && <div className="error">{err}</div>}<div className="row end"><button onClick={() => setHead(null)}>Ýatyr</button><button className="primary" onClick={sendHead}>Ýatda sakla</button></div></div></div>)}
    </div>);
}
