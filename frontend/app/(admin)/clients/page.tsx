'use client';
import PartnerList from '@/components/PartnerList';
import { Field } from '@/components/CrudPage';
const fields: Field[] = [
  { key: 'name', label: 'Ady', required: true }, { key: 'contact', label: 'Habarlaşylýan adam' }, { key: 'phone', label: 'Telefon' },
  { key: 'address', label: 'Salgysy' }, { key: 'note', label: 'Bellik', type: 'textarea', hideInTable: true }];
export default function P() { return <PartnerList kind="clients" title="Müşderiler" fields={fields} boughtLabel="Sargyt" debtLabel="Häzirki galan töleg" />; }
