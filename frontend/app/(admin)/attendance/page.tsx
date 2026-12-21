'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import Icon from '@/components/Icon';
import { api, can, fmt, MONTHS, today } from '@/lib/api';
import { useLookups } from '@/lib/lookups';
import { printReport } from '@/lib/pdf';

const WD = ['Ýe', 'Du', 'Si', 'Ça', 'Pe', 'An', 'Şe'];
const CYCLE: (number | null)[] = [null, 1, 0, 0.5];   // blank (default: worked) → 1 → 0 → ½ → blank
const sym = (v: number) => (v === 0.5 ? '½' : String(v));

export default function Attendance() {
  const [month, setMonth] = useState(today().slice(0, 7)); const [ws, setWs] = useState(''); const [mode, setMode] = useState<'days' | 'ot'>('days');
  const [g, setG] = useState<any>(null); const [err, setErr] = useState('');
  const lk = useLookups(['workshops']);
  const edit = can('employees', 'edit');
  const load = () => api(`/employees/grid?month=${month}${ws ? '&workshopId=' + ws : ''}`).then(setG).catch(e => setErr(e.message));
  useEffect(() => { load(); }, [month, ws]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [my, mm] = month.split('-').map(Number);
  if (!g) return <div>{err ? <div className="error">{err}</div> : <p className="muted">...</p>}</div>;
  const dates: string[] = Array.from({ length: g.dayCount }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);

  const cell = (e: any, d: string) => g.marks[e.id]?.[d];
  const counted = (e: any, d: string) => d <= g.today && (!e.startDate || d >= e.startDate) && (!e.endDate || d <= e.endDate);
  const daysOf = (e: any, d: string) => { const m = cell(e, d); return m ? m.days : counted(e, d) ? 1 : 0; };
  const totals = (e: any) => {
    let days = 0, ot = 0; for (const d of dates) { if (!cell(e, d) && !counted(e, d)) continue; days += daysOf(e, d); ot += cell(e, d)?.overtime || 0; }
    return { days, ot, earned: days * e.daily + ot * (e.otRate || 0) };
  };
  async function put(e: any, d: string, days: number | null, overtime: number, projectId: number | null) {
    setErr('');
    // show the change at once; reload if the server refuses
    setG((p: any) => { const marks = { ...p.marks, [e.id]: { ...(p.marks[e.id] || {}) } }; if (days === null && !overtime && !projectId) delete marks[e.id][d]; else marks[e.id][d] = { days: days === null ? 1 : days, overtime, projectId }; return { ...p, marks }; });
    try { await api('/attendance', { method: 'PUT', body: { employeeId: e.id, date: d, days, overtime, projectId } }); } catch (x: any) { setErr(x.message); load(); }
  }
  function click(e: any, d: string) {
    if (!edit) return;
    const m = cell(e, d);
    if (mode === 'days') {
      const i = CYCLE.indexOf(m ? m.days : null); const next = CYCLE[(i + 1) % CYCLE.length];   // no row = default
      put(e, d, next, m?.overtime || 0, m?.projectId ?? null);
    } else {
      const v = prompt(`${e.fullName}, ${d}: goşmaça sagat`, String(m?.overtime || 0)); if (v === null) return;
      const n = +v.replace(',', '.'); if (isNaN(n) || n < 0) { setErr('Sagat položitel san bolmaly'); return; }
      put(e, d, m ? m.days : null, n, m?.projectId ?? null);
    }
  }
  const wsName = lk.workshops?.find(o => String(o.value) === ws)?.label || 'Ähli sehler';
  const pdf = () => printReport({
    title: 'Işgärler tabeli', subtitle: `${wsName} · ${MONTHS[mm - 1]} ${my} · 1 = işledi, 0 = işlemedi, ½ = ýarym gün, (ş) = bellenmedik`,
    head: ['Işgär', ...dates.map(d => d.slice(8)), 'Gün', 'Goşm. s.', 'Hasaplanan'], numCols: [...dates.map((_, i) => i + 1), dates.length + 1, dates.length + 2, dates.length + 3],
    rows: g.employees.map((e: any) => { const t = totals(e); return [e.fullName, ...dates.map(d => { const m = cell(e, d); const ot = m?.overtime ? `+${m.overtime}` : ''; return m ? sym(m.days) + ot : counted(e, d) ? '·' : ''; }), fmt(t.days), fmt(t.ot), fmt(t.earned)]; }),
  });
  return (
    <div>
      <div className="head"><h1>Işgärler tabeli</h1><div className="row">
        <select value={ws} onChange={e => setWs(e.target.value)} aria-label="Seh"><option value="">Ähli sehler</option>{lk.workshops?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} style={{ width: 160 }} aria-label="Aý" />
        <button className={'toggle' + (mode === 'days' ? ' on' : '')} onClick={() => setMode('days')}>Gün</button>
        <button className={'toggle' + (mode === 'ot' ? ' on' : '')} onClick={() => setMode('ot')}>Goşmaça sagat</button>
        <button onClick={pdf}><Icon name="file" size={16} />PDF</button></div></div>
      <p className="muted">{mode === 'days' ? 'Öýjüge basyň: boş (adaty: işledi) → 1 → 0 → ½ → boş.' : 'Öýjüge basyp goşmaça sagady ýazyň.'} Boş öýjük = işledi (bugünki güne çenli). Işgäriň adyna basyp şahsy sahypasyna giriň.</p>
      {err && <div className="error">{err}</div>}
      <div className="card tablewrap gridwrap"><table className="grid">
        <thead><tr><th className="sticky">Işgär</th>{dates.map(d => { const w = (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7; return <th key={d} className={'dcell' + (w >= 5 ? ' we' : '') + (d === g.today ? ' today' : '')}>{d.slice(8)}<small>{WD[w]}</small></th>; })}<th className="num">Gün</th><th className="num">Goşm. s.</th><th className="num">Hasaplanan</th></tr></thead>
        <tbody>
          {g.employees.map((e: any) => { const t = totals(e); return (
            <tr key={e.id}><td className="sticky"><Link className="link" href={`/employees/${e.id}`}>{e.fullName}</Link>{e.position && <small className="muted"> {e.position}</small>}</td>
              {dates.map(d => { const m = cell(e, d); const dflt = !m && counted(e, d);
                const show = mode === 'days' ? (m ? sym(m.days) : dflt ? '1' : '') : m?.overtime ? String(m.overtime) : '';
                const w = (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7;
                return <td key={d} className={'dcell' + (w >= 5 ? ' we' : '')}><button className={'gc' + (m && mode === 'days' ? ' set' : '') + (m && m.days === 0 && mode === 'days' ? ' zero' : '') + (dflt && mode === 'days' ? ' dflt' : '') + (m?.overtime && mode === 'days' ? ' ot' : '')} disabled={!edit} onClick={() => click(e, d)} aria-label={`${e.fullName} ${d}`}>{show || ' '}</button></td>; })}
              <td className="num">{fmt(t.days)}</td><td className="num">{fmt(t.ot)}</td><td className="num"><b>{fmt(t.earned)}</b></td></tr>); })}
          {!g.employees.length && <tr><td colSpan={dates.length + 4} className="muted">Bu sehde işgär ýok. Ilki 'Işgärler' sahypasynda işgär goşuň.</td></tr>}
        </tbody></table></div>
    </div>);
}
