'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Money, moneyText, usePeriod } from '@/lib/period';
import CrudPage, { Field } from './CrudPage';
import SupplierPay from './SupplierPay';

type Props = { kind: 'suppliers' | 'clients'; title: string; fields: Field[]; boughtLabel: string; debtLabel: string };
export default function PartnerList({ kind, title, fields, boughtLabel, debtLabel }: Props) {
  const { query, label, picker } = usePeriod();
  const [stats, setStats] = useState<Record<number, any>>({}); const [err, setErr] = useState(''); const [tick, setTick] = useState(0);
  useEffect(() => { api(`/reports/partners/${kind}${query}`).then(r => setStats(Object.fromEntries(r.map((x: any) => [x.id, x])))).catch(e => setErr(e.message)); }, [kind, query, tick]);
  return <CrudPage title={title} endpoint={'/' + kind} fields={fields} linkKey="name" hint="Jikme-jik maglumat üçin adyna basyň."
    actions={kind === 'suppliers' ? r => <SupplierPay supplierId={r.id} supplierName={r.name} debts={stats[r.id]?.debtByWorkshop} onDone={() => setTick(t => t + 1)} /> : undefined}
    extra={<div className="filters">{picker}{err && <div className="error">{err}</div>}</div>}
    extraCols={[
      { label: `${boughtLabel} (${label})`, render: r => <Money v={stats[r.id]?.bought} />, text: r => moneyText(stats[r.id]?.bought) },
      { label: debtLabel, render: r => <Money v={stats[r.id]?.debt} bad />, text: r => moneyText(stats[r.id]?.debt) },
    ]} />;
}
