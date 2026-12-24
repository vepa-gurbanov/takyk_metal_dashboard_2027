'use client';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import DataTable, { Col } from '@/components/DataTable';
import Icon from '@/components/Icon';
import { api, can, fmt, MONTHS } from '@/lib/api';
import { useLookups } from '@/lib/lookups';
import { Money, moneyText } from '@/lib/period';
import { usePeriodBar } from '@/lib/periodbar';
import { printReport } from '@/lib/pdf';

const pr = (m: any) => (['Manat', 'USD'] as const).filter(c => m?.[c]).map(c => `${fmt(m[c])} ${c}`).join(' / ') || '—';

/** small line chart of the price paid over time (one line per currency) */
function PriceChart({ prices }: { prices: any[] }) {
  const W = 640, H = 170, P = 28;
  return <div>{(['Manat', 'USD'] as const).map(c => {
    const pts = prices.filter(p => p.currency === c); if (pts.length < 1) return null;
    const lo = Math.min(...pts.map(p => p.price)), hi = Math.max(...pts.map(p => p.price)); const span = hi - lo || 1;
    const x = (i: number) => P + (pts.length === 1 ? (W - 2 * P) / 2 : (i * (W - 2 * P)) / (pts.length - 1)); const y = (v: number) => H - P - ((v - lo) / span) * (H - 2 * P);
    return <div key={c}><b>Baha ({c})</b> <span className="muted">iň pes {fmt(lo)} · iň ýokary {fmt(hi)} · soňky {fmt(pts[pts.length - 1].price)}</span>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: W, display: 'block' }} role="img" aria-label={`Baha üýtgemegi ${c}`}>
        <line x1={P} y1={H - P} x2={W - P} y2={H - P} stroke="#c9d0de" /><line x1={P} y1={P} x2={P} y2={H - P} stroke="#c9d0de" />
        <polyline fill="none" stroke="#2f6fed" strokeWidth="2" points={pts.map((p, i) => `${x(i)},${y(p.price)}`).join(' ')} />
        {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.price)} r="3.5" fill="#2f6fed"><title>{`${p.date}: ${fmt(p.price)} ${c} · ${p.supplier}`}</title></circle>)}
        <text x={P} y={H - 8} fontSize="10" fill="#6b7587">{pts[0].date}</text><text x={W - P} y={H - 8} fontSize="10" fill="#6b7587" textAnchor="end">{pts[pts.length - 1].date}</text></svg></div>;
  })}</div>;
}

export default function ProductPage() { const params = useParams<{ name: string }>();
  const name = decodeURIComponent(params.name);
  const pb = usePeriodBar('all'); const lk = useLookups(['workshops']); const [ws, setWs] = useState('');
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [tab, setTab] = useState<'sum' | 'hist' | 'price'>('sum'); const [minQ, setMinQ] = useState(''); const [msg, setMsg] = useState('');
  const load = () => api('/products/detail' + pb.query({ name, workshopId: ws })).then(x => { setD(x); setMinQ(String(x.minQty || '')); }).catch(e => setErr(e.message));
  useEffect(() => { load(); }, [pb.from, pb.to, ws]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (err && !d) return <div className="error">{err}</div>;
  async function saveMin() { setErr(''); setMsg(''); try { await api('/products/min-qty', { method: 'PUT', body: { name, minQty: minQ } }); setMsg('Ýatda saklandy'); load(); } catch (e: any) { setErr(e.message); } }
  const low = d && d.tracked && (d.stock.total <= 0 || (d.minQty > 0 && d.stock.total <= d.minQty));
  const grp = (title: string, rows: any[], link?: (r: any) => string) => (
    <div className="card" key={title}><h3 style={{ marginTop: 0 }}>{title}</h3>
      <div className="tablewrap"><table><thead><tr><th>Ady</th><th className="num">Gezek</th><th className="num">Mukdar</th><th className="num">Sarp</th><th className="num">Soňky baha</th><th>Soňky sene</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.id + r.name}><td>{link && r.id ? <Link className="link" href={link(r)}>{r.name}</Link> : r.name}</td><td className="num">{r.times}</td><td className="num">{fmt(r.qty)} {d.unit}</td><td className="num"><Money v={r.spent} /></td><td className="num">{pr(r.lastPrice)}</td><td>{r.lastDate}</td></tr>)}
          {!rows.length && <tr><td colSpan={6} className="muted">Maglumat ýok</td></tr>}</tbody></table></div></div>);
  function pdf() {
    printReport({ title: `Haryt: ${d.name}`, subtitle: `Döwür: ${pb.label}${ws ? ' · ' + lk.workshops?.find(o => String(o.value) === ws)?.label : ''}`, head: ['Sene', 'Üpjünçi', 'Alan adam', 'Seh', 'Proýekt', 'Mukdar', 'Baha', 'Jemi'], numCols: [5, 6, 7],
      summary: [['Näçe gezek', String(d.totals.times)], ['Jemi mukdar', `${fmt(d.totals.qty)} ${d.unit}`], ['Sarp', moneyText(d.totals.spent)], ['Üpjünçi sany', String(d.totals.suppliers)], ['Ammarda', fmt(d.stock.total)]],
      rows: d.purchases.map((p: any) => [p.date, p.supplierName, p.buyerName, p.workshopName, p.projectName, `${fmt(p.qty)} ${p.unit || ''}`, fmt(p.price), `${fmt(p.total)} ${p.currency}`]),
      sections: [{ title: 'Üpjünçiler boýunça', head: ['Üpjünçi', 'Gezek', 'Mukdar', 'Sarp', 'Soňky baha'], numCols: [1, 2], rows: d.bySupplier.map((r: any) => [r.name, String(r.times), fmt(r.qty), moneyText(r.spent), pr(r.lastPrice)]) }] });
  }
  return (
    <div>
      <div className="head"><div className="row"><Link href="/products" className="back" title="Yza"><Icon name="back" /></Link><h1>{d ? d.name : '...'}</h1>{d?.codes?.length > 0 && <span className="chip">{d.codes.map((c: any) => c.code).join(', ')}</span>}{low && <span className="chip bad">Ammarda azaldy: almaly</span>}</div>
        <div className="row">{d && <button onClick={pdf}><Icon name="file" size={16} />PDF</button>}</div></div>
      <div className="row" style={{ marginBottom: 8 }}>{pb.bar}<select value={ws} onChange={e => setWs(e.target.value)} aria-label="Seh"><option value="">Ähli sehler</option>{lk.workshops?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
      {err && <div className="error">{err}</div>}
      {!d ? <p className="muted">...</p> : <>
        <div className="cards">
          <div className="card kpi"><div>Näçe gezek alyndy<div className="stat">{d.totals.times}</div></div></div>
          <div className="card kpi"><div>Jemi mukdar<div className="stat">{fmt(d.totals.qty)} {d.unit}</div></div></div>
          <div className="card kpi"><div>Sarp edilen<div className="stat"><Money v={d.totals.spent} /></div></div></div>
          <div className="card kpi"><div>Üpjünçi sany<div className="stat">{d.totals.suppliers}</div></div></div>
          <div className="card kpi"><div>Ammarda (hemmesi)<div className={'stat ' + (low ? 'neg' : '')}>{d.tracked ? `${fmt(d.stock.total)} ${d.unit}` : '—'}</div></div></div>
        </div>
        {d.tracked ? <div className="card"><div className="row" style={{ flexWrap: 'wrap' }}><b>Ammarda:</b>{d.stock.perWorkshop.map((w: any) => <span key={w.workshopId} className="chip">{w.name}: {fmt(w.qty)}</span>)}
          <span style={{ flex: 1 }} /><label className="row" style={{ gap: 6 }}>Iň az mukdar (azalsa duýduryş)<input type="number" step="any" value={minQ} onChange={e => setMinQ(e.target.value)} style={{ width: 110 }} disabled={!can('products', 'edit')} /></label>
          {can('products', 'edit') && <button onClick={saveMin}>Sakla</button>}{msg && <span className="pos">{msg}</span>}</div></div>
          : <p className="muted">Bu haryt entek ammara düşmändir (göni proýekte alnan), şonuň üçin ammar mukdary we iň az mukdar ýok.</p>}
        <div className="row" style={{ margin: '8px 0' }}>
          {([['sum', 'Üpjünçi / adam / seh / proýekt'], ['hist', `Satyn alyş taryhy (${d.purchases.length})`], ['price', 'Baha we aýlar']] as const).map(([k, t]) => <button key={k} className={'toggle' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{t}</button>)}</div>
        {tab === 'sum' && <div className="grid2" style={{ alignItems: 'start' }}>
          {grp('Haýsy üpjünçiden näçe alyndy', d.bySupplier, r => `/suppliers/${r.id}`)}{grp('Haýsy adam aldy', d.byBuyer, r => `/cashboxes/person/${r.id}`)}
          {grp('Haýsy seh üçin', d.byWorkshop, r => `/workshops/${r.id}`)}{grp('Haýsy proýekt üçin', d.byProject, r => `/projects/${r.id}`)}</div>}
        {tab === 'hist' && <><DataTable title={`Haryt: ${d.name}: satyn alyşlar`} subtitle={`Döwür: ${pb.label}`} rows={d.purchases} wsKey="workshopId" dateKey="date" exportSummary={rs => [['Jemi mukdar', fmt(rs.reduce((s: number, r: any) => s + r.qty, 0))]]}
          cols={[{ key: 'date', label: 'Sene' }, { key: 'supplierName', label: 'Üpjünçi', render: r => (r.supplierId ? <Link className="link" href={`/suppliers/${r.supplierId}`}>{r.supplierName}</Link> : '—') }, { key: 'buyerName', label: 'Alan adam', render: r => (r.buyerId ? <Link className="link" href={`/cashboxes/person/${r.buyerId}`}>{r.buyerName}</Link> : '—') },
            { key: 'workshopName', label: 'Seh' }, { key: 'projectName', label: 'Proýekt', render: r => (r.projectId ? <Link className="link" href={`/projects/${r.projectId}`}>{r.projectName}</Link> : '') },
            { key: 'qty', label: 'Mukdar', num: true, text: r => `${fmt(r.qty)} ${r.unit || ''}` }, { key: 'price', label: 'Baha', num: true }, { key: 'total', label: 'Jemi', num: true, text: r => `${fmt(r.total)} ${r.currency}` },
            { key: 'orderCode', label: 'Talap', render: r => (r.orderId ? <Link className="link" href={`/orders/${r.orderId}`}>{r.orderCode}</Link> : '') }] as Col[]} />
          {d.issues.length > 0 && <><h3>Ammardan çykarylanlar</h3><DataTable title={`Haryt: ${d.name}: ammardan çykarylanlar`} rows={d.issues} dateKey="date" noSearch
            cols={[{ key: 'date', label: 'Sene' }, { key: 'workshopName', label: 'Haýsy seh ammaryndan' }, { key: 'projectName', label: 'Proýekt' }, { key: 'toWorkshopName', label: 'Başga sehe' }, { key: 'qty', label: 'Mukdar', num: true }, { key: 'receiver', label: 'Alan' }]} /></>}</>}
        {tab === 'price' && <div className="grid2" style={{ alignItems: 'start' }}>
          <div className="card"><h3 style={{ marginTop: 0 }}>Baha üýtgemegi</h3>{d.prices.length ? <PriceChart prices={d.prices} /> : <p className="muted">Maglumat ýok</p>}</div>
          <div className="card"><h3 style={{ marginTop: 0 }}>Aýlar boýunça</h3><div className="tablewrap"><table><thead><tr><th>Aý</th><th className="num">Gezek</th><th className="num">Mukdar</th><th className="num">Sarp</th></tr></thead>
            <tbody>{d.byMonth.map((m: any) => <tr key={m.month}><td>{MONTHS[+m.month.slice(5) - 1]} {m.month.slice(0, 4)}</td><td className="num">{m.times}</td><td className="num">{fmt(m.qty)}</td><td className="num"><Money v={m.spent} /></td></tr>)}{!d.byMonth.length && <tr><td colSpan={4} className="muted">Maglumat ýok</td></tr>}</tbody></table></div></div></div>}
      </>}
    </div>);
}
