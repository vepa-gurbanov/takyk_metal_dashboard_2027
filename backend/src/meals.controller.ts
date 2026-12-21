import { BadRequestException, Body, Controller, Delete, Get, Injectable, NotFoundException, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { JwtAuthGuard, RolesGuard } from './auth/auth';
import { Attendance, Employee, Expense, MealCount, MealDay, MealDish, MealMenu, MealProduct, MealSetting, MealUse, Purchase, Workshop } from './entities';
import { total } from './calc';
import { als } from './access';
import { eachDay, monthRange, pad2, r2, todayStr } from './payroll';

/**
 * Nahar (canteen). The head office ("Merkezi ofis") pays for the food; every other workshop owes it
 * (portions eaten x price of one portion) + (people working away x food money per day).
 * Portion price = (value of the food used that month, or the food bought that month) + other canteen expenses, / portions cooked;
 * or the estimate from the menu; or typed by hand.
 * Food is ordered through Talaplar (order lines with mealProductId); the purchases go to the Nahar stock, not to Harytlar.
 * Most dishes are chicken (Towuk); red meat (Et) and bone (Süňk) dishes come once a week, taking turns.
 */
export const PROTEINS = ['Towuk', 'Et', 'Süňk', 'Gök önüm'];
export const RED = ['Et', 'Süňk'];
export const SLOTS = ['Günortan', 'Agşam'] as const;
export const KINDS = ['Suwuk', 'Gurak'];
export const AWAY_CATEGORY = 'Ýoldaky nahar puly';          // food money given to people working away: not part of the portion price
const DEFAULT_AWAY_RATE = 30;
const ymOf = (d: string) => d.slice(0, 7);
const dayNo = (d: string) => Math.round(Date.parse(d + 'T00:00:00Z') / 86400000);
const weekday = (d: string) => ((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;   // 1 = Monday ... 7 = Sunday
const monday = (d: string) => new Date((dayNo(d) - weekday(d) + 1) * 86400000).toISOString().slice(0, 10);
const r3 = (n: number) => Math.round((n || 0) * 1000) / 1000;
const numOrNull = (v: any) => (v === '' || v === null || v === undefined || isNaN(+v) ? null : +v);

type Cell = { lunch: number; dinner: number; away: number; std: number; custom: boolean; note?: string | null };
type Day = { date: string; weekday: number; closed: boolean; closedNote?: string | null; rows: Record<number, Cell> };

@Injectable()
export class MealService {
  constructor(
    @InjectRepository(MealProduct) readonly products: Repository<MealProduct>, @InjectRepository(MealDish) readonly dishes: Repository<MealDish>,
    @InjectRepository(MealMenu) readonly menu: Repository<MealMenu>, @InjectRepository(MealCount) readonly counts: Repository<MealCount>,
    @InjectRepository(MealDay) readonly mdays: Repository<MealDay>, @InjectRepository(MealSetting) readonly set: Repository<MealSetting>,
    @InjectRepository(Workshop) readonly ws: Repository<Workshop>, @InjectRepository(Employee) readonly emps: Repository<Employee>,
    @InjectRepository(Attendance) readonly att: Repository<Attendance>, @InjectRepository(Expense) readonly exp: Repository<Expense>,
    @InjectRepository(MealUse) readonly uses: Repository<MealUse>, @InjectRepository(Purchase) readonly pur: Repository<Purchase>,
  ) {}

  async settings() { return Object.fromEntries((await this.set.find()).map(s => [s.key, s.value ?? ''])) as Record<string, string>; }
  async putSetting(key: string, value: any) {
    const v = value === null || value === undefined ? '' : String(value).trim();
    const old = await this.set.findOneBy({ key });
    if (!v) { if (old) await this.set.delete(old.id); return; }
    if (old) { old.value = v; await this.set.save(old); } else await this.set.save(this.set.create({ key, value: v }));
  }
  sponsorOf(ws: Workshop[], s: Record<string, string>) { return +s.sponsor || ws.find(w => /merkezi/i.test(w.name))?.id || ws[0]?.id || 0; }
  awayRate(s: Record<string, string>, ym: string) { return numOrNull(s['away:' + ym]) ?? numOrNull(s.awayRate) ?? DEFAULT_AWAY_RATE; }
  /** first day that is charged: set by hand, otherwise the first day with menu / counts / food expenses */
  async startDate(s: Record<string, string>) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(s.start || '')) return s.start;
    const [m, c, e] = await Promise.all([this.menu.find({ order: { date: 'ASC' }, take: 1 }), this.counts.find({ order: { date: 'ASC' }, take: 1 }), this.exp.find({ where: { kind: 'Nahar' }, order: { date: 'ASC' }, take: 1 })]);
    const ds = [m[0]?.date, c[0]?.date, e[0]?.date].filter(Boolean) as string[];
    return ds.length ? ds.sort()[0] : null;
  }

  /** head counts of every workshop for every day between from and to (stored rows, otherwise the standard count) */
  async grid(from: string, to: string, s?: Record<string, string>) {
    s = s || (await this.settings());
    const [ws, emps, atts, rows, mds] = await Promise.all([this.ws.find({ order: { id: 'ASC' } }), this.emps.find(), this.att.find({ where: { date: Between(from, to) } }), this.counts.find({ where: { date: Between(from, to) } }), this.mdays.find({ where: { date: Between(from, to) } })]);
    const absent = new Set(atts.filter(a => !(+(a.days ?? 1) > 0)).map(a => `${a.employeeId}|${a.date}`));
    const off = (s.offWeekdays || '').split(',').map(Number).filter(Boolean);
    const rowMap = new Map(rows.map(r => [`${r.date}|${r.workshopId}`, r])); const dayMap = new Map(mds.map(d => [d.date, d]));
    const present = (e: Employee, d: string) => (!e.startDate || e.startDate <= d) && (e.endDate ? e.endDate >= d : e.active !== false) && !absent.has(`${e.id}|${d}`);
    const std = (w: Workshop, d: string) => {
      const fixed = numOrNull(s!['std:' + w.id]); if (fixed !== null) return fixed;
      if (/gurlu/i.test(w.name)) return 0;                       // construction: 0 by default (they are usually on site)
      return emps.filter(e => e.workshopId === w.id && present(e, d)).length;
    };
    const days: Day[] = eachDay(from, to).map(d => {
      const md = dayMap.get(d); const closed = md ? !!md.closed : off.includes(weekday(d));
      const out: Day = { date: d, weekday: weekday(d), closed, closedNote: md?.note, rows: {} };
      for (const w of ws) {
        const r = rowMap.get(`${d}|${w.id}`); const st = std(w, d);
        const lunch = closed ? 0 : numOrNull(r?.lunch) ?? st, dinner = closed ? 0 : numOrNull(r?.dinner) ?? st;
        out.rows[w.id] = { lunch, dinner, away: numOrNull(r?.away) ?? 0, std: st, custom: !!r, note: r?.note };
      }
      return out;
    });
    return { workshops: ws, days };
  }

  /** price used for estimates: average purchase price if the product was bought, else the price typed on the product */
  dishCost(d: MealDish, prods: Map<number, MealProduct>, avg?: Map<number, number>) { return (d.ingredients || []).reduce((t, i) => t + (+i.qty || 0) * (avg?.get(i.productId) || prods.get(i.productId)?.price || 0), 0); }

  /** Nahar stock: bought (orders) + added by hand - used, and the average purchase price per product */
  async stock() {
    const [prods, ps, us] = await Promise.all([this.products.find({ order: { name: 'ASC' } }), this.pur.find({ where: { bought: true } }), this.uses.find()]);
    const mp = ps.filter(p => p.mealProductId);
    const avg = new Map<number, number>();
    const rows = prods.map(p => {
      const mine = mp.filter(x => x.mealProductId === p.id); const manat = mine.filter(x => x.currency !== 'USD');
      const bought = mine.reduce((t, x) => t + x.qty, 0); const q = manat.reduce((t, x) => t + x.qty, 0);
      const a = q > 0 ? manat.reduce((t, x) => t + total(x), 0) / q : 0; if (a > 0) avg.set(p.id, a);
      const added = us.filter(u => u.productId === p.id && u.kind === 'Giriş').reduce((t, u) => t + u.qty, 0);
      const used = us.filter(u => u.productId === p.id && u.kind !== 'Giriş').reduce((t, u) => t + u.qty, 0);
      const st = Math.round((bought + added - used) * 1000) / 1000; const unitCost = a || p.price || 0;
      const last = [...mine].sort((x, y) => (y.purchaseDate || '').localeCompare(x.purchaseDate || '') || y.id - x.id)[0];
      return { ...p, bought: r3(bought), added: r3(added), used: r3(used), stock: st, avgPrice: r2(a), unitCost: r2(unitCost), value: r2(Math.max(0, st) * unitCost), low: (p.minQty || 0) > 0 && st <= (p.minQty || 0),
        lastDate: last?.purchaseDate || null, lastPrice: last ? last.price : null };
    });
    return { rows, avg, purchases: mp };
  }

  /** everything about one month: portions and food money per workshop, the portion price and the debt to the head office */
  async month(ym: string) {
    if (!/^\d{4}-\d{2}$/.test(ym)) throw new BadRequestException('Aý: YYYY-MM');
    const s = await this.settings(); const { from, to, days: nDays } = monthRange(ym); const today = todayStr();
    const [g, start, exps, menu, dishes, prods, emps] = await Promise.all([this.grid(from, to, s), this.startDate(s), this.exp.find({ where: { kind: 'Nahar' } }), this.menu.find({ where: { date: Between(from, to) } }), this.dishes.find(), this.products.find(), this.emps.find()]);
    const pm0 = new Map(prods.map(p => [p.id, p]));
    const sponsor = this.sponsorOf(g.workshops, s); const awayRate = this.awayRate(s, ym);
    const counted = (d: string) => !!start && d >= start && d <= today;      // days that are really eaten and charged
    const per: Record<number, { lunch: number; dinner: number; portions: number; away: number; cost: number; plannedPortions: number }> = {};
    for (const w of g.workshops) per[w.id] = { lunch: 0, dinner: 0, portions: 0, away: 0, cost: 0, plannedPortions: 0 };
    const daily = g.days.map(d => {
      let lunch = 0, dinner = 0, away = 0;
      for (const w of g.workshops) { const c = d.rows[w.id]; lunch += c.lunch; dinner += c.dinner; away += c.away; per[w.id].plannedPortions += c.lunch + c.dinner;
        if (counted(d.date)) { per[w.id].lunch += c.lunch; per[w.id].dinner += c.dinner; per[w.id].portions += c.lunch + c.dinner; per[w.id].away += c.away; } }
      return { date: d.date, weekday: d.weekday, closed: d.closed, lunch, dinner, away, counted: counted(d.date) };
    });
    const inMonth = (x: Expense) => (x.forMonth || ymOf(x.date)) === ym && x.currency !== 'USD';
    // food cost of every eaten day: what was written as used that day, otherwise menu x head count (at average purchase prices)
    const st = await this.stock(); const usesM = (await this.uses.find({ where: { date: Between(from, to) } })).filter(u => u.kind !== 'Giriş');
    const unit = (id: number) => st.avg.get(id) || pm0.get(id)?.price || 0; const dmap = new Map(dishes.map(d => [d.id, d]));
    let usedValue = 0, estValue = 0, usedDays = 0, estDays = 0;
    for (const d of g.days) {
      if (!counted(d.date) || d.closed) continue;
      const du = usesM.filter(u => u.date === d.date);
      if (du.length) { usedValue += du.reduce((t, u) => t + u.qty * unit(u.productId), 0); usedDays++; continue; }
      let v = 0; for (const slot of SLOTS) { const mm = menu.find(x => x.date === d.date && x.slot === slot); const dish = mm?.dishId ? dmap.get(mm.dishId) : undefined; if (!dish) continue;
        const people = g.workshops.reduce((a, w) => a + (slot === 'Günortan' ? d.rows[w.id].lunch : d.rows[w.id].dinner), 0);
        v += people * (dish.ingredients || []).reduce((t, i) => t + i.qty * unit(i.productId), 0); }
      if (v > 0) { estValue += v; estDays++; }
    }
    usedValue = r2(usedValue); estValue = r2(estValue);
    const bought = r2(st.purchases.filter(p => ymOf(p.purchaseDate || p.requestDate) === ym && p.currency !== 'USD').reduce((t, p) => t + total(p), 0));
    const foodValue = r2(usedValue + estValue);
    const food = r2(exps.filter(x => inMonth(x) && x.category !== AWAY_CATEGORY).reduce((t, x) => t + x.amount, 0));
    const awayPaid = r2(exps.filter(x => inMonth(x) && x.category === AWAY_CATEGORY).reduce((t, x) => t + x.amount, 0));
    const cookSalary = s.includeCook === '1' ? r2(emps.filter(e => /aşpez|ashpez|повар/i.test(e.position || '') && (!e.startDate || e.startDate <= to) && (!e.endDate || e.endDate >= from))
      .reduce((t, e) => t + (e.payType === 'Aýlyk' ? e.rate || 0 : e.payType === 'Günlük' ? (e.rate || 0) * nDays : (e.rate || 0) * (e.normHours || 10) * nDays), 0)) : 0;
    const portions = Object.values(per).reduce((t, x) => t + x.portions, 0);
    const pm = new Map(prods.map(p => [p.id, p])); const dm = new Map(dishes.map(d => [d.id, d]));
    const menuDishes = menu.map(m => dm.get(m.dishId as number)).filter(Boolean) as MealDish[];
    const est = (menuDishes.length ? menuDishes : dishes.filter(d => d.active !== false));
    const estPrice = est.length ? r2(est.reduce((t, d) => t + this.dishCost(d, pm, st.avg), 0) / est.length) : 0;
    const base = r2(foodValue + food + cookSalary);   // food used + other canteen expenses (gas, dishes...) + cook
    const autoPrice = portions > 0 && base > 0 ? r2(base / portions) : estPrice;
    const override = numOrNull(s['price:' + ym]); const price = override ?? autoPrice;
    for (const w of g.workshops) per[w.id].cost = r2(per[w.id].portions * price + per[w.id].away * awayRate);
    const dishCount: Record<number, number> = {}; for (const m of menu) if (m.dishId) dishCount[m.dishId] = (dishCount[m.dishId] || 0) + 1;
    return {
      month: ym, start, sponsor, workshops: g.workshops, per, daily, portions, food, usedValue, estValue, usedDays, estDays, foodValue, bought, base, awayPaid, cookSalary, estPrice, autoPrice, override, price, awayRate,
      debt: r2(g.workshops.filter(w => w.id !== sponsor).reduce((t, w) => t + per[w.id].cost, 0)), totalCost: r2(Object.values(per).reduce((t, x) => t + x.cost, 0)),
      dishes: Object.entries(dishCount).map(([id, n]) => ({ id: +id, name: dm.get(+id)?.name || '—', kind: dm.get(+id)?.kind || '', protein: dm.get(+id)?.protein || '', times: n })).sort((a, b) => b.times - a.times),
    };
  }

  /** total meal debt of every workshop to the head office, from the start date up to today (Manat) */
  async debts() { return als.exit(() => this.debtsAll()); }   // portion price needs every workshop's head count
  private async debtsAll() {
    const s = await this.settings(); const start = await this.startDate(s); const out = new Map<number, number>(); let sponsor = 0;
    if (!start) return { sponsor: this.sponsorOf(await this.ws.find({ order: { id: 'ASC' } }), s), debts: out };
    for (let ym = ymOf(start); ym <= ymOf(todayStr()); ym = nextYm(ym)) {
      const m = await this.month(ym); sponsor = m.sponsor;
      for (const w of m.workshops) if (w.id !== m.sponsor) out.set(w.id, (out.get(w.id) || 0) + m.per[w.id].cost);
    }
    return { sponsor, debts: out };
  }
}
const nextYm = (ym: string) => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${pad2(m + 1)}`; };

// Default dishes. Quantities are per 1 person (kg / l / sany); prices are rough Manat estimates: change them on the page.
const DEFAULT_PRODUCTS: [string, string, number][] = [
  ['Towuk budy', 'kg', 38], ['Towuk läşgesi', 'kg', 20], ['Mal eti', 'kg', 120], ['Mal süňki', 'kg', 25],
  ['Tüwi', 'kg', 25], ['Greçka', 'kg', 30], ['Bulgur', 'kg', 15], ['Wirmişel', 'kg', 18], ['Makaron', 'kg', 16], ['Perlowka', 'kg', 12], ['Bugdaý ýarmasy', 'kg', 12], ['Un', 'kg', 9],
  ['Mäş', 'kg', 25], ['Nohut', 'kg', 25], ['Merjimek', 'kg', 22], ['Lobiýa', 'kg', 25],
  ['Kartoşka', 'kg', 7], ['Sogan', 'kg', 5], ['Käşir', 'kg', 6], ['Pomidor', 'kg', 15], ['Pomidor pastasy', 'kg', 40], ['Kelem', 'kg', 6], ['Şugundyr', 'kg', 6], ['Bolgar burçy', 'kg', 20],
  ['Kädi', 'kg', 6], ['Kömelek', 'kg', 45], ['Gök noýba', 'kg', 30], ['Duzlanan hyýar', 'kg', 30], ['Limon', 'kg', 35], ['Sarymsak', 'kg', 30], ['Gatyk', 'l', 15], ['Ýumurtga', 'sany', 2],
  ['Ösümlik ýagy', 'l', 35], ['Duz', 'kg', 3], ['Ýakymly ysly otlar', 'kg', 60], ['Çörek', 'sany', 4],
];
type Ing = [string, number][];
const merge = (base: Ing, extra: Ing): Ing => { const m = new Map(base); for (const [k, v] of extra) m.set(k, v); return [...m.entries()]; };
const MEAT: Record<string, (k: 'Suwuk' | 'Gurak') => Ing> = {
  Towuk: k => [['Towuk budy', k === 'Suwuk' ? 0.08 : 0.15]],
  Et: k => [['Mal eti', k === 'Suwuk' ? 0.08 : 0.12]],
  Süňk: k => [['Mal süňki', k === 'Suwuk' ? 0.15 : 0.2], ['Mal eti', 0.03]],
  'Gök önüm': () => [],
};
const SOUP_BASE: Ing = [['Sogan', 0.03], ['Käşir', 0.03], ['Ösümlik ýagy', 0.01], ['Duz', 0.003], ['Çörek', 0.5]];
const KAZAN_BASE: Ing = [['Sogan', 0.04], ['Käşir', 0.04], ['Ösümlik ýagy', 0.025], ['Duz', 0.004], ['Çörek', 0.3]];
const SOUPS: [string, Ing, string?][] = [
  ['Towukly çorba', [['Kartoşka', 0.15], ['Pomidor', 0.03]]], ['Towukly unaş', [['Un', 0.06], ['Mäş', 0.02], ['Pomidor pastasy', 0.01]]], ['Wirmişel çorba', [['Wirmişel', 0.04], ['Kartoşka', 0.08]]],
  ['Merjimek çorba', [['Merjimek', 0.06]]], ['Mäşewa', [['Mäş', 0.05], ['Tüwi', 0.03]]], ['Nohut çorba', [['Nohut', 0.05], ['Kartoşka', 0.08]]], ['Şüle', [['Tüwi', 0.08]]],
  ['Ýarma', [['Bugdaý ýarmasy', 0.08]]], ['Kelem çorba', [['Kelem', 0.12], ['Kartoşka', 0.08]]], ['Borş', [['Kelem', 0.08], ['Şugundyr', 0.06], ['Kartoşka', 0.08], ['Pomidor pastasy', 0.01]]],
  ['Kartoşka çorba', [['Kartoşka', 0.2]]], ['Tüwi çorba', [['Tüwi', 0.05], ['Kartoşka', 0.06]]], ['Pomidor çorba', [['Pomidor', 0.1], ['Tüwi', 0.03]]], ['Gök noýba çorba', [['Gök noýba', 0.08], ['Kartoşka', 0.06]]],
  ['Lobiýa çorba', [['Lobiýa', 0.05], ['Pomidor pastasy', 0.01]]], ['Ezogelin çorba', [['Merjimek', 0.05], ['Bulgur', 0.02], ['Pomidor pastasy', 0.01]]], ['Kömelek çorba', [['Kömelek', 0.06], ['Kartoşka', 0.08]]],
  ['Gök önüm çorba', [['Kartoşka', 0.08], ['Kelem', 0.05], ['Bolgar burçy', 0.03], ['Pomidor', 0.04]]], ['Kädi çorba', [['Kädi', 0.15]]], ['Ýaýla çorba', [['Gatyk', 0.15], ['Tüwi', 0.03], ['Ýumurtga', 0.2], ['Un', 0.01]]],
  ['Bulgur çorba', [['Bulgur', 0.05], ['Pomidor', 0.03]]], ['Greçka çorba', [['Greçka', 0.05], ['Kartoşka', 0.06]]], ['Harço', [['Tüwi', 0.04], ['Pomidor pastasy', 0.015], ['Sarymsak', 0.003]]],
  ['Solýanka', [['Duzlanan hyýar', 0.04], ['Pomidor pastasy', 0.015], ['Limon', 0.005], ['Kartoşka', 0.05]]], ['Rassolnik', [['Perlowka', 0.03], ['Duzlanan hyýar', 0.04], ['Kartoşka', 0.08]]],
  ['Perlowka çorba', [['Perlowka', 0.05], ['Kartoşka', 0.06]]], ['Ugra aş', [['Un', 0.07], ['Pomidor', 0.03]]], ['Makaron çorba', [['Makaron', 0.04], ['Kartoşka', 0.06]]],
  ['Ýumurtgaly lapşa', [['Wirmişel', 0.04], ['Ýumurtga', 0.3]]], ['Bolgar burçly çorba', [['Bolgar burçy', 0.06], ['Tüwi', 0.03], ['Pomidor', 0.04]]], ['Nohut-merjimek çorba', [['Nohut', 0.03], ['Merjimek', 0.03]]],
  ['Dograma', [['Pomidor', 0.05], ['Ýakymly ysly otlar', 0.002], ['Mal eti', 0.1]], 'Et'], ['Etli çorba', [['Kartoşka', 0.15], ['Pomidor', 0.03]], 'Et'],
  ['Süňk çorba', [['Kartoşka', 0.12], ['Pomidor', 0.03]], 'Süňk'], ['Şorpa', [['Kartoşka', 0.12], ['Kelem', 0.05], ['Bolgar burçy', 0.02]], 'Süňk'],
];
const KAZAN: [string, Ing, string?][] = [
  ['Towukly palaw', [['Tüwi', 0.13], ['Käşir', 0.12], ['Sarymsak', 0.005]]], ['Türk palawy', [['Tüwi', 0.12], ['Wirmişel', 0.02]]], ['Wirmişel palaw', [['Wirmişel', 0.12], ['Pomidor', 0.03]]],
  ['Greçka towuk bilen', [['Greçka', 0.1]]], ['Bulgur palaw', [['Bulgur', 0.1], ['Pomidor pastasy', 0.01], ['Bolgar burçy', 0.02]]], ['Mäşli tüwi (kiçiri)', [['Tüwi', 0.08], ['Mäş', 0.04]]],
  ['Towukly makaron', [['Makaron', 0.12], ['Pomidor pastasy', 0.015]]], ['Kartoşka garma (towukly)', [['Kartoşka', 0.25], ['Pomidor', 0.04]]], ['Kelem gowurma', [['Kelem', 0.2], ['Kartoşka', 0.08], ['Pomidor pastasy', 0.01]]],
  ['Nohutly palaw', [['Tüwi', 0.11], ['Nohut', 0.03]]], ['Perlowka towuk bilen', [['Perlowka', 0.1]]], ['Gök önümli tüwi', [['Tüwi', 0.11], ['Bolgar burçy', 0.03], ['Gök noýba', 0.03]]],
  ['Lobiýa gowurma', [['Lobiýa', 0.07], ['Pomidor pastasy', 0.015], ['Kartoşka', 0.05]]],
  ['Etli palaw', [['Tüwi', 0.13], ['Käşir', 0.12]], 'Et'], ['Etli garma', [['Kartoşka', 0.25], ['Pomidor', 0.04]], 'Et'], ['Süňkli garma', [['Kartoşka', 0.25], ['Pomidor', 0.04]], 'Süňk'],
];
const DEFAULT_DISHES: { name: string; kind: 'Suwuk' | 'Gurak'; protein: string; ing: Ing }[] = [
  ...SOUPS.map(([name, ex, pr = 'Towuk']) => ({ name, kind: 'Suwuk' as const, protein: pr, ing: merge(merge(SOUP_BASE, MEAT[pr]('Suwuk')), ex) })),
  ...KAZAN.map(([name, ex, pr = 'Towuk']) => ({ name, kind: 'Gurak' as const, protein: pr, ing: merge(merge(KAZAN_BASE, MEAT[pr]('Gurak')), ex) })),
];
/** dough dishes and beef versions from the first default list: switched off ("ulanylmaýar") when the defaults are refreshed */
const RETIRED = ['Manty', 'Börek', 'Etli gutap', 'Işlekli', 'Etli makaron', 'Etli garma (kartoşka bilen)', 'Unaş', 'Palaw'];

@Controller('meals')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MealsController {
  constructor(private m: MealService) {}

  // ---- settings ----
  @Get('settings') async getSettings() {
    const s = await this.m.settings(); const ws = await this.m.ws.find({ order: { id: 'ASC' } });
    return { ...s, sponsor: String(this.m.sponsorOf(ws, s)), awayRate: s.awayRate || String(DEFAULT_AWAY_RATE), startUsed: await this.m.startDate(s) };
  }
  @Put('settings') async putSettings(@Body() b: any) {
    const ok = (k: string) => ['sponsor', 'start', 'awayRate', 'includeCook', 'offWeekdays'].includes(k) || /^(std:\d+|price:\d{4}-\d{2}|away:\d{4}-\d{2})$/.test(k);
    for (const [k, v] of Object.entries(b || {})) if (ok(k)) await this.m.putSetting(k, v);
    return this.getSettings();
  }

  // ---- products (with the Nahar stock) ----
  @Get('products') async products() { return (await this.m.stock()).rows; }
  private cleanProduct(b: any) {
    const o: any = {}; if (b.name !== undefined) { o.name = String(b.name || '').trim(); if (!o.name) throw new BadRequestException('Adyny ýazyň'); }
    if (b.unit !== undefined) o.unit = b.unit || 'kg'; if (b.price !== undefined) o.price = numOrNull(b.price); if (b.minQty !== undefined) o.minQty = numOrNull(b.minQty); if (b.note !== undefined) o.note = b.note || null;
    return o;
  }
  @Post('products') async addProduct(@Body() b: any) {
    const o = this.cleanProduct({ unit: 'kg', ...b }); if (!o.name) throw new BadRequestException('Adyny ýazyň');
    if ((await this.m.products.find()).some(p => p.name.toLowerCase() === o.name.toLowerCase())) throw new BadRequestException('Bu atly önüm eýýäm bar');
    return this.m.products.save(this.m.products.create(o));
  }
  @Put('products/:id') async editProduct(@Param('id') id: string, @Body() b: any) { await this.m.products.update(+id, this.cleanProduct(b)); return this.m.products.findOneBy({ id: +id }); }
  @Delete('products/:id') async delProduct(@Param('id') id: string) {
    const used = (await this.m.dishes.find()).filter(d => (d.ingredients || []).some(i => i.productId === +id));
    if (used.length) throw new BadRequestException('Bu önüm naharlarda ulanylýar: ' + used.map(d => d.name).join(', '));
    if (await this.m.pur.countBy({ mealProductId: +id }) || await this.m.uses.countBy({ productId: +id })) throw new BadRequestException('Bu önüm satyn alnan ýa-da sarp edilen: pozup bolmaýar');
    await this.m.products.delete(+id); return { ok: true };
  }

  // ---- stock movements: daily use and manual additions ----
  @Get('uses') async listUses(@Query('from') from?: string, @Query('to') to?: string) {
    const f = from || '0000-01-01', t = to || '9999-12-31';
    return this.m.uses.find({ where: { date: Between(f, t) }, order: { date: 'DESC', id: 'DESC' } });
  }
  /** what one day should use (menu x head count) next to what was written as used */
  @Get('uses/day') async useDay(@Query('date') date: string) {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : todayStr();
    const [n, rows, st] = await Promise.all([this.needs(d, d), this.m.uses.find({ where: { date: d, kind: 'Sarp' } }), this.m.stock()]);
    const ids = new Set<number>([...n.totals.map((x: any) => x.productId), ...rows.map(r => r.productId)]);
    return { date: d, meals: n.meals.map((m: any) => ({ slot: m.slot, dishName: m.dishName, people: m.people })), saved: rows.length > 0,
      items: [...ids].map(id => { const p = st.rows.find(x => x.id === id); const plan = n.totals.find((x: any) => x.productId === id);
        return { productId: id, name: p?.name || '—', unit: p?.unit || '', planned: plan ? plan.qty : 0, used: rows.filter(r => r.productId === id).reduce((t, r) => t + r.qty, 0) || null, stock: p?.stock ?? 0 }; })
        .sort((a, b) => a.name.localeCompare(b.name)) };
  }
  /** saves the food used on one day (replaces that day's "Sarp" rows) */
  @Put('uses/day') async saveUseDay(@Body() b: any) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b?.date || '')) throw new BadRequestException('Sene gerek');
    const items = (Array.isArray(b.items) ? b.items : []).filter((x: any) => +x.productId && +x.qty > 0);
    await this.m.uses.delete({ date: b.date, kind: 'Sarp' });
    if (items.length) await this.m.uses.save(items.map((x: any) => this.m.uses.create({ date: b.date, productId: +x.productId, qty: r3(+x.qty), kind: 'Sarp', note: b.note || null })));
    return { ok: true, count: items.length };
  }
  @Post('uses') async addUse(@Body() b: any) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b?.date || '') || !+b.productId || !(+b.qty > 0)) throw new BadRequestException('Sene, önüm we mukdar gerek');
    return this.m.uses.save(this.m.uses.create({ date: b.date, productId: +b.productId, qty: r3(+b.qty), kind: b.kind === 'Giriş' ? 'Giriş' : 'Sarp', note: b.note || null }));
  }
  @Delete('uses/:id') async delUse(@Param('id') id: string) { await this.m.uses.delete(+id); return { ok: true }; }
  /** canteen food bought through orders (Satyn alyşlar rows with a meal product) */
  @Get('purchases') async mealPurchases() {
    const st = await this.m.stock(); const pm = new Map(st.rows.map(p => [p.id, p]));
    return st.purchases.sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '') || b.id - a.id)
      .map(p => ({ id: p.id, date: p.purchaseDate, productId: p.mealProductId, name: pm.get(p.mealProductId)?.name || p.itemName, unit: p.unit, qty: p.qty, price: p.price, total: r2(total(p)), currency: p.currency, supplierId: p.supplierId, orderId: p.orderId, invoice: p.invoice }));
  }

  // ---- dishes ----
  @Get('dishes') async dishes() {
    const [ds, st] = await Promise.all([this.m.dishes.find({ order: { kind: 'ASC', name: 'ASC' } }), this.m.stock()]); const pm = new Map(st.rows.map(p => [p.id, p as any]));
    return ds.map(d => ({ ...d, protein: d.protein || 'Towuk', cost: r2(this.m.dishCost(d, pm, st.avg)) }));
  }
  private cleanDish(b: any) {
    const o: any = {};
    if (b.name !== undefined) { o.name = String(b.name || '').trim(); if (!o.name) throw new BadRequestException('Naharyň adyny ýazyň'); }
    if (b.kind !== undefined) { if (!KINDS.includes(b.kind)) throw new BadRequestException('Görnüşi: Suwuk ýa-da Gurak'); o.kind = b.kind; }
    if (b.protein !== undefined) o.protein = PROTEINS.includes(b.protein) ? b.protein : 'Towuk';
    if (b.active !== undefined) o.active = !!b.active; if (b.note !== undefined) o.note = b.note || null;
    if (b.ingredients !== undefined) o.ingredients = (b.ingredients || []).filter((i: any) => +i.productId && +i.qty > 0).map((i: any) => ({ productId: +i.productId, qty: +i.qty }));
    return o;
  }
  @Post('dishes') addDish(@Body() b: any) { return this.m.dishes.save(this.m.dishes.create({ active: true, kind: 'Gurak', protein: 'Towuk', ingredients: [], ...this.cleanDish({ kind: 'Gurak', ...b }) })); }
  @Put('dishes/:id') async editDish(@Param('id') id: string, @Body() b: any) { const d = await this.m.dishes.findOneBy({ id: +id }); if (!d) throw new NotFoundException(); Object.assign(d, this.cleanDish(b)); return this.m.dishes.save(d); }
  @Delete('dishes/:id') async delDish(@Param('id') id: string) {
    if (await this.m.menu.countBy({ dishId: +id })) throw new BadRequestException('Bu nahar menýuda bar. Pozmagyň ýerine "Ulanylmaýar" diýip belläň.');
    await this.m.dishes.delete(+id); return { ok: true };
  }
  /**
   * Loads the standard dishes and products (missing ones by name). With update=true the standard dishes that already exist
   * get the standard recipe again, and the old dough / beef dishes are switched off.
   */
  @Post('defaults') async defaults(@Body() b: any) {
    const ps = await this.m.products.find(); const byName = new Map(ps.map(p => [p.name.toLowerCase(), p]));
    for (const [name, unit, price] of DEFAULT_PRODUCTS) if (!byName.has(name.toLowerCase())) byName.set(name.toLowerCase(), await this.m.products.save(this.m.products.create({ name, unit, price })));
    const ds = await this.m.dishes.find(); let added = 0, updated = 0, retired = 0;
    for (const d of DEFAULT_DISHES) {
      const ingredients = d.ing.map(([p, q]) => ({ productId: byName.get(p.toLowerCase())!.id, qty: q }));
      const old = ds.find(x => x.name.toLowerCase() === d.name.toLowerCase());
      if (!old) { await this.m.dishes.save(this.m.dishes.create({ name: d.name, kind: d.kind, protein: d.protein, active: true, ingredients })); added++; }
      else if (b?.update) { Object.assign(old, { kind: d.kind, protein: d.protein, active: true, ingredients }); await this.m.dishes.save(old); updated++; }
    }
    if (b?.update) for (const d of ds) if (RETIRED.some(n => n.toLowerCase() === d.name.toLowerCase()) && d.active !== false) { d.active = false; await this.m.dishes.save(d); retired++; }
    return { ok: true, added, updated, retired };
  }

  // ---- monthly menu ----
  @Get('menu') async getMenu(@Query('month') ym: string) {
    const { from, to } = monthRange(ym || todayStr().slice(0, 7));
    return this.m.menu.find({ where: { date: Between(from, to) }, order: { date: 'ASC', slot: 'DESC' } });
  }
  @Put('menu') async setMenu(@Body() b: any) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b?.date || '') || !SLOTS.includes(b.slot)) throw new BadRequestException('Sene we wagt (Günortan / Agşam) gerek');
    const old = await this.m.menu.findOneBy({ date: b.date, slot: b.slot });
    if (!numOrNull(b.dishId)) { if (old) await this.m.menu.delete(old.id); return { ok: true }; }
    if (old) { old.dishId = +b.dishId; old.note = b.note ?? old.note; return this.m.menu.save(old); }
    return this.m.menu.save(this.m.menu.create({ date: b.date, slot: b.slot, dishId: +b.dishId, note: b.note || null }));
  }
  /**
   * Menu for a whole month:
   * - every day one Suwuk and one Gurak dish; lunch and dinner swap kind every day;
   * - one dish at most 3 times in a calendar week (Monday-Sunday), never two days running when it can be avoided;
   * - one red-meat meal a week (Et one week, Süňk the next), the rest chicken / vegetable dishes.
   */
  @Post('menu/generate') async generate(@Body() b: any) {
    const ym = String(b?.month || ''); if (!/^\d{4}-\d{2}$/.test(ym)) throw new BadRequestException('Aý saýlaň');
    const { from, to } = monthRange(ym);
    if ((await this.m.menu.countBy({ date: Between(from, to) })) && !b.replace) throw new BadRequestException('Bu aýyň menýusy eýýäm bar (çalyşmak üçin tassyklaň)');
    const dishes = (await this.m.dishes.find()).filter(d => d.active !== false);
    const white = (d: MealDish) => !RED.includes(d.protein || 'Towuk');
    for (const k of KINDS) { const n = dishes.filter(d => d.kind === k && white(d)).length; if (n < 3) throw new BadRequestException(`Towuk / gök önüm ${k} nahar azyndan 3 sany gerek (hepdede 3 gezekden köp gaýtalanmaz ýaly). Häzir: ${n}`); }
    const g = await this.m.grid(from, to);
    const until = new Date((dayNo(to) + 7) * 86400000).toISOString().slice(0, 10);
    const around = (await this.m.menu.find({ where: { date: Between(monday(from), until) } })).filter(x => x.date < from || x.date > to);
    const dm = new Map((await this.m.dishes.find()).map(d => [d.id, d]));
    const week = new Map<string, number>(); const wk = (d: string, id: number) => `${monday(d)}|${id}`;
    const redWeeks = new Set<string>();
    for (const x of around) if (x.dishId) { week.set(wk(x.date, x.dishId), (week.get(wk(x.date, x.dishId)) || 0) + 1); if (RED.includes(dm.get(x.dishId)?.protein || '')) redWeeks.add(monday(x.date)); }
    // one red-meat slot per week: Wednesday lunch if possible, else the next open day of that week inside the month
    const open = g.days.filter(d => !d.closed); const redSlot = new Map<string, string>();   // monday -> date
    for (const d of open) { const mo = monday(d.date); if (redWeeks.has(mo)) continue; const cur = redSlot.get(mo); const score = (x: string) => Math.abs(weekday(x) - 3) + (weekday(x) < 3 ? 0.5 : 0); if (!cur || score(d.date) < score(cur)) redSlot.set(mo, d.date); }
    const monthCount = new Map<number, number>(); const out: MealMenu[] = []; let yesterday = new Set<number>();
    const pickFrom = (pool: MealDish[], d: string) => pool.map(x => [x, (week.get(wk(d, x.id)) || 0) * 10 + (monthCount.get(x.id) || 0) + Math.random()] as const).sort((a, c) => a[1] - c[1])[0][0];
    for (const d of g.days) {
      if (d.closed) { yesterday = new Set(); continue; }
      const lunchKind = dayNo(d.date) % 2 === 0 ? 'Suwuk' : 'Gurak'; const today = new Set<number>();
      const isRedDay = redSlot.get(monday(d.date)) === d.date; const redKind = Math.floor(dayNo(monday(d.date)) / 7) % 2 === 0 ? 'Et' : 'Süňk';
      let redDone = false;
      for (const slot of SLOTS) {
        const kind = slot === 'Günortan' ? lunchKind : lunchKind === 'Suwuk' ? 'Gurak' : 'Suwuk';
        const ok = (x: MealDish) => x.kind === kind && (week.get(wk(d.date, x.id)) || 0) < 3 && !today.has(x.id);
        let pick: MealDish | undefined;
        if (isRedDay && !redDone) {
          const reds = dishes.filter(x => ok(x) && x.protein === redKind); const anyRed = dishes.filter(x => ok(x) && RED.includes(x.protein));
          const pool = reds.length ? reds : anyRed; if (pool.length) { pick = pickFrom(pool, d.date); redDone = true; }
        }
        if (!pick) {
          const whites = dishes.filter(x => ok(x) && white(x)); let pool = whites.filter(x => !yesterday.has(x.id)); if (!pool.length) pool = whites;
          if (!pool.length) throw new BadRequestException(`${d.date}: ${kind} nahar ýetmedi. Täze nahar goşuň.`);
          pick = pickFrom(pool, d.date);
        }
        week.set(wk(d.date, pick.id), (week.get(wk(d.date, pick.id)) || 0) + 1); monthCount.set(pick.id, (monthCount.get(pick.id) || 0) + 1); today.add(pick.id);
        out.push(this.m.menu.create({ date: d.date, slot, dishId: pick.id }));
      }
      yesterday = today;
    }
    await this.m.menu.delete({ date: Between(from, to) }); await this.m.menu.save(out);
    return { ok: true, count: out.length };
  }

  // ---- head counts ----
  @Get('counts') async getCounts(@Query('month') ym: string) {
    const { from, to } = monthRange(ym || todayStr().slice(0, 7)); const s = await this.m.settings();
    const g = await this.m.grid(from, to, s);
    return { ...g, sponsor: this.m.sponsorOf(g.workshops, s), fixed: Object.fromEntries(g.workshops.map(w => [w.id, s['std:' + w.id] ?? ''])), offWeekdays: s.offWeekdays || '' };
  }
  @Put('counts') async putCount(@Body() b: any) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b?.date || '') || !+b.workshopId) throw new BadRequestException('Sene we seh gerek');
    const o = { lunch: numOrNull(b.lunch), dinner: numOrNull(b.dinner), away: numOrNull(b.away), note: b.note || null };
    for (const v of [o.lunch, o.dinner, o.away]) if (v !== null && v < 0) throw new BadRequestException('Adam sany 0-dan az bolup bilmez');
    const old = await this.m.counts.findOneBy({ date: b.date, workshopId: +b.workshopId });
    if (o.lunch === null && o.dinner === null && o.away === null && !o.note) { if (old) await this.m.counts.delete(old.id); return { ok: true }; }   // back to the standard
    if (old) { Object.assign(old, o); return this.m.counts.save(old); }
    return this.m.counts.save(this.m.counts.create({ date: b.date, workshopId: +b.workshopId, ...o }));
  }
  /** close / open a day (no cooking). closed=null returns to the weekday rule. */
  @Put('days') async putDay(@Body() b: any) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b?.date || '')) throw new BadRequestException('Sene gerek');
    const old = await this.m.mdays.findOneBy({ date: b.date });
    if (b.closed === null || b.closed === undefined) { if (old) await this.m.mdays.delete(old.id); return { ok: true }; }
    if (old) { old.closed = !!b.closed; old.note = b.note ?? old.note; return this.m.mdays.save(old); }
    return this.m.mdays.save(this.m.mdays.create({ date: b.date, closed: !!b.closed, note: b.note || null }));
  }

  /** products needed between from and to (default: one day), per day and meal, for the planned head counts */
  @Get('needs') async needs(@Query('from') from?: string, @Query('to') to?: string) {
    const f = /^\d{4}-\d{2}-\d{2}$/.test(from || '') ? from! : todayStr(); const t = /^\d{4}-\d{2}-\d{2}$/.test(to || '') && to! >= f ? to! : f;
    if (eachDay(f, t).length > 62) throw new BadRequestException('Iň köp 62 gün saýlap bolýar');
    const [g, menu, dishes, st] = await Promise.all([this.m.grid(f, t), this.m.menu.find({ where: { date: Between(f, t) } }), this.m.dishes.find(), this.m.stock()]);
    const dm = new Map(dishes.map(d => [d.id, d])); const pm = new Map(st.rows.map(p => [p.id, p]));
    const tot = new Map<number, number>(); const meals: any[] = [];
    for (const d of g.days) for (const slot of SLOTS) {
      const people = g.workshops.reduce((a, w) => a + (slot === 'Günortan' ? d.rows[w.id].lunch : d.rows[w.id].dinner), 0);
      const mm = menu.find(x => x.date === d.date && x.slot === slot); const dish = mm?.dishId ? dm.get(mm.dishId) : undefined;
      const items = (dish?.ingredients || []).map(i => { const p = pm.get(i.productId); const qty = r2(i.qty * people * 1000) / 1000;
        tot.set(i.productId, (tot.get(i.productId) || 0) + i.qty * people);
        return { productId: i.productId, name: p?.name || '—', unit: p?.unit || '', perPerson: i.qty, qty, cost: r2(qty * (p?.unitCost || 0)) }; });
      meals.push({ date: d.date, weekday: d.weekday, slot, closed: d.closed, people, dishId: dish?.id || null, dishName: dish?.name || null, kind: dish?.kind || null, protein: dish?.protein || null, items, cost: r2(items.reduce((a, i) => a + i.cost, 0)),
        byWorkshop: g.workshops.map(w => ({ id: w.id, name: w.name, n: slot === 'Günortan' ? d.rows[w.id].lunch : d.rows[w.id].dinner })) });
    }
    const totals = [...tot.entries()].map(([id, q]) => { const p = pm.get(id); const qty = r3(q); const stock = p?.stock ?? 0;
      return { productId: id, name: p?.name || '—', unit: p?.unit || '', qty, price: p?.unitCost || 0, cost: r2(q * (p?.unitCost || 0)), stock, toBuy: r3(Math.max(0, qty - Math.max(0, stock))) }; }).sort((a, b) => a.name.localeCompare(b.name));
    return { from: f, to: t, meals, totals, cost: r2(totals.reduce((a, x) => a + x.cost, 0)) };
  }

  // ---- statistics ----
  @Get('stats') stats(@Query('month') ym: string) { return this.m.month(ym || todayStr().slice(0, 7)); }
  @Get('year') async year(@Query('year') y: string) {
    const year = +y || +todayStr().slice(0, 4); const months: any[] = [];
    for (let i = 1; i <= 12; i++) { const ym = `${year}-${pad2(i)}`; months.push(ym > todayStr().slice(0, 7) ? null : await this.m.month(ym)); }
    const ws = await this.m.ws.find({ order: { id: 'ASC' } }); const s = await this.m.settings(); const sponsor = this.m.sponsorOf(ws, s);
    const rows = ws.map(w => {
      const per = months.map(m => (m ? m.per[w.id] : null));
      return { workshopId: w.id, name: w.name, sponsor: w.id === sponsor, portions: per.map(p => p?.portions || 0), away: per.map(p => p?.away || 0), cost: per.map(p => p?.cost || 0),
        totalPortions: per.reduce((t, p) => t + (p?.portions || 0), 0), totalAway: per.reduce((t, p) => t + (p?.away || 0), 0), total: r2(per.reduce((t, p) => t + (p?.cost || 0), 0)) };
    });
    const all = await this.m.debts();
    return { year, sponsor, workshops: ws, rows, prices: months.map(m => (m ? m.price : null)), food: months.map(m => (m ? r2(m.base - m.cookSalary) : 0)), base: months.map(m => (m ? m.base : 0)), awayPaid: months.map(m => (m ? m.awayPaid : 0)), portions: months.map(m => (m ? m.portions : 0)),
      allTime: Object.fromEntries([...all.debts.entries()].map(([k, v]) => [k, r2(v)])) };
  }

  // ---- food expenses (kind "Nahar"; paid by the head office kassa, or by a person's kassa) ----
  @Get('expenses') async expenses(@Query('month') ym?: string) {
    const rows = await this.m.exp.find({ where: { kind: 'Nahar' }, order: { date: 'DESC', id: 'DESC' } });
    return ym ? rows.filter(x => (x.forMonth || ymOf(x.date)) === ym) : rows;
  }
  private cleanExp(b: any) {
    const o: any = {}; for (const k of ['date', 'forMonth', 'workshopId', 'category', 'title', 'amount', 'paidById', 'payAccount', 'note']) if (b[k] !== undefined) o[k] = b[k] === '' ? null : b[k];
    for (const k of ['workshopId', 'amount', 'paidById']) if (o[k] != null) o[k] = +o[k];
    if (o.paidById == null || o.payAccount !== 'Şahsy') o.payAccount = 'Iş';
    return o;
  }
  @Post('expenses') async addExp(@Body() b: any) {
    const ws = await this.m.ws.find({ order: { id: 'ASC' } }); const s = await this.m.settings();
    const o = this.cleanExp(b); if (!(o.amount > 0)) throw new BadRequestException('Mukdary ýazyň');
    return this.m.exp.save(this.m.exp.create({ date: todayStr(), category: 'Azyk önümleri', ...o, workshopId: o.workshopId || this.m.sponsorOf(ws, s), kind: 'Nahar', currency: 'Manat', projectId: null as any }));
  }
  @Put('expenses/:id') async editExp(@Param('id') id: string, @Body() b: any) {
    const x = await this.m.exp.findOneBy({ id: +id, kind: 'Nahar' }); if (!x) throw new NotFoundException();
    Object.assign(x, this.cleanExp(b)); return this.m.exp.save(x);
  }
  @Delete('expenses/:id') async delExp(@Param('id') id: string) { await this.m.exp.delete({ id: +id, kind: 'Nahar' }); return { ok: true }; }
}
