import { createHash } from 'node:crypto';

export function eventId(key) {
  const hash=createHash('sha256').update(key).digest('hex');
  return [hash.slice(0,8),hash.slice(8,12),'4'+hash.slice(13,16),'8'+hash.slice(17,20),hash.slice(20,32)].join('-');
}
function randomSource(seed) {
  let state=seed>>>0;
  return ()=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return state/4294967296;
  };
}
export function generate({seed=19,org='atlas',count=32,frames=10,intervalMs=30000,startMs,scenario='demo',run='demo'}) {
  const random=randomSource(seed);
  const readings=[];
  for(let frame=0;frame<frames;frame++){
    for(let i=1;i<=count;i++){
      const vehicle=(org==='atlas'?'AMR-':'BLR-')+String(i).padStart(3,'0');
      const key=[run,seed,org,vehicle,frame].join('/');
      const shared=scenario==='demo'&&org==='atlas'&&[2,7,12].includes(i)&&frame>=frames-2;
      const reserve=scenario==='demo'&&org==='atlas'&&i===9&&frame===frames-1;
      const offline=scenario==='demo'&&i%13===0&&frame===frames-1;
      const zone=(i-1)%5;
      const columns=[[12,24],[36,60],[70,86],[68,88],[12,27]];
      const rows=[[13,42],[11,43],[11,43],[62,87],[64,88]];
      const draw=([start,end])=>Number((start+(end-start)*random()).toFixed(2));
      readings.push({
        eventId:eventId(key),schemaVersion:frame%2===0?1:2,vehicle,sensor:'powertrain',sequence:frame+1,
        observedAt:new Date(startMs+frame*intervalMs).toISOString(),
        correlationId:shared?eventId(run+'/shared-bus'):eventId(key+'/trace'),
        battery:reserve?11:Number((82-i%7*4-(frame%60)/3-random()*2).toFixed(1)),
        temperature:shared?Number((88+random()*7).toFixed(1)):Number((43+i%8+random()*7).toFixed(1)),
        speed:offline?0:Number((1.1+random()*2.8).toFixed(2)),load:Number((33+i%7*7+random()*5).toFixed(1)),
        position:{x:draw(columns[zone]),z:draw(rows[zone])},componentState:offline?'disconnected':'nominal',
        ...(frame%2===1&&i%3===0?{firmware:'drive-2.4.1'}:{})
      });
    }
  }
  return readings;
}
