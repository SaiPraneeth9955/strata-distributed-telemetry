import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Clock3, History, Pause, Play, RotateCcw } from 'lucide-react';
import { api, resource } from './api';
import { Busy, Empty, Failure, Heading, Status, TelemetryChart, TextLink } from './components';
import { Facility } from './facility';
import { fullTime, label, type Detail, type Identity, type Incident, type Replay, type Vehicle } from './types';

export function Incidents() {
  const [params,setParams]=useSearchParams();
  const status=params.get('status')??'';
  const severity=params.get('severity')??'';
  const data=resource<Incident[]>('/incidents'+(params.size?'?'+params.toString():''),10000);
  const set=(field:string,value:string)=>{const next=new URLSearchParams(params);if(value)next.set(field,value);else next.delete(field);setParams(next);};
  return <>
    <Heading title="Incident workspace" description="Triage alerts, assign ownership, and record resolution."/>
    <section className="panel"><div className="filterbar">
      <select aria-label="Filter incident status" value={status} onChange={e=>set('status',e.target.value)}><option value="">All statuses</option>
        {['OPEN','ACKNOWLEDGED','IN_PROGRESS','RESOLVED','REOPENED'].map(s=><option key={s} value={s}>{label(s)}</option>)}</select>
      <select aria-label="Filter incident severity" value={severity} onChange={e=>set('severity',e.target.value)}><option value="">All severities</option><option value="critical">Critical</option><option value="warning">Warning</option></select>
      <span className="quiet">{data.data?.length??'—'} incidents</span>
    </div>{data.error?<Failure error={data.error}/>:data.isPending?<Busy/>:<div className="table-wrap"><table><thead><tr><th>Incident</th><th>Severity</th><th>Vehicle</th><th>Status</th><th>Owner</th><th>Updated</th></tr></thead>
      <tbody>{data.data.map(i=><tr key={i.id}><td><Link className="record" to={'/incidents/'+i.id}>{i.title}</Link><small className="mono">{i.id.slice(0,8)}</small></td><td><Status value={i.severity}/></td><td><Link to={'/fleet/'+i.vehicle}>{i.vehicle}</Link></td><td><Status value={i.status}/></td><td>{i.owner_name??'Unassigned'}</td><td>{fullTime(i.updated)}</td></tr>)}</tbody></table>
      {!data.data.length&&<Empty>No incidents match the active filters.</Empty>}</div>}</section>
  </>;
}
const actions:Record<string,string[]>={
  OPEN:['acknowledge','escalate','resolve'],ACKNOWLEDGED:['start','escalate','resolve'],IN_PROGRESS:['escalate','resolve'],
  RESOLVED:['reopen'],REOPENED:['acknowledge','start','escalate','resolve']
};
export function IncidentDetail({user}: {user:Identity}) {
  const {id}=useParams();
  const path='/incidents/'+id;
  const data=resource<Detail>(path,14000);
  const owners=resource<{id:string;name:string}[]>('/operators',undefined,user.role!=='viewer');
  const [action,setAction]=useState('');
  const [owner,setOwner]=useState('');
  const [note,setNote]=useState('');
  const [pending,setPending]=useState(false);
  const [error,setError]=useState<unknown>(null);
  if(data.error)return <Failure error={data.error}/>;
  if(!data.data)return <Busy/>;
  const {incident,timeline,notifications}=data.data;
  const allowed=[...(actions[incident.status]??[]).filter(value=>value!=='reopen'||user.role==='admin'),'assign','note'];
  async function submit(event:FormEvent) {
    event.preventDefault();setPending(true);setError(null);
    try{
      await api(path,{method:'PATCH',body:JSON.stringify({version:incident.version,action,owner:owner||undefined,note:note.trim()||undefined})});
      setAction('');setNote('');
    }catch(err){setError(err);}finally{await data.refetch();setPending(false);}
  }
  return <>
    <Link className="text-link back" to="/incidents"><ArrowLeft size={15}/> Incident queue</Link>
    <Heading title={incident.title} description={incident.vehicle+' · Opened '+fullTime(incident.created)}>
      <Link className="button primary" to={path+'/replay'}><History size={16}/> Open replay</Link>
    </Heading>
    <div className="detail-grid"><section className="panel detail">
      <div className="panel-head"><h2>Investigation</h2><Status value={incident.severity}/></div>
      <div className="content"><dl className="facts"><dt>Status</dt><dd><Status value={incident.status}/></dd><dt>Affected vehicle</dt><dd><Link className="record" to={'/fleet/'+incident.vehicle}>{incident.vehicle}</Link></dd>
        <dt>Component</dt><dd>{incident.evidence.component}</dd><dt>Observed / threshold</dt><dd>{incident.evidence.observed} / {incident.evidence.threshold}</dd>
        <dt>Correlation ID</dt><dd className="mono"><Link to={'/events?q='+incident.correlation_id}>{incident.correlation_id}</Link></dd><dt>Revision</dt><dd className="mono">{incident.version}</dd></dl>
        <TextLink to={'/dependencies?vehicle='+incident.vehicle+'&incident='+incident.id}>Inspect related dependencies</TextLink></div>
      {user.role!=='viewer'&&<form className="content operation-form" onSubmit={submit}><h3>Update incident</h3>
        <label>Action<select required value={action} onChange={e=>setAction(e.target.value)}><option value="">Choose action</option>{allowed.map(value=><option key={value} value={value}>{label(value)}</option>)}</select></label>
        {action==='assign'&&<label>Owner<select required value={owner} onChange={e=>setOwner(e.target.value)}><option value="">Choose operations user</option>{owners.data?.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
        {action&&<label>{['resolve','reopen','note'].includes(action)?'Reason':'Note (optional)'}<textarea maxLength={1000} required={['resolve','reopen','note'].includes(action)} value={note} onChange={e=>setNote(e.target.value)}/></label>}
        {error!=null&&<Failure error={error}/>}<button className="primary" disabled={!action||pending}>{pending?'Saving…':'Save update'}</button>
      </form>}
    </section><section className="panel"><div className="panel-head"><h2>Incident timeline</h2><Clock3 size={17}/></div>
      <div className="content timeline">{timeline.map(event=><div key={event.id} className="timeline-item"><i/><div><strong>{label(event.action)}</strong><p>{event.actor_name??'Telemetry pipeline'} · {fullTime(event.occurred)}</p>{event.details.note&&<p>{event.details.note}</p>}</div></div>)}
        {notifications.map(n=><div key={n.delivery_key} className="timeline-item"><i/><div><strong>Notification delivered</strong><p>{label(n.channel)} · {fullTime(n.delivered)}</p>
          {!!n.clockDiscontinuity&&<p>Receipt clock precedes its source event. Replay follows the workflow order.</p>}</div></div>)}</div>
    </section></div>
  </>;
}

export function ReplayWorkspace() {
  const {id}=useParams();
  const nav=useNavigate();
  const query=resource<Replay>('/incidents/'+id+'/replay');
  const [index,setIndex]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [speed,setSpeed]=useState(1);
  const frames=useMemo(()=>{
    if(!query.data)return [];
    const replay=query.data;
    return [...new Set([...replay.samples.flatMap(s=>[Date.parse(s.observedAt),...(s.anomalies.length?[Date.parse(s.processedAt)]:[])]),
      ...replay.timeline.map(t=>Date.parse(t.occurred)),...replay.notifications.map(n=>Date.parse(n.timelineAt??n.delivered))])].sort((a,b)=>a-b);
  },[query.data]);
  const running=playing&&index<frames.length-1;
  useEffect(()=>{
    if(!running)return;
    const timer=window.setTimeout(()=>setIndex(previous=>previous+1),900/speed);
    return()=>window.clearTimeout(timer);
  },[running,index,speed]);
  if(query.error)return <Failure error={query.error}/>;
  if(!query.data)return <Busy/>;
  const replay=query.data;
  const now=frames[index];
  const recorded=Date.parse(replay.samples[0]?.observedAt??'');
  const reading=now>=recorded?[...replay.samples].reverse().find(sample=>Date.parse(sample.observedAt)<=now):undefined;
  const status=reading?.componentState==='disconnected'?'offline':reading?.anomalies.length?'degraded':'healthy';
  const positioned:Vehicle[]=reading?[{id:replay.incident.vehicle, name:replay.incident.vehicle,model:'',zone:'',facility_name:'',status,telemetry:reading}]:[];
  const sequence=[...replay.timeline.map(t=>({ key:'a'+t.id, time:t.occurred,title:label(t.action),detail:t.actor_name??'Telemetry pipeline' })),
    ...replay.notifications.map(n=>({key:n.delivery_key,time:n.timelineAt??n.delivered,title:'Notification delivered',
      detail:n.clockDiscontinuity?n.channel+' · receipt clock '+fullTime(n.delivered):n.channel})),
    ...replay.samples.filter(s=>s.anomalies.length).map(s=>({key:s.eventId,time:s.processedAt,title:s.anomalies[0].reason,detail:'Recorded anomaly'}))
  ].sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
  return <>
    <Link className="text-link back" to={'/incidents/'+id}><ArrowLeft size={15}/> Incident detail</Link>
    <Heading title="Incident replay" description={replay.incident.title+' · '+replay.incident.vehicle}><span className="badge warning"><History size={14}/> Historical replay</span></Heading>
    <section className="panel replay-controls"><div className="controls">
      <button className="primary" disabled={frames.length<2} onClick={()=>{if(running)setPlaying(false);else{if(index>=frames.length-1)setIndex(0);setPlaying(true);}}}>{running?<Pause size={16}/>:<Play size={16}/>} {running?'Pause':'Play'}</button>
      <button onClick={()=>{setIndex(0);setPlaying(false);}}><RotateCcw size={16}/> Restart</button>
      <select aria-label="Playback speed" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[.5,1,2,4].map(s=><option key={s} value={s}>{s}×</option>)}</select>
      <span className="mono">{Number.isFinite(now)?fullTime(new Date(now).toISOString()):'No recorded timestamp'}</span>
    </div><label className="scrub">Recorded timestamps<input type="range" min="0" max={Math.max(0,frames.length-1)} value={index} disabled={!frames.length} onChange={e=>{setIndex(Number(e.target.value));setPlaying(false);}}/><span>{frames.length} frames</span></label>
    {replay.truncated&&<p className="quiet">Telemetry window reached the 2,000-sample display limit.</p>}
    {replay.afterWindowOpen&&<p className="quiet">The post-incident capture window is still open. Revisit to load later evidence.</p>}</section>
    <div className="overview-grid replay-grid"><Facility vehicles={positioned} selected={replay.incident.vehicle} onSelect={vehicle=>nav('/fleet/'+vehicle)}/>
      <section className="panel"><div className="panel-head"><h2>Recorded state</h2></div><div className="content">
        {reading?<><Status value={status}/><dl className="facts"><dt>Battery</dt><dd>{reading.battery}%</dd><dt>Motor</dt><dd>{reading.temperature} °C</dd>
          <dt>Speed</dt><dd>{reading.speed} m/s</dd><dt>Observed</dt><dd>{fullTime(reading.observedAt)}</dd><dt>Ingested</dt><dd>{fullTime(reading.ingestedAt)}</dd><dt>Processed</dt><dd>{fullTime(reading.processedAt)}</dd></dl></>:<Empty>No telemetry at this timestamp.</Empty>}
      </div></section></div>
    <div className="detail-grid"><section className="panel"><div className="panel-head"><h2>Recorded sensor measurements</h2></div><TelemetryChart samples={replay.samples} cursor={now}/></section>
      <section className="panel"><div className="panel-head"><h2>Evidence timeline</h2></div><div className="content timeline">{sequence.map(entry=>
        <button type="button" onClick={()=>{setPlaying(false);setIndex(frames.indexOf(Date.parse(entry.time)));}} className={'timeline-item '+(Date.parse(entry.time)>now?'future':'')} key={entry.key}><i/><span><strong>{entry.title}</strong><small>{entry.detail} · {fullTime(entry.time)}</small></span></button>)}</div></section></div>
  </>;
}
