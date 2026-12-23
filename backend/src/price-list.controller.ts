import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard, RolesGuard } from './auth/auth';
import { PriceItem, User, Workshop } from './entities';
import { canDo } from './access';

const UNITS = ['m²', 'sany', 'komplekt', 'm', 'kg', 't', 'm³', 'pogon m'];
const r2 = (n: number) => Math.round((n || 0) * 100) / 100;
const num = (v: any) => (v === '' || v === null || v === undefined || isNaN(+v) ? null : +v);
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
/** fields whose change needs a new approval */
const NORM = ['name', 'unit', 'price', 'currency', 'setName', 'setQty', 'laborHours', 'workers', 'laborRate', 'materials', 'otherCost', 'fxRate'];

/** cost of one set (Manat) and the profit at the price */
export function calc(x: Partial<PriceItem>) {
  const mats = (x.materials || []).map(m => ({ ...m, total: r2((+m.qty || 0) * (+m.price || 0)) }));
  const material = r2(mats.reduce((t, m) => t + m.total, 0));
  const labor = r2((x.laborHours || 0) * (x.laborRate || 0));
  const cost = r2(material + labor + (x.otherCost || 0));
  const fx = x.fxRate || 18.5; const usd = x.currency === 'USD';
  const setPrice = r2((x.price || 0) * (x.setQty || 0));                     // in the price's currency
  const setPriceManat = r2(usd ? setPrice * fx : setPrice);
  const profitManat = r2(setPriceManat - cost);
  return { mats, material, labor, cost, costPerUnit: x.setQty ? r2(cost / x.setQty) : 0, costInCur: r2(usd ? cost / fx : cost), setPrice, setPriceManat,
    profit: r2(usd ? profitManat / fx : profitManat), profitManat, margin: setPriceManat ? Math.round((profitManat / setPriceManat) * 1000) / 10 : 0,
    hoursPerUnit: x.setQty ? r2((x.laborHours || 0) / x.setQty) : 0 };
}

/**
 * Standart bahalar: every workshop's price list. Workshop people write and change items; the executives
 * ("confirm" right) approve or send back. A changed approved item waits for approval again; until then the
 * last approved price stays valid. Sale prices and profit are hidden from users without "Ylalaşyk bahalary".
 */
@Controller('price-list')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PriceListController {
  constructor(@InjectRepository(PriceItem) private repo: Repository<PriceItem>, @InjectRepository(User) private users: Repository<User>, @InjectRepository(Workshop) private ws: Repository<Workshop>) {}

  private async view(rows: PriceItem[], req: any) {
    const us = await this.users.find(); const name = (id?: number) => us.find(u => u.id === id)?.fullName || '';
    const prices = canDo(req.access, 'contract-prices', 'view');
    return rows.map(x => {
      const c = calc(x); const ap = x.approved ? { ...x.approved, ...calc(x.approved) } : null;
      const o: any = { ...x, ...c, approved: ap, approvedByName: name(x.approvedById), createdByName: name(x.createdById),
        history: (x.history || []).map(h => ({ ...h, byName: name(h.by) })), changed: x.status === 'pending' && !!x.approved };
      if (!prices) {   // cost and norms only
        for (const k of ['price', 'setPrice', 'setPriceManat', 'profit', 'profitManat', 'margin']) delete o[k];
        if (o.approved) for (const k of ['price', 'setPrice', 'setPriceManat', 'profit', 'profitManat', 'margin']) delete o.approved[k];
        o.history = o.history.map(({ price, ...h }: any) => h);
      }
      return o;
    });
  }
  private clean(b: any) {
    const o: any = {};
    for (const k of ['name', 'code', 'category', 'setName', 'otherNote', 'note']) if (b[k] !== undefined) o[k] = String(b[k] ?? '').trim() || null;
    if (b.unit !== undefined) o.unit = UNITS.includes(b.unit) ? b.unit : String(b.unit || 'm²');
    if (b.currency !== undefined) o.currency = b.currency === 'Manat' ? 'Manat' : 'USD';
    for (const k of ['price', 'setQty', 'laborHours', 'workers', 'laborRate', 'otherCost', 'fxRate']) if (b[k] !== undefined) o[k] = num(b[k]);
    if (b.materials !== undefined) o.materials = (Array.isArray(b.materials) ? b.materials : []).filter((m: any) => String(m.name || '').trim() && +m.qty > 0)
      .map((m: any) => ({ name: String(m.name).trim(), unit: String(m.unit || '').trim(), qty: +m.qty, price: +m.price || 0 }));
    if (o.name === null) throw new BadRequestException('Harydyň adyny ýazyň');
    for (const k of ['price', 'setQty']) if (o[k] !== undefined && !(o[k] > 0)) throw new BadRequestException(k === 'price' ? 'Bahany ýazyň' : '1 komplektde näçe birlik bardygyny ýazyň');
    return o;
  }
  private log(x: PriceItem, by: number, action: string, note?: string) { x.history = [...(x.history || []), { at: now(), by, action, price: x.price, ...(note ? { note } : {}) }]; }

  @Get() async list(@Req() req: any, @Query('workshopId') w?: string) {
    const rows = await this.repo.find({ order: { workshopId: 'ASC', category: 'ASC', name: 'ASC' } });
    return this.view(w ? rows.filter(x => x.workshopId === +w) : rows, req);
  }
  @Post() async create(@Req() req: any, @Body() b: any) {
    if (!+b.workshopId || !(await this.ws.findOneBy({ id: +b.workshopId }))) throw new BadRequestException('Seh saýlaň');
    const o = this.clean({ unit: 'm²', currency: 'USD', setName: '1 komplekt', setQty: 1, fxRate: 18.5, ...b });
    if (!o.name || !o.price) throw new BadRequestException('Ady we bahasy gerek');
    const x = this.repo.create(<Partial<PriceItem>>{ ...o, workshopId: +b.workshopId, status: b.submit ? 'pending' : 'draft', createdById: req.user.id, updatedAt: now() });
    this.log(x, req.user.id, b.submit ? 'Tassyklamaga iberildi' : 'Döredildi');
    return (await this.view([await this.repo.save(x)], req))[0];
  }
  @Put(':id') async update(@Req() req: any, @Param('id') id: string, @Body() b: any) {
    const x = await this.repo.findOneBy({ id: +id }); if (!x) throw new NotFoundException();
    const o = this.clean(b); const before = JSON.stringify(NORM.map(k => (x as any)[k]));
    Object.assign(x, o); x.updatedAt = now();
    const changed = before !== JSON.stringify(NORM.map(k => (x as any)[k]));
    if (changed && (x.status === 'approved' || x.status === 'rejected')) x.status = 'pending';   // a new approval is needed
    if (b.submit && x.status !== 'approved') x.status = 'pending';
    if (changed || b.submit) this.log(x, req.user.id, changed ? (x.status === 'pending' ? 'Üýtgedildi, tassyklamaga garaşýar' : 'Üýtgedildi') : 'Tassyklamaga iberildi');
    return (await this.view([await this.repo.save(x)], req))[0];
  }
  @Post(':id/submit') async submit(@Req() req: any, @Param('id') id: string) {
    const x = await this.repo.findOneBy({ id: +id }); if (!x) throw new NotFoundException();
    if (x.status === 'approved') throw new BadRequestException('Eýýäm tassyklanan');
    x.status = 'pending'; this.log(x, req.user.id, 'Tassyklamaga iberildi'); return (await this.view([await this.repo.save(x)], req))[0];
  }
  /** executives: the price and norms become the valid standard */
  @Post(':id/approve') async approve(@Req() req: any, @Param('id') id: string, @Body() b: any) {
    const x = await this.repo.findOneBy({ id: +id }); if (!x) throw new NotFoundException();
    x.status = 'approved'; x.approvedAt = now(); x.approvedById = req.user.id;
    x.approved = Object.fromEntries(NORM.map(k => [k, (x as any)[k]]));
    this.log(x, req.user.id, 'Tassyklandy', b?.note); return (await this.view([await this.repo.save(x)], req))[0];
  }
  @Post(':id/reject') async reject(@Req() req: any, @Param('id') id: string, @Body() b: any) {
    const x = await this.repo.findOneBy({ id: +id }); if (!x) throw new NotFoundException();
    if (!String(b?.note || '').trim()) throw new BadRequestException('Sebäbini ýazyň');
    x.status = x.approved ? 'approved' : 'rejected';   // a refused change: the last approved version stays valid
    if (x.approved) Object.assign(x, x.approved);
    this.log(x, req.user.id, x.approved ? 'Üýtgetme ret edildi (öňki tassyklanan galdy)' : 'Ret edildi', b.note); return (await this.view([await this.repo.save(x)], req))[0];
  }
  @Delete(':id') async remove(@Param('id') id: string) { await this.repo.delete(+id); return { ok: true }; }
}
