'use client';
import { useState } from 'react';
import Icon from './Icon';
import { Opt } from '@/lib/lookups';
import { useShowDone, visibleProjects } from './ProjectSelect';

export type Line = { id?: number; itemName: string; unit: string; qty: string; dest: string; warehouseQty: string; note: string; locked?: boolean; state?: string; mealId?: number | null };   // dest 'm:' = Nahar ammary
export const emptyLine = (): Line => ({ itemName: '', unit: '', qty: '', dest: '', warehouseQty: '', note: '' });
const UNITS = ['dana', 'metr', 'kg', 'litr', 'm2', 'paket', 'kompl', 'rulon', 'list'];

/** Order lines as the API wants them */
export const toApiLines = (ls: Line[]) => ls.filter(l => l.itemName.trim() || l.qty).map(l => ({
  ...(l.id ? { id: l.id } : {}), itemName: l.itemName, unit: l.unit, qty: l.qty === '' ? null : +l.qty.replace(',', '.'),
  projectId: l.dest.startsWith('p:') ? +l.dest.slice(2) : null, destWorkshopId: l.dest.startsWith('w:') ? +l.dest.slice(2) : null,
  warehouseQty: !l.dest.startsWith('w:') && l.dest !== 'm:' && l.warehouseQty !== '' ? +l.warehouseQty.replace(',', '.') : null, note: l.note,
  meal: l.dest === 'm:', mealProductId: l.dest === 'm:' ? l.mealId || null : null,
}));
export const fromApiLine = (l: any): Line => ({ id: l.id, mealId: l.mealProductId || null, itemName: l.itemName, unit: l.unit || '', qty: String(l.qty), dest: l.mealProductId ? 'm:' : l.projectId ? 'p:' + l.projectId : l.destWorkshopId ? 'w:' + l.destWorkshopId : '', warehouseQty: l.warehouseQty != null && !l.destWorkshopId ? String(l.warehouseQty) : '', note: l.note || '', locked: l.status !== 'pending', state: l.state });

/** Fast entry grid: Enter in the last cell adds a row, and a block copied from Excel can be pasted in one go. */
export default function OrderLines({ lines, onChange, projects, workshops, canEditLocked }: { lines: Line[]; onChange: (l: Line[]) => void; projects: Opt[]; workshops: Opt[]; canEditLocked?: boolean }) {
  const [paste, setPaste] = useState(''); const [open, setOpen] = useState(false); const [showDone, setShowDone] = useShowDone();
  const set = (i: number, patch: Partial<Line>) => onChange(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const add = () => onChange([...lines, emptyLine()]);
  function importPaste() {
    const rows = paste.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(s => s.split(/\t|;/).map(x => x.trim()));
    const out: Line[] = rows.map(c => {
      const nums = c.filter(x => /^[\d.,]+$/.test(x));
      const qty = nums.length ? nums[nums.length - 1] : '';
      const text = c.filter(x => !(x === qty && /^[\d.,]+$/.test(x)));
      return { ...emptyLine(), itemName: text[0] || '', unit: text[1] || '', qty: qty.replace(',', '.'), note: text[2] || '' };
    }).filter(l => l.itemName);
    const base = lines.filter(l => l.itemName.trim() || l.qty || l.id);
    onChange([...base, ...out]); setPaste(''); setOpen(false);
  }
  return (
    <div>
      {projects.some(o => o.done) && <label className="chk" style={{ marginBottom: 6 }}><input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} />Tamamlanan proýektleri hem görkez (tamamlanan proýekte bellenmedik haryt bolup biler)</label>}
      <div className="card tablewrap"><table className="oltable">
        <thead><tr><th style={{ width: 34 }}>№</th><th>Haryt</th><th style={{ width: 90 }}>Ölçeg</th><th style={{ width: 100 }}>Mukdary</th><th style={{ width: 230 }}>Nirä (proýekt / seh ammary)</th><th style={{ width: 110 }}>Ammara mukdar</th><th>Bellik</th><th style={{ width: 40 }} /></tr></thead>
        <tbody>
          {lines.map((l, i) => { const lock = !!l.locked && !canEditLocked; return (
            <tr key={i} className={l.locked ? 'locked' : ''}>
              <td className="muted">{i + 1}</td>
              <td><input value={l.itemName} disabled={lock} onChange={e => set(i, { itemName: e.target.value })} placeholder="Harydyň ady" aria-label={`Haryt ${i + 1}`} /></td>
              <td><input list="units" value={l.unit} disabled={lock} onChange={e => set(i, { unit: e.target.value })} aria-label="Ölçeg" /></td>
              <td><input type="number" step="any" value={l.qty} disabled={lock} onChange={e => set(i, { qty: e.target.value })} aria-label="Mukdary" /></td>
              <td><select value={l.dest} disabled={lock} onChange={e => set(i, { dest: e.target.value })} aria-label="Nirä">
                <option value="">Bellenmedik (diňe sarp)</option>
                <option value="m:">🍲 Nahar ammary (aşhana)</option>
                <optgroup label="Proýekt / sargyt">{visibleProjects(projects, showDone, l.dest.startsWith('p:') ? l.dest.slice(2) : undefined).map(o => <option key={'p' + o.value} value={'p:' + o.value}>{o.label}</option>)}</optgroup>
                <optgroup label="Seh ammaryna (hemmesi)">{workshops.map(o => <option key={'w' + o.value} value={'w:' + o.value}>{o.label}</option>)}</optgroup></select></td>
              <td><input type="number" step="any" value={l.warehouseQty} disabled={lock || l.dest.startsWith('w:') || l.dest === 'm:'} onChange={e => set(i, { warehouseQty: e.target.value })} aria-label="Ammara mukdar" /></td>
              <td><input value={l.note} disabled={lock} onChange={e => set(i, { note: e.target.value })} onKeyDown={e => { if (e.key === 'Enter' && i === lines.length - 1) { e.preventDefault(); add(); } }} aria-label="Bellik" /></td>
              <td>{!lock && <button className="icon danger" title="Poz" onClick={() => onChange(lines.filter((_, k) => k !== i))}><Icon name="trash" size={16} /></button>}{lock && <span className="chip">{l.state}</span>}</td>
            </tr>); })}
        </tbody></table></div>
      <datalist id="units">{UNITS.map(u => <option key={u} value={u} />)}</datalist>
      <div className="row" style={{ marginTop: 8 }}>
        <button onClick={add}><Icon name="plus" size={16} />Setir goş</button>
        <button onClick={() => onChange([...lines, ...Array.from({ length: 5 }, emptyLine)])}>+5 setir</button>
        <button onClick={() => setOpen(!open)}>Excel-den ýapyşdyr</button>
        <span className="muted">{lines.filter(l => l.itemName.trim()).length} haryt</span>
      </div>
      {open && <div className="card" style={{ marginTop: 8 }}>
        <p className="muted" style={{ marginTop: 0 }}>Her setir bir haryt: <b>ady ⇥ ölçeg ⇥ mukdar</b> (Excel-den göçürip ýapyşdyryň; mukdar soňky san bolup biler).</p>
        <textarea rows={6} value={paste} onChange={e => setPaste(e.target.value)} placeholder={'Profil turba 40x40\tmetr\t120\nKebşirleme elektrody\tkg\t15'} />
        <div className="row end" style={{ marginTop: 8 }}><button className="primary" onClick={importPaste} disabled={!paste.trim()}>Goş</button></div></div>}
    </div>);
}
