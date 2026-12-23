import { BadRequestException, CanActivate, Controller, ExecutionContext, ForbiddenException, Get, HttpException, Injectable, Post, Body, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { createHash } from 'crypto';
import * as QRCode from 'qrcode';
import { backupCodes, newSecret, normBackup, otpauthUrl, sixDigits, verifyTotp } from './totp';
import { mailConfigured, sendCode } from './mail';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { AppRole, LoginCode, PriceItem, Asset, Attendance, ClientPayment, Employee, EmployeeAdjust, EmployeeAdvance, Expense, MoneyRequest, Order, Project, Purchase, StockIssue, SupplierPayment, User, WorkshopPayment } from '../entities';
import { accessOf, bodyAllowed, canDo, rowAllowed } from '../access';

/** table behind each route, for the workshop check of changes */
const ROUTE_ENT: Record<string, any> = { purchases: Purchase, orders: Order, projects: Project, employees: Employee, 'money-requests': MoneyRequest, 'supplier-payments': SupplierPayment,
  'workshop-payments': WorkshopPayment, 'client-payments': ClientPayment, assets: Asset, expenses: Expense, 'price-list': PriceItem, issues: StockIssue, attendance: Attendance, advances: EmployeeAdvance, 'employee-adjust': EmployeeAdjust };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private jwt: JwtService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const h: string = req.headers['authorization'] || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) throw new UnauthorizedException();
    try { req.user = await this.jwt.verifyAsync(token); } catch { throw new UnauthorizedException(); }
    if (req.user.purpose) throw new UnauthorizedException();   // login-step tickets are not sign-in tokens
    return true;
  }
}
/** Names of records that every signed-in user may read, because drop-downs need them. */
const SHARED_LISTS = ['workshops', 'workshop-names', 'suppliers', 'clients', 'projects', 'users'];
const REPORT_PAGE: Record<string, string> = { summary: 'dashboard', yearly: 'dashboard', workshop: 'workshops', settlements: 'reports', persons: 'reports', warehouse: 'warehouse' };

/** Checks every request against the permissions of all the user's roles (read fresh from the database) and his workshops. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(@InjectRepository(User) private users: Repository<User>, @InjectRepository(AppRole) private roles: Repository<AppRole>, private ds: DataSource) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const u = await this.users.findOneBy({ id: req.user.id });
    if (!u || !u.active) throw new UnauthorizedException();
    const a = await accessOf(u, this.roles); req.access = a; req.user.role = a.isAdmin ? 'admin' : u.role;
    if (a.isAdmin) return true;

    const parts: string[] = String(req.route.path).split('/').filter(Boolean);
    const [root, second] = parts;
    const read = req.method === 'GET';
    const deny = () => { throw new ForbiddenException('Rugsat ýok'); };
    if (read && parts.length === 1 && SHARED_LISTS.includes(root)) return true;
    if (['roles', 'users', 'workshops'].includes(root)) deny();   // only the administrator changes these

    let page = root;
    if (root === 'reports') page = second === 'partners' ? String(req.params.kind) : REPORT_PAGE[second];
    if (root === 'issues') page = 'warehouse';
    if (root.startsWith('foreign')) page = 'foreign';
    if (root === 'attendance' || root === 'advances' || root === 'employee-adjust') page = 'employees';
    const last = parts[parts.length - 1];
    const action = read ? 'view' : req.method === 'DELETE' ? 'delete' : req.method === 'PUT' || last === 'buy' ? 'edit' : ['confirm', 'deny', 'decision', 'approve', 'reject'].includes(last) ? 'confirm' : 'add';
    if (!canDo(a, page, action)) deny();
    // a user tied to workshops may only change rows of his workshops
    const ent = ROUTE_ENT[root];
    if (a.scope && !read && ent) {
      if (req.params?.id && /^\d+$/.test(req.params.id) && !(await rowAllowed(this.ds, a.scope, ent, +req.params.id))) throw new ForbiddenException('Bu ýazgy siziň sehiňize degişli däl');
      if (!(await bodyAllowed(this.ds, a.scope, ent, req.body))) throw new ForbiddenException('Diňe öz sehiňiz üçin ýazyp bilersiňiz');
    }
    return true;
  }
}

const sha = (x: string) => createHash('sha256').update(x).digest('hex');
const maskEmail = (e: string) => e.replace(/^(.)(.*?)(.?)(@.*)$/, (_m, a, b, c, d) => a + '*'.repeat(Math.max(3, b.length)) + c + d);
const MIN = 60_000;
/** failed attempts per key (user name or user id): 8 tries, then 15 minutes pause */
const fails = new Map<string, { n: number; until: number }>();
function guardTries(key: string) { const f = fails.get(key); if (f && f.n >= 8 && f.until > Date.now()) throw new HttpException('Köp nädogry synanyşyk. 15 minutdan soň gaýtalaň.', 429); }
function failed(key: string) { const f = fails.get(key); const now = Date.now(); const n = f && f.until > now ? f.n + 1 : 1; fails.set(key, { n, until: now + 15 * MIN }); }

/**
 * Login in two steps (everyone): 1) user name + password, 2) a 6-digit code from the authenticator app
 * (Google Authenticator, Duo Mobile...), or sent to the user's Gmail, or a one-time backup code.
 * A user without any second step yet sets one up right after the password ("setup" ticket).
 * Emergency switch for the server owner: TWO_FACTOR=off in backend/.env turns the second step off.
 */
@Controller('auth')
export class AuthController {
  constructor(private jwt: JwtService, @InjectRepository(User) private users: Repository<User>, @InjectRepository(AppRole) private roles: Repository<AppRole>,
    @InjectRepository(LoginCode) private codes: Repository<LoginCode>) {}
  private async profile(u: User) {
    const a = await accessOf(u, this.roles);
    return { id: u.id, username: u.username, fullName: u.fullName, role: a.isAdmin ? 'admin' : u.role, roles: a.roles, roleName: a.roleNames.join(', ') || u.role, perms: a.perms, workshops: a.scope };
  }
  private methods(u: User) { return [...(u.totpSecret ? ['totp'] : []), ...(u.email && u.emailVerified ? ['email'] : [])]; }
  private async issue(u: User) { return { token: await this.jwt.signAsync({ id: u.id, role: u.role }), user: await this.profile(u) }; }
  private ticket(u: User, purpose: 'mfa' | 'mfa-setup') { return this.jwt.signAsync({ id: u.id, purpose }, { expiresIn: '15m' }); }
  private async fromTicket(t: string, purpose: string) {
    let p: any; try { p = await this.jwt.verifyAsync(t || ''); } catch { throw new UnauthorizedException('Wagt geçdi, täzeden giriň'); }
    if (p.purpose !== purpose) throw new UnauthorizedException('Täzeden giriň');
    const u = await this.users.findOneBy({ id: p.id }); if (!u || !u.active) throw new UnauthorizedException(); return u;
  }
  /** signed-in user (normal token) */
  private async bearer(req: any) {
    const h: string = req.headers['authorization'] || ''; let p: any;
    try { p = await this.jwt.verifyAsync(h.startsWith('Bearer ') ? h.slice(7) : ''); } catch { throw new UnauthorizedException(); }
    if (p.purpose) throw new UnauthorizedException();
    const u = await this.users.findOneBy({ id: p.id }); if (!u || !u.active) throw new UnauthorizedException(); return u;
  }
  /** setting up a second step: right after the password (setup ticket, only while the user has none) or later from "Howpsuzlyk" */
  private async setupUser(b: any, req: any) {
    if (b?.ticket) { const u = await this.fromTicket(b.ticket, 'mfa-setup'); if (this.methods(u).length) throw new ForbiddenException('Ikinji ädim eýýäm sazlanan: kod bilen giriň'); return { u, viaTicket: true }; }
    return { u: await this.bearer(req), viaTicket: false };
  }
  /** first backup codes when the user gets his first second step */
  private newBackup(u: User) { if (u.backupCodes?.length) return null; const c = backupCodes(); u.backupCodes = c.map(x => sha(normBackup(x))); return c; }
  private async finishSetup(u: User, viaTicket: boolean, backup: string[] | null) {
    await this.users.save(u); return { ok: true, backupCodes: backup, ...(viaTicket ? await this.issue(u) : {}) };
  }
  private async mailCode(u: User, purpose: 'login' | 'email-setup', to: string) {
    const last = await this.codes.findOne({ where: { userId: u.id, purpose }, order: { id: 'DESC' } });
    if (last && Date.now() - last.sentAt < MIN) throw new BadRequestException('Kod iberildi. Täze kod üçin 1 minut garaşyň.');
    await this.codes.delete({ userId: u.id, purpose });
    const code = sixDigits();
    await this.codes.save(this.codes.create({ userId: u.id, purpose, email: to, codeHash: sha(code + ':' + u.id), expiresAt: Date.now() + 10 * MIN, sentAt: Date.now(), tries: 0 }));
    try { return await sendCode(to, code, purpose === 'login' ? 'login' : 'setup'); }
    catch (e: any) { console.error('[2FA] e-poçta iberilmedi:', e?.message); throw new BadRequestException('E-poçta iberilmedi. SMTP sazlamalaryny barlaň (backend/.env).'); }
  }
  private async checkMailCode(u: User, purpose: string, code: string) {
    const lc = await this.codes.findOne({ where: { userId: u.id, purpose }, order: { id: 'DESC' } });
    if (!lc || lc.expiresAt < Date.now() || lc.tries >= 5) return null;
    if (lc.codeHash === sha(String(code).replace(/\D/g, '') + ':' + u.id)) { await this.codes.delete({ userId: u.id, purpose }); return lc; }
    lc.tries++; await this.codes.save(lc); return null;
  }

  @Post('login')
  async login(@Body() b: { username: string; password: string }) {
    const key = 'u:' + String(b.username || '').trim().toLowerCase(); guardTries(key);
    const u = await this.users.findOne({ where: { username: (b.username || '').trim() } });
    if (!u || !u.active || !bcrypt.compareSync(b.password || '', u.passwordHash)) { failed(key); throw new UnauthorizedException('Ulanyjy ady ýa-da parol ýalňyş'); }
    fails.delete(key);
    if (String(process.env.TWO_FACTOR || '').toLowerCase() === 'off') return { stage: 'done', ...(await this.issue(u)) };
    const m = this.methods(u);
    if (!m.length) return { stage: 'setup', ticket: await this.ticket(u, 'mfa-setup'), fullName: u.fullName, email: u.email || '', mail: mailConfigured() };
    const r: any = { stage: 'code', ticket: await this.ticket(u, 'mfa'), fullName: u.fullName, methods: m, email: m.includes('email') ? maskEmail(u.email) : null, backupLeft: u.backupCodes?.length || 0 };
    if (m.length === 1 && m[0] === 'email') { await this.mailCode(u, 'login', u.email); r.sent = true; }
    return r;
  }
  @Post('code/send')
  async sendLogin(@Body() b: { ticket: string }) {
    const u = await this.fromTicket(b.ticket, 'mfa'); if (!(u.email && u.emailVerified)) throw new BadRequestException('E-poçta sazlanmadyk');
    const r = await this.mailCode(u, 'login', u.email); return { sent: true, email: maskEmail(u.email), dev: r.dev };
  }
  @Post('code/verify')
  async verify(@Body() b: { ticket: string; code: string }) {
    const u = await this.fromTicket(b.ticket, 'mfa'); const key = 'c:' + u.id; guardTries(key);
    const code = String(b.code || '').trim();
    if (u.totpSecret) { const s = verifyTotp(u.totpSecret, code, u.totpLastStep); if (s !== null) { u.totpLastStep = s; await this.users.save(u); fails.delete(key); return this.issue(u); } }
    if (u.email && u.emailVerified && (await this.checkMailCode(u, 'login', code))) { fails.delete(key); return this.issue(u); }
    const nb = normBackup(code);
    if (nb.length === 8 && u.backupCodes?.includes(sha(nb))) {
      u.backupCodes = u.backupCodes.filter(x => x !== sha(nb)); await this.users.save(u); fails.delete(key);
      return { ...(await this.issue(u)), backupUsed: true, backupLeft: u.backupCodes.length };
    }
    failed(key); throw new UnauthorizedException('Kod nädogry ýa-da möhleti geçdi');
  }

  // ---- setting up the second step ----
  @Post('setup/totp/start')
  async totpStart(@Body() b: any, @Req() req: any) {
    const { u } = await this.setupUser(b, req); const secret = newSecret(); u.totpPending = secret; await this.users.save(u);
    const url = otpauthUrl(secret, u.username); return { secret, otpauth: url, qr: await QRCode.toDataURL(url, { margin: 1, width: 220 }) };
  }
  @Post('setup/totp/confirm')
  async totpConfirm(@Body() b: any, @Req() req: any) {
    const { u, viaTicket } = await this.setupUser(b, req); const key = 'c:' + u.id; guardTries(key);
    const s = u.totpPending ? verifyTotp(u.totpPending, b.code) : null;
    if (s === null) { failed(key); throw new BadRequestException('Kod nädogry. Programmadaky häzirki 6 sanly kody ýazyň.'); }
    u.totpSecret = u.totpPending; u.totpPending = null as any; u.totpLastStep = s; fails.delete(key);
    return this.finishSetup(u, viaTicket, this.newBackup(u));
  }
  @Post('setup/email/start')
  async emailStart(@Body() b: any, @Req() req: any) {
    const { u } = await this.setupUser(b, req); const email = String(b.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('E-poçta salgysy nädogry');
    const r = await this.mailCode(u, 'email-setup', email); return { sent: true, email: maskEmail(email), dev: r.dev };
  }
  @Post('setup/email/confirm')
  async emailConfirm(@Body() b: any, @Req() req: any) {
    const { u, viaTicket } = await this.setupUser(b, req); const key = 'c:' + u.id; guardTries(key);
    const lc = await this.checkMailCode(u, 'email-setup', b.code);
    if (!lc) { failed(key); throw new BadRequestException('Kod nädogry ýa-da möhleti geçdi'); }
    u.email = lc.email; u.emailVerified = true; fails.delete(key);
    return this.finishSetup(u, viaTicket, this.newBackup(u));
  }

  // ---- "Howpsuzlyk" page of the signed-in user ----
  @Get('security')
  async security(@Req() req: any) {
    const u = await this.bearer(req);
    return { email: u.email || '', emailVerified: !!u.emailVerified, totp: !!u.totpSecret, backupLeft: u.backupCodes?.length || 0, mail: mailConfigured(), twoFactorOff: String(process.env.TWO_FACTOR || '').toLowerCase() === 'off' };
  }
  @Post('security/backup-codes')
  async newCodes(@Req() req: any) { const u = await this.bearer(req); const c = backupCodes(); u.backupCodes = c.map(x => sha(normBackup(x))); await this.users.save(u); return { backupCodes: c }; }
  @Post('security/totp/remove')
  async removeTotp(@Req() req: any) {
    const u = await this.bearer(req); if (!(u.email && u.emailVerified)) throw new BadRequestException('Ilki Gmail goşuň: ikinji ädimsiz galyp bolmaýar.');
    u.totpSecret = null as any; u.totpPending = null as any; await this.users.save(u); return { ok: true };
  }
  @Post('security/password')
  async password(@Req() req: any, @Body() b: { current: string; password: string }) {
    const u = await this.bearer(req); if (!bcrypt.compareSync(b.current || '', u.passwordHash)) throw new BadRequestException('Häzirki parol nädogry');
    if (String(b.password || '').length < 8) throw new BadRequestException('Täze parol azyndan 8 harp bolmaly');
    u.passwordHash = bcrypt.hashSync(b.password, 10); await this.users.save(u); return { ok: true };
  }

  @Get('me') @UseGuards(JwtAuthGuard)
  async me(@Req() req: any) {
    const u = await this.users.findOneBy({ id: req.user.id });
    if (!u || !u.active) throw new UnauthorizedException();
    return this.profile(u);
  }
}
