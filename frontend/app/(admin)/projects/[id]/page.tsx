'use client';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import DataTable from '@/components/DataTable';
import Icon from '@/components/Icon';
import { api, can, fmt, today } from '@/lib/api';
import { Money, moneyText } from '@/lib/period';
import { Bal, usePeriodBar } from '@/lib/periodbar';
import { printReport } from '@/lib/pdf';

type Tab = 'sum' | 'stages' | 'items' | 'buy' | 'purch' | 'pay';
const day = (d: string) => Date.parse(d + 'T00:00:00Z') / 86400000;
const COLOR: Record<string, string> = { green: '#3aa76d', orange: '#f0948a', red: '#d64545', grey: '#aab2c0' };
const TCOLOR: Record<string, string> = { done: '#3aa76d', late: '#d64545', today: '#f0a030', plan: '#c9d0de' };
const dowName = (d: string) => ['Ýek', 'Duş', 'Siş', 'Çar', 'Pen', 'Ann', 'Şen'][(new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7];
const emptyStage = { name: '', plannedStart: '', plannedEnd: '', actualStart: '', actualEnd: '', progress: 0, note: '', delayReason: '' };

/** Gantt-style bars: planned period (light) and real progress (dark), coloured by schedule status, with a marker for today. */
function Gantt({ stages }: { stages: any[] }) {
  const ds = stages.flatMap(s => [s.plannedStart, s.plannedEnd, s.actualStart, s.actualEnd].filter(Boolean)).map(day);
  if (!ds.length) return null;
  const lo = Math.min(...ds, day(today())), hi = Math.max(...ds, day(today())); const span = Math.max(1, hi - lo + 1); const pc = (d: number) => ((d - lo) / span) * 100;
  return (
    <div className="gantt">
      {stages.map(s => s.plannedStart && s.plannedEnd ? (
        <div key={s.id} className="grow" title={`${s.name}: ${s.label}${s.delayReason ? '\nSebäbi: ' + s.delayReason : s.needReason ? '\nSebäbi ýazylmady' : ''}`}><div className="glabel">{s.name}{s.isLate && <span style={{ color: COLOR.red }} title={s.delayReason || 'Sebäbi ýazylmady'}>{s.delayReason ? ' ⓘ' : ' ⚠'}</span>}</div>
          <div className="gtrack"><div className="gplan" style={{ left: pc(day(s.plannedStart)) + '%', width: ((day(s.plannedEnd) - day(s.plannedStart) + 1) / span) * 100 + '%', background: COLOR[s.color] + '55', borderColor: COLOR[s.color] }}>
            <div style={{ width: s.progress + '%', background: COLOR[s.color], height: '100%' }} /></div>
            <div className="gtoday" style={{ left: pc(day(today())) + '%' }} /></div></div>) : null)}
      <div className="gaxis"><span>{new Date(lo * 86400000).toISOString().slice(0, 10)}</span><span>bu gün: {today()}</span><span>{new Date(hi * 86400000).toISOString().slice(0, 10)}</span></div>
    </div>);
}

export default function ProjectPage() { const params = useParams<{ id: string }>();
  const id = params.id; const pb = usePeriodBar('all');
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [tab, setTab] = useState<Tab>('sum'); const [form, setForm] = useState<any | null>(null); const [gen, setGen] = useState<any | null>(null); const [openStage, setOpenStage] = useState<number | null>(null); const [task, setTask] = useState<any | null>(null); const [reason, setReason] = useState<any | null>(null);
  const load = () => api(`/projects/${id}/overview` + pb.query()).then(setD).catch(e => setErr(e.message));
  useEffect(() => { load(); }, [id, pb.from, pb.to]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (err && !d) return <div className="error">{err}</div>;
  const edit = can('projects', 'edit'); const add = can('projects', 'add');
  async function saveStage() {
    setErr('');
    try { await api(form.id ? `/projects/${id}/stages/${form.id}` : `/projects/${id}/stages`, { method: form.id ? 'PUT' : 'POST', body: form }); setForm(null); load(); } catch (e: any) { setErr(e.message); }
  }
  async function saveReason() {
    setErr(''); try { await api(`/projects/${id}/stages/${reason.id}`, { method: 'PUT', body: { delayReason: reason.text } }); setReason(null); load(); } catch (e: any) { setErr(e.message); }
  }
  const openReason = (s: any) => setReason({ id: s.id, name: s.name, label: s.label, plannedEnd: s.plannedEnd, text: s.delayReason || '' });
  async function quick(s: any, progress: number) { try { await api(`/projects/${id}/stages/${s.id}`, { method: 'PUT', body: { progress } }); load(); } catch (e: any) { setErr(e.message); } }
  async function delStage(s: any) { if (!confirm(`"${s.name}" tapgyry pozmalymy?`)) return; try { await api(`/projects/${id}/stages/${s.id}`, { method: 'DELETE' }); load(); } catch (e: any) { setErr(e.message); } }
  const runT = async (f: () => Promise<any>) => { setErr(''); try { await f(); load(); } catch (e: any) { setErr(e.message); } };
  const toggleTask = (t: any) => runT(() => api(`/projects/${id}/tasks/${t.id}`, { method: 'PUT', body: { done: !t.done } }));
  const splitDays = (s: any) => runT(() => api(`/projects/${id}/stages/${s.id}/split-days`, { method: 'POST', body: { replace: s.taskCount > 0 } }));
  const saveTask = () => runT(async () => { await api(task.id ? `/projects/${id}/tasks/${task.id}` : `/projects/${id}/tasks`, { method: task.id ? 'PUT' : 'POST', body: task }); setTask(null); });
  async function generate() { setErr(''); try { await api(`/projects/${id}/stages/generate`, { method: 'POST', body: { start: gen.start, end: gen.end, replace: d.stages.length > 0 } }); setGen(null); load(); } catch (e: any) { setErr(e.message); } }

  const p = d?.project; const f = d?.finance; const sc = d?.schedule; const P = can('contract-prices');   // P: may see contract price, client payments, profit
  const kpi = (t: string, v: any, bad?: boolean) => <div className="card kpi" key={t}><div>{t}<div className="stat">{bad ? <Bal v={v} /> : <Money v={v} />}</div></div></div>;
  function pdf() {
    printReport({ title: `Proýekt: ${p.name}`, subtitle: `${p.clientName || ''} · ${p.workshopName} · ${p.status}`, head: ['Tapgyr', 'Meýilnama başlangyç', 'Meýilnama gutarýan', 'Hakyky başlangyç', 'Hakyky gutarýan', 'Taýýarlyk %', 'Ýagdaýy', 'Gijikme sebäbi'],
      numCols: [5], rows: d.stages.map((s: any) => [s.name, s.plannedStart || '', s.plannedEnd || '', s.actualStart || '', s.actualEnd || '', String(s.progress), s.label, s.delayReason || (s.needReason ? 'ýazylmady' : '')]),
      summary: [...(P ? [['Ylalaşyk bahasy', moneyText(f.price)], ['Alnan töleg', moneyText(f.income)]] as [string, string][] : []), ['Material', moneyText(f.materials)], ['Ammardan', moneyText(f.fromWarehouse)], ['Zähmet haky', moneyText(f.labor)], ...(P ? [['Peýda (çaklama)', moneyText(f.profit)]] as [string, string][] : []), ['Taýýarlyk', `${sc.progress}% (meýilnama ${sc.expected}%)`]],
      sections: [{ title: 'Satyn alnanlar', head: ['Sene', 'Haryt', 'Mukdar', 'Baha', 'Jemi', 'Üpjünçi', 'Alan adam'], numCols: [2, 3, 4], rows: d.purchases.map((x: any) => [x.date, x.itemName, `${fmt(x.qty)} ${x.unit || ''}`, fmt(x.price), `${fmt(x.total)} ${x.currency}`, x.supplierName, x.buyerName]) },
        { title: 'Harytlar boýunça statistika', head: ['Haryt', 'Näçe gezek', 'Mukdar', 'Sarp', 'Ammarda'], numCols: [1, 2], rows: d.items.map((x: any) => [x.name, String(x.times), fmt(x.qty), moneyText(x.spent), x.stock === null ? '—' : fmt(x.stock)]) }] });
  }
  return (
    <div>
      <div className="head"><div className="row"><Link href="/projects" className="back" title="Yza"><Icon name="back" /></Link><h1>{p ? p.name : '...'}</h1>{p && <span className="chip">{p.status}</span>}
        {sc && sc.count > 0 && <span className="chip" style={{ background: COLOR[sc.color] + '33', color: '#222' }}>{sc.label}</span>}
        {sc && sc.noReason > 0 && <button className="chip" style={{ background: COLOR.red, color: '#fff', border: 0, cursor: 'pointer' }} onClick={() => setTab('stages')} title="Gijikýän tapgyrlaryň sebäbini ýazyň">⚠ {sc.noReason} tapgyryň gijikme sebäbi ýazylmady</button>}</div>
        <div className="row">{d && <button onClick={pdf}><Icon name="file" size={16} />PDF</button>}</div></div>
      {p && <p className="muted">Müşderi: <b>{p.clientName || '—'}</b> · Seh: <b>{p.workshopName}</b> · Sargyt: {p.orderDate || '—'} · Tamamlanmaly: <b>{p.dueDate || '—'}</b>{p.doneDate ? ` · Tamamlandy: ${p.doneDate}` : ''}</p>}
      {pb.bar}
      {err && <div className="error">{err}</div>}
      {!d ? <p className="muted">...</p> : <>
        <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
          {([['sum', 'Umumy statistika'], ['stages', `Tapgyrlar (${d.stages.length})`], ['items', `Harytlar (${d.items.length})`], ['buy', `Almaly / azalan (${d.lowItems.length + d.toBuy.length})`], ['purch', `Satyn alnanlar (${d.purchases.length})`], ...(P ? [['pay', `Tölegler (${(d.payments || []).length})`]] : [])] as [Tab, string][]).map(([k, t]) =>
            <button key={k} className={'toggle' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{t}</button>)}</div>

        {tab === 'sum' && <>
          <div className="cards">{P && <>{kpi('Ylalaşyk bahasy', f.price)}{kpi('Alnan töleg', f.income)}{kpi('Müşderiden almaly', f.toReceive, true)}</>}{kpi('Material (satyn alnan)', f.materials)}{kpi('Ammardan alnan', f.fromWarehouse)}{kpi('Zähmet haky', f.labor)}{kpi('Hyzmatlar', f.services)}{kpi('Jemi çykdaja', f.totalCost)}{P && kpi('Peýda (çaklama)', f.profit, true)}</div>
          <div className="cards">
            <div className="card kpi"><div>Taýýarlyk<div className="stat">{sc.count ? `${sc.progress}%` : '—'}</div><span className="muted">{sc.count ? `meýilnama boýunça ${sc.expected}%` : 'tapgyr goşulmady'}</span></div></div>
            <div className="card kpi"><div>Tapgyrlar<div className="stat">{sc.done} / {sc.count}</div><span className="muted">{sc.late ? `${sc.late} gijikýär` : sc.slight ? `${sc.slight} ýeňil yza galdy` : 'ähli zat ýerinde'}{sc.noReason ? ` · ${sc.noReason} sebäpsiz` : ''}</span></div></div>
            <div className="card kpi"><div>Satyn alyş (setir)<div className="stat">{d.stats.lines}</div></div></div>
            <div className="card kpi"><div>Haryt görnüşi<div className="stat">{d.stats.kinds}</div></div></div>
            <div className="card kpi"><div>Üpjünçi<div className="stat">{d.stats.suppliers}</div></div></div>
            <div className="card kpi"><div>Ammarda azalan<div className={'stat ' + (d.lowItems.length ? 'neg' : '')}>{d.lowItems.length}</div></div></div></div>
          {d.stats.waitingLines > 0 && <p className="muted">Boss garaşýan {d.stats.waitingLines} haryt setiri bar (talap tassyklanmady).</p>}
          {d.stages.length > 0 && <div className="card"><h3 style={{ marginTop: 0 }}>Tapgyrlar</h3><Gantt stages={d.stages} /></div>}
          {d.stages.some((s: any) => s.isLate) && <div className="card"><h3 style={{ marginTop: 0 }}>Gijikmeler we sebäpleri</h3>
            <div className="tablewrap"><table><thead><tr><th>Tapgyr</th><th>Meýilnama: gutarýar</th><th>Ýagdaýy</th><th>Gijikmäniň sebäbi</th><th /></tr></thead><tbody>
              {d.stages.filter((s: any) => s.isLate).map((s: any) => <tr key={s.id} className={'st-' + s.color}><td>{s.name}</td><td>{s.plannedEnd || '—'}</td><td><span className={'chip st-chip-' + s.color}>{s.label}</span></td>
                <td>{s.delayReason ? <>{s.delayReason}{s.delayReasonDate && <span className="muted"> ({s.delayReasonDate})</span>}</> : <b style={{ color: COLOR.red }}>⚠ Sebäbi ýazylmady</b>}</td>
                <td className="actions">{edit && <button onClick={() => openReason(s)}><Icon name="edit" size={14} />{s.delayReason ? 'Üýtget' : 'Sebäp ýaz'}</button>}</td></tr>)}</tbody></table></div></div>}
        </>}

        {tab === 'stages' && <>
          <div className="row" style={{ marginBottom: 8 }}>
            {add && <button className="primary" onClick={() => setForm({ ...emptyStage })}><Icon name="plus" size={16} />Tapgyr goş</button>}
            {add && <button onClick={() => setGen({ start: p.orderDate || today(), end: p.dueDate || '' })}><Icon name="calendar" size={16} />Tapgyrlary awtomatik döret</button>}
            <span className="muted">Reňk: <b style={{ color: COLOR.red }}>gyzyl</b> = gijikýär, <b style={{ color: '#e0786c' }}>açyk gyzyl</b> = ýeňil yza galdy, <b style={{ color: COLOR.green }}>ýaşyl</b> = gowy gidýär, çal = entek başlanmady.</span></div>
          {d.stages.length > 0 && <div className="card"><Gantt stages={d.stages} /></div>}
          <DataTable title={`${p.name}: tapgyrlar`} rows={d.stages} noSearch rowClass={s => 'st-' + s.color}
            cols={[{ key: 'sort', label: '№', num: true }, { key: 'name', label: 'Tapgyr' }, { key: 'plannedStart', label: 'Meýilnama: başlanýar' }, { key: 'plannedEnd', label: 'Meýilnama: gutarýar' }, { key: 'actualStart', label: 'Hakyky: başlandy' }, { key: 'actualEnd', label: 'Hakyky: gutardy' },
              { key: 'progress', label: 'Taýýarlyk', num: true, text: s => s.progress + '%', render: s => <div style={{ minWidth: 90 }}><b>{s.progress}%</b>{s.status !== 'done' && s.expected > 0 && <span className="muted"> (gerek {s.expected}%)</span>}</div> },
              { key: 'label', label: 'Ýagdaýy', render: s => <span className={'chip st-chip-' + s.color}>{s.label}</span> },
              { key: 'delayReason', label: 'Gijikme sebäbi', text: s => s.delayReason || (s.needReason ? 'ýazylmady' : ''), render: s => s.delayReason ? <span title={s.delayReasonDate ? 'Ýazylan: ' + s.delayReasonDate : ''}>{s.delayReason}</span> : s.needReason ? <b style={{ color: COLOR.red }}>⚠ ýazylmady</b> : <span className="muted">—</span> }, { key: 'note', label: 'Bellik' }]}
            actions={s => (<><button title="Günlük meýilnama" onClick={() => setOpenStage(openStage === s.id ? null : s.id)}><Icon name="calendar" size={14} />Günler{s.taskCount ? ` ${s.taskDone}/${s.taskCount}` : ''}{s.taskOverdue ? ' ⚠' : ''}</button>{edit && (s.isLate || s.delayReason) && <button className={s.needReason ? 'danger' : ''} title="Gijikmäniň sebäbi" onClick={() => openReason(s)}>⚠ Sebäp</button>}{edit && s.status !== 'done' && <button title="Tamamlandy diýip belle" onClick={() => quick(s, 100)}><Icon name="check" size={14} />100%</button>}
              {edit && <button className="icon" title="Üýtget" onClick={() => setForm({ ...emptyStage, ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v ?? ''])) })}><Icon name="edit" size={16} /></button>}
              {can('projects', 'delete') && <button className="icon danger" title="Poz" onClick={() => delStage(s)}><Icon name="trash" size={16} /></button>}</>)} />
          {openStage !== null && (() => {
            const st = d.stages.find((x: any) => x.id === openStage); if (!st) return null; const ts = d.tasks.filter((t: any) => t.stageId === st.id);
            return (
              <div className="card" style={{ marginTop: 12 }}>
                <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}><h3 style={{ margin: 0 }}>Günlük meýilnama: {st.name} <span className="muted">({st.plannedStart} — {st.plannedEnd})</span></h3>
                  <div className="row">{add && <button onClick={() => splitDays(st)} title="Tapgyry her güne bölýär"><Icon name="calendar" size={14} />Günlere böl</button>}{add && <button className="primary" onClick={() => setTask({ stageId: st.id, name: '', date: st.plannedStart || today(), note: '' })}><Icon name="plus" size={14} />Gün / iş goş</button>}<button onClick={() => setOpenStage(null)}>Ýap</button></div></div>
                {ts.length > 0 && <>
                  <p className="muted">Taýýarlyk: <b>{st.taskDone} / {st.taskCount}</b> gün · gijikýän: <b style={{ color: COLOR.red }}>{st.taskOverdue}</b>. Gün öýjügine basyp "edildi" diýip belläň.</p>
                  <div className="daygrid">{ts.map((t: any) => <button key={t.id} className={'daycell ' + t.state} disabled={!edit} onClick={() => toggleTask(t)} title={`${t.date} · ${t.name}${t.done ? ' · edildi ' + (t.doneDate || '') : ''}`} style={{ background: TCOLOR[t.state] }}><small>{dowName(t.date)}</small><b>{t.date.slice(8)}.{t.date.slice(5, 7)}</b>{t.done ? '✔' : ''}</button>)}</div>
                  <div className="tablewrap"><table><thead><tr><th /><th>Sene</th><th>Iş</th><th>Bellik</th><th /></tr></thead><tbody>{ts.map((t: any) => <tr key={t.id} className={'st-' + (t.state === 'done' ? 'green' : t.state === 'late' ? 'red' : t.state === 'today' ? 'orange' : 'grey')}>
                    <td><input type="checkbox" checked={t.done} disabled={!edit} onChange={() => toggleTask(t)} /></td><td>{t.date} ({dowName(t.date)})</td><td>{t.name}</td><td>{t.note}{t.done && t.doneDate ? <span className="muted"> edildi: {t.doneDate}</span> : ''}</td>
                    <td className="actions">{edit && <button className="icon" onClick={() => setTask({ ...t, note: t.note || '' })}><Icon name="edit" size={14} /></button>}{can('projects', 'delete') && <button className="icon danger" onClick={() => confirm('Pozmalymy?') && runT(() => api(`/projects/${id}/tasks/${t.id}`, { method: 'DELETE' }))}><Icon name="trash" size={14} /></button>}</td></tr>)}</tbody></table></div></>}
                {!ts.length && <p className="muted">Entek günlük iş ýok. "Günlere böl" düwmesi tapgyry her güne bölýär.</p>}
              </div>);
          })()}
          {d.tasks.some((t: any) => t.state === 'late' || t.state === 'today') && <div className="card" style={{ marginTop: 12 }}><h3 style={{ marginTop: 0 }}>Şu gün we gijikýän günlük işler</h3>
            <div className="tablewrap"><table><tbody>{d.tasks.filter((t: any) => t.state === 'late' || t.state === 'today').slice(0, 30).map((t: any) => <tr key={t.id} className={'st-' + (t.state === 'late' ? 'red' : 'orange')}><td>{t.date}</td><td>{d.stages.find((x: any) => x.id === t.stageId)?.name}</td><td>{t.name}</td><td className="actions">{edit && <button className="ok" onClick={() => toggleTask(t)}>✔ Edildi</button>}</td></tr>)}</tbody></table></div></div>}
        </>}

        {tab === 'items' && <DataTable title={`${p.name}: harytlar`} subtitle={`Döwür: ${pb.label}`} rows={d.items} rowKey={r => r.key} rowClass={r => (r.low ? 'lowrow' : '')}
          cols={[{ key: 'name', label: 'Haryt', render: r => <Link className="link" href={`/products/${encodeURIComponent(r.key)}`}>{r.name}</Link> }, { key: 'times', label: 'Näçe gezek alyndy', num: true }, { key: 'qty', label: 'Mukdar', num: true, text: r => `${fmt(r.qty)} ${r.unit || ''}` },
            { key: 'issuedQty', label: 'Ammardan alnan', num: true }, { key: 'spent', label: 'Sarp', text: r => moneyText(r.spent), render: r => <Money v={r.spent} />, noFilter: true }, { key: 'lastDate', label: 'Soňky alnan' },
            { key: 'stock', label: 'Ammarda', num: true, text: r => (r.stock === null ? '—' : fmt(r.stock)) }, { key: 'low', label: 'Ýagdaýy', text: r => (r.low ? 'Azaldy' : '—'), render: r => (r.low ? <span className="chip bad">Azaldy</span> : <span className="muted">—</span>) }]}
          actions={r => <Link className="btn" href={`/products/${encodeURIComponent(r.key)}`}><Icon name="next" size={14} />Haryt</Link>} />}

        {tab === 'buy' && <>
          <h3>Ammarda azalan harytlar (bu proýekt ulanýar)</h3>
          <DataTable title={`${p.name}: azalan harytlar`} rows={d.lowItems} rowKey={r => r.key} noSearch empty="Azalan haryt ýok" cols={[{ key: 'name', label: 'Haryt', render: r => <Link className="link" href={`/products/${encodeURIComponent(r.key)}`}>{r.name}</Link> }, { key: 'stock', label: 'Ammarda', num: true, text: r => `${fmt(r.stock)} ${r.unit || ''}` }, { key: 'minQty', label: 'Iň az mukdar', num: true }]} />
          <h3>Tassyklanan, ýöne entek satyn alynmadyk (talaplar)</h3>
          <DataTable title={`${p.name}: almaly harytlar`} rows={d.toBuy} noSearch empty="Almaly haryt ýok" cols={[{ key: 'name', label: 'Haryt' }, { key: 'left', label: 'Galan mukdar', num: true, text: r => `${fmt(r.left)} ${r.unit || ''}` }, { key: 'orderCode', label: 'Talap', render: r => <Link className="link" href={`/orders/${r.orderId}`}>{r.orderCode}</Link> }]} />
        </>}

        {tab === 'purch' && <>
          <DataTable title={`${p.name}: satyn alnanlar`} subtitle={`Döwür: ${pb.label}`} rows={d.purchases} dateKey="date" exportSummary={rs => [['Jemi', moneyText(rs.reduce((t: any, r: any) => ({ ...t, [r.currency]: t[r.currency] + r.total }), { Manat: 0, USD: 0 }))]]}
            cols={[{ key: 'date', label: 'Sene' }, { key: 'itemName', label: 'Haryt', render: r => <Link className="link" href={`/products/${encodeURIComponent(r.productKey)}`}>{r.itemName}</Link> }, { key: 'qty', label: 'Mukdar', num: true, text: r => `${fmt(r.qty)} ${r.unit || ''}` }, { key: 'price', label: 'Baha', num: true },
              { key: 'total', label: 'Jemi', num: true, text: r => `${fmt(r.total)} ${r.currency}` }, { key: 'supplierName', label: 'Üpjünçi' }, { key: 'buyerName', label: 'Alan adam', render: r => (r.buyerId ? <Link className="link" href={`/cashboxes/person/${r.buyerId}`}>{r.buyerName}</Link> : '') },
              { key: 'orderCode', label: 'Talap', render: r => (r.orderId ? <Link className="link" href={`/orders/${r.orderId}`}>{r.orderCode}</Link> : '') }]}
            actions={r => <Link className="btn" href={`/products/${encodeURIComponent(r.productKey)}`}><Icon name="next" size={14} />Haryt</Link>} />
          {d.services.length > 0 && <><h3>Hyzmatlar (proýekte çykarylan)</h3><DataTable title={`${p.name}: hyzmatlar`} rows={d.services} dateKey="date" noSearch cols={[{ key: 'date', label: 'Sene' }, { key: 'category', label: 'Görnüşi' }, { key: 'title', label: 'Düşündiriş' }, { key: 'workshopName', label: 'Seh' }, { key: 'amount', label: 'Mukdary', num: true, text: r => `${fmt(r.amount)} ${r.currency}` }]} /></>}
          {d.issues.length > 0 && <><h3>Ammardan alnanlar</h3><DataTable title={`${p.name}: ammardan`} rows={d.issues} dateKey="date" noSearch cols={[{ key: 'date', label: 'Sene' }, { key: 'name', label: 'Haryt', render: r => <Link className="link" href={`/products/${encodeURIComponent(r.key)}`}>{r.name}</Link> }, { key: 'workshopName', label: 'Haýsy ammar' }, { key: 'qty', label: 'Mukdar', num: true }, { key: 'value', label: 'Bahasy', num: true, text: r => `${fmt(r.value)} ${r.currency}` }, { key: 'receiver', label: 'Alan' }]} /></>}
        </>}

        {tab === 'pay' && P && <DataTable title={`${p.name}: müşderi tölegleri`} rows={d.payments} dateKey="date" cols={[{ key: 'date', label: 'Sene' }, { key: 'amount', label: 'Mukdary', num: true, text: r => `${fmt(r.amount)} ${r.currency}` }, { key: 'method', label: 'Usuly' }, { key: 'note', label: 'Bellik' }]} />}
      </>}

      {form && (
        <div className="modal" onClick={() => setForm(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
          <h2>{form.id ? 'Üýtget' : 'Täze'}: tapgyr</h2>
          <div className="grid2">
            <label className="full">Ady *<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} autoFocus /></label>
            <label>Meýilnama: başlanýar<input type="date" value={form.plannedStart} onChange={e => setForm({ ...form, plannedStart: e.target.value })} /></label>
            <label>Meýilnama: gutarýar<input type="date" value={form.plannedEnd} onChange={e => setForm({ ...form, plannedEnd: e.target.value })} /></label>
            <label>Hakyky: başlandy<input type="date" value={form.actualStart} onChange={e => setForm({ ...form, actualStart: e.target.value })} /></label>
            <label>Hakyky: gutardy<input type="date" value={form.actualEnd} onChange={e => setForm({ ...form, actualEnd: e.target.value })} /></label>
            <label>Taýýarlyk (0–100 %)<input type="number" min={0} max={100} value={form.progress} onChange={e => setForm({ ...form, progress: e.target.value })} /></label>
            <label>Bellik<input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></label>
            <label className="full">Gijikmäniň sebäbi{form.isLate ? ' (tapgyr gijikýär, sebäbini ýazyň)' : ''}<textarea value={form.delayReason} onChange={e => setForm({ ...form, delayReason: e.target.value })} placeholder="Mysal: material gijä geldi, müşderi ölçegi üýtgetdi, enjam döwüldi..." /></label></div>
          {err && <div className="error">{err}</div>}
          <div className="row end"><button onClick={() => setForm(null)}>Ýatyr</button><button className="primary" onClick={saveStage}>Ýatda sakla</button></div>
        </div></div>)}
      {reason && (
        <div className="modal" onClick={() => setReason(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
          <h2>Gijikmäniň sebäbi: {reason.name}</h2>
          <p className="muted">{reason.label}{reason.plannedEnd ? ` · meýilnama boýunça gutarmalydy: ${reason.plannedEnd}` : ''}</p>
          <label className="full" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Sebäbi *<textarea rows={4} value={reason.text} onChange={e => setReason({ ...reason, text: e.target.value })} autoFocus placeholder="Mysal: material gijä geldi, müşderi ölçegi üýtgetdi, enjam döwüldi..." /></label>
          {err && <div className="error">{err}</div>}
          <div className="row end"><button onClick={() => setReason(null)}>Ýatyr</button><button className="primary" disabled={!reason.text.trim()} onClick={saveReason}>Ýatda sakla</button></div></div></div>)}
      {task && (
        <div className="modal" onClick={() => setTask(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
          <h2>{task.id ? 'Üýtget' : 'Täze'}: günlük iş</h2>
          <div className="grid2"><label className="full">Iş *<input value={task.name} onChange={e => setTask({ ...task, name: e.target.value })} autoFocus /></label>
            <label>Sene *<input type="date" value={task.date} onChange={e => setTask({ ...task, date: e.target.value })} /></label><label>Bellik<input value={task.note} onChange={e => setTask({ ...task, note: e.target.value })} /></label></div>
          {err && <div className="error">{err}</div>}<div className="row end"><button onClick={() => setTask(null)}>Ýatyr</button><button className="primary" onClick={saveTask}>Ýatda sakla</button></div></div></div>)}
      {gen && (
        <div className="modal" onClick={() => setGen(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
          <h2>Tapgyrlary awtomatik döretmek</h2>
          <p className="muted">Taslama, material satyn alyş, önümçilik, boýag, gurnama we tabşyryş tapgyrlary senäniň aralygynda deň paýlanýar. Soň her birini üýtgedip bilersiňiz.{d?.stages.length > 0 && <b> Bar bolan tapgyrlar çalşylar!</b>}</p>
          <div className="grid2"><label>Başlanýan sene<input type="date" value={gen.start} onChange={e => setGen({ ...gen, start: e.target.value })} /></label><label>Gutarýan sene<input type="date" value={gen.end} onChange={e => setGen({ ...gen, end: e.target.value })} /></label></div>
          {err && <div className="error">{err}</div>}
          <div className="row end"><button onClick={() => setGen(null)}>Ýatyr</button><button className="primary" onClick={generate}>Döret</button></div>
        </div></div>)}
    </div>);
}
