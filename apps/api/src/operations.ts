import {
  Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Query, Req, Res, ServiceUnavailableException
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { identity, operator, parse, serviceToken } from './auth';
import { config } from './config';
import { history, latest, mongo, redis, rows, sql } from './db';
import { Pipeline, readingInput } from './pipeline';
import { heartbeatSnapshot, heartbeatStatus } from './heartbeat';
import topics from '../../../packages/contracts/topics.json';
import {span} from '../../../packages/tracing.cjs';

const scenario = z.enum(['thermal','battery','disconnect','component','duplicate','normal']);
const selector = z.object({ vehicle: z.string().regex(/^[A-Z]{3}-\d{3}$/), scenario });
const deliverySchema = z.object({
  org: z.string().max(24), id: z.uuid(), eventId: z.string().regex(/^outbox-[1-9][0-9]{0,18}$/), channel: z.enum(['operations','escalation'])
});
function boundedFetch(url: string, init: RequestInit = {}) {
  return fetch(url, { ...init, signal: AbortSignal.timeout(2700) });
}
async function remoteStatus(url: string) {
  try {
    const response = await boundedFetch(url);
    return { up: response.ok, reported: await response.json() };
  } catch { return { up: false }; }
}

@ApiTags('Fleet and operations') @ApiBearerAuth()
@Controller()
export class OperationsController {
  constructor(private readonly pipeline: Pipeline) {}

  @Get('live') live() { return { up: true }; }

  @Get('metrics')
  async metrics(@Res() res: Response) {
    const metrics = this.pipeline.metrics;
    const broker = await this.pipeline.brokerHealth();
    const values: [string, number | null | undefined][] = [
      ['strata_ingest_accepted_total',metrics.accepted],
      ['strata_business_processed_total',metrics.processed],
      ['strata_duplicate_deliveries_total',metrics.duplicate],
      ['strata_business_failures_total',metrics.failures],
      ['strata_last_processing_latency_ms',metrics.lastLatencyMs],
      ['strata_raw_consumer_lag',broker.rawLag],
      ['strata_business_consumer_lag',broker.processedLag],
      ['strata_dead_letter_offset_span',broker.deadLetterOffsetSpan]
    ];
    res.type('text/plain').send(values.filter(([, value]) => value != null)
      .map(([name,value]) => name + ' ' + value).join('\n') + '\n');
  }

  @Get('ready')
  async ready() {
    if (!this.pipeline.ready) throw new ServiceUnavailableException('Kafka consumer is joining');
    await Promise.all([rows('SELECT 1'),mongo.db().command({ ping: 1 })]);
    return { ready: true };
  }

  @Get('health')
  async health(@Req() req: Request) {
    await identity(req);
    const results = await Promise.allSettled([
      rows('SELECT 1'), mongo.db().command({ ping: 1 }), redis.ping(), this.pipeline.brokerHealth(),
      remoteStatus(config.PROCESSOR_URL + '/health'), remoteStatus(config.ELASTIC_URL + '/_cluster/health'),
      remoteStatus(config.GRAPH_URL + '/health'), rows('SELECT COUNT(*) AS pending FROM outbox WHERE sent IS NULL')
    ]);
    function value(index: number) {
      const result = results[index];
      return result.status === 'fulfilled' ? result.value : null;
    }
    return {
      api: this.pipeline.ready, mysql: !!value(0), mongo: !!value(1), redis: value(2) === 'PONG',
      kafka: value(3), processor: value(4), search: value(5), graph: value(6),
      outboxPending: (value(7) as { pending: number }[] | null)?.[0]?.pending ?? null,
      metrics: this.pipeline.metrics
    };
  }

  @Get('facilities')
  async facilities(@Req() req: Request) {
    return rows('SELECT id,name FROM facilities WHERE org=? ORDER BY name', [(await identity(req)).org]);
  }

  @Get('operators')
  async operators(@Req() req: Request) {
    return rows(`SELECT u.id,u.name,u.role FROM users u LEFT JOIN account_settings a ON a.user_id=u.id
      WHERE u.org=? AND u.role<>'viewer' AND COALESCE(a.enabled,1)=1 ORDER BY u.name`, [(await identity(req)).org]);
  }

  @Get('fleet/heartbeats')
  async heartbeats(@Req() req:Request) {return heartbeatSnapshot((await identity(req)).org);}

  @Get('fleet')
  async fleet(@Req() req: Request) {
    const org = (await identity(req)).org;
    const vehicles = await rows(`SELECT v.*,f.name AS facility_name FROM vehicles v JOIN facilities f
      ON f.org=v.org AND f.id=v.facility WHERE v.org=? ORDER BY v.id LIMIT 300`, [org]);
    return Promise.all(vehicles.map(async vehicle => {
      const telemetry = await latest(org, vehicle.id);
      const status = vehicle.baseline === 'maintenance' ? 'maintenance'
        : !telemetry ? vehicle.baseline
        : telemetry.componentState === 'disconnected' || heartbeatStatus(vehicle.baseline,telemetry.observedAt,Date.now())==='offline'
          ? 'offline' : telemetry.anomalies.length ? 'degraded' : 'healthy';
      return { ...vehicle, status, telemetry };
    }));
  }

  @Get('fleet/:vehicle')
  async vehicle(@Req() req: Request, @Param('vehicle') vehicle: string) {
    const org = (await identity(req)).org;
    const [registered] = await rows('SELECT * FROM vehicles WHERE org=? AND id=?', [org,vehicle]);
    if (!registered) throw new NotFoundException('Vehicle not found');
    return { ...registered, org, zone: String(registered.zone), telemetry: await latest(org,vehicle) };
  }

  @Get('fleet/:vehicle/history')
  async vehicleHistory(@Req() req: Request, @Param('vehicle') vehicle: string,
    @Query('from') from?: string, @Query('to') to?: string, @Query('limit') limit?: string) {
    const registered = await this.vehicle(req,vehicle);
    const date = z.iso.datetime().transform(value => new Date(value).toISOString());
    const start = parse(date,from ?? new Date(Date.now() - 86400_000).toISOString());
    const end = parse(date,to ?? new Date().toISOString());
    const take = parse(z.coerce.number().int().min(1).max(2000),limit ?? 240);
    return (await history.find({ org: registered.org, vehicle, observedAt: { $gte: start, $lte: end } })
      .sort({ observedAt: -1, sequence: -1, eventId: -1 }).limit(take).toArray()).reverse();
  }

  @Get('summary')
  async summary(@Req() req: Request) {
    const user = await identity(req);
    const cutoff = new Date(Date.now() - 60_000).toISOString();
    const [fleet, incidents, lastMinute] = await Promise.all([
      this.fleet(req),
      rows(`SELECT COUNT(*) active, COALESCE(SUM(severity='critical'),0) critical
        FROM incidents WHERE org=? AND status<>'RESOLVED'`,[user.org]),
      history.countDocuments({ org: user.org, ingestedAt: { $gte: cutoff } })
    ]);
    return { count: fleet.length, healthy: fleet.filter(v => v.status === 'healthy').length,
      offline: fleet.filter(v => v.status === 'offline').length, critical: Number(incidents[0].critical),
      active: Number(incidents[0].active), lastMinute, rate: lastMinute/60 };
  }

  @Get('live/stream')
  async stream(@Req() req: Request, @Res() res: Response) {
    const user = await identity(req);
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    // Invalidation only. Clients refetch their tenant-scoped resources.
    res.write('event: ready\ndata: {}\n\n');
    let previous = '';
    let busy = false;
    const timer = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        await identity(req);
        const [last] = await rows('SELECT MAX(id) AS id FROM outbox WHERE org=?', [user.org]);
        const newest = await history.findOne({ org: user.org }, { sort: { ingestedAt: -1 }, projection: { eventId: 1 } });
        const marker = String(last.id) + '/' + (newest?.eventId ?? '');
        if (marker !== previous) {
          previous = marker;
          if (!res.write('event: change\ndata: {}\n\n')) res.end();
        } else if (!res.write(': keepalive\n\n')) res.end();
      } catch { res.end(); }
      finally { busy = false; }
    }, 2500);
    const deadline = setTimeout(() => res.end(), 45_000);
    res.on('close', () => { clearInterval(timer); clearTimeout(deadline); });
  }

  @Post('ingest/:org') @HttpCode(202)
  async ingest(@Req() req: Request, @Param('org') org: string, @Body() raw: unknown) {
    serviceToken(req, config.INGEST_TOKEN);
    const batch = parse(z.array(readingInput).min(1).max(100), raw);
    const vehicles = await rows('SELECT id,facility,zone FROM vehicles WHERE org=?', [org]);
    const registry = new Map(vehicles.map(vehicle => [vehicle.id,vehicle]));
    const now = new Date();
    const normalized = batch.map(event => {
      const vehicle = registry.get(event.vehicle);
      const observed = new Date(event.observedAt);
      if (!vehicle) throw new NotFoundException('Vehicle not found');
      if (observed.getTime() - now.getTime() > 30_000) {
        parse(z.literal('observed timestamp must be within 30 seconds of now'),event.observedAt);
      }
      return { ...event, org, facility: vehicle.facility, zone: vehicle.zone,
        observedAt: observed.toISOString(), ingestedAt: now.toISOString(), correlationId: event.correlationId ?? event.eventId };
    });
    await this.pipeline.publish(normalized,req.headers);
    return { accepted: normalized.length };
  }

  @Post('simulation') @HttpCode(202)
  async simulate(@Req() req: Request, @Body() raw: unknown) {
    const { org } = await operator(req);
    const input = parse(selector,raw);
    const [vehicle] = await rows('SELECT id,facility,zone FROM vehicles WHERE org=? AND id=?',[org,input.vehicle]);
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    const { randomUUID } = await import('node:crypto');
    const now = new Date();
    const prior = await latest(org,input.vehicle);
    const event = {
      eventId: randomUUID(), schemaVersion: 2 as const, org, vehicle: vehicle.id, facility: vehicle.facility,
      zone: vehicle.zone, sensor: 'powertrain', sequence: (prior?.sequence ?? 0) + 1,
      observedAt: now.toISOString(), ingestedAt: now.toISOString(), correlationId: randomUUID(),
      battery: input.scenario === 'battery' ? 7 : 76, temperature: input.scenario === 'thermal' ? 96 : 48,
      speed: input.scenario === 'disconnect' ? 0 : 2.3, load: 58,
      position: prior?.position ?? { x: 50, z: 40 },
      componentState: input.scenario === 'disconnect' ? 'disconnected' as const
        : input.scenario === 'component' ? 'degraded' as const : 'nominal' as const
    };
    await this.pipeline.publish(input.scenario === 'duplicate' ? [event,event] : [event],req.headers);
    return { eventId: event.eventId, correlationId: event.correlationId };
  }

  @Get('events')
  async search(@Req() req: Request, @Query() query: Record<string, unknown>) {
    const org = (await identity(req)).org;
    const filters = parse(z.object({
      q: z.string().max(150).optional(), vehicle: z.string().max(30).optional(),
      severity: z.enum(['critical','warning']).optional(), type: z.string().max(48).optional(),
      from: z.iso.datetime().optional(), to: z.iso.datetime().optional(),
      offset: z.coerce.number().int().min(0).max(9900).default(0)
    }),query);
    const filter: object[] = [{ term: { org } }];
    for (const field of ['vehicle','severity','type'] as const) {
      if (filters[field]) filter.push({ term: { [field]: filters[field] } });
    }
    if(filters.from||filters.to){
      const bounds={gte:filters.from,lte:filters.to};
      filter.push({bool:{minimum_should_match:1,should:[
        {range:{eventTime:bounds}},
        {bool:{filter:[{range:{observedAt:bounds}}],must_not:[{exists:{field:'eventTime'}}]}},
        {bool:{filter:[{range:{indexedAt:bounds}}],must_not:[{exists:{field:'eventTime'}},{exists:{field:'observedAt'}}]}}
      ]}});
    }
    if (!config.ELASTIC_URL) throw new ServiceUnavailableException('Search profile is unavailable');
    try {
      const response = await boundedFetch(config.ELASTIC_URL + '/strata-events/_search', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
          from: filters.offset, size: 50, sort: [{ indexedAt: 'desc' }, { eventId: 'asc' }],
          query: { bool: { filter, must: filters.q ? [
            { bool: { should: [
              { term: { correlationId: filters.q } },
              { simple_query_string: { query: filters.q, fields: ['title^2','vehicle.text','type'], default_operator: 'and' } }
            ], minimum_should_match: 1 } }
          ] : [] } }
        })
      });
      if (!response.ok) throw new Error('Search unavailable');
      const data = await response.json();
      return { total: data.hits.total.value, hits: data.hits.hits.map((hit: { _source: unknown }) => hit._source) };
    } catch { throw new ServiceUnavailableException('Search profile is unavailable or still warming up'); }
  }

  @Get('dependencies/:vehicle')
  async dependencies(@Req() req: Request, @Param('vehicle') vehicle: string, @Query('incident') incident?: string) {
    const registered = await this.vehicle(req,vehicle);
    const [reference] = await rows(`SELECT id,vehicle,created,kind,correlation_id FROM incidents
      WHERE org=? AND vehicle=? AND (? IS NULL OR id=?) ORDER BY created DESC LIMIT 1`,
      [registered.org,vehicle,incident??null,incident??null]);
    if (incident && !reference) throw new NotFoundException('Incident not found');
    try {
      const response = await boundedFetch(config.GRAPH_URL + '/dependencies?' + new URLSearchParams({
        org: registered.org, vehicle
      }));
      if (!response.ok) throw new Error('Graph unavailable');
      const graph = await response.json();
      const anchor = reference?.created ?? new Date();
      const related = await rows(`SELECT id,vehicle,title,severity,created,correlation_id,kind,evidence FROM incidents
        WHERE org=? AND created BETWEEN DATE_SUB(?, INTERVAL 15 MINUTE) AND DATE_ADD(?, INTERVAL 15 MINUTE)
        AND vehicle IN (SELECT id FROM vehicles WHERE org=? AND zone=?) ORDER BY created DESC LIMIT 100`,
        [registered.org,anchor,anchor,registered.org,registered.zone]);
      const matched = reference ? related.filter(item => item.vehicle !== vehicle &&
        item.correlation_id === reference.correlation_id && item.kind === reference.kind &&
        Math.abs(new Date(item.created).getTime()-new Date(reference.created).getTime()) <= 120_000) : [];
      const competing = reference ? related.filter(item => item.vehicle !== vehicle &&
        item.correlation_id !== reference.correlation_id &&
        Math.abs(new Date(item.created).getTime()-new Date(reference.created).getTime()) <= 120_000) : [];
      return { ...graph, related, anchor, correlationWindowMinutes: 30, matched, competing };
    } catch { throw new ServiceUnavailableException('Graph profile is unavailable'); }
  }

  @Post('notifications/deliver') @HttpCode(200)
  async delivered(@Req() req: Request, @Body() raw: unknown) {
    serviceToken(req,config.WORKFLOW_TOKEN);
    const data = parse(deliverySchema,raw);
    const [source]=await rows(`SELECT created,topic,payload FROM outbox WHERE org=? AND id=?
      AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.id'))=?`,[data.org,data.eventId.slice(7),data.id]);
    if(!source || (source.topic!==topics.incidentCreated && source.payload.action!=='escalate')
      || data.channel!==(source.payload.severity==='critical'?'escalation':'operations')) {
      throw new NotFoundException('Deliverable workflow event not found');
    }
    await span('notification.receipt',req.headers.traceparent?req.headers:source.payload.traceHeaders,()=>sql.execute(
      `INSERT INTO notifications(org,incident,delivery_key,channel)
      VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE delivery_key=delivery_key`,[data.org,data.id,data.eventId,data.channel]));
    return { delivered: true };
  }
}
