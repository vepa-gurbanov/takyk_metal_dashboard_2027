import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard, RolesGuard } from './auth/auth';
import { Client, ClientPayment, Expense, Item, OrderItem, Project, ProjectStage, ProjectTask, Purchase, StockIssue, Supplier, User, Workshop } from './entities';
import { StockService, extTotal, isPull, projectCost, spent, total } from './calc';
import { isoOf, r2, todayStr } from './payroll';
import { itemCode, orderCode, productKey } from './buyers.controller';

const CURS = ['Manat', 'USD'] as const;
const money = () => ({ Manat: 0, USD: 0 });
const fix = (m: { Manat: number; USD: number }) => ({ Manat: r2(m.Manat), USD: r2(m.USD) });
const day = (d: string) => Date.parse(d + 'T00:00:00Z') / 86400000;
const inP = (x: string | undefined, from?: string, to?: string) => (!!x && (!from || x >= from) && (!to || x <= to));

/** Status of one project stage against today's date: done | waiting | ok | slight | late */
export function stageState(s: Pick<ProjectStage, 'plannedStart' | 'plannedEnd' | 'actualStart' | 'actualEnd' | 'progress'>, now = todayStr(), expectedOverride?: number) {
  const progress = Math.max(0, Math.min(100, +s.progress || 0));
  if (s.actualEnd || progress >= 100) {
    const lateDays = s.actualEnd && s.plannedEnd && s.actualEnd > s.plannedEnd ? day(s.actualEnd) - day(s.plannedEnd) : 0;
    return { status: 'done', label: lateDays ? `Tamamlandy (${lateDays} gün gijä)` : 'Tamamlandy', color: 'green', expected: 100, delay: lateDays, progress: 100 };
  }
  const ps = s.plannedStart, pe = s.plannedEnd;
  if (!ps || !pe) return { status: s.actualStart ? 'ok' : 'waiting', label: s.actualStart ? 'Işlenýär' : 'Senesi ýok', color: s.actualStart ? 'green' : 'grey', expected: 0, delay: 0, progress };
  if (!s.actualStart && now < ps) return { status: 'waiting', label: 'Entek başlanmady', color: 'grey', expected: 0, delay: 0, progress };
  const dur = Math.max(1, day(pe) - day(ps) + 1);
  const expected = expectedOverride ?? Math.max(0, Math.min(100, ((day(now) - day(ps) + 1) / dur) * 100));   // with daily steps: the share of steps planned up to today
  if (now > pe) return { status: 'late', label: `${day(now) - day(pe)} gün gijikdi`, color: 'red', expected: 100, delay: day(now) - day(pe), progress };
  const behind = expected - progress;
  if (!s.actualStart && progress === 0) { const dl = day(now) - day(ps); return dl >= 3 ? { status: 'late', label: `Başlamaly ${dl} gün öň`, color: 'red', expected: Math.round(expected), delay: dl, progress } : { status: 'slight', label: dl > 0 ? 'Başlamaly wagty geldi' : 'Başlamaly', color: 'orange', expected: Math.round(expected), delay: Math.max(0, dl), progress }; }
  if (behind > 40) return { status: 'late', label: `Pes: ${Math.round(behind)}% yza galdy`, color: 'red', expected: Math.round(expected), delay: 0, progress };
  if (behind > 20) return { status: 'slight', label: `Ýeňil yza galdy (${Math.round(behind)}%)`, color: 'orange', expected: Math.round(expected), delay: 0, progress };
  return { status: 'ok', label: 'Meýilnama boýunça', color: 'green', expected: Math.round(expected), delay: 0, progress };
}

@Controller('products')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProductsController {
  constructor(
    @InjectRepository(Purchase) private pr: Repository<Purchase>, @InjectRepository(Item) private items: Repository<Item>, @InjectRepository(StockIssue) private ir: Repository<StockIssue>,
    @InjectRepository(Supplier) private sup: Repository<Supplier>, @InjectRepository(User) private users: Repository<User>, @InjectRepository(Workshop) private ws: Repository<Workshop>,
    @InjectRepository(Project) private prj: Repository<Project>, private stock: StockService,
  ) {}

  /** stock of a product (all items with this name) in all or one workshop */
  private stockOf(its: Item[], wsl: Workshop[], snap: Awaited<ReturnType<StockService['snapshot']>>, only?: number) {
    const per: Record<number, number> = {}; let t = 0;
    for (const w of wsl) { let q = 0; for (const i of its) q += snap.get(i.id, w.id); per[w.id] = r2(q); if (!only || only === w.id) t += q; }
    return { per, total: r2(t) };
  }

  @Get() async list(@Query('from') from?: string, @Query('to') to?: string, @Query('workshopId') w?: string) {
    const [ps, items, wsl, snap, sups] = await Promise.all([this.pr.find({ where: { bought: true } }), this.items.find(), this.ws.find({ order: { id: 'ASC' } }), this.stock.snapshot(), this.sup.find()]);
    const groups = new Map<string, { name: string; unit: string; ps: Purchase[]; its: Item[] }>();
    const g = (name: string, unit?: string) => { const k = productKey(name); if (!groups.has(k)) groups.set(k, { name: String(name).trim(), unit: unit || '', ps: [], its: [] }); const x = groups.get(k)!; if (!x.unit && unit) x.unit = unit; return x; };
    for (const i of items) g(i.name, i.unit).its.push(i);
    for (const p of ps) if (!isPull(p) && !p.mealProductId) g(p.itemName, p.unit).ps.push(p);   // canteen food lives on the Nahar page
    const rows = [...groups.entries()].map(([key, x]) => {
      let mine = x.ps; if (w) mine = mine.filter(p => p.workshopId === +w);
      const inPeriod = mine.filter(p => inP(p.purchaseDate, from, to)).sort((a, b) => (a.purchaseDate || '').localeCompare(b.purchaseDate || '') || a.id - b.id);
      const sp = money(), qtyBy = money(), last: any = {};
      for (const p of inPeriod) { sp[p.currency] += extTotal(p); qtyBy[p.currency] += p.qty; last[p.currency] = p.price; }
      const stock = x.its.length ? this.stockOf(x.its, wsl, snap, w ? +w : undefined) : null;
      const minQty = x.its.reduce((m, i) => Math.max(m, i.minQty || 0), 0);
      const low = !!stock && (stock.total <= 0 || (minQty > 0 && stock.total <= minQty));
      return { key, name: x.name, unit: x.unit, codes: x.its.map(i => itemCode(i.id)).join(', '), times: inPeriod.length, qty: r2(inPeriod.reduce((s, p) => s + p.qty, 0)), spent: fix(sp),
        avgPrice: { Manat: qtyBy.Manat ? r2(sp.Manat / qtyBy.Manat) : 0, USD: qtyBy.USD ? r2(sp.USD / qtyBy.USD) : 0 }, lastPrice: { Manat: last.Manat || 0, USD: last.USD || 0 },
        suppliers: new Set(inPeriod.map(p => p.supplierId).filter(Boolean)).size, lastDate: inPeriod.length ? inPeriod[inPeriod.length - 1].purchaseDate : null,
        stock: stock ? stock.total : null, minQty, low, tracked: !!stock };
    });
    void sups;
    return rows.sort((a, b) => b.times - a.times || a.name.localeCompare(b.name));
  }

  /** one product: ?name=... (the key is the name, so it may hold spaces or slashes) */
  @Get('detail') async detail(@Query('name') name: string, @Query('from') from?: string, @Query('to') to?: string, @Query('workshopId') w?: string) {
    const key = productKey(name); if (!key) throw new BadRequestException('Haryt ady gerek');
    const [all, items, wsl, snap, sups, us, prjs, issues] = await Promise.all([this.pr.find({ where: { bought: true } }), this.items.find(), this.ws.find({ order: { id: 'ASC' } }), this.stock.snapshot(), this.sup.find(), this.users.find(), this.prj.find(), this.ir.find()]);
    const its = items.filter(i => productKey(i.name) === key); const rowsAll = all.filter(p => productKey(p.itemName) === key && !isPull(p) && !p.mealProductId);
    if (!its.length && !rowsAll.length) throw new NotFoundException('Haryt tapylmady');
    const sn = (i?: number) => sups.find(s => s.id === i)?.name || '—'; const un = (i?: number) => us.find(s => s.id === i)?.fullName || '—';
    const wn = (i?: number) => wsl.find(x => x.id === i)?.name || '—'; const pn = (i?: number) => prjs.find(x => x.id === i)?.name || '';
    let rows = rowsAll.filter(p => inP(p.purchaseDate, from, to)); if (w) rows = rows.filter(p => p.workshopId === +w);
    rows.sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '') || b.id - a.id);
    const group = (keyOf: (p: Purchase) => any, nameOf: (k: any) => string) => {
      const m = new Map<any, { id: any; name: string; times: number; qty: number; spent: { Manat: number; USD: number }; last: any; lastDate: string }>();
      for (const p of [...rows].reverse()) { const k = keyOf(p) ?? 0; if (!m.has(k)) m.set(k, { id: k, name: nameOf(k), times: 0, qty: 0, spent: money(), last: {}, lastDate: '' }); const x = m.get(k)!; x.times++; x.qty += p.qty; x.spent[p.currency] += extTotal(p); x.last[p.currency] = p.price; x.lastDate = p.purchaseDate; }
      return [...m.values()].map(x => ({ id: x.id, name: x.name, times: x.times, qty: r2(x.qty), spent: fix(x.spent), lastPrice: { Manat: x.last.Manat || 0, USD: x.last.USD || 0 }, lastDate: x.lastDate })).sort((a, b) => b.times - a.times);
    };
    const month = new Map<string, any>();
    for (const p of [...rows].reverse()) { const k = (p.purchaseDate || '').slice(0, 7); if (!month.has(k)) month.set(k, { month: k, qty: 0, spent: money(), times: 0 }); const x = month.get(k); x.qty += p.qty; x.times++; x.spent[p.currency] += extTotal(p); }
    const first = rows[0] || rowsAll[0]; const stock = this.stockOf(its, wsl, snap);
    const sp = money(); let qty = 0; for (const p of rows) { sp[p.currency] += extTotal(p); qty += p.qty; }
    const itemIds = new Set(its.map(i => i.id));
    return {
      name: its[0]?.name || first?.itemName || name, unit: its[0]?.unit || first?.unit || '', codes: its.map(i => ({ id: i.id, code: itemCode(i.id), currency: i.currency })), minQty: its.reduce((m, i) => Math.max(m, i.minQty || 0), 0), tracked: its.length > 0,
      totals: { times: rows.length, qty: r2(qty), spent: fix(sp), suppliers: new Set(rows.map(p => p.supplierId).filter(Boolean)).size },
      stock: { total: stock.total, perWorkshop: wsl.map(x => ({ workshopId: x.id, name: x.name, qty: stock.per[x.id] })) },
      bySupplier: group(p => p.supplierId, k => sn(k || undefined)), byBuyer: group(p => p.buyerId, k => un(k || undefined)), byWorkshop: group(p => p.workshopId, k => wn(k || undefined)), byProject: group(p => p.projectId, k => pn(k || undefined) || 'Proýektsiz (ammar / umumy)'),
      byMonth: [...month.values()].map(x => ({ ...x, qty: r2(x.qty), spent: fix(x.spent) })),
      prices: [...rows].reverse().map(p => ({ date: p.purchaseDate, price: p.price, currency: p.currency, supplier: sn(p.supplierId) })),
      purchases: rows.map(p => ({ id: p.id, date: p.purchaseDate, supplierId: p.supplierId, supplierName: sn(p.supplierId), buyerId: p.buyerId, buyerName: un(p.buyerId), workshopId: p.workshopId, workshopName: wn(p.workshopId), projectId: p.projectId, projectName: pn(p.projectId), qty: p.qty, unit: p.unit, price: p.price, total: r2(total(p)), currency: p.currency, orderId: p.orderId, orderCode: p.orderId ? orderCode(p.orderId) : '', invoice: p.invoice || '' })),
      issues: issues.filter(s => itemIds.has(s.itemId) && (!w || s.workshopId === +w) && inP(s.date, from, to)).sort((a, b) => b.date.localeCompare(a.date)).map(s => ({ id: s.id, date: s.date, workshopName: wn(s.workshopId), toWorkshopName: s.toWorkshopId ? wn(s.toWorkshopId) : '', projectId: s.projectId, projectName: pn(s.projectId), qty: s.qty, receiver: s.receiver || '' })),
    };
  }

  /** reorder level; a product that never reached a warehouse has no stock record to attach it to */
  @Put('min-qty') async minQty(@Body() b: any) {
    const its = (await this.items.find()).filter(i => productKey(i.name) === productKey(b.name));
    if (!its.length) throw new BadRequestException('Bu haryt entek ammara düşmändir, iň az mukdar goýup bolmaýar');
    const v = b.minQty === '' || b.minQty === null || b.minQty === undefined ? null : Math.max(0, +b.minQty || 0);
    for (const i of its) i.minQty = v as any; await this.items.save(its); return { ok: true };
  }
}

@Controller('projects')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProjectDetailController {
  constructor(
    @InjectRepository(Project) private prj: Repository<Project>, @InjectRepository(ProjectStage) private st: Repository<ProjectStage>, @InjectRepository(Purchase) private pr: Repository<Purchase>,
    @InjectRepository(StockIssue) private ir: Repository<StockIssue>, @InjectRepository(Item) private items: Repository<Item>, @InjectRepository(ClientPayment) private cp: Repository<ClientPayment>,
    @InjectRepository(Client) private cli: Repository<Client>, @InjectRepository(Supplier) private sup: Repository<Supplier>, @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Workshop) private ws: Repository<Workshop>, @InjectRepository(OrderItem) private lines: Repository<OrderItem>, @InjectRepository(Expense) private exp: Repository<Expense>, @InjectRepository(ProjectTask) private tasks: Repository<ProjectTask>, private stock: StockService,
  ) {}

  private async stages(id: number) {
    const [ss, ts] = await Promise.all([this.st.find({ where: { projectId: id }, order: { sort: 'ASC', id: 'ASC' } }), this.tasks.find({ where: { projectId: id } })]);
    const now = todayStr();
    return ss.map(s => {
      const mine = ts.filter(t => t.stageId === s.id); const done = mine.filter(t => t.done).length;
      const exp = mine.length ? (mine.filter(t => t.date <= now).length / mine.length) * 100 : undefined;
      const prog = mine.length ? Math.round((done / mine.length) * 100) : s.progress;
      const st = stageState({ ...s, progress: prog }, now, exp);
      const isLate = st.color === 'red' || (st.status === 'done' && st.delay > 0);   // late now, or finished after the planned end
      return { ...s, ...st, isLate, needReason: isLate && !s.delayReason, taskCount: mine.length, taskDone: done, taskOverdue: mine.filter(t => !t.done && t.date < now).length };
    });
  }
  private async syncStage(stageId: number) {
    const st = await this.st.findOneBy({ id: stageId }); if (!st) return;
    const ts = await this.tasks.findBy({ stageId }); if (!ts.length) return;
    const done = ts.filter(t => t.done); st.progress = Math.round((done.length / ts.length) * 100);
    const firstDone = done.map(t => t.doneDate || t.date).sort()[0];
    if (done.length && !st.actualStart) st.actualStart = firstDone || todayStr(); if (!done.length) { st.actualStart = null as any; }
    st.actualEnd = done.length === ts.length ? done.map(t => t.doneDate || t.date).sort().pop() || todayStr() : (null as any);
    await this.st.save(st);
  }
  /** summary over stages: planned progress (by duration) against the real one */
  private summary(ss: any[]) {
    const w = ss.map(s => (s.plannedStart && s.plannedEnd ? Math.max(1, day(s.plannedEnd) - day(s.plannedStart) + 1) : 1)); const tw = w.reduce((a, b) => a + b, 0) || 1;
    const progress = ss.reduce((a, s, i) => a + s.progress * w[i], 0) / tw; const expected = ss.reduce((a, s, i) => a + (s.status === 'done' ? 100 : s.expected) * w[i], 0) / tw;
    const late = ss.filter(s => s.color === 'red').length, slight = ss.filter(s => s.color === 'orange').length, done = ss.filter(s => s.status === 'done').length;
    const gap = expected - progress;
    const lateAll = ss.filter(s => s.isLate).length, noReason = ss.filter(s => s.needReason).length;
    return { count: ss.length, done, late, slight, lateAll, noReason, progress: Math.round(progress), expected: Math.round(expected), color: !ss.length ? 'grey' : late || gap > 40 ? 'red' : slight || gap > 20 ? 'orange' : 'green',
      label: !ss.length ? 'Tapgyr ýok' : late ? `${late} tapgyr gijikdi` : slight || gap > 20 ? 'Ýeňil yza galdy' : 'Meýilnama boýunça' };
  }

  @Get(':id/overview') async overview(@Param('id') id: string, @Query('from') from?: string, @Query('to') to?: string) {
    const p = await this.prj.findOneBy({ id: +id }); if (!p) throw new NotFoundException('Proýekt tapylmady');
    const services = await this.exp.find({ where: { projectId: p.id }, order: { date: 'DESC' } });
    const [ps, issues, items, pays, sups, us, wsl, lines, snap, stages, cl] = await Promise.all([this.pr.find({ where: { projectId: p.id, bought: true } }), this.ir.find({ where: { projectId: p.id } }), this.items.find(), this.cp.find({ where: { projectId: p.id } }), this.sup.find(), this.users.find(), this.ws.find({ order: { id: 'ASC' } }), this.lines.find({ where: { projectId: p.id } }), this.stock.snapshot(), this.stages(p.id), p.clientId ? this.cli.findOneBy({ id: p.clientId }) : null]);
    const sn = (i?: number) => sups.find(s => s.id === i)?.name || '—'; const un = (i?: number) => us.find(s => s.id === i)?.fullName || '—';
    const rows = ps.filter(x => inP(x.purchaseDate, from, to)).sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '') || b.id - a.id);
    const cost = money(), income = money(), issued = money();
    for (const x of ps) cost[x.currency] += projectCost(x);   // all time: the finance block is not narrowed by the period
    for (const s of issues) issued[s.currency] += s.qty * s.unitCost;
    for (const c of pays) income[c.currency] += c.amount;
    const labor = { Manat: p.laborManat || 0, USD: p.laborUsd || 0 };
    const svc = money(); for (const x of services) svc[x.currency] += x.amount;
    const totalCost = { Manat: cost.Manat + issued.Manat + labor.Manat + svc.Manat, USD: cost.USD + issued.USD + labor.USD + svc.USD };
    const price = money(); if (p.price) price[p.currency] = p.price;

    const groups = new Map<string, any>();
    const grp = (name: string, unit?: string) => { const k = productKey(name); if (!groups.has(k)) groups.set(k, { key: k, name, unit: unit || '', times: 0, qty: 0, spent: money(), issuedQty: 0, lastDate: '' }); return groups.get(k); };
    for (const x of [...rows].reverse()) { const g = grp(x.itemName, x.unit); g.times++; g.qty += x.qty; g.spent[x.currency] += projectCost(x) || 0; g.lastDate = x.purchaseDate; }
    for (const s of issues.filter(s => inP(s.date, from, to))) { const it = items.find(i => i.id === s.itemId); if (it) grp(it.name, it.unit).issuedQty += s.qty; }
    const prodItems = [...groups.values()].map(g => {
      const its = items.filter(i => productKey(i.name) === g.key); let stock: number | null = null; const minQty = its.reduce((m, i) => Math.max(m, i.minQty || 0), 0);
      if (its.length) { stock = 0; for (const i of its) for (const w of wsl) stock += snap.get(i.id, w.id); stock = r2(stock); }
      return { key: g.key, name: g.name, unit: g.unit, times: g.times, qty: r2(g.qty), spent: fix(g.spent), issuedQty: r2(g.issuedQty), lastDate: g.lastDate, stock, minQty, low: stock !== null && (stock <= 0 || (minQty > 0 && stock <= minQty)) };
    }).sort((a, b) => b.times - a.times);

    // lines the boss already confirmed for this project that are still not (fully) bought
    const boughtBy = new Map<number, number>(); for (const x of ps) if (x.orderItemId) boughtBy.set(x.orderItemId, (boughtBy.get(x.orderItemId) || 0) + x.qty);
    const toBuy = lines.filter(l => l.status === 'confirmed' && l.qty - (boughtBy.get(l.id) || 0) > 1e-9).map(l => ({ id: l.id, orderId: l.orderId, orderCode: orderCode(l.orderId), name: l.itemName, unit: l.unit, left: r2(l.qty - (boughtBy.get(l.id) || 0)), key: productKey(l.itemName) }));
    const waiting = lines.filter(l => l.status === 'pending').length;

    return {
      project: { ...p, clientName: cl?.name || '', workshopName: wsl.find(w => w.id === p.workshopId)?.name || '' },
      finance: { price: fix(price), income: fix(income), materials: fix(cost), fromWarehouse: fix(issued), labor: fix(labor), services: fix(svc), totalCost: fix(totalCost), toReceive: { Manat: r2(price.Manat - income.Manat), USD: r2(price.USD - income.USD) }, profit: { Manat: r2(price.Manat - totalCost.Manat), USD: r2(price.USD - totalCost.USD) } },
      stats: { lines: rows.length, kinds: prodItems.length, suppliers: new Set(rows.map(x => x.supplierId).filter(Boolean)).size, waitingLines: waiting },
      items: prodItems, lowItems: prodItems.filter(i => i.low), toBuy,
      purchases: rows.map(x => ({ id: x.id, date: x.purchaseDate, itemName: x.itemName, productKey: productKey(x.itemName), unit: x.unit, qty: x.qty, price: x.price, total: r2(total(x)), cost: r2(projectCost(x)), currency: x.currency, supplierName: sn(x.supplierId), supplierId: x.supplierId, buyerName: un(x.buyerId), buyerId: x.buyerId, orderId: x.orderId, orderCode: x.orderId ? orderCode(x.orderId) : '', invoice: x.invoice || '' })),
      issues: issues.filter(s => inP(s.date, from, to)).sort((a, b) => b.date.localeCompare(a.date)).map(s => { const it = items.find(i => i.id === s.itemId); return { id: s.id, date: s.date, name: it?.name || '', key: productKey(it?.name || ''), unit: it?.unit || '', qty: s.qty, value: r2(s.qty * s.unitCost), currency: s.currency, workshopName: wsl.find(w => w.id === s.workshopId)?.name || '', receiver: s.receiver || '' }; }),
      payments: pays.sort((a, b) => b.date.localeCompare(a.date)),
      services: services.map(x => ({ id: x.id, date: x.date, category: x.category, title: x.title || '', amount: x.amount, currency: x.currency, workshopName: wsl.find(w => w.id === x.workshopId)?.name || '' })),
      stages, tasks: (await this.tasks.find({ where: { projectId: p.id }, order: { date: 'ASC', id: 'ASC' } })).map(t => ({ ...t, state: t.done ? 'done' : t.date < todayStr() ? 'late' : t.date === todayStr() ? 'today' : 'plan' })), schedule: this.summary(stages),
    };
  }

  // ---- stages ----
  @Get(':id/stages') list(@Param('id') id: string) { return this.stages(+id); }
  private clean(b: any) {
    const o: any = {}; for (const k of ['name', 'plannedStart', 'plannedEnd', 'actualStart', 'actualEnd', 'note', 'sort', 'delayReason']) if (b[k] !== undefined) o[k] = b[k] === '' ? null : b[k];
    if (b.progress !== undefined) o.progress = b.progress === '' || b.progress === null ? 0 : Math.max(0, Math.min(100, +b.progress || 0));
    if (o.sort !== undefined && o.sort !== null) o.sort = +o.sort;
    if (o.delayReason !== undefined) { o.delayReason = o.delayReason ? String(o.delayReason).trim() || null : null; o.delayReasonDate = o.delayReason ? todayStr() : null; }
    if (o.plannedStart && o.plannedEnd && o.plannedEnd < o.plannedStart) throw new BadRequestException('Gutarýan sene başlanýan senesinden öň bolup bilmez');
    return o;
  }
  @Post(':id/stages') async add(@Param('id') id: string, @Body() b: any) {
    if (!String(b.name || '').trim()) throw new BadRequestException('Tapgyryň adyny ýazyň');
    const n = await this.st.countBy({ projectId: +id }); const o = this.clean({ progress: 0, ...b, name: String(b.name).trim() });
    return this.st.save(this.st.create({ ...o, projectId: +id, sort: o.sort ?? n + 1 }));
  }
  @Put(':id/stages/:sid') async edit(@Param('id') id: string, @Param('sid') sid: string, @Body() b: any) {
    const o = this.clean(b);
    if (o.delayReason !== undefined) { const cur = await this.st.findOneBy({ id: +sid }); if (cur && (cur.delayReason || null) === o.delayReason) delete o.delayReasonDate; }   // keep the date unless the reason changed
    if (b.progress !== undefined && +b.progress >= 100) { o.progress = 100; const cur = await this.st.findOneBy({ id: +sid }); if (cur && !cur.actualEnd && b.actualEnd === undefined) o.actualEnd = todayStr(); if (cur && !cur.actualStart && b.actualStart === undefined) o.actualStart = cur.plannedStart || todayStr(); }
    else if (b.progress !== undefined && +b.progress > 0) { const cur = await this.st.findOneBy({ id: +sid }); if (cur && !cur.actualStart && b.actualStart === undefined) o.actualStart = todayStr(); }
    await this.st.update({ id: +sid, projectId: +id }, o); return this.st.findOneBy({ id: +sid });
  }
  @Delete(':id/stages/:sid') async del(@Param('id') id: string, @Param('sid') sid: string) { await this.tasks.delete({ stageId: +sid, projectId: +id }); await this.st.delete({ id: +sid, projectId: +id }); return { ok: true }; }

  // ---- daily steps of a stage ----
  @Post(':id/tasks') async addTask(@Param('id') id: string, @Body() b: any) {
    const st = await this.st.findOneBy({ id: +b.stageId, projectId: +id }); if (!st) throw new BadRequestException('Tapgyr saýlaň');
    if (!String(b.name || '').trim()) throw new BadRequestException('Işiň adyny ýazyň'); if (!b.date) throw new BadRequestException('Güni saýlaň');
    const n = await this.tasks.countBy({ stageId: st.id });
    const t = await this.tasks.save(this.tasks.create({ projectId: +id, stageId: st.id, name: String(b.name).trim(), date: b.date, sort: n + 1, done: false, note: b.note || null })); await this.syncStage(st.id); return t;
  }
  @Put(':id/tasks/:tid') async editTask(@Param('id') id: string, @Param('tid') tid: string, @Body() b: any) {
    const t = await this.tasks.findOneBy({ id: +tid, projectId: +id }); if (!t) throw new NotFoundException();
    if (b.name !== undefined) t.name = String(b.name).trim() || t.name; if (b.date) t.date = b.date; if (b.note !== undefined) t.note = b.note || null;
    if (b.done !== undefined) { t.done = !!b.done; t.doneDate = t.done ? b.doneDate || todayStr() : null as any; }
    await this.tasks.save(t); await this.syncStage(t.stageId); return t;
  }
  @Delete(':id/tasks/:tid') async delTask(@Param('id') id: string, @Param('tid') tid: string) { const t = await this.tasks.findOneBy({ id: +tid, projectId: +id }); if (t) { await this.tasks.delete(t.id); await this.syncStage(t.stageId); } return { ok: true }; }
  /** one step per calendar day of the stage; the steps replace the old ones */
  @Post(':id/stages/:sid/split-days') async split(@Param('id') id: string, @Param('sid') sid: string, @Body() b: any) {
    const st = await this.st.findOneBy({ id: +sid, projectId: +id }); if (!st) throw new NotFoundException();
    if (!st.plannedStart || !st.plannedEnd) throw new BadRequestException('Ilki tapgyryň başlanýan we gutarýan senelerini ýazyň');
    if ((await this.tasks.countBy({ stageId: st.id })) && !b?.replace) throw new BadRequestException('Günlük işler eýýäm bar (çalyşmak üçin tassyklaň)');
    await this.tasks.delete({ stageId: st.id }); const out: ProjectTask[] = []; const n = day(st.plannedEnd) - day(st.plannedStart) + 1;
    for (let i = 0; i < n; i++) out.push(this.tasks.create({ projectId: +id, stageId: st.id, name: `${st.name}: ${i + 1}-nji gün`, date: isoOf((day(st.plannedStart) + i) * 86400000), sort: i + 1, done: false }));
    await this.tasks.save(out); await this.syncStage(st.id); return { ok: true, count: out.length };
  }

  /** Replace the stage list with a template spread evenly between start and end date (only when there are no stages yet, or replace=true). */
  @Post(':id/stages/generate') async generate(@Param('id') id: string, @Body() b: any) {
    const p = await this.prj.findOneBy({ id: +id }); if (!p) throw new NotFoundException('Proýekt tapylmady');
    const start = b.start || p.orderDate || todayStr(); const end = b.end || p.dueDate;
    if (!end) throw new BadRequestException('Tamamlanmaly senäni (proýektde ýa-da şu ýerde) ýazyň');
    if (end < start) throw new BadRequestException('Gutarýan sene başlanýan senesinden öň bolup bilmez');
    const names: string[] = (Array.isArray(b.names) && b.names.length ? b.names : ['Taslama we ölçeg', 'Material satyn alyş', 'Önümçilik', 'Boýag / örtük', 'Gurnama', 'Tabşyryş']).map((x: any) => String(x).trim()).filter(Boolean);
    if ((await this.st.countBy({ projectId: p.id })) && !b.replace) throw new BadRequestException('Tapgyrlar eýýäm bar (täzeden döretmek üçin "Çalyşmak" saýlaň)');
    await this.st.delete({ projectId: p.id });
    const total = day(end) - day(start) + 1; const out: ProjectStage[] = [];
    names.forEach((n, i) => { const a = Math.floor((total * i) / names.length), z = Math.max(a, Math.floor((total * (i + 1)) / names.length) - 1);
      out.push(this.st.create({ projectId: p.id, name: n, sort: i + 1, plannedStart: isoOf((day(start) + a) * 86400000), plannedEnd: isoOf((day(start) + z) * 86400000), progress: 0 })); });
    await this.st.save(out); return this.stages(p.id);
  }
}
