'use client';
import { useEffect, useState } from 'react';
import CrudPage from '@/components/CrudPage';
import { api } from '@/lib/api';
import Icon from '@/components/Icon';
export default function P() {
  const [roles, setRoles] = useState<{ value: string; label: string }[]>([]);
  useEffect(() => { api('/roles').then(r => setRoles(r.map((x: any) => ({ value: x.key, label: x.name + (x.workshopId ? ' 🏭' : '') })))).catch(() => {}); }, []);
  return <CrudPage title="Ulanyjylar we adamlar" endpoint="/users" actions={(r, reload) => <button className="icon" title="2FA-ny täzele (telefon ýitse): indiki girişde täzeden sazlar" onClick={() => confirm(`${r.fullName}: ikinji ädim (programma, ätiýaçlyk kodlary) aýrylsynmy? Indiki girişde täzeden sazlar.`) && api(`/users/${r.id}/reset-2fa`, { method: 'POST' }).then(reload).catch(e => alert(e.message))}><Icon name="shield" size={16} /></button>}
    hint="Gmail ýazsaňyz, ol tassyklanan hasaplanýar we kod şol salga gelýär. Her satyn alýan we pul alýan adam şu ýerde bolmaly (adamyň hasaby). Parol (azyndan 10 harp) diňe täze ýa-da üýtgedilende ýazylýar; ol wagtlaýyn: adam indiki girişinde öz parolyny goýýar. Bir adama birnäçe rol berip bolýar: rugsatlar goşulýar. 🏭 = seh roly: şeýle roly bolan adam diňe şol sehleriň maglumatlaryny görýär (seh roly ýok bolsa, ähli sehleri görýär)."
    fields={[{ key: 'fullName', label: 'Ady, familiýasy', required: true }, { key: 'username', label: 'Ulanyjy ady', required: true }, { key: 'roles', label: 'Rollary', type: 'multi', options: roles, default: ['buyer'] },
      { key: 'email', label: 'Gmail (kod üçin)', hideInTable: false }, { key: 'twoFactor', label: 'Ikinji ädim', hideInForm: true },
      { key: 'password', label: 'Parol', hideInTable: true }, { key: 'active', label: 'Işjeň', type: 'checkbox', default: true }]} />;
}
