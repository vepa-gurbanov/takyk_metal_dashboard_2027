import * as nodemailer from 'nodemailer';

/**
 * Sends login codes by e-mail. Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=465, SMTP_USER=you@gmail.com,
 * SMTP_PASS=<16-letter Google "App password"> (Google account → Security → 2-Step Verification → App passwords).
 * Without SMTP settings the code is printed in the backend window instead (for testing only).
 */
let transport: nodemailer.Transporter | null | undefined;
function getTransport() {
  if (transport !== undefined) return transport;
  const host = process.env.SMTP_HOST, user = process.env.SMTP_USER, pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return (transport = null);
  const port = +(process.env.SMTP_PORT || 465);
  return (transport = nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } }));
}
export const mailConfigured = () => !!getTransport();

export async function sendCode(to: string, code: string, why: 'login' | 'setup') {
  const t = getTransport();
  const subject = why === 'login' ? `Takyk Metal: giriş kody ${code}` : `Takyk Metal: e-poçtany tassyklamak kody ${code}`;
  const text = `${why === 'login' ? 'Dolandyryş paneline giriş kody' : 'E-poçta salgyňyzy tassyklamak kody'}: ${code}\n\nKod 10 minut işleýär. Eger siz soramadyk bolsaňyz, bu haty äsgermäň we parolyňyzy çalşyň.\n\nTakyk Metal`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#14213d">
    <p>${why === 'login' ? 'Dolandyryş paneline giriş kody' : 'E-poçta salgyňyzy tassyklamak kody'}:</p>
    <p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:12px 0">${code}</p>
    <p style="color:#666">Kod 10 minut işleýär. Eger siz soramadyk bolsaňyz, bu haty äsgermäň we parolyňyzy çalşyň.</p><p>Takyk Metal</p></div>`;
  if (!t) { console.log(`\n[2FA] SMTP sazlanmadyk: ${to} üçin kod = ${code}\n`); return { dev: true }; }
  await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html });
  return { dev: false };
}
