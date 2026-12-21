import { Injectable, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { config } from './config';
import { mongo, newest, rows } from './db';

type HeartbeatStatus='online'|'offline'|'awaiting'|'maintenance';
const heartbeats=mongo.db().collection<{_id:string;org:string;vehicle:string;status:HeartbeatStatus;
  lastObservedAt:string|null;checkedAt:Date;changedAt:Date}>('vehicle_heartbeats');

export function heartbeatStatus(baseline:string, observedAt:string|undefined, now:number):HeartbeatStatus {
  if(baseline==='maintenance')return 'maintenance';
  if(!observedAt)return baseline==='offline'?'offline':'awaiting';
  return now-Date.parse(observedAt)>=config.HEARTBEAT_TIMEOUT_MS?'offline':'online';
}
export function heartbeatSnapshot(org:string) {
  return heartbeats.find({org}).sort({vehicle:1}).limit(300).toArray();
}

@Injectable()
export class HeartbeatMonitor implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer?:NodeJS.Timeout;
  private active?:Promise<void>;
  private closing=false;
  onApplicationBootstrap(){this.schedule(1000);}
  private schedule(delay:number){
    if(this.closing)return;
    this.timer=setTimeout(()=>{
      this.active=this.scan().catch(error=>console.warn(JSON.stringify({event:'heartbeat.scan_failed',message:error.message})))
        .finally(()=>this.schedule(config.HEARTBEAT_INTERVAL_MS));
    },delay);
  }
  private async scan(){
    let org='', id='';
    for(;;){
      const page=await rows(`SELECT org,id,baseline FROM vehicles WHERE org>? OR (org=? AND id>?)
        ORDER BY org,id LIMIT 25`,[org,org,id]);
      if(!page.length||this.closing)return;
      const [{checkedAt}]=await rows('SELECT UTC_TIMESTAMP(3) AS checkedAt');
      const at=new Date(checkedAt);
      await Promise.all(page.map(async vehicle=>{
        const reading=await newest(vehicle.org,vehicle.id);
        const status=heartbeatStatus(vehicle.baseline,reading?.observedAt,at.getTime());
        const key=vehicle.org+'/'+vehicle.id;
        await heartbeats.updateOne({_id:key},[
          {$set:{org:vehicle.org,vehicle:vehicle.id,lastObservedAt:reading?.observedAt??null,checkedAt:at,
            changedAt:{$cond:[{$eq:['$status',status]},'$changedAt',at]},status}}
        ],{upsert:true});
      }));
      ({org,id}=page[page.length-1]);
    }
  }
  async onApplicationShutdown(){
    this.closing=true;
    clearTimeout(this.timer);
    await this.active;
  }
}
