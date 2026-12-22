import { CanActivate, Controller, ExecutionContext, ForbiddenException, Get, Injectable, Post, Body, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { AppRole, Asset, Attendance, ClientPayment, Employee, EmployeeAdjust, EmployeeAdvance, Expense, MoneyRequest, Order, Project, Purchase, StockIssue, SupplierPayment, User, WorkshopPayment } from '../entities';
import { accessOf, bodyAllowed, canDo, rowAllowed } from '../access';

/** table behind each route, for the workshop check of changes */
const ROUTE_ENT: Record<string, any> = { purchases: Purchase, orders: Order, projects: Project, employees: Employee, 'money-requests': MoneyRequest, 'supplier-payments': SupplierPayment,
  'workshop-payments': WorkshopPayment, 'client-payments': ClientPayment, assets: Asset, expenses: Expense, issues: StockIssue, attendance: Attendance, advances: EmployeeAdvance, 'employee-adjust': EmployeeAdjust };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private jwt: JwtService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const h: string = req.headers['authorization'] || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) throw new UnauthorizedException();
    try { req.user = await this.jwt.verifyAsync(token); } catch { throw new UnauthorizedException(); }
    return true;
  }
}
/** Names of records that every signed-in user may read, because drop-downs need them. */
const SHARED_LISTS = ['workshops', 'workshop-names', 'suppliers', 'clients', 'projects', 'users'];
const REPORT_PAGE: Record<string, string> = { summary: 'dashboard', yearly: 'dashboard', workshop: 'workshops', settlements: 'reports', persons: 'reports', warehouse: 'warehouse' };

/** Checks every request against the permissions of all the user's roles (read fresh from the database) and his workshops. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(@InjectRepository(User) private users: Repository<User>, @InjectRepository(AppRole) private roles: Repository<AppRole>, private ds: DataSource) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const u = await this.users.findOneBy({ id: req.user.id });
    if (!u || !u.active) throw new UnauthorizedException();
    const a = await accessOf(u, this.roles); req.access = a; req.user.role = a.isAdmin ? 'admin' : u.role;
    if (a.isAdmin) return true;

    const parts: string[] = String(req.route.path).split('/').filter(Boolean);
    const [root, second] = parts;
    const read = req.method === 'GET';
    const deny = () => { throw new ForbiddenException('Rugsat ýok'); };
    if (read && parts.length === 1 && SHARED_LISTS.includes(root)) return true;
    if (['roles', 'users', 'workshops'].includes(root)) deny();   // only the administrator changes these

    let page = root;
    if (root === 'reports') page = second === 'partners' ? String(req.params.kind) : REPORT_PAGE[second];
    if (root === 'issues') page = 'warehouse';
    if (root.startsWith('foreign')) page = 'foreign';
    if (root === 'attendance' || root === 'advances' || root === 'employee-adjust') page = 'employees';
    const last = parts[parts.length - 1];
    const action = read ? 'view' : req.method === 'DELETE' ? 'delete' : req.method === 'PUT' || last === 'buy' ? 'edit' : ['confirm', 'deny', 'decision'].includes(last) ? 'confirm' : 'add';
    if (!canDo(a, page, action)) deny();
    // a user tied to workshops may only change rows of his workshops
    const ent = ROUTE_ENT[root];
    if (a.scope && !read && ent) {
      if (req.params?.id && /^\d+$/.test(req.params.id) && !(await rowAllowed(this.ds, a.scope, ent, +req.params.id))) throw new ForbiddenException('Bu ýazgy siziň sehiňize degişli däl');
      if (!(await bodyAllowed(this.ds, a.scope, ent, req.body))) throw new ForbiddenException('Diňe öz sehiňiz üçin ýazyp bilersiňiz');
    }
    return true;
  }
}

@Controller('auth')
export class AuthController {
  constructor(private jwt: JwtService, @InjectRepository(User) private users: Repository<User>, @InjectRepository(AppRole) private roles: Repository<AppRole>) {}
  private async profile(u: User) {
    const a = await accessOf(u, this.roles);
    return { id: u.id, username: u.username, fullName: u.fullName, role: a.isAdmin ? 'admin' : u.role, roles: a.roles, roleName: a.roleNames.join(', ') || u.role, perms: a.perms, workshops: a.scope };
  }
  @Post('login')
  async login(@Body() b: { username: string; password: string }) {
    const u = await this.users.findOne({ where: { username: (b.username || '').trim() } });
    if (!u || !u.active || !bcrypt.compareSync(b.password || '', u.passwordHash)) throw new UnauthorizedException('Ulanyjy ady ýa-da parol ýalňyş');
    return { token: await this.jwt.signAsync({ id: u.id, role: u.role }), user: await this.profile(u) };
  }
  @Get('me') @UseGuards(JwtAuthGuard)
  async me(@Req() req: any) {
    const u = await this.users.findOneBy({ id: req.user.id });
    if (!u || !u.active) throw new UnauthorizedException();
    return this.profile(u);
  }
}
