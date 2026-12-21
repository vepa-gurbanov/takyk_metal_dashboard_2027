'use client';
import CrudPage, { CUR } from '@/components/CrudPage';
export default function P() { return <CrudPage title="Seh tölegleri" endpoint="/workshop-payments" hint="Bir seh başga sehe pul töleýär (sehler arasy hasaplaşyk)." fields={[
  { key: 'date', label: 'Sene', type: 'date' }, { key: 'fromWorkshopId', label: 'Töleg beren seh', ref: 'workshops', required: true }, { key: 'toWorkshopId', label: 'Alyjy seh', ref: 'allWorkshops', required: true },
  { key: 'amount', label: 'Mukdary', type: 'number', required: true }, { key: 'currency', label: 'Walýuta', type: 'select', options: CUR, default: 'Manat' }, { key: 'note', label: 'Bellik' }]} />; }
