'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import CrudPage from '@/components/CrudPage';
import DataTable from '@/components/DataTable';
import Icon from '@/components/Icon';
import ProjectSelect from '@/components/ProjectSelect';
import { api, can, fmt, today } from '@/lib/api';
import { F_STATUS_CLASS } from '@/lib/foreign';
import { useLookups } from '@/lib/lookups';
import { Money, moneyText } from '@/lib/period';
import { Bal, usePeriodBar } from '@/lib/periodbar';
import { useFx } from '@/lib/fx';

type Tab = 'orders' | 'factories' | 'kassa';

export default function Foreign() {
  const [tab, setTab] = useState<Tab>('orders');
  useEffect(() => { const t = new URLSearchParams(window.location.search).get('tab'); if (t === 'kassa' || t === 'factories') setTab(t); }, []);
  return (
    <div>
      <div className="head"><h1>Daşary ýurt</h1></div>
      <p className="muted">Daşary ýurtdan harytlary diňe Merkezi ofis sargyt edýär. Harytlar gelenden soň sehlere ýa-da proýektlere paýlanýar. Ähli töleg daşary ýurt kassasyndan çykýar.</p>
      <div className="row" style={{ marginBottom: 8 }}>
        {([['orders', 'Sargytlar'], ['factories', 'Zawodlar (iberijiler)'], ['kassa', 'Daşary ýurt kassasy']] as [Tab, string][]).map(([k, t]) => <button key={k} className={'toggle' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{t}</button>)}</div>
      {tab === 'orders' && <Orders />}{tab === 'factories' && <Factories />}{tab === 'kassa' && <Kassa />}
    </div>);
}

function Orders() {
  const lk = useLookups(['users', 'workshops', 'projects']);
  const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState(''); const [form, setForm] = useState<any | null>(null); const [facs, setFacs] = useState<any[]>([]);
  const load = useCallback(() => { api('/foreign-orders').then(setRows).catch(e => setErr(e.message)); api('/foreign-factories').then(setFacs).catch(() => {}); }, []);
  useEffect(load, [load]);
  const list = rows || [];
  const tot = (k: string) => list.filter(o => o.status !== 'Ýatyryldy').reduce((t, o) => ({ Manat: t.Manat + o[k].Manat, USD: t.USD + o[k].USD }), { Manat: 0, USD: 0 });
  async function create() {
    setErr('');
    try { const r = await api('/foreign-orders', { method: 'POST', body: { ...form, items: form.items.filter((x: any) => x.name || x.qty || x.price) } }); window.location.href = `/foreign/${r.id}`; } catch (e: any) { setErr(e.message); }
  }
  const setLine = (i: number, k: string, v: any) => setForm({ ...form, items: form.items.map((x: any, j: number) => (j === i ? { ...x, [k]: v } : x)) });
  return (<>
    {err && <div className="error">{err}</div>}
    <div className="cards">
      <div className="card kpi"><div>Sargyt sany<div className="stat">{list.length}</div></div></div>
      <div className="card kpi"><div>Ýolda / öndürilýär<div className="stat">{list.filter(o => ['Sargyt edildi', 'Önümçilikde', 'Ýolda', 'Gümrükde'].includes(o.status)).length}</div></div></div>
      <div className="card kpi"><div>Harytlaryň bahasy<div className="stat"><Money v={tot('goods')} /></div></div></div>
      <div className="card kpi"><div>Goşmaça çykdajy (ýol, gümrük...)<div className="stat"><Money v={tot('extras')} /></div></div></div>
      <div className="card kpi"><div>Zawoda galan bergi<div className="stat"><Bal v={tot('owed')} /></div></div></div>
    </div>
    <div className="row" style={{ marginBottom: 8 }}>{can('foreign', 'add') && <button className="primary" onClick={() => setForm({ factoryId: '', date: today(), responsibleId: '', currency: 'USD', status: 'Taýýarlanýar', expectedDate: '', note: '', items: [{ name: '', unit: '', qty: '', price: '', destWorkshopId: '', projectId: '' }] })}><Icon name="plus" />Täze sargyt</button>}</div>
    {!rows ? <p className="muted">...</p> : <DataTable title="Daşary ýurt sargytlary" rows={list} dateKey="date" rowKey={o => o.id} rowClass={o => (o.status === 'Ýatyryldy' ? 'off' : '')}
      exportSummary={rs => [['Harytlar', moneyText(rs.reduce((t: any, o: any) => ({ Manat: t.Manat + o.goods.Manat, USD: t.USD + o.goods.USD }), { Manat: 0, USD: 0 }))], ['Goşmaça çykdajy', moneyText(rs.reduce((t: any, o: any) => ({ Manat: t.Manat + o.extras.Manat, USD: t.USD + o.extras.USD }), { Manat: 0, USD: 0 }))]]}
      cols={[{ key: 'code', label: 'Kod', render: o => <Link className="link" href={`/foreign/${o.id}`}>{o.code}</Link> }, { key: 'date', label: 'Sene' }, { key: 'factoryName', label: 'Zawod', text: o => `${o.factoryName}${o.country ? ' (' + o.country + ')' : ''}` }, { key: 'names', label: 'Harytlar' },
        { key: 'responsible', label: 'Jogapkär' }, { key: 'status', label: 'Ýagdaýy', render: o => <span className={'chip ' + F_STATUS_CLASS[o.status]}>{o.status}</span> },
        { key: 'goods', label: 'Harytlaryň bahasy', text: o => moneyText(o.goods), render: o => <Money v={o.goods} />, noFilter: true }, { key: 'paidGoods', label: 'Tölenen (haryt)', text: o => moneyText(o.paidGoods), render: o => <Money v={o.paidGoods} />, noFilter: true },
        { key: 'extras', label: 'Goşmaça çykdajy', text: o => moneyText(o.extras), render: o => <Money v={o.extras} />, noFilter: true }, { key: 'totalCost', label: 'Jemi bahasy', text: o => moneyText(o.totalCost), render: o => <Money v={o.totalCost} />, noFilter: true },
        { key: 'expectedDate', label: 'Garaşylýar' }, { key: 'arrivalDate', label: 'Geldi' }, { key: 'days', label: 'Gün', num: true, text: o => String(o.days) }]}
      actions={o => <Link className="btn" href={`/foreign/${o.id}`}><Icon name="next" size={14} />Aç</Link>} />}
    {form && (
      <div className="modal" onClick={() => setForm(null)}><div className="card modalbody" style={{ width: 'min(900px,100%)' }} onClick={e => e.stopPropagation()}>
        <h2>Täze daşary ýurt sargydy</h2>
        <div className="grid2">
          <label>Zawod (iberiji) *<select value={form.factoryId} onChange={e => setForm({ ...form, factoryId: e.target.value })}><option value="">—</option>{facs.map(f => <option key={f.id} value={f.id}>{f.name}{f.country ? ` (${f.country})` : ''}</option>)}</select></label>
          <label>Jogapkär adam<select value={form.responsibleId} onChange={e => setForm({ ...form, responsibleId: e.target.value })}><option value="">Özüm</option>{lk.users?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
          <label>Sargyt senesi<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></label>
          <label>Harytlaryň walýutasy<select value={form.currency} onChange={e => setForm({ ...form, currency: e.target.value })}><option>USD</option><option>Manat</option></select></label>
          <label>Gelmeli sene (çaklama)<input type="date" value={form.expectedDate} onChange={e => setForm({ ...form, expectedDate: e.target.value })} /></label>
          <label>Bellik<input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></label></div>
        <h3>Sargyt edilýän harytlar</h3>
        <div className="tablewrap"><table><thead><tr><th>Haryt</th><th>Birlik</th><th>Mukdar</th><th>Baha ({form.currency})</th><th>Niýetlenen seh</th><th>Niýetlenen proýekt</th><th /></tr></thead>
          <tbody>{form.items.map((x: any, i: number) => <tr key={i}>
            <td><input value={x.name} onChange={e => setLine(i, 'name', e.target.value)} /></td><td><input style={{ width: 70 }} value={x.unit} onChange={e => setLine(i, 'unit', e.target.value)} /></td>
            <td><input style={{ width: 90 }} type="number" step="any" value={x.qty} onChange={e => setLine(i, 'qty', e.target.value)} /></td><td><input style={{ width: 100 }} type="number" step="any" value={x.price} onChange={e => setLine(i, 'price', e.target.value)} /></td>
            <td><select value={x.destWorkshopId} onChange={e => setLine(i, 'destWorkshopId', e.target.value)}><option value="">—</option>{lk.workshops?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></td>
            <td><ProjectSelect options={lk.projects} value={x.projectId} onChange={v => setLine(i, 'projectId', v)} /></td>
            <td><button className="icon danger" onClick={() => setForm({ ...form, items: form.items.filter((_: any, j: number) => j !== i) })}><Icon name="trash" size={14} /></button></td></tr>)}</tbody></table></div>
        <button onClick={() => setForm({ ...form, items: [...form.items, { name: '', unit: '', qty: '', price: '', destWorkshopId: '', projectId: '' }] })}><Icon name="plus" size={14} />Haryt goş</button>
        {err && <div className="error">{err}</div>}
        <div className="row end"><button onClick={() => setForm(null)}>Ýatyr</button><button className="primary" onClick={create}>Sargyt döret</button></div>
      </div></div>)}
  </>);
}

function Factories() {
  return <CrudPage page="foreign" title="Zawodlar (iberijiler)" endpoint="/foreign-factories" hint="Daşary ýurtda haýsy zawoddan näme alýandygyňyzy ýazyň." fields={[
    { key: 'name', label: 'Zawodyň ady', required: true }, { key: 'country', label: 'Ýurt' }, { key: 'city', label: 'Şäher' }, { key: 'products', label: 'Haýsy önümleri alýarys' }, { key: 'contact', label: 'Habarlaşmaly adam' }, { key: 'phone', label: 'Telefon' }, { key: 'note', label: 'Bellik', type: 'textarea', hideInTable: true }]} />;
}

const newLine = (rate: number) => ({ who: '', account: 'Iş', paidAmount: '', paidCurrency: 'Manat', currency: 'USD', rate: String(rate), giver: '' });

function Kassa() {
  const pb = usePeriodBar('all'); const lk = useLookups(['users', 'workshops']); const fx = useFx();
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [form, setForm] = useState<any | null>(null); const [list, setList] = useState<any[]>([]);
  const load = useCallback(() => { api('/foreign-orders/kassa' + pb.query()).then(setD).catch(e => setErr(e.message)); api('/foreign-cash').then(setList).catch(() => {}); }, [pb.from, pb.to]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const setL = (i: number, patch: any) => setForm({ ...form, lines: form.lines.map((l: any, j: number) => (j === i ? { ...l, ...patch } : l)) });
  const credited = (l: any) => { const p = +l.paidAmount; if (!(p > 0)) return 0; if (!l.who.startsWith('u:') && !l.who.startsWith('w:')) return p; if (l.paidCurrency === l.currency) return p; const r = +l.rate; return r > 0 ? (l.paidCurrency === 'Manat' ? p / r : p * r) : 0; };
  async function save() {
    setErr('');
    try {
      const lines = form.lines.filter((l: any) => l.paidAmount).map((l: any) => ({ giverType: l.who.startsWith('u:') ? 'person' : l.who.startsWith('w:') ? 'workshop' : 'other', giverId: l.who.slice(2), account: l.account, paidAmount: +l.paidAmount, amount: +l.paidAmount, paidCurrency: l.paidCurrency, currency: l.currency, rate: +l.rate, giver: l.giver }));
      await api('/foreign-cash', { method: 'POST', body: { date: form.date, note: form.note, lines } }); setForm(null); load();
    } catch (e: any) { setErr(e.message); }
  }
  const delIn = async (id: number) => { if (!confirm('Bu pul goşulyşy pozulsynmy? Pul berijiniň kassasyna gaýdyp gelýär.')) return; try { await api('/foreign-cash/' + id, { method: 'DELETE' }); load(); } catch (e: any) { setErr(e.message); } };
  return (<>
    {pb.bar}{err && <div className="error">{err}</div>}
    {!d ? <p className="muted">...</p> : <>
      <div className="card"><div className="cards" style={{ marginBottom: 0 }}>
        {([['Başdaky galan', 'opening'], ['Goşulan pul', 'received'], ['Töleg (sarp)', 'spent'], ['Galan', 'balance']] as const).map(([t, k]) => <div key={t}><span className="muted">{t}</span><div className="stat" style={{ fontSize: 18 }}><Bal v={{ Manat: d.summary.Manat[k], USD: d.summary.USD[k] }} /></div></div>)}</div></div>
      <div className="row" style={{ margin: '8px 0' }}>{can('foreign', 'add') && <button className="primary" onClick={() => setForm({ date: today(), note: '', lines: [newLine(fx.rate)] })}><Icon name="plus" />Kassa pul goş</button>}</div>
      <DataTable title="Daşary ýurt kassasy" subtitle={`Döwür: ${pb.label}`} rows={d.ledger.map((e: any, i: number) => ({ ...e, id: i }))} dateKey="date"
        cols={[{ key: 'date', label: 'Sene' }, { key: 'text', label: 'Düşündiriş', render: r => (r.orderId ? <Link className="link" href={`/foreign/${r.orderId}`}>{r.text}</Link> : r.text) }, { key: 'amount', label: 'Mukdary', num: true, text: r => `${r.dir === 'in' ? '+' : '−'}${fmt(r.amount)} ${r.currency}`, render: r => <span className={r.dir === 'in' ? 'pos' : 'neg'}>{r.dir === 'in' ? '+' : '−'}{fmt(r.amount)} {r.currency}</span> }]} />
      {list.length > 0 && can('foreign', 'delete') && <><h3>Goşulan pullary pozmak</h3><DataTable title="Goşulan pullar" rows={list} noSearch noExport pageSize={10} dateKey="date" cols={[{ key: 'date', label: 'Sene' }, { key: 'giverName', label: 'Kim berdi', text: r => r.giverName + (r.giverType === 'person' ? ` (${r.giverAccount})` : '') }, { key: 'paid', label: 'Berlen', text: r => (r.paidAmount ? `${fmt(r.paidAmount)} ${r.paidCurrency}` : '—') }, { key: 'rate', label: 'Kurs', text: r => (r.rate ? String(r.rate) : '') }, { key: 'amount', label: 'Kassa goşuldy', num: true, text: r => `${fmt(r.amount)} ${r.currency}` }]}
        actions={r => <button className="icon danger" onClick={() => delIn(r.id)}><Icon name="trash" size={16} /></button>} /></>}</>}
    {form && (
      <div className="modal" onClick={() => setForm(null)}><div className="card modalbody" style={{ width: 'min(980px,100%)' }} onClick={e => e.stopPropagation()}>
        <h2>Daşary ýurt kassasyna pul goşmak</h2>
        <p className="muted">Birnäçe adam pul berip biler. Satyn alyjy ýa-da seh (Merkezi ofis hem) saýlanda pul awtomatik onuň kassasyndan aýrylýar we "Alnan pullar" sahypasynda görünýär. Walýuta tapawutly bolsa kursy ýazyň (1 USD = ... Manat).</p>
        <div className="grid2"><label>Sene<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></label><label>Bellik<input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></label></div>
        <div className="tablewrap"><table><thead><tr><th>Kim berdi</th><th>Hasap</th><th>Berýän mukdary</th><th>Walýuta</th><th>Kassa walýutasy</th><th>Kurs</th><th className="num">Kassa goşulýar</th><th /></tr></thead>
          <tbody>{form.lines.map((l: any, i: number) => { const isP = l.who.startsWith('u:'); const isO = !isP && !l.who.startsWith('w:'); const cross = !isO && l.paidCurrency !== l.currency; return (
            <tr key={i}>
              <td><select value={l.who} onChange={e => setL(i, { who: e.target.value })}><option value="">Başga (ýazyň)</option><optgroup label="Satyn alyjylar">{lk.users?.map(o => <option key={'u' + o.value} value={'u:' + o.value}>{o.label}</option>)}</optgroup><optgroup label="Sehler we Merkezi ofis">{lk.workshops?.map(o => <option key={'w' + o.value} value={'w:' + o.value}>{o.label}</option>)}</optgroup></select>
                {isO && <input placeholder="Ady" value={l.giver} onChange={e => setL(i, { giver: e.target.value })} />}</td>
              <td>{isP ? <select value={l.account} onChange={e => setL(i, { account: e.target.value })}><option value="Iş">Iş</option><option value="Şahsy">Şahsy</option></select> : <span className="muted">—</span>}</td>
              <td><input type="number" step="any" style={{ width: 110 }} value={l.paidAmount} onChange={e => setL(i, { paidAmount: e.target.value })} /></td>
              <td><select value={l.paidCurrency} onChange={e => setL(i, { paidCurrency: e.target.value })} disabled={isO}><option>Manat</option><option>USD</option></select></td>
              <td><select value={l.currency} onChange={e => setL(i, { currency: e.target.value, ...(isO ? { paidCurrency: e.target.value } : {}) })}><option>USD</option><option>Manat</option></select></td>
              <td>{cross ? <input type="number" step="any" style={{ width: 80 }} value={l.rate} onChange={e => setL(i, { rate: e.target.value })} /> : <span className="muted">—</span>}</td>
              <td className="num"><b>{credited(l) ? fmt(credited(l)) : ''} {l.currency}</b></td>
              <td><button className="icon danger" onClick={() => setForm({ ...form, lines: form.lines.filter((_: any, j: number) => j !== i) })}><Icon name="trash" size={14} /></button></td></tr>); })}</tbody></table></div>
        <button onClick={() => setForm({ ...form, lines: [...form.lines, newLine(fx.rate)] })}><Icon name="plus" size={14} />Ýene bir adam</button>
        {err && <div className="error">{err}</div>}
        <div className="row end"><button onClick={() => setForm(null)}>Ýatyr</button><button className="primary" onClick={save}>Ýatda sakla</button></div></div></div>)}
  </>);
}
