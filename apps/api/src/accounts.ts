import { Body, ConflictException, Controller, Get, NotFoundException, Param, Patch, Post, Req } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { administrator, parse } from './auth';
import { rows, transaction } from './db';
import { hashPassword } from './password';

const role = z.enum(['admin','engineer','viewer']);
const name = z.string().trim().min(1).max(100);
const password = z.string().min(12).max(128);
const create = z.object({name,email:z.email().max(150).transform(value=>value.toLowerCase()),role,password}).strict();
const update = z.object({name:name.optional(),role:role.optional(),enabled:z.boolean().optional(),password:password.optional()})
  .strict().refine(value=>Object.keys(value).length>0);

@Controller('admin/accounts')
export class AccountsController {
  @Get()
  async list(@Req() req:Request) {
    const actor = await administrator(req);
    return rows(`SELECT u.id,u.name,u.email,u.role,COALESCE(s.enabled,1) AS enabled FROM users u
      LEFT JOIN account_settings s ON s.user_id=u.id WHERE u.org=? ORDER BY u.id LIMIT 1000`,[actor.org]);
  }

  @Post()
  async create(@Req() req:Request,@Body() body:unknown) {
    const actor=await administrator(req);
    const input=parse(create,body);
    const id=randomUUID();
    const hash=await hashPassword(input.password);
    try {
      await transaction(async db=>{
        await db.execute('INSERT INTO users(id,org,email,name,password_hash,role) VALUES (?,?,?,?,?,?)',
          [id,actor.org,input.email,input.name,hash,input.role]);
        await db.execute('INSERT INTO account_audit(org,actor,target,details) VALUES (?,?,?,?)',
          [actor.org,actor.sub,id,JSON.stringify({action:'created',role:input.role})]);
      });
    } catch (error) {
      if ((error as {code?:string}).code==='ER_DUP_ENTRY') throw new ConflictException('Email is already assigned');
      throw error;
    }
    return {id};
  }

  @Patch(':id')
  async update(@Req() req:Request,@Param('id') id:string,@Body() body:unknown) {
    const actor=await administrator(req);
    const input=parse(update,body);
    const digest=input.password===undefined?null:await hashPassword(input.password);
    return transaction(async db=>{
      await rows('SELECT id FROM organizations WHERE id=? FOR UPDATE',[actor.org],db);
      const [target]=await rows(`SELECT u.role,u.name,COALESCE(s.enabled,1) AS enabled FROM users u
        LEFT JOIN account_settings s ON s.user_id=u.id WHERE u.org=? AND u.id=? FOR UPDATE`,[actor.org,id],db);
      if(!target) throw new NotFoundException('Account not found');
      const enabled=input.enabled??Boolean(target.enabled);
      const nextRole=input.role??target.role;
      if (target.enabled && target.role==='admin' && (!enabled||nextRole!=='admin')) {
        const [other]=await rows(`SELECT u.id FROM users u LEFT JOIN account_settings s ON s.user_id=u.id
          WHERE u.org=? AND u.role='admin' AND u.id<>? AND COALESCE(s.enabled,1)=1 LIMIT 1`,[actor.org,id],db);
        if(!other) throw new ConflictException('The organization needs an active administrator');
      }
      await db.execute('UPDATE users SET name=?,role=?,password_hash=COALESCE(?,password_hash) WHERE org=? AND id=?',
        [input.name??target.name,nextRole,digest,actor.org,id]);
      await db.execute('INSERT INTO account_settings(user_id,enabled) VALUES (?,?) ON DUPLICATE KEY UPDATE enabled=?',
        [id,enabled,enabled]);
      if(!enabled||nextRole!==target.role||digest) await db.execute('DELETE FROM auth_sessions WHERE user_id=?',[id]);
      await db.execute('INSERT INTO account_audit(org,actor,target,details) VALUES (?,?,?,?)',
        [actor.org,actor.sub,id,JSON.stringify({action:'updated',previousRole:target.role,role:nextRole,enabled,passwordReset:!!digest})]);
      return {id,role:nextRole,enabled};
    });
  }
}
