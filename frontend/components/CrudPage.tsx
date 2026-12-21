'use client';
import Link from 'next/link';
import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { api, can, fmt, today } from '@/lib/api';
import Icon from './Icon';
import ProjectSelect from './ProjectSelect';
import DataTable, { Col } from './DataTable';
import { Opt, useLookups } from '@/lib/lookups';

export type Field = {
  key: string; label: string; type?: 'text' | 'number' | 'date' | 'select' | 'textarea' | 'checkbox' | 'multi';   // multi = several options (array)
  ref?: string; options?: Opt[]; required?: boolean; default?: any; hideInTable?: boolean; hideInForm?: boolean; render?: (v: any, row: any) => ReactNode;
};
type Props = { title: string; endpoint: string; fields: Field[]; actions?: (row: any, reload: () => void) => ReactNode; canDelete?: boolean; hint?: string; extra?: ReactNode;
  linkKey?: string; page?: string; extraCols?: { label: string; render: (row: any) => ReactNode; text?: (row: any) => string }[]; rowClass?: (row: any) => string; dateKey?: string; noWorkshopFilter?: boolean };

export default function CrudPage({ page: pageKey, title, endpoint, fields, actions, canDelete = true, hint, extra, linkKey, extraCols = [], rowClass, dateKey, noWorkshopFilter }: Props) {
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<any | null>(null);
  const refs = useMemo(() => Array.from(new Set(fields.filter(f => f.ref).map(f => f.ref as string))), []);
  const lk = useLookups(refs);
  const page = pageKey || endpoint.slice(1);
  const optsOf = (f: Field): Opt[] => f.options || (f.ref ? lk[f.ref] || [] : []);
  const labelOf = (f: Field, v: any) => (v === null || v === undefined || v === '' ? '' : f.type === 'multi' ? (Array.isArray(v) ? v : [v]).map(x => optsOf(f).find(o => String(o.value) === String(x))?.label ?? x).join(', ') : f.type === 'select' || f.ref ? optsOf(f).find(o => String(o.value) === String(v))?.label ?? v : f.type === 'number' ? fmt(v) : f.type === 'checkbox' ? (v ? '✔' : '') : v);

  const load = useCallback(() => { api(endpoint).then(setRows).catch(e => setError(e.message)); }, [endpoint]);
  useEffect(load, [load]);

  const newRow = () => Object.fromEntries(fields.map(f => [f.key, f.default !== undefined ? f.default : f.type === 'date' ? today() : f.type === 'checkbox' ? false : f.type === 'multi' ? [] : '']));
  async function save() {
    setError('');
    try {
      const body: any = { ...editing };
      for (const f of fields) { if (f.type === 'number' || f.ref) body[f.key] = body[f.key] === '' || body[f.key] == null ? null : +body[f.key]; }
      await api(editing.id ? `${endpoint}/${editing.id}` : endpoint, { method: editing.id ? 'PUT' : 'POST', body });
      setEditing(null); load();
    } catch (e: any) { setError(e.message); }
  }
  async function remove(r: any) { if (!confirm('Pozmalymy?')) return; try { await api(`${endpoint}/${r.id}`, { method: 'DELETE' }); load(); } catch (e: any) { setError(e.message); } }

  const fcols = fields.filter(f => !f.hideInTable);
  const cols: Col[] = [
    ...fcols.map(f => ({ key: f.key, label: f.label, num: f.type === 'number', text: (r: any) => String(labelOf(f, r[f.key]) ?? ''),
      render: f.key === linkKey ? (r: any) => <Link className="link" href={`${endpoint}/${r.id}`}>{labelOf(f, r[f.key])}</Link> : f.render ? (r: any) => f.render!(r[f.key], r) : undefined })),
    ...extraCols.map(c => ({ key: 'x_' + c.label, label: c.label, num: true, render: c.render, text: c.text || (() => ''), noFilter: !c.text })),
  ];
  const dk = dateKey || fields.find(f => f.type === 'date' && !f.hideInTable)?.key;
  const hasWs = fields.some(f => f.key === 'workshopId');
  return (
    <div>
      <div className="head"><h1>{title}</h1><div className="row">
        {can(page, 'add') && <button className="primary" onClick={() => setEditing(newRow())}><Icon name="plus" />Täze</button>}</div></div>
      {hint && <p className="muted">{hint}</p>}
      {extra}
      {error && <div className="error">{error}</div>}
      <DataTable title={title} rows={rows} cols={cols} rowClass={rowClass} wsKey={hasWs && !noWorkshopFilter ? 'workshopId' : undefined} dateKey={dk}
        actions={r => (<>{actions?.(r, load)}
          {can(page, 'edit') && <button className="icon" title="Üýtget" onClick={() => setEditing({ ...r })}><Icon name="edit" size={16} /></button>}
          {canDelete && can(page, 'delete') && <button className="icon danger" title="Poz" onClick={() => remove(r)}><Icon name="trash" size={16} /></button>}</>)} />
      {editing && (
        <div className="modal" onClick={() => setEditing(null)}><div className="card modalbody" onClick={e => e.stopPropagation()}>
          <h2>{editing.id ? 'Üýtget' : 'Täze'}: {title}</h2>
          <div className="grid2">
            {fields.filter(f => !f.hideInForm).map(f => (
              <label key={f.key} className={f.type === 'textarea' || f.type === 'multi' ? 'full' : ''}>{f.label}{f.required ? ' *' : ''}
                {f.type === 'multi' ? <span className="row" style={{ flexWrap: 'wrap', gap: '4px 14px' }}>{optsOf(f).map(o => { const cur: any[] = Array.isArray(editing[f.key]) ? editing[f.key] : editing[f.key] ? [editing[f.key]] : [];
                  return <label key={o.value} className="row" style={{ gap: 4, fontWeight: 400 }}><input type="checkbox" checked={cur.map(String).includes(String(o.value))} onChange={e => setEditing({ ...editing, [f.key]: e.target.checked ? [...cur, o.value] : cur.filter(x => String(x) !== String(o.value)) })} />{o.label}</label>; })}</span>
                : f.ref === 'projects' ? <ProjectSelect options={lk.projects} value={editing[f.key] ?? ''} onChange={v => setEditing({ ...editing, [f.key]: v })} />
                : f.type === 'select' || f.ref ? (
                  <select value={editing[f.key] ?? ''} onChange={e => setEditing({ ...editing, [f.key]: e.target.value })}>
                    <option value="">—</option>{optsOf(f).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                ) : f.type === 'textarea' ? <textarea value={editing[f.key] ?? ''} onChange={e => setEditing({ ...editing, [f.key]: e.target.value })} />
                : f.type === 'checkbox' ? <input type="checkbox" checked={!!editing[f.key]} onChange={e => setEditing({ ...editing, [f.key]: e.target.checked })} />
                : <input type={f.type || 'text'} step="any" value={editing[f.key] ?? ''} onChange={e => setEditing({ ...editing, [f.key]: e.target.value })} />}
              </label>))}
          </div>
          {error && <div className="error">{error}</div>}
          <div className="row end"><button onClick={() => setEditing(null)}>Ýatyr</button><button className="primary" onClick={save}>Ýatda sakla</button></div>
        </div></div>)}
    </div>);
}
export const CUR: Opt[] = [{ value: 'Manat', label: 'Manat' }, { value: 'USD', label: 'USD' }];
export const PAY: Opt[] = [{ value: 'Nagt', label: 'Nagt' }, { value: 'Ýazgy', label: 'Ýazgy' }];
