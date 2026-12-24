import { rolesOf } from './access';
import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, UseGuards, Req, ForbiddenException } from '@nestjs/common';
import { passwordProblem } from './auth/session';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { JwtAuthGuard, RolesGuard } from './auth/auth';
import { ALL_ENTITIES, AppRole, MoneyRequest, User, Workshop } from './entities';
import { ACTIONS, PAGES, parsePerms } from './permissions';
import { today } from './calc';

@Controller('money-requests')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MoneyConfirmController {
  constructor(@InjectRepository(MoneyRequest) private repo: Repository<MoneyRequest>) {}
  @Post(':id/confirm')
  async confirm(@Param('id') id: string, @Body('confirmed') confirmed: boolean) {
    await this.repo.update(+id, { confirmed: !!confirmed, confirmDate: confirmed ? today() : null });
    return this.repo.findOneBy({ id: +id });
  }
}

const safe = (u: User) => ({ id: u.id, username: u.username, fullName: u.fullName, role: u.role, roles: rolesOf(u), active: u.active, email: u.email || '', twoFactor: [u.totpSecret ? 'Programma' : '', u.email && u.emailVerified ? 'Gmail' : ''].filter(Boolean).join(' + ') || 'sazlanmadyk' });
/** roles from the form: the list, and the main role (admin wins, else the first) */
const pickRoles = (b: any, fallback: string) => { const rs = Array.from(new Set((Array.isArray(b.roles) ? b.roles : b.role ? [b.role] : [fallback]).map(String).filter(Boolean))) as string[]; if (!rs.length) rs.push(fallback); return { roles: rs, role: rs.includes('admin') ? 'admin' : rs[0] }; };
@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(@InjectRepository(User) private repo: Repository<User>) {}
  /** every signed-in user may list people (needed for drop-downs); only admins edit */
  @Get() async list(@Req() req: any) {
    const us = await this.repo.find({ order: { id: 'ASC' } });
    return req.access?.isAdmin ? us.map(safe) : us.map(u => ({ id: u.id, fullName: u.fullName, active: u.active }));   // others need only the names
  }
  @Post() async create(@Body() b: any) {
    if (!b.username || !b.password || !b.fullName) throw new BadRequestException('Ady, ulanyjy ady we parol gerek');
    const bad = passwordProblem(b.password, b.username); if (bad) throw new BadRequestException(bad);
    return safe(await this.repo.save(this.repo.create({ username: b.username.trim(), fullName: b.fullName, email: (b.email || '').trim().toLowerCase() || null, emailVerified: !!b.email, ...pickRoles(b, 'buyer'), active: b.active !== false, mustChangePassword: true, passwordHash: bcrypt.hashSync(b.password, 10) } as Partial<User>)));
  }
  /** there must always be at least one active administrator */
  private async keepAdmin(id: number, role: string, active: boolean) {
    const u = await this.repo.findOneBy({ id });
    if (u?.role === 'admin' && u.active && (role !== 'admin' || !active) && (await this.repo.countBy({ role: 'admin', active: true })) <= 1)
      throw new BadRequestException('Iň soňky administratory üýtgedip bolmaýar');
  }
  @Put(':id') async update(@Param('id') id: string, @Body() b: any) {
    const old = await this.repo.findOneBy({ id: +id });
    const rr = b.roles !== undefined || b.role !== undefined ? pickRoles(b, old?.role || 'buyer') : null;
    await this.keepAdmin(+id, rr?.role ?? old?.role, b.active ?? old?.active);
    const d: any = {};
    for (const k of ['fullName', 'active', 'username']) if (b[k] !== undefined) d[k] = b[k];
    if (rr) Object.assign(d, rr);
    if (b.email !== undefined) { const e = String(b.email || '').trim().toLowerCase(); d.email = e || null; d.emailVerified = !!e; }   // an address typed by the admin is trusted
    if (b.password) {   // a password chosen by the admin is temporary: the user replaces it at the next login
      const bad = passwordProblem(b.password, b.username || old?.username); if (bad) throw new BadRequestException(bad);
      Object.assign(d, { passwordHash: bcrypt.hashSync(b.password, 10), mustChangePassword: true, sessionVersion: (old?.sessionVersion || 0) + 1 });
    }
    await this.repo.update(+id, d); return safe(await this.repo.findOneBy({ id: +id }));
  }
  /** lost phone / new phone: the user sets up his second step again at the next login */
  @Post(':id/reset-2fa') async reset2fa(@Param('id') id: string) { await this.repo.increment({ id: +id }, 'sessionVersion', 1); await this.repo.update(+id, { totpSecret: null as any, totpPending: null as any, totpLastStep: null as any, backupCodes: null as any, emailVerified: false }); return safe((await this.repo.findOneBy({ id: +id }))!); }
  @Delete(':id') async remove(@Param('id') id: string) { await this.keepAdmin(+id, 'admin', false); await this.repo.update(+id, { active: false }); return { ok: true }; }
}

const view = (r: AppRole) => ({ id: r.id, key: r.key, name: r.name, workshopId: r.workshopId ?? null, perms: parsePerms(r.perms) });
const cleanPerms = (p: any) => JSON.stringify(Object.fromEntries(PAGES.map(k => [k, (Array.isArray(p?.[k]) ? p[k] : []).filter((a: string) => ACTIONS.includes(a))])));

@Controller('roles')
@UseGuards(JwtAuthGuard, RolesGuard)
export class RolesController {
  constructor(@InjectRepository(AppRole) private repo: Repository<AppRole>, @InjectRepository(User) private users: Repository<User>) {}
  @Get() async list() { return (await this.repo.find({ order: { id: 'ASC' } })).map(view); }
  @Post() async create(@Body() b: any) {
    const name = String(b.name || '').trim(); if (!name) throw new BadRequestException('Roluň adyny ýazyň');
    return view(await this.repo.save(this.repo.create({ key: 'role-' + Date.now(), name, perms: cleanPerms(b.perms), workshopId: +b.workshopId || undefined } as Partial<AppRole>)));
  }
  @Put(':id') async update(@Param('id') id: string, @Body() b: any) {
    const r = await this.repo.findOneBy({ id: +id }); if (!r) throw new BadRequestException('Rol tapylmady');
    if (r.key === 'admin') throw new BadRequestException('Administratoryň rugsatlary üýtgedilmeýär');
    r.name = String(b.name || r.name).trim(); r.perms = cleanPerms(b.perms); if (b.workshopId !== undefined) r.workshopId = (+b.workshopId || null) as any;
    return view(await this.repo.save(r));
  }
  @Delete(':id') async remove(@Param('id') id: string) {
    const r = await this.repo.findOneBy({ id: +id }); if (!r) return { ok: true };
    if (r.key === 'admin') throw new BadRequestException('Administrator roluny pozup bolmaýar');
    if ((await this.users.find()).some(u => rolesOf(u).includes(r.key))) throw new BadRequestException('Bu rol ulanyjylara berlen. Ilki olaryň roluny üýtgediň');
    await this.repo.delete(r.id); return { ok: true };
  }
}

/** Admin-only: wipe all business data (keeps users, workshops and roles). Used before loading demo data. */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminController {
  constructor(private ds: DataSource) {}
  @Post('reset')
  async reset() {
    if (String(process.env.ALLOW_RESET || '').toLowerCase() !== 'on') throw new ForbiddenException('Ähli maglumaty pozmak ýapyk. Gerek bolsa backend/.env faýlynda ALLOW_RESET=on ýazyň we soňra aýryň.');
    for (const e of ALL_ENTITIES) { if (e === User || e === Workshop || e === AppRole) continue; await this.ds.getRepository(e).clear(); }
    try { await this.ds.query("DELETE FROM sqlite_sequence WHERE name NOT IN ('user','workshop','app_role')"); } catch {}
    return { ok: true };
  }
}
