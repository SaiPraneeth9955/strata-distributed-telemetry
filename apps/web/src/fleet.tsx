import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Activity, ArrowUpRight, CircleAlert, Database, Play, Radio, Search, ShieldCheck, Truck, WifiOff, X } from 'lucide-react';
import { resource } from './api';
import { Busy, Empty, Failure, FleetTable, Heading, IncidentFeed, Status, TelemetryChart, TextLink } from './components';
import { Facility } from './facility';
import { fullTime, label, type Health, type Incident, type Reading, type Summary, type Vehicle } from './types';

export function Overview({live,facility}: {live:boolean;facility:string}) {
  const nav=useNavigate();
  const fleet=resource<Vehicle[]>('/fleet',10000);
  const incidents=resource<Incident[]>('/incidents',10000);
  const summary=resource<Summary>('/summary',12000);
  const health=resource<Health>('/health',15000);
  const data=summary.data;
  const cards=[{name:'Registered vehicles',value:data?.count,detail:'Fleet inventory',Icon:Truck,style:'blue',to:'/fleet'},
    {name:'Healthy vehicles',value:data?.healthy,detail:'Operating normally',Icon:ShieldCheck,style:'green',to:'/fleet?status=healthy'},
    {name:'Critical incidents',value:data?.critical,detail:(data?.active??'—')+' active incidents',Icon:CircleAlert,style:'red',to:'/incidents?severity=critical'},
    {name:'Offline vehicles',value:data?.offline,detail:'Connection needs review',Icon:WifiOff,style:'amber',to:'/fleet?status=offline'},
    {name:'Telemetry rate',value:data?.rate.toFixed(1),detail:'Events/s · last minute',Icon:Activity,style:'blue',to:'/system'}];
  const active=(incidents.data??[]).filter(i=>i.status!=='RESOLVED');
  const zones = new Map<string,Vehicle[]>();
  for (const vehicle of fleet.data??[]) {
    const group = zones.get(vehicle.zone)??[];
    group.push(vehicle);
    zones.set(vehicle.zone,group);
  }
  return <>
    <Heading title="Operations overview" description={'Monitor fleet health and incidents at '+facility+'.'}>
      <Link className="button" to="/simulation"><Play size={15}/> Run simulation</Link>
    </Heading>
    {(fleet.error||summary.error||incidents.error)&&<Failure error={fleet.error||summary.error||incidents.error}/>}
    <div className="metrics">{cards.map(({name,value,detail,Icon,style,to})=><Link className="metric panel" key={name} to={to}>
      <div className="metric-top"><span className={'metric-icon '+style}><Icon size={16}/></span><ArrowUpRight size={14}/></div>
      <div className="metric-label">{name}</div><strong className="metric-number">{value??'—'}</strong><small>{detail}</small>
    </Link>)}</div>
    <div className="overview-grid">
      <Facility vehicles={fleet.data??[]} onSelect={id=>nav('/fleet/'+id)}/>
      <section className="panel priority"><div className="panel-head"><div><h2>Priority incidents</h2><p>{incidents.data ? active.length+' active' : 'Incident queue'}</p></div><Link className="icon-link" aria-label="View incidents" to="/incidents"><ArrowUpRight size={17}/></Link></div>
        {incidents.isPending?<Busy/>:<IncidentFeed incidents={active.slice(0,6)}/>}
        <div className="panel-footer"><TextLink to="/incidents">View incident queue</TextLink></div>
      </section>
    </div>
    <section className="panel table-panel"><div className="panel-head"><div><h2>Fleet status</h2><p>Latest available readings</p></div><TextLink to="/fleet">Fleet explorer</TextLink></div>
      {fleet.isPending?<Busy/>:<FleetTable fleet={(fleet.data??[]).slice(0,6)} compact/>}
    </section>
    <section className="panel"><div className="panel-head"><h2>Zone status</h2></div>
      <div className="zone-status">{Array.from(zones,([zone,vehicles])=>{
        const healthy=vehicles.filter(vehicle=>vehicle.status==='healthy').length;
        return <div key={zone}><strong>{zone}</strong><span className="mini-bar"><i style={{width:healthy/vehicles.length*100+'%'}}/></span>
          <small>{healthy} of {vehicles.length} healthy</small></div>;
      })}</div>
      {!zones.size&&<Empty>Zone status is unavailable.</Empty>}
    </section>
    <div className="health-strip"><span><Radio size={15}/> {live?'Live updates connected':'Polling for updates'}</span><span><Database size={15}/> {health.data?.kafka.up?'Kafka connected':'Broker status unavailable'}</span>
      <span><Activity size={15}/> {(data?.lastMinute??'—')+' readings in the last minute'}</span><TextLink to="/system">System health</TextLink></div>
  </>;
}
export function Fleet() {
  const {vehicle}=useParams();
  const [params,setParams]=useSearchParams();
  const [page,setPage]=useState(0);
  const [sort,setSort]=useState('id');
  const fleet=resource<Vehicle[]>('/fleet',12000);
  const readings=resource<Reading[]>('/fleet/'+vehicle+'/history',20000,!!vehicle);
  const linked=resource<Incident[]>('/incidents?vehicle='+vehicle,15000,!!vehicle);
  const selected=fleet.data?.find(item=>item.id===vehicle);
  const status=params.get('status')??'';
  const query=params.get('q')??'';
  const results=(fleet.data??[]).filter(v=>(!status||v.status===status)&&[v.id,v.model,v.zone].some(t=>t.toLowerCase().includes(query.toLowerCase())))
    .sort((a,b)=>sort==='battery'?(a.telemetry?.battery??101)-(b.telemetry?.battery??101):sort==='temperature'?
      (b.telemetry?.temperature??-1)-(a.telemetry?.temperature??-1):a.id.localeCompare(b.id));
  const scoped=(key:string,value:string)=>{const next=new URLSearchParams(params);if(value)next.set(key,value);else next.delete(key);setParams(next,{replace:true});setPage(0);};
  return <>
    <Heading title="Fleet explorer" description="Inspect the vehicle registry and recent telemetry."/>
    <section className="panel"><div className="filterbar">
      <label className="searchbox"><Search size={17}/><input aria-label="Filter fleet" placeholder="Filter by vehicle, model, or zone" value={query} onChange={e=>scoped('q',e.target.value)}/></label>
      <select aria-label="Filter fleet status" value={status} onChange={e=>scoped('status',e.target.value)}><option value="">All statuses</option>
        {['healthy','degraded','offline','maintenance'].map(value=><option value={value} key={value}>{label(value)}</option>)}</select>
      <select aria-label="Sort fleet" value={sort} onChange={e=>{setSort(e.target.value);setPage(0);}}><option value="id">Vehicle ID</option><option value="battery">Lowest battery</option><option value="temperature">Highest temperature</option></select>
    </div>{fleet.error?<Failure error={fleet.error}/>:fleet.isPending?<Busy/>:<FleetTable fleet={results.slice(page*12,page*12+12)}/>}
    <div className="pagination"><span>{results.length} matching vehicles</span><button disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</button><button disabled={(page+1)*12>=results.length} onClick={()=>setPage(p=>p+1)}>Next</button></div></section>
    {vehicle&&<aside className="drawer" aria-labelledby="vehicle-title">
      <div className="panel-head"><div><h2 id="vehicle-title">{vehicle}</h2><p>{selected?.name}</p></div><Link className="button" to={'/fleet'+(params.size?'?'+params.toString():'')} aria-label="Close vehicle details"><X size={18}/></Link></div>
      {!selected&&!fleet.isPending?<Empty>Vehicle unavailable.</Empty>:selected&&<>
        <div className="drawer-section"><Status value={selected.status}/><dl className="facts"><dt>Zone</dt><dd>{selected.zone}</dd><dt>Last reading</dt><dd>{fullTime(selected.telemetry?.observedAt)}</dd></dl></div>
        <div className="drawer-section"><h3>Telemetry history</h3>{readings.error?<Failure error={readings.error}/>:readings.isPending?<Busy/>:<TelemetryChart samples={readings.data??[]}/>}</div>
        <div className="drawer-section"><h3>Related incidents</h3>{linked.error?<Failure error={linked.error}/>:<IncidentFeed incidents={linked.data??[]}/>}<TextLink to={'/dependencies?vehicle='+vehicle}>Inspect dependencies</TextLink></div>
      </>}
    </aside>}
  </>;
}
