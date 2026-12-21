import {test} from 'node:test';
import assert from 'node:assert/strict';
import {containerNode} from './compose.mjs';
import {json,login} from '../scripts/client.mjs';

test('two successful repeat n8n deliveries share a single tenant-scoped database receipt',async()=>{
  const {accessToken:token}=await login('engineer@atlas.test');
  const incidents=await json('/incidents',{token});
  const id=incidents.find(item=>item.severity==='critical').id;
  const route='/incidents/'+id;
  const before=await json(route,{token});
  const receipt=before.notifications.find(item=>item.channel==='escalation');
  assert.ok(receipt);
  const event={org:'atlas',id,eventId:receipt.delivery_key,severity:'critical'};
  const statuses=containerNode('notification-worker',`const event=${JSON.stringify(event)};
    const send=()=>fetch('http://n8n:5678/webhook/strata-notification',{method:'POST',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.WORKFLOW_TOKEN},body:JSON.stringify(event)});
    Promise.all([send(),send()]).then(values=>console.log(JSON.stringify(values.map(v=>v.status))))
      .catch(e=>{console.error(e.message);process.exitCode=1});`);
  assert.deepEqual(statuses,[200,200]);
  const after=await json(route,{token});
  assert.equal(after.notifications.filter(item=>item.delivery_key===receipt.delivery_key).length,1);
  assert.deepEqual(after.notifications.find(item=>item.delivery_key===receipt.delivery_key),receipt);
});
