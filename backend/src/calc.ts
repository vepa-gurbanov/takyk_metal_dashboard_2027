import { als } from './access';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Purchase, StockIssue } from './entities';

export const today = () => new Date().toISOString().slice(0, 10);
export const isPull = (p: Purchase) => !!p.sourceWorkshopId;
export const destW = (p: Purchase) => p.destWorkshopId || p.workshopId;
/** quantity that lands in a warehouse (all of it if a workshop is the destination) */
export const wtot = (p: Purchase) => (p.destWorkshopId ? p.qty : p.warehouseQty || 0);
export const total = (p: Purchase) => (p.qty || 0) * (p.price || 0);
export const projectCost = (p: Purchase) => (p.destWorkshopId ? 0 : ((p.qty || 0) - (p.warehouseQty || 0)) * (p.price || 0));
export const isCash = (p: Purchase) => (p.payType || '').toLowerCase() === 'nagt';
/** money really spent on an outside purchase (internal transfers settle through workshop payments) */
export const spent = (p: Purchase) => (!p.bought || isPull(p) || p.foreignOrderId ? 0 : isCash(p) ? total(p) : p.paid || 0);
export const debt = (p: Purchase) => (!p.bought || isPull(p) || isCash(p) ? 0 : total(p) - (p.paid || 0));
export const extTotal = (p: Purchase) => (p.bought && !isPull(p) ? total(p) : 0);
export const statusOf = (p: Purchase) => (p.bought ? (p.confirmed ? 'Alyndy' : 'TASDYKSYZ') : p.confirmed ? 'Tassyklandy' : 'Garaşylýar');

@Injectable()
export class StockService {
  constructor(@InjectRepository(Purchase) private pr: Repository<Purchase>, @InjectRepository(StockIssue) private ir: Repository<StockIssue>) {}
  /** stock per (item, workshop) and weighted average cost per item, from all movements */
  async snapshot() {
    // always from every workshop's movements (stock of a workshop also depends on other workshops' rows); callers show only their workshops
    const [ps, issues] = await als.exit(() => Promise.all([this.pr.find({ where: { bought: true } }), this.ir.find()]));
    const qty = new Map<string, number>();
    const add = (i: number, w: number, v: number) => { const k = i + '|' + w; qty.set(k, (qty.get(k) || 0) + v); };
    const cost = new Map<number, number>(), q = new Map<number, number>();
    for (const p of ps) {
      if (!p.itemId) continue;
      const wt = wtot(p);
      if (wt) add(p.itemId, destW(p), wt);
      if (isPull(p)) add(p.itemId, p.sourceWorkshopId, -p.qty);
      else if (wt > 0) { cost.set(p.itemId, (cost.get(p.itemId) || 0) + wt * p.price); q.set(p.itemId, (q.get(p.itemId) || 0) + wt); }
    }
    for (const s of issues) { add(s.itemId, s.workshopId, -s.qty); if (s.toWorkshopId) add(s.itemId, s.toWorkshopId, s.qty); }
    const avg = (i: number) => ((q.get(i) || 0) > 0 ? cost.get(i) / q.get(i) : 0);
    return { qty, avg, get: (i: number, w: number) => qty.get(i + '|' + w) || 0 };
  }
}
