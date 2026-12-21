'use client';
import { useEffect, useState } from 'react';
import CrudPage from '@/components/CrudPage';
import { api } from '@/lib/api';
export default function P() {
  const [roles, setRoles] = useState<{ value: string; label: string }[]>([]);
  useEffect(() => { api('/roles').then(r => setRoles(r.map((x: any) => ({ value: x.key, label: x.name + (x.workshopId ? ' 🏭' : '') })))).catch(() => {}); }, []);
  return <CrudPage title="Ulanyjylar we adamlar" endpoint="/users" hint="Her satyn alýan we pul alýan adam şu ýerde bolmaly (adamyň hasaby). Parol diňe täze ýa-da üýtgedilende ýazylýar. Bir adama birnäçe rol berip bolýar: rugsatlar goşulýar. 🏭 = seh roly: şeýle roly bolan adam diňe şol sehleriň maglumatlaryny görýär (seh roly ýok bolsa, ähli sehleri görýär)."
    fields={[{ key: 'fullName', label: 'Ady, familiýasy', required: true }, { key: 'username', label: 'Ulanyjy ady', required: true }, { key: 'roles', label: 'Rollary', type: 'multi', options: roles, default: ['buyer'] },
      { key: 'password', label: 'Parol', hideInTable: true }, { key: 'active', label: 'Işjeň', type: 'checkbox', default: true }]} />;
}
