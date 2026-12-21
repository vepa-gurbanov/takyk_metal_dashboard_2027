import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Put, Post, Query, Req, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard, RolesGuard } from './auth/auth';
import { Attendance, Employee, EmployeeAdjust, EmployeeAdvance, Project, User, Workshop } from './entities';
import { dailyRate, eachDay, hourlyRate, monthRange, pad2, perDay, r2, sumDays, todayStr } from './payroll';

const EDITABLE = ['exitReason', 'fullName', 'position', 'workshopId', 'startDate', 'endDate', 'payType', 'rate', 'normDays', 'normHours', 'otCoef', 'phone', 'note', 'active'];
const pick = (b: any) => { const o: any = {}; for (const k of EDITABLE) if (b && b[k] !== undefined) o[k] = b[k] === '' ? null : b[k]; return o; };
const adjNet = (adj: EmployeeAdjust[], id: number, from: string, to: string) => r2(adj.filter(a => a.employeeId === id && a.date >= from && a.date <= to).reduce((s, a) => s + (a.kind === 'Tutum' ? -a.amount : a.amount), 0));
const sumAdv = (advs: EmployeeAdvance[], id: number, from: string, to: string) => r2(advs.filter(a => a.employeeId === id && a.date >= from && a.date <= to).reduce((s, a) => s + (a.amount || 0), 0));

@Controller('employees')
@UseGuards(JwtAuthGuard, RolesGuard)
export class EmployeesController {
  constructor(
    @InjectRepository(Employee) private repo: Repository<Employee>, @InjectRepository(Attendance) private att: Repository<Attendance>,
    @InjectRepository(EmployeeAdvance) private adv: Repository<EmployeeAdvance>, @InjectRepository(Project) private prj: Repository<Project>,
    @InjectRepository(Workshop) private ws: Repository<Workshop>, @InjectRepository(EmployeeAdjust) private adj: Repository<EmployeeAdjust>,
  ) {}

  /** Employees with the figures of one month (?month=YYYY-MM, default this month) and the total balance owed so far. */
  @Get() async list(@Query('month') month?: string) {
    const ym = /^\d{4}-\d{2}$/.test(month || '') ? (month as string) : todayStr().slice(0, 7);
    const { from, to } = monthRange(ym);
    const [emps, atts, advs, adjs] = await Promise.all([this.repo.find({ order: { fullName: 'ASC' } }), this.att.find(), this.adv.find(), this.adj.find()]);
    return emps.map(e => {
      const m = sumDays(perDay(e, atts, from, to)); const all = sumDays(perDay(e, atts, '0000-01-01', '9999-12-31', from));
      const advMonth = sumAdv(advs, e.id, from, to), advAll = sumAdv(advs, e.id, '0000-01-01', '9999-12-31');
      const adjMonth = adjNet(adjs, e.id, from, to), adjAll = adjNet(adjs, e.id, '0000-01-01', '9999-12-31');
      return { ...e, daily: r2(dailyRate(e)), hourly: r2(hourlyRate(e)), days: m.days, overtime: m.overtime, earned: m.earned, adjust: adjMonth, advances: advMonth, balance: r2(m.earned + adjMonth - advMonth), totalBalance: r2(all.earned + adjAll - advAll) };
    });
  }

  /** Attendance grid of one workshop for one month. */
  @Get('grid') async grid(@Query('workshopId') workshopId?: string, @Query('month') month?: string) {
    const ym = /^\d{4}-\d{2}$/.test(month || '') ? (month as string) : todayStr().slice(0, 7);
    const { from, to, days } = monthRange(ym);
    const emps = (await this.repo.find({ order: { fullName: 'ASC' } })).filter(e => e.active && (!workshopId || e.workshopId === +workshopId) && (!e.startDate || e.startDate <= to) && (!e.endDate || e.endDate >= from));
    const ids = new Set(emps.map(e => e.id));
    const atts = (await this.att.find()).filter(a => ids.has(a.employeeId) && a.date >= from && a.date <= to);
    const marks: Record<number, Record<string, any>> = {};
    for (const a of atts) (marks[a.employeeId] ||= {})[a.date] = { days: a.days, overtime: a.overtime, projectId: a.projectId };
    return { month: ym, from, to, dayCount: days, today: todayStr(),
      employees: emps.map(e => ({ id: e.id, fullName: e.fullName, position: e.position, workshopId: e.workshopId, startDate: e.startDate, endDate: e.endDate, daily: r2(dailyRate(e)), otRate: r2(hourlyRate(e) * (e.otCoef || 1)) })), marks };
  }

  /** The employee's own page: monthly bills for a year, the chosen month day by day, and every advance. */
  @Get(':id') async one(@Param('id') id: string, @Query('year') year?: string, @Query('month') month?: string) {
    const e = await this.repo.findOneBy({ id: +id }); if (!e) throw new NotFoundException();
    const y = +year || new Date().getFullYear();
    const ym = /^\d{4}-\d{2}$/.test(month || '') ? (month as string) : (y === new Date().getFullYear() ? todayStr().slice(0, 7) : `${y}-12`);
    const [atts, advs, prjs, ws, adjs] = await Promise.all([this.att.findBy({ employeeId: e.id }), this.adv.find({ where: { employeeId: e.id }, order: { date: 'DESC', id: 'DESC' } }), this.prj.find(), this.ws.find(), this.adj.find({ where: { employeeId: e.id }, order: { date: 'DESC', id: 'DESC' } })]);
    const months = [];
    for (let m = 1; m <= 12; m++) {
      const r = monthRange(`${y}-${pad2(m)}`); const s = sumDays(perDay(e, atts, r.from, r.to)); const a = sumAdv(advs, e.id, r.from, r.to); const j = adjNet(adjs, e.id, r.from, r.to);
      months.push({ month: m, days: s.days, overtime: s.overtime, earned: s.earned, adjust: j, advances: a, balance: r2(s.earned + j - a) });
    }
    const sum = (k: string) => r2(months.reduce((t, x: any) => t + x[k], 0));
    const adjAll = adjNet(adjs, e.id, '0000-01-01', '9999-12-31'); const all = sumDays(perDay(e, atts, '0000-01-01', '9999-12-31', `${y}-01-01`)); const advAll = sumAdv(advs, e.id, '0000-01-01', '9999-12-31');
    const mr = monthRange(ym); const rows = perDay(e, atts, mr.from, mr.to); const byDate = new Map(rows.map(r => [r.date, r]));
    const marked = new Set(atts.map(a => a.date)); const t = todayStr();
    const calendar = eachDay(mr.from, mr.to).map(d => { const r = byDate.get(d); const a = atts.find(x => x.date === d);
      return { date: d, counted: !!r, days: r ? r.days : null, overtime: r ? r.ot : 0, earned: r ? r2(r.earned) : 0, marked: marked.has(d), projectId: a?.projectId ?? null, note: a?.note ?? null, future: d > t }; });
    const pname = new Map(prjs.map(p => [p.id, p.name]));
    const split = new Map<string, { name: string; days: number; earned: number }>();
    for (const r of rows) { const k = r.projectId ? pname.get(r.projectId) || '#' + r.projectId : 'Adaty iş ýeri'; const c = split.get(k) || { name: k, days: 0, earned: 0 }; c.days += r.days; c.earned += r.earned; split.set(k, c); }
    const mAdj = adjNet(adjs, e.id, mr.from, mr.to); const mSum = sumDays(rows); const mAdv = sumAdv(advs, e.id, mr.from, mr.to);
    return {
      info: { ...e, daily: r2(dailyRate(e)), hourly: r2(hourlyRate(e)), workshopName: ws.find(w => w.id === e.workshopId)?.name || '' },
      year: y, month: ym, months, yearTotals: { days: sum('days'), overtime: sum('overtime'), earned: sum('earned'), adjust: sum('adjust'), advances: sum('advances'), balance: sum('balance') },
      allTime: { earned: all.earned, adjust: adjAll, advances: advAll, balance: r2(all.earned + adjAll - advAll) },
      current: { days: mSum.days, overtime: mSum.overtime, earned: mSum.earned, adjust: mAdj, advances: mAdv, balance: r2(mSum.earned + mAdj - mAdv) },
      adjustments: adjs, calendar, projects: [...split.values()].map(x => ({ ...x, earned: r2(x.earned) })), advances: advs,
    };
  }

  @Post() async create(@Body() b: any) {
    const d = pick(b);
    if (!d.fullName) throw new BadRequestException('Ady, familiýasyny ýazyň');
    if (!d.workshopId) throw new BadRequestException('Seh saýlaň');
    return this.repo.save(Object.assign(new Employee(), { payType: 'Aýlyk', rate: 0, normDays: null, normHours: 10, otCoef: 1, active: true }, d));
  }
  /** Employee leaves: sets the last working day, deactivates and returns the settlement up to that date. */
  @Post(':id/exit') async exit(@Param('id') id: string, @Body() b: any) {
    const e = await this.repo.findOneBy({ id: +id }); if (!e) throw new NotFoundException();
    const date = String(b?.date || todayStr()); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException('Senäni dogry ýazyň');
    if (e.startDate && date < e.startDate) throw new BadRequestException('Çykyş senesi işe başlan senesinden öň bolup bilmez');
    await this.repo.update(e.id, { endDate: date, active: false, exitReason: (b?.reason || '').trim() || null });
    return this.settlement(String(e.id));
  }
  /** Employee comes back / exit is cancelled. */
  @Post(':id/reopen') async reopen(@Param('id') id: string) { await this.repo.update(+id, { endDate: null, active: true, exitReason: null }); return { ok: true }; }
  /** What is still owed to the employee up to today (or up to the exit date). */
  @Get(':id/settlement') async settlement(@Param('id') id: string) {
    const e = await this.repo.findOneBy({ id: +id }); if (!e) throw new NotFoundException();
    const [atts, advs, adjs] = await Promise.all([this.att.findBy({ employeeId: e.id }), this.adv.findBy({ employeeId: e.id }), this.adj.findBy({ employeeId: e.id })]);
    const to = e.endDate && e.endDate < todayStr() ? e.endDate : todayStr(); const m = monthRange(to.slice(0, 7));
    const all = sumDays(perDay(e, atts, '0000-01-01', '9999-12-31', '0000-01-01')); const lastM = sumDays(perDay(e, atts, m.from, m.to));
    const bonus = r2(adjs.filter(a => a.kind !== 'Tutum').reduce((s, a) => s + a.amount, 0)), ded = r2(adjs.filter(a => a.kind === 'Tutum').reduce((s, a) => s + a.amount, 0));
    const paid = sumAdv(advs, e.id, '0000-01-01', '9999-12-31');
    return { employeeId: e.id, until: to, monthDays: lastM.days, monthEarned: lastM.earned, earned: all.earned, bonus, deduction: ded, paid, balance: r2(all.earned + bonus - ded - paid) };
  }
  @Put(':id') async update(@Param('id') id: string, @Body() b: any) { await this.repo.update(+id, pick(b)); return this.repo.findOneBy({ id: +id }); }
  /** Deleting only deactivates: attendance and advances stay in the books. */
  @Delete(':id') async remove(@Param('id') id: string) { await this.repo.update(+id, { active: false }); return { ok: true }; }
}

/** Bonus ("goşmaça töle") and deduction ("tutum"). */
@Controller('employee-adjust')
@UseGuards(JwtAuthGuard, RolesGuard)
export class EmployeeAdjustController {
  constructor(@InjectRepository(EmployeeAdjust) private repo: Repository<EmployeeAdjust>) {}
  @Get() list(@Query('employeeId') employeeId?: string) { return this.repo.find({ where: employeeId ? { employeeId: +employeeId } : {}, order: { date: 'DESC', id: 'DESC' } }); }
  @Post() async create(@Body() b: any) {
    if (!b.employeeId) throw new BadRequestException('Işgär saýlaň');
    if (!(+b.amount > 0)) throw new BadRequestException('Mukdary ýazyň');
    return this.repo.save(this.repo.create({ employeeId: +b.employeeId, date: b.date || todayStr(), amount: +b.amount, kind: b.kind === 'Tutum' ? 'Tutum' : 'Goşmaça', note: b.note || null }));
  }
  @Put(':id') async update(@Param('id') id: string, @Body() b: any) {
    const o: any = {}; if (b.date) o.date = b.date; if (+b.amount > 0) o.amount = +b.amount; if (b.kind) o.kind = b.kind === 'Tutum' ? 'Tutum' : 'Goşmaça'; if (b.note !== undefined) o.note = b.note || null;
    await this.repo.update(+id, o); return this.repo.findOneBy({ id: +id });
  }
  @Delete(':id') async remove(@Param('id') id: string) { await this.repo.delete(+id); return { ok: true }; }
}

@Controller('attendance')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AttendanceController {
  constructor(@InjectRepository(Attendance) private repo: Repository<Attendance>, @InjectRepository(Employee) private emps: Repository<Employee>) {}
  /** Many rows at once (used by the demo loader). */
  @Post('bulk') async bulk(@Body() b: any) {
    const rows: any[] = Array.isArray(b?.rows) ? b.rows : [];
    for (let i = 0; i < rows.length; i += 500)
      await this.repo.save(rows.slice(i, i + 500).map(r => Object.assign(new Attendance(), { employeeId: +r.employeeId, date: r.date, days: r.days ?? 1, overtime: r.overtime || 0, projectId: r.projectId ? +r.projectId : null, note: r.note || null })));
    return { ok: true, count: rows.length };
  }
  /** Set one day. days = null and no overtime/project removes the row (back to the default). */
  @Put() async set(@Body() b: any) {
    const employeeId = +b.employeeId; const date = String(b.date || '');
    if (!employeeId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException('Işgär we sene gerek');
    if (!(await this.emps.findOneBy({ id: employeeId }))) throw new BadRequestException('Işgär tapylmady');
    const days = b.days === null || b.days === undefined || b.days === '' ? null : +b.days;
    if (days !== null && ![0, 0.5, 1].includes(days) && !(days > 0 && days <= 1)) throw new BadRequestException('Gün 0, 0,5 ýa-da 1 bolmaly');
    const overtime = +b.overtime || 0; const projectId = b.projectId ? +b.projectId : null;
    const old = await this.repo.findOneBy({ employeeId, date });
    if (days === null && !overtime && !projectId && !b.note) { if (old) await this.repo.delete(old.id); return { ok: true, removed: true }; }
    const row = Object.assign(old || new Attendance(), { employeeId, date, days: days === null ? 1 : days, overtime, projectId, note: b.note || null });
    return this.repo.save(row);
  }
}

/** Advances ("awans"): who gave the money, how much, when. */
@Controller('advances')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdvancesController {
  constructor(@InjectRepository(EmployeeAdvance) private repo: Repository<EmployeeAdvance>, @InjectRepository(User) private users: Repository<User>) {}
  @Get() list(@Query('employeeId') employeeId?: string) { return this.repo.find({ where: employeeId ? { employeeId: +employeeId } : {}, order: { date: 'DESC', id: 'DESC' } }); }
  @Post() async create(@Body() b: any, @Req() req: any) {
    if (!b.employeeId) throw new BadRequestException('Işgär saýlaň');
    if (!(+b.amount > 0)) throw new BadRequestException('Mukdary ýazyň');
    const me = await this.users.findOneBy({ id: req.user.id });
    return this.repo.save(this.repo.create({ employeeId: +b.employeeId, date: b.date || todayStr(), amount: +b.amount, givenBy: (b.givenBy || '').trim() || (b.givenById === null || b.givenById === 0 ? null : (b.givenById ? (await this.users.findOneBy({ id: +b.givenById }))?.fullName : me?.fullName)) || null, givenById: b.givenById === null || b.givenById === 0 ? null : b.givenById ? +b.givenById : req.user.id, account: b.account === 'Şahsy' ? 'Şahsy' : 'Iş', kind: b.kind === 'Aýlyk' ? 'Aýlyk' : 'Awans', note: b.note || null }));
  }
  @Post('bulk') async bulk(@Body() b: any) {
    const rows: any[] = Array.isArray(b?.rows) ? b.rows : [];
    await this.repo.save(rows.map(r => this.repo.create({ employeeId: +r.employeeId, date: r.date, amount: +r.amount, givenBy: r.givenBy || null, givenById: r.givenById ? +r.givenById : null, account: r.account === 'Şahsy' ? 'Şahsy' : 'Iş', note: r.note || null })));
    return { ok: true, count: rows.length };
  }
  @Put(':id') async update(@Param('id') id: string, @Body() b: any) {
    const o: any = {}; for (const k of ['date', 'amount', 'givenBy', 'givenById', 'account', 'note', 'kind']) if (b[k] !== undefined) o[k] = b[k] === '' || b[k] === null ? null : k === 'amount' || k === 'givenById' ? +b[k] : b[k];
    if (o.account === null) delete o.account;
    await this.repo.update(+id, o); return this.repo.findOneBy({ id: +id });
  }
  @Delete(':id') async remove(@Param('id') id: string) { await this.repo.delete(+id); return { ok: true }; }
}
