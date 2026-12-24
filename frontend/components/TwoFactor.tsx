'use client';
import { useState } from 'react';
import { api } from '@/lib/api';

/**
 * Setting up the second login step: an authenticator app (Google Authenticator, Duo Mobile, Microsoft Authenticator)
 * by QR code, or a Gmail address confirmed by a code. With `ticket` it runs right after the password (first login);
 * without it, for the signed-in user (Howpsuzlyk page).
 */
export function TwoFactorSetup({ ticket, password, defaultEmail = '', mail = true, only, onDone }: { ticket?: string; password?: string; defaultEmail?: string; mail?: boolean; only?: 'totp' | 'email'; onDone: (r: any) => void }) {
  const [mode, setMode] = useState<'totp' | 'email' | null>(only || null);
  const [qr, setQr] = useState<any>(null); const [email, setEmail] = useState(defaultEmail); const [sent, setSent] = useState<any>(null);
  const [code, setCode] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<any>) => { setBusy(true); setErr(''); try { await f(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  const startTotp = () => run(async () => { setMode('totp'); setCode(''); setQr(await api('/auth/setup/totp/start', { method: 'POST', body: { ticket, password } })); });
  const confirmTotp = () => run(async () => onDone(await api('/auth/setup/totp/confirm', { method: 'POST', body: { ticket, code } })));
  const sendMail = () => run(async () => { setSent(await api('/auth/setup/email/start', { method: 'POST', body: { ticket, password, email } })); setCode(''); });
  const confirmMail = () => run(async () => onDone(await api('/auth/setup/email/confirm', { method: 'POST', body: { ticket, code } })));
  return <div className="tf">
    {only === 'totp' && !qr && <button type="button" className="primary" onClick={startTotp} disabled={busy}>{busy ? '...' : 'QR kody görkez'}</button>}
    {!only && <div className="tfchoice">
      <button type="button" className={'tfopt' + (mode === 'totp' ? ' on' : '')} onClick={startTotp} disabled={busy}>
        <b>📱 Programma</b><span>Google Authenticator ýa-da Duo Mobile: QR kody skanirläň</span></button>
      <button type="button" className={'tfopt' + (mode === 'email' ? ' on' : '')} onClick={() => { setMode('email'); setErr(''); setCode(''); }} disabled={busy}>
        <b>✉️ Gmail</b><span>Her girişde kod e-poçtaňyza gelýär</span></button>
    </div>}
    {mode === 'totp' && qr && <div className="tfstep">
      <ol className="muted"><li>Telefonda <b>Google Authenticator</b> ýa-da <b>Duo Mobile</b> açyň → «+» → QR kody skanirläň.</li><li>Programmanyň görkezýän 6 sanly kodyny ýazyň.</li></ol>
      <div className="tfqr"><img src={qr.qr} alt="QR kod" width={180} height={180} /><div><div className="muted" style={{ fontSize: 12 }}>Skanirläp bilmeseňiz, açary el bilen giriziň:</div><code className="tfsecret">{qr.secret.replace(/(.{4})/g, '$1 ').trim()}</code></div></div>
      <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6 sanly kod" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} autoFocus className="tfcode" />
      <button type="button" className="primary" disabled={busy || code.length !== 6} onClick={confirmTotp}>{busy ? '...' : 'Tassykla'}</button>
    </div>}
    {mode === 'email' && <div className="tfstep">
      {!mail && <p className="error" style={{ margin: 0 }}>Serwerde Gmail (SMTP) sazlanmadyk: kod backend penjiresinde görkeziler. Administratora habar beriň.</p>}
      {!sent ? <>
        <input type="email" placeholder="siz@gmail.com" value={email} onChange={e => setEmail(e.target.value)} autoFocus />
        <button type="button" className="primary" disabled={busy || !email} onClick={sendMail}>{busy ? '...' : 'Kod iber'}</button>
      </> : <>
        <p className="muted" style={{ margin: 0 }}>Kod <b>{sent.email}</b> salgysyna iberildi (10 minut işleýär).</p>
        <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6 sanly kod" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} autoFocus className="tfcode" />
        <button type="button" className="primary" disabled={busy || code.length !== 6} onClick={confirmMail}>{busy ? '...' : 'Tassykla'}</button>
        <button type="button" className="linkbtn" disabled={busy} onClick={() => setSent(null)}>Başga salgy / täze kod</button>
      </>}
    </div>}
    {err && <div className="error">{err}</div>}
  </div>;
}

/** one-time backup codes, shown once */
export function BackupCodes({ codes, onDone, doneLabel = 'Ýazyp aldym, dowam et' }: { codes: string[]; onDone: () => void; doneLabel?: string }) {
  const [ok, setOk] = useState(false);
  const txt = `Takyk Metal: ätiýaçlyk kodlary (her biri bir gezek işleýär)\n\n${codes.join('\n')}\n`;
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' })); a.download = 'takyk-metal-atiyaclyk-kodlary.txt'; a.click(); setOk(true); };
  return <div className="tf">
    <p style={{ margin: 0 }}><b>Ätiýaçlyk kodlary</b></p>
    <p className="muted" style={{ margin: 0 }}>Telefonyňyz ýitse ýa-da Gmail açylmasa, şu kodlaryň biri bilen girip bilersiňiz. Her kod bir gezek işleýär. Howpsuz ýerde saklaň: bu kodlar täzeden görkezilmez.</p>
    <div className="tfcodes">{codes.map(c => <code key={c}>{c}</code>)}</div>
    <div className="row"><button type="button" onClick={download}>Faýl edip ýükle</button><button type="button" onClick={() => { navigator.clipboard?.writeText(codes.join('\n')); setOk(true); }}>Göçür</button></div>
    <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} style={{ width: 'auto' }} />Kodlary sakladym</label>
    <button type="button" className="primary" disabled={!ok} onClick={onDone}>{doneLabel}</button>
  </div>;
}
