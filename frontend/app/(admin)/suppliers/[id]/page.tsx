'use client';
import PartnerDetail from '@/components/PartnerDetail';
export default function P({ params }: { params: { id: string } }) { return <PartnerDetail kind="suppliers" id={params.id} boughtLabel="Satyn alnan" debtLabel="Häzirki bergimiz" rowsTitle="Satyn alnan harytlar" />; }
