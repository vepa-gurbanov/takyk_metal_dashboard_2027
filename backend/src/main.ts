import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';

/** read backend/.env (KEY=value lines) without overriding variables that are already set */
function loadEnv() {
  const f = path.join(process.cwd(), '.env'); if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/); if (!m || line.trim().startsWith('#')) continue;
    const v = m[2].replace(/^(['"])(.*)\1$/, '$2'); if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadEnv();
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { json } from 'express';
import helmet from 'helmet';
import { allowedOrigins } from './auth/session';

/** anyone who knows JWT_SECRET can sign in as anybody, so a missing or published one is refused */
function checkSecret() {
  const s = process.env.JWT_SECRET || '';
  if (s.length >= 32 && !/^(change-this|dev-secret)/.test(s)) return;
  console.error('\nJWT_SECRET (backend/.env) ýok, gysga ýa-da nusgadaky ýaly. Täze gizlin açar dörediň we .env faýlyna ýazyň:\n  node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"\n');
  process.exit(1);
}

async function bootstrap() {
  checkSecret();
  const { AppModule } = await import('./app.module');   // after .env is loaded (the module reads JWT_SECRET, DB_PATH...)
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  if (process.env.TRUST_PROXY) app.set('trust proxy', +process.env.TRUST_PROXY || process.env.TRUST_PROXY);   // behind nginx/Caddy: 1 = real visitor address for the attempt limits
  app.use(helmet({ frameguard: { action: 'deny' }, contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } }));
  app.use((_req: any, res: any, next: any) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  const origins = allowedOrigins();
  app.enableCors({ origin: origins, credentials: true });
  // a changing request sent by another website is refused (browsers always name the website in these headers)
  app.use((req: any, res: any, next: any) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const o = req.headers.origin;
    if ((o && !origins.includes(o)) || (!o && req.headers['sec-fetch-site'] === 'cross-site')) return res.status(403).json({ statusCode: 403, message: 'Başga saýtdan sorag kabul edilmeýär' });
    next();
  });
  // size limits: small for login, large only for invoice photos (base64) and bulk loading
  app.use('/auth', json({ limit: '20kb' }));
  app.use('/visits', json({ limit: '4kb' }));
  app.use(/^\/orders\/receipts\/\d+\/images\/?$/i, json({ limit: '15mb' }));
  app.use(/^\/(attendance|advances)\/bulk\/?$/i, json({ limit: '10mb' }));
  app.use(json({ limit: '1mb' }));
  // only this computer by default; HOST=0.0.0.0 opens it to the network (then use HTTPS in front)
  const host = process.env.HOST || '127.0.0.1', port = +process.env.PORT || 4000;
  await app.listen(port, host);
  console.log(`API: http://localhost:${port}` + (['127.0.0.1', 'localhost'].includes(host) ? ' (diňe şu kompýuter)' : ` (tor üçin açyk: ${host})`));
}
bootstrap();
