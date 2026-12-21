import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { generate } from '../apps/simulator/scenario.mjs';
import { ingestResponse, json, login, until, sleep } from '../scripts/client.mjs';

const count=Number(process.env.STRATA_BENCH_COUNT??10000);
const rate=Number(process.env.STRATA_BENCH_RATE??600);
const concurrency=Number(process.env.STRATA_BENCH_CONCURRENCY??4);
assert.ok(Number.isInteger(count)&&count>0&&count<=100000);
assert.ok(Number.isInteger(rate)&&rate>0&&rate<=3000);
assert.ok(Number.isInteger(concurrency)&&concurrency>0&&concurrency<=10);
const {accessToken:token}=await login('engineer@boreal.test');
const sampleHealth=()=>json('/health',{token});
const settled=async()=> {
  const health=await sampleHealth();
  return health.kafka.up&&health.kafka.rawLag===0&&health.kafka.processedLag===0?health:null;
};
const baseline=await until(settled);
const run=crypto.randomUUID();
const readings=generate({org:'boreal',count:8,frames:Math.ceil(count/8),intervalMs:0,
  startMs:Date.now()-1800_000,scenario:'normal',run}).slice(0,count);
const batchSize=80;
const timings=[];
const lag=[];
let backlogRead=true;
let lastHealth=null;
const observer=(async()=>{
  while(backlogRead){
    const health=await sampleHealth().catch(()=>null);
    if(health){
      lastHealth=health;
      lag.push({ms:Math.round(performance.now()-started),raw:health.kafka.rawLag,business:health.kafka.processedLag,
        processed:health.metrics.processed-baseline.metrics.processed});
    }
    await sleep(1500);
  }
})();
const started=performance.now();
let next=0,accepted=0,throttleResponses=0;
async function deliver(batch){
  for(let attempt=0;attempt<=5;attempt++){
    const response=await ingestResponse('boreal',batch);
    if(response.ok)return response.json();
    if(![429,503].includes(response.status)||attempt===5)throw new Error('Intake returned '+response.status+' '+await response.text());
    throttleResponses++;
    const wait=Number(response.headers.get('retry-after')??0)*1000;
    await response.text();
    await sleep(Math.max(wait,200*2**attempt)+Math.random()*250);
  }
  throw new Error('Ingestion retries exhausted');
}
async function send(){
  while(next<readings.length){
    const offset=next;
    next+=batchSize;
    const wait=offset/rate*1000-(performance.now()-started);
    if(wait>0)await sleep(wait);
    const before=performance.now();
    const output=await deliver(readings.slice(offset,offset+batchSize));
    timings.push(performance.now()-before);
    accepted+=output.accepted;
  }
}
try{
  await Promise.all(Array.from({length:concurrency},send));
  const acceptedMs=performance.now()-started;
  const completed=await until(async()=>{
    const health=lastHealth;
    if(!health||health.metrics.processed-baseline.metrics.processed<count)return null;
    return settled();
  },{timeout:180000,interval:1000});
  const drainedMs=performance.now()-started;
  const processed=completed.metrics.processed-baseline.metrics.processed;
  assert.equal(processed,count,'Keep the stack idle during this benchmark');
  assert.equal(accepted,count);
  timings.sort((a,b)=>a-b);
  const pct=n=>Number(timings[Math.max(0,Math.ceil(timings.length*n/100)-1)].toFixed(1));
  const result={run,workload:'Local synthetic normal telemetry, historical timestamps',count,rate,concurrency,batchSize,
    accepted,processed,throttleResponses,duplicateDeliveries:completed.metrics.duplicate-baseline.metrics.duplicate,
    acceptedPerSecond:Number((count*1000/acceptedMs).toFixed(1)),
    drainedPerSecond:Number((count*1000/drainedMs).toFixed(1)),acceptedMs:Math.round(acceptedMs),
    drainedMs:Math.round(drainedMs),drainAfterLastAckMs:Math.round(drainedMs-acceptedMs),
    requestLatencyMs:{p50:pct(50),p95:pct(95),p99:pct(99)},
    maxRawLag:Math.max(0,...lag.map(item=>item.raw??0)),maxBusinessLag:Math.max(0,...lag.map(item=>item.business??0))};
  const directory=new URL('./results/',import.meta.url);
  await mkdir(directory,{recursive:true});
  const label=process.env.STRATA_BENCH_LABEL;
  assert.ok(!label||/^[a-z0-9-]+$/.test(label),'Invalid benchmark label');
  await writeFile(new URL('benchmark-'+count+'-'+rate+(label?'-'+label:'')+'.json',directory),JSON.stringify({...result,samples:lag},null,2)+'\n');
  console.log(JSON.stringify(result));
}finally{
  backlogRead=false;
  await observer;
}
