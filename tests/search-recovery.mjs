import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { json, login, request, until } from '../scripts/client.mjs';

function run(...args){
  const windows=process.platform==='win32';
  const prefix=windows?['-d','Ubuntu-24.04','--','docker']:[];
  const result=spawnSync(windows?'wsl':'docker',[...prefix,'compose','-f','compose.yaml','-f','compose.profiles.yaml','--profile','search',...args],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  return result.stdout;
}
const {accessToken:token}=await login('engineer@atlas.test');
let scenario;
try{
  run('stop','elastic');
  assert.equal((await request('/events',{token})).status,503);
  scenario=await json('/simulation',{token,method:'POST',body:{vehicle:'AMR-028',scenario:'normal'}});
  await until(async()=> (await json('/fleet/AMR-028',{token})).telemetry?.eventId===scenario.eventId);
  await until(()=>run('logs','--since','30s','indexer').includes('projection.retry'),{timeout:20000,interval:700});
}finally{
  run('start','elastic');
}
const result=await until(async()=>{
  const data=await json('/events?q='+scenario.correlationId,{token}).catch(()=>null);
  return data?.hits.some(event=>event.eventId===scenario.eventId)?data:null;
},{timeout:85000});
assert.equal(result.hits.filter(event=>event.eventId===scenario.eventId).length,1);
console.log(JSON.stringify({passed:true,queryDuringOutage:503,corePersisted:true,observedRetry:true,
  recoveredId:scenario.eventId,correlationId:scenario.correlationId}));
