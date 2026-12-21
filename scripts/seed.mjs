import { generate } from '../apps/simulator/scenario.mjs';
import { ingest, json, login, until } from './client.mjs';

const seed=Number(process.env.SEED??19);
const frames=12;
const intervalMs=45000;
const now=Date.now();
const run=process.env.DEMO_RUN??'initial';
let accepted=0;
for(const [org,count] of [['atlas',32],['boreal',8]]){
  const readings=generate({seed,org,count,frames,intervalMs,startMs:now-(frames-1)*intervalMs-2000,run});
  for(let index=0;index<readings.length;index+=80){
    const result=await ingest(org,readings.slice(index,index+80));
    accepted+=result.accepted;
  }
}
const {accessToken:token}=await login('engineer@atlas.test');
const fleet=await until(async()=>{
  const state=await json('/health',{token});
  if(state.kafka.rawLag!==0||state.kafka.processedLag!==0)return null;
  const data=await json('/fleet',{token});
  return data.length===32&&data.every(item=>item.telemetry)?data:null;
});
console.log(JSON.stringify({accepted,atlasVehicles:fleet.length,
  registeredIncidents:(await json('/incidents',{token})).length,seed,run}));
