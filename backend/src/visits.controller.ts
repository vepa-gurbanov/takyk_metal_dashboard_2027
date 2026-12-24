import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard, RolesGuard } from './auth/auth';
import { readSession, take } from './auth/session';
import { User } from './entities';
import { VisitLog } from './visit-log';

@Controller('visits')
export class VisitsController {
  constructor(private log: VisitLog, private jwt: JwtService, @InjectRepository(User) private users: Repository<User>) {}

  /** sent by every page when it opens, also before signing in. The address and the user come from the server's side, never from the body. */
  @Post() @HttpCode(204)
  async add(@Req() req: any, @Body() b: any) {
    take('v:' + req.ip, 600);
    let user = '';
    try { const p = await this.jwt.verifyAsync(readSession(req)); const u = p.purpose ? null : await this.users.findOneBy({ id: p.id }); if (u?.active && u.sessionVersion === p.sv) user = u.fullName; } catch { /* not signed in */ }
    this.log.add(req, 'view', { user, path: b?.path, ref: b?.ref, screen: b?.screen, tz: b?.tz, touch: b?.touch });
  }

  /** the administrator only (RolesGuard) */
  @Get() @UseGuards(JwtAuthGuard, RolesGuard)
  list() {
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const today = this.log.since(midnight.getTime()); const people = (rs: { ip: string; ua: string }[]) => new Set(rs.map(r => r.ip + '|' + r.ua)).size;
    return { days: this.log.days, online: people(this.log.since(Date.now() - 5 * 60_000).filter(r => r.kind !== 'fail')), visitors: people(today), views: today.filter(r => r.kind === 'view').length, fails: today.filter(r => r.kind === 'fail').length, rows: this.log.list(5000) };
  }
}
