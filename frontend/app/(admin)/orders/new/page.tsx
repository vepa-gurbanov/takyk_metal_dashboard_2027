'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import Icon from '@/components/Icon';
import OrderLines, { Line, emptyLine, toApiLines } from '@/components/OrderLines';
import { api } from '@/lib/api';
import { useLookups } from '@/lib/lookups';

export default function NewOrder() {
  const router = useRouter(); const lk = useLookups(['workshops', 'projects']);
  const [workshopId, setWorkshopId] = useState(''); const [note, setNote] = useState(''); const [lines, setLines] = useState<Line[]>(Array.from({ length: 5 }, emptyLine));
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { try { const w = localStorage.getItem('lastWorkshop'); if (w) setWorkshopId(w); } catch {} }, []);
  async function send() {
    setErr('');
    if (!workshopId) { setErr('Sehi saýlaň'); return; }
    const items = toApiLines(lines);
    if (!items.length) { setErr('Iň bolmanda bir haryt ýazyň'); return; }
    setBusy(true);
    try {
      const r = await api('/orders', { method: 'POST', body: { workshopId: +workshopId, note, items } });
      try { localStorage.setItem('lastWorkshop', workshopId); } catch {}
      router.push(`/orders/${r.id}`);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  }
  return (
    <div>
      <div className="head"><div className="row"><Link href="/orders" className="back" title="Yza"><Icon name="back" /></Link><h1>Täze talap</h1></div>
        <div className="row"><button className="primary" onClick={send} disabled={busy}><Icon name="check" />Talap iber</button></div></div>
      <p className="muted">Talap nomeri iberenden soň awtomatik berilýär. Boss talaby bütin tassyklap ýa-da içine girip käbir harytlary ret edip biler. Her talap diňe özüňize we bossa görünýär.</p>
      {err && <div className="error">{err}</div>}
      <div className="card"><div className="grid2">
        <label>Seh *<select value={workshopId} onChange={e => setWorkshopId(e.target.value)}><option value="">—</option>{lk.workshops?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
        <label>Bellik<input value={note} onChange={e => setNote(e.target.value)} placeholder="Meselem: ýüze çykan işler üçin" /></label></div></div>
      <h2>Harytlar</h2>
      <OrderLines lines={lines} onChange={setLines} projects={lk.projects || []} workshops={lk.workshops || []} />
      <div className="row end" style={{ marginTop: 12 }}><Link href="/orders" className="btn">Ýatyr</Link><button className="primary" onClick={send} disabled={busy}><Icon name="check" />Talap iber</button></div>
    </div>);
}
