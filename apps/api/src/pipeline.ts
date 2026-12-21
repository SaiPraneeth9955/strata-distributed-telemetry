import { Injectable, OnApplicationBootstrap, OnApplicationShutdown, ServiceUnavailableException } from '@nestjs/common';
import { Kafka } from 'kafkajs';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { ResultSetHeader } from 'mysql2/promise';
import { z } from 'zod';
import { config } from './config';
import { bootstrap, cacheLatest, history, mongo, newest, redis, rows, sql, transaction, type Reading } from './db';
import topics from '../../../packages/contracts/topics.json';
import {span,stop as flushTraces} from '../../../packages/tracing.cjs';

export const readingInput = z.object({
  eventId: z.uuid(), schemaVersion: z.union([z.literal(1),z.literal(2)]),
  vehicle: z.string().regex(/^[A-Z]{3}-\d{3}$/), sensor: z.string().max(40).default('powertrain'),
  sequence: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  observedAt: z.iso.datetime(), correlationId: z.string().regex(/^[\w-]{1,80}$/).optional(),
  battery: z.number().min(0).max(100), temperature: z.number().min(-40).max(180),
  speed: z.number().min(0).max(12), load: z.number().min(0).max(100),
  position: z.object({ x: z.number().min(0).max(100), z: z.number().min(0).max(100) }),
  componentState: z.enum(['nominal','degraded','disconnected']), firmware: z.string().max(60).optional()
}).strict();

export function report(event: string, fields: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ timestamp: new Date().toISOString(), event, ...fields }));
}
function asHistory(event: Reading): Reading {
  return { ...event, expiresAt: new Date(Date.parse(event.ingestedAt) + 30 * 86400_000) };
}
function canOpenIncident(event: Reading) {
  return event.anomalies.length > 0 && Date.now() - Date.parse(event.observedAt) < 15 * 60_000;
}
@Injectable()
export class Pipeline implements OnApplicationBootstrap, OnApplicationShutdown {
  private kafka = new Kafka({ clientId: 'strata-api', brokers: config.KAFKA_BROKERS.split(','),
    connectionTimeout: 2500, requestTimeout: 8000, retry: { retries: 4 } });
  private producer = this.kafka.producer({ allowAutoTopicCreation: false });
  private consumer = this.kafka.consumer({ groupId: 'strata-business-v1', allowAutoTopicCreation: false,
    maxBytesPerPartition: 256 * 1024, maxBytes: 1024 * 1024, sessionTimeout: 45000 });
  private admin = this.kafka.admin();
  private active = false;
  private closing = false;
  private dispatcher?: ReturnType<typeof setTimeout>;
  private pending?: Promise<void>;
  private inflight = 0;
  readonly metrics = { accepted: 0, processed: 0, duplicate: 0, failures: 0, lastLatencyMs: null as number | null };

  async onApplicationBootstrap() {
    await bootstrap();
    await this.admin.connect();
    await this.admin.createTopics({ topics: Object.values(topics).map(topic => ({ topic, numPartitions: 3, replicationFactor: 1 })) });
    await this.producer.connect();
    await this.consumer.connect();
    this.consumer.on(this.consumer.events.CRASH, ({ payload }) => {
      this.active = false;
      report('consumer.crash', { restart: payload.restart, error: payload.error.message });
      if (!payload.restart && !this.closing) process.kill(process.pid,'SIGTERM');
    });
    this.consumer.on(this.consumer.events.GROUP_JOIN, () => { this.active = true; });
    await this.consumer.subscribe({ topic: topics.processed, fromBeginning: true });
    await this.consumer.run({
      partitionsConsumedConcurrently: 3, autoCommit: false, eachBatchAutoResolve: false,
      eachBatch: async ({ batch, heartbeat, isRunning, isStale, resolveOffset }) => {
        let committed: string | undefined;
        let routine: {event:Reading; offset:string;headers?:Record<string,unknown>}[] = [];
        const flush = async () => {
          if (!routine.length) return;
          await span('telemetry.persist.batch',routine[0].headers,()=>this.persistRoutine(routine.map(entry => entry.event)));
          for (const entry of routine) resolveOffset(entry.offset);
          committed = (BigInt(routine[routine.length-1].offset) + 1n).toString();
          routine = [];
          await heartbeat();
        };
        try {
          for (const message of batch.messages) {
            if (!isRunning() || isStale()) break;
            if (!message.value) throw new Error('Missing processed event payload');
            const event: Reading = JSON.parse(message.value.toString());
            if (canOpenIncident(event)) {
              await flush();
              await span('telemetry.persist.anomaly',message.headers,headers=>this.persist(event,headers));
              resolveOffset(message.offset);
              committed = (BigInt(message.offset) + 1n).toString();
              await heartbeat();
            } else {
              routine.push({event,offset:message.offset,headers:message.headers});
              if (routine.length === 64) await flush();
            }
          }
          if (isRunning() && !isStale()) await flush();
          if (committed && isRunning() && !isStale()) {
            await this.consumer.commitOffsets([{ topic: batch.topic, partition: batch.partition, offset: committed }]);
          }
        } catch (error) {
          this.metrics.failures++;
          throw error;
        }
      }
    });
    this.schedule();
  }

  async publish(items: Reading[] | Array<Omit<Reading, 'processedAt' | 'anomalies'>>, parent?:Record<string,unknown>) {
    if (this.closing || this.inflight >= 12) throw new ServiceUnavailableException('Ingestion saturated; retry with backoff');
    this.inflight++;
    try {
      await span('telemetry.publish',parent,headers=>this.producer.send({ topic: topics.raw, acks: -1, messages: items.map(item => ({
        key: item.org + '/' + item.vehicle, value: JSON.stringify(item), headers: { ...headers,correlationId: item.correlationId }
      })) }));
      this.metrics.accepted += items.length;
    } finally { this.inflight--; }
  }

  private async persistRoutine(events: Reading[]) {
    await history.bulkWrite(events.map(event=>({ updateOne: {
      filter:{ eventId:event.eventId }, update:{ $setOnInsert:asHistory(event) }, upsert:true
    } })));
    const [result] = await sql.execute<ResultSetHeader>(
      'INSERT IGNORE INTO inbox(event_id) VALUES '+events.map(()=>'(?)').join(','),
      events.map(event=>event.eventId)
    );
    const vehicles = new Map<string,Reading>();
    for (const event of events) vehicles.set(event.org + '/' + event.vehicle,event);
    await Promise.all(Array.from(vehicles.values(),async ({org,vehicle})=>{
      const current = await newest(org,vehicle);
      if (current) await cacheLatest(current);
    }));
    this.metrics.processed += result.affectedRows;
    this.metrics.duplicate += events.length - result.affectedRows;
    if (result.affectedRows) {
      this.metrics.lastLatencyMs = Math.max(0, Date.now() - Date.parse(events[events.length-1].ingestedAt));
    }
  }

  private async persist(event: Reading, traceHeaders:Record<string,string>) {
    await history.updateOne({ eventId: event.eventId }, {
      $setOnInsert: asHistory(event)
    }, { upsert: true });
    const current = await newest(event.org, event.vehicle);
    const fresh = current?.eventId === event.eventId;
    if (current) await cacheLatest(current);
    const processed = await transaction(async db => {
      const [vehicle] = await rows('SELECT id FROM vehicles WHERE org=? AND id=? FOR UPDATE', [event.org,event.vehicle], db);
      if (!vehicle) throw new Error('Processed event has no registered vehicle');
      const [seen] = await rows('SELECT event_id FROM inbox WHERE event_id=?', [event.eventId], db);
      if (seen) return false;
      await db.execute('INSERT INTO inbox(event_id) VALUES (?)', [event.eventId]);
      if (!fresh || !canOpenIncident(event)) return true;
      for (const anomaly of event.anomalies) {
        const [related] = await rows(`SELECT id FROM incidents WHERE org=? AND vehicle=? AND kind=?
          AND (status<>'RESOLVED' OR updated>=UTC_TIMESTAMP(3) - INTERVAL 10 MINUTE) LIMIT 1`,
          [event.org,event.vehicle,anomaly.kind], db);
        if (related) continue;
        const id = randomUUID();
        const payload = { org: event.org, id, vehicle: event.vehicle, correlationId: event.correlationId, traceHeaders,
          sourceId: event.eventId, title: anomaly.reason, severity: anomaly.severity, status: 'OPEN', version: 1 };
        await db.execute(`INSERT INTO incidents(org,id,vehicle,correlation_id,source_id,kind,title,severity,status,evidence)
          VALUES (?,?,?,?,?,?,?,?,?,?)`, [event.org,id,event.vehicle,event.correlationId,event.eventId,anomaly.kind,
          anomaly.reason,anomaly.severity,'OPEN',JSON.stringify(anomaly)]);
        await db.execute('INSERT INTO incident_audit(org,incident,action,details) VALUES (?,?,?,?)',
          [event.org,id,'created',JSON.stringify({ sourceId: event.eventId, correlationId: event.correlationId })]);
        await db.execute('INSERT INTO outbox(org,vehicle,topic,payload) VALUES (?,?,?,?)',
          [event.org,event.vehicle,topics.incidentCreated,JSON.stringify(payload)]);
      }
      return true;
    });
    if (!processed) { this.metrics.duplicate++; return; }
    this.metrics.processed++;
    this.metrics.lastLatencyMs = Math.max(0, Date.now() - Date.parse(event.ingestedAt));
    if (event.anomalies.length) report('telemetry.anomaly', {
      eventId: event.eventId, correlationId: event.correlationId, anomalies: event.anomalies.length,
      processingLatencyMs: this.metrics.lastLatencyMs
    });
  }

  private schedule() {
    if (this.closing) return;
    this.dispatcher = setTimeout(() => {
      this.pending = this.dispatch().finally(() => this.schedule());
    }, 750);
  }

  private async dispatch() {
    try {
      const batch = await rows('SELECT id,org,vehicle,topic,payload,created FROM outbox WHERE sent IS NULL ORDER BY id LIMIT 32');
      for (const item of batch) {
        await span('outbox.publish',item.payload.traceHeaders,headers=>this.producer.send({ topic: item.topic, acks: -1, messages: [{
          key: item.org + '/' + item.vehicle,
          headers,
          value: JSON.stringify({ ...item.payload, eventId: 'outbox-' + item.id, type: item.topic,
            eventTime:item.created.toISOString() })
        }] }));
        await sql.execute('UPDATE outbox SET sent=UTC_TIMESTAMP(3) WHERE id=? AND sent IS NULL', [item.id]);
      }
    } catch (error) {
      report('outbox.retry', { error: error instanceof Error ? error.message : 'Unknown error' });
      await delay(500 + Math.random() * 500);
    }
  }

  get ready() { return this.active && !this.closing; }
  async brokerHealth() {
    try {
      const [raw, processed, dlq] = await Promise.all([
        this.lag(topics.raw, 'strata-processor-v1'), this.lag(topics.processed,'strata-business-v1'),
        this.admin.fetchTopicOffsets(topics.dlq)
      ]);
      return { up: true, rawLag: raw, processedLag: processed,
        deadLetterOffsetSpan: dlq.reduce((sum, offset) => sum + Number(BigInt(offset.high) - BigInt(offset.low)),0) };
    } catch { return { up: false }; }
  }
  private async lag(topic: string, groupId: string) {
    const [ends, groups] = await Promise.all([
      this.admin.fetchTopicOffsets(topic), this.admin.fetchOffsets({ groupId, topics: [topic] })
    ]);
    return ends.reduce((total, row) => {
      const committed = groups[0]?.partitions.find(partition => partition.partition === row.partition)?.offset;
      return total + Math.max(0, Number(BigInt(row.high) - BigInt(committed && committed !== '-1' ? committed : row.low)));
    },0);
  }

  async onApplicationShutdown() {
    this.closing = true;
    clearTimeout(this.dispatcher);
    await Promise.allSettled([this.consumer.disconnect(), this.pending]);
    await Promise.allSettled([this.admin.disconnect(), this.producer.disconnect(), sql.end(), mongo.close()]);
    redis.disconnect();
    await flushTraces();
  }
}
