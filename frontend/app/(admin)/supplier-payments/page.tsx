'use client';
import CrudPage, { CUR } from '@/components/CrudPage';
export default function P() { return <CrudPage title="Üpjünçi tölegleri" endpoint="/supplier-payments" hint="Üpjünçä bergini tölemek (mysal: 100000 bergiden 50000)." fields={[
  { key: 'date', label: 'Sene', type: 'date' }, { key: 'supplierId', label: 'Üpjünçi', ref: 'suppliers', required: true }, { key: 'workshopId', label: 'Seh', ref: 'workshops', required: true },
  { key: 'amount', label: 'Mukdary', type: 'number', required: true }, { key: 'currency', label: 'Walýuta', type: 'select', options: CUR, default: 'Manat' },
  { key: 'personId', label: 'Töleg beren adam', ref: 'users' }, { key: 'account', label: 'Adamyň hasaby', type: 'select', options: [{ value: 'Iş', label: 'Iş' }, { value: 'Şahsy', label: 'Şahsy' }], default: 'Iş' }, { key: 'method', label: 'Töleg usuly' }, { key: 'note', label: 'Bellik', hideInTable: true }]} />; }
