'use client';
import { useParams } from 'next/navigation';
import PartnerDetail from '@/components/PartnerDetail';
export default function P() { const params = useParams<{ id: string }>(); return <PartnerDetail kind="clients" id={params.id} boughtLabel="Sargyt" debtLabel="Häzirki galan töleg" rowsTitle="Sargytlar" />; }
