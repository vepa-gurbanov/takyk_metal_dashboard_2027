'use client';
import { useEffect, useState } from 'react';
import { api, can, fmt, getUser } from '@/lib/api';
import Icon from '@/components/Icon';
import { useLookups } from '@/lib/lookups';
import DataTable, { Col } from '@/components/DataTable';

import ProjectSelect from '@/components/ProjectSelect';
export default function Warehouse() {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [pull, setPull] = useState<any | null>(null);
  const lk = useLookups(['workshops', 'projects']);
  const [issues, setIssues] = useState<any[]>([]);
  const load = () => { api('/reports/warehouse').then(setD).catch(e => setErr(e.message)); api('/issues').then(setIssues).catch(e => setErr(e.message)); };
  const nameOf = (list: string, id: number) => lk[list]?.find(o => o.value === id)?.label || '';
  async function undo(id: number) { if (!confirm('Pozmalymy?')) return; try { await api(`/issues/${id}`, { method: 'DELETE' }); load(); } catch (e: any) { setErr(e.message); } }
  useEffect(() => { load(); }, []);
  async function doPull() {
    setErr('');
    const own = !!pull.src && pull.src === pull.ws;
    try {
      if (own) {
        if (!pull.projectId) throw new Error('Öz ammaryňyzdan almak üçin proýekti saýlaň');
        await api('/issues', { method: 'POST', body: { workshopId: +pull.src, itemId: pull.item.id, qty: +pull.qty, projectId: +pull.projectId } });
      } else await api('/purchases', { method: 'POST', body: { itemId: pull.item.id, sourceWorkshopId: +pull.src, workshopId: +pull.ws, qty: +pull.qty, warehouseQty: pull.wq ? +pull.wq : null, projectId: pull.projectId ? +pull.projectId : null, buyerId: getUser()?.id } });
      setPull(null); load();
    } catch (e: any) { setErr(e.message); }
  }
  const wsCols: Col[] = (d?.workshops || []).map((x: any) => ({ key: 'w' + x.id, label: x.name, num: true, noFilter: false,
    text: (i: any) => fmt(i.perWorkshop[x.id]), render: (i: any) => <span className={i.perWorkshop[x.id] < 0 ? 'neg' : i.perWorkshop[x.id] > 0 ? 'pos' : ''}>{fmt(i.perWorkshop[x.id])}</span> }));
  const cols: Col[] = [
    { key: 'code', label: 'Kod', render: (i: any) => <b>{i.code}</b> }, { key: 'name', label: 'Haryt' }, { key: 'unit', label: 'Ölçeg' }, { key: 'currency', label: 'Walýuta' },
    { key: 'avg', label: 'Orta baha', num: true }, ...wsCols, { key: 'totalQty', label: 'Jemi', num: true, render: (i: any) => <b>{fmt(i.totalQty)}</b> }, { key: 'totalValue', label: 'Bahasy', num: true }];
  return (
    <div>
      <div className="head"><h1>Ammar (jemi)</h1></div>
      <p className="muted">Ähli sehleriň ammary. 'Almak': başga sehden almak ýa-da öz ammaryňyzdan proýekte bermek. Gutaran harytlar işjeň däl. «Seh» filtri: şol sehiň ammarynda bar harytlary görkezýär.</p>
      {err && <div className="error">{err}</div>}
      <DataTable title="Ammar (jemi)" rows={d?.items || []} cols={cols} rowClass={(i: any) => (i.totalQty <= 0 ? 'off' : '')}
        wsMatch={(i: any, wid: number) => (i.perWorkshop[wid] || 0) > 0}
        actions={(i: any) => (can('warehouse', 'add') || can('purchases', 'add')) && <button className="primary" disabled={i.totalQty <= 0} onClick={() => { setErr(''); setPull({ item: i, ws: '', src: '', qty: '', wq: '', projectId: '' }); }}>{i.totalQty <= 0 ? 'Gutardy' : 'Almak'}</button>}
        empty="Ammarda haryt ýok. Haryt ammara ilkinji satyn alyş bilen girýär." />
      <details className="card history"><summary>Ammardan berlenleriň taryhy ({issues.length})</summary>
        <DataTable title="Ammardan berlenleriň taryhy" rows={issues} dateKey="date" wsKey="workshopId"
          cols={[{ key: 'date', label: 'Sene' }, { key: 'itemCode', label: 'Kod' }, { key: 'itemName', label: 'Haryt' },
            { key: 'workshopId', label: 'Berýän seh', text: (s: any) => nameOf('workshops', s.workshopId) },
            { key: 'to', label: 'Nirä', text: (s: any) => (s.projectId ? nameOf('projects', s.projectId) : nameOf('workshops', s.toWorkshopId)) },
            { key: 'qty', label: 'Mukdary', num: true }, { key: 'total', label: 'Jemi', num: true, text: (s: any) => `${fmt(s.total)} ${s.currency}` }]}
          actions={(s: any) => can('warehouse', 'delete') && <button className="icon danger" title="Poz" onClick={() => undo(s.id)}><Icon name="trash" size={16} /></button>} />
      </details>
      {pull && (
        <div className="modal" onClick={() => setPull(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
          <h2>Almak: {pull.item.code} {pull.item.name}</h2>
          <div className="grid2">
            <label>Kim alýar (seh)<select value={pull.ws} onChange={e => setPull({ ...pull, ws: e.target.value })}><option value="">—</option>{lk.workshops?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
            <label>Kimden (seh)<select value={pull.src} onChange={e => setPull({ ...pull, src: e.target.value })}><option value="">—</option>{d.workshops.filter((w: any) => pull.item.perWorkshop[w.id] > 0).map((w: any) => <option key={w.id} value={w.id}>{w.name} ({fmt(pull.item.perWorkshop[w.id])})</option>)}</select></label>
            <label>Mukdary<input type="number" value={pull.qty} onChange={e => setPull({ ...pull, qty: e.target.value })} /></label>
            <label>Proýekt / Sargyt<ProjectSelect options={lk.projects} value={pull.projectId} onChange={v => setPull({ ...pull, projectId: v })} /></label>
            <label>Ammara mukdar (galanyny proýekte)<input type="number" value={pull.wq} onChange={e => setPull({ ...pull, wq: e.target.value })} /></label>
          </div>
          <p className="muted">Baha: orta alyş bahasy ({fmt(pull.item.avg)} {pull.item.currency}). Hasaplaşyk 'Hasabatlar' sahypasynda.</p>
          {err && <div className="error">{err}</div>}
          <div className="row end"><button onClick={() => setPull(null)}>Ýatyr</button><button className="primary" onClick={doPull}>Almak</button></div>
        </div></div>)}
    </div>);
}
