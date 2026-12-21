import { cacheLatest, cacheKey, history, mongo, newest, redis, rows, sql } from './db';

function quantiles(values: number[]) {
  const ordered = [...values].sort((a,b)=>a-b);
  const percentile = (p:number) => Number(ordered[Math.ceil(ordered.length * p)-1].toFixed(3));
  return { p50:percentile(.5), p95:percentile(.95), p99:percentile(.99) };
}

async function main() {
  const org = 'atlas';
  const vehicle = 'AMR-002';
  const current = await newest(org,vehicle);
  if(!current) throw new Error('Seed telemetry before collecting evidence');
  const mysqlPlan = await rows(`EXPLAIN SELECT id,vehicle,title FROM incidents
    WHERE org=? AND status=? ORDER BY updated DESC LIMIT 25`,[org,'OPEN']);
  const mongoPlan = await history.find({org,vehicle,observedAt:{$gte:new Date(Date.now()-86400000).toISOString()}})
    .sort({observedAt:-1,sequence:-1,eventId:-1}).limit(50).explain('executionStats');
  await cacheLatest(current);
  const key = cacheKey(org,vehicle);
  async function cached() {
    const value = await redis.get(key);
    if (!value || JSON.parse(value).eventId !== current?.eventId) throw new Error('Projection changed during benchmark');
  }
  async function durable() {
    if ((await newest(org,vehicle))?.eventId !== current?.eventId) throw new Error('History changed during benchmark');
  }
  for(let i=0;i<20;i++){await cached();await durable();}
  const cacheTimings:number[] = [];
  const durableTimings:number[] = [];
  async function measure(fn:()=>Promise<void>,values:number[]) {
    const started=performance.now();
    await fn();
    values.push(performance.now()-started);
  }
  for(let i=0;i<150;i++){
    if(i%2===0){await measure(cached,cacheTimings);await measure(durable,durableTimings);}
    else{await measure(durable,durableTimings);await measure(cached,cacheTimings);}
  }
  console.log(JSON.stringify({mysqlPlan,mongoPlan,latestReadingComparisonMs:{
    samplesPerPath:150,cache:quantiles(cacheTimings),durable:quantiles(durableTimings)
  }},null,2));
}
void main().catch(error=>{console.error(error.message);process.exitCode=1;}).finally(async()=>{
  redis.disconnect();
  await Promise.allSettled([sql.end(),mongo.close()]);
});
