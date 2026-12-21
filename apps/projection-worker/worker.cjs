const { Kafka } = require('kafkajs');
const mysql = require('mysql2/promise');
const { MongoClient } = require('mongodb');
const tracing=require('./dist/packages/tracing.cjs');
const { createServer } = require('node:http');
const { setTimeout: delay } = require('node:timers/promises');
const topics = require('./dist/packages/contracts/topics.json');

const mode=process.env.PROJECTION;
tracing.start('strata-'+mode);
const elastic='http://elastic:9200/strata-events';
const n8n='http://n8n:5678/webhook/strata-notification';
const workflowToken=process.env.WORKFLOW_TOKEN;
const jsonHeaders={'Content-Type':'application/json'};

async function request(url, init={}){
  const response=await fetch(url,{...init,signal:AbortSignal.timeout(6000)});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new Error('Projection HTTP '+response.status+' at '+new URL(url).pathname);
  return data;
}
const json=(body)=>({headers:jsonHeaders,body:JSON.stringify(body)});
const mapping={settings:{number_of_shards:1,number_of_replicas:0},mappings:{dynamic:false,properties:{
  org:{type:'keyword'},vehicle:{type:'keyword',fields:{text:{type:'text'}}},severity:{type:'keyword'},
  type:{type:'keyword'},eventId:{type:'keyword'},indexedAt:{type:'date'},observedAt:{type:'date'},eventTime:{type:'date'},
  correlationId:{type:'keyword'},title:{type:'text'},version:{type:'integer'}
}}};
async function ensureIndex(target){
  const exists=await fetch(target,{method:'HEAD',signal:AbortSignal.timeout(6000)});
  if(exists.status===404)await request(target,{method:'PUT',...json(mapping)});
  else if(!exists.ok)throw new Error('Index probe returned '+exists.status);
  await request(target+'/_mapping',{method:'PUT',...json(mapping.mappings)});
}
async function writeIndex(events,topic,target=elastic){
  const body=events.flatMap(event=>[
    {create:{_id:event.org+'/'+event.eventId}},
    {...event,title:event.title??(event.anomalies?.map(item=>item.reason).join('; ')||'Telemetry reading'),
      severity:event.severity??(event.anomalies?.some(item=>item.severity==='critical')?'critical':event.anomalies?.length?'warning':undefined),
      indexedAt:new Date().toISOString(),eventTime:event.eventTime??event.observedAt??event.ingestedAt,type:event.type??topic}
  ]).map(value=>JSON.stringify(value)).join('\n')+'\n';
  const bulk=await request(target+'/_bulk',{method:'POST',headers:{'Content-Type':'application/x-ndjson'},body});
  if(bulk.items.some(item=>![201,409].includes(item.create.status)))throw new Error('Bulk write contains an unacknowledged event');
  return bulk.items.filter(item=>item.create.status===201).length;
}
function mysqlPool(){
  return mysql.createPool({host:'mysql',user:'strata',database:'strata',password:process.env.MYSQL_PASSWORD,timezone:'Z',
    supportBigNumbers:true,bigNumberStrings:true,connectionLimit:4});
}
async function backfill(org, from, to, index='strata-events'){
  if(!/^[a-z][a-z0-9-]{0,23}$/.test(org??'') || !/^strata-events(?:-review-[a-z0-9-]+)?$/.test(index)
    || !Number.isFinite(Date.parse(from)) || !Number.isFinite(Date.parse(to)) || Date.parse(from)>=Date.parse(to)) {
    throw new Error('Usage: node worker.cjs backfill <tenant> <ISO from> <ISO to> [strata-events-review-*]');
  }
  const start=new Date(from), end=new Date(to);
  const db=mysqlPool();
  const mongo=new MongoClient(process.env.MONGO_URL??'mongodb://mongo:27017/strata',{serverSelectionTimeoutMS:4000});
  const target='http://elastic:9200/'+index;
  const counts={org,index,historyScanned:0,outboxScanned:0,created:0};
  try{
    const [known]=await db.execute('SELECT id FROM organizations WHERE id=?',[org]);
    if(!known.length)throw new Error('Unknown organization');
    await ensureIndex(target);
    const history=mongo.db().collection('telemetry').find({org,ingestedAt:{$gte:start.toISOString(),$lt:end.toISOString()}},
      {projection:{_id:0,expiresAt:0},batchSize:128});
    let batch=[];
    for await(const event of history){
      counts.historyScanned++;
      batch.push(event);
      if(batch.length===128){counts.created+=await writeIndex(batch,topics.processed,target);batch=[];}
    }
    if(batch.length)counts.created+=await writeIndex(batch,topics.processed,target);
    let id='0';
    for(;;){
      const [records]=await db.execute(`SELECT id,payload,topic,created FROM outbox
        WHERE org=? AND id>? AND created>=? AND created<? ORDER BY id LIMIT 128`,[org,id,start,end]);
      if(!records.length)break;
      counts.outboxScanned+=records.length;
      counts.created+=await writeIndex(records.map(row=>({...row.payload,eventId:'outbox-'+row.id,
        eventTime:row.created.toISOString(),type:row.topic})),null,target);
      id=records[records.length-1].id;
    }
    console.log(JSON.stringify(counts));
  }finally{
    await Promise.allSettled([db.end(),mongo.close()]);
  }
}
async function cypher(statement,parameters={}){
  const result=await request('http://neo4j:7474/db/neo4j/tx/commit',{method:'POST',...json({statements:[{statement,parameters}]})});
  if(result.errors.length)throw new Error(result.errors.map(error=>error.code+': '+error.message).join(', '));
  return result.results[0].data.map(item=>item.row);
}
const graphMerge=`
  UNWIND $registry AS item
  MERGE (f:Asset {org:item.org,id:item.facility})
  SET f.name=item.facility_name, f.kind='OPERATES_IN'
  MERGE (z:Asset {org:item.org,id:'zone/'+item.zone})
  SET z.name=item.zone, z.kind='ASSIGNED_TO_ZONE'
  MERGE (s:Asset {org:item.org,id:'charger/'+item.zone})
  SET s.name=item.zone+' charging bus', s.kind='USES_CHARGING_BUS'
  MERGE (v:Vehicle {org:item.org,id:item.id})
  SET v.model=item.model
  MERGE (c:Asset {org:item.org,id:'motor/'+item.id})
  SET c.name=item.id+' drive motor', c.kind='CONTAINS_COMPONENT'
  MERGE (m:Asset {org:item.org,id:'sensor/'+item.id})
  SET m.name=item.id+' thermal sensor', m.kind='REPORTED_BY_SENSOR'
  MERGE (v)-[:DEPENDS_ON]->(f)
  MERGE (v)-[:DEPENDS_ON]->(z)
  MERGE (v)-[:DEPENDS_ON]->(s)
  MERGE (v)-[:DEPENDS_ON]->(c)
  MERGE (v)-[:DEPENDS_ON]->(m)
  MERGE (s)-[:INSTALLED_IN]->(z)
  MERGE (z)-[:PART_OF]->(f)
  MERGE (m)-[:MONITORS]->(c)`;
async function graph(rebuild=false){
  const db=mysqlPool();
  await cypher('CREATE CONSTRAINT strata_vehicle IF NOT EXISTS FOR (v:Vehicle) REQUIRE (v.org,v.id) IS UNIQUE');
  await cypher('CREATE CONSTRAINT strata_asset IF NOT EXISTS FOR (v:Asset) REQUIRE (v.org,v.id) IS UNIQUE');
  async function sync(){
    let org='',id='',count=0;
    for(;;){
      const [registry]=await db.execute(`SELECT v.*,f.name facility_name FROM vehicles v JOIN facilities f
        ON f.org=v.org AND f.id=v.facility WHERE v.org>? OR (v.org=? AND v.id>?)
        ORDER BY v.org,v.id LIMIT 128`,[org,org,id]);
      if(!registry.length)return count;
      await cypher(graphMerge,{registry});
      ({org,id}=registry[registry.length-1]);
      count+=registry.length;
    }
  }
  const synced=await sync();
  if(rebuild){console.log(JSON.stringify({vehicles:synced}));await db.end();return;}
  let lastSync=Date.now();
  const server=createServer(async(req,res)=>{
    res.setHeader('Content-Type','application/json');
    try{
      const path=new URL(req.url,'http://graph');
      if(path.pathname==='/health'){
        await cypher('RETURN 1');
        if(Date.now()-lastSync>90000)throw new Error('Projection is stale');
        res.end(JSON.stringify({up:true,lastSync:new Date(lastSync).toISOString()}));return;
      }
      if(path.pathname!=='/dependencies'){res.writeHead(404).end('{}');return;}
      const org=path.searchParams.get('org');
      const vehicle=path.searchParams.get('vehicle');
      const data=await cypher(`MATCH (:Vehicle {org:$org,id:$vehicle})-[:DEPENDS_ON]->(dependency:Asset {org:$org})
        MATCH (affected:Vehicle {org:$org})-[:DEPENDS_ON]->(dependency)
        RETURN dependency.name,dependency.kind,collect(DISTINCT affected.id) ORDER BY dependency.kind,dependency.name`,{org,vehicle});
      res.end(JSON.stringify({lastSync:new Date(lastSync).toISOString(),dependencies:data.map(([name,kind,affected])=>({name,kind,affected:affected.sort()}))}));
    }catch(error){console.error(error.message);res.writeHead(503).end(JSON.stringify({up:false}));}
  }).listen(8090);
  let closed=false;
  for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{closed=true;server.close();void db.end();});
  while(!closed){
    await delay(30000,undefined,{ref:false});
    if(closed)break;
    try{await sync();lastSync=Date.now();}catch(error){console.error(error.message);}
  }
}
async function stream(){
  if(mode==='search')await ensureIndex(elastic);
  const kafka=new Kafka({brokers:['kafka:9092'],clientId:'strata-'+mode,retry:{retries:4}});
  const reader=kafka.consumer({groupId:process.env.PROJECTION_GROUP??'strata-'+mode+'-v1'});
  await reader.connect();
  reader.on(reader.events.CRASH,({payload})=>{console.error(payload.error.message);process.exit(1);});
  for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>void reader.disconnect().then(tracing.stop).then(()=>process.exit(0)));
  const inputs=mode==='search'?[topics.processed,topics.incidentCreated,topics.incidentUpdated]:[topics.incidentCreated,topics.incidentUpdated];
  await reader.subscribe({topics:inputs,fromBeginning:true});
  const commit=(topic,partition,message)=>reader.commitOffsets([{topic,partition,offset:(BigInt(message.offset)+1n).toString()}]);
  const retry=async(work,heartbeat,trace)=>{
    for(let attempt=0;attempt<4;attempt++){
      try{
        await work();
        return;
      }catch(error){
        console.error(JSON.stringify({event:'projection.retry',mode,attempt,error:error.message,correlationId:trace}));
        if(attempt===3)throw error;
        await heartbeat();await delay(350*2**attempt+Math.random()*200);
      }
    }
  };
  if(mode==='search'){
    await reader.run({autoCommit:false,eachBatchAutoResolve:false,partitionsConsumedConcurrently:3,
      eachBatch:async({batch,resolveOffset,heartbeat,isRunning,isStale})=>{
        for(let offset=0;offset<batch.messages.length;offset+=64){
          if(!isRunning()||isStale())return;
          const chunk=batch.messages.slice(offset,offset+64);
          const events=chunk.map(message=>JSON.parse(message.value.toString()));
          await retry(()=>tracing.span('search.index.batch',chunk[0].headers,()=>writeIndex(events,batch.topic)),heartbeat,events[0].correlationId);
          for(const message of chunk)resolveOffset(message.offset);
          await heartbeat();
          if(isRunning()&&!isStale())await commit(batch.topic,batch.partition,chunk[chunk.length-1]);
        }
      }});
    return;
  }
  await reader.run({autoCommit:false,eachMessage:async({topic,partition,message,heartbeat})=>{
    const event=JSON.parse(message.value.toString());
    if(topic===topics.incidentCreated||event.action==='escalate'){
      await retry(()=>tracing.span('notification.workflow',message.headers,headers=>
        request(n8n,{method:'POST',...json(event),headers:{...jsonHeaders,...headers,Authorization:'Bearer '+workflowToken}})),
        heartbeat,event.correlationId);
    }
    await commit(topic,partition,message);
  }});
}

const command=process.argv[2];
const job=command==='backfill'?backfill(...process.argv.slice(3)):
  command==='rebuild-graph'?graph(true):mode==='graph'?graph():stream();
job.catch(error=>{console.error(error.message);process.exit(1);});
