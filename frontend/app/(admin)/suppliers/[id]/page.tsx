'use client';
import { useParams } from 'next/navigation';
import PartnerDetail from '@/components/PartnerDetail';
export default function P() { const params = useParams<{ id: string }>(); return <PartnerDetail kind="suppliers" id={params.id} boughtLabel="Satyn alnan" debtLabel="Häzirki bergimiz" rowsTitle="Satyn alnan harytlar" />; }
