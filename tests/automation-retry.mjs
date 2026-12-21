import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { json, login, sleep, until } from '../scripts/client.mjs';

function compose(...args){
  const prefix=process.platform==='win32'?['-d','Ubuntu-24.04','--','docker']:[];
  const result=spawnSync(process.platform==='win32'?'wsl':'docker',
    [...prefix,'compose','-f','compose.yaml','-f','compose.profiles.yaml','--profile','automation',...args],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  return result.stdout;
}
const {accessToken:token}=await login('engineer@atlas.test');
const incidents=await json('/incidents',{token});
const target=incidents.find(item=>item.status==='OPEN'&&item.severity==='warning');
assert.ok(target,'An open warning incident is required; run the demo seed');
const path='/incidents/'+target.id;
const before=await json(path,{token});
let observedRetry=false;
try{
  compose('stop','n8n');
  await json(path,{token,method:'PATCH',body:{action:'escalate',version:target.version,note:'Project-local workflow retry check'}});
  await until(async()=>{
    observedRetry=compose('logs','--since','30s','notification-worker').includes('projection.retry');
    return observedRetry;
  },{timeout:20000,interval:700});
  assert.equal((await json(path,{token})).notifications.length,before.notifications.length);
}finally{
  compose('start','n8n');
}
const after=await until(async()=>{
  const value=await json(path,{token});
  return value.notifications.length>before.notifications.length?value:null;
},{timeout:75000});
assert.equal(after.notifications.length,before.notifications.length+1);
const receipt=after.notifications.at(-1);
assert.equal(receipt.channel,'escalation');
await sleep(500);
assert.equal((await json(path,{token})).notifications.length,after.notifications.length);
console.log(JSON.stringify({passed:true,observedRetry,incidentId:target.id,receipt,before:before.notifications.length,after:after.notifications.length}));
