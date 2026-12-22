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

async function bootstrap() {
  const { AppModule } = await import('./app.module');   // after .env is loaded (the module reads JWT_SECRET, DB_PATH...)
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useBodyParser('json', { limit: '20mb' });   // invoice photos arrive as base64
  app.enableCors({ origin: (process.env.CORS_ORIGIN || 'http://localhost:3000').split(','), credentials: true });
  await app.listen(+process.env.PORT || 4000);
  console.log('API: http://localhost:' + (process.env.PORT || 4000));
}
bootstrap();
