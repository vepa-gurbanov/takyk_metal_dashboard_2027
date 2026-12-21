'use client';
import { useEffect, useState } from 'react';
import { apiBlobUrl } from '@/lib/api';

export default function AuthImage({ name, className, alt, onClick }: { name: string; className?: string; alt?: string; onClick?: (url: string) => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => { let alive = true; let u = ''; apiBlobUrl('/orders/files/' + name).then(x => { u = x; if (alive) setUrl(x); }).catch(() => {}); return () => { alive = false; if (u) URL.revokeObjectURL(u); }; }, [name]);
  if (!url) return <span className={'imgph ' + (className || '')}>...</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt || ''} className={className} onClick={() => onClick?.(url)} style={onClick ? { cursor: 'zoom-in' } : undefined} />;
}
