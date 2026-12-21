import { mkdir, writeFile } from 'node:fs/promises';
import { json, login } from '../scripts/client.mjs';

const {accessToken:token}=await login('engineer@atlas.test');
const workloads=['/fleet','/incidents','/fleet/AMR-002/history?limit=50','/events?q=overtemperature&severity=critical'];
const runs=Object.fromEntries(workloads.map(path=>[path,[]]));
for(let i=0;i<45;i++){
  for(const path of workloads){
    const start=performance.now();
    await json(path,{token});
    if(i>=5)runs[path].push(Number((performance.now()-start).toFixed(3)));
  }
}
const quantiles=Object.fromEntries(workloads.map(path=>{
  const order=[...runs[path]].sort((a,b)=>a-b);
  const p=n=>order[Math.ceil(order.length*n)-1];
  return [path,{p50:p(.5),p95:p(.95),p99:p(.99)}];
}));
const directory=new URL('./results/',import.meta.url);
await mkdir(directory,{recursive:true});
await writeFile(new URL('query-latency.json',directory),JSON.stringify({workload:'local synthetic HTTP query timings',
  warmupsPerRoute:5,samplesPerRoute:40,quantilesMs:quantiles,samplesMs:runs},null,2)+'\n');
console.log(JSON.stringify(quantiles));
