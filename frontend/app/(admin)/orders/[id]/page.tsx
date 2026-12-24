'use client';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import AuthImage from '@/components/AuthImage';
import DataTable, { Col } from '@/components/DataTable';
import Icon from '@/components/Icon';
import OrderLines, { Line, fromApiLine, toApiLines } from '@/components/OrderLines';
import { api, can, fmt, today } from '@/lib/api';
import { photoToDataUrl } from '@/lib/img';
import { STATUS_CHIP } from '@/lib/orders';
import { useLookups } from '@/lib/lookups';
import { moneyText } from '@/lib/period';
import { printReport } from '@/lib/pdf';

const chip = (s: string) => <span className={'chip ' + (STATUS_CHIP[s] || '')}>{s}</span>;

export default function OrderPage() { const params = useParams<{ id: string }>();
  const id = params.id; const lk = useLookups(['workshops', 'projects', 'suppliers', 'users']);
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const [edit, setEdit] = useState<{ ws: string; note: string; lines: Line[] } | null>(null);
  const [rc, setRc] = useState<any | null>(null); const [view, setView] = useState('');
  const load = () => api('/orders/' + id).then(setD).catch(e => setErr(e.message));
  useEffect(() => { load(); }, [id]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (err && !d) return <div className="error">{err}</div>;
  if (!d) return <p className="muted">...</p>;
  const o = d.order; const c = o.counts;
  const lname = (list: any[] | undefined, v: any) => list?.find(x => x.value === v)?.label || '';
  const destOf = (l: any) => (l.mealProductId ? '🍲 Nahar ammary' : l.projectId ? lname(lk.projects, l.projectId) + (l.warehouseQty ? ` (ammara ${fmt(l.warehouseQty)})` : '') : l.destWorkshopId ? 'Ammar: ' + lname(lk.workshops, l.destWorkshopId) : '');
  const canBuy = d.lines.some((l: any) => l.status === 'confirmed' && l.remaining > 0) && can('orders', 'add') && (d.isOwner || d.canDecide);
  const canEdit = (d.isOwner && c.pending > 0 && can('orders', 'edit')) || (d.canDecide && can('orders', 'edit'));

  async function post(path: string, body?: any) { setErr(''); try { await api(path, { method: 'POST', body: body || {} }); await load(); } catch (e: any) { setErr(e.message); } }
  const approveAll = () => confirm(`${c.pending} garaşýan haryt tassyklansynmy?`) && post(`/orders/${id}/confirm`);
  const denyAll = () => { const r = prompt('Ret etmegiň sebäbi (hökman däl)', ''); if (r !== null) post(`/orders/${id}/deny`, { reason: r }); };
  const lineDecision = (l: any, status: string) => { let reason = ''; if (status === 'denied') { const r = prompt(`${l.itemName}: ret etmegiň sebäbi (hökman däl)`, ''); if (r === null) return; reason = r; } post(`/orders/items/${l.id}/decision`, { status, reason }); };
  async function removeOrder() { if (!confirm('Talaby, satyn alyşlaryny we suratlaryny bilelikde pozmalymy?')) return; try { await api('/orders/' + id, { method: 'DELETE' }); window.location.href = '/orders'; } catch (e: any) { setErr(e.message); } }
  async function saveEdit() {
    if (!edit) return; setErr('');
    try { await api('/orders/' + id, { method: 'PUT', body: { workshopId: +edit.ws, note: edit.note, items: toApiLines(edit.lines) } }); setEdit(null); load(); } catch (e: any) { setErr(e.message); }
  }
  async function uploadFiles(rid: number, files: File[]) {
    for (const f of files) {
      setBusy(`Surat ýüklenýär: ${f.name}`);
      try { await api(`/orders/receipts/${rid}/images`, { method: 'POST', body: { name: f.name, data: await photoToDataUrl(f) } }); } catch (e: any) { setErr(`${f.name}: ${e.message}`); }
    }
    setBusy('');
  }
  async function removeImage(imgId: number) { if (confirm('Surat pozulsynmy?')) post(`/orders/images/${imgId}/remove`); }
  async function removeReceipt(r: any) { if (!confirm('Bu satyn alyş (faktura) we onuň suratlary pozulsynmy? Harytlar ammardan hem aýrylýar.')) return; try { await api('/orders/receipts/' + r.id, { method: 'DELETE' }); load(); } catch (e: any) { setErr(e.message); } }

  function openReceipt() {
    const first = d.receipts[d.receipts.length - 1];
    setRc({ supplierId: first?.supplierId || '', invoiceNo: '', date: today(), payType: 'Nagt', payAccount: 'Iş', paid: '', currency: first?.currency || 'Manat', buyerId: o.createdById, note: '', files: [] as File[],
      rows: d.lines.filter((l: any) => l.status === 'confirmed' && l.remaining > 0).map((l: any) => ({ orderItemId: l.id, itemName: l.itemName, unit: l.unit, remaining: l.remaining, projectId: l.projectId, destWorkshopId: l.destWorkshopId, meal: !!l.mealProductId, use: false, qty: String(l.remaining), price: '', warehouseQty: '' })) });
  }
  async function saveReceipt() {
    setErr('');
    const lines = rc.rows.filter((r: any) => r.use).map((r: any) => ({ orderItemId: r.orderItemId, qty: +String(r.qty).replace(',', '.'), price: r.price === '' ? null : +String(r.price).replace(',', '.'), warehouseQty: r.warehouseQty === '' ? undefined : +r.warehouseQty }));
    if (!lines.length) { setErr('Satyn alnan harytlary belläň'); return; }
    if (!rc.supplierId) { setErr('Üpjünçini (haýsy ýerden alnandygyny) saýlaň'); return; }
    try {
      const r = await api(`/orders/${id}/receipts`, { method: 'POST', body: { ...rc, supplierId: +rc.supplierId, buyerId: +rc.buyerId, paid: rc.paid === '' ? 0 : +rc.paid, lines } });
      const files: File[] = rc.files; setRc(null); await load();
      if (files.length) { await uploadFiles(r.id, files); await load(); }
    } catch (e: any) { setErr(e.message); }
  }
  const rcTotal = rc ? rc.rows.filter((r: any) => r.use).reduce((s: number, r: any) => s + (+String(r.qty).replace(',', '.') || 0) * (+String(r.price).replace(',', '.') || 0), 0) : 0;

  const cols: Col[] = [
    { key: 'itemName', label: 'Haryt' }, { key: 'unit', label: 'Ölçeg' }, { key: 'qty', label: 'Talap', num: true }, { key: 'boughtQty', label: 'Satyn alnan', num: true }, { key: 'remaining', label: 'Galan', num: true },
    { key: 'dest', label: 'Nirä', text: destOf }, { key: 'note', label: 'Bellik' },
    { key: 'state', label: 'Ýagdaýy', text: (l: any) => l.state + (l.denyReason ? ': ' + l.denyReason : ''), render: (l: any) => <>{chip(l.state)}{l.denyReason && <small className="muted"> {l.denyReason}</small>}</> },
  ];
  const pdf = () => printReport({
    title: `Talap ${o.code}`, subtitle: `${o.person} · ${o.workshopName} · ${o.date}${o.note ? ' · ' + o.note : ''} · ${o.status}`,
    summary: [['Haryt sany', String(c.n)], ['Garaşýar', String(c.pending)], ['Tassyklandy', String(c.confirmed)], ['Alyndy', String(c.bought)], ['Ret edildi', String(c.denied)], ['Satyn alnan', moneyText(d.spent) || '0']],
    head: ['№', 'Haryt', 'Ölçeg', 'Talap', 'Alnan', 'Nirä', 'Ýagdaýy'], numCols: [3, 4], rows: d.lines.map((l: any, i: number) => [String(i + 1), l.itemName, l.unit || '', fmt(l.qty), fmt(l.boughtQty), destOf(l), l.state + (l.denyReason ? ': ' + l.denyReason : '')]),
    sections: d.receipts.map((r: any) => ({ title: `Satyn alyş: ${r.supplierName} · faktura ${r.invoiceNo || '—'} · ${r.date} · ${r.payType}${r.payType !== 'Nagt' ? ` (tölenen ${fmt(r.paid || 0)})` : ''} · jemi ${fmt(r.total)} ${r.currency}`,
      head: ['Haryt', 'Kod', 'Mukdary', 'Baha', 'Jemi'], numCols: [2, 3, 4], rows: r.lines.map((x: any) => [x.itemName, x.itemCode || '', `${fmt(x.qty)} ${x.unit || ''}`, fmt(x.price), fmt(x.total)]) })),
  });

  return (
    <div>
      <div className="head"><div className="row"><Link href="/orders" className="back" title="Yza"><Icon name="back" /></Link><h1>Talap {o.code}</h1>{chip(o.status)}</div>
        <div className="row">
          {d.canDecide && c.pending > 0 && <><button className="primary" onClick={approveAll}><Icon name="check" size={16} />Hemmesini tassykla ({c.pending})</button><button className="danger" onClick={denyAll}><Icon name="x" size={16} />Hemmesini ret et</button></>}
          {canBuy && <button className="primary" onClick={openReceipt}><Icon name="cart" size={16} />Satyn alyş goş</button>}
          {canEdit && !edit && <button onClick={() => setEdit({ ws: String(o.workshopId), note: o.note || '', lines: d.lines.map(fromApiLine) })}><Icon name="edit" size={16} />Üýtget</button>}
          <button onClick={pdf}><Icon name="file" size={16} />PDF</button>
          {can('orders', 'delete') && <button className="icon danger" title="Talaby poz" onClick={removeOrder}><Icon name="trash" size={16} /></button>}</div></div>
      <p className="muted">{o.person} · {o.workshopName} · {o.date}{o.note ? ` · ${o.note}` : ''}</p>
      {err && <div className="error">{err}</div>}{busy && <div className="muted">{busy}</div>}
      <div className="cards">
        <div className="card kpi"><div>Haryt sany<div className="stat">{c.n}</div></div></div>
        <div className="card kpi"><div>Garaşýar<div className="stat">{c.pending}</div></div></div>
        <div className="card kpi"><div>Tassyklandy (alynmaly)<div className="stat">{c.confirmed}</div></div></div>
        <div className="card kpi"><div>Satyn alyndy<div className="stat">{c.bought}</div></div></div>
        <div className="card kpi"><div>Ret edildi<div className="stat">{c.denied}</div></div></div>
        <div className="card kpi"><div>Satyn alnan jemi<div className="stat" style={{ fontSize: 16 }}>{moneyText(d.spent) || '0'}</div></div></div>
      </div>

      <h2>Harytlar</h2>
      {edit ? <>
        <div className="card"><div className="grid2">
          <label>Seh<select value={edit.ws} onChange={e => setEdit({ ...edit, ws: e.target.value })}>{lk.workshops?.map(w => <option key={w.value} value={w.value}>{w.label}</option>)}</select></label>
          <label>Bellik<input value={edit.note} onChange={e => setEdit({ ...edit, note: e.target.value })} /></label></div></div>
        <OrderLines lines={edit.lines} onChange={l => setEdit({ ...edit, lines: l })} projects={lk.projects || []} workshops={lk.workshops || []} canEditLocked={d.canDecide} />
        <div className="row end" style={{ marginTop: 10 }}><button onClick={() => setEdit(null)}>Ýatyr</button><button className="primary" onClick={saveEdit}>Ýatda sakla</button></div>
      </> : <DataTable title={`Talap ${o.code}: harytlar`} subtitle={`${o.person} · ${o.workshopName}`} rows={d.lines} cols={cols} rowKey={(l: any) => l.id} rowClass={(l: any) => (l.status === 'denied' ? 'off' : '')} pageSize={50}
        actions={d.canDecide && can('orders', 'confirm') ? (l: any) => (l.boughtQty > 0 ? null : <>
          {l.status !== 'confirmed' && <button className="icon ok" title="Tassykla" onClick={() => lineDecision(l, 'confirmed')}><Icon name="check" size={16} /></button>}
          {l.status !== 'denied' && <button className="icon danger" title="Ret et (satyn alynmasyn)" onClick={() => lineDecision(l, 'denied')}><Icon name="x" size={16} /></button>}
          {l.status !== 'pending' && <button className="icon" title="Gaýtadan garaşylýar" onClick={() => lineDecision(l, 'pending')}><Icon name="undo" size={16} /></button>}</>) : undefined} />}

      <div className="head"><h2>Satyn alyşlar (üpjünçi boýunça)</h2>{canBuy && <button onClick={openReceipt}><Icon name="plus" size={16} />Satyn alyş goş</button>}</div>
      {!d.receipts.length && <p className="muted">Entek satyn alyş ýok. Boss tassyklandan soň, haryt alnanda 'Satyn alyş goş' basyň: her üpjünçi (dükan) üçin aýry; faktura suratlaryny şol ýere ýükläň.</p>}
      {d.receipts.map((r: any) => (
        <div key={r.id} className="card rcard" style={{ marginBottom: 12 }}>
          <div className="head" style={{ marginBottom: 6 }}><div><b>{r.supplierName || 'Üpjünçi ýok'}</b> <span className="muted">· faktura {r.invoiceNo || '—'} · {r.date} · {r.buyerName}</span></div>
            <div className="row"><b>{fmt(r.total)} {r.currency}</b><span className="chip">{r.payAccount || 'Iş'} hasap</span><span className={'chip ' + (r.payType === 'Nagt' ? 'ok' : 'wait')}>{r.payType === 'Nagt' ? 'Nagt' : `Ýazgy (tölenen ${fmt(r.paid || 0)})`}</span>
              {can('orders', 'delete') && <button className="icon danger" title="Satyn alyşy poz" onClick={() => removeReceipt(r)}><Icon name="trash" size={16} /></button>}</div></div>
          <div className="imgs">
            {r.images.map((im: any) => <div className="thumb" key={im.id}><AuthImage name={im.filename} alt={im.originalName || ''} onClick={setView} />
              {(d.isOwner || d.canDecide) && <button title="Suraty poz" onClick={() => removeImage(im.id)}>×</button>}</div>)}
            {(d.isOwner || d.canDecide) && <label className="imgph" style={{ cursor: 'pointer', textAlign: 'center', fontSize: 12 }} title="Faktura suraty goş"><Icon name="image" size={22} /><span>Surat goş</span>
              <input type="file" accept="image/*" multiple hidden onChange={async e => { const fs: File[] = Array.from(e.target.files || []); e.target.value = ''; if (fs.length) { await uploadFiles(r.id, fs); load(); } }} /></label>}
          </div>
          <div className="tablewrap"><table><thead><tr><th>Haryt</th><th>Kod</th><th className="num">Mukdary</th><th className="num">Baha</th><th className="num">Jemi</th><th>Nirä</th></tr></thead>
            <tbody>{r.lines.map((x: any) => <tr key={x.id}><td>{x.itemName}</td><td>{x.itemCode || ''}</td><td className="num">{fmt(x.qty)} {x.unit}</td><td className="num">{fmt(x.price)}</td><td className="num">{fmt(x.total)}</td><td>{x.meal ? '🍲 Nahar ammary' : x.projectName || (x.destWorkshopName ? 'Ammar: ' + x.destWorkshopName : '')}{x.warehouseQty && x.projectName ? ` (ammara ${fmt(x.warehouseQty)})` : ''}</td></tr>)}</tbody></table></div>
        </div>))}

      {view && <div className="lightbox" onClick={() => setView('')}><button className="close">Ýap ×</button><img src={view} alt="" /></div>}
      {rc && (
        <div className="modal" onClick={() => setRc(null)}><div className="card modalbody" style={{ width: 'min(980px,100%)' }} onClick={e => e.stopPropagation()}>
          <h2>Satyn alyş: {o.code}</h2>
          <div className="grid2">
            <label>Üpjünçi (haýsy ýerden aldyňyz) *<select value={rc.supplierId} onChange={e => setRc({ ...rc, supplierId: e.target.value })}><option value="">—</option>{lk.suppliers?.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
            <label>Faktura №<input value={rc.invoiceNo} onChange={e => setRc({ ...rc, invoiceNo: e.target.value })} /></label>
            <label>Sene<input type="date" value={rc.date} onChange={e => setRc({ ...rc, date: e.target.value })} /></label>
            <label>Walýuta<select value={rc.currency} onChange={e => setRc({ ...rc, currency: e.target.value })}><option>Manat</option><option>USD</option></select></label>
            <label>Töleg<select value={rc.payType} onChange={e => setRc({ ...rc, payType: e.target.value })}><option value="Nagt">Nagt (doly töledim)</option><option value="Ýazgy">Ýazgy / karz (üpjünçä bergili)</option></select></label>
            {rc.payType !== 'Nagt' && <label>Häzir tölenen<input type="number" step="any" value={rc.paid} onChange={e => setRc({ ...rc, paid: e.target.value })} /></label>}
            <label>Satyn alan adam<select value={rc.buyerId} onChange={e => setRc({ ...rc, buyerId: e.target.value })}>{lk.users?.map(u => <option key={u.value} value={u.value}>{u.label}</option>)}</select></label>
            <label>Haýsy hasapdan tölendi<select value={rc.payAccount} onChange={e => setRc({ ...rc, payAccount: e.target.value })}><option value="Iş">Iş hasaby</option><option value="Şahsy">Şahsy hasap</option></select></label>
            <label>Bellik<input value={rc.note} onChange={e => setRc({ ...rc, note: e.target.value })} /></label></div>
          <p className="muted">Bu üpjünçiden alan harytlaryňyzy belläň; mukdar kemräk bolsa galany soňra başga satyn alyş bilen alyp bolýar.</p>
          <div className="card tablewrap" style={{ maxHeight: '40vh', overflow: 'auto' }}><table className="oltable">
            <thead><tr><th style={{ width: 40 }}><input type="checkbox" aria-label="Hemmesi" checked={rc.rows.length > 0 && rc.rows.every((r: any) => r.use)} onChange={e => setRc({ ...rc, rows: rc.rows.map((r: any) => ({ ...r, use: e.target.checked })) })} /></th><th>Haryt</th><th className="num">Galan</th><th style={{ width: 110 }}>Mukdary</th><th style={{ width: 110 }}>Baha ({rc.currency})</th><th style={{ width: 110 }}>Ammara mukdar</th></tr></thead>
            <tbody>{rc.rows.map((r: any, i: number) => { const set = (p: any) => setRc({ ...rc, rows: rc.rows.map((x: any, k: number) => (k === i ? { ...x, ...p } : x)) }); return (
              <tr key={r.orderItemId}><td><input type="checkbox" checked={r.use} onChange={e => set({ use: e.target.checked })} aria-label={r.itemName} /></td><td>{r.itemName} <span className="muted">{r.unit}</span></td><td className="num">{fmt(r.remaining)}</td>
                <td><input type="number" step="any" value={r.qty} onChange={e => set({ qty: e.target.value, use: true })} /></td>
                <td><input type="number" step="any" value={r.price} onChange={e => set({ price: e.target.value, use: true })} /></td>
                <td><input type="number" step="any" value={r.warehouseQty} disabled={!!r.destWorkshopId || r.meal} placeholder={r.meal ? 'Nahar ammary' : r.destWorkshopId ? 'hemmesi ammara' : 'talap boýunça'} onChange={e => set({ warehouseQty: e.target.value })} /></td></tr>); })}</tbody></table></div>
          <p><b>Jemi: {fmt(rcTotal)} {rc.currency}</b></p>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>Faktura suratlary (birnäçesini saýlap bilersiňiz)<input type="file" accept="image/*" multiple onChange={e => setRc({ ...rc, files: Array.from(e.target.files || []) as File[] })} /></label>
          {rc.files.length > 0 && <p className="muted">{rc.files.length} surat saýlandy</p>}
          {err && <div className="error">{err}</div>}
          <div className="row end" style={{ marginTop: 10 }}><button onClick={() => setRc(null)}>Ýatyr</button><button className="primary" onClick={saveReceipt}>Ýatda sakla</button></div>
        </div></div>)}
    </div>);
}
