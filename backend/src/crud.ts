import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard, RolesGuard } from './auth/auth';

const clean = (b: any) => {
  const o = { ...(b || {}) };
  delete o.id; delete o.confirmed; delete o.confirmDate; // confirmation only through /confirm
  for (const k of Object.keys(o)) if (o[k] === '') o[k] = null;
  return o;
};

/** Generic list/create/update/delete controller for simple tables. */
export function crud(path: string, entity: any) {
  @Controller(path)
  @UseGuards(JwtAuthGuard, RolesGuard)
  class CrudController {
    constructor(@InjectRepository(entity) readonly repo: Repository<any>) {}
    @Get() list() { return this.repo.find({ order: { id: 'DESC' } }); }
    @Get(':id') one(@Param('id') id: string) { return this.repo.findOneBy({ id: +id }); }
    @Post()
    create(@Body() b: any) { return this.repo.save(this.repo.create(clean(b))); }
    @Put(':id')
    async update(@Param('id') id: string, @Body() b: any) { await this.repo.update(+id, clean(b)); return this.repo.findOneBy({ id: +id }); }
    @Delete(':id')
    async remove(@Param('id') id: string) { await this.repo.delete(+id); return { ok: true }; }
  }
  return CrudController;
}
