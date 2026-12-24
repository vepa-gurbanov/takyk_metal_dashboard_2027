'use client';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { API } from '@/lib/api';

let last = '';   // React runs effects twice while developing: the same page is reported once
/** tells the API that a page was opened (the "Myhmanlar" page of the administrator). Never disturbs the visitor. */
export default function VisitTracker() {
  const path = usePathname();
  useEffect(() => {
    if (path === '/' || path === last) return;   // "/" only forwards to another page
    const first = !last; last = path;
    const ref = first && document.referrer && !document.referrer.startsWith(location.origin) ? document.referrer : '';
    fetch(API + '/visits', { method: 'POST', credentials: 'include', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, ref: ref.split(/[?#]/)[0].slice(0, 200), screen: `${screen.width}x${screen.height}`, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, touch: navigator.maxTouchPoints }) }).catch(() => {});
  }, [path]);
  return null;
}
