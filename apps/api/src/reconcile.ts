import { cacheKey, cacheLatest, history, mongo, newest, redis, rows, sql } from './db';
import { config } from './config';
import { setTimeout as delay } from 'node:timers/promises';

const org = process.argv[2] ?? 'boreal';
const repair = process.argv.includes('--repair-cache');
const demonstrate = process.argv.includes('--demonstrate-cache-miss');
async function request(url: string, options: RequestInit = {}) {
  const response = await fetch(url,{...options,signal:AbortSignal.timeout(3500)});
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}
async function run() {
  const registry = await rows('SELECT id,zone FROM vehicles WHERE org=? ORDER BY id LIMIT 300',[org]);
  if (!registry.length) throw new Error('Organization has no registry records');
  for (let attempt=0; redis.status!=='ready' && attempt<20; attempt++) await delay(100);
  if (redis.status!=='ready') throw new Error('Redis is not ready for reconciliation');
  if (demonstrate) {
    if (org !== 'boreal' || !repair) throw new Error('Demonstration requires boreal and --repair-cache');
    const demoKey = cacheKey(org,'BLR-001');
    await redis.del(demoKey, demoKey + ':order');
  }
  const cache = [];
  for (const vehicle of registry) {
    const item = await newest(org,vehicle.id);
    if (!item) continue;
    const key = cacheKey(org,vehicle.id);
    const before = await redis.get(key);
    const current = before ? JSON.parse(before) : null;
    if (current?.eventId === item.eventId) continue;
    if (repair) {
      const marker = await redis.get(key + ':order');
      await redis.eval(`
        local current = redis.call('GET', KEYS[1])
        local marker = redis.call('GET', KEYS[2])
        if ((not current and ARGV[1] == '') or current == ARGV[1])
          and ((not marker and ARGV[2] == '') or marker == ARGV[2]) then
          redis.call('DEL', KEYS[1], KEYS[2])
        end`,2,key,key + ':order',before ?? '',marker ?? '');
      await cacheLatest(item);
    }
    const after = await redis.get(key);
    cache.push({ vehicle:vehicle.id, expected:item.eventId, before:current?.eventId ?? null,
      after:after ? JSON.parse(after).eventId : null });
  }
  const batch = await rows(`SELECT id,payload FROM outbox WHERE org=? AND sent IS NOT NULL
    AND sent<UTC_TIMESTAMP(3)-INTERVAL 10 SECOND ORDER BY id DESC LIMIT 100`,[org]);
  let search: unknown = { available:false };
  try {
    const indexed = batch.length && config.ELASTIC_URL
      ? await request(config.ELASTIC_URL + '/strata-events/_mget',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ids:batch.map(row=>org+'/outbox-'+row.id)})})
      : { docs:[] };
    search = { checked:batch.length, differences:indexed.docs.flatMap((doc: { found:boolean; _source?: { version?:number } },index:number) =>
      !doc.found || doc._source?.version !== batch[index].payload.version
        ? [{id:batch[index].id,found:doc.found,expectedVersion:batch[index].payload.version,version:doc._source?.version}]
        : []) };
  } catch { /* Disabled or unavailable profile. */ }
  let graph: unknown = { available:false };
  try {
    if (config.GRAPH_URL) {
      const missing:string[] = [];
      for(const vehicle of registry){
        const result = await request(config.GRAPH_URL+'/dependencies?'+new URLSearchParams({org,vehicle:vehicle.id}));
        if(!result.dependencies.some((item: {name:string; affected:string[]}) =>
          item.name===vehicle.zone+' charging bus' && item.affected.includes(vehicle.id))) missing.push(vehicle.id);
      }
      graph = {checked:registry.length,missing};
    }
  } catch { /* Disabled or unavailable profile. */ }
  console.log(JSON.stringify({org,registry:registry.length,historyDocuments:await history.countDocuments({org}),
    cache,search,graph},null,2));
}
void run().catch(error=>{console.error(error.message);process.exitCode=1;}).finally(async()=>{
  redis.disconnect();
  await Promise.allSettled([sql.end(),mongo.close()]);
});
