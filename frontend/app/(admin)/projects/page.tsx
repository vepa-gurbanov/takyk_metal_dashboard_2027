'use client';
import CrudPage, { CUR } from '@/components/CrudPage';
import { can } from '@/lib/api';
const ST = ['Taýýarlanýar', 'Öndürilýär', 'Oturdylýar', 'Tamamlandy', 'Ýatyryldy'].map(v => ({ value: v, label: v }));
export default function P() { return <CrudPage title="Proýektler / Sargytlar" endpoint="/projects" linkKey="name" fields={[
  { key: 'name', label: 'Ady', required: true }, { key: 'workshopId', label: 'Seh', ref: 'workshops', required: true }, { key: 'clientId', label: 'Müşderi', ref: 'clients' },
  { key: 'status', label: 'Ýagdaýy', type: 'select', options: ST, default: 'Taýýarlanýar' }, ...(can('contract-prices') ? [{ key: 'price', label: 'Ylalaşyk bahasy', type: 'number' as const }] : []),
  { key: 'currency', label: 'Walýuta', type: 'select', options: CUR, default: 'Manat' }, { key: 'orderDate', label: 'Sargyt senesi', type: 'date' },
  { key: 'dueDate', label: 'Tamamlanmaly sene', type: 'date', hideInTable: true }, { key: 'doneDate', label: 'Tamamlanan sene', type: 'date', default: '', hideInTable: true },
  { key: 'laborManat', label: 'Zähmet haky Manat', type: 'number', hideInTable: true }, { key: 'laborUsd', label: 'Zähmet haky USD', type: 'number', hideInTable: true },
  { key: 'note', label: 'Bellik', type: 'textarea', hideInTable: true }]} />; }
