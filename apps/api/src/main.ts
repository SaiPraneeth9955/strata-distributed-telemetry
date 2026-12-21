import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { AuthController } from './auth';
import { AccountsController } from './accounts';
import { HeartbeatMonitor } from './heartbeat';
import { IncidentController } from './incidents';
import { OperationsController } from './operations';
import { Pipeline, report } from './pipeline';
import { config } from './config';
import {start} from '../../../packages/tracing.cjs';

@Module({ controllers: [AuthController, AccountsController, IncidentController, OperationsController], providers: [Pipeline,HeartbeatMonitor] })
class AppModule {}

async function main() {
  start('strata-api');
  const app = await NestFactory.create(AppModule, { bodyParser: false, logger: ['error','warn'] });
  app.setGlobalPrefix('api');
  app.use(json({ limit: '256kb' }));
  app.use((req: Request,res: Response,next: NextFunction) => {
    const candidate = req.headers['x-correlation-id'];
    const id = typeof candidate === 'string' && /^[\w-]{1,80}$/.test(candidate) ? candidate : randomUUID();
    res.setHeader('x-correlation-id',id);
    res.setHeader('Cache-Control','no-store');
    const started = performance.now();
    res.on('finish',() => {
      if (res.statusCode >= 400 || req.method !== 'GET') report('http.request',{
        correlationId: id, method: req.method, route: req.path, status: res.statusCode,
        durationMs: Math.round(performance.now() - started)
      });
    });
    next();
  });
  app.use('/api/auth/login', rateLimit({ windowMs: 60_000, limit: config.AUTH_LOGIN_PER_MINUTE, standardHeaders: 'draft-8', legacyHeaders: false }));
  app.use('/api/auth/refresh', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }));
  app.use('/api/ingest', rateLimit({ windowMs: 1000, limit: 35, standardHeaders: 'draft-8', legacyHeaders: false }));
  const info = new DocumentBuilder().setTitle('Strata Operations API').setVersion('1.0').addBearerAuth().build();
  SwaggerModule.setup('api/docs',app,SwaggerModule.createDocument(app,info));
  app.enableShutdownHooks();
  await app.listen(config.PORT,'0.0.0.0');
  report('api.listening',{ port:config.PORT });
}
void main().catch(error => {
  report('api.start_failure',{ error: error instanceof Error ? error.message : 'Unknown error' });
  process.exit(1);
});
