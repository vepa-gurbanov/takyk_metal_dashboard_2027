'use client';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { api, can, fmt, MONTHS, today } from '@/lib/api';
import { printReport, Report } from '@/lib/pdf';
import { downloadXlsx } from '@/lib/xlsx';

type Tab = 'menu' | 'counts' | 'needs' | 'use' | 'stock' | 'dishes' | 'exp' | 'stats' | 'year' | 'set';
const SLOTS = ['Günortan', 'Agşam'];
const DOW = ['', 'Duşenbe', 'Sişenbe', 'Çarşenbe', 'Penşenbe', 'Anna', 'Şenbe', 'Ýekşenbe'];
const DOW3 = ['', 'Duş', 'Siş', 'Çar', 'Pen', 'Ann', 'Şen', 'Ýek'];
const PROTEINS = ['Towuk', 'Et', 'Süňk', 'Gök önüm'];
const RED = ['Et', 'Süňk'];
const EXP_CATS = ['Gaz / ot', 'Gap-gaç, enjam', 'Arassaçylyk serişdeleri', 'Ýoldaky nahar puly', 'Başga'];
const dayNo = (d: string) => Math.round(Date.parse(d + 'T00:00:00Z') / 86400000);
const addDays = (d: string, n: number) => new Date((dayNo(d) + n) * 86400000).toISOString().slice(0, 10);
const wd = (d: string) => ((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;
const monday = (d: string) => addDays(d, 1 - wd(d));
const dd = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}`;
const m2 = (n: number) => `${fmt(n)} TMT`;
const q3 = (n: number) => fmt(Math.round((n || 0) * 1000) / 1000);
const KCOL: Record<string, string> = { Suwuk: '#2f7fd8', Gurak: '#c07a1a' };
const PCOL: Record<string, string> = { Et: '#b33a3a', Süňk: '#7a4b2a' };
type R = (f: () => Promise<any>) => Promise<void>;

/** PDF + Excel buttons for the same report */
function Exp({ r, file, label }: { r: () => Report | null; file?: string; label?: string }) {
  return <><button onClick={() => { const x = r(); if (x) printReport(x); }}><Icon name="file" size={16} />{label ? label + ' PDF' : 'PDF / çap'}</button>
    <button onClick={() => { const x = r(); if (x) downloadXlsx(x, file); }}><Icon name="file" size={16} />{label ? label + ' Excel' : 'Excel'}</button></>;
}
const ProteinTag = ({ p }: { p?: string }) => (p && RED.includes(p) ? <small style={{ color: '#fff', background: PCOL[p], borderRadius: 4, padding: '0 4px', marginLeft: 4 }}>{p}</small> : null);

export default function Meals() {
  const [tab, setTab] = useState<Tab>('menu'); const [ym, setYm] = useState(today().slice(0, 7)); const [err, setErr] = useState('');
  const [dishes, setDishes] = useState<any[]>([]); const [products, setProducts] = useState<any[]>([]); const [ws, setWs] = useState<any[]>([]); const [sponsor, setSponsor] = useState(0);
  const add = can('meals', 'add'), edit = can('meals', 'edit'), del = can('meals', 'delete');
  const loadCat = useCallback(() => { api('/meals/dishes').then(setDishes).catch(e => setErr(e.message)); api('/meals/products').then(setProducts).catch(e => setErr(e.message)); }, []);
  useEffect(() => { loadCat(); api('/workshops').then(setWs).catch(() => {}); api('/meals/settings').then((s: any) => setSponsor(+s.sponsor)).catch(() => {}); }, [loadCat]);
  const run: R = async f => { setErr(''); try { await f(); } catch (e: any) { setErr(e.message); } };
  const monthName = `${MONTHS[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`;
  const shift = (n: number) => { const [y, m] = ym.split('-').map(Number); const t = y * 12 + m - 1 + n; setYm(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`); };
  const TABS: [Tab, string][] = [['menu', 'Aýlyk menýu'], ['counts', 'Adam sany'], ['needs', 'Gerekli önümler'], ['use', 'Gündelik sarp'], ['stock', 'Ammar (nahar harytlary)'], ['dishes', 'Naharlar we önümler'], ['exp', 'Beýleki çykdajylar'], ['stats', 'Aýlyk statistika'], ['year', 'Ýyllyk bergi'], ['set', 'Sazlamalar']];
  return (
    <div>
      <div className="head"><h1>Nahar</h1>
        {['menu', 'counts', 'exp', 'stats'].includes(tab) && <div className="row"><button onClick={() => shift(-1)}>‹</button><input type="month" value={ym} onChange={e => e.target.value && setYm(e.target.value)} /><button onClick={() => shift(1)}>›</button></div>}</div>
      <p className="muted">Işgärlere günortan we agşam nahary. Çykdajyny <b>Merkezi ofis</b> çekýär; beýleki sehler iýen adam sanyna görä Merkezi ofise bergili bolýar. Azyk «Talaplar» arkaly sargyt edilýär we «Nahar ammaryna» gelýär (Harytlar-a goşulmaýar).</p>
      {err && <div className="error">{err}</div>}
      <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>{TABS.map(([k, t]) => <button key={k} className={'toggle' + (tab === k ? ' on' : '')} onClick={() => { setErr(''); setTab(k); if (k === 'dishes' || k === 'stock') loadCat(); }}>{t}</button>)}</div>
      {tab === 'menu' && <MenuTab ym={ym} monthName={monthName} dishes={dishes} add={add} edit={edit} run={run} />}
      {tab === 'counts' && <CountsTab ym={ym} monthName={monthName} edit={edit} run={run} />}
      {tab === 'needs' && <NeedsTab sponsor={sponsor} run={run} />}
      {tab === 'use' && <UseTab edit={edit} run={run} />}
      {tab === 'stock' && <StockTab products={products} reload={loadCat} sponsor={sponsor} edit={edit} add={add} del={del} run={run} />}
      {tab === 'dishes' && <DishesTab dishes={dishes} products={products} reload={loadCat} add={add} edit={edit} del={del} run={run} />}
      {tab === 'exp' && <ExpTab ym={ym} monthName={monthName} ws={ws} add={add} edit={edit} del={del} run={run} />}
      {tab === 'stats' && <StatsTab ym={ym} monthName={monthName} edit={edit} run={run} />}
      {tab === 'year' && <YearTab run={run} />}
      {tab === 'set' && <SettingsTab ws={ws} edit={edit} run={run} />}
    </div>);
}

/* ---------------- order (Talap) for canteen food ---------------- */
function OrderModal({ rows, sponsor, onClose, run }: { rows: { productId: number; name: string; unit: string; qty: number }[]; sponsor: number; onClose: () => void; run: R }) {
  const router = useRouter();
  const [ls, setLs] = useState(rows.map(r => ({ ...r, qty: String(Math.ceil(r.qty * 10) / 10) }))); const [note, setNote] = useState('Nahar üçin azyk');
  const send = () => run(async () => {
    const items = ls.filter(l => +l.qty > 0).map(l => ({ itemName: l.name, unit: l.unit, qty: +l.qty, meal: true, mealProductId: l.productId, note: '' }));
    if (!items.length) throw new Error('Mukdary ýazyň');
    const r = await api('/orders', { method: 'POST', body: { workshopId: sponsor, note, items } }); onClose(); router.push(`/orders/${r.id}`);
  });
  return <div className="modal" onClick={onClose}><div className="card modalbody" onClick={e => e.stopPropagation()}>
    <h2>Talap (sargyt): nahar harytlary</h2>
    <p className="muted">Talap «Talaplar» bölümine düşýär: boss tassyklaýar, satyn alnanda «Satyn alyşlar»-a we «Nahar ammaryna» goşulýar.</p>
    <div className="tablewrap" style={{ maxHeight: '50vh', overflow: 'auto' }}><table><thead><tr><th>Önüm</th><th style={{ width: 130 }}>Mukdary</th><th>Ölçeg</th><th /></tr></thead><tbody>
      {ls.map((l, i) => <tr key={l.productId}><td>{l.name}</td><td><input type="number" step="any" value={l.qty} onChange={e => setLs(ls.map((x, k) => (k === i ? { ...x, qty: e.target.value } : x)))} /></td><td>{l.unit}</td>
        <td><button className="icon danger" onClick={() => setLs(ls.filter((_, k) => k !== i))}><Icon name="trash" size={14} /></button></td></tr>)}</tbody></table></div>
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8 }}>Bellik<input value={note} onChange={e => setNote(e.target.value)} /></label>
    <div className="row end"><button onClick={onClose}>Ýatyr</button><button className="primary" onClick={send} disabled={!ls.length}>Talap döret</button></div></div></div>;
}

/* ---------------- monthly menu ---------------- */
function MenuTab({ ym, monthName, dishes, add, edit, run }: { ym: string; monthName: string; dishes: any[]; add: boolean; edit: boolean; run: R }) {
  const [menu, setMenu] = useState<any[]>([]); const [counts, setCounts] = useState<any>(null);
  const load = useCallback(() => { run(async () => { const [m, c] = await Promise.all([api(`/meals/menu?month=${ym}`), api(`/meals/counts?month=${ym}`)]); setMenu(m); setCounts(c); }); }, [ym]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const dm = useMemo(() => new Map(dishes.map(d => [d.id, d])), [dishes]);
  const cell = (d: string, s: string) => menu.find(m => m.date === d && m.slot === s);
  const weekCount = useMemo(() => { const c = new Map<string, number>(); for (const m of menu) if (m.dishId) { const k = `${monday(m.date)}|${m.dishId}`; c.set(k, (c.get(k) || 0) + 1); } return c; }, [menu]);
  const redWeek = useMemo(() => { const c = new Map<string, number>(); for (const m of menu) if (RED.includes(dm.get(m.dishId)?.protein)) c.set(monday(m.date), (c.get(monday(m.date)) || 0) + 1); return c; }, [menu, dm]);
  const people = (day: any, s: string) => day ? Object.values(day.rows).reduce((t: number, r: any) => t + (s === 'Günortan' ? r.lunch : r.dinner), 0) as number : 0;
  async function setDish(date: string, slot: string, dishId: string) { await run(async () => { await api('/meals/menu', { method: 'PUT', body: { date, slot, dishId: dishId || null } }); load(); }); }
  async function generate() {
    const replace = menu.length > 0; if (replace && !confirm(`${monthName} menýusy täzeden düzülsin? Bar bolan menýu çalşylar.`)) return;
    await run(async () => { await api('/meals/menu/generate', { method: 'POST', body: { month: ym, replace } }); load(); });
  }
  const dn = (c: any) => { const x = c ? dm.get(c.dishId) : null; return x ? `${x.name} (${x.kind}${RED.includes(x.protein) ? ', ' + x.protein : ''})` : '—'; };
  const report = (): Report | null => counts && ({ title: `Aýlyk menýu: ${monthName}`, subtitle: 'Takyk Metal · Nahar', head: ['Sene', 'Gün', 'Günortan', 'Adam', 'Agşam', 'Adam'], numCols: [3, 5],
    rows: counts.days.map((d: any) => d.closed ? [d.date, DOW[d.weekday], 'Nahar ýok', '', '', ''] : [d.date, DOW[d.weekday], dn(cell(d.date, 'Günortan')), String(people(d, 'Günortan')), dn(cell(d.date, 'Agşam')), String(people(d, 'Agşam'))]) });
  return <>
    <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
      {add && <button className="primary" onClick={generate}><Icon name="calendar" size={16} />Menýuny awtomatik düz</button>}
      <Exp r={report} file={`Menyu ${ym}`} />
      <span className="muted">Her gün bir <b style={{ color: KCOL.Suwuk }}>suwuk</b> we bir <b style={{ color: KCOL.Gurak }}>gurak</b> (gazanda) nahar; günortan bilen agşam her gün çalyşýar; bir nahar hepdede 3 gezekden köp däl; naharlaryň köpüsi <b>towuk budyndan</b>, <b style={{ color: PCOL.Et }}>et</b> ýa-da <b style={{ color: PCOL.Süňk }}>süňk</b> nahary hepdede 1 gezek (gezekleşip).</span></div>
    {dishes.filter(d => d.active !== false).length === 0 && <div className="card">Entek nahar ýok. «Naharlar we önümler» bölüminde «Standart naharlary ýükle» düwmesine basyň.</div>}
    <div className="card tablewrap"><table><thead><tr><th>Sene</th><th>Gün</th><th>Günortan</th><th className="num">Adam</th><th>Agşam</th><th className="num">Adam</th></tr></thead><tbody>
      {(counts?.days || []).map((d: any) => <tr key={d.date} style={d.weekday === 1 ? { borderTop: '2px solid #99a' } : undefined} className={d.date === today() ? 'st-orange' : ''}>
        <td>{d.date}</td><td>{DOW[d.weekday]}{d.weekday === 1 && (redWeek.get(d.date) || 0) > 1 && <small style={{ color: '#d64545' }} title="Bu hepdede et/süňk nahary 1-den köp"> ⚠ et×{redWeek.get(d.date)}</small>}</td>
        {d.closed ? <td colSpan={4} className="muted">Nahar ýok (dynç güni)</td> : SLOTS.map(s => { const c = cell(d.date, s); const ds = c ? dm.get(c.dishId) : null; const over = c && (weekCount.get(`${monday(d.date)}|${c.dishId}`) || 0) > 3;
          return <Fragment key={s}><td style={{ minWidth: 210 }}>
            {edit ? <select value={c?.dishId || ''} onChange={e => setDish(d.date, s, e.target.value)} style={{ borderColor: over ? '#d64545' : ds ? KCOL[ds.kind] : undefined, color: over ? '#d64545' : undefined }}>
              <option value="">—</option>{['Suwuk', 'Gurak'].map(k => <optgroup key={k} label={k}>{dishes.filter(x => x.kind === k && (x.active !== false || x.id === c?.dishId)).map(x => <option key={x.id} value={x.id}>{x.name}{RED.includes(x.protein) ? ` (${x.protein})` : ''}</option>)}</optgroup>)}</select>
              : <span>{ds?.name || '—'}</span>}
            {ds && <small style={{ color: KCOL[ds.kind], marginLeft: 6 }}>{ds.kind}</small>}<ProteinTag p={ds?.protein} />{over && <small style={{ color: '#d64545' }}> · hepdede {weekCount.get(`${monday(d.date)}|${c.dishId}`)}</small>}</td>
            <td className="num">{people(d, s)}</td></Fragment>; })}</tr>)}
    </tbody></table></div>
  </>;
}

/* ---------------- daily head counts ---------------- */
function CountsTab({ ym, monthName, edit, run }: { ym: string; monthName: string; edit: boolean; run: R }) {
  const [g, setG] = useState<any>(null); const [cellF, setCellF] = useState<any | null>(null);
  const load = useCallback(() => { run(async () => setG(await api(`/meals/counts?month=${ym}`))); }, [ym]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  if (!g) return <p className="muted">...</p>;
  const W: any[] = g.workshops;
  const tot = (d: any, k: 'lunch' | 'dinner' | 'away') => W.reduce((t, w) => t + d.rows[w.id][k], 0);
  const saveCell = () => run(async () => { await api('/meals/counts', { method: 'PUT', body: cellF }); setCellF(null); load(); });
  const reset = () => run(async () => { await api('/meals/counts', { method: 'PUT', body: { date: cellF.date, workshopId: cellF.workshopId } }); setCellF(null); load(); });
  const toggleDay = (d: any) => run(async () => { await api('/meals/days', { method: 'PUT', body: { date: d.date, closed: !d.closed } }); load(); });
  const setStd = (w: any, v: string) => run(async () => { await api('/meals/settings', { method: 'PUT', body: { ['std:' + w.id]: v } }); load(); });
  const report = (): Report => ({ title: `Nahar: adam sany, ${monthName}`, subtitle: 'G = günortan, A = agşam, D = daşarda (nahar puly)', sheetName: 'Adam sany',
    head: ['Sene', ...W.flatMap(w => [`${w.name} G`, `${w.name} A`, `${w.name} D`]), 'Günortan', 'Agşam', 'Daşarda'], numCols: Array.from({ length: W.length * 3 + 3 }, (_, i) => i + 1),
    rows: g.days.map((d: any) => [`${d.date} ${DOW3[d.weekday]}`, ...W.flatMap(w => { const c = d.rows[w.id]; return d.closed ? ['', '', ''] : [String(c.lunch), String(c.dinner), c.away ? String(c.away) : '']; }), String(tot(d, 'lunch')), String(tot(d, 'dinner')), String(tot(d, 'away'))]) });
  return <>
    <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}><Exp r={report} file={`Adam sany ${ym}`} />
      <span className="muted">Öýjükde: <b>günortan / agşam</b> adam sany; <b>D</b> = Aşgabatdan daşarda işleýänler (nahar puly). Standart = sehdäki işgärler (tabelde «0» goýlanlar aýrylýar), Gurluşyk = 0. Öýjüge basyp üýtgediň; <b>galyň</b> = el bilen üýtgedilen.</span></div>
    <div className="card tablewrap"><table><thead>
      <tr><th>Sene</th>{W.map(w => <th key={w.id} className="num">{w.name}{w.id === g.sponsor ? ' ★' : ''}</th>)}<th className="num">Günortan</th><th className="num">Agşam</th><th className="num">Daşarda</th><th /></tr>
      <tr><td className="muted">Standart</td>{W.map(w => <td key={w.id} className="num">{edit ? <input style={{ width: 70, textAlign: 'right' }} type="number" min={0} placeholder="awto" defaultValue={g.fixed[w.id]} onBlur={e => e.target.value !== String(g.fixed[w.id] ?? '') && setStd(w, e.target.value)} title="Boş = sehdäki işgär sany (awtomatik)" /> : (g.fixed[w.id] || 'awto')}</td>)}<td colSpan={4} className="muted">boş = awtomatik</td></tr>
    </thead><tbody>
      {g.days.map((d: any) => <tr key={d.date} className={d.closed ? 'st-grey' : d.date === today() ? 'st-orange' : ''} style={d.weekday === 1 ? { borderTop: '2px solid #99a' } : undefined}>
        <td style={{ whiteSpace: 'nowrap' }}>{dd(d.date)} <small className="muted">{DOW3[d.weekday]}</small></td>
        {W.map(w => { const c = d.rows[w.id];
          return <td key={w.id} className="num" style={{ cursor: edit && !d.closed ? 'pointer' : undefined, fontWeight: c.custom ? 700 : 400 }} title={c.note || `standart: ${c.std}`}
            onClick={() => edit && setCellF({ date: d.date, workshopId: w.id, wsName: w.name, std: c.std, lunch: c.custom ? c.lunch : '', dinner: c.custom ? c.dinner : '', away: c.away || '', note: c.note || '' })}>
            {d.closed ? '—' : `${c.lunch} / ${c.dinner}`}{c.away ? <small style={{ color: '#c07a1a' }}> D{c.away}</small> : null}</td>; })}
        <td className="num"><b>{tot(d, 'lunch')}</b></td><td className="num"><b>{tot(d, 'dinner')}</b></td><td className="num">{tot(d, 'away') || ''}</td>
        <td className="actions">{edit && <button onClick={() => toggleDay(d)} title={d.closed ? 'Nahar bişiriljek gün et' : 'Bu gün nahar bişirilmeýär'}>{d.closed ? 'Aç' : 'Nahar ýok'}</button>}</td></tr>)}
    </tbody></table></div>
    {cellF && <div className="modal" onClick={() => setCellF(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
      <h2>{cellF.wsName}: {cellF.date}</h2><p className="muted">Standart adam sany: <b>{cellF.std}</b>. Boş goýsaňyz standart alynýar.</p>
      <div className="grid2">
        <label>Günortan<input type="number" min={0} value={cellF.lunch} placeholder={String(cellF.std)} onChange={e => setCellF({ ...cellF, lunch: e.target.value })} autoFocus /></label>
        <label>Agşam<input type="number" min={0} value={cellF.dinner} placeholder={String(cellF.std)} onChange={e => setCellF({ ...cellF, dinner: e.target.value })} /></label>
        <label>Daşarda (gurnama / gurluşyk, nahar puly)<input type="number" min={0} value={cellF.away} placeholder="0" onChange={e => setCellF({ ...cellF, away: e.target.value })} /></label>
        <label>Bellik<input value={cellF.note} onChange={e => setCellF({ ...cellF, note: e.target.value })} placeholder="mysal: 4 adam Daşoguzda gurnamada" /></label></div>
      <div className="row end"><button onClick={() => setCellF(null)}>Ýatyr</button><button onClick={reset}>Standarta gaýtar</button><button className="primary" onClick={saveCell}>Ýatda sakla</button></div></div></div>}
  </>;
}

/* ---------------- products needed for a day / period ---------------- */
function NeedsTab({ sponsor, run }: { sponsor: number; run: R }) {
  const [from, setFrom] = useState(today()); const [to, setTo] = useState(today()); const [d, setD] = useState<any>(null); const [order, setOrder] = useState<any[] | null>(null);
  useEffect(() => { run(async () => setD(await api(`/meals/needs?from=${from}&to=${to}`))); }, [from, to]);   // eslint-disable-line react-hooks/exhaustive-deps
  const quick = (f: string, t: string) => { setFrom(f); setTo(t); };
  const period = d ? (d.from === d.to ? `${d.from} (${DOW[wd(d.from)]})` : `${d.from} – ${d.to}`) : '';
  const meals = d ? d.meals.filter((m: any) => m.dishName && m.people > 0) : [];
  const portions = meals.reduce((t: number, m: any) => t + m.people, 0);
  const mealTitle = (m: any) => `${m.date} ${DOW[m.weekday]}, ${m.slot}: ${m.dishName} — ${m.people} adam (${m.byWorkshop.filter((w: any) => w.n).map((w: any) => `${w.name} ${w.n}`).join(', ')})`;
  // full list with prices and stock (for the office)
  const report = (): Report | null => d && ({ title: `Nahar üçin gerekli önümler: ${period}`, sheetName: 'Jemi önümler', subtitle: meals.map((m: any) => `${dd(m.date)} ${m.slot}: ${m.dishName} (${m.people})`).join(' · ').slice(0, 500),
    head: ['Önüm', 'Gerek', 'Birlik', 'Ammarda', 'Satyn almaly', 'Baha', 'Jemi'], numCols: [1, 3, 4, 5, 6], rows: d.totals.map((x: any) => [x.name, q3(x.qty), x.unit, q3(x.stock), q3(x.toBuy), fmt(x.price), fmt(x.cost)]),
    summary: [['Jemi (çaklama)', m2(d.cost)], ['Nahar sany', String(meals.length)], ['Portsiýa', String(portions)]],
    sections: meals.map((m: any) => ({ title: mealTitle(m), sheet: `${dd(m.date)} ${m.slot}`, head: ['Önüm', '1 adama', 'Jemi mukdar', 'Birlik', 'Bahasy'], numCols: [1, 2, 4], rows: m.items.map((i: any) => [i.name, q3(i.perPerson), q3(i.qty), i.unit, fmt(i.cost)]) })) });
  // for the cook: what to cook and how much of each product, no prices
  const cook = (): Report | null => d && ({ title: `Aşpez üçin: ${period}`, sheetName: 'Aşpez üçin', subtitle: `${meals.length} nahar · ${portions} portsiýa`,
    head: ['Önüm', 'Jemi mukdar', 'Birlik'], numCols: [1], rows: d.totals.map((x: any) => [x.name, q3(x.qty), x.unit]),
    sections: meals.map((m: any) => ({ title: mealTitle(m), sheet: `${dd(m.date)} ${m.slot}`, head: ['Önüm', '1 adama', 'Jemi mukdar', 'Birlik'], numCols: [1, 2], rows: m.items.map((i: any) => [i.name, q3(i.perPerson), q3(i.qty), i.unit]) })) });
  const t = today();
  return <>
    <div className="filters" style={{ flexWrap: 'wrap' }}>
      <button onClick={() => quick(t, t)}>Şu gün</button><button onClick={() => quick(addDays(t, 1), addDays(t, 1))}>Ertir</button><button onClick={() => quick(monday(t), addDays(monday(t), 6))}>Şu hepde</button><button onClick={() => quick(addDays(monday(t), 7), addDays(monday(t), 13))}>Indiki hepde</button>
      <label>Başlap<input type="date" value={from} onChange={e => e.target.value && setFrom(e.target.value)} /></label><label>Çenli<input type="date" value={to} onChange={e => e.target.value && setTo(e.target.value)} /></label></div>
    <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
      <Exp r={report} file={`Gerekli onumler ${from}`} />
      <Exp r={cook} label="Aşpez üçin" file={`Aspez ucin ${from}`} />
      {can('orders', 'add') && d && <button className="primary" disabled={!d.totals.some((x: any) => x.toBuy > 0)} onClick={() => setOrder(d.totals.filter((x: any) => x.toBuy > 0).map((x: any) => ({ productId: x.productId, name: x.name, unit: x.unit, qty: x.toBuy })))}><Icon name="cart" size={16} />Ýetmeýänlere talap döret</button>}</div>
    {!d ? <p className="muted">...</p> : <>
      <div className="cards"><div className="card kpi"><div>Önümleriň jemi bahasy (çaklama)<div className="stat">{m2(d.cost)}</div></div></div>
        <div className="card kpi"><div>Portsiýa<div className="stat">{portions}</div></div></div>
        <div className="card kpi"><div>Satyn almaly önüm<div className="stat">{d.totals.filter((x: any) => x.toBuy > 0).length}</div><span className="muted">ammarda ýetmeýär</span></div></div></div>
      {d.meals.some((m: any) => !m.dishName && !m.closed) && <p className="error">Käbir günlerde menýu ýok: «Aýlyk menýu» bölüminde nahar saýlaň.</p>}
      <h3>Jemi gerekli önümler</h3>
      <div className="card tablewrap"><table><thead><tr><th>Önüm</th><th className="num">Gerek</th><th>Birlik</th><th className="num">Ammarda</th><th className="num">Satyn almaly</th><th className="num">Baha</th><th className="num">Jemi</th></tr></thead>
        <tbody>{d.totals.map((x: any) => <tr key={x.productId} className={x.toBuy > 0 ? 'st-red' : ''}><td>{x.name}</td><td className="num"><b>{q3(x.qty)}</b></td><td>{x.unit}</td><td className="num">{q3(x.stock)}</td><td className="num">{x.toBuy > 0 ? <b>{q3(x.toBuy)}</b> : '—'}</td><td className="num">{fmt(x.price)}</td><td className="num">{fmt(x.cost)}</td></tr>)}
          {!d.totals.length && <tr><td colSpan={7} className="muted">Maglumat ýok</td></tr>}</tbody></table></div>
      <h3>Nahar boýunça</h3>
      <div className="cards" style={{ alignItems: 'stretch' }}>{d.meals.filter((m: any) => m.dishName || !m.closed).map((m: any) => <div key={m.date + m.slot} className="card" style={{ minWidth: 260, flex: '1 1 260px' }}>
        <b>{dd(m.date)} {DOW3[m.weekday]} · {m.slot}</b><div style={{ color: m.kind ? KCOL[m.kind] : undefined }}>{m.closed ? 'Nahar ýok' : m.dishName || '— menýu ýok'} {m.kind && <small>({m.kind})</small>}<ProteinTag p={m.protein} /></div>
        <div className="muted">{m.people} adam: {m.byWorkshop.filter((w: any) => w.n).map((w: any) => `${w.name} ${w.n}`).join(', ')}</div>
        {m.items.length > 0 && <table style={{ marginTop: 6 }}><tbody>{m.items.map((i: any) => <tr key={i.productId}><td>{i.name}</td><td className="num">{q3(i.qty)} {i.unit}</td></tr>)}</tbody></table>}</div>)}</div>
    </>}
    {order && <OrderModal rows={order} sponsor={sponsor} onClose={() => setOrder(null)} run={run} />}
  </>;
}

/* ---------------- food used per day (subtracted from the stock) ---------------- */
function UseTab({ edit, run }: { edit: boolean; run: R }) {
  const [date, setDate] = useState(today()); const [d, setD] = useState<any>(null); const [vals, setVals] = useState<Record<number, string>>({}); const [hist, setHist] = useState<any[]>([]);
  const [extra, setExtra] = useState(''); const [products, setProducts] = useState<any[]>([]);
  const load = useCallback(() => run(async () => {
    const [r, h, p] = await Promise.all([api(`/meals/uses/day?date=${date}`), api(`/meals/uses?from=${addDays(date, -30)}&to=${addDays(date, 30)}`), api('/meals/products')]);
    setD(r); setProducts(p); setVals(Object.fromEntries(r.items.map((i: any) => [i.productId, i.used == null ? '' : String(i.used)]))); setHist(h);
  }), [date]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const fillPlan = () => setVals(Object.fromEntries(d.items.map((i: any) => [i.productId, i.planned ? String(Math.round(i.planned * 1000) / 1000) : vals[i.productId] || ''])));
  const save = () => run(async () => { await api('/meals/uses/day', { method: 'PUT', body: { date, items: Object.entries(vals).filter(([, v]) => +v > 0).map(([k, v]) => ({ productId: +k, qty: +v })) } }); load(); });
  const addRow = () => { const p = products.find(x => String(x.id) === extra); if (!p || d.items.some((i: any) => i.productId === p.id)) return; setD({ ...d, items: [...d.items, { productId: p.id, name: p.name, unit: p.unit, planned: 0, used: null, stock: p.stock }] }); setExtra(''); };
  const days = useMemo(() => { const m = new Map<string, { n: number; giris: number }>(); for (const u of hist) { const x = m.get(u.date) || { n: 0, giris: 0 }; if (u.kind === 'Giriş') x.giris++; else x.n++; m.set(u.date, x); } return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])); }, [hist]);
  const pn = (id: number) => products.find(p => p.id === id);
  const report = (): Report | null => d && ({ title: `Sarp edilen önümler: ${date}`, subtitle: d.meals.map((m: any) => `${m.slot}: ${m.dishName || '—'} (${m.people} adam)`).join(' · '),
    head: ['Önüm', 'Hasaplanan', 'Sarp edilen', 'Birlik', 'Ammarda galan'], numCols: [1, 2, 4], rows: d.items.map((i: any) => [i.name, q3(i.planned), vals[i.productId] || '', i.unit, q3(i.stock)]) });
  return <>
    <div className="filters" style={{ flexWrap: 'wrap' }}><button onClick={() => setDate(addDays(date, -1))}>‹</button><input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} /><button onClick={() => setDate(addDays(date, 1))}>›</button>
      {edit && d && <button onClick={fillPlan}>Hasaplanany goý</button>}{edit && <button className="primary" onClick={save}>Ýatda sakla</button>}<Exp r={report} file={`Sarp ${date}`} /></div>
    <p className="muted">Şol gün hakykatda näçe önüm sarp edilenini ýazyň: ammardaky galyndydan aýrylýar we portsiýa bahasy şundan hasaplanýar. Ýazylmadyk günler menýu × adam sany boýunça hasaplanýar.</p>
    {d && <>
      <div className="row" style={{ marginBottom: 6 }}>{d.meals.map((m: any) => <span key={m.slot} className="chip">{m.slot}: {m.dishName || '—'} · {m.people} adam</span>)}{d.saved ? <span className="chip" style={{ background: '#2e9e5b33' }}>Ýazyldy</span> : <span className="chip" style={{ background: '#d6454533' }}>Entek ýazylmady</span>}</div>
      <div className="card tablewrap"><table><thead><tr><th>Önüm</th><th className="num">Hasaplanan (menýu × adam)</th><th style={{ width: 150 }}>Sarp edilen</th><th>Birlik</th><th className="num">Ammarda (şu wagt)</th></tr></thead><tbody>
        {d.items.map((i: any) => <tr key={i.productId}><td>{i.name}</td><td className="num">{q3(i.planned)}</td>
          <td>{edit ? <input type="number" step="any" min={0} value={vals[i.productId] ?? ''} placeholder={i.planned ? q3(i.planned) : ''} onChange={e => setVals({ ...vals, [i.productId]: e.target.value })} /> : vals[i.productId]}</td><td>{i.unit}</td>
          <td className={'num' + (i.stock < 0 ? ' neg' : '')}>{q3(i.stock)}</td></tr>)}
        {!d.items.length && <tr><td colSpan={5} className="muted">Bu gün üçin menýu ýok</td></tr>}</tbody></table></div>
      {edit && <div className="row" style={{ marginTop: 6 }}><select value={extra} onChange={e => setExtra(e.target.value)}><option value="">+ başga önüm goş</option>{products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select><button onClick={addRow} disabled={!extra}>Goş</button></div>}
    </>}
    <h3>Soňky ýazgylar</h3>
    <div className="card tablewrap"><table><thead><tr><th>Sene</th><th>Ýazgy</th><th /></tr></thead><tbody>
      {days.map(([dt, x]) => <tr key={dt} className={dt === date ? 'st-orange' : ''}><td>{dt} <small className="muted">{DOW3[wd(dt)]}</small></td><td>{x.n ? `${x.n} önüm sarp edildi` : ''}{x.giris ? `${x.n ? ' · ' : ''}${x.giris} giriş` : ''}</td><td className="actions"><button onClick={() => setDate(dt)}>Aç</button></td></tr>)}
      {!days.length && <tr><td colSpan={3} className="muted">Ýazgy ýok</td></tr>}</tbody></table></div>
    {hist.some(u => u.kind === 'Giriş') && <p className="muted">Giriş ýazgylary: {hist.filter(u => u.kind === 'Giriş').map(u => `${u.date} ${pn(u.productId)?.name || ''} +${q3(u.qty)}`).join(' · ')}</p>}
  </>;
}

/* ---------------- canteen stock ---------------- */
function StockTab({ products, reload, sponsor, edit, add, del, run }: { products: any[]; reload: () => void; sponsor: number; edit: boolean; add: boolean; del: boolean; run: R }) {
  const [purch, setPurch] = useState<any[]>([]); const [inF, setInF] = useState<any | null>(null); const [order, setOrder] = useState<any[] | null>(null); const [q, setQ] = useState(''); const [uses, setUses] = useState<any[]>([]);
  useEffect(() => { run(async () => { const [p, u] = await Promise.all([api('/meals/purchases'), api('/meals/uses')]); setPurch(p); setUses(u.filter((x: any) => x.kind === 'Giriş')); }); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const rows = products.filter(p => !q || p.name.toLowerCase().includes(q.toLowerCase()));
  const value = products.reduce((t, p) => t + (p.value || 0), 0);
  const saveIn = () => run(async () => { await api('/meals/uses', { method: 'POST', body: { ...inF, kind: 'Giriş' } }); setInF(null); reload(); setUses((await api('/meals/uses')).filter((x: any) => x.kind === 'Giriş')); });
  const report = (): Report => ({ title: 'Nahar ammary (nahar harytlary)', sheetName: 'Ammar', subtitle: `Jemi gymmaty: ${m2(value)}`,
    head: ['Önüm', 'Birlik', 'Satyn alnan', 'Giriş', 'Sarp edilen', 'Galyndy', 'Orta baha', 'Gymmaty', 'Iň az'], numCols: [2, 3, 4, 5, 6, 7, 8],
    rows: products.map(p => [p.name, p.unit, q3(p.bought), q3(p.added), q3(p.used), q3(p.stock), fmt(p.unitCost), fmt(p.value), p.minQty ? q3(p.minQty) : '']),
    sections: [{ title: 'Satyn alyşlar (Talaplar arkaly)', sheet: 'Satyn alyşlar', head: ['Sene', 'Önüm', 'Mukdar', 'Birlik', 'Baha', 'Jemi', 'Talap'], numCols: [2, 4, 5], rows: purch.map(x => [x.date || '', x.name, q3(x.qty), x.unit || '', fmt(x.price), fmt(x.total), x.orderId ? 'T-' + String(x.orderId).padStart(4, '0') : '']) }] });
  const low = products.filter(p => p.low || p.stock < 0);
  return <>
    <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
      <input placeholder="Gözle..." value={q} onChange={e => setQ(e.target.value)} style={{ width: 180 }} />
      {add && <button onClick={() => setInF({ date: today(), productId: '', qty: '', note: 'Başlangyç galyndy' })}><Icon name="plus" size={16} />Giriş (galyndy / sowgat)</button>}
      {can('orders', 'add') && <button className="primary" onClick={() => setOrder((low.length ? low : products.filter(p => p.minQty)).map(p => ({ productId: p.id, name: p.name, unit: p.unit, qty: Math.max(0, (p.minQty || 0) * 2 - p.stock) })))}><Icon name="cart" size={16} />Talap döret{low.length ? ` (az galan ${low.length})` : ''}</button>}
      <Exp r={report} file="Nahar ammary" />
      <span className="muted">Satyn alnan (Talaplar) + giriş − gündelik sarp = galyndy. Önümiň «iň az» mukdaryny «Naharlar we önümler» bölüminde goýuň.</span></div>
    <div className="cards"><div className="card kpi"><div>Ammaryň gymmaty<div className="stat">{m2(value)}</div></div></div><div className="card kpi"><div>Az galan / minus<div className={'stat' + (low.length ? ' neg' : '')}>{low.length}</div></div></div></div>
    <div className="card tablewrap"><table><thead><tr><th>Önüm</th><th>Birlik</th><th className="num">Satyn alnan</th><th className="num">Giriş</th><th className="num">Sarp edilen</th><th className="num">Galyndy</th><th className="num">Orta baha</th><th className="num">Gymmaty</th><th>Soňky satyn alyş</th></tr></thead><tbody>
      {rows.map(p => <tr key={p.id} className={p.stock < 0 || p.low ? 'st-red' : ''}><td>{p.name}</td><td>{p.unit}</td><td className="num">{q3(p.bought)}</td><td className="num">{p.added ? q3(p.added) : ''}</td><td className="num">{q3(p.used)}</td>
        <td className="num"><b>{q3(p.stock)}</b>{p.minQty ? <small className="muted"> / {q3(p.minQty)}</small> : null}</td><td className="num">{fmt(p.unitCost)}</td><td className="num">{fmt(p.value)}</td><td>{p.lastDate ? `${p.lastDate} · ${fmt(p.lastPrice)}` : <span className="muted">—</span>}</td></tr>)}
    </tbody></table></div>
    <h3>Satyn alyşlar (Talaplar arkaly)</h3>
    <div className="card tablewrap"><table><thead><tr><th>Sene</th><th>Önüm</th><th className="num">Mukdar</th><th className="num">Baha</th><th className="num">Jemi</th><th>Talap</th></tr></thead><tbody>
      {purch.slice(0, 200).map(x => <tr key={x.id}><td>{x.date}</td><td>{x.name}</td><td className="num">{q3(x.qty)} {x.unit}</td><td className="num">{fmt(x.price)}</td><td className="num">{fmt(x.total)}</td><td>{x.orderId ? <a className="link" href={`/orders/${x.orderId}`}>T-{String(x.orderId).padStart(4, '0')}</a> : ''}</td></tr>)}
      {!purch.length && <tr><td colSpan={6} className="muted">Entek satyn alyş ýok. «Talap döret» ýa-da «Talaplar → Talap ýaz» (Nirä: 🍲 Nahar ammary).</td></tr>}</tbody></table></div>
    {uses.length > 0 && <><h3>Girişler</h3><div className="card tablewrap"><table><tbody>{uses.map(u => <tr key={u.id}><td>{u.date}</td><td>{products.find(p => p.id === u.productId)?.name}</td><td className="num">+{q3(u.qty)}</td><td>{u.note}</td>
      <td className="actions">{del && <button className="icon danger" onClick={() => confirm('Pozmalymy?') && run(async () => { await api(`/meals/uses/${u.id}`, { method: 'DELETE' }); reload(); setUses(uses.filter(x => x.id !== u.id)); })}><Icon name="trash" size={14} /></button>}</td></tr>)}</tbody></table></div></>}
    {inF && <div className="modal" onClick={() => setInF(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
      <h2>Ammara giriş</h2><p className="muted">Satyn alyşsyz gelen önüm: başlangyç galyndy, sanaw düzedişi, sowgat. Satyn alnan önümler «Talaplar» arkaly ýazylýar.</p>
      <div className="grid2"><label>Önüm *<select value={inF.productId} onChange={e => setInF({ ...inF, productId: e.target.value })}><option value="">—</option>{products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}</select></label>
        <label>Mukdary *<input type="number" step="any" value={inF.qty} onChange={e => setInF({ ...inF, qty: e.target.value })} /></label>
        <label>Sene<input type="date" value={inF.date} onChange={e => setInF({ ...inF, date: e.target.value })} /></label><label>Bellik<input value={inF.note} onChange={e => setInF({ ...inF, note: e.target.value })} /></label></div>
      <div className="row end"><button onClick={() => setInF(null)}>Ýatyr</button><button className="primary" onClick={saveIn}>Ýatda sakla</button></div></div></div>}
    {order && <OrderModal rows={order} sponsor={sponsor} onClose={() => setOrder(null)} run={run} />}
    {!edit && null}
  </>;
}

/* ---------------- dishes and products ---------------- */
function DishesTab({ dishes, products, reload, add, edit, del, run }: { dishes: any[]; products: any[]; reload: () => void; add: boolean; edit: boolean; del: boolean; run: R }) {
  const [f, setF] = useState<any | null>(null); const [pf, setPf] = useState<any | null>(null); const [n, setN] = useState('50'); const [show, setShow] = useState<'active' | 'all'>('active');
  const pm = new Map(products.map(p => [p.id, p]));
  const saveDish = () => run(async () => { await api(f.id ? `/meals/dishes/${f.id}` : '/meals/dishes', { method: f.id ? 'PUT' : 'POST', body: f }); setF(null); reload(); });
  const saveProd = () => run(async () => { await api(pf.id ? `/meals/products/${pf.id}` : '/meals/products', { method: pf.id ? 'PUT' : 'POST', body: pf }); setPf(null); reload(); });
  const defaults = (update: boolean) => run(async () => {
    if (update && !confirm('Standart naharlar täzelensin? Standart atly naharlaryň önümleri standarta gaýdar; hamyrly we köne etli naharlar «ulanylmaýar» bolar.')) return;
    const r = await api('/meals/defaults', { method: 'POST', body: { update } }); reload(); alert(`${r.added} täze nahar goşuldy${update ? `, ${r.updated} täzelendi, ${r.retired} öçürildi` : ''}.`);
  });
  const unitCost = (id: number) => pm.get(id)?.unitCost || pm.get(id)?.price || 0;
  const fCost = f ? (f.ingredients || []).reduce((t: number, i: any) => t + (+i.qty || 0) * unitCost(+i.productId), 0) : 0;
  const people = Math.max(1, +n || 1);
  const ingRows = (d: any, withPrice: boolean) => (d.ingredients || []).map((i: any) => { const p = pm.get(i.productId); const row = [p?.name || '?', q3(i.qty), q3(i.qty * people), p?.unit || '']; return withPrice ? [...row, fmt(i.qty * people * unitCost(i.productId))] : row; });
  const visible = dishes.filter(d => show === 'all' || d.active !== false);
  const oneDish = (d: any): Report => ({ title: `${d.name} (${d.kind}${RED.includes(d.protein) ? ', ' + d.protein : ''})`, subtitle: `${people} adam üçin`, sheetName: d.name,
    head: ['Önüm', '1 adama', `${people} adama`, 'Birlik'], numCols: [1, 2], rows: ingRows(d, false), summary: d.note ? [['Bellik', d.note]] : undefined });
  const allDishes = (): Report => ({ title: `Naharlar we önümleri (${people} adam üçin)`, sheetName: 'Naharlar',
    head: ['Nahar', 'Görnüşi', 'Esasy', '1 adama baha'], numCols: [3], rows: visible.map(d => [d.name, d.kind, d.protein || 'Towuk', fmt(d.cost)]),
    sections: visible.map(d => ({ title: `${d.name} (${d.kind})`, sheet: d.name, head: ['Önüm', '1 adama', `${people} adama`, 'Birlik', 'Bahasy'], numCols: [1, 2, 4], rows: ingRows(d, true) })) });
  const prodReport = (): Report => ({ title: 'Nahar önümleri we bahalary', sheetName: 'Önümler', head: ['Önüm', 'Birlik', 'Baha (el bilen)', 'Orta satyn alyş bahasy', 'Iň az', 'Bellik'], numCols: [2, 3, 4], rows: products.map(p => [p.name, p.unit, fmt(p.price || 0), p.avgPrice ? fmt(p.avgPrice) : '', p.minQty ? q3(p.minQty) : '', p.note || '']) });
  return <>
    <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
      {add && <button className="primary" onClick={() => setF({ name: '', kind: 'Suwuk', protein: 'Towuk', active: true, note: '', ingredients: [{ productId: '', qty: '' }] })}><Icon name="plus" size={16} />Nahar goş</button>}
      {add && <button onClick={() => setPf({ name: '', unit: 'kg', price: '', minQty: '', note: '' })}><Icon name="plus" size={16} />Önüm goş</button>}
      {add && <button onClick={() => defaults(false)}>Standart naharlary ýükle</button>}
      {edit && <button onClick={() => defaults(true)}>Standart naharlary täzele</button>}
      <label className="row" style={{ gap: 4 }}>Çap üçin adam sany<input type="number" min={1} value={n} onChange={e => setN(e.target.value)} style={{ width: 80 }} /></label>
      <Exp r={allDishes} label="Ähli naharlar" file="Naharlar" />
      <select value={show} onChange={e => setShow(e.target.value as any)}><option value="active">Diňe ulanylýanlar</option><option value="all">Hemmesi (öçürilenler hem)</option></select></div>
    <p className="muted">Mukdarlar <b>1 adam üçin</b> (kg, l, sany). Baha: satyn alnan bolsa orta satyn alyş bahasy, ýogsam el bilen ýazylan baha. Gurak naharlar diňe gazanda bişirilýänler (palaw, greçka, wirmişel palaw...). <b style={{ color: PCOL.Et }}>Et</b> / <b style={{ color: PCOL.Süňk }}>Süňk</b> naharlar menýuda hepdede 1 gezek.</p>
    <div className="cards" style={{ alignItems: 'flex-start' }}>
      {['Suwuk', 'Gurak'].map(k => <div key={k} className="card" style={{ flex: '1 1 460px' }}><h3 style={{ marginTop: 0, color: KCOL[k] }}>{k} naharlar ({dishes.filter(d => d.kind === k && d.active !== false).length})</h3>
        <div className="tablewrap"><table><thead><tr><th>Nahar</th><th>Önümler (1 adama)</th><th className="num">1 adama baha</th><th /></tr></thead><tbody>
          {visible.filter(d => d.kind === k).map(d => <tr key={d.id} className={d.active === false ? 'st-grey' : ''}><td><b>{d.name}</b><ProteinTag p={d.protein} />{d.active === false && <small className="muted"> (ulanylmaýar)</small>}</td>
            <td><small>{(d.ingredients || []).map((i: any) => `${pm.get(i.productId)?.name || '?'} ${q3(i.qty)} ${pm.get(i.productId)?.unit || ''}`).join(', ')}</small></td><td className="num">{fmt(d.cost)}</td>
            <td className="actions" style={{ whiteSpace: 'nowrap' }}>
              <button className="icon" title={`Çap et (${people} adam)`} onClick={() => printReport(oneDish(d))}><Icon name="file" size={16} /></button>
              <button className="icon" title="Excel" onClick={() => downloadXlsx(oneDish(d))}>X</button>
              {edit && <button className="icon" title="Üýtget" onClick={() => setF({ ...d, protein: d.protein || 'Towuk', note: d.note || '', ingredients: (d.ingredients || []).map((i: any) => ({ ...i })) })}><Icon name="edit" size={16} /></button>}
              {del && <button className="icon danger" title="Poz" onClick={() => confirm(`"${d.name}" pozulsynmy?`) && run(async () => { await api(`/meals/dishes/${d.id}`, { method: 'DELETE' }); reload(); })}><Icon name="trash" size={16} /></button>}</td></tr>)}
        </tbody></table></div></div>)}
    </div>
    <div className="row" style={{ marginTop: 12 }}><h3 style={{ margin: 0 }}>Önümler we bahalary</h3><Exp r={prodReport} file="Nahar onumleri" /></div>
    <div className="card tablewrap"><table><thead><tr><th>Önüm</th><th>Birlik</th><th className="num">Baha (el bilen)</th><th className="num">Orta satyn alyş bahasy</th><th className="num">Iň az (ammar)</th><th>Bellik</th><th /></tr></thead><tbody>
      {products.map(p => <tr key={p.id}><td>{p.name}</td><td>{p.unit}</td><td className="num">{fmt(p.price || 0)}</td><td className="num">{p.avgPrice ? fmt(p.avgPrice) : '—'}</td><td className="num">{p.minQty ? q3(p.minQty) : ''}</td><td>{p.note}</td>
        <td className="actions">{edit && <button className="icon" onClick={() => setPf({ ...p, price: p.price ?? '', minQty: p.minQty ?? '', note: p.note || '' })}><Icon name="edit" size={16} /></button>}
          {del && <button className="icon danger" onClick={() => confirm(`"${p.name}" pozulsynmy?`) && run(async () => { await api(`/meals/products/${p.id}`, { method: 'DELETE' }); reload(); })}><Icon name="trash" size={16} /></button>}</td></tr>)}
      {!products.length && <tr><td colSpan={7} className="muted">Önüm ýok</td></tr>}</tbody></table></div>
    {f && <div className="modal" onClick={() => setF(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
      <h2>{f.id ? 'Üýtget' : 'Täze'}: nahar</h2>
      <div className="grid2">
        <label>Ady *<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} autoFocus /></label>
        <label>Görnüşi<select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option>Suwuk</option><option value="Gurak">Gurak (gazanda)</option></select></label>
        <label>Esasy önümi<select value={f.protein} onChange={e => setF({ ...f, protein: e.target.value })}>{PROTEINS.map(p => <option key={p}>{p}</option>)}</select></label>
        <label>Bellik<input value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></label>
        <label>Ulanylýar<input type="checkbox" checked={f.active !== false} onChange={e => setF({ ...f, active: e.target.checked })} /></label></div>
      <h3>Önümler (1 adam üçin)</h3>
      <table><tbody>{f.ingredients.map((i: any, k: number) => <tr key={k}>
        <td><select value={i.productId} onChange={e => { const a = [...f.ingredients]; a[k] = { ...i, productId: e.target.value }; setF({ ...f, ingredients: a }); }}><option value="">— önüm —</option>{products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></td>
        <td><input type="number" step="any" min={0} style={{ width: 100 }} value={i.qty} onChange={e => { const a = [...f.ingredients]; a[k] = { ...i, qty: e.target.value }; setF({ ...f, ingredients: a }); }} /> {pm.get(+i.productId)?.unit || ''}</td>
        <td><button className="icon danger" onClick={() => setF({ ...f, ingredients: f.ingredients.filter((_: any, j: number) => j !== k) })}><Icon name="trash" size={14} /></button></td></tr>)}</tbody></table>
      <div className="row" style={{ marginTop: 6 }}><button onClick={() => setF({ ...f, ingredients: [...f.ingredients, { productId: '', qty: '' }] })}><Icon name="plus" size={14} />Önüm goş</button><span className="muted">1 adama: <b>{fmt(fCost)} TMT</b></span></div>
      <div className="row end"><button onClick={() => setF(null)}>Ýatyr</button><button className="primary" onClick={saveDish}>Ýatda sakla</button></div></div></div>}
    {pf && <div className="modal" onClick={() => setPf(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
      <h2>{pf.id ? 'Üýtget' : 'Täze'}: önüm</h2>
      <div className="grid2"><label>Ady *<input value={pf.name} onChange={e => setPf({ ...pf, name: e.target.value })} autoFocus /></label>
        <label>Birlik<select value={pf.unit} onChange={e => setPf({ ...pf, unit: e.target.value })}>{['kg', 'l', 'sany', 'gap', 'bukja'].map(u => <option key={u}>{u}</option>)}</select></label>
        <label>Baha (TMT / birlik)<input type="number" step="any" value={pf.price} onChange={e => setPf({ ...pf, price: e.target.value })} /><small>Satyn alnandan soň orta satyn alyş bahasy ulanylýar</small></label>
        <label>Iň az mukdar (ammarda)<input type="number" step="any" value={pf.minQty} onChange={e => setPf({ ...pf, minQty: e.target.value })} /></label>
        <label>Bellik<input value={pf.note} onChange={e => setPf({ ...pf, note: e.target.value })} /></label></div>
      <div className="row end"><button onClick={() => setPf(null)}>Ýatyr</button><button className="primary" onClick={saveProd}>Ýatda sakla</button></div></div></div>}
  </>;
}

/* ---------------- other canteen expenses (not food) ---------------- */
function ExpTab({ ym, monthName, ws, add, edit, del, run }: { ym: string; monthName: string; ws: any[]; add: boolean; edit: boolean; del: boolean; run: R }) {
  const [rows, setRows] = useState<any[]>([]); const [users, setUsers] = useState<any[]>([]); const [f, setF] = useState<any | null>(null);
  const load = useCallback(() => { run(async () => setRows(await api(`/meals/expenses?month=${ym}`))); }, [ym]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); api('/users').then(setUsers).catch(() => {}); }, [load]);
  const save = () => run(async () => { await api(f.id ? `/meals/expenses/${f.id}` : '/meals/expenses', { method: f.id ? 'PUT' : 'POST', body: { ...f, forMonth: f.forMonth || null } }); setF(null); load(); });
  const total = rows.reduce((t, r) => t + r.amount, 0), away = rows.filter(r => r.category === 'Ýoldaky nahar puly').reduce((t, r) => t + r.amount, 0);
  const uname = (id: any) => users.find(u => u.id === id)?.fullName;
  const kassa = (r: any) => (r.paidById ? `${uname(r.paidById) || '#' + r.paidById} (${r.payAccount})` : ws.find(w => w.id === r.workshopId)?.name || 'Seh kassasy');
  const report = (): Report => ({ title: `Nahar: beýleki çykdajylar, ${monthName}`, head: ['Sene', 'Çykdajy', 'Düşündiriş', 'Mukdary', 'Kassa'], numCols: [3], rows: rows.map(r => [r.date, r.category, r.title || '', fmt(r.amount), kassa(r)]), summary: [['Jemi', m2(total)], ['Ýoldaky nahar puly', m2(away)]] });
  return <>
    <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>{add && <button className="primary" onClick={() => setF({ date: today(), forMonth: '', category: EXP_CATS[0], title: '', amount: '', workshopId: '', paidById: '', payAccount: 'Iş', note: '' })}><Icon name="plus" size={16} />Çykdajy goş</button>}<Exp r={report} file={`Nahar cykdajy ${ym}`} />
      <span className="muted"><b>Azyk</b> bu ýere ýazylmaýar: ol «Talaplar» arkaly satyn alynýar we ammara girýär. Bu ýerde gaz, gap-gaç, arassaçylyk we daşardakylara berlen nahar puly. Merkezi ofisiň (ýa-da saýlanan adamyň) kassasyndan aýrylýar.</span></div>
    <div className="cards"><div className="card kpi"><div>{monthName}: jemi<div className="stat">{m2(total)}</div></div></div><div className="card kpi"><div>Portsiýa bahasyna goşulýan<div className="stat">{m2(total - away)}</div></div></div><div className="card kpi"><div>Ýoldaky nahar puly<div className="stat">{m2(away)}</div></div></div></div>
    <div className="card tablewrap"><table><thead><tr><th>Sene</th><th>Çykdajy</th><th>Düşündiriş</th><th className="num">Mukdary</th><th>Kassa</th><th /></tr></thead><tbody>
      {rows.map(r => <tr key={r.id}><td>{r.date}{r.forMonth && r.forMonth !== r.date.slice(0, 7) ? <small className="muted"> ({r.forMonth} üçin)</small> : null}</td><td>{r.category}</td><td>{r.title}</td><td className="num">{m2(r.amount)}</td><td>{kassa(r)}</td>
        <td className="actions">{edit && <button className="icon" onClick={() => setF(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? ''])))}><Icon name="edit" size={16} /></button>}
          {del && <button className="icon danger" onClick={() => confirm('Pozmalymy?') && run(async () => { await api(`/meals/expenses/${r.id}`, { method: 'DELETE' }); load(); })}><Icon name="trash" size={16} /></button>}</td></tr>)}
      {!rows.length && <tr><td colSpan={6} className="muted">Bu aýda çykdajy ýok</td></tr>}</tbody></table></div>
    {f && <div className="modal" onClick={() => setF(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
      <h2>{f.id ? 'Üýtget' : 'Täze'}: nahar çykdajysy</h2>
      <div className="grid2">
        <label>Çykdajy<select value={f.category} onChange={e => setF({ ...f, category: e.target.value })}>{EXP_CATS.map(c => <option key={c}>{c}</option>)}{!EXP_CATS.includes(f.category) && <option>{f.category}</option>}</select></label>
        <label>Mukdary (TMT) *<input type="number" step="any" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} autoFocus /></label>
        <label>Sene<input type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></label>
        <label>Haýsy aý üçin (boş = töleg aýy)<input type="month" value={f.forMonth} onChange={e => setF({ ...f, forMonth: e.target.value })} /></label>
        <label className="full">Düşündiriş<input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="mysal: gaz balony 4 sany" /></label>
        <label>Haýsy sehiň kassasy<select value={f.workshopId} onChange={e => setF({ ...f, workshopId: e.target.value })}><option value="">Merkezi ofis (awtomatik)</option>{ws.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
        <label>Kim töledi (öz kassasyndan)<select value={f.paidById} onChange={e => setF({ ...f, paidById: e.target.value })}><option value="">Seh kassasy</option>{users.map(u => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></label>
        {f.paidById && <label>Adamyň hasaby<select value={f.payAccount} onChange={e => setF({ ...f, payAccount: e.target.value })}><option>Iş</option><option>Şahsy</option></select></label>}
        <label>Bellik<input value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></label></div>
      <div className="row end"><button onClick={() => setF(null)}>Ýatyr</button><button className="primary" onClick={save}>Ýatda sakla</button></div></div></div>}
  </>;
}

/* ---------------- monthly statistics ---------------- */
function StatsTab({ ym, monthName, edit, run }: { ym: string; monthName: string; edit: boolean; run: R }) {
  const [d, setD] = useState<any>(null); const [price, setPrice] = useState('');
  const load = useCallback(() => { run(async () => { const r = await api(`/meals/stats?month=${ym}`); setD(r); setPrice(r.override ?? ''); }); }, [ym]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  if (!d) return <p className="muted">...</p>;
  const W: any[] = d.workshops; const maxDay = Math.max(1, ...d.daily.map((x: any) => x.lunch + x.dinner));
  const savePrice = (v: string) => run(async () => { await api('/meals/settings', { method: 'PUT', body: { ['price:' + ym]: v } }); load(); });
  const report = (): Report => ({ title: `Nahar statistikasy: ${monthName}`, sheetName: 'Seh boýunça', subtitle: `Portsiýa bahasy ${m2(d.price)}${d.override !== null ? ' (el bilen)' : ''} · Daşarda 1 adam/gün ${m2(d.awayRate)}`,
    head: ['Seh', 'Günortan', 'Agşam', 'Portsiýa', 'Daşarda (adam-gün)', 'Jemi bahasy', 'Merkezi ofise bergi'], numCols: [1, 2, 3, 4, 5, 6],
    rows: W.map(w => { const p = d.per[w.id]; return [w.name + (w.id === d.sponsor ? ' (hemaýatkär)' : ''), String(p.lunch), String(p.dinner), String(p.portions), String(p.away), fmt(p.cost), w.id === d.sponsor ? '' : fmt(p.cost)]; }),
    summary: [['Portsiýa', String(d.portions)], ['Sarp edilen azyk', m2(d.usedValue)], ['Hasaplanan azyk', m2(d.estValue)], ['Beýleki çykdajy', m2(d.food)], ['Portsiýa bahasy', m2(d.price)], ['Sehleriň bergisi', m2(d.debt)]],
    sections: [{ title: 'Günler boýunça', sheet: 'Günler', head: ['Sene', 'Günortan', 'Agşam', 'Daşarda'], numCols: [1, 2, 3], rows: d.daily.filter((x: any) => x.counted).map((x: any) => [x.date, String(x.lunch), String(x.dinner), String(x.away)]) },
      { title: 'Naharlar (menýuda näçe gezek)', sheet: 'Naharlar', head: ['Nahar', 'Görnüşi', 'Esasy', 'Gezek'], numCols: [3], rows: d.dishes.map((x: any) => [x.name, x.kind, x.protein || '', String(x.times)]) }] });
  return <>
    <div className="row" style={{ marginBottom: 8 }}><Exp r={report} file={`Nahar statistika ${ym}`} />
      <span className="muted">{d.start ? `Hasap ${d.start} senesinden başlaýar; diňe şu güne çenli günler hasaplanýar.` : 'Entek nahar maglumaty ýok.'}</span></div>
    <div className="cards">
      <div className="card kpi"><div>Portsiýa ({monthName})<div className="stat">{fmt(d.portions)}</div><span className="muted">günortan + agşam</span></div></div>
      <div className="card kpi"><div>Azyk sarp edildi<div className="stat">{m2(d.foodValue)}</div><span className="muted">ýazylan {d.usedDays} gün: {m2(d.usedValue)} · hasaplanan {d.estDays} gün: {m2(d.estValue)}</span></div></div>
      <div className="card kpi"><div>Beýleki çykdajy{d.cookSalary > 0 ? ' + aşpez' : ''}<div className="stat">{m2(d.food + d.cookSalary)}</div><span className="muted">satyn alnan azyk (ammara): {m2(d.bought)}</span></div></div>
      <div className="card kpi"><div>1 portsiýanyň bahasy<div className="stat">{m2(d.price)}</div>
        <span className="muted">awtomatik: {m2(d.autoPrice)} = {m2(d.base)} ÷ {fmt(d.portions)} · menýu çaklamasy: {m2(d.estPrice)}</span>
        {edit && <div className="row" style={{ marginTop: 4 }}><input type="number" step="any" style={{ width: 100 }} placeholder="awto" value={price} onChange={e => setPrice(e.target.value)} /><button onClick={() => savePrice(price)}>Ýatda sakla</button>{d.override !== null && <button onClick={() => savePrice('')}>Awto</button>}</div>}</div></div>
      <div className="card kpi"><div>Daşarda (adam-gün)<div className="stat">{fmt(W.reduce((t, w) => t + d.per[w.id].away, 0))}</div><span className="muted">1 adam/gün {m2(d.awayRate)} · tölenen {m2(d.awayPaid)}</span></div></div>
      <div className="card kpi"><div>Sehleriň Merkezi ofise bergisi<div className="stat neg">{m2(d.debt)}</div></div></div>
    </div>
    <h3>Seh boýunça</h3>
    <div className="card tablewrap"><table><thead><tr><th>Seh</th><th className="num">Günortan</th><th className="num">Agşam</th><th className="num">Portsiýa</th><th className="num">Daşarda</th><th className="num">Jemi bahasy</th><th className="num">Merkezi ofise bergi</th><th className="num">Meýilnama (aý boýy)</th></tr></thead><tbody>
      {W.map(w => { const p = d.per[w.id]; return <tr key={w.id}><td>{w.name}{w.id === d.sponsor && <small className="muted"> ★ hemaýatkär</small>}</td><td className="num">{fmt(p.lunch)}</td><td className="num">{fmt(p.dinner)}</td><td className="num"><b>{fmt(p.portions)}</b></td><td className="num">{fmt(p.away)}</td><td className="num">{m2(p.cost)}</td><td className="num">{w.id === d.sponsor ? '—' : <b>{m2(p.cost)}</b>}</td><td className="num muted">{fmt(p.plannedPortions)}</td></tr>; })}
      <tr><td><b>JEMI</b></td><td className="num"><b>{fmt(W.reduce((t, w) => t + d.per[w.id].lunch, 0))}</b></td><td className="num"><b>{fmt(W.reduce((t, w) => t + d.per[w.id].dinner, 0))}</b></td><td className="num"><b>{fmt(d.portions)}</b></td><td className="num"><b>{fmt(W.reduce((t, w) => t + d.per[w.id].away, 0))}</b></td><td className="num"><b>{m2(d.totalCost)}</b></td><td className="num"><b>{m2(d.debt)}</b></td><td /></tr></tbody></table></div>
    <div className="cards" style={{ alignItems: 'flex-start' }}>
      <div className="card" style={{ flex: '2 1 480px' }}><h3 style={{ marginTop: 0 }}>Günler boýunça adam sany</h3>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 140 }}>{d.daily.map((x: any) => <div key={x.date} title={`${x.date}: günortan ${x.lunch}, agşam ${x.dinner}${x.away ? ', daşarda ' + x.away : ''}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%', opacity: x.counted ? 1 : 0.35 }}>
          <div style={{ height: (x.dinner / maxDay) * 100 + '%', background: '#c07a1a' }} /><div style={{ height: (x.lunch / maxDay) * 100 + '%', background: '#2f7fd8' }} /></div>)}</div>
        <div className="row" style={{ justifyContent: 'space-between' }}><small>{dd(d.daily[0].date)}</small><small><b style={{ color: '#2f7fd8' }}>■</b> günortan <b style={{ color: '#c07a1a' }}>■</b> agşam · açyk = entek gelmedik günler</small><small>{dd(d.daily[d.daily.length - 1].date)}</small></div></div>
      <div className="card" style={{ flex: '1 1 260px' }}><h3 style={{ marginTop: 0 }}>Menýudaky naharlar</h3>
        <table><tbody>{d.dishes.map((x: any) => <tr key={x.id}><td>{x.name}<ProteinTag p={x.protein} /></td><td style={{ color: KCOL[x.kind] }}><small>{x.kind}</small></td><td className="num">{x.times}</td></tr>)}{!d.dishes.length && <tr><td className="muted">Menýu ýok</td></tr>}</tbody></table></div>
    </div>
  </>;
}

/* ---------------- yearly debt to the head office ---------------- */
function YearTab({ run }: { run: R }) {
  const [year, setYear] = useState(+today().slice(0, 4)); const [d, setD] = useState<any>(null);
  useEffect(() => { run(async () => setD(await api(`/meals/year?year=${year}`))); }, [year]);   // eslint-disable-line react-hooks/exhaustive-deps
  const report = (): Report | null => d && ({ title: `Nahar: sehleriň Merkezi ofise ýyllyk bergisi, ${year}`, sheetName: `Bergi ${year}`, subtitle: 'Portsiýa × portsiýa bahasy + daşardaky adam-gün × nahar puly (TMT)', head: ['Seh', ...MONTHS.map(m => m.slice(0, 3)), 'Ýyl jemi', 'Portsiýa'], numCols: Array.from({ length: 14 }, (_, i) => i + 1),
    rows: [...d.rows.map((r: any) => [r.name + (r.sponsor ? ' (hemaýatkär)' : ''), ...r.cost.map((v: number) => (v ? fmt(v) : '')), fmt(r.total), fmt(r.totalPortions)]), ['Portsiýa bahasy', ...d.prices.map((p: any) => (p ? fmt(p) : '')), '', '']],
    summary: [['Bergi jemi (hemaýatkärsiz)', m2(d.rows.filter((r: any) => !r.sponsor).reduce((t: number, r: any) => t + r.total, 0))]] });
  return <>
    <div className="filters"><button onClick={() => setYear(year - 1)}>‹</button><input type="number" value={year} onChange={e => +e.target.value > 2000 && setYear(+e.target.value)} style={{ width: 100 }} /><button onClick={() => setYear(year + 1)}>›</button><Exp r={report} file={`Nahar bergi ${year}`} /></div>
    {!d ? <p className="muted">...</p> : <>
      <p className="muted">Bergi «Hasabatlar → sehler arasy hasaplaşyk» tablisasyna awtomatik goşulýar; tölemek üçin «Seh tölegleri» sahypasynda sehden Merkezi ofise töleg ýazyň.</p>
      <div className="card tablewrap"><table><thead><tr><th>Seh</th>{MONTHS.map(m => <th key={m} className="num">{m.slice(0, 3)}</th>)}<th className="num">Ýyl jemi</th><th className="num">Portsiýa</th><th className="num">Ähli wagt bergisi</th></tr></thead><tbody>
        {d.rows.map((r: any) => <tr key={r.workshopId} className={r.sponsor ? 'st-grey' : ''}><td>{r.name}{r.sponsor && <small className="muted"> ★ hemaýatkär</small>}</td>{r.cost.map((v: number, i: number) => <td key={i} className="num">{v ? fmt(v) : ''}</td>)}<td className="num"><b>{fmt(r.total)}</b></td><td className="num">{fmt(r.totalPortions)}</td><td className="num">{r.sponsor ? '—' : fmt(d.allTime[r.workshopId] || 0)}</td></tr>)}
        <tr><td><b>Bergi jemi</b></td>{MONTHS.map((_, i) => <td key={i} className="num"><b>{fmt(d.rows.filter((r: any) => !r.sponsor).reduce((t: number, r: any) => t + r.cost[i], 0)) || ''}</b></td>)}<td className="num"><b>{fmt(d.rows.filter((r: any) => !r.sponsor).reduce((t: number, r: any) => t + r.total, 0))}</b></td><td /><td /></tr>
        <tr><td className="muted">Portsiýa bahasy</td>{d.prices.map((p: any, i: number) => <td key={i} className="num muted">{p ? fmt(p) : ''}</td>)}<td colSpan={3} /></tr>
        <tr><td className="muted">Azyk + çykdajy</td>{d.food.map((p: number, i: number) => <td key={i} className="num muted">{p ? fmt(p) : ''}</td>)}<td className="num muted">{fmt(d.food.reduce((a: number, b: number) => a + b, 0))}</td><td colSpan={2} /></tr>
      </tbody></table></div></>}
  </>;
}

/* ---------------- settings ---------------- */
function SettingsTab({ ws, edit, run }: { ws: any[]; edit: boolean; run: R }) {
  const [s, setS] = useState<any>(null);
  useEffect(() => { run(async () => setS(await api('/meals/settings'))); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return <p className="muted">...</p>;
  const off = String(s.offWeekdays || '').split(',').filter(Boolean);
  const save = () => run(async () => { setS(await api('/meals/settings', { method: 'PUT', body: { sponsor: s.sponsor, start: s.start || '', awayRate: s.awayRate, includeCook: s.includeCook === '1' ? '1' : '', offWeekdays: off.join(',') } })); alert('Ýatda saklandy'); });
  return <div className="card" style={{ maxWidth: 760 }}>
    <div className="grid2">
      <label>Hemaýatkär (çykdajyny çekýän) seh<select value={s.sponsor} disabled={!edit} onChange={e => setS({ ...s, sponsor: e.target.value })}>{ws.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
      <label>Hasabyň başlanýan senesi<input type="date" value={s.start || ''} disabled={!edit} onChange={e => setS({ ...s, start: e.target.value })} /><small>Boş = ilkinji menýu / adam sany / çykdajy senesi{s.startUsed ? ` (häzir: ${s.startUsed})` : ''}</small></label>
      <label>Daşarda işleýänlere nahar puly (1 adam / gün, TMT)<input type="number" step="any" value={s.awayRate} disabled={!edit} onChange={e => setS({ ...s, awayRate: e.target.value })} /></label>
      <label>Aşpeziň aýlygyny portsiýa bahasyna goş<input type="checkbox" checked={s.includeCook === '1'} disabled={!edit} onChange={e => setS({ ...s, includeCook: e.target.checked ? '1' : '' })} /><small>Wezipesi «Aşpez» bolan işgärleriň aýlygy</small></label>
      <div className="full"><div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Nahar bişirilmeýän hepde günleri</div>
        <div className="row" style={{ flexWrap: 'wrap' }}>{[1, 2, 3, 4, 5, 6, 7].map(n => <label key={n} className="row" style={{ gap: 4 }}><input type="checkbox" disabled={!edit} checked={off.includes(String(n))} onChange={e => setS({ ...s, offWeekdays: (e.target.checked ? [...off, String(n)] : off.filter(x => x !== String(n))).sort().join(',') })} />{DOW[n]}</label>)}</div></div>
    </div>
    <p className="muted">Sehiň standart adam sanyny «Adam sany» bölüminiň ýokarky setirinde üýtgedip bolýar. Aýyň portsiýa bahasyny «Aýlyk statistika» bölüminde el bilen goýup bolýar.</p>
    {edit && <div className="row end"><button className="primary" onClick={save}>Ýatda sakla</button></div>}
  </div>;
}
