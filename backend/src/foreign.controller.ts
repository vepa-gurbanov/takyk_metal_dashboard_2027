import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard, RolesGuard } from './auth/auth';
import { Expense, ForeignAllocation, ForeignCashIn, ForeignFactory, ForeignItem, ForeignOrder, ForeignPayment, Item, Project, Purchase, User, Workshop } from './entities';
import { today } from './calc';
import { r2 } from './payroll';
import { summarize } from './buyers.controller';

export const STATUSES = ['Taýýarlanýar', 'Sargyt edildi', 'Önümçilikde', 'Ýolda', 'Gümrükde', 'Geldi', 'Paýlandy', 'Ýatyryldy'];
export const PAY_KINDS = ['Öňünden töleg', 'Soňky töleg', 'Ýol / kargo', 'Gümrük', 'Içerki gatnaw', 'Başga'];
const GOODS = ['Öňünden töleg', 'Soňky töleg'];
export const fCode = (id: number) => 'D-' + String(id).padStart(4, '0');
const CUR = ['Manat', 'USD'] as const;
const mm = () => ({ Manat: 0, USD: 0 });
const fix = (m: { Manat: number; USD: number }) => ({ Manat: r2(m.Manat), USD: r2(m.USD) });
const dayN = (d: string) => Date.parse(d + 'T00:00:00Z') / 86400000;

/** Everything one order cost, per currency (Manat and USD are never added together). */
export function orderSummary(o: ForeignOrder, items: ForeignItem[], pays: ForeignPayment[]) {
  const goods = mm(); goods[o.currency] = items.reduce((s, i) => s + i.qty * i.price, 0);
  const paidGoods = mm(), extras = mm(); const byKind: Record<string, { Manat: number; USD: number }> = {};
  for (const p of pays) {
    (byKind[p.kind] ||= mm())[p.currency] += p.amount;
    if (GOODS.includes(p.kind)) paidGoods[p.currency] += p.amount; else extras[p.currency] += p.amount;
  }
  const owed = mm(); for (const c of CUR) owed[c] = goods[c] - paidGoods[c];
  const totalCost = mm(), totalPaid = mm(); for (const c of CUR) { totalCost[c] = goods[c] + extras[c]; totalPaid[c] = paidGoods[c] + extras[c]; }
  const end = o.arrivalDate || today();
  return { goods: fix(goods), paidGoods: fix(paidGoods), owed: fix(owed), extras: fix(extras), totalCost: fix(totalCost), totalPaid: fix(totalPaid), byKind: Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, fix(v)])),
    days: o.date ? Math.max(0, dayN(end) - dayN(o.date)) : 0, arrived: !!o.arrivalDate };
}

@Controller('foreign-orders')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ForeignOrdersController {
  constructor(
    @InjectRepository(ForeignOrder) private orders: Repository<ForeignOrder>, @InjectRepository(ForeignItem) private items: Repository<ForeignItem>, @InjectRepository(ForeignPayment) private pays: Repository<ForeignPayment>,
    @InjectRepository(ForeignAllocation) private allocs: Repository<ForeignAllocation>, @InjectRepository(ForeignFactory) private fac: Repository<ForeignFactory>, @InjectRepository(ForeignCashIn) private cashIn: Repository<ForeignCashIn>,
    @InjectRepository(User) private users: Repository<User>, @InjectRepository(Workshop) private ws: Repository<Workshop>, @InjectRepository(Project) private prj: Repository<Project>,
    @InjectRepository(Purchase) private pr: Repository<Purchase>, @InjectRepository(Item) private itemRepo: Repository<Item>,
  ) {}

  meta() { return { statuses: STATUSES, payKinds: PAY_KINDS }; }
  @Get('meta') metaRoute() { return this.meta(); }

  /** foreign kassa: money put in minus every payment of every order */
  @Get('kassa') async kassa(@Query('from') from?: string, @Query('to') to?: string) {
    const [ins, ps, os, us, wsl] = await Promise.all([this.cashIn.find(), this.pays.find(), this.orders.find(), this.users.find(), this.ws.find()]);
    const nm = (i: ForeignCashIn) => (i.giverType === 'person' ? us.find(u => u.id === i.giverUserId)?.fullName : i.giverType === 'workshop' ? wsl.find(w => w.id === i.giverWorkshopId)?.name : i.giver) || '';
    const es: any[] = [];
    for (const i of ins) es.push({ date: i.date, kind: 'cashin', dir: 'in', account: 'Iş', currency: i.currency, amount: i.amount, text: `Kassa pul goşuldy${nm(i) ? ' (' + nm(i) + ')' : ''}${i.paidCurrency && i.paidCurrency !== i.currency ? ` · ${i.paidAmount} ${i.paidCurrency}, kurs ${i.rate}` : ''}${i.note ? ': ' + i.note : ''}`, orderId: null });
    for (const p of ps) es.push({ date: p.date, kind: 'foreign', dir: 'out', account: 'Iş', currency: p.currency, amount: p.amount, text: `${p.kind}: ${fCode(p.orderId)}${p.note ? ' · ' + p.note : ''}`, orderId: os.find(o => o.id === p.orderId)?.id ?? null });
    es.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const sum = summarize(es, from, to); const inP = (x?: string) => (!!x && (!from || x >= from) && (!to || x <= to));
    return { summary: { Manat: sum['Iş'].Manat, USD: sum['Iş'].USD }, ledger: es.filter(e => inP(e.date)) };
  }

  private async view(o: ForeignOrder, withDetail: boolean) {
    const [its, ps, as, fac, us] = await Promise.all([this.items.find({ where: { orderId: o.id }, order: { id: 'ASC' } }), this.pays.find({ where: { orderId: o.id }, order: { date: 'ASC', id: 'ASC' } }), this.allocs.find({ where: { orderId: o.id }, order: { id: 'ASC' } }), o.factoryId ? this.fac.findOneBy({ id: o.factoryId }) : null, this.users.find()]);
    const sum = orderSummary(o, its, ps); const qtyAll = its.reduce((s, i) => s + i.qty, 0); const allocAll = as.reduce((s, a) => s + a.qty, 0);
    const head = { id: o.id, code: fCode(o.id), date: o.date, factoryId: o.factoryId, factoryName: fac?.name || '', country: fac?.country || '', responsibleId: o.responsibleId, responsible: us.find(u => u.id === o.responsibleId)?.fullName || '', status: o.status, currency: o.currency, expectedDate: o.expectedDate, arrivalDate: o.arrivalDate, note: o.note,
      items: its.length, names: its.slice(0, 3).map(i => i.name).join(', ') + (its.length > 3 ? '...' : ''), qty: r2(qtyAll), allocated: r2(allocAll), ...sum };
    if (!withDetail) return head;
    const [wsl, prjs] = await Promise.all([this.ws.find(), this.prj.find()]);
    const lines = its.map(i => { const a = as.filter(x => x.itemId === i.id).reduce((s, x) => s + x.qty, 0); return { ...i, total: r2(i.qty * i.price), allocated: r2(a), left: r2(i.qty - a), destName: wsl.find(w => w.id === i.destWorkshopId)?.name || '', projectName: prjs.find(p => p.id === i.projectId)?.name || '' }; });
    return { order: head, lines, payments: ps, allocations: as.map(a => ({ ...a, itemName: its.find(i => i.id === a.itemId)?.name || '', workshopName: wsl.find(w => w.id === a.workshopId)?.name || '', projectName: prjs.find(p => p.id === a.projectId)?.name || '' })), statuses: STATUSES, payKinds: PAY_KINDS };
  }

  @Get() async list() { const os = await this.orders.find({ order: { id: 'DESC' } }); const out = []; for (const o of os) out.push(await this.view(o, false)); return out; }
  @Get(':id') async one(@Param('id') id: string) { const o = await this.orders.findOneBy({ id: +id }); if (!o) throw new NotFoundException('Sargyt tapylmady'); return this.view(o, true); }

  private cleanLine(x: any) {
    const name = String(x.name || '').trim(); if (!name) throw new BadRequestException('Harydyň adyny ýazyň');
    if (!(+x.qty > 0)) throw new BadRequestException(`${name}: mukdary ýazyň`); if (!(+x.price >= 0) || x.price === '' || x.price == null) throw new BadRequestException(`${name}: bahasyny ýazyň`);
    return { name, unit: x.unit || null, qty: +x.qty, price: +x.price, destWorkshopId: x.destWorkshopId ? +x.destWorkshopId : null, projectId: x.projectId ? +x.projectId : null, note: x.note || null };
  }

  @Post() async create(@Body() b: any, @Req() req: any) {
    if (!b.factoryId) throw new BadRequestException('Zawody (iberiji) saýlaň');
    const lines = Array.isArray(b.items) ? b.items.map((x: any) => this.cleanLine(x)) : [];
    const status = STATUSES.includes(b.status) ? b.status : 'Taýýarlanýar';
    const o = await this.orders.save(Object.assign(new ForeignOrder(), { date: b.date || today(), factoryId: +b.factoryId, responsibleId: b.responsibleId ? +b.responsibleId : req.user.id, status, currency: b.currency === 'Manat' ? 'Manat' : 'USD', expectedDate: b.expectedDate || null, arrivalDate: status === 'Geldi' ? b.arrivalDate || today() : b.arrivalDate || null, note: b.note || null }));
    if (lines.length) await this.items.save(lines.map((l: any) => Object.assign(new ForeignItem(), l, { orderId: o.id })));
    return { id: o.id, code: fCode(o.id) };
  }
  @Put(':id') async update(@Param('id') id: string, @Body() b: any) {
    const o = await this.orders.findOneBy({ id: +id }); if (!o) throw new NotFoundException();
    for (const k of ['date', 'expectedDate', 'arrivalDate', 'note']) if (b[k] !== undefined) (o as any)[k] = b[k] || null;
    if (b.factoryId) o.factoryId = +b.factoryId; if (b.responsibleId) o.responsibleId = +b.responsibleId;
    if (b.currency && (await this.items.countBy({ orderId: o.id })) === 0) o.currency = b.currency === 'Manat' ? 'Manat' : 'USD';
    if (b.status !== undefined) {
      if (!STATUSES.includes(b.status)) throw new BadRequestException('Ýagdaý ýalňyş');
      o.status = b.status; if (['Geldi', 'Paýlandy'].includes(b.status) && !o.arrivalDate) o.arrivalDate = b.arrivalDate || today();
      if (['Taýýarlanýar', 'Sargyt edildi', 'Önümçilikde', 'Ýolda', 'Gümrükde'].includes(b.status) && b.arrivalDate === undefined) o.arrivalDate = null;
    }
    await this.orders.save(o); return { ok: true };
  }
  @Delete(':id') async remove(@Param('id') id: string) {
    if (await this.allocs.countBy({ orderId: +id })) throw new BadRequestException('Harytlar paýlanypdyr. Ilki paýlanyşy pozuň');
    await this.items.delete({ orderId: +id }); await this.pays.delete({ orderId: +id }); await this.orders.delete(+id); return { ok: true };
  }

  // ---- lines ----
  @Post(':id/items') async addItem(@Param('id') id: string, @Body() b: any) { return this.items.save(Object.assign(new ForeignItem(), this.cleanLine(b), { orderId: +id })); }
  @Put(':id/items/:iid') async editItem(@Param('id') id: string, @Param('iid') iid: string, @Body() b: any) {
    const d = this.cleanLine(b); const done = (await this.allocs.findBy({ itemId: +iid })).reduce((s, a) => s + a.qty, 0);
    if (d.qty < done) throw new BadRequestException(`${done} paýlanypdyr, ondan az edip bolmaýar`);
    await this.items.update({ id: +iid, orderId: +id }, d); return { ok: true };
  }
  @Delete(':id/items/:iid') async delItem(@Param('id') id: string, @Param('iid') iid: string) {
    if (await this.allocs.countBy({ itemId: +iid })) throw new BadRequestException('Bu haryt paýlanypdyr, ilki paýlanyşy pozuň');
    await this.items.delete({ id: +iid, orderId: +id }); return { ok: true };
  }

  // ---- payments (prepayment, final, freight, customs, local transport) ----
  private cleanPay(b: any) {
    if (!(+b.amount > 0)) throw new BadRequestException('Mukdary ýazyň'); if (!PAY_KINDS.includes(b.kind)) throw new BadRequestException('Töleg görnüşini saýlaň');
    return { date: b.date || today(), kind: b.kind, amount: +b.amount, currency: b.currency === 'Manat' ? 'Manat' : 'USD', note: b.note || null } as any;
  }
  @Post(':id/payments') async addPay(@Param('id') id: string, @Body() b: any) { return this.pays.save(Object.assign(new ForeignPayment(), this.cleanPay(b), { orderId: +id })); }
  @Put(':id/payments/:pid') async editPay(@Param('id') id: string, @Param('pid') pid: string, @Body() b: any) { await this.pays.update({ id: +pid, orderId: +id }, this.cleanPay(b)); return { ok: true }; }
  @Delete(':id/payments/:pid') async delPay(@Param('id') id: string, @Param('pid') pid: string) { await this.pays.delete({ id: +pid, orderId: +id }); return { ok: true }; }

  // ---- distribution after arrival: creates the purchase rows that feed the warehouse or a project ----
  @Post(':id/allocations') async allocate(@Param('id') id: string, @Body() b: any, @Req() req: any) {
    const o = await this.orders.findOneBy({ id: +id }); if (!o) throw new NotFoundException();
    if (!['Geldi', 'Paýlandy'].includes(o.status)) throw new BadRequestException('Harytlar geleninden soň paýlap bolýar (ýagdaýy "Geldi" ediň)');
    const item = await this.items.findOneBy({ id: +b.itemId, orderId: o.id }); if (!item) throw new BadRequestException('Haryt bu sargytda ýok');
    const qty = +b.qty; if (!(qty > 0)) throw new BadRequestException('Mukdary ýazyň');
    const done = (await this.allocs.findBy({ itemId: item.id })).reduce((s, a) => s + a.qty, 0);
    if (qty > item.qty - done + 1e-9) throw new BadRequestException(`${item.name}: iň köp ${r2(item.qty - done)} galdy`);
    let wid = b.workshopId ? +b.workshopId : item.destWorkshopId; const pid = b.projectId ? +b.projectId : b.workshopId ? null : item.projectId;
    const project = pid ? await this.prj.findOneBy({ id: pid }) : null; if (project) wid = project.workshopId;
    if (!wid) throw new BadRequestException('Seh ýa-da proýekt saýlaň');
    const its = await this.items.findBy({ orderId: o.id }); const pays = await this.pays.findBy({ orderId: o.id }); const sum = orderSummary(o, its, pays);
    const g = sum.goods[o.currency]; const landed = item.price * (1 + (g > 0 ? sum.extras[o.currency] / g : 0));   // extras in the order's own currency are shared by value
    let it = await this.itemRepo.findOneBy({ name: item.name, currency: o.currency }); if (!it) it = await this.itemRepo.save(this.itemRepo.create({ name: item.name, unit: item.unit, currency: o.currency }));
    const date = b.date || today();
    const p = await this.pr.save(Object.assign(new Purchase(), { requestDate: o.date, confirmed: true, confirmDate: o.date, bought: true, purchaseDate: date, invoice: fCode(o.id), workshopId: wid, itemId: it.id, itemName: item.name, unit: item.unit, qty, price: r2(landed * 1000) / 1000, currency: o.currency, payType: 'Nagt', paid: null,
      buyerId: o.responsibleId, projectId: project ? project.id : null, destWorkshopId: project ? null : wid, warehouseQty: project ? 0 : null, note: `Daşary ýurt ${fCode(o.id)}`, createdById: req.user.id, foreignOrderId: o.id }));
    await this.allocs.save(Object.assign(new ForeignAllocation(), { orderId: o.id, itemId: item.id, date, qty, workshopId: wid, projectId: project ? project.id : null, purchaseId: p.id, note: b.note || null }));
    const left = its.reduce((s, i) => s + i.qty, 0) - ((await this.allocs.findBy({ orderId: o.id })).reduce((s, a) => s + a.qty, 0));
    if (left <= 1e-9 && o.status !== 'Paýlandy') { o.status = 'Paýlandy'; await this.orders.save(o); }
    return { ok: true };
  }
  @Delete(':id/allocations/:aid') async unallocate(@Param('id') id: string, @Param('aid') aid: string) {
    const a = await this.allocs.findOneBy({ id: +aid, orderId: +id }); if (!a) throw new NotFoundException();
    if (a.purchaseId) await this.pr.delete(a.purchaseId); await this.allocs.delete(a.id);
    const o = await this.orders.findOneBy({ id: +id }); if (o?.status === 'Paýlandy') { o.status = 'Geldi'; await this.orders.save(o); }
    return { ok: true };
  }
}

@Controller('expenses')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ExpensesController {
  constructor(@InjectRepository(Expense) private repo: Repository<Expense>) {}
  private clean(b: any) {
    const o: any = {}; for (const k of ['date', 'forMonth', 'workshopId', 'kind', 'category', 'title', 'amount', 'currency', 'projectId', 'paidById', 'payAccount', 'note']) if (b[k] !== undefined) o[k] = b[k] === '' ? null : b[k];
    for (const k of ['workshopId', 'amount', 'projectId', 'paidById']) if (o[k] != null) o[k] = +o[k];
    if (o.kind !== undefined && !['Goşmaça', 'Hyzmat', 'Nahar'].includes(o.kind)) throw new BadRequestException('Görnüşi: Goşmaça ýa-da Hyzmat');
    if (o.kind === 'Nahar') o.projectId = null;
    if (o.kind === 'Goşmaça') o.projectId = null;          // only services are charged to a project
    if (o.paidById == null) o.payAccount = 'Iş'; else if (o.payAccount !== 'Şahsy') o.payAccount = 'Iş';
    if (o.payAccount === null) o.payAccount = 'Iş';
    if (o.currency !== undefined && o.currency !== 'USD') o.currency = 'Manat';
    return o;
  }
  @Get() list() { return this.repo.find({ order: { date: 'DESC', id: 'DESC' } }); }
  @Post() create(@Body() b: any) {
    const o = this.clean({ kind: 'Goşmaça', currency: 'Manat', ...b });
    if (!o.workshopId) throw new BadRequestException('Seh saýlaň'); if (!(o.amount > 0)) throw new BadRequestException('Mukdary ýazyň'); if (!String(o.category || '').trim()) throw new BadRequestException('Çykdajynyň görnüşini ýazyň');
    return this.repo.save(this.repo.create({ date: new Date().toISOString().slice(0, 10), ...o }));
  }
  @Put(':id') async update(@Param('id') id: string, @Body() b: any) { await this.repo.update(+id, this.clean(b)); return this.repo.findOneBy({ id: +id }); }
  @Delete(':id') async remove(@Param('id') id: string) { await this.repo.delete(+id); return { ok: true }; }
}

/** Money put into the foreign kassa: several givers (people, workshops, head office), taken from the giver's own kassa, with an optional exchange rate. */
@Controller('foreign-cash')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ForeignCashController {
  constructor(@InjectRepository(ForeignCashIn) private repo: Repository<ForeignCashIn>, @InjectRepository(User) private users: Repository<User>, @InjectRepository(Workshop) private ws: Repository<Workshop>) {}

  @Get() async list() {
    const [rows, us, wsl] = await Promise.all([this.repo.find({ order: { date: 'DESC', id: 'DESC' } }), this.users.find(), this.ws.find()]);
    return rows.map(r => ({ ...r, giverName: r.giverType === 'person' ? us.find(u => u.id === r.giverUserId)?.fullName || '' : r.giverType === 'workshop' ? wsl.find(w => w.id === r.giverWorkshopId)?.name || '' : r.giver || '' }));
  }

  @Post() async create(@Body() b: any) {
    const lines: any[] = Array.isArray(b.lines) ? b.lines : [b]; if (!lines.length) throw new BadRequestException('Pul berijini ýazyň');
    const batch = 'B' + Date.now(); const out: ForeignCashIn[] = [];
    for (const l of lines) {
      const type = l.giverType === 'person' || l.giverType === 'workshop' ? l.giverType : 'other';
      const cur: 'Manat' | 'USD' = l.currency === 'Manat' ? 'Manat' : 'USD';           // currency of the foreign kassa
      const paidCur: 'Manat' | 'USD' = type === 'other' ? cur : l.paidCurrency === 'USD' ? 'USD' : 'Manat';
      const paid = +(type === 'other' ? l.amount ?? l.paidAmount : l.paidAmount); if (!(paid > 0)) throw new BadRequestException('Mukdary ýazyň');
      let rate: number | null = null, credited = paid;
      if (paidCur !== cur) {
        rate = +l.rate; if (!(rate > 0)) throw new BadRequestException('Walýuta tapawutly: kursy (1 USD = ... Manat) ýazyň');
        credited = r2(paidCur === 'Manat' ? paid / rate : paid * rate);
      }
      if (type === 'person' && !l.giverId) throw new BadRequestException('Pul berýän adamy saýlaň'); if (type === 'workshop' && !l.giverId) throw new BadRequestException('Pul berýän sehi saýlaň');
      out.push(this.repo.create({ date: b.date || today(), amount: credited, currency: cur, giver: type === 'other' ? String(l.giver || '').trim() || null : null, note: b.note || l.note || null, giverType: type,
        giverUserId: type === 'person' ? +l.giverId : null, giverWorkshopId: type === 'workshop' ? +l.giverId : null, giverAccount: type === 'person' && l.account === 'Şahsy' ? 'Şahsy' : 'Iş',
        paidAmount: type === 'other' ? null : paid, paidCurrency: type === 'other' ? null : paidCur, rate, batch } as any) as any);
    }
    await this.repo.save(out); return { ok: true, count: out.length };
  }
  @Delete(':id') async remove(@Param('id') id: string) { await this.repo.delete(+id); return { ok: true }; }
}
