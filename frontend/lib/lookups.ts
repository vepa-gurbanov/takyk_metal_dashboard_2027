'use client';
import { useEffect, useState } from 'react';
import { api } from './api';

export type Opt = { value: number | string; label: string; done?: boolean };
/** finished or cancelled projects are hidden in project pick-lists unless asked for */
export const isDoneProject = (r: any) => r.status === 'Tamamlandy' || r.status === 'Ýatyryldy';
const SRC: Record<string, { path: string; label: (r: any) => string }> = {
  workshops: { path: '/workshops', label: r => r.name },              // only the user's workshops
  allWorkshops: { path: '/workshop-names', label: r => r.name },      // every workshop (payments / transfers to another workshop)
  suppliers: { path: '/suppliers', label: r => r.name },
  clients: { path: '/clients', label: r => r.name },
  projects: { path: '/projects', label: r => r.name },
  users: { path: '/users', label: r => r.fullName },
  items: { path: '/reports/warehouse', label: r => `${r.code} ${r.name}` },
};
export function useLookups(refs: string[]) {
  const [data, setData] = useState<Record<string, Opt[]>>({});
  useEffect(() => {
    let alive = true;
    Promise.all(refs.map(async r => {
      const res = await api(SRC[r].path);
      const rows = r === 'items' ? res.items : res;
      if (r === 'projects') {   // "Gapy seh - Mekdep binasy": the workshop first, finished ones flagged
        const ws: any[] = await api('/workshops').catch(() => []);
        const opts: Opt[] = rows.map((x: any) => ({ value: x.id, label: `${ws.find(w => w.id === x.workshopId)?.name || '—'} - ${x.name}`, done: isDoneProject(x) }));
        return [r, opts.sort((a, b) => a.label.localeCompare(b.label))] as [string, Opt[]];
      }
      return [r, rows.map((x: any) => ({ value: x.id, label: SRC[r].label(x) }))] as [string, Opt[]];
    })).then(e => alive && setData(Object.fromEntries(e)));
    return () => { alive = false; };
  }, [refs.join(',')]);
  return data;
}
