import assert from 'node:assert/strict';
import { generate } from '../apps/simulator/scenario.mjs';
import { ingest, sleep } from './client.mjs';

const org=process.env.SIM_ORG??'atlas';
const count=Number(process.env.SIM_FLEET??(org==='atlas'?32:8));
const duration=Number(process.env.SIM_DURATION_SECONDS??30);
const interval=Number(process.env.SIM_INTERVAL_MS??1000);
const anomalyEvery=Number(process.env.SIM_ANOMALY_EVERY??0);
const replaySpeed=Number(process.env.SIM_REPLAY_SPEED??1);
const seed=Number(process.env.SIM_SEED??19);
const run=process.env.SIM_RUN??crypto.randomUUID();
assert.ok(Number.isInteger(count)&&count>=1&&count<=(org==='atlas'?32:8));
assert.ok(Number.isInteger(duration)&&duration>=1&&duration<=600);
assert.ok(Number.isInteger(interval)&&interval>=100&&interval<=60000);
assert.ok(Number.isInteger(anomalyEvery)&&anomalyEvery>=0);
assert.ok(Number.isFinite(replaySpeed)&&replaySpeed>=0.25&&replaySpeed<=4);
const start=Date.now();
const cadence=interval/replaySpeed;
let accepted=0;
for(let frame=0;frame*cadence<duration*1000;frame++){
  const readings=generate({org,count,seed:seed+frame,run,frames:1,startMs:start+Math.round(frame*cadence),scenario:'normal'});
  for(const reading of readings)reading.sequence=frame+1;
  if(anomalyEvery&&frame&&(frame%anomalyEvery===0))readings[0].temperature=95;
  const wait=frame*cadence-(Date.now()-start);
  if(wait>0)await sleep(wait);
  accepted+=(await ingest(org,readings)).accepted;
}
console.log(JSON.stringify({run,org,count,seed,duration,interval,replaySpeed,anomalyEvery,accepted}));
