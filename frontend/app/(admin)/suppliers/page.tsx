'use client';
import PartnerList from '@/components/PartnerList';
import { Field } from '@/components/CrudPage';
const fields: Field[] = [
  { key: 'name', label: 'Ady', required: true }, { key: 'contact', label: 'Habarlaşylýan adam' }, { key: 'phone', label: 'Telefon' },
  { key: 'address', label: 'Salgysy / Bazar' }, { key: 'goods', label: 'Näme üpjün edýär' }, { key: 'note', label: 'Bellik', type: 'textarea', hideInTable: true }];
export default function P() { return <PartnerList kind="suppliers" title="Üpjünçiler" fields={fields} boughtLabel="Satyn alnan" debtLabel="Häzirki bergimiz" />; }
