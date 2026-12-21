import assert from 'node:assert/strict';
import { json, login, until } from '../scripts/client.mjs';

const {accessToken:token}=await login('engineer@atlas.test');
const {accessToken:other}=await login('engineer@boreal.test');
const incidents=await json('/incidents',{token});
const sample=incidents.find(item=>item.vehicle==='AMR-002'&&item.kind==='thermal');
assert.ok(sample,'Run the demo seed first');
const modes=new Set(process.argv.slice(2));
const evidence={};
if(modes.has('graph')){
  const graph=await until(()=>json('/dependencies/AMR-002',{token}).catch(()=>null),{timeout:60000});
  const charger=graph.dependencies.find(item=>item.kind==='USES_CHARGING_BUS');
  assert.ok(charger);
  assert.ok(['AMR-002','AMR-007','AMR-012'].every(vehicle=>charger.affected.includes(vehicle)));
  assert.ok(graph.matched.some(item=>item.vehicle==='AMR-007'));
  assert.ok(graph.matched.some(item=>item.vehicle==='AMR-012'));
  evidence.graph={charger,matchingVehicles:graph.matched.map(item=>item.vehicle),separate:graph.competing.map(item=>item.vehicle)};
}
if(modes.has('search')){
  const path='/events?q='+sample.correlation_id+'&severity=critical';
  const search=await until(async()=>{
    const result=await json(path,{token}).catch(()=>null);
    return result?.hits.some(event=>event.id===sample.id)?result:null;
  },{timeout:80000});
  assert.ok(search.hits.every(hit=>hit.org==='atlas'));
  assert.equal((await json(path,{token:other})).total,0);
  evidence.search={total:search.total,matchingIncident:sample.id,crossTenantMatches:0};
}
if(modes.has('automation')){
  const path='/incidents/'+sample.id;
  const detail=await until(async()=>{
    const value=await json(path,{token});
    return value.notifications.length?value:null;
  },{timeout:75000});
  assert.ok(detail.notifications.some(item=>item.channel==='escalation'));
  assert.equal(new Set(detail.notifications.map(item=>item.delivery_key)).size,detail.notifications.length);
  evidence.automation={incidentId:sample.id,deliveries:detail.notifications};
}
if(modes.has('observability')){
  const root='http://127.0.0.1:'+(process.env.STRATA_METRICS_PORT??9095);
  const scrape=await until(async()=>{
    try{
      const result=await fetch(root+'/api/v1/query?query=strata_business_processed_total',{signal:AbortSignal.timeout(2500)});
      const values=(await result.json()).data?.result;
      return values?.length?values:null;
    }catch{return null;}
  },{timeout:45000});
  evidence.observability=scrape.map(item=>({value:item.value[1],job:item.metric.job}));
}
console.log(JSON.stringify(evidence));
