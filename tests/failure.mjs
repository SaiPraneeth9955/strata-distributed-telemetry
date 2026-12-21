import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { json, login, until } from '../scripts/client.mjs';

const compose=(...args)=>{
  const run=process.platform==='win32'
    ? spawnSync('wsl',['-d','Ubuntu-24.04','--exec','docker','compose',...args],{encoding:'utf8'})
    : spawnSync('docker',['compose',...args],{encoding:'utf8'});
  if(run.status!==0)throw new Error(run.stderr||run.stdout||run.error?.message||'Compose exited with '+run.status);
  return run.stdout.replaceAll('\u0000','').trim();
};
const {accessToken:token}=await login('engineer@atlas.test');
const route='/fleet/AMR-002';
const original=await json(route,{token});
assert.ok(original.telemetry);
try {
  compose('stop','redis');
  assert.equal((await json('/health',{token})).redis,false);
  assert.equal((await json(route,{token})).telemetry.eventId,original.telemetry.eventId);
}finally{
  compose('start','redis');
}
await until(async()=> (await json('/health',{token})).redis);
assert.equal((await json(route,{token})).telemetry.eventId,original.telemetry.eventId);
const rebuilt=compose('exec','-T','redis','redis-cli','EXISTS','latest:atlas:AMR-002');
assert.equal(rebuilt,'1');
const before=(await json('/health',{token})).kafka.deadLetterOffsetSpan;
const malformed=spawnSync(process.platform==='win32'?'wsl':'docker',
  [...(process.platform==='win32'?['-d','Ubuntu-24.04','--exec','docker']:[]),'compose','exec','-T','kafka',
    '/opt/kafka/bin/kafka-console-producer.sh','--bootstrap-server','kafka:9092','--topic','telemetry.raw.v1'],
  {encoding:'utf8',input:'{"schemaVersion":3,"test":"local-contract-check"}\n'});
assert.equal(malformed.status,0,malformed.stderr);
await until(async()=>{
  const health=await json('/health',{token});
  return (health.kafka.deadLetterOffsetSpan??0)>before&&health.kafka.rawLag===0;
});
compose('restart','processor');
await until(async()=> (await json('/health',{token})).processor.up);
assert.equal((await json(route,{token})).telemetry.eventId,original.telemetry.eventId);
console.log(JSON.stringify({result:'passed',checks:['Redis fallback during stop','Redis latest-state reconstruction after restart',
  'Kafka-to-Python incompatible-payload DLQ','processor restart with durable history'],vehicle:original.id,
  retainedEventId:original.telemetry.eventId,deadLetterBefore:before,deadLetterAfter:(await json('/health',{token})).kafka.deadLetterOffsetSpan}));
