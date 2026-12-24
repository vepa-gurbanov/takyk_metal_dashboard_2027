'use client';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import DataTable from '@/components/DataTable';
import Icon from '@/components/Icon';
import { api, can, fmt, getUser, MONTHS, today } from '@/lib/api';
import { useLookups } from '@/lib/lookups';
import { printReport } from '@/lib/pdf';

const WD = ['Ýek', 'Duş', 'Siş', 'Çar', 'Pen', 'Ann', 'Şen'];
const dayName = (d: string) => WD[(new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7];
const DAY_OPT: [string, string][] = [['', 'Adaty (işledi, 1)'], ['1', '1: işledi'], ['0.5', '0,5: ýarym gün'], ['0', '0: işlemedi']];

import ProjectSelect from '@/components/ProjectSelect';
export default function EmployeeRoom() { const params = useParams<{ id: string }>();
  const id = params.id;
  const [year, setYear] = useState(new Date().getFullYear()); const [month, setMonth] = useState(today().slice(0, 7));
  const [d, setD] = useState<any>(null); const [err, setErr] = useState('');
  const [adjForm, setAdjForm] = useState<any | null>(null); const [exitForm, setExitForm] = useState<any | null>(null); const [advForm, setAdvForm] = useState<any | null>(null); const [dayForm, setDayForm] = useState<any | null>(null);
  const lk = useLookups(['projects', 'users']);
  const load = () => api(`/employees/${id}?year=${year}&month=${month}`).then(setD).catch(e => setErr(e.message));
  useEffect(() => { load(); }, [id, year, month]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (err && !d) return <div className="error">{err}</div>;
  if (!d) return <p className="muted">...</p>;
  const e = d.info; const [my, mm] = month.split('-').map(Number);
  const pname = (pid: number | null) => (pid ? lk.projects?.find(o => o.value === pid)?.label || '#' + pid : '');
  const edit = can('employees', 'edit'); const add = can('employees', 'add');

  async function saveAdv() {
    setErr('');
    try {
      const b = { employeeId: +id, kind: advForm.kind || 'Awans', amount: +advForm.amount, date: advForm.date, givenBy: advForm.givenById ? '' : advForm.givenBy, givenById: advForm.givenById ? +advForm.givenById : null, account: advForm.account || 'Iş', note: advForm.note };
      await api(advForm.id ? `/advances/${advForm.id}` : '/advances', { method: advForm.id ? 'PUT' : 'POST', body: b }); setAdvForm(null); load();
    } catch (x: any) { setErr(x.message); }
  }
  async function saveAdj() {
    setErr('');
    try { await api(adjForm.id ? `/employee-adjust/${adjForm.id}` : '/employee-adjust', { method: adjForm.id ? 'PUT' : 'POST', body: { employeeId: +id, kind: adjForm.kind, amount: +adjForm.amount, date: adjForm.date, note: adjForm.note } }); setAdjForm(null); load(); } catch (x: any) { setErr(x.message); }
  }
  async function delAdj(a: any) { if (!confirm('Pozmalymy?')) return; try { await api(`/employee-adjust/${a.id}`, { method: 'DELETE' }); load(); } catch (x: any) { setErr(x.message); } }
  async function openExit() { setErr(''); try { const st = await api(`/employees/${id}/settlement`); setExitForm({ date: today(), reason: '', st, done: false }); } catch (x: any) { setErr(x.message); } }
  async function doExit() {
    setErr(''); try { const st = await api(`/employees/${id}/exit`, { method: 'POST', body: { date: exitForm.date, reason: exitForm.reason } }); setExitForm({ ...exitForm, st, done: true }); load(); } catch (x: any) { setErr(x.message); }
  }
  async function reopen() { if (!confirm('Işgär gaýtadan işe alynýarmy?')) return; try { await api(`/employees/${id}/reopen`, { method: 'POST', body: {} }); load(); } catch (x: any) { setErr(x.message); } }
  async function delAdv(a: any) { if (!confirm('Awansy pozmalymy?')) return; try { await api(`/advances/${a.id}`, { method: 'DELETE' }); load(); } catch (x: any) { setErr(x.message); } }
  async function saveDay() {
    setErr('');
    try {
      await api('/attendance', { method: 'PUT', body: { employeeId: +id, date: dayForm.date, days: dayForm.days === '' ? null : +dayForm.days, overtime: +dayForm.overtime || 0, projectId: dayForm.projectId ? +dayForm.projectId : null, note: dayForm.note } });
      setDayForm(null); load();
    } catch (x: any) { setErr(x.message); }
  }
  const statement = () => printReport({
    title: `Işgär: ${e.fullName}`, subtitle: `${e.position || ''} · ${e.workshopName} · ${e.payType}: ${fmt(e.rate)} Manat · ${year} ý.`,
    summary: [['Şu aý hasaplanan', fmt(d.current.earned)], ['Şu aý goşmaça/tutum', fmt(d.current.adjust)], ['Şu aý berlen', fmt(d.current.advances)], ['Şu aý galan', fmt(d.current.balance)], [`${year} hasaplanan`, fmt(d.yearTotals.earned)], [`${year} awans`, fmt(d.yearTotals.advances)], ['Jemi bergi (häzire çenli)', fmt(d.allTime.balance)]],
    head: ['Aý', 'Işlän gün', 'Goşm. sagat', 'Hasaplanan', 'Alnan awans', 'Galan'], numCols: [1, 2, 3, 4, 5],
    rows: [...d.months.map((m: any) => [MONTHS[m.month - 1], fmt(m.days), fmt(m.overtime), fmt(m.earned), fmt(m.advances), fmt(m.balance)]), ['JEMI', fmt(d.yearTotals.days), fmt(d.yearTotals.overtime), fmt(d.yearTotals.earned), fmt(d.yearTotals.advances), fmt(d.yearTotals.balance)]],
    sections: [{ title: `Alnan awanslar (${d.advances.length})`, head: ['Sene', 'Görnüşi', 'Mukdary (Manat)', 'Kim berdi', 'Bellik'], numCols: [2], rows: d.advances.map((a: any) => [a.date, a.kind || 'Awans', fmt(a.amount), a.givenBy || '', a.note || '']) }],
  });
  const kpi = (icon: string, color: string, label: string, v: string, bad?: boolean) => <div className="card kpi" key={label}><span className={'kpiicon ' + color}><Icon name={icon} size={22} /></span><div>{label}<div className={'stat ' + (bad ? 'neg' : '')}>{v}</div></div></div>;
  return (
    <div>
      <div className="head"><div className="row"><Link href="/employees" className="back" title="Yza"><Icon name="back" /></Link><h1>{e.fullName}</h1>{!e.active && <span className="chip bad">Işjeň däl</span>}</div>
        <div className="row">
          <select value={month.slice(5)} onChange={ev => { setMonth(`${year}-${ev.target.value}`); }} aria-label="Aý">{MONTHS.map((m, i) => <option key={i} value={String(i + 1).padStart(2, '0')}>{m}</option>)}</select>
          <input type="number" value={year} onChange={ev => { const y = +ev.target.value; if (y > 2000) { setYear(y); setMonth(`${y}-${month.slice(5)}`); } }} style={{ width: 90 }} aria-label="Ýyl" />
          {add && e.active && <button className="primary" onClick={() => setAdvForm({ kind: 'Aýlyk', amount: d.allTime.balance > 0 ? d.allTime.balance : '', date: today(), givenBy: '', givenById: getUser()?.id || '', account: 'Iş', note: `${MONTHS[mm - 1]} ${my} aýlygy` })}><Icon name="money" size={16} />Aýlygy töle</button>}
          {add && <button onClick={() => setAdjForm({ kind: 'Goşmaça', amount: '', date: today(), note: '' })}><Icon name="plus" size={16} />Goşmaça töle / Tutum al</button>}
          {edit && e.active && <button className="danger" onClick={openExit}>Işden çykar</button>}{edit && !e.active && <button onClick={reopen}>Gaýtadan işe al</button>}
          <button onClick={statement}><Icon name="file" size={16} />PDF hasabat</button></div></div>
      <p className="muted">{[e.position, e.workshopName, e.phone, e.startDate && `Işe başlan: ${e.startDate}`, e.endDate && `Çykan: ${e.endDate}`, e.exitReason && `Sebäbi: ${e.exitReason}`].filter(Boolean).join(' · ')}</p>
      <p className="muted"><b>{e.payType}:</b> {fmt(e.rate)} Manat · günlük {fmt(e.daily)} · sagatlyk {fmt(e.hourly)} · norma {e.normDays} gün / {e.normHours} sagat · goşmaça koeffisiýent {e.otCoef}{e.note ? ` · ${e.note}` : ''}</p>
      {err && <div className="error">{err}</div>}
      <h2>{MONTHS[mm - 1]} {my}</h2>
      <div className="cards">
        {kpi('calendar', 'blue', 'Işlän gün', fmt(d.current.days))}
        {kpi('clock', 'amber', 'Goşmaça sagat', fmt(d.current.overtime))}
        {kpi('money', 'green', 'Hasaplanan (Manat)', fmt(d.current.earned))}
        {kpi('plus', 'blue', 'Goşmaça (+) / Tutum (−)', fmt(d.current.adjust))}
        {kpi('coin', 'violet', 'Berlen (awans + aýlyk)', fmt(d.current.advances))}
        {kpi('wallet', 'teal', 'Tölenmeli galan (Manat)', fmt(d.current.balance), d.current.balance < 0)}
        {kpi('user', 'amber', 'Jemi bergi (häzire çenli)', fmt(d.allTime.balance), d.allTime.balance < 0)}
      </div>

      <h2>Aýlar boýunça hasap ({year})</h2>
      <DataTable title={`${e.fullName}: aýlyk hasaby ${year}`} subtitle={e.workshopName} noSearch pageSize={12} rows={d.months}
        cols={[{ key: 'month', label: 'Aý', text: (m: any) => MONTHS[m.month - 1], render: (m: any) => <a className="link" href="#" onClick={ev => { ev.preventDefault(); setMonth(`${year}-${String(m.month).padStart(2, '0')}`); }}>{MONTHS[m.month - 1]}</a> },
          { key: 'days', label: 'Işlän gün', num: true }, { key: 'overtime', label: 'Goşm. sagat', num: true }, { key: 'earned', label: 'Hasaplanan', num: true }, { key: 'adjust', label: 'Goşmaça/Tutum', num: true },
          { key: 'advances', label: 'Berlen', num: true }, { key: 'balance', label: 'Galan', num: true, render: (m: any) => <span className={m.balance < 0 ? 'neg' : ''}>{fmt(m.balance)}</span> }]}
        exportSummary={() => [['Hasaplanan', fmt(d.yearTotals.earned)], ['Awans', fmt(d.yearTotals.advances)], ['Galan', fmt(d.yearTotals.balance)]]} />
      <p className="muted">Ýyl jemi: {fmt(d.yearTotals.days)} gün · {fmt(d.yearTotals.overtime)} goşm. sagat · hasaplanan <b>{fmt(d.yearTotals.earned)}</b> · awans <b>{fmt(d.yearTotals.advances)}</b> · galan <b>{fmt(d.yearTotals.balance)}</b> Manat</p>

      <div className="head"><h2>Töleglər: awans we aýlyk (kim, haçan, näçe)</h2>{add && <button className="primary" onClick={() => setAdvForm({ amount: '', date: today(), givenBy: '', givenById: getUser()?.id || '', account: 'Iş', note: '' })}><Icon name="plus" />Awans goş</button>}</div>
      <DataTable title={`${e.fullName}: awanslar`} subtitle={e.workshopName} rows={d.advances} dateKey="date" exportSummary={rs => [['Jemi awans (Manat)', fmt(rs.reduce((s: number, a: any) => s + a.amount, 0))]]}
        cols={[{ key: 'date', label: 'Sene' }, { key: 'kind', label: 'Görnüşi', text: (a: any) => a.kind || 'Awans' }, { key: 'amount', label: 'Mukdary (Manat)', num: true }, { key: 'givenBy', label: 'Kim berdi' }, { key: 'account', label: 'Haýsy hasapdan', text: (a: any) => (a.givenById ? a.account || 'Iş' : '—') }, { key: 'note', label: 'Bellik' }]}
        actions={a => (<>{edit && <button className="icon" title="Üýtget" onClick={() => setAdvForm({ ...a, givenBy: a.givenBy || '', givenById: a.givenById || '', account: a.account || 'Iş', note: a.note || '' })}><Icon name="edit" size={16} /></button>}
          {can('employees', 'delete') && <button className="icon danger" title="Poz" onClick={() => delAdv(a)}><Icon name="trash" size={16} /></button>}</>)} />

      <h2>Goşmaça töleg (+) we tutum (−)</h2>
      <DataTable title={`${e.fullName}: goşmaça / tutum`} subtitle={e.workshopName} rows={d.adjustments} dateKey="date" noSearch
        exportSummary={rs => [['Goşmaça', fmt(rs.filter((a: any) => a.kind !== 'Tutum').reduce((s: number, a: any) => s + a.amount, 0))], ['Tutum', fmt(rs.filter((a: any) => a.kind === 'Tutum').reduce((s: number, a: any) => s + a.amount, 0))]]}
        cols={[{ key: 'date', label: 'Sene' }, { key: 'kind', label: 'Görnüşi', render: (a: any) => <span className={'chip ' + (a.kind === 'Tutum' ? 'bad' : 'ok')}>{a.kind === 'Tutum' ? 'Tutum (−)' : 'Goşmaça (+)'}</span>, text: (a: any) => a.kind }, { key: 'amount', label: 'Mukdary (Manat)', num: true }, { key: 'note', label: 'Sebäp / bellik' }]}
        actions={a => (<>{edit && <button className="icon" onClick={() => setAdjForm({ ...a, note: a.note || '' })}><Icon name="edit" size={16} /></button>}{can('employees', 'delete') && <button className="icon danger" onClick={() => delAdj(a)}><Icon name="trash" size={16} /></button>}</>)} />

      <h2>Gün-gün: {MONTHS[mm - 1]} {my}</h2>
      <DataTable title={`${e.fullName}: gatnaşyk ${MONTHS[mm - 1]} ${my}`} subtitle={e.workshopName} pageSize={31} rows={d.calendar} rowKey={(r: any) => r.date} rowClass={(r: any) => (r.future ? 'off' : '')}
        cols={[{ key: 'date', label: 'Sene' }, { key: 'wd', label: 'Hepdäniň güni', text: (r: any) => dayName(r.date) },
          { key: 'days', label: 'Gün', num: true, text: (r: any) => (r.days === null ? '' : fmt(r.days) + (r.marked ? '' : ' (adaty)')) },
          { key: 'overtime', label: 'Goşm. sagat', num: true }, { key: 'project', label: 'Iş ýeri (proýekt)', text: (r: any) => pname(r.projectId) }, { key: 'earned', label: 'Hasaplanan', num: true }, { key: 'note', label: 'Bellik' }]}
        actions={r => edit && !r.future ? <button className="icon" title="Üýtget" onClick={() => setDayForm({ date: r.date, days: r.marked ? String(r.days) : '', overtime: r.overtime || '', projectId: r.projectId || '', note: r.note || '' })}><Icon name="edit" size={16} /></button> : null} />

      <h2>Proýekt boýunça ({MONTHS[mm - 1]})</h2>
      <DataTable title={`${e.fullName}: iş ýerleri ${MONTHS[mm - 1]} ${my}`} rows={d.projects} noSearch rowKey={(r: any) => r.name}
        cols={[{ key: 'name', label: 'Iş ýeri / proýekt' }, { key: 'days', label: 'Gün', num: true }, { key: 'earned', label: 'Hasaplanan (Manat)', num: true }]} />

      {adjForm && (
        <div className="modal" onClick={() => setAdjForm(null)}><div className="card modalbody" onClick={ev => ev.stopPropagation()}>
          <h2>{adjForm.id ? 'Üýtget' : 'Täze'}: goşmaça / tutum</h2>
          <div className="grid2">
            <label>Görnüşi<select value={adjForm.kind} onChange={ev => setAdjForm({ ...adjForm, kind: ev.target.value })}><option value="Goşmaça">Goşmaça töle (artýar +)</option><option value="Tutum">Tutum al (azalýar −)</option></select></label>
            <label>Sene<input type="date" value={adjForm.date} onChange={ev => setAdjForm({ ...adjForm, date: ev.target.value })} /></label>
            <label>Mukdary (Manat) *<input type="number" step="any" value={adjForm.amount} onChange={ev => setAdjForm({ ...adjForm, amount: ev.target.value })} autoFocus /></label>
            <label>Sebäp / bellik<input value={adjForm.note} onChange={ev => setAdjForm({ ...adjForm, note: ev.target.value })} /></label>
          </div>
          <p className="muted">{adjForm.kind === 'Tutum' ? 'Tutum işgäriň galan aýlygyndan aýrylýar.' : 'Goşmaça işgäriň galan aýlygyna goşulýar.'} Hakyky töleg üçin "Aýlygy töle" ulanyň.</p>
          {err && <div className="error">{err}</div>}
          <div className="row end"><button onClick={() => setAdjForm(null)}>Ýatyr</button><button className="primary" onClick={saveAdj}>Ýatda sakla</button></div>
        </div></div>)}
      {exitForm && (
        <div className="modal" onClick={() => setExitForm(null)}><div className="card modalbody" onClick={ev => ev.stopPropagation()}>
          <h2>Işden çykar: {e.fullName}</h2>
          {!exitForm.done && <div className="grid2"><label>Soňky iş güni *<input type="date" value={exitForm.date} onChange={ev => setExitForm({ ...exitForm, date: ev.target.value })} /></label>
            <label>Sebäbi<input value={exitForm.reason} onChange={ev => setExitForm({ ...exitForm, reason: ev.target.value })} /></label></div>}
          <p className="muted">{exitForm.done ? `Işgär ${exitForm.date} senesinde çykaryldy. Hasaplaşyk:` : 'Çykyş senesine çenli aýlyk hasaplanar (soňky aýyň gününe görä, şol aýyň hakyky gün sanyna bölünýär). Bar bolan hasap:'}</p>
          <div className="tablewrap"><table><tbody>
            <tr><td>Soňky aýda işlän gün</td><td className="num">{fmt(exitForm.st.monthDays)}</td></tr><tr><td>Soňky aýyň aýlygy</td><td className="num">{fmt(exitForm.st.monthEarned)}</td></tr>
            <tr><td>Jemi hasaplanan (hemme wagt)</td><td className="num">{fmt(exitForm.st.earned)}</td></tr><tr><td>Goşmaça (+)</td><td className="num">{fmt(exitForm.st.bonus)}</td></tr>
            <tr><td>Tutum (−)</td><td className="num">{fmt(exitForm.st.deduction)}</td></tr><tr><td>Berlen (awans + aýlyk)</td><td className="num">{fmt(exitForm.st.paid)}</td></tr>
            <tr><td><b>Tölenmeli galan (Manat)</b></td><td className="num"><b>{fmt(exitForm.st.balance)}</b></td></tr></tbody></table></div>
          {err && <div className="error">{err}</div>}
          <div className="row end"><button onClick={() => setExitForm(null)}>Ýap</button>
            {!exitForm.done && <button className="danger" onClick={doExit}>Çykar</button>}
            {exitForm.done && exitForm.st.balance > 0 && add && <button className="primary" onClick={() => { setAdvForm({ kind: 'Aýlyk', amount: exitForm.st.balance, date: exitForm.date, givenBy: '', givenById: getUser()?.id || '', account: 'Iş', note: 'Çykyş hasaplaşygy' }); setExitForm(null); }}>Galan aýlygy töle</button>}</div>
        </div></div>)}
      {advForm && (
        <div className="modal" onClick={() => setAdvForm(null)}><div className="card modalbody" onClick={ev => ev.stopPropagation()}>
          <h2>{advForm.id ? 'Üýtget' : 'Täze'}: {advForm.kind === 'Aýlyk' ? 'aýlyk tölegi' : 'awans'}</h2>
          <div className="grid2">
            <label>Görnüşi<select value={advForm.kind || 'Awans'} onChange={ev => setAdvForm({ ...advForm, kind: ev.target.value })}><option value="Awans">Awans</option><option value="Aýlyk">Aýlyk tölegi</option></select></label>
            <label>Sene<input type="date" value={advForm.date} onChange={ev => setAdvForm({ ...advForm, date: ev.target.value })} /></label>
            <label>Mukdary (Manat) *<input type="number" step="any" value={advForm.amount} onChange={ev => setAdvForm({ ...advForm, amount: ev.target.value })} autoFocus /></label>
            <label>Kim berdi (hasabyndan aýrylýar)<select value={advForm.givenById} onChange={ev => setAdvForm({ ...advForm, givenById: ev.target.value })}><option value="">Başga adam (hasapdan aýrylmaýar)</option>{lk.users?.map(u => <option key={u.value} value={u.value}>{u.label}</option>)}</select></label>
            {advForm.givenById ? <label>Haýsy hasapdan<select value={advForm.account} onChange={ev => setAdvForm({ ...advForm, account: ev.target.value })}><option value="Iş">Iş hasaby</option><option value="Şahsy">Şahsy hasap</option></select></label>
              : <label>Adam (ýazyň)<input value={advForm.givenBy} onChange={ev => setAdvForm({ ...advForm, givenBy: ev.target.value })} /></label>}
            <label>Bellik<input value={advForm.note} onChange={ev => setAdvForm({ ...advForm, note: ev.target.value })} /></label>
          </div>
          {err && <div className="error">{err}</div>}
          <div className="row end"><button onClick={() => setAdvForm(null)}>Ýatyr</button><button className="primary" onClick={saveAdv}>Ýatda sakla</button></div>
        </div></div>)}
      {dayForm && (
        <div className="modal" onClick={() => setDayForm(null)}><div className="card modalbody" onClick={ev => ev.stopPropagation()}>
          <h2>{dayForm.date} ({dayName(dayForm.date)})</h2>
          <div className="grid2">
            <label>Gün<select value={dayForm.days} onChange={ev => setDayForm({ ...dayForm, days: ev.target.value })}>{DAY_OPT.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
            <label>Goşmaça sagat<input type="number" step="any" value={dayForm.overtime} onChange={ev => setDayForm({ ...dayForm, overtime: ev.target.value })} /></label>
            <label>Iş ýeri (proýekt)<ProjectSelect options={lk.projects} value={dayForm.projectId} empty="Adaty iş ýeri" onChange={v => setDayForm({ ...dayForm, projectId: v })} /></label>
            <label>Bellik<input value={dayForm.note} onChange={ev => setDayForm({ ...dayForm, note: ev.target.value })} /></label>
          </div>
          {err && <div className="error">{err}</div>}
          <div className="row end"><button onClick={() => setDayForm(null)}>Ýatyr</button><button className="primary" onClick={saveDay}>Ýatda sakla</button></div>
        </div></div>)}
    </div>);
}
