'use client';
import { useEffect, useState } from 'react';

export type Mode = 'Manat' | 'USD' | 'allManat' | 'allUSD';
const KEY = 'fxRate', MKEY = 'fxMode';
type MV = { Manat: number; USD: number };

/**
 * Currency view for dashboards: Manat and USD apart (as before), or everything as ONE currency, using the rate typed next to the buttons
 * (Manat per 1 USD, default 18.5). The rate and the choice are remembered in this browser.
 */
export function useFx(defaultMode: Mode = 'Manat') {
  const [mode, setModeS] = useState<Mode>(defaultMode); const [rate, setRateS] = useState(18.5);
  useEffect(() => { try { const r = +(localStorage.getItem(KEY) || 0); if (r > 0) setRateS(r); const m = localStorage.getItem(MKEY) as Mode; if (m) setModeS(m); } catch { /* storage may be blocked */ } }, []);
  const setMode = (m: Mode) => { setModeS(m); try { localStorage.setItem(MKEY, m); } catch { /* ignore */ } };
  const setRate = (r: number) => { setRateS(r); try { if (r > 0) localStorage.setItem(KEY, String(r)); } catch { /* ignore */ } };
  const r = rate > 0 ? rate : 18.5;
  const unit: 'Manat' | 'USD' = mode === 'Manat' || mode === 'allManat' ? 'Manat' : 'USD';
  const combined = mode === 'allManat' || mode === 'allUSD';
  /** one number for the shown currency: a plain pick when apart, converted sum when combined */
  const conv = (v: MV) => (!combined ? v[unit] : unit === 'Manat' ? v.Manat + v.USD * r : v.USD + v.Manat / r);
  const bar = (
    <div className="filters" style={{ marginBottom: 0 }}>
      {([['Manat', 'Manat (aýratyn)'], ['USD', 'USD (aýratyn)'], ['allManat', 'Diňe Manat görkez'], ['allUSD', 'Diňe USD görkez']] as [Mode, string][]).map(([k, t]) => <button key={k} className={'toggle' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}>{t}</button>)}
      <label className="row" style={{ gap: 6 }} title="1 USD = ... Manat">Kurs: 1 USD =<input type="number" step="any" min="0" value={rate} onChange={e => setRate(+e.target.value)} style={{ width: 80 }} />Manat</label>
    </div>);
  return { mode, setMode, rate: r, setRate, unit, combined, conv, bar, note: combined ? `Hemmesi ${unit}-da (kurs 1 USD = ${r} Manat)` : unit };
}
