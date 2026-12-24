'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getUser, homePath } from '@/lib/api';
/** start page: the dashboard, or the first page the user's roles allow */
export default function Home() { const r = useRouter(); useEffect(() => { r.replace(getUser() ? homePath() : '/login'); }, [r]); return null; }
