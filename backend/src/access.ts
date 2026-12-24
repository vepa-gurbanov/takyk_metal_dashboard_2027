import { AsyncLocalStorage } from 'async_hooks';
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { map } from 'rxjs/operators';
import { DataSource, Repository } from 'typeorm';
import { PriceItem, AppRole, Attendance, ClientPayment, Employee, EmployeeAdjust, EmployeeAdvance, Expense, MoneyRequest, Order, OrderItem, Project, ProjectStage, ProjectTask, Purchase, Receipt, ReceiptImage, StockIssue, SupplierPayment, User, Workshop, WorkshopPayment, Asset } from './entities';
import { Perms, parsePerms } from './permissions';

/**
 * Access of one user = all of his roles together.
 *  - permissions: the union of the roles' page rights;
 *  - workshops: roles tied to a workshop ("Gapy seh", "Merkezi ofis", ...) limit what the user sees to those workshops.
 *    A user without any workshop role sees every workshop (boss, accountant...). The administrator always sees everything.
 */
export type Access = { isAdmin: boolean; roles: string[]; roleNames: string[]; perms: Perms; scope: number[] | null };

export const rolesOf = (u: User): string[] => Array.from(new Set([...(Array.isArray(u.roles) ? u.roles : []), u.role].filter(Boolean) as string[]));

export async function accessOf(u: User, roleRepo: Repository<AppRole>): Promise<Access> {
  const keys = rolesOf(u); const all = await roleRepo.find(); const rs = all.filter(r => keys.includes(r.key));
  const isAdmin = keys.includes('admin');
  const perms: Perms = {};
  for (const r of rs) for (const [page, acts] of Object.entries(parsePerms(r.perms))) perms[page] = Array.from(new Set([...(perms[page] || []), ...acts]));
  const ws = rs.filter(r => r.workshopId).map(r => r.workshopId as number);
  return { isAdmin, roles: keys, roleNames: rs.map(r => r.name), perms, scope: isAdmin || !ws.length ? null : Array.from(new Set(ws)) };
}
export const canDo = (a: Access | undefined, page: string, action: string) => !!a && (a.isAdmin || !!a.perms[page]?.includes(action));

// ---------------------------------------------------------------------------------------------------------------
// Row filter: while a request of a limited user runs, every repository read only returns rows of his workshops.
// Totals, dashboards, kassas and lists are therefore computed from his workshops' rows only.

type Store = { scope: Set<number>; cache: Map<string, Set<number>>; ds: DataSource };
export const als = new AsyncLocalStorage<Store>();

const RAW = { find: Repository.prototype.find, findBy: Repository.prototype.findBy, findOne: Repository.prototype.findOne, findOneBy: Repository.prototype.findOneBy };
async function ids(st: Store, key: string, load: () => Promise<number[]>) { let s = st.cache.get(key); if (!s) { s = new Set(await load()); st.cache.set(key, s); } return s; }
const rawAll = (st: Store, ent: any) => RAW.find.call(st.ds.getRepository(ent), {}) as Promise<any[]>;
const empIds = (st: Store) => ids(st, 'emp', async () => (await rawAll(st, Employee)).filter(e => st.scope.has(e.workshopId)).map(e => e.id));
const prjIds = (st: Store) => ids(st, 'prj', async () => (await rawAll(st, Project)).filter(p => st.scope.has(p.workshopId)).map(p => p.id));
const ordIds = (st: Store) => ids(st, 'ord', async () => (await rawAll(st, Order)).filter(o => st.scope.has(o.workshopId)).map(o => o.id));

/** which rows of each table a limited user may see (tables not listed are shared: suppliers, clients, items, users...) */
const RULES = new Map<any, (st: Store) => Promise<(r: any) => boolean>>([
  [Workshop, async st => r => st.scope.has(r.id)],
  [Project, async st => r => st.scope.has(r.workshopId)],
  [Purchase, async st => r => st.scope.has(r.workshopId) || st.scope.has(r.sourceWorkshopId)],
  [MoneyRequest, async st => r => st.scope.has(r.workshopId)],
  [SupplierPayment, async st => r => st.scope.has(r.workshopId)],
  [Expense, async st => r => st.scope.has(r.workshopId)],
  [PriceItem, async st => r => st.scope.has(r.workshopId)],
  [Asset, async st => r => st.scope.has(r.workshopId)],
  [Employee, async st => r => st.scope.has(r.workshopId)],
  [Order, async st => r => st.scope.has(r.workshopId)],
  [WorkshopPayment, async st => r => st.scope.has(r.fromWorkshopId) || st.scope.has(r.toWorkshopId)],
  [StockIssue, async st => r => st.scope.has(r.workshopId) || st.scope.has(r.toWorkshopId)],
  [ClientPayment, async st => { const p = await prjIds(st); return r => p.has(r.projectId); }],
  [ProjectStage, async st => { const p = await prjIds(st); return r => p.has(r.projectId); }],
  [ProjectTask, async st => { const p = await prjIds(st); return r => p.has(r.projectId); }],
  [Attendance, async st => { const e = await empIds(st); return r => e.has(r.employeeId); }],
  [EmployeeAdvance, async st => { const e = await empIds(st); return r => e.has(r.employeeId); }],
  [EmployeeAdjust, async st => { const e = await empIds(st); return r => e.has(r.employeeId); }],
  [OrderItem, async st => { const o = await ordIds(st); return r => o.has(r.orderId); }],
  [Receipt, async st => { const o = await ordIds(st); return r => o.has(r.orderId); }],
  [ReceiptImage, async st => { const o = await ordIds(st); return r => o.has(r.orderId); }],
]);
const ruleFor = (repo: Repository<any>) => RULES.get(repo.metadata?.target as any);

let installed = false;
export function installScopeFilter() {
  if (installed) return; installed = true;
  const many = (orig: Function) => async function (this: Repository<any>, ...a: any[]) {
    const rows = await orig.apply(this, a); const st = als.getStore(); const rule = st && ruleFor(this);
    if (!st || !rule) return rows; const ok = await rule(st); return (rows as any[]).filter(ok);
  };
  const one = (orig: Function) => async function (this: Repository<any>, ...a: any[]) {
    const row = await orig.apply(this, a); const st = als.getStore(); const rule = st && ruleFor(this);
    if (!row || !st || !rule) return row; return (await rule(st))(row) ? row : null;
  };
  Repository.prototype.find = many(RAW.find) as any; Repository.prototype.findBy = many(RAW.findBy) as any;
  Repository.prototype.findOne = one(RAW.findOne) as any; Repository.prototype.findOneBy = one(RAW.findOneBy) as any;
}

/** is an existing row (by table and id) inside the user's workshops? used before changing / deleting it */
export async function rowAllowed(ds: DataSource, scope: number[], ent: any, id: number) {
  const st: Store = { scope: new Set(scope), cache: new Map(), ds }; const rule = RULES.get(ent);
  if (!rule) return true; const row = await RAW.findOneBy.call(ds.getRepository(ent), { id } as any); if (!row) return true;
  return (await rule(st))(row);
}
/** is a new / changed row (request body) inside the user's workshops? */
export async function bodyAllowed(ds: DataSource, scope: number[], ent: any, body: any) {
  if (!body || typeof body !== 'object') return true;
  if (Array.isArray(body.rows)) { for (const r of body.rows) if (!(await bodyAllowed(ds, scope, ent, { ...r, rows: undefined }))) return false; }   // bulk: every row
  const s = new Set(scope); const st: Store = { scope: s, cache: new Map(), ds };
  const has = (k: string) => body[k] !== undefined && body[k] !== null && body[k] !== '';
  if (ent === WorkshopPayment) return !(has('fromWorkshopId') || has('toWorkshopId')) || s.has(+body.fromWorkshopId) || s.has(+body.toWorkshopId);
  if (has('workshopId') && !s.has(+body.workshopId)) return false;
  if (has('employeeId') && !(await empIds(st)).has(+body.employeeId)) return false;
  if (ent === ClientPayment && has('projectId') && !(await prjIds(st)).has(+body.projectId)) return false;
  return true;
}

/** runs every request of a limited user inside his workshop filter (meals are shared between all workshops) */
@Injectable()
export class ScopeInterceptor implements NestInterceptor {
  constructor(private ds: DataSource) {}
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest();
    const scope: number[] | null | undefined = req?.access?.scope; const root = String(req?.route?.path || '').split('/').filter(Boolean)[0];
    if (!scope || root === 'meals' || root === 'auth') return next.handle();
    return als.run({ scope: new Set(scope), cache: new Map(), ds: this.ds }, () => next.handle());
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Contract prices: users without "Ylalaşyk bahalary" (page 'contract-prices') never receive a project's contract price,
// the money received from clients, what the client still owes, or the profit - in any answer of the API.

const INCOME_KEYS = ['income', 'incomeManat', 'incomeUSD', 'newOrders', 'finished'];
function mask(v: any): any {
  if (Array.isArray(v)) return v.filter(x => !(x && typeof x === 'object' && x.kind === 'income')).map(mask);   // client payments in kassa ledgers
  if (!v || typeof v !== 'object' || v instanceof Date) return v;
  const o: any = {};
  const isProject = 'orderDate' in v && 'status' in v && 'workshopId' in v && 'laborManat' in v;
  for (const [k, x] of Object.entries(v)) {
    if (isProject && k === 'price') continue;
    if (INCOME_KEYS.includes(k)) continue;
    if (k === 'finance' && x && typeof x === 'object') { const { price, income, toReceive, profit, ...rest } = x as any; o[k] = mask(rest); continue; }
    if (k === 'payments' && 'finance' in v) continue;                    // a project's client payments
    o[k] = mask(x);
  }
  return o;
}
@Injectable()
export class PriceMaskInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest(); const a: Access | undefined = req?.access;
    if (!a || canDo(a, 'contract-prices', 'view')) return next.handle();
    return next.handle().pipe(map(mask));
  }
}
