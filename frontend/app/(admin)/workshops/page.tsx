'use client';
import CrudPage from '@/components/CrudPage';
export default function P() {
  return <CrudPage title="Sehler" endpoint="/workshops" canDelete={false} linkKey="name" hint="Sehiň adyna basyp, onuň şahsy sahypasyna (gündelik we aýlyk hasabatlar) giriň."
    fields={[{ key: 'name', label: 'Ady', required: true }, { key: 'code', label: 'Kody (2 harp)', required: true }]} />;
}
