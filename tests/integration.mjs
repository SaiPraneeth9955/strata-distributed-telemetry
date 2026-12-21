import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import jwt from 'jsonwebtoken';
import { demoPassword, ingest, json, login, request, until } from '../scripts/client.mjs';
import { generate } from '../apps/simulator/scenario.mjs';

assert.equal((await request('/fleet')).status,401);
const engineer=await login('engineer@atlas.test');
const viewer=await login('viewer@atlas.test');
const other=await login('engineer@boreal.test');
const admin=await login('admin@atlas.test');
const token=engineer.accessToken;
const envText=await readFile(new URL('../.env',import.meta.url),'utf8');
const key=envText.match(/^JWT_SECRET=(.+)$/m)?.[1]?.trim();
assert.ok(key,'Set up the project-local signing secret');
const expired=jwt.sign({...engineer.user,sid:jwt.decode(token).sid},key,{expiresIn:-1,issuer:'strata',audience:'strata-console'});
assert.equal((await request('/fleet',{token:expired})).status,401);
assert.equal((await json('/fleet',{token})).length,32);
assert.equal((await json('/fleet',{token:other.accessToken})).length,8);
assert.equal((await request('/fleet/AMR-001',{token:other.accessToken})).status,404);
const freshLogin=await request('/auth/login',{method:'POST',body:{email:'engineer@atlas.test',password:demoPassword}});
const cookie=freshLogin.headers.get('set-cookie').split(';')[0];
const rotated=await request('/auth/refresh',{method:'POST',headers:{Cookie:cookie}});
assert.equal(rotated.status,200);
assert.equal((await request('/auth/refresh',{method:'POST',headers:{Cookie:cookie}})).status,401);
const rotatedCookie=rotated.headers.get('set-cookie').split(';')[0];
assert.equal((await request('/auth/logout',{method:'POST',headers:{Cookie:rotatedCookie}})).status,204);
assert.equal((await request('/auth/refresh',{method:'POST',headers:{Cookie:rotatedCookie}})).status,401);

const [base]=generate({startMs:Date.now()-1200,frames:1,count:1,scenario:'normal',run:crypto.randomUUID()});
const reading={...base,vehicle:'AMR-029',temperature:96,schemaVersion:2};
const submitted=await ingest('atlas',[reading,reading]);
assert.equal(submitted.accepted,2);
const incident=await until(async()=> {
  const items=await json('/incidents?vehicle=AMR-029',{token});
  return items.find(item=>item.source_id===reading.eventId)??items.find(item=>item.kind==='thermal');
});
const path='/incidents/'+incident.id;
assert.equal((await request(path,{token:other.accessToken})).status,404);
assert.equal((await request(path+'/replay',{token:other.accessToken})).status,404);
assert.equal((await request(path,{token:viewer.accessToken,method:'PATCH',body:{action:'resolve',version:incident.version,note:'Viewer attempt'}})).status,403);
const [prior]=generate({startMs:Date.now()-60000,frames:1,count:1,scenario:'normal',run:crypto.randomUUID()});
await ingest('atlas',[{...prior,vehicle:reading.vehicle}]);
const history=await until(async()=>{
  const list=await json('/fleet/'+reading.vehicle+'/history',{token});
  return list.some(item=>item.eventId===prior.eventId)?list:null;
});
assert.equal(history.filter(item=>item.eventId===reading.eventId).length,1);
assert.equal((await json('/fleet/'+reading.vehicle,{token})).telemetry.eventId,reading.eventId);
const oldReplay=await json(path+'/replay',{token});
const repeated=await json(path+'/replay',{token});
assert.deepEqual(repeated.samples,oldReplay.samples);
assert.deepEqual(repeated.timeline,oldReplay.timeline);
let current=incident;
if(current.status==='RESOLVED'){
  current=await json(path,{token:admin.accessToken,method:'PATCH',body:{action:'reopen',version:current.version,note:'Integration rerun'}});
}
const body={action:'resolve',version:current.version,note:'Concurrency verification'};
const competing=await Promise.all([request(path,{token,method:'PATCH',body}),request(path,{token:admin.accessToken,method:'PATCH',body})]);
assert.deepEqual(competing.map(response=>response.status).sort(),[200,409]);
const detail=await json(path,{token});
assert.equal(detail.incident.status,'RESOLVED');
assert.equal(detail.timeline.filter(item=>item.action==='resolve'&&item.details.version===current.version+1).length,1);
await ingest('atlas',[reading]);
assert.equal((await json(path,{token})).incident.version,current.version+1);
assert.equal((await request('/ingest/atlas',{token,method:'POST',body:[reading]})).status,401);
console.log(JSON.stringify({result:'passed',checks:['unauthenticated fleet','expired access token','tenant fleet and incident isolation','refresh rotation','logout invalidation',
  'viewer denied','Kafka accepted v2','deduped Mongo history','out-of-order latest state','replay repeatability','optimistic concurrency','single audit transition','ingest role separation'],
  incidentId:incident.id,correlationId:reading.correlationId}));
