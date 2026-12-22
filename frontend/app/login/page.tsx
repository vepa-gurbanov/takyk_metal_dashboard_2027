'use client';
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, homePath } from '@/lib/api';

export default function Login() {
  const router = useRouter();
  const [username, setU] = useState(''); const [password, setP] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await api('/auth/login', { method: 'POST', body: { username, password } });
      localStorage.setItem('token', r.token); localStorage.setItem('user', JSON.stringify(r.user)); router.replace(homePath());
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="login"><form className="card" onSubmit={submit}>
      <img src="/takykmetal.png" alt="Takyk Metal" className="loginlogo" /><p className="muted" style={{ margin: 0, textAlign: 'center' }}>Dolandyryş paneline giriş</p>
      <input placeholder="Ulanyjy ady" value={username} onChange={e => setU(e.target.value)} autoFocus />
      <input type="password" placeholder="Parol" value={password} onChange={e => setP(e.target.value)} />
      {err && <div className="error">{err}</div>}
      <button className="primary" disabled={busy}>{busy ? '...' : 'Girmek'}</button>
    </form></div>);
}
