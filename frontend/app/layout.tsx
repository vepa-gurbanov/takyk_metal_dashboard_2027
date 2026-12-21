import './globals.css';
import { ReactNode } from 'react';
export const metadata = { title: 'Takyk Metal: dolandyryş paneli', icons: { icon: '/takykmetal.png', apple: '/takykmetal.png' } };
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="tk"><body>{children}</body></html>;
}
