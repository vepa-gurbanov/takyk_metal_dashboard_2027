'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import { api, can, getUser, homePath, logout } from '@/lib/api';
import Icon from './Icon';

const NAV: [string, string, string, string][] = [   // group, page, label, icon
  ['Umumy', 'dashboard', 'Dolandyryş paneli', 'dashboard'], ['Umumy', 'reports', 'Hasabatlar', 'chart'],
  ['Satyn alyş', 'orders', 'Talaplar (sargytlar)', 'clock'], ['Satyn alyş', 'purchases', 'Satyn alyşlar', 'cart'], ['Satyn alyş', 'money-requests', 'Alnan pullar', 'money'], ['Satyn alyş', 'warehouse', 'Ammar (jemi)', 'box'], ['Satyn alyş', 'products', 'Harytlar', 'tag'], ['Satyn alyş', 'cashboxes', 'Kassalar', 'wallet'], ['Satyn alyş', 'expenses', 'Goşmaçalar we hyzmatlar', 'tool'], ['Satyn alyş', 'foreign', 'Daşary ýurt', 'swap'], ['Satyn alyş', 'workshop-payments', 'Seh tölegleri', 'swap'],
  ['Hyzmatdaşlar', 'suppliers', 'Üpjünçiler', 'truck'], ['Hyzmatdaşlar', 'supplier-payments', 'Üpjünçi tölegleri', 'card'], ['Hyzmatdaşlar', 'clients', 'Müşderiler', 'users'], ['Hyzmatdaşlar', 'client-payments', 'Müşderi tölegleri', 'wallet'],
  ['Önümçilik', 'projects', 'Proýektler', 'briefcase'], ['Önümçilik', 'assets', 'Esbaplar', 'tool'],
  ['Işgärler', 'employees', 'Işgärler', 'user'], ['Işgärler', 'attendance', 'Işgärler tabeli', 'calendar'], ['Işgärler', 'meals', 'Nahar', 'food'],
  ['Sazlamalar', 'workshops', 'Sehler (sahypalary)', 'factory'], ['Sazlamalar', 'users', 'Ulanyjylar', 'user'], ['Sazlamalar', 'visitors', 'Myhmanlar', 'users'], ['Sazlamalar', 'roles', 'Rol we rugsatlar', 'shield'], ['Sazlamalar', 'security', 'Howpsuzlyk', 'shield'],
];
const ADMIN_ONLY = ['users', 'roles', 'visitors'];

export default function Shell({ children }: { children: ReactNode }) {
  const router = useRouter(); const path = usePathname();
  const [ok, setOk] = useState(false); const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!getUser()) { router.replace('/login'); return; }
    api('/auth/me').then(u => localStorage.setItem('user', JSON.stringify(u))).catch(() => {}).finally(() => setOk(true));
  }, []);
  if (!ok) return null;
  const user = getUser();
  const allowed = (p: string) => (ADMIN_ONLY.includes(p) ? user?.role === 'admin' : p === 'workshops' ? user?.role === 'admin' || can('workshops') : p === 'attendance' ? can('employees') : p === 'security' ? true : can(p));
  const items = NAV.filter(n => (user?.mustChangePassword ? n[1] === 'security' : allowed(n[1])));
  const page = path.split('/')[1];
  if (user?.mustChangePassword && page !== 'security') { if (typeof window !== 'undefined') router.replace('/security'); return null; }
  if (page === 'dashboard' && !can('dashboard')) { if (typeof window !== 'undefined') router.replace(homePath()); return null; }
  return (
    <div className="shell">
      <aside className={open ? 'open' : ''}>
        <Link href={homePath()} className="brand"><img src="/takykmetal.png" alt="Takyk Metal" /></Link>
        <nav>{items.map(([group, p, label, icon], i) => (
          <div key={p}>
            {group !== items[i - 1]?.[0] && <div className="group">{group}</div>}
            <Link href={'/' + p} className={page === p ? 'active' : ''} onClick={() => setOpen(false)}><Icon name={icon} />{label}</Link>
          </div>))}</nav>
        <div className="who"><div>{user?.fullName}<small>{user?.roleName || user?.role}</small></div><button onClick={logout} title="Çykmak"><Icon name="logout" /></button></div>
      </aside>
      <main><button className="burger" onClick={() => setOpen(!open)}>☰</button>
        {NAV.some(n => n[1] === page) && !allowed(page) ? <div className="card">Bu sahypany görmäge rugsadyňyz ýok.</div> : children}</main>
    </div>);
}
