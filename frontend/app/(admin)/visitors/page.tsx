'use client';
import { useEffect, useState } from 'react';
import DataTable, { Col } from '@/components/DataTable';
import { api, fmt } from '@/lib/api';

const KIND: Record<string, [string, string]> = { view: ['Sahypa açdy', ''], login: ['Girdi', ' ok'], fail: ['Nädogry giriş', ' bad'] };
const two = (n: number) => String(n).padStart(2, '0');
const when = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`; };

const COLS: Col[] = [
  { key: 'when', label: 'Wagty' },
  { key: 'kind', label: 'Näme etdi', text: r => KIND[r.kind]?.[0] || r.kind, render: r => <span className={'chip' + (KIND[r.kind]?.[1] || '')}>{KIND[r.kind]?.[0] || r.kind}</span> },
  { key: 'ip', label: 'IP salgy' },
  { key: 'user', label: 'Ulanyjy', text: r => r.user || 'Myhman' },
  { key: 'path', label: 'Sahypa' },
  { key: 'device', label: 'Enjam' }, { key: 'os', label: 'Ulgam' },
  { key: 'browser', label: 'Brauzer', render: r => <span title={r.ua}>{r.browser || '—'}</span> },
  { key: 'screen', label: 'Ekran' }, { key: 'lang', label: 'Dil' }, { key: 'tz', label: 'Wagt guşagy' }, { key: 'ref', label: 'Nireden geldi' },
];
export default function Visitors() {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState('');
  const load = () => api('/visits').then(x => { setD({ ...x, rows: x.rows.map((r: any, i: number) => ({ ...r, id: `${r.at}-${i}`, when: when(r.at) })) }); setErr(''); }).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  return (
    <div>
      <h1>Myhmanlar</h1>
      {err && <div className="err">{err}</div>}
      {d && <>
        <div className="cards">{([['Häzir saýtda (5 min)', d.online], ['Şu gün gelenler', d.visitors], ['Şu gün açylan sahypalar', d.views], ['Şu gün nädogry giriş', d.fails]] as [string, number][]).map(([t, n]) => <div key={t} className="card"><div className="muted">{t}</div><div className="stat">{fmt(n)}</div></div>)}</div>
        <DataTable title="Myhmanlar" rows={d.rows} cols={COLS} dateKey="when" empty="Heniz hiç kim gelmedi" toolbar={<button onClick={load}>Täzele</button>} />
        <p className="muted">Ýazgylar {d.days} günden soň özi pozulýar. Iň soňky 5000 ýazgy görkezilýär.</p>
      </>}
    </div>);
}
