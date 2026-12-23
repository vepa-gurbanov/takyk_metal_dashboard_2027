'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import Icon from '@/components/Icon';

const PAGES: [string, string][] = [['dashboard', 'Dolandyryş paneli'], ['orders', 'Talaplar (sargytlar): tassyklamak = Boss'], ['purchases', 'Satyn alyşlar (alnanlar)'], ['money-requests', 'Alnan pullar'], ['warehouse', 'Ammar (jemi)'], ['workshop-payments', 'Seh tölegleri'], ['suppliers', 'Üpjünçiler'], ['supplier-payments', 'Üpjünçi tölegleri'], ['projects', 'Proýektler'], ['clients', 'Müşderiler'], ['client-payments', 'Müşderi tölegleri'], ['assets', 'Esbaplar'], ['reports', 'Hasabatlar (sehler we hasaplaşyk)'], ['employees', 'Işgärler we aýlyklar'], ['cashboxes', 'Kassalar (adamlar, sehler): Tassyklamak = hemmesini görmek'], ['expenses', 'Goşmaçalar we hyzmatlar'], ['foreign', 'Daşary ýurt (sargytlar, kassa)'], ['products', 'Harytlar (statistika)'], ['meals', 'Nahar (menýu, adam sany, çykdajy)'], ['contract-prices', 'Ylalaşyk bahalary: proýekt bahasy, müşderi tölegleri, peýda (diňe «Görmek»)'], ['workshops', 'Sehler (sahypalary, statistika) (diňe «Görmek»)'], ['price-list', 'Standart bahalar (sehler): Tassyklamak = ýolbaşçy tassygy']];
const ACTIONS: [string, string][] = [['view', 'Görmek'], ['add', 'Goşmak'], ['edit', 'Üýtgetmek'], ['delete', 'Pozmak'], ['confirm', 'Tassyklamak ✔']];
const CONFIRMABLE = ['purchases', 'money-requests', 'orders', 'cashboxes'];

export default function Roles() {
  const [roles, setRoles] = useState<any[]>([]); const [sel, setSel] = useState<any>(null);
  const [name, setName] = useState(''); const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [ws, setWs] = useState<any[]>([]);
  useEffect(() => { api('/workshops').then(setWs).catch(() => {}); }, []);
  const load = (id?: number) => api('/roles').then(r => { setRoles(r); setSel(r.find((x: any) => x.id === id) || r[0]); }).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  async function run(f: () => Promise<any>, done: string) { setErr(''); setMsg(''); try { const r = await f(); await load(r?.id); setMsg(done); } catch (e: any) { setErr(e.message); } }
  function toggle(page: string, a: string) {
    let list: string[] = sel.perms[page] || [];
    list = list.includes(a) ? list.filter(x => x !== a) : [...list, a];
    // every action needs "view"
    if (a === 'view' && !list.includes('view')) list = [];
    else if (list.length && !list.includes('view')) list = [...list, 'view'];
    setSel({ ...sel, perms: { ...sel.perms, [page]: list } }); setMsg('');
  }
  const locked = sel?.key === 'admin';
  return (
    <div>
      <div className="head"><h1>Rol we rugsatlar</h1><div className="row">
        <input placeholder="Täze roluň ady" value={name} onChange={e => setName(e.target.value)} />
        <button className="primary" disabled={!name.trim()} onClick={() => run(async () => { const r = await api('/roles', { method: 'POST', body: { name, perms: {} } }); setName(''); return r; }, 'Rol döredildi')}><Icon name="plus" />Rol goş</button></div></div>
      {err && <div className="error">{err}</div>}
      <div className="filters">{roles.map(r => <button key={r.id} className={'toggle' + (sel?.id === r.id ? ' on' : '')} onClick={() => { setSel(r); setMsg(''); setErr(''); }}><Icon name="shield" size={16} />{r.name}{r.workshopId ? ' 🏭' : ''}</button>)}</div>
      {sel && <>
        <div className="card row" style={{ flexWrap: 'wrap' }}><label className="row" style={{ gap: 6 }}>Roluň ady<input value={sel.name} disabled={locked} onChange={e => setSel({ ...sel, name: e.target.value })} /></label>
          <label className="row" style={{ gap: 6 }}>Seh (görýän maglumatlary)<select value={sel.workshopId || ''} disabled={locked} onChange={e => setSel({ ...sel, workshopId: e.target.value ? +e.target.value : null })}><option value="">Hemme sehler (çäklendirilmeýär)</option>{ws.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
          <span className="muted">Seh saýlansa, bu roly bolan adam diňe şol sehiň (we beýleki seh rollarynyň sehleriniň) işgärlerini, satyn alyşlaryny, talaplaryny, kassasyny we statistikasyny görýär. Bir adama birnäçe rol berip bolýar (Ulanyjylar).</span></div>
        <div className="card tablewrap"><table className="perm">
          <thead><tr><th>Sahypa</th>{ACTIONS.map(([k, t]) => <th key={k}>{t}</th>)}</tr></thead>
          <tbody>{PAGES.map(([p, label]) => (
            <tr key={p}><td>{label}</td>{ACTIONS.map(([a, t]) => (
              <td key={a}>{a === 'confirm' && !CONFIRMABLE.includes(p) ? '' : <input type="checkbox" aria-label={`${label}: ${t}`} disabled={locked} checked={locked || !!sel.perms[p]?.includes(a)} onChange={() => toggle(p, a)} />}</td>))}</tr>))}</tbody></table></div>
        <div className="row end">
          {msg && <span className="pos">{msg}</span>}
          {locked ? <span className="muted">Administratoryň ähli rugsatlary bar, üýtgedilmeýär.</span> : <>
            <button className="danger" onClick={() => confirm('Roly pozmalymy?') && run(() => api(`/roles/${sel.id}`, { method: 'DELETE' }), 'Rol pozuldy')}>Roly poz</button>
            <button className="primary" onClick={() => run(() => api(`/roles/${sel.id}`, { method: 'PUT', body: sel }), 'Ýatda saklandy')}>Ýatda sakla</button></>}
        </div>
      </>}
    </div>);
}
