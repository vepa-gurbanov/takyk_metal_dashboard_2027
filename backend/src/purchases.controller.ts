import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard, RolesGuard } from './auth/auth';
import { Item, Purchase, StockIssue } from './entities';
import { StockService, debt, projectCost, spent, statusOf, today, total, wtot } from './calc';

const EDITABLE = ['workshopId', 'supplierId', 'invoice', 'itemName', 'unit', 'qty', 'price', 'currency', 'payType', 'paid', 'buyerId', 'projectId', 'destWorkshopId', 'warehouseQty', 'note', 'purchaseDate', 'requestDate'];
const pick = (b: any) => { const o: any = {}; for (const k of EDITABLE) if (b && b[k] !== undefined) o[k] = b[k] === '' ? null : b[k]; return o; };

@Controller('purchases')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PurchasesController {
  constructor(@InjectRepository(Purchase) private repo: Repository<Purchase>, @InjectRepository(Item) private items: Repository<Item>, private stock: StockService) {}

  private view(p: Purchase, codes: Map<number, string>) {
    return { ...p, orderCode: p.orderId ? 'T-' + String(p.orderId).padStart(4, '0') : null, itemCode: p.itemId ? codes.get(p.itemId) : null, total: total(p), spent: spent(p), debt: debt(p), projectCost: p.bought ? projectCost(p) : null, warehouseQty2: wtot(p), status: statusOf(p) };
  }
  private async codes() { const m = new Map<number, string>(); for (const i of await this.items.find()) m.set(i.id, 'H-' + String(i.id).padStart(4, '0')); return m; }

  @Get() async list(@Req() req: any) {
    const c = await this.codes(); const sc: number[] | null = req.access?.scope || null;   // workshop users: only their workshops' purchases (not other workshops buying from them)
    return (await this.repo.find({ where: { bought: true }, order: { id: 'DESC' } })).filter(p => !sc || sc.includes(p.workshopId)).map(p => this.view(p, c));
  }

  /** New request. If itemId + sourceWorkshopId are given it is an internal transfer from another workshop's warehouse (auto-confirmed and booked). */
  @Post() async create(@Body() b: any, @Req() req: any) {
    const d = pick(b);
    if (!d.workshopId) throw new BadRequestException('Seh saýlaň');
    if (!(d.qty > 0)) throw new BadRequestException('Mukdary ýazyň');
    const p: Purchase = Object.assign(new Purchase(), { requestDate: today(), confirmed: false, bought: false, createdById: req.user.id, payType: 'Nagt', ...d });
    if (b.itemId && b.sourceWorkshopId) {
      const item = await this.items.findOneBy({ id: +b.itemId });
      if (!item) throw new BadRequestException('Kod ýalňyş');
      if (+b.sourceWorkshopId === +d.workshopId) throw new BadRequestException('Özüňizden alyp bolmaýar');
      const snap = await this.stock.snapshot();
      if (snap.get(item.id, +b.sourceWorkshopId) < d.qty) throw new BadRequestException('Ammarda ýeterlik däl');
      Object.assign(p, { itemId: item.id, sourceWorkshopId: +b.sourceWorkshopId, itemName: item.name, unit: item.unit, currency: item.currency, price: snap.avg(item.id), confirmed: true, confirmDate: d.purchaseDate || d.requestDate || today(), bought: true, purchaseDate: d.purchaseDate || d.requestDate || today() });
    } else throw new BadRequestException('Täze satyn alyş talap (sargyt) arkaly ýazylýar: Talaplar sahypasy');
    return this.view(await this.repo.save(p), await this.codes());
  }

  @Put(':id') async update(@Param('id') id: string, @Body() b: any) {
    const p = await this.repo.findOneBy({ id: +id }); if (!p) throw new NotFoundException();
    const d = pick(b);
    if (p.sourceWorkshopId) { delete d.itemName; delete d.price; delete d.currency; delete d.unit; }
    return this.view(await this.repo.save(Object.assign(p, d)), await this.codes());
  }

  @Delete(':id')
  async remove(@Param('id') id: string) { await this.repo.delete(+id); return { ok: true }; }
}

@Controller('issues')
@UseGuards(JwtAuthGuard, RolesGuard)
export class IssuesController {
  constructor(@InjectRepository(StockIssue) private repo: Repository<StockIssue>, @InjectRepository(Item) private items: Repository<Item>, private stock: StockService) {}
  @Get() async list() { const m = new Map<number, Item>(); for (const i of await this.items.find()) m.set(i.id, i); return (await this.repo.find({ order: { id: 'DESC' } })).map(s => ({ ...s, itemCode: 'H-' + String(s.itemId).padStart(4, '0'), itemName: m.get(s.itemId)?.name, unit: m.get(s.itemId)?.unit, total: s.qty * s.unitCost })); }
  /** Give goods from a workshop's warehouse to a project OR to another workshop (then it lands in that workshop's warehouse). */
  @Post() async create(@Body() b: any) {
    const item = await this.items.findOneBy({ id: +b.itemId }); if (!item) throw new BadRequestException('Kod ýalňyş');
    if (!b.workshopId) throw new BadRequestException('Berýän sehi saýlaň');
    if (!!b.projectId === !!b.toWorkshopId) throw new BadRequestException('Proýekti ýa-da sehi saýlaň (diňe birini)');
    if (+b.toWorkshopId === +b.workshopId) throw new BadRequestException('Öz sehiňize berip bolmaýar');
    if (!(+b.qty > 0)) throw new BadRequestException('Mukdary ýazyň');
    const snap = await this.stock.snapshot();
    if (snap.get(item.id, +b.workshopId) < +b.qty) throw new BadRequestException('Ammarda ýeterlik däl');
    return this.repo.save(this.repo.create({ date: b.date || today(), workshopId: +b.workshopId, itemId: item.id, qty: +b.qty, projectId: b.projectId ? +b.projectId : null, toWorkshopId: b.toWorkshopId ? +b.toWorkshopId : null, unitCost: snap.avg(item.id), currency: item.currency, receiver: b.receiver || null, note: b.note || null }));
  }
  @Delete(':id') async remove(@Param('id') id: string) { await this.repo.delete(+id); return { ok: true }; }
}
