import { Injectable, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import { dirname, join, resolve } from 'path';

/** view = a page was opened, login = signed in, fail = wrong password or code */
export type VisitKind = 'view' | 'login' | 'fail';
export type Visit = { at: number; kind: VisitKind; ip: string; user: string; path: string; ref: string; ua: string; browser: string; os: string; device: string; lang: string; screen: string; tz: string };

const DAY = 86_400_000;
const MAX_VIEWS = 20_000, MAX_LOGINS = 5_000;   // counted apart, so a flood of page views cannot push out the sign-in attempts
/** visitor text: one line, no control characters, limited length */
export const clean = (x: any, max: number) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max) : '');
export const plainIp = (ip: any) => { const s = clean(ip, 60).replace(/^::ffff:/i, ''); return s === '::1' ? '127.0.0.1' : s; };

export function readAgent(ua: string, touch = 0) {
  const v = (re: RegExp) => re.exec(ua)?.[1] || '';
  const bot = /bot|crawl|spider|slurp|curl|wget|python|headless|scan|http-client|^$/i.test(ua);
  const browsers: [string, RegExp][] = [['Edge', /Edg(?:A|iOS)?\/(\d+)/], ['Opera', /(?:OPR|OPiOS)\/(\d+)/], ['Yandex', /YaBrowser\/(\d+)/], ['Samsung Internet', /SamsungBrowser\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+)[\d.]* .*Safari/]];
  const b = browsers.find(([, re]) => re.test(ua));
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1);   // an iPad calls itself a Mac
  const android = v(/Android ([\d.]+)/), model = v(/Android [\d.]+; (?:[a-z]{2}-[a-z]{2}; )?([^;)]+?)(?: Build|[;)])/i);
  const os = ipad ? 'iPadOS' : /iPhone/.test(ua) ? ('iOS ' + v(/iPhone OS (\d+)/)).trim() : /Android/.test(ua) ? ('Android ' + android).trim() + (model && model !== 'K' ? ` (${model.slice(0, 40)})` : '') : /Windows/.test(ua) ? 'Windows' : /Macintosh/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
  const device = bot ? 'Robot' : ipad || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'Planşet' : /iPhone|Mobile/.test(ua) ? 'Telefon' : 'Kompýuter';
  return { browser: b ? `${b[0]} ${v(b[1])}` : '', os, device };
}

/**
 * Who visited the site. Kept in its own file next to the database (one JSON line per visit): the database file is rewritten
 * completely on every save, and visits of strangers must not cause that. Old visits are deleted after VISIT_DAYS days (90).
 */
@Injectable()
export class VisitLog implements OnModuleInit {
  private rows: Visit[] = [];
  private file = resolve(process.env.VISITS_PATH || join(dirname(process.env.DB_PATH || 'data.sqlite'), 'visits.jsonl'));
  private queue: Promise<unknown> = Promise.resolve();
  readonly days = Math.min(365, Math.max(1, +(process.env.VISIT_DAYS || 0) || 90));

  onModuleInit() {
    let text = ''; try { text = fs.readFileSync(this.file, 'utf8'); } catch { /* first start */ }
    for (const l of text.split('\n')) { if (!l) continue; try { const r = JSON.parse(l); if (r && typeof r.at === 'number') this.rows.push(r); } catch { /* a half-written last line */ } }
    this.prune(true);
    setInterval(() => this.prune(), 3_600_000).unref();
  }
  add(req: any, kind: VisitKind, d: { user?: string; path?: any; ref?: any; screen?: any; tz?: any; touch?: any } = {}) {
    const ua = clean(req.headers?.['user-agent'], 300);
    const r: Visit = { at: Date.now(), kind, ip: plainIp(req.ip), user: clean(d.user, 100), path: clean(d.path, 200).split(/[?#]/)[0], ref: clean(d.ref, 200).split(/[?#]/)[0], ua, ...readAgent(ua, +d.touch || 0),
      lang: clean(req.headers?.['accept-language'], 100).split(/[,;]/)[0].slice(0, 20), screen: /^\d{1,5}x\d{1,5}$/.test(d.screen) ? d.screen : '', tz: clean(d.tz, 50) };
    this.rows.push(r);
    if (this.rows.length > (MAX_VIEWS + MAX_LOGINS) * 1.1) this.prune(true);
    else this.write(() => fs.promises.appendFile(this.file, JSON.stringify(r) + '\n', { mode: 0o600 }));
  }
  /** newest first */
  list(max: number) { return this.rows.slice(-max).reverse(); }
  since(at: number) { return this.rows.filter(r => r.at >= at); }

  private prune(force = false) {
    const from = Date.now() - this.days * DAY; let views = 0, logins = 0;
    const keep = this.rows.slice().reverse().filter(r => r.at >= from && (r.kind === 'view' ? ++views <= MAX_VIEWS : ++logins <= MAX_LOGINS)).reverse();
    if (!force && keep.length === this.rows.length) return;
    this.rows = keep; const text = keep.map(r => JSON.stringify(r) + '\n').join('');
    this.write(async () => { await fs.promises.writeFile(this.file + '.tmp', text, { mode: 0o600 }); await fs.promises.rename(this.file + '.tmp', this.file); });
  }
  /** one write at a time; a full disk must never stop the site */
  private write(f: () => Promise<unknown>) { this.queue = this.queue.then(f).catch(e => console.error('[myhmanlar] ýazylmady:', e?.message)); }
}
