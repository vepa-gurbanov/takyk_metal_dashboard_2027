import { Controller, Get, Module, OnModuleInit, UseGuards } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { ALL_ENTITIES, AppRole, Asset, Client, ClientPayment, MoneyRequest, Project, Supplier, SupplierPayment, User, Workshop, WorkshopPayment, Item, Purchase, StockIssue, ForeignFactory, ForeignCashIn } from './entities';
import { AuthController, JwtAuthGuard, RolesGuard } from './auth/auth';
import { crud } from './crud';
import { StockService } from './calc';
import { IssuesController, PurchasesController } from './purchases.controller';
import { AdminController, MoneyConfirmController, RolesController, UsersController } from './misc.controller';
import { ReportsController } from './reports.controller';
import { AdvancesController, AttendanceController, EmployeeAdjustController, EmployeesController } from './employees.controller';
import { OrdersController } from './orders.controller';
import { BuyersController } from './buyers.controller';
import { ExpensesController, ForeignCashController, ForeignOrdersController } from './foreign.controller';
import { ProductsController, ProjectDetailController } from './catalog.controller';
import { PriceListController } from './price-list.controller';
import { ACCOUNTANT_HIDDEN, DEFAULT_ROLES, WORKSHOP_ROLES, parsePerms, workshopRolePerms } from './permissions';
import { VisitLog } from './visit-log';
import { VisitsController } from './visits.controller';
import { PriceMaskInterceptor } from './access';
import { als, installScopeFilter, ScopeInterceptor } from './access';

installScopeFilter();

/** names of all workshops, for drop-downs (payments / sales to another workshop), also for users limited to their workshops */
@Controller('workshop-names') @UseGuards(JwtAuthGuard, RolesGuard)
export class WorkshopNamesController {
  constructor(@InjectRepository(Workshop) private ws: Repository<Workshop>) {}
  @Get() list() { return als.exit(async () => (await this.ws.find({ order: { id: 'ASC' } })).map(w => ({ id: w.id, name: w.name, code: w.code }))); }
}
import { MealService, MealsController } from './meals.controller';

const WORKSHOPS: [string, string][] = [['Merkezi ofis', 'MO'], ['Metal seh', 'MS'], ['Gapy seh', 'GS'], ['Alýumin we aýna seh', 'AA'], ['Mebel seh', 'MB'], ['Gurluşyk proýektleri', 'GP']];

@Module({
  imports: [
    JwtModule.register({ global: true, secret: process.env.JWT_SECRET, signOptions: { expiresIn: '12h', algorithm: 'HS256' }, verifyOptions: { algorithms: ['HS256'] } }),
    TypeOrmModule.forRoot({ type: 'sqljs', location: process.env.DB_PATH || 'data.sqlite', autoSave: true, entities: ALL_ENTITIES, synchronize: true }),
    TypeOrmModule.forFeature(ALL_ENTITIES),
  ],
  controllers: [
    AuthController, VisitsController, UsersController, RolesController, AdminController, PurchasesController, IssuesController, MoneyConfirmController, ReportsController, OrdersController, EmployeesController, AttendanceController, AdvancesController, EmployeeAdjustController, BuyersController, ProductsController, ProjectDetailController, ExpensesController, ForeignOrdersController, ForeignCashController, MealsController, WorkshopNamesController, PriceListController,
    crud('foreign-factories', ForeignFactory),
    crud('workshops', Workshop),
    crud('suppliers', Supplier), crud('clients', Client), crud('projects', Project),
    crud('money-requests', MoneyRequest), crud('supplier-payments', SupplierPayment),
    crud('workshop-payments', WorkshopPayment), crud('client-payments', ClientPayment), crud('assets', Asset),
  ],
  providers: [VisitLog, StockService, MealService, JwtAuthGuard, RolesGuard, { provide: APP_INTERCEPTOR, useClass: ScopeInterceptor }, { provide: APP_INTERCEPTOR, useClass: PriceMaskInterceptor }],
})
export class AppModule implements OnModuleInit {
  constructor(@InjectRepository(Workshop) private ws: Repository<Workshop>, @InjectRepository(User) private users: Repository<User>, @InjectRepository(AppRole) private roles: Repository<AppRole>) {}
  async onModuleInit() {
    // the workshop pages got their own right: every role keeps what it had through "Hasabatlar", except the accountant
    // standard prices: workshop roles write them, built-in roles get their default, custom roles may view if they see workshop pages
    for (const r of await this.roles.find()) { const p = parsePerms(r.perms); if (!('price-list' in p)) { p['price-list'] = r.key.startsWith('ws-') ? ['view', 'add', 'edit'] : (DEFAULT_ROLES.find(d => d.key === r.key)?.perms['price-list'] || (p['workshops'] || []).filter(x => x === 'view')); r.perms = JSON.stringify(p); await this.roles.save(r); } }
    for (const r of await this.roles.find()) { const p = parsePerms(r.perms); if (!('workshops' in p)) { p['workshops'] = r.key === 'accountant' ? [] : (p['reports'] || []).filter(x => x === 'view'); r.perms = JSON.stringify(p); await this.roles.save(r); } }
    for (const r of DEFAULT_ROLES) {
      const old = await this.roles.findOneBy({ key: r.key });
      if (!old) { await this.roles.save(this.roles.create({ key: r.key, name: r.name, perms: JSON.stringify(r.perms) })); continue; }
      // roles saved before a page existed get that page's default rights (the rest is left as the admin set it)
      const p = parsePerms(old.perms); let changed = false;
      // once, when the contract-price right first appears: the accountant loses prices, clients, kassas, foreign and the dashboard
      if (r.key === 'accountant' && !('contract-prices' in p)) { for (const page of ACCOUNTANT_HIDDEN) p[page] = []; changed = true; }
      for (const page of Object.keys(r.perms)) if (!(page in p)) { p[page] = r.perms[page]; changed = true; }
      if (changed) { old.perms = JSON.stringify(p); await this.roles.save(old); }
    }
    if ((await this.ws.count()) === 0) await this.ws.save(WORKSHOPS.map(([name, code]) => this.ws.create({ name, code })));
    // one role per workshop (+ Nahar): created once, the admin can change their rights later
    const wsl = await this.ws.find({ order: { id: 'ASC' } });
    for (const [key, name, re] of WORKSHOP_ROLES) {
      const w = wsl.find(x => re.test(x.name)); const old = await this.roles.findOneBy({ key });
      if (!old) await this.roles.save(this.roles.create({ key, name, perms: JSON.stringify(workshopRolePerms(key)), workshopId: w?.id } as Partial<AppRole>));
      else if (!old.workshopId && w) { old.workshopId = w.id; await this.roles.save(old); }
    }
    // users saved before "many roles": their single role becomes the list
    for (const u of await this.users.find()) if (!Array.isArray(u.roles) || !u.roles.length) { u.roles = [u.role]; await this.users.save(u); }
    if ((await this.users.count()) === 0) {
      const first = process.env.ADMIN_PASSWORD || randomBytes(9).toString('base64url');
      if (!process.env.ADMIN_PASSWORD) console.log(`\nIlkinji giriş: ${process.env.ADMIN_USERNAME || 'admin'} / ${first} (girende çalşyň)\n`);
      await this.users.save(this.users.create({ username: process.env.ADMIN_USERNAME || 'admin', fullName: 'Administrator', role: 'admin', active: true, mustChangePassword: true, passwordHash: bcrypt.hashSync(first, 10) }));
    }
  }
}
