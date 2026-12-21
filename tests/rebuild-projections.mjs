import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {compose,containerNode} from './compose.mjs';

test('Elasticsearch backfills ten-day-old MongoDB data without Kafka and deduplicates a repeated rebuild',()=>{
  const id=randomUUID();
  const at=new Date(Date.now()-10*86400000);
  const from=new Date(at.getTime()-1000).toISOString();
  const to=new Date(at.getTime()+1000).toISOString();
  const index='strata-events-review-'+id.slice(0,8);
  const fixture={org:'boreal',vehicle:'BLR-008',eventId:id,observedAt:at.toISOString(),
    ingestedAt:at.toISOString(),correlationId:id,anomalies:[]};
  containerNode('api',`const {MongoClient}=require('mongodb');
    (async()=>{const mongo=new MongoClient('mongodb://mongo:27017/strata');
    try{await mongo.db().collection('telemetry').insertOne({...JSON.parse(${JSON.stringify(JSON.stringify(fixture))}),expiresAt:new Date(Date.now()+86400000)});
    console.log('{}');}finally{await mongo.close();}})().catch(e=>{console.error(e.message);process.exitCode=1});`);
  const args=['exec','-T','indexer','node','worker.cjs','backfill','boreal',from,to,index];
  const first=JSON.parse(compose(args));
  assert.equal(first.historyScanned,1);
  assert.equal(first.created,1);
  assert.equal(JSON.parse(compose(args)).created,0);
  const document=containerNode('indexer',`fetch('http://elastic:9200/${index}/_doc/'+encodeURIComponent('boreal/${id}'))
    .then(r=>r.json()).then(x=>console.log(JSON.stringify(x._source))).catch(e=>{console.error(e.message);process.exitCode=1});`);
  assert.equal(document.eventId,id);assert.equal(document.org,'boreal');assert.equal(document.eventTime,fixture.observedAt);
  console.log(JSON.stringify({index,tenDayOldEventId:id,first,repeatCreated:0}));
});

test('Neo4j restores a missing synthetic relationship from the SQL registry',()=>{
  const operation=statement=>containerNode('graph',`fetch('http://neo4j:7474/db/neo4j/tx/commit',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({statements:[{statement:${JSON.stringify(statement)}}]})})
    .then(r=>r.json()).then(x=>{if(x.errors.length)throw new Error(x.errors[0].message);console.log(JSON.stringify(x.results[0].data[0]?.row??[]));})
    .catch(e=>{console.error(e.message);process.exitCode=1});`);
  const match="MATCH (:Vehicle {org:'boreal',id:'BLR-008'})-[r:DEPENDS_ON]->(:Asset {org:'boreal',kind:'USES_CHARGING_BUS'})";
  assert.deepEqual(operation(match+' RETURN count(r)'),[1]);
  try {
    operation(match+' DELETE r');
    assert.deepEqual(operation(match+' RETURN count(r)'),[0]);
  } finally {
    compose(['exec','-T','graph','node','worker.cjs','rebuild-graph']);
  }
  assert.deepEqual(operation(match+' RETURN count(r)'),[1]);
});
