'use client';
import { useEffect, useState } from 'react';
import type { Opt } from '@/lib/lookups';

// one switch for the whole page: finished projects stay hidden until somebody asks for them
let show = false; const subs = new Set<(v: boolean) => void>();
export function useShowDone() {
  const [v, setV] = useState(show);
  useEffect(() => { subs.add(setV); return () => { subs.delete(setV); }; }, []);
  return [v, (x: boolean) => { show = x; subs.forEach(f => f(x)); }] as const;
}
/** the options to offer: open projects, plus finished ones when asked, plus the one already chosen */
export function visibleProjects(opts: Opt[] | undefined, showDone: boolean, current?: any) {
  return (opts || []).filter(o => !o.done || showDone || (current !== undefined && current !== '' && String(o.value) === String(current)));
}
/** Project / order select: "Workshop - Project", finished projects only after ticking the box. */
export default function ProjectSelect({ options, value, onChange, empty = '—', disabled }: { options?: Opt[]; value: any; onChange: (v: string) => void; empty?: string; disabled?: boolean }) {
  const [showDone, setShowDone] = useShowDone();
  const list = visibleProjects(options, showDone, value); const hidden = (options || []).filter(o => o.done).length;
  return (
    <span className="psel">
      <select value={value ?? ''} disabled={disabled} onChange={e => onChange(e.target.value)}><option value="">{empty}</option>{list.map(o => <option key={o.value} value={o.value}>{o.label}{o.done ? ' (tamamlanan)' : ''}</option>)}</select>
      {hidden > 0 && <label className="chk"><input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} />Tamamlanan proýektleri hem görkez</label>}
    </span>);
}
