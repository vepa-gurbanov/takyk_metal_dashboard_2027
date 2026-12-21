'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import DataTable, { Col } from '@/components/DataTable';
import Icon from '@/components/Icon';
import { api, can, fmt, MONTHS, today } from '@/lib/api';
import { useLookups } from '@/lib/lookups';

const PAY_TYPES = [{ value: 'Aýlyk', label: 'Aýlyk (aýlyk haky)' }, { value: 'Günlük', label: 'Günlük (gün haky)' }, { value: 'Sagatlyk', label: 'Sagatlyk (sagat haky)' }];
const blank = () => ({ fullName: '', position: '', workshopId: '', startDate: today(), endDate: '', payType: 'Aýlyk', rate: '', normDays: '', normHours: 10, otCoef: 1, phone: '', note: '', active: true });

export default function Employees() {
  const [rows, setRows] = useState<any[]>([]); const [err, setErr] = useState(''); const [month, setMonth] = useState(today().slice(0, 7));
  const [edit, setEdit] = useState<any | null>(null); const [adv, setAdv] = useState<any | null>(null);
  const lk = useLookups(['workshops']);
  const load = () => api('/employees?month=' + month).then(setRows).catch(e => setErr(e.message));
  useEffect(() => { load(); }, [month]);
  const wname = (id: number) => lk.workshops?.find(o => o.value === id)?.label || '';
  const [my, mm] = month.split('-').map(Number);

  async function save() {
    setErr('');
    try {
      const b: any = { ...edit }; for (const k of ['rate', 'normDays', 'normHours', 'otCoef', 'workshopId']) b[k] = b[k] === '' || b[k] == null ? null : +b[k];
      await api(edit.id ? `/employees/${edit.id}` : '/employees', { method: edit.id ? 'PUT' : 'POST', body: b }); setEdit(null); load();
    } catch (e: any) { setErr(e.message); }
  }
  async function saveAdv() {
    setErr('');
    try { await api('/advances', { method: 'POST', body: { employeeId: adv.employeeId, amount: +adv.amount, date: adv.date, givenBy: adv.givenBy, note: adv.note } }); setAdv(null); load(); }
    catch (e: any) { setErr(e.message); }
  }
  const cols: Col[] = useMemo(() => [
    { key: 'fullName', label: 'Ady, familiýasy', render: (r: any) => <Link className="link" href={`/employees/${r.id}`}>{r.fullName}</Link> },
    { key: 'position', label: 'Wezipesi' }, { key: 'workshopId', label: 'Seh', text: (r: any) => wname(r.workshopId) },
    { key: 'payType', label: 'Töleg usuly' }, { key: 'rate', label: 'Haky (Manat)', num: true }, { key: 'daily', label: 'Günlük', num: true },
    { key: 'days', label: 'Işlän gün', num: true }, { key: 'overtime', label: 'Goşm. sagat', num: true }, { key: 'earned', label: 'Hasaplanan', num: true },
    { key: 'adjust', label: 'Goşmaça/Tutum', num: true }, { key: 'advances', label: 'Berlen (awans/aýlyk)', num: true }, { key: 'balance', label: 'Tölenmeli galan', num: true, render: (r: any) => <b className={r.balance < 0 ? 'neg' : ''}>{fmt(r.balance)}</b> },
    { key: 'totalBalance', label: 'Jemi bergi (häzire çenli)', num: true, render: (r: any) => <span className={r.totalBalance < 0 ? 'neg' : ''}>{fmt(r.totalBalance)}</span> },
  ], [lk]);   // eslint-disable-line react-hooks/exhaustive-deps
  const tot = (rs: any[], k: string) => fmt(rs.reduce((s, r) => s + (r.active ? r[k] || 0 : 0), 0));
  return (
    <div>
      <div className="head"><h1>Işgärler we aýlyklar</h1><div className="row">
        {can('employees', 'add') && <button className="primary" onClick={() => setEdit(blank())}><Icon name="plus" />Täze işgär</button>}</div></div>
      <p className="muted">Aýlyklar diňe <b>Manat</b>. Gün bellenmedik bolsa, şol gün işlenen hasaplanýar (bugünki güne çenli). Gatnaşygy 'Işgärler tabeli' sahypasynda belläň; işgäriň adyna basyp şahsy sahypasyna giriň.</p>
      {err && <div className="error">{err}</div>}
      <DataTable title="Işgärler: aýlyk hasaby" subtitle={`${MONTHS[mm - 1]} ${my}`} rows={rows} cols={cols} wsKey="workshopId" rowClass={r => (r.active ? '' : 'off')}
        toolbar={<input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} style={{ width: 160 }} aria-label="Aý" />}
        exportSummary={rs => [['Hasaplanan (Manat)', tot(rs, 'earned')], ['Alnan awans (Manat)', tot(rs, 'advances')], ['Tölenmeli galan (Manat)', tot(rs, 'balance')]]}
        actions={r => (<>
          {can('employees', 'add') && <button title="Awans ber" onClick={() => setAdv({ employeeId: r.id, name: r.fullName, amount: '', date: today(), givenBy: '', note: '' })}><Icon name="coin" size={16} />Awans</button>}
          {can('employees', 'edit') && <button className="icon" title="Üýtget" onClick={() => setEdit({ ...r, startDate: r.startDate || '', endDate: r.endDate || '' })}><Icon name="edit" size={16} /></button>}</>)} />
      {edit && (
        <div className="modal" onClick={() => setEdit(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
          <h2>{edit.id ? 'Üýtget' : 'Täze'}: işgär</h2>
          <div className="grid2">
            <label>Ady, familiýasy *<input value={edit.fullName} onChange={e => setEdit({ ...edit, fullName: e.target.value })} /></label>
            <label>Wezipesi<input value={edit.position || ''} onChange={e => setEdit({ ...edit, position: e.target.value })} /></label>
            <label>Seh *<select value={edit.workshopId ?? ''} onChange={e => setEdit({ ...edit, workshopId: e.target.value })}><option value="">—</option>{lk.workshops?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
            <label>Işe başlan sene<input type="date" value={edit.startDate || ''} onChange={e => setEdit({ ...edit, startDate: e.target.value })} /></label>
            <label>Töleg usuly<select value={edit.payType} onChange={e => setEdit({ ...edit, payType: e.target.value })}>{PAY_TYPES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
            <label>{edit.payType === 'Aýlyk' ? 'Aýlyk haky' : edit.payType === 'Günlük' ? 'Günlük haky' : 'Sagatlyk haky'} (Manat)<input type="number" step="any" value={edit.rate ?? ''} onChange={e => setEdit({ ...edit, rate: e.target.value })} /></label>
            <label>Aýdaky norma gün (boş = aýyň hakyky güni: 28–31)<input type="number" step="any" placeholder="awtomatik" value={edit.normDays ?? ''} onChange={e => setEdit({ ...edit, normDays: e.target.value })} /></label>
            <label>Günde norma sagat<input type="number" step="any" value={edit.normHours ?? ''} onChange={e => setEdit({ ...edit, normHours: e.target.value })} /></label>
            <label>Goşmaça sagat koeffisiýenti<input type="number" step="any" value={edit.otCoef ?? ''} onChange={e => setEdit({ ...edit, otCoef: e.target.value })} /></label>
            <label>Telefon<input value={edit.phone || ''} onChange={e => setEdit({ ...edit, phone: e.target.value })} /></label>
            <label>Işden çykan sene (bolsa)<input type="date" value={edit.endDate || ''} onChange={e => setEdit({ ...edit, endDate: e.target.value })} /></label>
            <label>Işjeň<input type="checkbox" checked={!!edit.active} onChange={e => setEdit({ ...edit, active: e.target.checked })} /></label>
            <label className="full">Bellik<textarea value={edit.note || ''} onChange={e => setEdit({ ...edit, note: e.target.value })} /></label>
          </div>
          <p className="muted">Günlük = aýlyk ÷ norma gün (Aýlyk), sagat haky × norma sagat (Sagatlyk) ýa-da özi (Günlük). Goşmaça sagat haky = günlük ÷ norma sagat × koeffisiýent.</p>
          {err && <div className="error">{err}</div>}
          <div className="row end"><button onClick={() => setEdit(null)}>Ýatyr</button><button className="primary" onClick={save}>Ýatda sakla</button></div>
        </div></div>)}
      {adv && (
        <div className="modal" onClick={() => setAdv(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
          <h2>Awans: {adv.name}</h2>
          <div className="grid2">
            <label>Sene<input type="date" value={adv.date} onChange={e => setAdv({ ...adv, date: e.target.value })} /></label>
            <label>Mukdary (Manat) *<input type="number" step="any" value={adv.amount} onChange={e => setAdv({ ...adv, amount: e.target.value })} autoFocus /></label>
            <label>Kim berdi (boş = özüňiz)<input value={adv.givenBy} onChange={e => setAdv({ ...adv, givenBy: e.target.value })} /></label>
            <label>Bellik<input value={adv.note} onChange={e => setAdv({ ...adv, note: e.target.value })} /></label>
          </div>
          {err && <div className="error">{err}</div>}
          <div className="row end"><button onClick={() => setAdv(null)}>Ýatyr</button><button className="primary" onClick={saveAdv}>Ýatda sakla</button></div>
        </div></div>)}
    </div>);
}
