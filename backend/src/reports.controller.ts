import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard, RolesGuard } from './auth/auth';
import { ForeignCashIn, Expense, Asset, Attendance, Order, OrderItem, Client, Employee, EmployeeAdvance, EmployeeAdjust, ClientPayment, Item, MoneyRequest, Project, Purchase, StockIssue, Supplier, SupplierPayment, User, Workshop, WorkshopPayment } from './entities';
import { eachDay, perDay, r2 } from './payroll';
import { MealService } from './meals.controller';
import { als } from './access';
import { StockService, debt, destW, extTotal, isPull, projectCost, spent, total, wtot } from './calc';

const CURS = ['Manat', 'USD'] as const;
const pad = (n: number) => String(n).padStart(2, '0');
function range(year: number, month: number) {
  const a = `${year}-${pad(month)}-01`; const b = month === 12 ? `${year + 1}-01-01` : `${year}-${pad(month + 1)}-01`;
  return { a, b, inM: (d?: string) => !!d && d >= a && d < b, before: (d?: string) => !!d && d < b };
}
const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + (f(x) || 0), 0);

@Controller('reports')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReportsController {
  constructor(
    @InjectRepository(Purchase) private pr: Repository<Purchase>, @InjectRepository(StockIssue) private ir: Repository<StockIssue>,
    @InjectRepository(MoneyRequest) private mr: Repository<MoneyRequest>, @InjectRepository(SupplierPayment) private sp: Repository<SupplierPayment>,
    @InjectRepository(WorkshopPayment) private wp: Repository<WorkshopPayment>, @InjectRepository(ClientPayment) private cp: Repository<ClientPayment>,
    @InjectRepository(Project) private prj: Repository<Project>, @InjectRepository(Asset) private as: Repository<Asset>,
    @InjectRepository(Item) private items: Repository<Item>, @InjectRepository(Workshop) private ws: Repository<Workshop>,
    @InjectRepository(User) private users: Repository<User>, private stock: StockService, private meals: MealService,
    @InjectRepository(Supplier) private sup: Repository<Supplier>, @InjectRepository(Client) private cli: Repository<Client>,
    @InjectRepository(Order) private ord: Repository<Order>, @InjectRepository(OrderItem) private ordItems: Repository<OrderItem>,
    @InjectRepository(Employee) private emp: Repository<Employee>, @InjectRepository(Attendance) private att: Repository<Attendance>, @InjectRepository(EmployeeAdvance) private adv: Repository<EmployeeAdvance>, @InjectRepository(Expense) private exp: Repository<Expense>, @InjectRepository(ForeignCashIn) private fci: Repository<ForeignCashIn>, @InjectRepository(EmployeeAdjust) private adjR: Repository<EmployeeAdjust>,
  ) {}

  /** Total warehouse: one row per product code, stock per workshop. */
  @Get('warehouse') async warehouse() {
    const [items, ws, snap] = await Promise.all([this.items.find({ order: { id: 'ASC' } }), this.ws.find({ order: { id: 'ASC' } }), this.stock.snapshot()]);
    return {
      workshops: ws,
      items: items.map(i => {
        const per: Record<number, number> = {}; let t = 0;
        for (const w of ws) { per[w.id] = snap.get(i.id, w.id); t += per[w.id]; }
        const avg = snap.avg(i.id);
        return { id: i.id, code: 'H-' + String(i.id).padStart(4, '0'), name: i.name, unit: i.unit, currency: i.currency, avg, perWorkshop: per, totalQty: t, totalValue: t * avg };
      }),
    };
  }

  /** Monthly report per workshop and currency (mirrors the Excel "Jemleme" sheet). */
  @Get('summary') async summary(@Query('year') y?: string, @Query('month') m?: string) {
    const now = new Date(); const year = +y || now.getFullYear(); const month = +m || now.getMonth() + 1;
    const { inM, before } = range(year, month);
    const [ps, is, mrs, sps, wps, cps, prjs, assets, ws, snap, items, exps] = await Promise.all([
      this.pr.find({ where: { bought: true } }), this.ir.find(), this.mr.find(), this.sp.find(), this.wp.find(), this.cp.find(), this.prj.find(), this.as.find(), this.ws.find({ order: { id: 'ASC' } }), this.stock.snapshot(), this.items.find(), this.exp.find()]);
    const fcis = await this.fci.find({ where: { giverType: 'workshop' } });
    const prjW = new Map(prjs.map(p => [p.id, p.workshopId])); const itemCur = new Map(items.map(i => [i.id, i.currency]));
    const out: any = { year, month, workshops: ws, data: {} };
    for (const c of CURS) {
      out.data[c] = {};
      for (const w of ws) {
        const P = ps.filter(p => p.workshopId === w.id && p.currency === c && !isPull(p));
        const Pm = P.filter(p => inM(p.purchaseDate));
        const supPay = (f: (d: string) => boolean) => sum(sps.filter(s => s.workshopId === w.id && s.currency === c && f(s.date)), s => s.amount);
        const cliPay = (f: (d: string) => boolean) => sum(cps.filter(x => prjW.get(x.projectId) === w.id && x.currency === c && f(x.date)), x => x.amount);
        const req = (f: (d: string) => boolean) => sum(mrs.filter(r => r.confirmed && r.workshopId === w.id && r.currency === c && f(r.confirmDate)), r => r.amount);
        const wIn = (f: (d: string) => boolean) => sum(wps.filter(x => x.toWorkshopId === w.id && x.currency === c && f(x.date)), x => x.amount);
        const wOut = (f: (d: string) => boolean) => sum(wps.filter(x => x.fromWorkshopId === w.id && x.currency === c && f(x.date)), x => x.amount);
        const buySpent = (f: (d: string) => boolean) => sum(ps.filter(p => p.workshopId === w.id && p.currency === c && f(p.purchaseDate)), spent);
        const inc = cliPay(inM);
        const spentM = buySpent(inM) + supPay(inM);
        const ovh = (f: (d: string) => boolean) => sum(exps.filter(x => x.workshopId === w.id && x.currency === c && f(x.date)), x => x.amount);
        const toForeign = (f: (d: string) => boolean) => sum(fcis.filter(x => x.giverWorkshopId === w.id && x.paidCurrency === c && f(x.date)), x => x.paidAmount || 0);
        const monthNet = req(inM) + inc + wIn(inM) - spentM - wOut(inM) - ovh(inM) - toForeign(inM);
        const kassa = req(before) + cliPay(before) + wIn(before) - buySpent(before) - supPay(before) - wOut(before) - ovh(before) - toForeign(before);
        let whValue = 0; for (const i of items) if (i.currency === c) whValue += snap.get(i.id, w.id) * snap.avg(i.id);
        out.data[c][w.id] = {
          purchasesTotal: sum(Pm, extTotal), cash: sum(Pm.filter(p => (p.payType || '').toLowerCase() === 'nagt'), extTotal), credit: sum(Pm.filter(p => (p.payType || '').toLowerCase() !== 'nagt'), extTotal),
          newDebt: sum(Pm, debt), supplierPayments: supPay(inM), spent: spentM, overhead: sum(exps.filter(x => x.workshopId === w.id && x.currency === c && (x.forMonth ? x.forMonth === `${year}-${pad(month)}` : inM(x.date)) && x.kind === 'Goşmaça'), x => x.amount), services: sum(exps.filter(x => x.workshopId === w.id && x.currency === c && inM(x.date) && x.kind === 'Hyzmat'), x => x.amount),
          projectMaterial: sum(ps.filter(p => p.workshopId === w.id && p.currency === c && inM(p.purchaseDate)), projectCost),
          warehouseIn: sum(ps.filter(p => destW(p) === w.id && p.currency === c && inM(p.purchaseDate)), p => wtot(p) * p.price),
          issuedToProjects: sum(is.filter(s => s.workshopId === w.id && s.currency === c && s.projectId && inM(s.date)), s => s.qty * s.unitCost),
          newOrders: sum(prjs.filter(p => p.workshopId === w.id && p.currency === c && inM(p.orderDate)), p => p.price),
          finished: sum(prjs.filter(p => p.workshopId === w.id && p.currency === c && p.status === 'Tamamlandy' && inM(p.doneDate)), p => p.price),
          income: inc, kassaFromBoss: req(inM), kassaFromWorkshops: wIn(inM), kassaToWorkshops: wOut(inM), monthNet, kassaBalance: kassa,
          warehouseValue: whValue, assetsValue: sum(assets.filter(a => a.workshopId === w.id && a.currency === c && a.status !== 'Ýazyldy'), a => a.cost),
          pendingPurchases: 0,
          pendingMoney: sum(mrs.filter(r => !r.confirmed && r.workshopId === w.id && r.currency === c), r => r.amount),
        };
      }
    }
    const waiting = await this.waitingOrders();
    for (const w of ws) out.data.Manat[w.id].pendingPurchases = waiting.filter(o => o.workshopId === w.id).length; // orders with lines the boss has not decided yet
    return out;
  }

  /** orders that still have lines waiting for the boss */
  private async waitingOrders() {
    const open = new Set((await this.ordItems.find({ where: { status: 'pending' } })).map(l => l.orderId));
    return (await this.ord.find()).filter(o => open.has(o.id));
  }

  /**
   * One workshop over a period (?from=&to=, YYYY-MM-DD). group=day gives a daily report, group=month a monthly one.
   * Money is kept apart per currency; salaries are Manat only.
   */
  @Get('workshop/:id') async workshop(@Param('id') id: string, @Query('from') from?: string, @Query('to') to?: string, @Query('group') group?: string) {
    const wid = +id; const w = await this.ws.findOneBy({ id: wid }); if (!w) throw new NotFoundException();
    const t = new Date().toISOString().slice(0, 10);
    const f = /^\d{4}-\d{2}-\d{2}$/.test(from || '') ? (from as string) : t.slice(0, 8) + '01'; const e = /^\d{4}-\d{2}-\d{2}$/.test(to || '') ? (to as string) : t;
    const inR = (d?: string) => !!d && d >= f && d <= e; const upTo = (d?: string) => !!d && d <= e;
    const key = (d: string) => (group === 'day' ? d : d.slice(0, 7));
    const adjs = await this.adjR.find(); const exps = await this.exp.find({ where: { workshopId: wid } }); const fcis = await this.fci.find({ where: { giverWorkshopId: wid } });
    const [ps, is, mrs, sps, wps, cps, prjs, assets, items, snap, emps, atts, advs] = await Promise.all([
      this.pr.find({ where: { bought: true } }), this.ir.find(), this.mr.find(), this.sp.find(), this.wp.find(), this.cp.find(), this.prj.find(), this.as.find(), this.items.find(), this.stock.snapshot(),
      this.emp.find({ where: { workshopId: wid }, order: { fullName: 'ASC' } }), this.att.find(), this.adv.find()]);
    const prjW = new Map(prjs.map(p => [p.id, p.workshopId]));
    const zero = () => ({ purchases: 0, spent: 0, income: 0, moneyReceived: 0, supplierPayments: 0, issuedToProjects: 0, overhead: 0 });
    const series = new Map<string, any>();
    const bucket = (k: string) => { if (!series.has(k)) series.set(k, { key: k, Manat: zero(), USD: zero(), salary: 0, advances: 0 }); return series.get(k); };
    const totals: any = { Manat: zero(), USD: zero() };
    const put = (c: 'Manat' | 'USD', d: string, field: string, v: number) => { if (!v) return; bucket(key(d))[c][field] += v; totals[c][field] += v; };
    for (const p of ps) {
      if (p.workshopId !== wid || !inR(p.purchaseDate) || (p.currency !== 'Manat' && p.currency !== 'USD')) continue;
      put(p.currency, p.purchaseDate, 'purchases', extTotal(p)); put(p.currency, p.purchaseDate, 'spent', spent(p));
    }
    for (const s of sps) if (s.workshopId === wid && inR(s.date)) { put(s.currency, s.date, 'supplierPayments', s.amount); put(s.currency, s.date, 'spent', s.amount); }
    for (const x of cps) if (prjW.get(x.projectId) === wid && inR(x.date)) put(x.currency, x.date, 'income', x.amount);
    for (const r of mrs) if (r.confirmed && r.workshopId === wid && inR(r.confirmDate)) put(r.currency, r.confirmDate, 'moneyReceived', r.amount);
    for (const x of exps) if (inR(x.date) && (x.currency === 'Manat' || x.currency === 'USD')) put(x.currency, x.date, 'overhead', x.amount);
    for (const s of is) if (s.workshopId === wid && s.projectId && inR(s.date)) put(s.currency, s.date, 'issuedToProjects', s.qty * s.unitCost);
    const cash: any = {}; const wh: any = {}; const pending: any = {};
    for (const c of CURS) {
      const buySpent = sum(ps.filter(p => p.workshopId === wid && p.currency === c && upTo(p.purchaseDate)), spent);
      cash[c] = sum(mrs.filter(r => r.confirmed && r.workshopId === wid && r.currency === c && upTo(r.confirmDate)), r => r.amount)
        + sum(cps.filter(x => prjW.get(x.projectId) === wid && x.currency === c && upTo(x.date)), x => x.amount)
        + sum(wps.filter(x => x.toWorkshopId === wid && x.currency === c && upTo(x.date)), x => x.amount)
        - buySpent - sum(sps.filter(s => s.workshopId === wid && s.currency === c && upTo(s.date)), s => s.amount)
        - sum(wps.filter(x => x.fromWorkshopId === wid && x.currency === c && upTo(x.date)), x => x.amount)
        - sum(exps.filter(x => x.currency === c && upTo(x.date)), x => x.amount)
        - sum(fcis.filter(x => x.paidCurrency === c && upTo(x.date)), x => x.paidAmount || 0);
      let v = 0; for (const i of items) if (i.currency === c) v += snap.get(i.id, wid) * snap.avg(i.id); wh[c] = v;
      pending[c] = sum(mrs.filter(r => !r.confirmed && r.workshopId === wid && r.currency === c), r => r.amount);
    }
    // salaries (Manat only)
    const people = emps.map(p => {
      const rows = perDay(p, atts, f, e); let earned = 0, days = 0, ot = 0;
      for (const r of rows) { earned += r.earned; days += r.days; ot += r.ot; bucket(key(r.date)).salary += r.earned; }
      for (const x of adjs.filter(x => x.employeeId === p.id && inR(x.date))) { const v = x.kind === 'Tutum' ? -x.amount : x.amount; earned += v; bucket(key(x.date)).salary += v; }
      const a = advs.filter(x => x.employeeId === p.id && inR(x.date)); const adv = a.reduce((s, x) => s + x.amount, 0);
      for (const x of a) bucket(key(x.date)).advances += x.amount;
      return { id: p.id, fullName: p.fullName, position: p.position, active: p.active, days, overtime: ot, earned: r2(earned), advances: r2(adv), balance: r2(earned - adv) };
    }).filter(p => p.days || p.advances || p.active);
    const salary = { earned: r2(people.reduce((s, x) => s + x.earned, 0)), advances: r2(people.reduce((s, x) => s + x.advances, 0)), balance: r2(people.reduce((s, x) => s + x.balance, 0)), people: people.length };
    const pendingReq = (await this.waitingOrders()).filter(o => o.workshopId === wid).length;
    const myPrj = prjs.filter(p => p.workshopId === wid);
    return {
      workshop: w, from: f, to: e, group: group === 'day' ? 'day' : 'month', totals, kassa: cash, warehouseValue: wh, pendingMoney: pending, pendingPurchases: pendingReq, salary,
      projects: { total: myPrj.length, active: myPrj.filter(p => p.status !== 'Tamamlandy' && p.status !== 'Ýatyryldy').length },
      assetsValue: { Manat: sum(assets.filter(a => a.workshopId === wid && a.currency === 'Manat' && a.status !== 'Ýazyldy'), a => a.cost), USD: sum(assets.filter(a => a.workshopId === wid && a.currency === 'USD' && a.status !== 'Ýazyldy'), a => a.cost) },
      series: [...series.values()].sort((a, b) => a.key.localeCompare(b.key)), employees: people,
    };
  }

  /** Who owes whom between workshops: matrix[debtor][creditor] > 0 means debtor owes creditor. */
  @Get('settlements') async settlements() {
    const [ps, is, wps, ws] = await Promise.all([this.pr.find({ where: { bought: true } }), this.ir.find(), this.wp.find(), this.ws.find({ order: { id: 'ASC' } })]);
    const meals = await this.meals.debts();
    // rows = the user's workshops (all for the boss), columns = every workshop: a workshop user sees what his workshops owe / are owed
    const cols = await als.exit(() => this.ws.find({ order: { id: 'ASC' } }));
    const out: any = { workshops: cols, rows: ws, matrix: {} };
    for (const c of CURS) {
      const G = (s: number, r: number) => meal(s, r) +
        sum(ps.filter(p => p.currency === c && isPull(p) && p.sourceWorkshopId === s && p.workshopId === r), total) +
        sum(ps.filter(p => p.currency === c && p.workshopId === s && p.destWorkshopId === r), total) +
        sum(is.filter(i => i.currency === c && i.workshopId === s && i.toWorkshopId === r), i => i.qty * i.unitCost);
      const Pm = (a: number, b: number) => sum(wps.filter(x => x.currency === c && x.fromWorkshopId === a && x.toWorkshopId === b), x => x.amount);
      const meal = (s: number, r: number) => (c === 'Manat' && s === meals.sponsor ? meals.debts.get(r) || 0 : 0);   // Nahar: the head office feeds the workshops
      const m: any = {};
      for (const d of ws) { m[d.id] = {}; for (const cr of cols) if (d.id !== cr.id) m[d.id][cr.id] = (G(cr.id, d.id) - Pm(d.id, cr.id)) - (G(d.id, cr.id) - Pm(cr.id, d.id)); }
      out.matrix[c] = m;
    }
    return out;
  }

  /** Per-person account: money received (confirmed requests) vs money spent. */
  @Get('persons') async persons(@Query('year') y?: string, @Query('month') m?: string) {
    const now = new Date(); const { inM, before } = range(+y || now.getFullYear(), +m || now.getMonth() + 1);
    const [users, mrs, ps, sps, advs] = await Promise.all([this.users.find(), this.mr.find(), this.pr.find({ where: { bought: true } }), this.sp.find(), this.adv.find()]);
    return users.filter(u => u.active).map(u => {
      const row: any = { id: u.id, name: u.fullName };
      for (const c of CURS) {
        const rec = (f: (d: string) => boolean) => sum(mrs.filter(r => r.personId === u.id && r.confirmed && r.currency === c && f(r.confirmDate)), r => r.amount);
        const sp = (f: (d: string) => boolean) => sum(ps.filter(p => p.buyerId === u.id && p.currency === c && f(p.purchaseDate)), spent) + sum(sps.filter(s => s.personId === u.id && s.currency === c && f(s.date)), s => s.amount) + (c === 'Manat' ? sum(advs.filter(x => x.givenById === u.id && f(x.date)), x => x.amount) : 0);
        row[c] = { received: rec(inM), spent: sp(inM), balance: rec(before) - sp(before) };
      }
      return row;
    });
  }

  @Get('yearly') async yearly(@Query('year') y?: string, @Query('workshops') only?: string) {
    const year = +y || new Date().getFullYear();
    const [allPs, allCps, prjs] = await Promise.all([this.pr.find({ where: { bought: true } }), this.cp.find(), this.prj.find()]);
    const ids = (only || '').split(',').filter(Boolean).map(Number);
    const prjW = new Map(prjs.map(p => [p.id, p.workshopId]));
    const ps = ids.length ? allPs.filter(p => ids.includes(p.workshopId)) : allPs;
    const cps = ids.length ? allCps.filter(p => ids.includes(prjW.get(p.projectId))) : allCps;
    return Array.from({ length: 12 }, (_, i) => { const { inM } = range(year, i + 1); const r: any = { month: i + 1 };
      for (const c of CURS) { r['purchases' + c] = sum(ps.filter(p => p.currency === c && inM(p.purchaseDate)), extTotal); r['income' + c] = sum(cps.filter(p => p.currency === c && inM(p.date)), p => p.amount); }
      return r; });
  }

  /**
   * Suppliers or clients with totals. "period" values follow from/to (YYYY-MM-DD, both optional);
   * "debt" is always the current debt over all time, so old debt is never hidden by the filter.
   */
  private async partnerData(kind: string, from?: string, to?: string) {
    const inP = (d?: string) => (!from && !to) || (!!d && (!from || d >= from) && (!to || d <= to));
    const zero = () => ({ Manat: 0, USD: 0 });
    if (kind === 'suppliers') {
      const [list, ps, pays] = await Promise.all([this.sup.find({ order: { name: 'ASC' } }), this.pr.find({ where: { bought: true }, order: { purchaseDate: 'DESC' } }), this.sp.find({ order: { date: 'DESC' } })]);
      return list.map(s => {
        const P = ps.filter(p => p.supplierId === s.id && !isPull(p)), Y = pays.filter(x => x.supplierId === s.id);
        const t = { bought: zero(), paid: zero(), debt: zero() };
        for (const c of CURS) {
          const pc = P.filter(p => p.currency === c), yc = Y.filter(x => x.currency === c);
          t.bought[c] = sum(pc.filter(p => inP(p.purchaseDate)), total);
          t.paid[c] = sum(pc.filter(p => inP(p.purchaseDate)), spent) + sum(yc.filter(x => inP(x.date)), x => x.amount);
          t.debt[c] = sum(pc, debt) - sum(yc, x => x.amount);
        }
        // current debt split by the workshop that bought / pays (for the "Töle" button)
        const wsIds = Array.from(new Set([...P.map(p => p.workshopId), ...Y.map(x => x.workshopId)])).filter(Boolean);
        const debtByWorkshop = wsIds.map(w => { const r: any = { workshopId: w };
          for (const c of CURS) r[c] = sum(P.filter(p => p.workshopId === w && p.currency === c), debt) - sum(Y.filter(x => x.workshopId === w && x.currency === c), x => x.amount);
          return r; }).filter(r => CURS.some(c => Math.abs(r[c]) > 0.004));
        return {
          info: s, ...t, debtByWorkshop,
          rows: P.filter(p => inP(p.purchaseDate)).map(p => ({ date: p.purchaseDate, name: p.itemName, qty: p.qty, unit: p.unit, price: p.price, total: total(p), currency: p.currency, note: p.payType })),
          payments: Y.filter(x => inP(x.date)).map(x => ({ date: x.date, amount: x.amount, currency: x.currency, method: x.method })),
        };
      });
    }
    const [list, prjs, pays] = await Promise.all([this.cli.find({ order: { name: 'ASC' } }), this.prj.find({ order: { orderDate: 'DESC' } }), this.cp.find({ order: { date: 'DESC' } })]);
    const prjClient = new Map(prjs.map(p => [p.id, p.clientId]));
    return list.map(cl => {
      const P = prjs.filter(p => p.clientId === cl.id && p.status !== 'Ýatyryldy'), Y = pays.filter(x => (x.clientId || prjClient.get(x.projectId)) === cl.id);
      const t = { bought: zero(), paid: zero(), debt: zero() };
      for (const c of CURS) {
        const pc = P.filter(p => p.currency === c), yc = Y.filter(x => x.currency === c);
        t.bought[c] = sum(pc.filter(p => inP(p.orderDate)), p => p.price);
        t.paid[c] = sum(yc.filter(x => inP(x.date)), x => x.amount);
        t.debt[c] = sum(pc, p => p.price) - sum(yc, x => x.amount);
      }
      return {
        info: cl, ...t,
        rows: P.filter(p => inP(p.orderDate)).map(p => ({ date: p.orderDate, name: p.name, total: p.price || 0, currency: p.currency, note: p.status })),
        payments: Y.filter(x => inP(x.date)).map(x => ({ date: x.date, amount: x.amount, currency: x.currency, method: x.method })),
      };
    });
  }

  @Get('partners/:kind') async partners(@Param('kind') kind: string, @Query('from') from?: string, @Query('to') to?: string) {
    if (!['suppliers', 'clients'].includes(kind)) throw new NotFoundException();
    return (await this.partnerData(kind, from, to)).map(({ rows, payments, info, ...t }) => ({ id: info.id, ...t }));
  }

  @Get('partners/:kind/:id') async partner(@Param('kind') kind: string, @Param('id') id: string, @Query('from') from?: string, @Query('to') to?: string) {
    if (!['suppliers', 'clients'].includes(kind)) throw new NotFoundException();
    const x = (await this.partnerData(kind, from, to)).find(p => p.info.id === +id);
    if (!x) throw new NotFoundException();
    return x;
  }
}
