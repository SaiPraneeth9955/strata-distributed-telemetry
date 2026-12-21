import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Activity, Box, GitFork, RotateCcw, Search, ShieldCheck, Thermometer, WifiOff } from 'lucide-react';
import { api, resource } from './api';
import { Busy, Empty, Failure, Heading, Status, TextLink } from './components';
import { fullTime, label, type Health, type Identity, type Vehicle } from './types';

type Observation = {id:string;vehicle:string;title:string;created:string};
type Graph = { dependencies: {name:string;kind:string;affected:string[]}[]; related: Observation[];
  anchor:string; correlationWindowMinutes:number; matched:Observation[]; competing:Observation[] };
export function Dependencies() {
  const fleet=resource<Vehicle[]>('/fleet',18000);
  const [params,setParams]=useSearchParams();
  const vehicle=params.get('vehicle')??fleet.data?.[0]?.id??'';
  const incident=params.get('incident');
  const graph=resource<Graph>('/dependencies/'+vehicle+(incident?'?incident='+encodeURIComponent(incident):''),20000,!!vehicle);
  const [dependency,setDependency]=useState('');
  const selected=graph.data?.dependencies.find(item=>item.name===dependency);
  return <>
    <Heading title="Dependency explorer" description="Trace shared equipment and compare recent observations."/>
    <section className="panel"><div className="filterbar"><label htmlFor="graph-vehicle">Vehicle</label>
      <select id="graph-vehicle" value={vehicle} onChange={e=>{setParams({vehicle:e.target.value});setDependency('');}}>
        {fleet.data?.map(v=><option key={v.id}>{v.id}</option>)}</select><button onClick={()=>{setParams({});setDependency('');}}>Reset</button></div>
      {graph.error?<Failure error={graph.error}/>:graph.isPending?<Busy/>:<div className="content dependency-grid">
        <div><h3>Upstream relationships</h3><div className="dependency-list">{graph.data.dependencies.map(dep=><button key={dep.name} aria-pressed={dependency===dep.name}
          onClick={()=>setDependency(dep.name)}><GitFork size={17}/><span><strong>{dep.name}</strong><small>{dep.kind} · {dep.affected.length} linked vehicles</small></span></button>)}</div></div>
        <div><h3>Affected vehicles</h3>{selected?<div className="tags">{selected.affected.map(v=><Link key={v} to={'/fleet/'+v} className="badge">{v}</Link>)}</div>:<Empty>Select a dependency to see linked vehicles.</Empty>}</div>
      </div>}</section>
    {graph.data&&<section className="panel"><div className="panel-head"><div><h2>Related observations</h2><p>Same-zone incidents in a {graph.data.correlationWindowMinutes}-minute window around {fullTime(graph.data.anchor)}.</p></div></div>
      <div className="content">
        <p>{graph.data.matched.length ? 'Matching signals within two minutes on '+graph.data.matched.map(item=>item.vehicle).join(', ')+'. They share the same incident type and correlation ID.' : 'No matching incident type and correlation ID within two minutes.'}</p>
        {!!graph.data.competing.length&&<p className="quiet">Separate signals in the same window on {graph.data.competing.map(item=>item.vehicle).join(', ')}.</p>}
      </div>
      <div className="table-wrap"><table><thead><tr><th>Vehicle</th><th>Observation</th><th>Time</th></tr></thead><tbody>{graph.data.related.map(i=><tr key={i.id}><td>{i.vehicle}</td><td><Link className="record" to={'/incidents/'+i.id}>{i.title}</Link></td><td>{fullTime(i.created)}</td></tr>)}</tbody></table>
      {!graph.data.related.length&&<Empty>No recent incidents in this zone.</Empty>}</div></section>}
  </>;
}
type EventResult = {total:number;hits:Record<string,unknown>[]};
export function Events() {
  const [params,setParams]=useSearchParams();
  const [selected,setSelected]=useState<Record<string,unknown>|null>(null);
  const result=resource<EventResult>('/events?'+params,16000);
  const offset=Number(params.get('offset')??0);
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();const next=new URLSearchParams();
    for(const [key,value] of new FormData(event.currentTarget)){
      if(value)next.set(key,key==='from'||key==='to'?new Date(String(value)).toISOString():String(value));
    }
    setSelected(null);setParams(next);
  }
  function page(delta:number){const next=new URLSearchParams(params);next.set('offset',String(offset+delta));setParams(next);setSelected(null);}
  return <>
    <Heading title="Event explorer" description="Search asynchronously indexed telemetry and workflow events."/>
    <section className="panel"><form className="filterbar" onSubmit={submit}>
      <label className="searchbox"><Search size={17}/><input aria-label="Search indexed events" name="q" placeholder="Text or correlation ID" defaultValue={params.get('q')??''}/></label>
      <input aria-label="Vehicle filter" name="vehicle" placeholder="Vehicle ID" defaultValue={params.get('vehicle')??''}/>
      <select aria-label="Severity filter" name="severity" defaultValue={params.get('severity')??''}><option value="">All severities</option><option>critical</option><option>warning</option></select>
      <select aria-label="Event type filter" name="type"><option value="">All event types</option><option>telemetry.processed.v1</option><option>incident.created.v1</option><option>incident.updated.v1</option></select>
      <label>From <input name="from" type="datetime-local"/></label><label>To <input name="to" type="datetime-local"/></label>
      <button className="primary">Search</button>
    </form>{result.error?<Failure error={result.error}/>:result.isPending?<Busy/>:<>
      <div className="table-wrap"><table><thead><tr><th>Event</th><th>Vehicle</th><th>Type</th><th>Indexed</th></tr></thead>
      <tbody>{result.data.hits.map(hit=><tr key={String(hit.eventId)}><td><button className="as-link" onClick={()=>setSelected(hit)}>{String(hit.title)}</button></td><td>{String(hit.vehicle??'—')}</td><td className="mono">{String(hit.type)}</td><td>{fullTime(String(hit.indexedAt))}</td></tr>)}</tbody></table>
      {!result.data.hits.length&&<Empty>No indexed events match these filters.</Empty>}</div>
      <div className="pagination"><span>{result.data.total} results</span><button disabled={offset===0} onClick={()=>page(-50)}>Previous</button><button disabled={offset+50>=result.data.total||offset>=9850} onClick={()=>page(50)}>Next</button></div></>}
    </section>
    {selected&&<section className="panel"><div className="panel-head"><h2>Event details</h2><button onClick={()=>setSelected(null)}>Close</button></div><pre className="content">{JSON.stringify(selected,null,2)}</pre></section>}
  </>;
}
export function SystemHealth() {
  const query=resource<Health>('/health',8000);
  if(query.error)return <Failure error={query.error}/>;
  if(query.isPending)return <Busy/>;
  const h=query.data;
  const items=[['API consumer',h.api],['Kafka',h.kafka?.up],['MySQL',h.mysql],['MongoDB',h.mongo],['Redis',h.redis],
    ['Python processor',h.processor?.up],['Elasticsearch',h.search?.up],['Neo4j',h.graph?.up]] as const;
  const measures=[['Raw consumer lag',h.kafka?.rawLag],['Business consumer lag',h.kafka?.processedLag],['DLQ offset span',h.kafka?.deadLetterOffsetSpan],
    ['Pending outbox rows',h.outboxPending],['Accepted this API process',h.metrics.accepted],['Processed this API process',h.metrics.processed],
    ['Duplicate deliveries this API process',h.metrics.duplicate],['Last ingest-to-persist latency (ms)',h.metrics.lastLatencyMs]] as const;
  return <>
    <Heading title="System health" description="Broker offsets, service probes, and process-local counters."/>
    <div className="detail-grid"><section className="panel"><div className="panel-head"><h2>Service availability</h2></div>
      <div className="content"><dl className="facts">{items.map(([name,up])=><div key={name}><dt>{name}</dt><dd><Status value={up?'healthy':'unavailable'}/></dd></div>)}</dl></div>
    </section><section className="panel"><div className="panel-head"><h2>Pipeline metrics</h2><Activity size={17}/></div>
      <div className="content"><dl className="facts">{measures.map(([name,value])=><div key={name}><dt>{name}</dt><dd className="mono">{value??'—'}</dd></div>)}</dl></div>
    </section></div>
  </>;
}
export function Simulation({user}: {user:Identity}) {
  const fleet=resource<Vehicle[]>('/fleet',15000);
  const [vehicle,setVehicle]=useState('');
  const [message,setMessage]=useState('');
  const [failure,setFailure]=useState<unknown>(null);
  const [busy,setBusy]=useState(false);
  const chosen=vehicle||fleet.data?.[0]?.id||'';
  async function inject(scenario:string){
    setBusy(true);setFailure(null);setMessage('');
    try{
      const output=await api<{correlationId:string}>('/simulation',{method:'POST',body:JSON.stringify({vehicle:chosen,scenario})});
      setMessage('Kafka accepted '+label(scenario).toLowerCase()+' for '+chosen+'. Correlation '+output.correlationId);
    }catch(error){setFailure(error);}finally{setBusy(false);}
  }
  const options=[['thermal','Motor overtemperature',Thermometer],['battery','Low battery reserve',Activity],['disconnect','Controller disconnect',WifiOff],
    ['component','Controller degradation',Box],['duplicate','Duplicate delivery',RotateCcw],['normal','Nominal reading',ShieldCheck]] as const;
  return <>
    <Heading title="Simulation controls" description="Send synthetic telemetry through the live processing pipeline."/>
    <section className="panel"><div className="panel-head"><div><h2>Send a scenario</h2><p>Development data only</p></div><span className="badge warning">Simulation</span></div>
      <div className="content"><label className="field">Target vehicle<select value={chosen} onChange={e=>setVehicle(e.target.value)}>
        {fleet.data?.map(v=><option key={v.id}>{v.id}</option>)}</select></label>
        {user.role==='viewer'&&<p>Sending scenarios requires an operations role.</p>}
        <div className="scenario-grid">{options.map(([key,title,Icon])=><button key={key} disabled={busy||!chosen||user.role==='viewer'} onClick={()=>void inject(key)}><Icon size={17}/>{title}</button>)}</div>
        {message&&<p className="notice" role="status">{message}</p>}{failure!=null&&<Failure error={failure}/>}
        <TextLink to="/incidents">Open incident queue</TextLink>
      </div></section>
  </>;
}
