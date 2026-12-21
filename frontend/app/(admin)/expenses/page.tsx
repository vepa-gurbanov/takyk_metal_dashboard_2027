'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import DataTable from '@/components/DataTable';
import Icon from '@/components/Icon';
import ProjectSelect from '@/components/ProjectSelect';
import { api, can, fmt, MONTHS, today } from '@/lib/api';
import { useLookups } from '@/lib/lookups';
import { Money, moneyText } from '@/lib/period';

const GOSMACA = ['Arenda', 'Goşmaça arenda', 'Gaz', 'Tok (elektrik)', 'Suw', 'Internet / telefon', 'Barlag (tekshiriş)', 'Salgyt / ygtyýarnama', 'Howpsuzlyk', 'Arassaçylyk', 'Başga goşmaça'];
const HYZMAT = ['Enjama bejergi', 'Abatlaýyş', 'Ulag hyzmaty', 'Daşary hünärmen hyzmaty', 'Başga hyzmat'];
const month = (r: any) => r.forMonth || String(r.date).slice(0, 7);
const blank = () => ({ date: today(), forMonth: '', workshopId: '', kind: 'Goşmaça', category: GOSMACA[0], title: '', amount: '', currency: 'Manat', projectId: '', paidById: '', payAccount: 'Iş', note: '' });

export default function Expenses() {
  const lk = useLookups(['workshops', 'projects', 'users']);
  const [rows, setRows] = useState<any[]>([]); const [err, setErr] = useState(''); const [form, setForm] = useState<any | null>(null); const [tab, setTab] = useState<'list' | 'months'>('list');
  const [year, setYear] = useState(+today().slice(0, 4)); const [ws, setWs] = useState(''); const [kind, setKind] = useState(''); const [cur, setCur] = useState<'Manat' | 'USD'>('Manat');
  const load = useCallback(() => { api('/expenses').then((r: any[]) => setRows(r.filter(x => x.kind !== 'Nahar'))).catch(e => setErr(e.message)); }, []);
  useEffect(load, [load]);
  const name = (k: string, id: any) => lk[k]?.find(o => String(o.value) === String(id))?.label || '';
  const data = useMemo(() => rows.map(r => ({ ...r, monthKey: month(r), workshopName: name('workshops', r.workshopId), projectName: name('projects', r.projectId), paidBy: name('users', r.paidById) })), [rows, lk]);   // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setErr('');
    try { const b = { ...form, forMonth: form.forMonth || null }; await api(form.id ? `/expenses/${form.id}` : '/expenses', { method: form.id ? 'PUT' : 'POST', body: b }); setForm(null); load(); } catch (e: any) { setErr(e.message); }
  }
  async function del(r: any) { if (!confirm('Pozmalymy?')) return; try { await api(`/expenses/${r.id}`, { method: 'DELETE' }); load(); } catch (e: any) { setErr(e.message); } }

  // monthly table: category x 12 months for the chosen year (and workshop / kind)
  const pivot = useMemo(() => {
    const f = data.filter(r => r.monthKey.startsWith(String(year)) && r.currency === cur && (!ws || String(r.workshopId) === ws) && (!kind || r.kind === kind));
    const cats = [...new Set(f.map(r => r.category))].sort(); const cell: Record<string, number[]> = {};
    for (const c of cats) cell[c] = Array(12).fill(0);
    for (const r of f) cell[r.category][+r.monthKey.slice(5) - 1] += r.amount;
    const tot = Array(12).fill(0); for (const c of cats) cell[c].forEach((v, i) => (tot[i] += v));
    return { cats, cell, tot };
  }, [data, year, ws, kind, cur]);
  const sum = (rs: any[], k?: string) => rs.filter(r => !k || r.kind === k).reduce((t, r) => ({ ...t, [r.currency]: (t as any)[r.currency] + r.amount }), { Manat: 0, USD: 0 });
  const k = form?.kind;
  return (
    <div>
      <div className="head"><h1>Goşmaçalar we hyzmatlar</h1>{can('expenses', 'add') && <button className="primary" onClick={() => setForm(blank())}><Icon name="plus" />Täze</button>}</div>
      <p className="muted"><b>Goşmaça</b> — sehiň her aýlyk çykdajysy (arenda, gaz, tok, barlag...): aýlyk çykdajy hökmünde hasaplanýar we seh kassasyndan aýrylýar. <b>Hyzmat</b> — enjama bejergi, abatlaýyş we ş.m.: göni proýekte çykaryp bolýar (proýektiň çykdajysyna goşulýar). <b>Nahar</b> çykdajylary (azyk önümleri) «Nahar» sahypasynda ýazylýar.</p>
      {err && <div className="error">{err}</div>}
      <div className="cards">
        <div className="card kpi"><div>Jemi (ähli ýazgylar)<div className="stat"><Money v={sum(data)} /></div></div></div>
        <div className="card kpi"><div>Goşmaçalar<div className="stat"><Money v={sum(data, 'Goşmaça')} /></div></div></div>
        <div className="card kpi"><div>Hyzmatlar<div className="stat"><Money v={sum(data, 'Hyzmat')} /></div></div></div>
      </div>
      <div className="row" style={{ marginBottom: 8 }}>
        <button className={'toggle' + (tab === 'list' ? ' on' : '')} onClick={() => setTab('list')}>Ýazgylar</button><button className={'toggle' + (tab === 'months' ? ' on' : '')} onClick={() => setTab('months')}>Aý boýunça (aýlyk çykdajy)</button></div>
      {tab === 'list' && <DataTable title="Goşmaçalar we hyzmatlar" rows={data} wsKey="workshopId" dateKey="date" rowKey={r => r.id} exportSummary={rs => [['Jemi', moneyText(sum(rs))]]}
        cols={[{ key: 'date', label: 'Sene' }, { key: 'monthKey', label: 'Haýsy aý' }, { key: 'workshopName', label: 'Seh' }, { key: 'kind', label: 'Görnüşi' }, { key: 'category', label: 'Çykdajy' }, { key: 'title', label: 'Düşündiriş' },
          { key: 'amount', label: 'Mukdary', num: true, text: r => `${fmt(r.amount)} ${r.currency}` }, { key: 'projectName', label: 'Proýekt' }, { key: 'paidBy', label: 'Kim töledi', text: r => (r.paidBy ? `${r.paidBy} (${r.payAccount})` : 'Seh kassasy') }]}
        actions={r => (<>{can('expenses', 'edit') && <button className="icon" onClick={() => setForm({ ...blank(), ...Object.fromEntries(Object.entries(r).map(([a, v]) => [a, v ?? ''])) })}><Icon name="edit" size={16} /></button>}
          {can('expenses', 'delete') && <button className="icon danger" onClick={() => del(r)}><Icon name="trash" size={16} /></button>}</>)} />}
      {tab === 'months' && <>
        <div className="filters"><input type="number" value={year} onChange={e => +e.target.value > 2000 && setYear(+e.target.value)} style={{ width: 100 }} />
          <select value={ws} onChange={e => setWs(e.target.value)}><option value="">Ähli sehler</option>{lk.workshops?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
          <select value={kind} onChange={e => setKind(e.target.value)}><option value="">Goşmaça + hyzmat</option><option>Goşmaça</option><option>Hyzmat</option></select>
          <select value={cur} onChange={e => setCur(e.target.value as any)}><option>Manat</option><option>USD</option></select></div>
        <div className="card tablewrap"><table><thead><tr><th>Çykdajy</th>{MONTHS.map(m => <th key={m} className="num">{m.slice(0, 3)}</th>)}<th className="num">Ýyl jemi</th></tr></thead>
          <tbody>{pivot.cats.map(c => <tr key={c}><td>{c}</td>{pivot.cell[c].map((v, i) => <td key={i} className="num">{v ? fmt(v) : ''}</td>)}<td className="num"><b>{fmt(pivot.cell[c].reduce((a, b) => a + b, 0))}</b></td></tr>)}
            {!pivot.cats.length && <tr><td colSpan={14} className="muted">Maglumat ýok</td></tr>}
            {pivot.cats.length > 0 && <tr><td><b>JEMI ({cur})</b></td>{pivot.tot.map((v, i) => <td key={i} className="num"><b>{v ? fmt(v) : ''}</b></td>)}<td className="num"><b>{fmt(pivot.tot.reduce((a, b) => a + b, 0))}</b></td></tr>}</tbody></table></div></>}
      {form && (
        <div className="modal" onClick={() => setForm(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
          <h2>{form.id ? 'Üýtget' : 'Täze'}: {k === 'Hyzmat' ? 'hyzmat' : 'goşmaça çykdajy'}</h2>
          <div className="grid2">
            <label>Görnüşi<select value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value, category: (e.target.value === 'Hyzmat' ? HYZMAT : GOSMACA)[0], projectId: '' })}><option>Goşmaça</option><option>Hyzmat</option></select></label>
            <label>Seh *<select value={form.workshopId} onChange={e => setForm({ ...form, workshopId: e.target.value })}><option value="">—</option>{lk.workshops?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
            <label>Çykdajy *<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{(k === 'Hyzmat' ? HYZMAT : GOSMACA).map(c => <option key={c}>{c}</option>)}{!(k === 'Hyzmat' ? HYZMAT : GOSMACA).includes(form.category) && <option>{form.category}</option>}</select></label>
            <label>Düşündiriş (jikme-jik)<input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="mysal: 3 aýlyk arenda, Dekabr tok hasaby" /></label>
            <label>Töleg senesi<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></label>
            <label>Haýsy aý üçin (boş = töleg aýy)<input type="month" value={form.forMonth} onChange={e => setForm({ ...form, forMonth: e.target.value })} /></label>
            <label>Mukdary *<input type="number" step="any" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} /></label>
            <label>Walýuta<select value={form.currency} onChange={e => setForm({ ...form, currency: e.target.value })}><option>Manat</option><option>USD</option></select></label>
            {k === 'Hyzmat' && <label className="full">Proýekt (hyzmat şol proýektiň çykdajysyna goşulýar)<ProjectSelect options={lk.projects} value={form.projectId} empty="Proýektsiz (diňe seh)" onChange={v => setForm({ ...form, projectId: v })} /></label>}
            <label>Kim töledi (öz kassasyndan)<select value={form.paidById} onChange={e => setForm({ ...form, paidById: e.target.value })}><option value="">Seh kassasy</option>{lk.users?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
            {form.paidById ? <label>Haýsy hasapdan<select value={form.payAccount} onChange={e => setForm({ ...form, payAccount: e.target.value })}><option value="Iş">Iş hasaby</option><option value="Şahsy">Şahsy hasap</option></select></label> : <span />}
            <label className="full">Bellik<input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></label></div>
          {err && <div className="error">{err}</div>}
          <div className="row end"><button onClick={() => setForm(null)}>Ýatyr</button><button className="primary" onClick={save}>Ýatda sakla</button></div>
        </div></div>)}
    </div>);
}
