import { canDo } from './access';
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, Post, Put, Req, Res, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { JwtAuthGuard, RolesGuard } from './auth/auth';
import { AppRole, Item, MealProduct, Order, OrderItem, Project, Purchase, Receipt, ReceiptImage, Supplier, User, Workshop } from './entities';
import { extTotal, today, total, wtot } from './calc';
import { parsePerms } from './permissions';

export const orderCode = (id: number) => 'T-' + String(id).padStart(4, '0');
const UPLOAD_DIR = resolve(process.env.UPLOAD_DIR || 'uploads');
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
/** the file's first bytes must match the picture type it claims to be */
const isPicture = (b: Buffer, mime: string) => ({ 'image/jpeg': b.subarray(0, 3).toString('hex') === 'ffd8ff', 'image/png': b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', 'image/gif': /^GIF8[79]a/.test(b.subarray(0, 6).toString('latin1')), 'image/webp': b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' }[mime] || false);
const r2 = (n: number) => Math.round((n || 0) * 100) / 100;
const r3 = (n: number) => Math.round((n || 0) * 1000) / 1000;
const LINE_FIELDS = ['itemName', 'unit', 'qty', 'projectId', 'destWorkshopId', 'warehouseQty', 'note', 'mealProductId'];
const lineData = (b: any) => { const o: any = {}; for (const k of LINE_FIELDS) if (b && b[k] !== undefined) o[k] = b[k] === '' ? null : b[k]; if (o.qty !== undefined) o.qty = +o.qty; return o; };

/** Where an order stands, worked out from its lines. */
export function orderState(lines: { status: string; qty: number }[], boughtOf: (i: number) => number, idx = (l: any) => l.id) {
  const n = lines.length; let pending = 0, confirmed = 0, denied = 0, bought = 0, anyBought = false;
  for (const l of lines) {
    const b = boughtOf(idx(l)); if (b > 0) anyBought = true;
    if (l.status === 'denied') denied++; else if (l.status === 'pending') pending++; else if (b >= l.qty - 1e-9) bought++; else confirmed++;
  }
  const active = n - denied;
  const status = !n ? 'Garaşylýar' : denied === n ? 'Ret edildi' : pending > 0 ? 'Garaşylýar' : bought === active ? 'Satyn alyndy' : anyBought ? 'Satyn alynýar' : 'Tassyklandy';
  return { n, pending, confirmed, denied, bought, status };
}

@Controller('orders')
@UseGuards(JwtAuthGuard, RolesGuard)
export class OrdersController {
  constructor(
    @InjectRepository(Order) private orders: Repository<Order>, @InjectRepository(OrderItem) private lines: Repository<OrderItem>,
    @InjectRepository(Receipt) private receipts: Repository<Receipt>, @InjectRepository(ReceiptImage) private images: Repository<ReceiptImage>,
    @InjectRepository(Purchase) private purchases: Repository<Purchase>, @InjectRepository(Item) private items: Repository<Item>,
    @InjectRepository(User) private users: Repository<User>, @InjectRepository(Supplier) private sup: Repository<Supplier>,
    @InjectRepository(Workshop) private ws: Repository<Workshop>, @InjectRepository(Project) private prj: Repository<Project>, @InjectRepository(AppRole) private roles: Repository<AppRole>,
    @InjectRepository(MealProduct) private meals: Repository<MealProduct>,
  ) {}

  /** Boss-type users (permission "confirm" on orders) see every order; everybody else only their own. */
  private async seesAll(req: any) {
    return canDo(req.access, 'orders', 'confirm') || !!req.access?.scope;   // workshop users: every order of their workshops (the rows are already limited to them)
  }
  private async mine(id: number, req: any) {
    const o = await this.orders.findOneBy({ id }); if (!o) throw new NotFoundException('Talap tapylmady');
    const all = await this.seesAll(req);
    if (!all && o.createdById !== req.user.id) throw new ForbiddenException('Bu talap size degişli däl');
    return { o, all };
  }
  private boughtMap(ps: Purchase[]) { const m = new Map<number, number>(); for (const p of ps) if (p.orderItemId) m.set(p.orderItemId, (m.get(p.orderItemId) || 0) + p.qty); return m; }
  private sumBy(ps: Purchase[]) { const t = { Manat: 0, USD: 0 }; for (const p of ps) t[p.currency] += extTotal(p); return t; }

  @Get() async list(@Req() req: any) {
    const all = await this.seesAll(req);
    const os = (await this.orders.find({ order: { id: 'DESC' } })).filter(o => all || o.createdById === req.user.id);
    const ids = new Set(os.map(o => o.id));
    const [ls, ps, us, rs] = await Promise.all([this.lines.find(), this.purchases.find({ where: { bought: true } }), this.users.find(), this.receipts.find()]);
    const name = new Map(us.map(u => [u.id, u.fullName]));
    return os.map(o => {
      const mine = ls.filter(l => l.orderId === o.id); const op = ps.filter(p => p.orderId === o.id); const b = this.boughtMap(op);
      const st = orderState(mine, i => b.get(i) || 0);
      return { id: o.id, code: orderCode(o.id), date: o.date, workshopId: o.workshopId, createdById: o.createdById, person: name.get(o.createdById) || '', note: o.note,
        items: st.n, pending: st.pending, confirmed: st.confirmed, denied: st.denied, bought: st.bought, status: st.status, receipts: rs.filter(r => r.orderId === o.id).length, spent: this.sumBy(op),
        names: mine.slice(0, 3).map(l => l.itemName).join(', ') + (mine.length > 3 ? '...' : '') };
    }).filter(x => ids.has(x.id));
  }

  /** The order's own page. */
  @Get(':id') async one(@Param('id') id: string, @Req() req: any) {
    const { o, all } = await this.mine(+id, req);
    const [ls, ps, rs, imgs, us, sups, ws, prjs] = await Promise.all([this.lines.find({ where: { orderId: o.id }, order: { id: 'ASC' } }), this.purchases.find({ where: { orderId: o.id } }), this.receipts.find({ where: { orderId: o.id }, order: { id: 'ASC' } }), this.images.find({ where: { orderId: o.id } }), this.users.find(), this.sup.find(), this.ws.find(), this.prj.find()]);
    const codes = new Map<number, string>(); for (const i of await this.items.find()) codes.set(i.id, 'H-' + String(i.id).padStart(4, '0'));
    const b = this.boughtMap(ps); const st = orderState(ls, i => b.get(i) || 0);
    const un = new Map(us.map(u => [u.id, u.fullName]));
    const lines = ls.map(l => { const bq = b.get(l.id) || 0; return { ...l, boughtQty: bq, remaining: Math.max(0, r3(l.qty - bq)), decidedBy: un.get(l.decidedById) || null, state: l.status === 'denied' ? 'Ret edildi' : l.status === 'pending' ? 'Garaşylýar' : bq >= l.qty - 1e-9 ? 'Satyn alyndy' : bq > 0 ? 'Bölekleýin' : 'Tassyklandy' }; });
    return {
      order: { id: o.id, code: orderCode(o.id), date: o.date, workshopId: o.workshopId, workshopName: ws.find(w => w.id === o.workshopId)?.name || '', createdById: o.createdById, person: un.get(o.createdById) || '', note: o.note, status: st.status, counts: st },
      canDecide: all, isOwner: o.createdById === req.user.id,
      lines, spent: this.sumBy(ps),
      receipts: rs.map(r => { const rp = ps.filter(p => p.receiptId === r.id); return { ...r, supplierName: sups.find(s => s.id === r.supplierId)?.name || '', buyerName: un.get(r.buyerId) || '', total: r2(rp.reduce((s, p) => s + total(p), 0)), images: imgs.filter(i => i.receiptId === r.id),
        lines: rp.map(p => ({ id: p.id, orderItemId: p.orderItemId, itemName: p.itemName, unit: p.unit, qty: p.qty, price: p.price, total: total(p), itemCode: p.itemId ? codes.get(p.itemId) : null, projectName: prjs.find(x => x.id === p.projectId)?.name || '', destWorkshopName: ws.find(w => w.id === p.destWorkshopId)?.name || '', warehouseQty: wtot(p), meal: !!p.mealProductId })) }; }),
    };
  }

  private async cleanLines(items: any[]) {
    if (!Array.isArray(items) || !items.length) throw new BadRequestException('Iň bolmanda bir haryt ýazyň');
    const out = items.map((x, i) => { const d = lineData(x); if (!d.itemName || !String(d.itemName).trim()) throw new BadRequestException(`${i + 1}-nji setirde harydyň ady ýok`); if (!(d.qty > 0)) throw new BadRequestException(`${i + 1}-nji setirde mukdar ýok`); d.itemName = String(d.itemName).trim(); return d; });
    // canteen food ("Nahar ammary"): linked to a meal product (found by name or created), never to a project / workshop warehouse
    const mps = await this.meals.find();
    for (let i = 0; i < out.length; i++) {
      const d = out[i], x = items[i];
      if (!d.mealProductId && !x.meal) { d.mealProductId = null; continue; }
      let mp = d.mealProductId ? mps.find(m => m.id === +d.mealProductId) : mps.find(m => m.name.toLowerCase() === d.itemName.toLowerCase());
      if (!mp) { mp = await this.meals.save(this.meals.create({ name: d.itemName, unit: d.unit || 'kg' })); mps.push(mp); }
      Object.assign(d, { mealProductId: mp.id, projectId: null, destWorkshopId: null, warehouseQty: null, unit: d.unit || mp.unit });
    }
    return out;
  }

  @Post() async create(@Body() b: any, @Req() req: any) {
    const all = await this.seesAll(req);
    if (!b.workshopId) throw new BadRequestException('Seh saýlaň');
    const items = await this.cleanLines(b.items);
    const o = await this.orders.save(Object.assign(new Order(), { workshopId: +b.workshopId, createdById: all && b.createdById ? +b.createdById : req.user.id, date: all && b.date ? b.date : today(), note: b.note || null }));
    const saved = await this.lines.save(items.map(d => Object.assign(new OrderItem(), { status: 'pending', ...d, orderId: o.id })));
    return { id: o.id, code: orderCode(o.id), lineIds: saved.map(l => l.id) };
  }

  /** Edit the header and the lines. The writer may change only lines that are still waiting; boss/admin may change all (not below what is already bought). */
  @Put(':id') async update(@Param('id') id: string, @Body() b: any, @Req() req: any) {
    const { o, all } = await this.mine(+id, req);
    if (b.workshopId) o.workshopId = +b.workshopId;
    if (b.note !== undefined) o.note = b.note || null;
    await this.orders.save(o);
    if (Array.isArray(b.items)) {
      const items = await this.cleanLines(b.items); const cur = await this.lines.find({ where: { orderId: o.id } });
      const bm = this.boughtMap(await this.purchases.find({ where: { orderId: o.id } })); const keep = new Set<number>();
      for (let i = 0; i < b.items.length; i++) {
        const lid = +b.items[i].id; const old = cur.find(l => l.id === lid);
        if (old) {
          keep.add(old.id);
          if (old.status !== 'pending' && !all) continue;
          if (items[i].qty < (bm.get(old.id) || 0)) throw new BadRequestException(`${old.itemName}: ${bm.get(old.id)} eýýäm satyn alyndy, azaldyp bolmaýar`);
          await this.lines.save(Object.assign(old, items[i]));
        } else await this.lines.save(Object.assign(new OrderItem(), { status: 'pending', ...items[i], orderId: o.id }));
      }
      for (const l of cur) if (!keep.has(l.id)) {
        if (l.status !== 'pending' && !all) continue;
        if ((bm.get(l.id) || 0) > 0) throw new BadRequestException(`${l.itemName}: satyn alnan, pozup bolmaýar`);
        await this.lines.delete(l.id);
      }
    }
    return { ok: true };
  }

  @Delete(':id') async remove(@Param('id') id: string, @Req() req: any) {
    await this.mine(+id, req);
    const rs = await this.receipts.find({ where: { orderId: +id } });
    for (const r of rs) await this.dropReceipt(r.id);
    await this.lines.delete({ orderId: +id } as any); await this.orders.delete(+id);
    return { ok: true };
  }

  // ---- decisions (boss) ----
  @Post(':id/confirm') async confirmAll(@Param('id') id: string, @Body() b: any, @Req() req: any) {
    const { o } = await this.mine(+id, req);
    const ls = (await this.lines.find({ where: { orderId: o.id } })).filter(l => l.status === 'pending');
    for (const l of ls) Object.assign(l, { status: 'confirmed', decidedById: req.user.id, decidedDate: b?.date || today(), denyReason: null });
    await this.lines.save(ls); return { ok: true, changed: ls.length };
  }
  @Post(':id/deny') async denyAll(@Param('id') id: string, @Body() b: any, @Req() req: any) {
    const { o } = await this.mine(+id, req);
    const ls = (await this.lines.find({ where: { orderId: o.id } })).filter(l => l.status === 'pending');
    for (const l of ls) Object.assign(l, { status: 'denied', decidedById: req.user.id, decidedDate: b?.date || today(), denyReason: b?.reason || null });
    await this.lines.save(ls); return { ok: true, changed: ls.length };
  }
  /** One line: status = confirmed | denied | pending (back to waiting). */
  @Post('items/:itemId/decision') async decide(@Param('itemId') itemId: string, @Body() b: any, @Req() req: any) {
    const l = await this.lines.findOneBy({ id: +itemId }); if (!l) throw new NotFoundException();
    await this.mine(l.orderId, req);
    if (!['confirmed', 'denied', 'pending'].includes(b.status)) throw new BadRequestException('Ýagdaý ýalňyş');
    const bought = (await this.purchases.find({ where: { orderItemId: l.id } })).reduce((s, p) => s + p.qty, 0);
    if (bought > 0 && b.status !== 'confirmed') throw new BadRequestException('Bu haryt eýýäm satyn alyndy');
    Object.assign(l, { status: b.status, decidedById: b.status === 'pending' ? null : req.user.id, decidedDate: b.status === 'pending' ? null : b.date || today(), denyReason: b.status === 'denied' ? b.reason || null : null });
    await this.lines.save(l); return { ok: true };
  }

  // ---- receipts: what was really bought, from which supplier ----
  @Post(':id/receipts') async addReceipt(@Param('id') id: string, @Body() b: any, @Req() req: any) {
    const { o } = await this.mine(+id, req);
    const cur = (b.currency === 'USD' ? 'USD' : 'Manat') as 'Manat' | 'USD';
    const rl: any[] = Array.isArray(b.lines) ? b.lines.filter((x: any) => +x.qty > 0) : [];
    if (!rl.length) throw new BadRequestException('Satyn alnan harytlary saýlaň');
    const ls = await this.lines.find({ where: { orderId: o.id } }); const bm = this.boughtMap(await this.purchases.find({ where: { orderId: o.id } }));
    const seen = new Set<number>(); const rows: { item: OrderItem; d: any }[] = [];
    for (const x of rl) {
      const item = ls.find(l => l.id === +x.orderItemId); if (!item) throw new BadRequestException('Haryt bu talapda ýok');
      if (seen.has(item.id)) throw new BadRequestException(`${item.itemName}: bir sapar ýazyň`); seen.add(item.id);
      if (item.status !== 'confirmed') throw new BadRequestException(`${item.itemName}: boss tassyklamady`);
      const left = item.qty - (bm.get(item.id) || 0);
      if (+x.qty > left + 1e-9) throw new BadRequestException(`${item.itemName}: iň köp ${r3(left)} galdy`);
      if (!(+x.price >= 0) || x.price === '' || x.price === null || x.price === undefined) throw new BadRequestException(`${item.itemName}: bahasyny ýazyň`);
      rows.push({ item, d: x });
    }
    const payType = b.payType === 'Ýazgy' ? 'Ýazgy' : 'Nagt';
    const date = b.date || today();
    const rec = await this.receipts.save(Object.assign(new Receipt(), { orderId: o.id, supplierId: b.supplierId ? +b.supplierId : null, invoiceNo: b.invoiceNo || null, date, currency: cur, payType, paid: payType === 'Nagt' ? null : +b.paid || 0, buyerId: b.buyerId ? +b.buyerId : o.createdById, payAccount: b.payAccount === 'Şahsy' ? 'Şahsy' : 'Iş', note: b.note || null }));
    const made: { orderItemId: number; itemId: number | null }[] = [];
    const sumAll = rows.reduce((s, r) => s + (+r.d.qty) * (+r.d.price), 0); let paidLeft = rec.paid || 0; let k = 0;
    for (const { item, d } of rows) {
      k++; const qty = +d.qty, price = +d.price, lt = qty * price;
      const dest = d.destWorkshopId !== undefined ? (d.destWorkshopId ? +d.destWorkshopId : null) : item.destWorkshopId;
      const proj = d.projectId !== undefined ? (d.projectId ? +d.projectId : null) : item.projectId;
      const wq = d.warehouseQty !== undefined && d.warehouseQty !== '' && d.warehouseQty !== null ? +d.warehouseQty : item.warehouseQty != null ? r3((item.warehouseQty * qty) / item.qty) : null;
      let paid: number | null = null;
      if (payType !== 'Nagt') { paid = k === rows.length ? r2(paidLeft) : r2(sumAll > 0 ? (rec.paid || 0) * lt / sumAll : 0); paidLeft -= paid; }
      const p = Object.assign(new Purchase(), { requestDate: o.date, confirmed: true, confirmDate: item.decidedDate || o.date, bought: true, purchaseDate: date, invoice: rec.invoiceNo, workshopId: o.workshopId, supplierId: rec.supplierId,
        itemName: item.itemName, unit: item.unit, qty, price, currency: cur, payType, paid, buyerId: rec.buyerId, payAccount: rec.payAccount, projectId: proj, destWorkshopId: dest, warehouseQty: wq, note: item.note, createdById: req.user.id, orderId: o.id, orderItemId: item.id, receiptId: rec.id });
      if (item.mealProductId) Object.assign(p, { mealProductId: item.mealProductId, projectId: null, destWorkshopId: null, warehouseQty: null });   // to the Nahar stock
      else if (wtot(p) > 0) {
        let it = await this.items.findOneBy({ name: p.itemName, currency: p.currency });
        if (!it) it = await this.items.save(this.items.create({ name: p.itemName, unit: p.unit, currency: p.currency }));
        p.itemId = it.id;
      }
      if ((p.warehouseQty || 0) > qty + 1e-9) throw new BadRequestException(`${item.itemName}: ammara mukdar köp`);
      await this.purchases.save(p); made.push({ orderItemId: item.id, itemId: p.itemId || null });
    }
    return { id: rec.id, items: made };
  }

  private async dropReceipt(rid: number) {
    for (const im of await this.images.find({ where: { receiptId: rid } })) { try { unlinkSync(join(UPLOAD_DIR, im.filename)); } catch {} }
    await this.images.delete({ receiptId: rid } as any); await this.purchases.delete({ receiptId: rid } as any); await this.receipts.delete(rid);
  }
  @Delete('receipts/:rid') async removeReceipt(@Param('rid') rid: string, @Req() req: any) {
    const r = await this.receipts.findOneBy({ id: +rid }); if (!r) throw new NotFoundException();
    await this.mine(r.orderId, req); await this.dropReceipt(+rid); return { ok: true }; }

  // ---- invoice photos ----
  @Post('receipts/:rid/images') async addImage(@Param('rid') rid: string, @Body() b: any, @Req() req: any) {
    const r = await this.receipts.findOneBy({ id: +rid }); if (!r) throw new NotFoundException();
    await this.mine(r.orderId, req);
    const m = /^data:([\w/+.-]+);base64,(.*)$/s.exec(String(b.data || '')); const mime = m ? m[1] : b.mime; const raw = m ? m[2] : b.data;
    const ext = EXT[mime]; if (!ext) throw new BadRequestException('Diňe surat (JPG, PNG, WEBP) ýükläp bolýar');
    const buf = Buffer.from(String(raw || ''), 'base64'); if (!buf.length) throw new BadRequestException('Faýl boş');
    if (buf.length > 10 * 1024 * 1024) throw new BadRequestException('Surat 10 MB-dan uly');
    if (!isPicture(buf, mime)) throw new BadRequestException('Bu faýl surat däl');
    if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });
    const filename = randomBytes(12).toString('hex') + '.' + ext; writeFileSync(join(UPLOAD_DIR, filename), buf);
    return this.images.save(Object.assign(new ReceiptImage(), { receiptId: r.id, orderId: r.orderId, filename, originalName: String(b.name || '').slice(0, 120) || null, mime, size: buf.length, uploadedAt: new Date().toISOString(), uploadedById: req.user.id }));
  }
  @Post('images/:imgId/remove') async removeImage(@Param('imgId') imgId: string, @Req() req: any) {
    const im = await this.images.findOneBy({ id: +imgId }); if (!im) return { ok: true };
    await this.mine(im.orderId, req);
    try { unlinkSync(join(UPLOAD_DIR, im.filename)); } catch {}
    await this.images.delete(im.id); return { ok: true };
  }
  @Get('files/:name') async file(@Param('name') name: string, @Res() res: any, @Req() req: any) {
    const im = await this.images.findOneBy({ filename: name }); if (!im) throw new NotFoundException();
    await this.mine(im.orderId, req);
    res.set('Cache-Control', 'private, max-age=86400'); res.type(im.mime || 'image/jpeg');
    return res.sendFile(join(UPLOAD_DIR, im.filename));
  }
}
