import './globals.css';
import { ReactNode } from 'react';
import VisitTracker from '@/components/VisitTracker';
export const metadata = { title: 'Takyk Metal: dolandyryş paneli', icons: { icon: '/takykmetal.png', apple: '/takykmetal.png' } };
export default function RootLayout({ children }: { children: ReactNode }) {
  // suppressHydrationWarning: browser extensions (Grammarly etc.) add attributes to <html>/<body> before React loads.
  // It only ignores attribute differences on these two tags, not on the rest of the page.
  return <html lang="tk" suppressHydrationWarning><body suppressHydrationWarning><VisitTracker />{children}</body></html>;
}
