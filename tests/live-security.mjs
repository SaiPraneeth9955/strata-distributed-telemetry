import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {demoPassword,json,login,request} from '../scripts/client.mjs';

const adminRoute='/admin/accounts';
const bearer=async email=>(await login(email)).accessToken;
const cookie= response=>response.headers.get('set-cookie').split(';')[0];
const signIn=(email,password=demoPassword)=>request('/auth/login',{method:'POST',body:{email,password}});
const edit=(id,token,body)=>request(adminRoute+'/'+id,{token,method:'PATCH',body});

test('administrator accounts are tenant-bound and every access change revokes sessions',async()=>{
  const [admin,foreign,engineer,viewer]=await Promise.all([
    bearer('admin@atlas.test'),bearer('admin@boreal.test'),bearer('engineer@atlas.test'),bearer('viewer@atlas.test')
  ]);
  const email='security-'+randomUUID()+'@atlas.test';
  const password='Test-'+randomUUID();
  const account={email,password,name:'Synthetic QA account',role:'engineer'};
  assert.equal((await request(adminRoute)).status,401);
  assert.equal((await request(adminRoute,{token:viewer})).status,403);
  assert.equal((await request(adminRoute,{token:engineer,method:'POST',body:account})).status,403);
  assert.equal((await edit('atlas-admin',admin,{role:'viewer'})).status,409);
  const {id}=await json(adminRoute,{token:admin,method:'POST',body:account});
  try {
    assert.equal((await edit(id,foreign,{enabled:false})).status,404);
    assert.ok(!(await json(adminRoute,{token:foreign})).some(row=>row.id===id));
    const roster=await json(adminRoute,{token:admin});
    assert.ok(roster.some(row=>row.id===id&&row.role==='engineer'));
    assert.ok(!JSON.stringify(roster).includes('password'));
    const prior=await signIn(email,password);
    const previous=(await prior.json()).accessToken;
    assert.equal((await request('/auth/me',{token:previous})).status,200);
    const stream=await request('/live/stream',{token:previous});
    assert.equal(stream.status,200);
    const reader=stream.body.getReader();
    const first=await reader.read();
    assert.match(new TextDecoder().decode(first.value),/event: ready/);
    assert.equal((await edit(id,admin,{role:'viewer'})).status,200);
    assert.equal((await request('/auth/me',{token:previous})).status,401);
    assert.equal((await request('/auth/refresh',{method:'POST',headers:{cookie:cookie(prior)}})).status,401);
    assert.equal((await reader.read()).done,true);
    const viewerLogin=await signIn(email,password);
    const downgraded=(await viewerLogin.json()).accessToken;
    assert.equal((await request('/simulation',{token:downgraded,method:'POST',body:{vehicle:'AMR-001',scenario:'normal'}})).status,403);
    const replacement='Reset-'+randomUUID();
    assert.equal((await edit(id,admin,{password:replacement})).status,200);
    assert.equal((await signIn(email,password)).status,401);
    assert.equal((await signIn(email,replacement)).status,200);
    assert.equal((await edit(id,admin,{enabled:false})).status,200);
    assert.equal((await signIn(email,replacement)).status,401);
  } finally {
    await edit(id,admin,{enabled:false});
  }
});

test('concurrent refresh admits one token rotation and logout revokes the access session',async()=>{
  const signed=await signIn('viewer@atlas.test');
  const token=(await signed.json()).accessToken;
  const original=cookie(signed);
  const results=await Promise.all(Array.from({length:2},()=>request('/auth/refresh',{method:'POST',headers:{cookie:original}})));
  assert.deepEqual(results.map(item=>item.status).sort(),[200,401]);
  const next=results.find(item=>item.ok);
  const nextToken=(await next.json()).accessToken;
  assert.equal((await request('/auth/logout',{method:'POST',headers:{cookie:cookie(next)}})).status,204);
  for(const revoked of [token,nextToken]){
    assert.equal((await request('/auth/me',{token:revoked})).status,401);
    assert.equal((await request('/live/stream',{token:revoked})).status,401);
  }
});

test('heartbeat snapshots and replay stay tenant scoped and replay leaves the incident unchanged',async()=>{
  const atlas=await bearer('engineer@atlas.test');
  const boreal=await bearer('engineer@boreal.test');
  assert.equal((await request('/live/stream')).status,401);
  const a=await json('/fleet/heartbeats',{token:atlas});
  const b=await json('/fleet/heartbeats',{token:boreal});
  assert.equal(a.length,32);assert.equal(b.length,8);
  assert.ok(a.every(row=>row.org==='atlas')&&b.every(row=>row.org==='boreal'));
  const [incident]=await json('/incidents',{token:atlas});
  assert.ok(incident);
  const endpoint='/incidents/'+incident.id;
  const prior=await json(endpoint,{token:atlas});
  const replay=await json(endpoint+'/replay',{token:atlas});
  assert.equal(replay.incident.id,incident.id);
  assert.equal((await request(endpoint+'/replay',{token:boreal})).status,404);
  const current=await json(endpoint,{token:atlas});
  assert.equal(current.incident.version,prior.incident.version);
  assert.deepEqual(current.timeline,prior.timeline);
});
