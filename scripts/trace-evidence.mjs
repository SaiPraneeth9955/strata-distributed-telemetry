import { readFile } from 'node:fs/promises';
import { json, login, until } from './client.mjs';

const {accessToken:token}=await login('engineer@atlas.test');
const vehicle=process.env.DEMO_VEHICLE??'AMR-031';
const incident=(await json('/incidents?vehicle='+encodeURIComponent(vehicle),{token})).find(item=>item.kind==='thermal');
if(!incident)throw new Error('Run the walkthrough to record a fresh thermal incident');
const retry=JSON.parse(await readFile(new URL('../docs/evidence/automation-retry.json',import.meta.url),'utf8'));

async function trace(id){
  const replay=await json('/incidents/'+id+'/replay',{token});
  const source=replay.source;
  if(!source)throw new Error('The recorded source reading is unavailable');
  const event=await until(async()=>{
    const values=await json('/events?q='+replay.incident.correlation_id,{token}).catch(()=>null);
    return values?.hits.find(item=>item.eventId===source.eventId)??null;
  },{timeout:55000});
  const stages={observed:source.observedAt,ingested:source.ingestedAt,processed:source.processedAt,
    incidentCreated:replay.incident.created,searchIndexed:event.indexedAt,
    delivered:replay.notifications.map(n=>({time:n.delivered,route:n.channel,eventId:n.delivery_key}))};
  const chronologyWarnings=stages.delivered.filter(delivery=>Date.parse(delivery.time)<Date.parse(stages.incidentCreated))
    .map(delivery=>({eventId:delivery.eventId,
      receiptMillisecondsBeforeCreation:Date.parse(stages.incidentCreated)-Date.parse(delivery.time)}));
  return {correlationId:replay.incident.correlation_id,sourceId:source.eventId,incidentId:id,stages,
    processingAfterIngestionMs:Date.parse(stages.processed)-Date.parse(stages.ingested),
    incidentAfterProcessingMs:Date.parse(stages.incidentCreated)-Date.parse(stages.processed),chronologyWarnings};
}
console.log(JSON.stringify({successful:await trace(incident.id),retried:{...await trace(retry.incidentId),retry}},null,2));
