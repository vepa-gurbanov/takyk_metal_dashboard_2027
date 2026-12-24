'use client';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import DataTable from '@/components/DataTable';
import Icon from '@/components/Icon';
import PriceList from '@/components/PriceList';
import { api, can, fmt, MONTHS, today } from '@/lib/api';
import { printReport } from '@/lib/pdf';
import { useFx } from '@/lib/fx';

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const MODES: [string, string][] = [['day', 'Gün'], ['week', 'Hepde'], ['month', 'Aý'], ['year', 'Ýyl'], ['range', 'Aralyk']];

export default function WorkshopPage() { const params = useParams<{ id: string }>();
  const t = today();
  const [mode, setMode] = useState('month'); const [day, setDay] = useState(t); const [month, setMonth] = useState(t.slice(0, 7)); const [year, setYear] = useState(+t.slice(0, 4));
  const [from, setFrom] = useState(t.slice(0, 8) + '01'); const [to, setTo] = useState(t);
  const fx = useFx(); const cur = fx.note; const [group, setGroup] = useState<'auto' | 'day' | 'month'>('auto');
  const [d, setD] = useState<any>(null); const [err, setErr] = useState('');
  const PL = can('price-list');   // standard prices tab
  const [tab, setTab] = useState<'report' | 'prices'>('report');
  useEffect(() => { if (PL && new URLSearchParams(window.location.search).get('tab') === 'prices') setTab('prices'); }, [PL]);
  const pickTab = (t: 'report' | 'prices') => { setTab(t); window.history.replaceState(null, '', t === 'prices' ? '?tab=prices' : window.location.pathname); };

  const [pf, pt] = useMemo<[string, string]>(() => {
    if (mode === 'day') return [day, day];
    if (mode === 'week') { const ms = Date.parse(day + 'T00:00:00Z'); const dow = (new Date(ms).getUTCDay() + 6) % 7; return [iso(ms - dow * 86400000), iso(ms + (6 - dow) * 86400000)]; }
    if (mode === 'month') { const [y, m] = month.split('-').map(Number); return [iso(Date.UTC(y, m - 1, 1)), iso(Date.UTC(y, m, 0))]; }
    if (mode === 'year') return [`${year}-01-01`, `${year}-12-31`];
    return [from, to];
  }, [mode, day, month, year, from, to]);
  const g = group === 'auto' ? (mode === 'year' ? 'month' : 'day') : group;
  useEffect(() => { setD(null); api(`/reports/workshop/${params.id}?from=${pf}&to=${pt}&group=${g}`).then(setD).catch(e => setErr(e.message)); }, [params.id, pf, pt, g]);
  if (err && !d) return <div className="error">{err}</div>;
  const label = pf === pt ? pf : `${pf} — ${pt}`;
  const kpi = (icon: string, color: string, text: string, v: string, bad?: boolean) => <div className="card kpi" key={text}><span className={'kpiicon ' + color}><Icon name={icon} size={22} /></span><div>{text}<div className={'stat ' + (bad ? 'neg' : '')}>{v}</div></div></div>;
  const lab = (k: string) => (g === 'day' ? k : `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}`);
  const cv = (o: any) => fx.conv({ Manat: o?.Manat || 0, USD: o?.USD || 0 });   // one shown currency
  const tt = (k: string) => cv({ Manat: d.totals.Manat[k], USD: d.totals.USD[k] });
  const rows = d ? d.series.map((s: any) => ({ key: s.key, ...Object.fromEntries(Object.keys(s.Manat).map(k => [k, cv({ Manat: s.Manat[k], USD: s.USD[k] })])), salary: s.salary, advances: s.advances })) : [];
  const sumOf = (rs: any[], k: string) => rs.reduce((a, r) => a + (r[k] || 0), 0);
  const P = can('contract-prices');   // client income is hidden without the contract-price right
  const COLS = [['purchases', 'Satyn alyş'], ['spent', 'Sarp edilen pul'], ['supplierPayments', 'Üpjünçi tölegi'], ...(P ? [['income', 'Girdeji (müşderi)']] : []), ['moneyReceived', 'Bossdan alnan pul'], ['issuedToProjects', 'Ammardan proýekte'], ['overhead', 'Goşmaça / hyzmat']];

  function pdf() {
    printReport({
      title: `Seh: ${d.workshop.name}`, subtitle: `${label} · ${g === 'day' ? 'gündelik' : 'aýlyk'} hasabat · ${cur}`,
      summary: [[`Satyn alyş (${cur})`, fmt(tt('purchases'))], [`Sarp edilen (${cur})`, fmt(tt('spent'))], ...(P ? [[`Girdeji (${cur})`, fmt(tt('income'))] as [string, string]] : []), [`Goşmaça / hyzmat (${cur})`, fmt(tt('overhead'))], [`Kassa (${cur})`, fmt(cv(d.kassa))], [`Ammar (${cur})`, fmt(cv(d.warehouseValue))], ['Aýlyk hasaplanan (Manat)', fmt(d.salary.earned)], ['Awans (Manat)', fmt(d.salary.advances)], ['Aýlyk galan (Manat)', fmt(d.salary.balance)]],
      head: [g === 'day' ? 'Sene' : 'Aý', ...COLS.map(c => c[1]), 'Aýlyk (Manat)', 'Awans (Manat)'], numCols: Array.from({ length: COLS.length + 2 }, (_, i) => i + 1),
      rows: [...rows.map((r: any) => [lab(r.key), ...COLS.map(c => fmt(r[c[0]])), fmt(r.salary), fmt(r.advances)]), ['JEMI', ...COLS.map(c => fmt(sumOf(rows, c[0]))), fmt(sumOf(rows, 'salary')), fmt(sumOf(rows, 'advances'))]],
      sections: [{ title: 'Işgärler (Manat)', head: ['Işgär', 'Wezipesi', 'Işlän gün', 'Goşm. sagat', 'Hasaplanan', 'Awans', 'Galan'], numCols: [2, 3, 4, 5, 6], rows: d.employees.map((p: any) => [p.fullName, p.position || '', fmt(p.days), fmt(p.overtime), fmt(p.earned), fmt(p.advances), fmt(p.balance)]) }],
    });
  }
  return (
    <div>
      <div className="head"><div className="row"><Link href="/workshops" className="back" title="Yza"><Icon name="back" /></Link><h1>{d ? d.workshop.name : '...'}</h1></div>
        <div className="row">{d && tab === 'report' && <button onClick={pdf}><Icon name="file" size={16} />PDF hasabat</button>}</div></div>
      {PL && <div className="filters">{([['report', 'Hasabat'], ['prices', 'Standart bahalar']] as const).map(([k, tx]) => <button key={k} className={'toggle' + (tab === k ? ' on' : '')} onClick={() => pickTab(k)}>{tx}</button>)}</div>}
      {tab === 'prices' ? <PriceList workshopId={+params.id} workshopName={d?.workshop?.name || ''} /> : <>
      <div style={{ marginBottom: 8 }}>{fx.bar}</div>
      <div className="filters">
        {MODES.map(([k, tx]) => <button key={k} className={'toggle' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}>{tx}</button>)}
        {(mode === 'day' || mode === 'week') && <input type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} style={{ width: 160 }} />}
        {mode === 'month' && <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} style={{ width: 160 }} />}
        {mode === 'year' && <input type="number" value={year} onChange={e => +e.target.value > 2000 && setYear(+e.target.value)} style={{ width: 100 }} />}
        {mode === 'range' && <><input type="date" value={from} onChange={e => setFrom(e.target.value)} style={{ width: 160 }} /><input type="date" value={to} onChange={e => setTo(e.target.value)} style={{ width: 160 }} /></>}
        <span className="muted">Hasabat: <b>{label}</b></span>
        <select value={group} onChange={e => setGroup(e.target.value as any)} aria-label="Toparlamak"><option value="auto">Toparlama: awtomatik</option><option value="day">Gün boýunça</option><option value="month">Aý boýunça</option></select>
      </div>
      {err && <div className="error">{err}</div>}
      {!d ? <p className="muted">...</p> : <>
        <div className="cards">
          {kpi('cart', 'blue', `Satyn alyş (${cur})`, fmt(tt('purchases')))}
          {P && kpi('money', 'green', `Girdeji (${cur})`, fmt(tt('income')))}
          {kpi('swap', 'amber', `Sarp edilen pul (${cur})`, fmt(tt('spent')))}
          {kpi('wallet', 'violet', `Kassa galyndysy (${cur})`, fmt(cv(d.kassa)), cv(d.kassa) < 0)}
          {kpi('box', 'teal', `Ammardaky harytlar (${cur})`, fmt(cv(d.warehouseValue)))}
          {kpi('tool', 'blue', `Esbaplar (${cur})`, fmt(cv(d.assetsValue)))}
          {kpi('clock', 'amber', 'Tassyk garaşýan soraglar', String(d.pendingPurchases))}
          {kpi('briefcase', 'violet', 'Proýektler (işjeň / jemi)', `${d.projects.active} / ${d.projects.total}`)}
        </div>
        <div className="cards">
          {kpi('coin', 'green', 'Aýlyk hasaplanan (Manat)', fmt(d.salary.earned))}
          {kpi('coin', 'violet', 'Berlen awans (Manat)', fmt(d.salary.advances))}
          {kpi('user', 'teal', 'Tölenmeli galan (Manat)', fmt(d.salary.balance), d.salary.balance < 0)}
        </div>
        <h2>{g === 'day' ? 'Gündelik hasabat' : 'Aýlyk hasabat'} ({cur})</h2>
        <DataTable title={`${d.workshop.name}: ${g === 'day' ? 'gündelik' : 'aýlyk'} hasabat`} subtitle={`${label} · ${cur}`} rows={rows} noSearch pageSize={31} rowKey={(r: any) => r.key}
          cols={[{ key: 'key', label: g === 'day' ? 'Sene' : 'Aý', text: (r: any) => lab(r.key) }, ...COLS.map(c => ({ key: c[0], label: c[1], num: true })), { key: 'salary', label: 'Aýlyk (Manat)', num: true }, { key: 'advances', label: 'Awans (Manat)', num: true }]}
          exportSummary={rs => [['Satyn alyş', fmt(sumOf(rs, 'purchases'))], ['Sarp edilen', fmt(sumOf(rs, 'spent'))], ...(P ? [['Girdeji', fmt(sumOf(rs, 'income'))] as [string, string]] : []), ['Aýlyk (Manat)', fmt(sumOf(rs, 'salary'))]]} />
        <p className="muted">Jemi: satyn alyş <b>{fmt(sumOf(rows, 'purchases'))}</b> · sarp <b>{fmt(sumOf(rows, 'spent'))}</b> {P && <>· girdeji <b>{fmt(sumOf(rows, 'income'))}</b></>} {cur}. {fx.combined ? `Hemmesi ${fx.unit}-da, kurs 1 USD = ${fx.rate} Manat.` : 'Manat we USD goşulmaýar.'}</p>
        <h2>Işgärler (Manat)</h2>
        <DataTable title={`${d.workshop.name}: işgärler`} subtitle={label} rows={d.employees}
          cols={[{ key: 'fullName', label: 'Işgär', render: (p: any) => <Link className="link" href={`/employees/${p.id}`}>{p.fullName}</Link> }, { key: 'position', label: 'Wezipesi' }, { key: 'days', label: 'Işlän gün', num: true },
            { key: 'overtime', label: 'Goşm. sagat', num: true }, { key: 'earned', label: 'Hasaplanan', num: true }, { key: 'advances', label: 'Awans', num: true }, { key: 'balance', label: 'Galan', num: true, render: (p: any) => <span className={p.balance < 0 ? 'neg' : ''}>{fmt(p.balance)}</span> }]} />
      </>}
      </>}
    </div>);
}
