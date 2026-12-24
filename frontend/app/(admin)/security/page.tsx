'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { BackupCodes, TwoFactorSetup } from '@/components/TwoFactor';

/** Howpsuzlyk: the signed-in user's second login step (authenticator app, Gmail), backup codes and password. */
export default function Security() {
  const [s, setS] = useState<any>(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [setup, setSetup] = useState<'totp' | 'email' | null>(null); const [codes, setCodes] = useState<string[] | null>(null);
  const [cur, setCur] = useState('');   // the password again, before the login protection is changed
  const [pw, setPw] = useState({ current: '', password: '', again: '' });
  const load = useCallback(() => { api('/auth/security').then(setS).catch(e => setErr(e.message)); }, []);
  useEffect(load, [load]);
  const run = async (f: () => Promise<any>) => { setErr(''); setMsg(''); try { await f(); } catch (e: any) { setErr(e.message); } };
  if (!s) return <p className="muted">{err || '...'}</p>;
  const must = !!getUser()?.mustChangePassword;
  const done = (r: any) => { setSetup(null); setCur(''); if (r.backupCodes) setCodes(r.backupCodes); setMsg('Ýatda saklandy.'); load(); };
  return <div>
    <div className="head"><h1>Howpsuzlyk</h1></div>
    <p className="muted">Her girişde paroldan soň 6 sanly kod soralýar. Kody programmadan (Google Authenticator / Duo Mobile) ýa-da Gmail-den alyp bilersiňiz. Telefon ýitse: ätiýaçlyk kody ýa-da administrator «2FA-ny täzele» edip biler.</p>
    {must && <p className="error">Parolyňyz wagtlaýyn ýa-da hemmelere belli. Dowam etmek üçin aşakda täze parol goýuň.</p>}
    {s.twoFactorOff && <p className="error">Serwerde ikinji ädim öçürilen (TWO_FACTOR=off). Diňe gyssagly ýagdaý üçin.</p>}
    {err && <div className="error">{err}</div>}{msg && <p className="pos">{msg}</p>}
    {!codes && !must && <div className="card" style={{ maxWidth: 520 }}><label>Kody, Gmail-i ýa-da ätiýaçlyk kodlaryny üýtgetmek üçin häzirki parolyňyzy ýazyň
      <input type="password" value={cur} onChange={e => setCur(e.target.value)} autoComplete="current-password" /></label></div>}
    {codes ? <div className="card" style={{ maxWidth: 520 }}><BackupCodes codes={codes} onDone={() => setCodes(null)} doneLabel="Taýýar" /></div> : <>
      {!must && <div className="cards" style={{ alignItems: 'stretch' }}>
        <div className="card"><h3 style={{ marginTop: 0 }}>📱 Programma (Google Authenticator / Duo Mobile)</h3>
          <p>{s.totp ? <span className="chip ok">Sazlanan</span> : <span className="chip wait">Sazlanmadyk</span>}</p>
          {setup === 'totp' ? <TwoFactorSetup only="totp" password={cur} onDone={done} /> : <div className="row">
            <button disabled={!cur} onClick={() => setSetup('totp')}>{s.totp ? 'Täze telefon / täzeden sazla' : 'Sazla'}</button>
            {s.totp && <button className="danger" disabled={!cur} onClick={() => confirm('Programmany aýyrmalymy? Soňra kod diňe Gmail-e geler.') && run(async () => { await api('/auth/security/totp/remove', { method: 'POST', body: { password: cur } }); setCur(''); load(); })}>Aýyr</button>}</div>}</div>
        <div className="card"><h3 style={{ marginTop: 0 }}>✉️ Gmail</h3>
          <p>{s.email && s.emailVerified ? <><span className="chip ok">Sazlanan</span> {s.email}</> : <span className="chip wait">Sazlanmadyk</span>}</p>
          {!s.mail && <p className="muted">Serwerde e-poçta (SMTP) heniz sazlanmadyk.</p>}
          {setup === 'email' ? <TwoFactorSetup only="email" password={cur} defaultEmail={s.email} mail={s.mail} onDone={done} /> : <button disabled={!cur} onClick={() => setSetup('email')}>{s.email && s.emailVerified ? 'Salgyny üýtget' : 'Gmail goş'}</button>}</div>
        <div className="card"><h3 style={{ marginTop: 0 }}>🔑 Ätiýaçlyk kodlary</h3>
          <p>Galan: <b>{s.backupLeft}</b></p>
          <button disabled={!cur} onClick={() => confirm('Täze kodlar döredilsinmi? Köne kodlar işlemez.') && run(async () => setCodes((await api('/auth/security/backup-codes', { method: 'POST', body: { password: cur } })).backupCodes))}>Täze kodlar al</button></div>
      </div>}
      <div className="card" style={{ maxWidth: 520 }}><h3 style={{ marginTop: 0 }}>Paroly çalyş</h3>
        <div className="grid2">
          <label className="full">Häzirki parol<input type="password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></label>
          <label>Täze parol (azyndan 10)<input type="password" value={pw.password} onChange={e => setPw({ ...pw, password: e.target.value })} autoComplete="new-password" /></label>
          <label>Täze parol (gaýtadan)<input type="password" value={pw.again} onChange={e => setPw({ ...pw, again: e.target.value })} autoComplete="new-password" /></label></div>
        <div className="row end"><button className="primary" disabled={!pw.current || pw.password.length < 10 || pw.password !== pw.again}
          onClick={() => run(async () => { const r = await api('/auth/security/password', { method: 'POST', body: { current: pw.current, password: pw.password } }); localStorage.setItem('user', JSON.stringify(r.user)); if (must) { window.location.href = '/'; return; } setPw({ current: '', password: '', again: '' }); setMsg('Parol çalşyldy.'); })}>Çalyş</button></div></div>
    </>}
  </div>;
}
