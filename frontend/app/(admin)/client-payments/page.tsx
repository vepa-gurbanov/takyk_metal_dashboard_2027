'use client';
import CrudPage, { CUR } from '@/components/CrudPage';
export default function P() { return <CrudPage title="Müşderi tölegleri" endpoint="/client-payments" fields={[
  { key: 'date', label: 'Sene', type: 'date' }, { key: 'clientId', label: 'Müşderi', ref: 'clients' }, { key: 'projectId', label: 'Proýekt / Sargyt', ref: 'projects', required: true },
  { key: 'amount', label: 'Mukdary', type: 'number', required: true }, { key: 'currency', label: 'Walýuta', type: 'select', options: CUR, default: 'Manat' },
  { key: 'method', label: 'Töleg usuly' }, { key: 'note', label: 'Bellik', hideInTable: true }]} />; }
