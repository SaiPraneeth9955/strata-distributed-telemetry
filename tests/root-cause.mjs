import assert from 'node:assert/strict';
import { generate } from '../apps/simulator/scenario.mjs';
import { ingest, json, login, until } from '../scripts/client.mjs';

const {accessToken:token}=await login('engineer@atlas.test');
const run=crypto.randomUUID();
const shared=crypto.randomUUID();
const separate=crypto.randomUUID();
const [a,b,c,d]=generate({startMs:Date.now(),frames:1,count:4,run,scenario:'normal'});
await ingest('atlas',[
  {...a,vehicle:'AMR-002',componentState:'degraded',correlationId:shared},
  {...b,vehicle:'AMR-007',componentState:'degraded',correlationId:shared},
  {...c,vehicle:'AMR-012',componentState:'degraded',correlationId:shared},
  {...d,vehicle:'AMR-017',battery:12,correlationId:separate}
]);
const graph=await until(async()=>{
  const value=await json('/dependencies/AMR-002',{token}).catch(()=>null);
  return value?.matched?.length>=2&&value?.competing?.some(item=>item.vehicle==='AMR-017')?value:null;
});
const matched=[...new Set(graph.matched.map(item=>item.vehicle))].sort();
assert.deepEqual(matched,['AMR-007','AMR-012']);
assert.ok(graph.competing.some(item=>item.vehicle==='AMR-017'));
assert.ok(!matched.includes('AMR-017'));
console.log(JSON.stringify({passed:true,expectedShared:['AMR-007','AMR-012'],matched,expectedSeparate:'AMR-017',
  separate:graph.competing.map(item=>item.vehicle),sharedCorrelation:shared,separateCorrelation:separate}));
