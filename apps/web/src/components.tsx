import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, CircleAlert } from 'lucide-react';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fullTime, hour, label, type Incident, type Reading, type Vehicle } from './types';

export function Status({value}: {value:string}) {
  return <span className={'badge '+value.toLowerCase().replaceAll('_','-')}><i/>{label(value)}</span>;
}
export function Empty({children}: {children:ReactNode}) { return <div className="empty">{children}</div>; }
export function Failure({error}: {error:unknown}) {
  return <div className="notice error" role="alert"><CircleAlert size={17}/>{error instanceof Error ? error.message : 'Unable to load data.'}</div>;
}
export function Busy() {return <div className="busy" role="status">Loading records…</div>;}
export function Heading({title,description,children}: {title:string;description:string;children?:ReactNode}) {
  return <div className="heading"><div><h1>{title}</h1><p>{description}</p></div>{children}</div>;
}
export function TextLink({to,children}: {to:string;children:ReactNode}) {
  return <Link className="text-link" to={to}>{children}<ArrowRight size={14}/></Link>;
}
export function FleetTable({fleet,compact=false}: {fleet:Vehicle[];compact?:boolean}) {
  const location=useLocation();
  return <div className="table-wrap"><table><thead><tr>
    <th>Vehicle</th><th>Status</th><th>Zone</th><th>Battery</th><th>Motor temp.</th>{!compact && <th>Load</th>}<th>Last reading</th>
  </tr></thead><tbody>{fleet.map(v=><tr key={v.id}>
    <td><Link className="record" to={'/fleet/'+v.id+(location.pathname.startsWith('/fleet')?location.search:'')}>{v.id}</Link><small>{v.model}</small></td>
    <td><Status value={v.status}/></td><td>{v.zone}</td>
    <td className="number">{v.telemetry?<>{Math.round(v.telemetry.battery)}%<span className="mini-bar"><i style={{width:v.telemetry.battery+'%'}}/></span></>:'—'}</td>
    <td className={v.telemetry && v.telemetry.temperature>=82?'number alert-text':'number'}>{v.telemetry?Math.round(v.telemetry.temperature)+' °C':'—'}</td>
    {!compact&&<td className="number">{v.telemetry?Math.round(v.telemetry.load)+'%':'—'}</td>}
    <td className="number" title={fullTime(v.telemetry?.observedAt)}>{hour(v.telemetry?.observedAt)}</td>
  </tr>)}</tbody></table>{!fleet.length&&<Empty>No vehicles match the active filters.</Empty>}</div>;
}
export function IncidentFeed({incidents}: {incidents:Incident[]}) {
  return <div className="incident-feed">{incidents.length ? incidents.map(incident=><Link className="feed-item" to={'/incidents/'+incident.id} key={incident.id}>
    <span className={'incident-icon '+incident.severity}><CircleAlert size={17}/></span>
    <span><strong>{incident.title}</strong><small>{incident.vehicle} <span>·</span> {label(incident.status)}</small></span>
    <time title={fullTime(incident.created)}>{hour(incident.created)}</time>
  </Link>):<Empty>No active incidents.</Empty>}</div>;
}
export function TelemetryChart({samples,cursor}: {samples:Reading[];cursor?:number}) {
  if(!samples.length)return <Empty>No telemetry in this time range.</Empty>;
  const chart=samples.map(sample=>({...sample,time:Date.parse(sample.observedAt)}));
  return <div className="chart" role="img" aria-label={'Battery and motor temperature chart with '+samples.length+' recorded samples'}>
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={chart} margin={{top:10,right:18,bottom:0,left:0}}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#dbe2e9"/>
        <XAxis dataKey="time" type="number" domain={['dataMin','dataMax']} tickFormatter={v=>hour(new Date(v).toISOString())} fontSize={11} minTickGap={25}/>
        <YAxis domain={[0,'auto']} width={34} fontSize={11}/>
        <Tooltip labelFormatter={value=>fullTime(new Date(Number(value)).toISOString())}/>
        <Legend iconType="plainline" wrapperStyle={{fontSize:11}}/>
        <Area type="monotone" dataKey="battery" name="Battery (%)" stroke="#3d729c" fill="#dcebf5" isAnimationActive={false}/>
        <Line type="monotone" dataKey="temperature" name="Motor (°C)" stroke="#bd6341" strokeWidth={2} dot={false} isAnimationActive={false}/>
        {cursor!==undefined&&<ReferenceLine x={cursor} stroke="#263e57" strokeDasharray="4 3"/>}
      </ComposedChart>
    </ResponsiveContainer>
  </div>;
}
