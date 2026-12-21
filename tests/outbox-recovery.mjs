import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {compose,containerNode} from './compose.mjs';
import {json,login,until} from '../scripts/client.mjs';

function sql(statement,values){
  return containerNode('api',`const mysql=require('mysql2/promise');
  (async()=>{const c=await mysql.createConnection({host:'mysql',database:'strata',user:'strata',
    password:process.env.MYSQL_PASSWORD,supportBigNumbers:true,bigNumberStrings:true,timezone:'Z'});
    try{const [result]=await c.execute(${JSON.stringify(statement)},${JSON.stringify(values)});
    console.log(JSON.stringify(result));}finally{await c.end();}})().catch(e=>{console.error(e.message);process.exitCode=1;});`);
}

test('Kafka restart recovers the committed workflow update and a replayed outbox send keeps one receipt',async()=>{
  const {accessToken:token}=await login('engineer@atlas.test');
  const queue=await json('/incidents',{token});
  const fleet=await json('/fleet',{token});
  const vehicle=fleet.find(item=>!queue.some(incident=>incident.vehicle===item.id&&incident.kind==='thermal')).id;
  const traceId=randomBytes(16).toString('hex');
  const parent=randomBytes(8).toString('hex');
  const result=await json('/simulation',{token,method:'POST',body:{vehicle,scenario:'thermal'},
    headers:{traceparent:'00-'+traceId+'-'+parent+'-01'}});
  const incident=await until(async()=> (await json('/incidents?vehicle='+vehicle,{token})).find(item=>item.source_id===result.eventId));
  const path='/incidents/'+incident.id;
  await until(async()=> (await json(path,{token})).notifications.length===1,{timeout:60000});
  const query="SELECT id,sent FROM outbox WHERE org=? AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.id'))=? AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.action'))='escalate'";
  try{
    compose(['stop','kafka']);
    await json(path,{token,method:'PATCH',body:{action:'escalate',version:incident.version,note:'Synthetic broker recovery verification'}});
    const [pending]=sql(query,['atlas',incident.id]);
    assert.ok(pending);assert.equal(pending.sent,null);
  }finally{
    compose(['start','kafka']);
  }
  const sent=await until(()=>{
    const [record]=sql(query,['atlas',incident.id]);
    return record?.sent?record:null;
  },{timeout:100000,interval:2500});
  const receipt='outbox-'+sent.id;
  await until(async()=> (await json(path,{token})).notifications.some(item=>item.delivery_key===receipt),{timeout:70000});
  sql('UPDATE outbox SET sent=NULL WHERE org=? AND id=?',['atlas',sent.id]);
  await until(()=>sql(query,['atlas',incident.id])[0]?.sent,{timeout:55000,interval:2300});
  const deliveryCount=await until(async()=>{
    const record=await json(path,{token});
    return record.notifications.filter(item=>item.delivery_key===receipt).length;
  });
  assert.equal(deliveryCount,1);
  const traceStages=['telemetry.publish','telemetry.normalize','telemetry.persist.anomaly','outbox.publish','notification.workflow','notification.receipt'];
  const traced=await until(()=>{
    const logs=compose(['logs','--no-color','--since','10m','traces']);
    const blocks=logs.split('Span #').filter(block=>block.includes(traceId));
    const names=traceStages.filter(stage=>blocks.some(block=>block.includes('Name           : '+stage)));
    return names.length===traceStages.length?names:null;
  },{timeout:25000,interval:1700});
  console.log(JSON.stringify({incident:incident.id,outbox:receipt,deliveryCount,traceId,traced}));
});
