import { als, canDo } from './access';
import { Controller, ForbiddenException, Get, NotFoundException, Param, Query, Req, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard, RolesGuard } from './auth/auth';
import { AppRole, ClientPayment, Employee, EmployeeAdvance, Expense, ForeignCashIn, ForeignOrder, ForeignPayment, Item, MoneyRequest, Order, Project, Purchase, Receipt, Supplier, SupplierPayment, User, Workshop, WorkshopPayment } from './entities';
import { extTotal, isPull, spent, total } from './calc';
import { parsePerms } from './permissions';
import { r2 } from './payroll';

export const ACCOUNTS = ['Iş', 'Şahsy'] as const;
const CURS = ['Manat', 'USD'] as const;
export const orderCode = (id: number) => 'T-' + String(id).padStart(4, '0');
export const itemCode = (id: number) => 'H-' + String(id).padStart(4, '0');
export const productKey = (name: string) => String(name || '').trim().toLowerCase();

/** One line in a person's account book. */
export type Entry = { person?: string; date: string; kind: 'received' | 'purchase' | 'payment' | 'advance' | 'income' | 'transfer' | 'expense' | 'cashin' | 'foreign'; dir: 'in' | 'out'; account: string; currency: string; amount: number; text: string; workshopId?: number | null; ref?: string };

const zero = () => ({ received: 0, spent: 0, opening: 0, balance: 0 });
/** Per account and currency: money received / spent inside the period, balance at the end of the period, opening balance. */
export function summarize(es: Entry[], from?: string, to?: string) {
  const out: any = {};
  for (const a of ACCOUNTS) { out[a] = {}; for (const c of CURS) out[a][c] = zero(); }
  for (const e of es) {
    const z = out[e.account === 'Şahsy' ? 'Şahsy' : 'Iş']?.[e.currency]; if (!z) continue;
    const sign = e.dir === 'in' ? 1 : -1;
    if (to && e.date > to) continue;
    z.balance += sign * e.amount;
    if (from && e.date < from) z.opening += sign * e.amount;
    else if (e.dir === 'in') z.received += e.amount; else z.spent += e.amount;
  }
  for (const a of ACCOUNTS) for (const c of CURS) for (const k of Object.keys(out[a][c])) out[a][c][k] = r2(out[a][c][k]);
  return out;
}

@Controller('cashboxes')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BuyersController {
  constructor(
    @InjectRepository(User) private users: Repository<User>, @InjectRepository(MoneyRequest) private mr: Repository<MoneyRequest>,
    @InjectRepository(Purchase) private pr: Repository<Purchase>, @InjectRepository(SupplierPayment) private sp: Repository<SupplierPayment>,
    @InjectRepository(EmployeeAdvance) private adv: Repository<EmployeeAdvance>, @InjectRepository(Employee) private emp: Repository<Employee>,
    @InjectRepository(Supplier) private sup: Repository<Supplier>, @InjectRepository(Workshop) private ws: Repository<Workshop>,
    @InjectRepository(Project) private prj: Repository<Project>, @InjectRepository(Receipt) private rcp: Repository<Receipt>,
    @InjectRepository(Order) private ord: Repository<Order>, @InjectRepository(AppRole) private roles: Repository<AppRole>,
    @InjectRepository(Item) private items: Repository<Item>, @InjectRepository(Expense) private exp: Repository<Expense>, @InjectRepository(ClientPayment) private cp: Repository<ClientPayment>,
    @InjectRepository(WorkshopPayment) private wp: Repository<WorkshopPayment>, @InjectRepository(ForeignCashIn) private fci: Repository<ForeignCashIn>, @InjectRepository(ForeignPayment) private fpay: Repository<ForeignPayment>,
    @InjectRepository(ForeignOrder) private fo: Repository<ForeignOrder>,
  ) {}

  /** People's kassas: admin and "confirm" holders see everybody; everyone else only his own kassa. */
  private async seesAll(req: any) { return canDo(req.access, 'cashboxes', 'confirm'); }
  /** Workshop kassas: "confirm" holders see all; workshop users see their workshops' kassas (rows are limited to them). */
  private async seesWorkshops(req: any) { return canDo(req.access, 'cashboxes', 'confirm') || !!req.access?.scope; }

  private async load() {
    const [users, mrs, ps, sps, advs, emps, sups, ws, prjs, rcs, ords, exps, cps, wps, fcis] = await Promise.all([this.users.find(), this.mr.find(), this.pr.find({ where: { bought: true } }), this.sp.find(), this.adv.find(), this.emp.find(), this.sup.find(), this.ws.find(), this.prj.find(), this.rcp.find(), this.ord.find(), this.exp.find(), this.cp.find(), this.wp.find(), this.fci.find()]);
    const wsAll = await als.exit(() => this.ws.find());   // names of other workshops (transfers), also for workshop users
    return { users, mrs, ps, sps, advs, emps, sups, ws, wsAll, prjs, rcs, ords, exps, cps, wps, fcis };
  }

  /** every money movement of one person, both accounts */
  private entries(uid: number, d: Awaited<ReturnType<BuyersController['load']>>): Entry[] {
    const es: Entry[] = []; const sn = (id?: number) => d.sups.find(s => s.id === id)?.name || '';
    for (const r of d.mrs) if (r.personId === uid && r.confirmed) es.push({ date: r.confirmDate || r.requestDate, kind: 'received', dir: 'in', account: r.account || 'Iş', currency: r.currency, amount: r.amount, text: `Pul alyndy${r.giver ? ' (' + r.giver + ')' : ''}${r.reason ? ': ' + r.reason : ''}`, workshopId: r.workshopId, ref: 'm' + r.id });
    const groups = new Map<string, { p: Purchase; amount: number }>();
    for (const p of d.ps) { if (p.buyerId !== uid || isPull(p)) continue; const a = spent(p); if (!a) continue; const k = p.receiptId ? 'r' + p.receiptId : 'p' + p.id; const g = groups.get(k); if (g) g.amount += a; else groups.set(k, { p, amount: a }); }
    for (const [k, g] of groups) { const p = g.p; const rc = d.rcs.find(r => r.id === p.receiptId); es.push({ date: p.purchaseDate, kind: 'purchase', dir: 'out', account: p.payAccount || 'Iş', currency: p.currency, amount: r2(g.amount), text: `Satyn alyş: ${sn(p.supplierId) || '—'}${p.invoice ? ' · faktura ' + p.invoice : ''}${p.orderId ? ' · ' + orderCode(p.orderId) : ''}${rc ? '' : ' · ' + p.itemName}`, workshopId: p.workshopId, ref: k }); }
    for (const s of d.sps) if (s.personId === uid) es.push({ date: s.date, kind: 'payment', dir: 'out', account: s.account || 'Iş', currency: s.currency, amount: s.amount, text: `Üpjünçä töleg: ${sn(s.supplierId)}`, workshopId: s.workshopId, ref: 's' + s.id });
    for (const a of d.advs) if (a.givenById === uid) es.push({ date: a.date, kind: 'advance', dir: 'out', account: a.account || 'Iş', currency: 'Manat', amount: a.amount, text: `${a.kind === 'Aýlyk' ? 'Aýlyk' : 'Awans'}: ${d.emps.find(e => e.id === a.employeeId)?.fullName || ''}`, ref: 'a' + a.id });
    for (const x of d.exps) if (x.paidById === uid) es.push({ date: x.date, kind: 'expense', dir: 'out', account: x.payAccount || 'Iş', currency: x.currency, amount: x.amount, text: `${x.kind}: ${x.category}${x.title ? ' · ' + x.title : ''}`, workshopId: x.workshopId, ref: 'e' + x.id });
    for (const f of d.fcis) if (f.giverType === 'person' && f.giverUserId === uid && f.paidAmount) es.push({ date: f.date, kind: 'foreign', dir: 'out', account: f.giverAccount || 'Iş', currency: f.paidCurrency || f.currency, amount: f.paidAmount, text: `Daşary ýurt kassasyna berildi${f.rate && f.paidCurrency !== f.currency ? ` (kurs ${f.rate}: ${f.amount} ${f.currency})` : ''}`, ref: 'fc' + f.id });
    return es.sort((x, y) => (y.date || '').localeCompare(x.date || ''));
  }

  /** one workshop's kassa: money in (from boss, clients, other workshops) and out (purchases, supplier payments, overheads, transfers) */
  private workshopEntries(wid: number, d: Awaited<ReturnType<BuyersController['load']>>): Entry[] {
    const es: Entry[] = []; const sn = (id?: number) => d.sups.find(s => s.id === id)?.name || ''; const un = (id?: number) => d.users.find(u => u.id === id)?.fullName || ''; const wn = (id?: number) => d.wsAll.find(w => w.id === id)?.name || '';
    const prjW = new Map(d.prjs.map(p => [p.id, p.workshopId]));
    for (const r of d.mrs) if (r.workshopId === wid && r.confirmed) es.push({ date: r.confirmDate || r.requestDate, kind: 'received', dir: 'in', account: 'Iş', currency: r.currency, amount: r.amount, text: `Boss pul berdi${r.reason ? ': ' + r.reason : ''}`, person: un(r.personId), workshopId: wid, ref: 'm' + r.id });
    for (const c of d.cps) if (prjW.get(c.projectId) === wid) es.push({ date: c.date, kind: 'income', dir: 'in', account: 'Iş', currency: c.currency, amount: c.amount, text: `Müşderi tölegi: ${d.prjs.find(p => p.id === c.projectId)?.name || ''}`, workshopId: wid, ref: 'c' + c.id });
    for (const w of d.wps) { if (w.toWorkshopId === wid) es.push({ date: w.date, kind: 'transfer', dir: 'in', account: 'Iş', currency: w.currency, amount: w.amount, text: `${wn(w.fromWorkshopId)} sehinden`, workshopId: wid, ref: 'w' + w.id }); if (w.fromWorkshopId === wid) es.push({ date: w.date, kind: 'transfer', dir: 'out', account: 'Iş', currency: w.currency, amount: w.amount, text: `${wn(w.toWorkshopId)} sehine`, workshopId: wid, ref: 'w' + w.id }); }
    const groups = new Map<string, { p: Purchase; amount: number }>();
    for (const p of d.ps) { if (p.workshopId !== wid || isPull(p)) continue; const a = spent(p); if (!a) continue; const k = p.receiptId ? 'r' + p.receiptId : 'p' + p.id; const g = groups.get(k); if (g) g.amount += a; else groups.set(k, { p, amount: a }); }
    for (const [k, g] of groups) { const p = g.p; es.push({ date: p.purchaseDate, kind: 'purchase', dir: 'out', account: 'Iş', currency: p.currency, amount: r2(g.amount), text: `Satyn alyş: ${sn(p.supplierId) || '—'}${p.invoice ? ' · faktura ' + p.invoice : ''}${p.orderId ? ' · ' + orderCode(p.orderId) : ''}${p.receiptId ? '' : ' · ' + p.itemName}`, person: un(p.buyerId), workshopId: wid, ref: k }); }
    for (const s of d.sps) if (s.workshopId === wid) es.push({ date: s.date, kind: 'payment', dir: 'out', account: 'Iş', currency: s.currency, amount: s.amount, text: `Üpjünçä töleg: ${sn(s.supplierId)}`, person: un(s.personId), workshopId: wid, ref: 's' + s.id });
    for (const x of d.exps) if (x.workshopId === wid) es.push({ date: x.date, kind: 'expense', dir: 'out', account: 'Iş', currency: x.currency, amount: x.amount, text: `${x.kind}: ${x.category}${x.title ? ' · ' + x.title : ''}`, person: un(x.paidById), workshopId: wid, ref: 'e' + x.id });
    for (const f of d.fcis) if (f.giverType === 'workshop' && f.giverWorkshopId === wid && f.paidAmount) es.push({ date: f.date, kind: 'foreign', dir: 'out', account: 'Iş', currency: f.paidCurrency || f.currency, amount: f.paidAmount, text: `Daşary ýurt kassasyna berildi${f.rate && f.paidCurrency !== f.currency ? ` (kurs ${f.rate}: ${f.amount} ${f.currency})` : ''}`, workshopId: wid, ref: 'fc' + f.id });
    return es.sort((x, y) => (y.date || '').localeCompare(x.date || ''));
  }

  /** Dashboard: every kassa (people, workshops, foreign) with its balance */
  @Get() async overview(@Req() req: any, @Query('from') from?: string, @Query('to') to?: string) {
    const people = await this.list(req, from, to);
    if (!(await this.seesWorkshops(req))) return { people, workshops: [], foreign: null };
    const d = await this.load();
    const workshops = d.ws.map(w => { const es = this.workshopEntries(w.id, d); const sum = summarize(es, from, to); return { id: w.id, name: w.name, Manat: sum['Iş'].Manat, USD: sum['Iş'].USD, lastDate: es.find(e => e.dir === 'out')?.date || null }; });
    return { people, workshops, foreign: req.access?.scope || !(await this.seesAll(req)) ? null : await this.foreignSummary(from, to) };
  }

  private async foreignEntries(): Promise<Entry[]> {
    const [ins, pays, ords, us, wsl] = await Promise.all([this.fci.find(), this.fpay.find(), this.fo.find(), this.users.find(), this.ws.find()]);
    const nm = (i: ForeignCashIn) => (i.giverType === 'person' ? us.find(u => u.id === i.giverUserId)?.fullName : i.giverType === 'workshop' ? wsl.find(w => w.id === i.giverWorkshopId)?.name : i.giver) || '';
    const es: Entry[] = [];
    for (const i of ins) es.push({ date: i.date, kind: 'cashin', dir: 'in', account: 'Iş', currency: i.currency, amount: i.amount, text: `Kassa pul goşuldy${nm(i) ? ' (' + nm(i) + ')' : ''}${i.paidCurrency && i.paidCurrency !== i.currency ? ` · ${i.paidAmount} ${i.paidCurrency}, kurs ${i.rate}` : ''}${i.note ? ': ' + i.note : ''}`, ref: 'i' + i.id });
    for (const p of pays) { const o = ords.find(x => x.id === p.orderId); es.push({ date: p.date, kind: 'foreign', dir: 'out', account: 'Iş', currency: p.currency, amount: p.amount, text: `${p.kind}: ${o ? 'D-' + String(o.id).padStart(4, '0') : ''}${p.note ? ' · ' + p.note : ''}`, ref: 'f' + p.id + ':' + p.orderId }); }
    return es.sort((x, y) => (y.date || '').localeCompare(x.date || ''));
  }
  private async foreignSummary(from?: string, to?: string) { const sum = summarize(await this.foreignEntries(), from, to); return { Manat: sum['Iş'].Manat, USD: sum['Iş'].USD }; }

  @Get('foreign') async foreign(@Req() req: any, @Query('from') from?: string, @Query('to') to?: string) {
    if (!(await this.seesAll(req)) || req.access?.scope) throw new ForbiddenException('Rugsat ýok');
    const es = await this.foreignEntries(); const inP = (x?: string) => (!!x && (!from || x >= from) && (!to || x <= to)); const sum = summarize(es, from, to);
    return { summary: { Manat: sum['Iş'].Manat, USD: sum['Iş'].USD }, ledger: es.filter(e => inP(e.date)).map(e => ({ ...e, orderId: e.ref?.startsWith('f') ? +e.ref.split(':')[1] : null })) };
  }

  @Get('workshop/:id') async workshop(@Param('id') id: string, @Req() req: any, @Query('from') from?: string, @Query('to') to?: string) {
    if (!(await this.seesWorkshops(req))) throw new ForbiddenException('Rugsat ýok');
    const d = await this.load(); const w = d.ws.find(x => x.id === +id); if (!w) throw new NotFoundException('Seh tapylmady');
    const es = this.workshopEntries(w.id, d); const sum = summarize(es, from, to); const inP = (x?: string) => (!!x && (!from || x >= from) && (!to || x <= to));
    const items = await this.items.find(); const code = new Map(items.map(i => [i.id, itemCode(i.id)]));
    const un = (i?: number) => d.users.find(u => u.id === i)?.fullName || ''; const sn = (i?: number) => d.sups.find(s => s.id === i)?.name || ''; const pn = (i?: number) => d.prjs.find(p => p.id === i)?.name || '';
    const purchases = d.ps.filter(p => p.workshopId === w.id && !isPull(p) && inP(p.purchaseDate)).sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '') || b.id - a.id).map(p => ({ id: p.id, date: p.purchaseDate, itemName: p.itemName, productKey: productKey(p.itemName), itemCode: p.itemId ? code.get(p.itemId) : '', unit: p.unit, qty: p.qty, price: p.price, total: r2(total(p)), currency: p.currency, supplierId: p.supplierId, supplierName: sn(p.supplierId), buyerId: p.buyerId, buyerName: un(p.buyerId), projectId: p.projectId, projectName: pn(p.projectId), orderId: p.orderId, orderCode: p.orderId ? orderCode(p.orderId) : '', foreign: !!p.foreignOrderId, invoice: p.invoice || '' }));
    return { id: w.id, name: w.name, summary: { Manat: sum['Iş'].Manat, USD: sum['Iş'].USD }, ledger: es.filter(e => inP(e.date)), purchases };
  }

  @Get('person') async list(@Req() req: any, @Query('from') from?: string, @Query('to') to?: string, @Query('workshopId') w?: string) {
    const all = await this.seesAll(req); const d = await this.load();
    const rows = d.users.filter(u => all || u.id === req.user.id).map(u => {
      let es = this.entries(u.id, d);
      const mine = d.ps.filter(p => p.buyerId === u.id && !isPull(p));
      const active = !all || es.length || mine.length || d.ords.some(o => o.createdById === u.id) || u.role === 'buyer';   // one's own kassa is always shown
      if (!active) return null;
      const sum = summarize(es, from, to);   // the workshop filter narrows only what the period shows below
      const inP = (x?: string) => (!!x && (!from || x >= from) && (!to || x <= to));
      let ps = mine.filter(p => inP(p.purchaseDate)); if (w) ps = ps.filter(p => p.workshopId === +w);
      if (w) { es = es.filter(e => e.workshopId === +w); const s2 = summarize(es, from, to); for (const a of ACCOUNTS) for (const c of CURS) { sum[a][c].received = s2[a][c].received; sum[a][c].spent = s2[a][c].spent; } }
      const bought = { Manat: 0, USD: 0 }; for (const p of ps) bought[p.currency] += extTotal(p);
      return { id: u.id, name: u.fullName, username: u.username, role: u.role, active: u.active, accounts: sum, purchaseLines: ps.length, bought: { Manat: r2(bought.Manat), USD: r2(bought.USD) }, lastDate: es.find(e => e.dir === 'out')?.date || null };
    }).filter(Boolean);
    return rows;
  }

  @Get('person/:id') async one(@Param('id') id: string, @Req() req: any, @Query('from') from?: string, @Query('to') to?: string) {
    if (!(await this.seesAll(req)) && +id !== req.user.id) throw new ForbiddenException('Bu satyn alyjynyň hasabyny görüp bilmeýärsiňiz');
    const d = await this.load(); const u = d.users.find(x => x.id === +id); if (!u) throw new NotFoundException('Adam tapylmady');
    const es = this.entries(u.id, d); const inP = (x?: string) => (!!x && (!from || x >= from) && (!to || x <= to));
    const items = await this.items.find(); const code = new Map(items.map(i => [i.id, itemCode(i.id)]));
    const wn = (i?: number) => d.wsAll.find(w => w.id === i)?.name || ''; const pn = (i?: number) => d.prjs.find(p => p.id === i)?.name || ''; const sn = (i?: number) => d.sups.find(s => s.id === i)?.name || '';
    const purchases = d.ps.filter(p => p.buyerId === u.id && !isPull(p) && inP(p.purchaseDate)).sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '') || b.id - a.id).map(p => ({
      id: p.id, date: p.purchaseDate, itemName: p.itemName, productKey: productKey(p.itemName), itemCode: p.itemId ? code.get(p.itemId) : '', unit: p.unit, qty: p.qty, price: p.price, total: r2(total(p)), currency: p.currency,
      supplierId: p.supplierId, supplierName: sn(p.supplierId), workshopId: p.workshopId, workshopName: wn(p.workshopId), projectId: p.projectId, projectName: pn(p.projectId), destWorkshopName: wn(p.destWorkshopId),
      account: p.payAccount || 'Iş', payType: p.payType, orderId: p.orderId, orderCode: p.orderId ? orderCode(p.orderId) : '', invoice: p.invoice || '' }));
    return { id: u.id, name: u.fullName, username: u.username, role: u.role, accounts: summarize(es, from, to), ledger: es.filter(e => inP(e.date)), purchases };
  }
}
