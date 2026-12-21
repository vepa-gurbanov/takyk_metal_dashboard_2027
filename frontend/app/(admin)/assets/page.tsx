'use client';
import CrudPage, { CUR } from '@/components/CrudPage';
const ST = ['Gowy', 'Bejergi gerek', 'Zaýalanan', 'Ýazyldy'].map(v => ({ value: v, label: v }));
export default function P() { return <CrudPage title="Esbaplar" endpoint="/assets" fields={[
  { key: 'name', label: 'Ady', required: true }, { key: 'inventoryNo', label: 'Inwentar №' }, { key: 'kind', label: 'Görnüşi' }, { key: 'workshopId', label: 'Seh', ref: 'workshops', required: true },
  { key: 'date', label: 'Alnan sene', type: 'date', default: '' }, { key: 'cost', label: 'Bahasy', type: 'number' }, { key: 'currency', label: 'Walýuta', type: 'select', options: CUR, default: 'Manat' },
  { key: 'personId', label: 'Jogapkär adam', ref: 'users' }, { key: 'status', label: 'Ýagdaýy', type: 'select', options: ST, default: 'Gowy' },
  { key: 'place', label: 'Ýerleşýän ýeri', hideInTable: true }, { key: 'note', label: 'Bellik', hideInTable: true }]} />; }
