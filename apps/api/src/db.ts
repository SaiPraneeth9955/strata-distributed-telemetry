import mysql, { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { MongoClient } from 'mongodb';
import Redis from 'ioredis';
import { config } from './config';
import { hashPassword } from './password';
import { upgradeSchema } from './schema';

export const sql = mysql.createPool({
  host: config.MYSQL_HOST, database: 'strata', user: 'strata', password: config.MYSQL_PASSWORD,
  timezone: 'Z', connectionLimit: 12, queueLimit: 64, connectTimeout: 4000
});
export const mongo = new MongoClient(config.MONGO_URL, { serverSelectionTimeoutMS: 3500, maxPoolSize: 20 });
export const history = mongo.db().collection<Reading>('telemetry');
export const redis = new Redis(config.REDIS_URL, { connectTimeout: 1500, maxRetriesPerRequest: 0, enableOfflineQueue: false });
redis.on('error', () => { /* Redis is optional for reads. Health reports its status. */ });

export interface Reading {
  eventId: string; schemaVersion: 1 | 2; org: string; vehicle: string; facility: string; zone: string;
  sensor: string; sequence: number; observedAt: string; ingestedAt: string; correlationId: string;
  battery: number; temperature: number; speed: number; load: number;
  position: { x: number; z: number }; componentState: 'nominal' | 'degraded' | 'disconnected';
  processedAt: string; anomalies: Anomaly[]; expiresAt?: Date;
}
export interface Anomaly {
  kind: string; severity: 'warning' | 'critical'; component: string; observed: number; threshold: number; reason: string;
}
export type Row = RowDataPacket & Record<string, any>;
export async function rows(
  query: string, values: (string | number | null | Date)[] = [], client: typeof sql | PoolConnection = sql
) {
  return (await client.execute<Row[]>(query, values))[0];
}
export async function transaction<T>(work: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const connection = await sql.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export const zones = ['North Receiving', 'Bulk Storage', 'Assembly Transfer', 'Outbound Dock', 'Charging Yard'];
export async function bootstrap() {
  await upgradeSchema(sql);
  await Promise.all([
    history.createIndex({ eventId: 1 }, { unique: true }),
    history.createIndex({ org: 1, vehicle: 1, observedAt: -1, sequence: -1, eventId: -1 }),
    history.createIndex({ org: 1, ingestedAt: -1 }),
    history.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  ]);
  const password = await hashPassword(config.DEMO_PASSWORD);
  await transaction(async db => {
    for (const [org, name, facility, count] of [
      ['atlas', 'Atlas Material Systems', 'Meridian Works', 32],
      ['boreal', 'Boreal Logistics', 'Northline Terminal', 8]
    ] as const) {
      await db.execute('INSERT IGNORE INTO organizations VALUES (?,?)', [org, name]);
      await db.execute('INSERT IGNORE INTO facilities VALUES (?,?,?)', [org, org + '-01', facility]);
      for (const [role, person] of [['admin','Morgan Lee'], ['engineer','Alex Rivera'], ['viewer','Taylor Chen']]) {
        await db.execute('INSERT IGNORE INTO users VALUES (?,?,?,?,?,?)',
          [org + '-' + role, org, role + '@' + org + '.test', person, password, role]);
      }
      for (let index = 1; index <= count; index++) {
        const id = (org === 'atlas' ? 'AMR-' : 'BLR-') + String(index).padStart(3, '0');
        const baseline = index % 16 === 0 ? 'maintenance' : index % 13 === 0 ? 'offline' : 'healthy';
        const zone = zones[(index - 1) % zones.length];
        const model = ['Carrier M4', 'Tug T2', 'Stacker S3'][(index - 1) % 3];
        await db.execute('INSERT IGNORE INTO vehicles VALUES (?,?,?,?,?,?,?)',
          [org,id,org + '-01',zone,model + ' / ' + id.slice(-3),model,baseline]);
      }
    }
  });
}

const order = { observedAt: -1, sequence: -1, eventId: -1 } as const;
export function newest(org: string, vehicle: string) {
  return history.findOne({ org, vehicle }, { sort: order });
}
export function cacheKey(org: string, vehicle: string) { return 'latest:' + org + ':' + vehicle; }
export async function latest(org: string, vehicle: string): Promise<Reading | null> {
  try {
    const cached = await redis.get(cacheKey(org, vehicle));
    if (cached) return JSON.parse(cached);
  } catch { /* Read through to durable history. */ }
  const item = await newest(org, vehicle);
  if (item) await cacheLatest(item);
  return item;
}
export async function cacheLatest(item: Reading) {
  const key = [item.observedAt, String(item.sequence).padStart(16, '0'), item.eventId].join('/');
  try {
    await redis.eval(`
      local current = redis.call('GET', KEYS[1])
      if not current or current < ARGV[1] then
        redis.call('SET', KEYS[1], ARGV[1], 'EX', 120)
        redis.call('SET', KEYS[2], ARGV[2], 'EX', 120)
      end`, 2, cacheKey(item.org,item.vehicle) + ':order', cacheKey(item.org,item.vehicle), key, JSON.stringify(item));
  } catch { /* Availability is reported separately and history remains queryable. */ }
}
