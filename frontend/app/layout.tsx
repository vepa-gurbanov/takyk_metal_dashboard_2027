import './globals.css';
import { ReactNode } from 'react';
import VisitTracker from '@/components/VisitTracker';
export const metadata = { title: 'Takyk Metal: dolandyryş paneli', icons: { icon: '/takykmetal.png', apple: '/takykmetal.png' } };
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="tk"><body><VisitTracker />{children}</body></html>;
}
