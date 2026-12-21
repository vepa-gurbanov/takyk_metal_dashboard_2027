'use client';
import Link from 'next/link';
import { ReactNode, useEffect, useState } from 'react';
import Icon from '@/components/Icon';
import { api, can } from '@/lib/api';
import { Bal, addM, pick, usePeriodBar } from '@/lib/periodbar';

type M = { Manat: number; USD: number };
const sumAcc = (rows: any[], acc: string, k: 'received' | 'spent' | 'balance'): M => rows.reduce((t, r) => addM(t, pick(r.accounts[acc], k)), { Manat: 0, USD: 0 });

/** Dashboard of all kassas: people (work + personal account), workshops, foreign. */
export default function Cashboxes() {
  const pb = usePeriodBar('month'); const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [q, setQ] = useState('');
  useEffect(() => { setD(null); api('/cashboxes' + pb.query()).then(setD).catch(e => setErr(e.message)); }, [pb.from, pb.to]);
  const people = (d?.people || []).filter((r: any) => !q || r.name.toLowerCase().includes(q.toLowerCase()));
  const wsl = (d?.workshops || []).filter((r: any) => !q || r.name.toLowerCase().includes(q.toLowerCase()));
  const tile = (key: string, href: string, title: string, sub: string, body: ReactNode) => (
    <Link key={key} href={href} className="card tile"><div className="row" style={{ justifyContent: 'space-between' }}><b>{title}</b><Icon name="next" size={16} /></div><span className="muted">{sub}</span>{body}</Link>);
  return (
    <div>
      <div className="head"><h1>Kassalar</h1></div>
      <p className="muted">Her satyn alyjynyň (Iş we Şahsy hasap), her sehiň we daşary ýurduň kassasy. Kassany açyp, ondan nämeleriň alnandygyny görüň. Galan = alnan pul − sarp edilen.</p>
      <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>{pb.bar}<input placeholder="Gözleg (ady)..." value={q} onChange={e => setQ(e.target.value)} style={{ width: 200 }} /></div>
      {err && <div className="error">{err}</div>}
      {!d ? <p className="muted">...</p> : <>
        <div className="cards">
          <div className="card kpi"><div>Adamlar: Iş hasaby, galan<div className="stat"><Bal v={sumAcc(d.people, 'Iş', 'balance')} /></div></div></div>
          <div className="card kpi"><div>Adamlar: Şahsy hasap, galan<div className="stat"><Bal v={sumAcc(d.people, 'Şahsy', 'balance')} /></div></div></div>
          <div className="card kpi"><div>Adamlar: sarp edilen (döwürde)<div className="stat"><Bal v={addM(sumAcc(d.people, 'Iş', 'spent'), sumAcc(d.people, 'Şahsy', 'spent'))} /></div></div></div>
          {d.workshops.length > 0 && <div className="card kpi"><div>Sehler: kassalaryň jemi<div className="stat"><Bal v={d.workshops.reduce((t: M, w: any) => addM(t, { Manat: w.Manat.balance, USD: w.USD.balance }), { Manat: 0, USD: 0 })} /></div></div></div>}
          {d.foreign && <div className="card kpi"><div>Daşary ýurt kassasy<div className="stat"><Bal v={{ Manat: d.foreign.Manat.balance, USD: d.foreign.USD.balance }} /></div></div></div>}
        </div>
        {d.foreign && can('foreign') && <><h2>Daşary ýurt</h2><div className="cards">{tile('f', '/foreign?tab=kassa', 'Daşary ýurt kassasy', 'Merkezi ofis sargytlary üçin', <div className="stat"><Bal v={{ Manat: d.foreign.Manat.balance, USD: d.foreign.USD.balance }} /></div>)}</div></>}
        {d.workshops.length > 0 && <><h2>Sehleriň kassalary</h2><div className="cards">
          {wsl.map((w: any) => tile('w' + w.id, `/cashboxes/workshop/${w.id}`, w.name, w.lastDate ? `soňky çykdajy: ${w.lastDate}` : 'çykdajy ýok', <>
            <div className="stat"><Bal v={{ Manat: w.Manat.balance, USD: w.USD.balance }} /></div>
            <span className="muted">alnan: <Bal v={{ Manat: w.Manat.received, USD: w.USD.received }} /> sarp: <Bal v={{ Manat: w.Manat.spent, USD: w.USD.spent }} /></span></>))}</div></>}
        <h2>Adamlaryň kassalary</h2>
        <div className="cards">{people.map((r: any) => tile('p' + r.id, `/cashboxes/person/${r.id}`, r.name, `${r.purchaseLines} satyn alyş setiri`, <>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div><span className="muted">Iş hasaby</span><div className="stat" style={{ fontSize: 17 }}><Bal v={pick(r.accounts['Iş'], 'balance')} /></div></div>
            <div><span className="muted">Şahsy hasap</span><div className="stat" style={{ fontSize: 17 }}><Bal v={pick(r.accounts['Şahsy'], 'balance')} /></div></div></div>
          <span className="muted">sarp (döwürde): <Bal v={addM(pick(r.accounts['Iş'], 'spent'), pick(r.accounts['Şahsy'], 'spent'))} /></span></>))}
          {!people.length && <p className="muted">Maglumat ýok</p>}</div></>}
    </div>);
}
