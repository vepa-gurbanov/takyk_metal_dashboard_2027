'use client';
import CrudPage, { CUR, Field } from '@/components/CrudPage';
import { useEffect, useState } from 'react';
import DataTable from '@/components/DataTable';
import { api, can, fmt } from '@/lib/api';
const fields: Field[] = [
  { key: 'requestDate', label: 'Sorag senesi', type: 'date' }, { key: 'personId', label: 'Sorag eden (pul alýan)', ref: 'users', required: true },
  { key: 'workshopId', label: 'Seh', ref: 'workshops', required: true }, { key: 'reason', label: 'Sebäbi / maksady' },
  { key: 'projectId', label: 'Proýekt / Sargyt', ref: 'projects' }, { key: 'amount', label: 'Mukdary', type: 'number', required: true },
  { key: 'currency', label: 'Walýuta', type: 'select', options: CUR, default: 'Manat' }, { key: 'account', label: 'Hasap (Iş / Şahsy)', type: 'select', options: [{ value: 'Iş', label: 'Iş' }, { value: 'Şahsy', label: 'Şahsy' }], default: 'Iş' }, { key: 'giver', label: 'Pul berýän (kimden)' },
  { key: 'confirmed', label: 'Boss ✔', type: 'checkbox', hideInForm: true }, { key: 'confirmDate', label: 'Tasdyk senesi', hideInForm: true },
  { key: 'note', label: 'Bellik', type: 'textarea', hideInTable: true },
];
/** money handed to the foreign kassa is listed here automatically (it is also taken from the giver's own kassa) */
function ForeignIn() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { api('/foreign-cash').then(setRows).catch(() => setRows([])); }, []);
  if (!rows.length) return null;
  return <div style={{ marginTop: 24 }}><h2>Daşary ýurt kassasyna geçirilen pullar (awtomatik)</h2>
    <DataTable title="Daşary ýurt kassasyna geçirilen pullar" rows={rows} dateKey="date" cols={[{ key: 'date', label: 'Sene' }, { key: 'giverName', label: 'Kim berdi', text: r => r.giverName + (r.giverType === 'person' ? ` (${r.giverAccount} hasap)` : r.giverType === 'workshop' ? ' (seh kassasy)' : '') }, { key: 'paid', label: 'Berlen', text: r => (r.paidAmount ? `${fmt(r.paidAmount)} ${r.paidCurrency}` : '—') }, { key: 'rate', label: 'Kurs', text: r => (r.rate ? String(r.rate) : '') }, { key: 'amount', label: 'Daşary ýurt kassasyna', num: true, text: r => `${fmt(r.amount)} ${r.currency}` }, { key: 'note', label: 'Bellik' }]} /></div>;
}
export default function Money() {
  const boss = can('money-requests', 'confirm');
  return <><CrudPage title="Alnan pullar" endpoint="/money-requests" fields={fields} hint="Pul soraň; boss ✔ basanda pul 'alnan' bolýar we adamyň saýlanan hasabyna (Iş ýa-da Şahsy) ýazylýar."
    actions={(r, reload) => boss && <button className={r.confirmed ? '' : 'ok'} onClick={async () => { await api(`/money-requests/${r.id}/confirm`, { method: 'POST', body: { confirmed: !r.confirmed } }); reload(); }}>{r.confirmed ? '☐ Yzyna al' : '✔ Tassykla'}</button>} /><ForeignIn /></>;
}
