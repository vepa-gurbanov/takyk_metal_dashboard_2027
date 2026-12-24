'use client';
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, homePath } from '@/lib/api';
import { BackupCodes, TwoFactorSetup } from '@/components/TwoFactor';

type Stage = 'pass' | 'code' | 'setup' | 'backup';

/** Login: 1) user name + password, 2) 6-digit code (authenticator app / Gmail / backup code). First login: set up the second step. */
export default function Login() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>('pass');
  const [username, setU] = useState(''); const [password, setP] = useState('');
  const [info, setInfo] = useState<any>(null); const [code, setCode] = useState(''); const [useBackup, setUseBackup] = useState(false);
  const [sent, setSent] = useState(''); const [done, setDone] = useState<any>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const enter = (r: any) => { localStorage.removeItem('token'); localStorage.setItem('user', JSON.stringify(r.user)); router.replace(homePath()); };
  const run = async (f: () => Promise<any>) => { setBusy(true); setErr(''); try { await f(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };

  const submitPass = (e: FormEvent) => { e.preventDefault(); run(async () => {
    const r = await api('/auth/login', { method: 'POST', body: { username, password } });
    if (r.stage === 'done') return enter(r);
    setInfo(r); setCode(''); setUseBackup(false); setSent(r.sent ? r.email : ''); setErr(r.mailError || ''); setStage(r.stage);
  }); };
  const submitCode = (e: FormEvent) => { e.preventDefault(); run(async () => {
    const r = await api('/auth/code/verify', { method: 'POST', body: { ticket: info.ticket, code } });
    if (r.backupUsed) alert(`Ätiýaçlyk kody ulanyldy. Galan kodlar: ${r.backupLeft}.${r.backupLeft <= 2 ? ' «Howpsuzlyk» sahypasynda täze kodlar alyň.' : ''}`);
    enter(r);
  }); };
  const sendMail = () => run(async () => { const r = await api('/auth/code/send', { method: 'POST', body: { ticket: info.ticket } }); setSent(r.email); });
  const back = () => { setStage('pass'); setInfo(null); setErr(''); setP(''); };
  const hasTotp = info?.methods?.includes('totp'), hasMail = info?.methods?.includes('email');

  return (
    <div className="login2">
      <div className="loginside">
        <img src="/takykmetal.png" alt="Takyk Metal" />
        <h2>Dolandyryş paneli</h2>
        <p>Satyn alyşlar, talaplar, sehler, proýektler, işgärler we kassalar — bir ýerde.</p>
        <ul><li>🔒 Iki ädimli giriş: parol + kod</li><li>📱 Google Authenticator ýa-da Duo Mobile</li><li>✉️ Gmail arkaly kod</li></ul>
      </div>
      <div className="loginmain">
        <div className="card logincard">
          <img src="/takykmetal.png" alt="Takyk Metal" className="loginlogo2" />
          <div className="steps"><span className={stage === 'pass' ? 'on' : 'ok'}>1 Parol</span><i /><span className={stage === 'pass' ? '' : 'on'}>2 Kod</span></div>

          {stage === 'pass' && <form onSubmit={submitPass} className="tf">
            <h1>Giriş</h1>
            <label>Ulanyjy ady<input value={username} onChange={e => setU(e.target.value)} autoFocus autoComplete="username" /></label>
            <label>Parol<input type="password" value={password} onChange={e => setP(e.target.value)} autoComplete="current-password" /></label>
            {err && <div className="error">{err}</div>}
            <button className="primary" disabled={busy || !username || !password}>{busy ? '...' : 'Dowam et'}</button>
          </form>}

          {stage === 'code' && <form onSubmit={submitCode} className="tf">
            <h1>Tassyklama kody</h1>
            <p className="muted" style={{ margin: 0 }}>{info.fullName}, {useBackup ? 'ätiýaçlyk kodlaryňyzyň birini ýazyň.' : hasTotp ? 'Google Authenticator ýa-da Duo Mobile programmasyndaky 6 sanly kody ýazyň.' : 'Gmail-iňize gelen 6 sanly kody ýazyň.'}</p>
            {!useBackup && hasMail && <div className="tfmail">{sent ? <span>✉️ Kod <b>{sent}</b> salgysyna iberildi.</span> : <span className="muted">{hasTotp ? 'Ýa-da kody Gmail-e alyň:' : ''}</span>}
              <button type="button" className="linkbtn" onClick={sendMail} disabled={busy}>{sent ? 'Täzeden iber' : `Kody Gmail-e iber (${info.email})`}</button></div>}
            {useBackup
              ? <input placeholder="XXXX-XXXX" value={code} onChange={e => setCode(e.target.value.toUpperCase())} autoFocus className="tfcode" />
              : <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} autoFocus className="tfcode" />}
            {err && <div className="error">{err}</div>}
            <button className="primary" disabled={busy || (useBackup ? code.replace(/[^A-Z0-9]/g, '').length !== 8 : code.length !== 6)}>{busy ? '...' : 'Gir'}</button>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <button type="button" className="linkbtn" onClick={back}>← Yza</button>
              {info.backupLeft > 0 && <button type="button" className="linkbtn" onClick={() => { setUseBackup(!useBackup); setCode(''); setErr(''); }}>{useBackup ? '6 sanly kod bilen gir' : 'Ätiýaçlyk kody bilen gir'}</button>}
            </div>
          </form>}

          {stage === 'setup' && <div className="tf">
            <h1>Ikinji ädimi sazlaň</h1>
            <p className="muted" style={{ margin: 0 }}>{info.fullName}, howpsuzlyk üçin her girişde paroldan soň kod soralýar. Kody nireden aljakdygyňyzy saýlaň (soňra «Howpsuzlyk» sahypasynda üýtgedip bilersiňiz).</p>
            <TwoFactorSetup ticket={info.ticket} defaultEmail={info.email} mail={info.mail} onDone={r => (r.backupCodes ? (setDone(r), setStage('backup')) : enter(r))} />
            <button type="button" className="linkbtn" onClick={back}>← Yza</button>
          </div>}

          {stage === 'backup' && done && <BackupCodes codes={done.backupCodes} onDone={() => enter(done)} doneLabel="Panele gir" />}
        </div>
        <p className="loginfoot">© Takyk Metal · Aşgabat</p>
      </div>
    </div>);
}
