'use client';
import { useEffect, useMemo, useState } from 'react';
import DataTable from '@/components/DataTable';
import Icon from '@/components/Icon';
import { api, can, fmt } from '@/lib/api';
import { printReport, Report } from '@/lib/pdf';
import { downloadXlsx } from '@/lib/xlsx';

/**
 * "Standart bahalar" tab of a workshop page: the workshop's price list approved by the executives.
 * Each item: price per unit, units in one set, man-hours and materials for one set -> cost, set price, profit.
 */
const UNITS = ['m²', 'sany', 'komplekt', 'm', 'pogon m', 'kg', 't', 'm³'];
const ST: Record<string, [string, string]> = { draft: ['Garalama', 'muted'], pending: ['Tassyk garaşýar', 'warn'], approved: ['Tassyklandy', 'ok'], rejected: ['Ret edildi', 'neg'] };
const r2 = (n: number) => Math.round((n || 0) * 100) / 100;
type Mat = { name: string; unit: string; qty: any; price: any };

/** same formula as the server (price-list.controller.ts calc) */
function calc(x: any) {
  const mats = (x.materials || []).map((m: Mat) => ({ ...m, total: r2((+m.qty || 0) * (+m.price || 0)) }));
  const material = r2(mats.reduce((t: number, m: any) => t + m.total, 0));
  const labor = r2((+x.laborHours || 0) * (+x.laborRate || 0));
  const cost = r2(material + labor + (+x.otherCost || 0));
  const fx = +x.fxRate || 18.5; const usd = x.currency === 'USD';
  const setPrice = r2((+x.price || 0) * (+x.setQty || 0)); const setPriceManat = r2(usd ? setPrice * fx : setPrice); const profitManat = r2(setPriceManat - cost);
  return { mats, material, labor, cost, costPerUnit: +x.setQty ? r2(cost / +x.setQty) : 0, setPrice, setPriceManat, profitManat, profit: r2(usd ? profitManat / fx : profitManat),
    margin: setPriceManat ? Math.round((profitManat / setPriceManat) * 1000) / 10 : 0, hoursPerUnit: +x.setQty ? r2((+x.laborHours || 0) / +x.setQty) : 0 };
}
const blank = () => ({ name: '', code: '', category: '', unit: 'm²', price: '', currency: 'USD', setName: '1 komplekt', setQty: '', laborHours: '', workers: '', laborRate: '', otherCost: '', otherNote: '', fxRate: 18.5, note: '', materials: [{ name: '', unit: '', qty: '', price: '' }] as Mat[] });

export default function PriceList({ workshopId, workshopName }: { workshopId: number; workshopName: string }) {
  const P = can('contract-prices');                       // sale price and profit
  const canAdd = can('price-list', 'add'), canEdit = can('price-list', 'edit'), canDel = can('price-list', 'delete'), boss = can('price-list', 'confirm');
  const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const [f, setF] = useState<any>(null); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const [goods, setGoods] = useState<any[]>([]); const [status, setStatus] = useState('');
  const load = () => api(`/price-list?workshopId=${workshopId}`).then(setRows).catch(e => setErr(e.message));
  useEffect(() => { load(); api('/products').then(setGoods).catch(() => setGoods([])); }, [workshopId]);   // eslint-disable-line

  const shown = useMemo(() => (rows || []).filter(r => !status || r.status === status), [rows, status]);
  const c = f ? calc(f) : null;
  const readOnly = f && f.id ? !canEdit : !canAdd;
  const goodPrice = (name: string) => { const g = goods.find(x => x.name.toLowerCase() === name.trim().toLowerCase()); if (!g) return null; return g.avgPrice?.Manat || (g.avgPrice?.USD ? r2(g.avgPrice.USD * (+f?.fxRate || 18.5)) : null); };

  function open(r?: any) { setMsg(''); setF(r ? { ...r, materials: [...(r.materials || []).map((m: any) => ({ ...m })), { name: '', unit: '', qty: '', price: '' }] } : blank()); }
  const setM = (i: number, k: keyof Mat, v: any) => setF((o: any) => {
    const ms = o.materials.map((m: Mat, j: number) => (j === i ? { ...m, [k]: v } : m));
    if (k === 'name') { const g = goods.find(x => x.name.toLowerCase() === String(v).trim().toLowerCase()); if (g) { if (!ms[i].unit) ms[i].unit = g.unit || ''; if (!ms[i].price) ms[i].price = goodPrice(v) ?? ''; } }
    if (ms[ms.length - 1].name) ms.push({ name: '', unit: '', qty: '', price: '' });
    return { ...o, materials: ms };
  });
  async function save(submit?: boolean) {
    setBusy(true); setMsg('');
    try {
      const body = { ...f, workshopId, submit, materials: f.materials.filter((m: Mat) => m.name && +m.qty > 0) };
      for (const k of ['id', 'approved', 'history', 'mats', 'status']) delete body[k];
      const x = f.id ? await api(`/price-list/${f.id}`, { method: 'PUT', body }) : await api('/price-list', { method: 'POST', body });
      await load(); open(x); setMsg(x.status === 'pending' ? 'Ýatda saklandy, ýolbaşçylaryň tassyklamagyna garaşýar.' : 'Ýatda saklandy.');
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }
  async function act(a: 'submit' | 'approve' | 'reject') {
    let note: string | null = '';
    if (a === 'reject') { note = window.prompt('Ret etmegiň sebäbi:'); if (!note) return; }
    if (a === 'approve') note = window.prompt('Bellik (hökman däl):', '') ?? '';
    setBusy(true); setMsg('');
    try { const x = await api(`/price-list/${f.id}/${a}`, { method: 'POST', body: { note } }); await load(); open(x); setMsg(a === 'approve' ? 'Tassyklandy.' : a === 'reject' ? 'Ret edildi.' : 'Tassyklamaga iberildi.'); }
    catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }
  async function del() { if (!window.confirm(`«${f.name}» pozulsynmy?`)) return; await api(`/price-list/${f.id}`, { method: 'DELETE' }); setF(null); load(); }

  // ---- exports
  const priceTxt = (r: any) => `${fmt(r.price)} ${r.currency === 'USD' ? '$' : 'TMT'} / ${r.unit}`;
  function listReport(rs: any[]): Report {
    return {
      title: `${workshopName}: standart bahalar`, subtitle: `${rs.length} haryt · özüne düşýän gymmat Manatda`, sheetName: 'Standart bahalar',
      head: ['Kod', 'Ady', 'Baha', ...(P ? ['Komplekt bahasy'] : []), '1 komplekt', 'Iş sagady', 'Material (TMT)', 'Zähmet (TMT)', 'Özüne düşýän (TMT)', ...(P ? ['Peýda (TMT)', 'Peýda %'] : []), 'Ýagdaýy'],
      numCols: P ? [3, 5, 6, 7, 8, 9, 10] : [4, 5, 6, 7],
      rows: rs.map(r => [r.code || '', r.name, P ? priceTxt(r) : `— / ${r.unit}`, ...(P ? [`${fmt(r.setPrice)} ${r.currency === 'USD' ? '$' : 'TMT'}`] : []), `${fmt(r.setQty)} ${r.unit}`, fmt(r.laborHours), fmt(r.material), fmt(r.labor), fmt(r.cost),
        ...(P ? [fmt(r.profitManat), fmt(r.margin)] : []), ST[r.status]?.[0] || r.status]),
    };
  }
  function itemReport(r: any): Report {
    const k = calc(r);
    return {
      title: `${workshopName}: ${r.name}`, subtitle: `${r.setName || '1 komplekt'} = ${fmt(r.setQty)} ${r.unit} · ${ST[r.status]?.[0] || ''}${r.approvedAt ? ` · tassyklanan ${r.approvedAt} (${r.approvedByName})` : ''}`, sheetName: 'Hasap',
      summary: [...(P ? [['Baha', priceTxt(r)], ['Komplekt bahasy', `${fmt(k.setPrice)} ${r.currency === 'USD' ? '$' : 'TMT'}`]] as [string, string][] : []),
        ['Iş sagady / komplekt', `${fmt(r.laborHours)} sag${r.workers ? ` (${fmt(r.workers)} adam)` : ''}`], ['Material', `${fmt(k.material)} TMT`], ['Zähmet', `${fmt(k.labor)} TMT`], ['Beýleki', `${fmt(r.otherCost)} TMT`],
        ['Özüne düşýän', `${fmt(k.cost)} TMT (${fmt(k.costPerUnit)} / ${r.unit})`], ...(P ? [['Peýda', `${fmt(k.profitManat)} TMT (${fmt(k.margin)}%)`]] as [string, string][] : [])],
      head: ['Material', 'Birlik', 'Mukdary', 'Bahasy (TMT)', 'Jemi (TMT)'], numCols: [2, 3, 4],
      rows: [...k.mats.map((m: any) => [m.name, m.unit, fmt(m.qty), fmt(m.price), fmt(m.total)]), ['JEMI', '', '', '', fmt(k.material)]],
      sections: [{ title: 'Zähmet', head: ['Iş sagady', 'Sagat bahasy (TMT)', 'Jemi (TMT)'], numCols: [0, 1, 2], rows: [[fmt(r.laborHours), fmt(r.laborRate), fmt(k.labor)]], sheet: 'Zähmet' }],
    };
  }

  if (err && !rows) return <div className="error">{err}</div>;
  return (
    <div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        {canAdd && <button className="primary" onClick={() => open()}><Icon name="plus" size={16} />Täze standart baha</button>}
        <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Ýagdaýy" style={{ width: 200 }}><option value="">Ähli ýagdaýlar</option>{Object.entries(ST).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select>
        {rows && <><button onClick={() => printReport(listReport(shown))}><Icon name="file" size={16} />PDF</button><button onClick={() => downloadXlsx(listReport(shown), `${workshopName} standart bahalar.xlsx`)}><Icon name="file" size={16} />Excel</button></>}
        {rows && boss && rows.some(r => r.status === 'pending') && <span className="pwarn"><b>{rows.filter(r => r.status === 'pending').length}</b> baha tassyklamagyňyza garaşýar</span>}
      </div>
      {!rows ? <p className="muted">...</p> :
        <DataTable title={`${workshopName}: standart bahalar`} rows={shown} rowKey={(r: any) => r.id} actions={(r: any) => <button onClick={() => open(r)}>{(canEdit || boss) ? 'Aç / üýtget' : 'Aç'}</button>}
          cols={[
            { key: 'code', label: 'Kod' },
            { key: 'name', label: 'Ady', render: (r: any) => <><b>{r.name}</b>{r.category && <div className="muted small">{r.category}</div>}</> },
            ...(P ? [{ key: 'price', label: 'Baha', num: true, text: (r: any) => priceTxt(r), render: (r: any) => <>{priceTxt(r)}{r.changed && r.approved && <div className="muted small">tassyklanan: {fmt(r.approved.price)}</div>}</> }] : []),
            { key: 'setQty', label: '1 komplekt', num: true, text: (r: any) => `${fmt(r.setQty)} ${r.unit}` },
            { key: 'laborHours', label: 'Iş sagady', num: true },
            { key: 'material', label: 'Material (TMT)', num: true },
            { key: 'labor', label: 'Zähmet (TMT)', num: true },
            { key: 'cost', label: 'Özüne düşýän (TMT)', num: true },
            ...(P ? [{ key: 'setPriceManat', label: 'Komplekt bahasy (TMT)', num: true }, { key: 'profitManat', label: 'Peýda (TMT)', num: true, render: (r: any) => <span className={r.profitManat < 0 ? 'neg' : ''}>{fmt(r.profitManat)} <span className="muted small">({fmt(r.margin)}%)</span></span> }] : []),
            { key: 'status', label: 'Ýagdaýy', text: (r: any) => ST[r.status]?.[0] || r.status, render: (r: any) => <span className={'pbadge ' + (ST[r.status]?.[1] || '')}>{ST[r.status]?.[0] || r.status}{r.changed ? ' (üýtgedildi)' : ''}</span> },
          ] as any} />}
      <p className="muted small">Baha diňe ýolbaşçylar tassyklandan soň güýje girýär. Tassyklanan bahany üýtgetseňiz, täzeden tassyklanýança öňki tassyklanan baha hereket edýär. Özüne düşýän gymmat Manatda; $ bahasy kurs bilen geçirilýär.</p>

      {f && c && <div className="modal" onClick={() => setF(null)}><div className="card modalbody" style={{ width: 'min(980px,100%)' }} onClick={e => e.stopPropagation()}>
        <div className="head"><h2 style={{ margin: 0 }}>{f.id ? f.name : 'Täze standart baha'} {f.id && <span className={'pbadge ' + (ST[f.status]?.[1] || '')}>{ST[f.status]?.[0]}</span>}</h2>
          <div className="row">{f.id && <><button onClick={() => printReport(itemReport(f))}><Icon name="file" size={16} />PDF</button><button onClick={() => downloadXlsx(itemReport(f), `${f.name}.xlsx`)}><Icon name="file" size={16} />Excel</button></>}<button onClick={() => setF(null)}>Ýap</button></div></div>
        {f.changed && f.approved && <div className="pwarn" style={{ margin: '8px 0' }}>Üýtgetme tassyk garaşýar. Häzir hereket edýän tassyklanan baha: {P ? <b>{fmt(f.approved.price)} {f.approved.currency === 'USD' ? '$' : 'TMT'} / {f.approved.unit}, </b> : null}özüne düşýän <b>{fmt(f.approved.cost)} TMT</b>, {fmt(f.approved.laborHours)} sagat.</div>}
        <fieldset disabled={readOnly || busy} style={{ border: 0, padding: 0, margin: 0 }}>
          <div className="grid2" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            <label className="full" style={{ gridColumn: 'span 2' }}>Ady *<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Ýangyna çydamly metal gapy, 2 ganatly" /></label>
            <label>Kod<input value={f.code || ''} onChange={e => setF({ ...f, code: e.target.value })} placeholder="GP-02" /></label>
            <label>Kategoriýa<input value={f.category || ''} onChange={e => setF({ ...f, category: e.target.value })} placeholder="Gapylar" /></label>
            {P && <label>Baha (1 birlik) *<input type="number" step="0.01" value={f.price ?? ''} onChange={e => setF({ ...f, price: e.target.value })} /></label>}
            {P && <label>Pul birligi<select value={f.currency} onChange={e => setF({ ...f, currency: e.target.value })}><option value="USD">USD ($)</option><option value="Manat">Manat</option></select></label>}
            <label>Birlik<select value={f.unit} onChange={e => setF({ ...f, unit: e.target.value })}>{UNITS.map(u => <option key={u}>{u}</option>)}</select></label>
            <label>1 USD = ? Manat<input type="number" step="0.01" value={f.fxRate ?? ''} onChange={e => setF({ ...f, fxRate: e.target.value })} /></label>
            <label>Komplektiň ady<input value={f.setName || ''} onChange={e => setF({ ...f, setName: e.target.value })} placeholder="1 gapy (2100×1800)" /></label>
            <label>1 komplektde ({f.unit}) *<input type="number" step="0.01" value={f.setQty ?? ''} onChange={e => setF({ ...f, setQty: e.target.value })} placeholder="3.78" /></label>
            <label>Iş sagady / komplekt<input type="number" step="0.1" value={f.laborHours ?? ''} onChange={e => setF({ ...f, laborHours: e.target.value })} placeholder="adam-sagat" /></label>
            <label>Işgär sany<input type="number" value={f.workers ?? ''} onChange={e => setF({ ...f, workers: e.target.value })} /></label>
            <label>1 sagat zähmet (TMT)<input type="number" step="0.01" value={f.laborRate ?? ''} onChange={e => setF({ ...f, laborRate: e.target.value })} /></label>
            <label>Beýleki çykdajy / komplekt (TMT)<input type="number" step="0.01" value={f.otherCost ?? ''} onChange={e => setF({ ...f, otherCost: e.target.value })} /></label>
            <label style={{ gridColumn: 'span 2' }}>Beýleki çykdajy näme?<input value={f.otherNote || ''} onChange={e => setF({ ...f, otherNote: e.target.value })} placeholder="tok, gaz, gaplamak, eltip bermek" /></label>
          </div>
          <h3>Materiallar (1 komplekt üçin, bahasy Manatda)</h3>
          <datalist id="pl-goods">{goods.map(g => <option key={g.key} value={g.name} />)}</datalist>
          <table className="ptbl"><thead><tr><th>Material</th><th style={{ width: 90 }}>Birlik</th><th className="num" style={{ width: 110 }}>Mukdary</th><th className="num" style={{ width: 120 }}>Bahasy (TMT)</th><th className="num" style={{ width: 120 }}>Jemi (TMT)</th><th style={{ width: 36 }}></th></tr></thead>
            <tbody>{f.materials.map((m: Mat, i: number) => {
              const avg = m.name ? goodPrice(m.name) : null;
              return <tr key={i}>
                <td><input list="pl-goods" value={m.name} onChange={e => setM(i, 'name', e.target.value)} placeholder={i === f.materials.length - 1 ? 'material goşmak...' : ''} />{avg != null && +m.price !== avg && <div className="muted small">ortaça alyş bahasy: <a className="link" onClick={() => setM(i, 'price', avg)}>{fmt(avg)} TMT</a></div>}</td>
                <td><input value={m.unit} onChange={e => setM(i, 'unit', e.target.value)} /></td>
                <td><input type="number" step="0.001" value={m.qty} onChange={e => setM(i, 'qty', e.target.value)} style={{ textAlign: 'right' }} /></td>
                <td><input type="number" step="0.01" value={m.price} onChange={e => setM(i, 'price', e.target.value)} style={{ textAlign: 'right' }} /></td>
                <td className="num">{fmt(r2((+m.qty || 0) * (+m.price || 0)))}</td>
                <td>{m.name && <button className="linkbtn" title="Aýyr" onClick={() => setF({ ...f, materials: f.materials.filter((_: any, j: number) => j !== i) })}>✕</button>}</td></tr>;
            })}</tbody></table>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>Bellik<textarea rows={2} value={f.note || ''} onChange={e => setF({ ...f, note: e.target.value })} /></label>
        </fieldset>

        <div className="cards" style={{ marginTop: 12 }}>
          <div className="card kpi"><div>Material<div className="stat">{fmt(c.material)} TMT</div></div></div>
          <div className="card kpi"><div>Zähmet ({fmt(+f.laborHours || 0)} sag)<div className="stat">{fmt(c.labor)} TMT</div></div></div>
          <div className="card kpi"><div>Özüne düşýän / komplekt<div className="stat">{fmt(c.cost)} TMT</div><span className="muted small">{fmt(c.costPerUnit)} TMT / {f.unit} · {fmt(c.hoursPerUnit)} sag / {f.unit}</span></div></div>
          {P && <div className="card kpi"><div>Komplekt bahasy<div className="stat">{fmt(c.setPrice)} {f.currency === 'USD' ? '$' : 'TMT'}</div>{f.currency === 'USD' && <span className="muted small">= {fmt(c.setPriceManat)} TMT</span>}</div></div>}
          {P && <div className="card kpi"><div>Peýda / komplekt<div className={'stat ' + (c.profitManat < 0 ? 'neg' : '')}>{fmt(c.profitManat)} TMT</div><span className="muted small">{fmt(c.margin)}%</span></div></div>}
        </div>

        {msg && <div className={/saklandy|Tassyklandy|iberildi|Ret edildi/.test(msg) ? 'muted' : 'error'} style={{ margin: '8px 0' }}>{msg}</div>}
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div className="row" style={{ gap: 8 }}>
            {!readOnly && <button className="primary" disabled={busy} onClick={() => save()}>Ýatda sakla</button>}
            {!readOnly && f.status !== 'pending' && f.status !== 'approved' && <button disabled={busy} onClick={() => save(true)}>Ýatda sakla we tassyklamaga iber</button>}
            {boss && f.id && f.status === 'pending' && <><button className="primary" disabled={busy} onClick={() => act('approve')}>✔ Tassykla</button><button disabled={busy} onClick={() => act('reject')}>✕ Ret et</button></>}
            {boss && f.id && (f.status === 'draft' || f.status === 'rejected') && <button disabled={busy} onClick={() => act('approve')}>✔ Göni tassykla</button>}
          </div>
          {canDel && f.id && <button className="danger" onClick={del}>Poz</button>}
        </div>
        {f.id && f.history?.length > 0 && <><h3>Taryhy</h3><table className="ptbl"><tbody>{[...f.history].reverse().map((h: any, i: number) => <tr key={i}><td className="muted" style={{ width: 140 }}>{h.at}</td><td>{h.byName}</td><td>{h.action}{h.note ? `: ${h.note}` : ''}</td>{P && <td className="num">{h.price != null ? fmt(h.price) : ''}</td>}</tr>)}</tbody></table></>}
      </div></div>}
    </div>);
}
