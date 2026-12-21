'use client';
import PartnerDetail from '@/components/PartnerDetail';
export default function P({ params }: { params: { id: string } }) { return <PartnerDetail kind="clients" id={params.id} boughtLabel="Sargyt" debtLabel="Häzirki galan töleg" rowsTitle="Sargytlar" />; }
