import { Controller, Post, Get, Req, Res, Body, UnauthorizedException, ForbiddenException, HttpCode } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { BadRequestException } from '@nestjs/common';
import { config } from './config';
import { rows, sql, transaction } from './db';
import { hashPassword, matchPassword } from './password';
import type { PoolConnection } from 'mysql2/promise';

export type Identity = { sub: string; org: string; role: 'admin' | 'engineer' | 'viewer'; name: string };
type Executor = typeof sql | PoolConnection;
const sessionName = 'strata_refresh';
const refreshAge = 8 * 3600_000;
const credentials = z.object({ email: z.email().max(150), password: z.string().min(1).max(128) });
const dummyPassword = hashPassword(randomBytes(24).toString('hex'));

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new BadRequestException(result.error.issues.map(issue => issue.path.join('.') + ': ' + issue.message));
}
function sessionClaims(req:Request):{sub:string;sid:string} {
  try {
    const auth = req.headers.authorization ?? '';
    if (!auth.startsWith('Bearer ')) throw new Error('Missing bearer token');
    const data = jwt.verify(auth.slice(7), config.JWT_SECRET, { algorithms: ['HS256'], issuer: 'strata', audience: 'strata-console' });
    if (typeof data !== 'object' || typeof data.sub!=='string' || !z.uuid().safeParse(data.sid).success) throw new Error('Invalid identity');
    return {sub:data.sub,sid:data.sid};
  } catch { throw new UnauthorizedException('Sign in to continue'); }
}
export async function identity(req:Request):Promise<Identity> {
  const claims=sessionClaims(req);
  const [user]=await rows(`SELECT u.id AS sub,u.org,u.role,u.name FROM auth_sessions s JOIN users u ON s.user_id=u.id
    LEFT JOIN account_settings a ON a.user_id=u.id
    WHERE s.id=? AND u.id=? AND s.expires>UTC_TIMESTAMP(3) AND COALESCE(a.enabled,1)=1`,[claims.sid,claims.sub]);
  if(!user)throw new UnauthorizedException('Sign in to continue');
  return {sub:user.sub,org:user.org,role:user.role,name:user.name};
}
export async function operator(req: Request) {
  const user = await identity(req);
  if (user.role === 'viewer') throw new ForbiddenException('Operations role required');
  return user;
}
export async function administrator(req:Request) {
  const user=await identity(req);
  if(user.role!=='admin')throw new ForbiddenException('Administrator role required');
  return user;
}
export function serviceToken(req: Request, expected: string) {
  const actual = Buffer.from(req.headers.authorization ?? '');
  const wanted = Buffer.from('Bearer ' + expected);
  if (actual.length !== wanted.length || !timingSafeEqual(actual, wanted)) throw new UnauthorizedException();
}
function digest(value: string) { return createHash('sha256').update(value).digest('hex'); }
function refreshToken(req: Request) {
  return req.headers.cookie?.match(/(?:^|;\s*)strata_refresh=([a-f0-9]{64})(?:;|$)/)?.[1];
}
function cookieOptions(req: Request) {
  return { httpOnly: true, sameSite: 'strict' as const, secure: req.secure, path: '/api/auth' };
}
async function newSession(db: Executor, id: string) {
  const token = randomBytes(32).toString('hex');
  const sid=randomUUID();
  await db.execute('INSERT INTO auth_sessions VALUES (?,?,?,UTC_TIMESTAMP(3)+INTERVAL 8 HOUR)',[sid,digest(token),id]);
  return {sid,token};
}
function authResponse(req: Request, res: Response, user: Identity, {sid,token}:{sid:string;token:string}) {
  res.cookie(sessionName, token, { ...cookieOptions(req), maxAge: refreshAge });
  const accessToken = jwt.sign({...user,sid}, config.JWT_SECRET, { expiresIn: '10m', issuer: 'strata', audience: 'strata-console' });
  return { accessToken, user };
}

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  @Post('login') @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const data = parse(credentials, body);
    const [user] = await rows('SELECT id AS sub,password_hash FROM users WHERE email=?', [data.email]);
    if (!await matchPassword(data.password, user?.password_hash ?? await dummyPassword) || !user) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return transaction(async db=>{
      const [current]=await rows(`SELECT u.id AS sub,u.org,u.role,u.name,u.password_hash FROM users u
        LEFT JOIN account_settings a ON a.user_id=u.id WHERE u.id=? AND COALESCE(a.enabled,1)=1 FOR UPDATE`,[user.sub],db);
      if(!current||current.password_hash!==user.password_hash)throw new UnauthorizedException('Invalid email or password');
      const {sub,org,role,name}=current;
      return authResponse(req,res,{sub,org,role,name},await newSession(db,sub));
    });
  }

  @Post('refresh') @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const prior = refreshToken(req);
    if (!prior) throw new UnauthorizedException();
    const { user, session } = await transaction(async db => {
      const [match] = await rows(`SELECT s.id AS sid,u.id AS sub,u.org,u.role,u.name FROM auth_sessions s
        JOIN users u ON s.user_id=u.id LEFT JOIN account_settings a ON a.user_id=u.id
        WHERE s.token_hash=? AND s.expires>UTC_TIMESTAMP(3) AND COALESCE(a.enabled,1)=1 FOR UPDATE`, [digest(prior)], db);
      if (!match) throw new UnauthorizedException();
      const token=randomBytes(32).toString('hex');
      await db.execute('UPDATE auth_sessions SET token_hash=? WHERE id=?',[digest(token),match.sid]);
      const { sub, org, role, name } = match;
      return { user: { sub, org, role, name }, session: {sid:match.sid,token} };
    });
    return authResponse(req, res, user, session);
  }

  @Post('logout') @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = refreshToken(req);
    if (token) await sql.execute('DELETE FROM auth_sessions WHERE token_hash=?', [digest(token)]);
    res.clearCookie(sessionName, cookieOptions(req));
  }

  @Get('me') me(@Req() req: Request) { return identity(req); }
}
