import { lazy, Suspense, useState } from 'react';
import { Box, Maximize, Map as MapIcon } from 'lucide-react';
import type { Vehicle } from './types';

const Scene = lazy(() => import('./scene'));
const palette = {healthy:'#318451',degraded:'#cb7d27',offline:'#bd4951',maintenance:'#787f91'};
const zones = ['North Receiving','Bulk Storage','Assembly Transfer','Outbound Dock','Charging Yard'];
const labels = ['Receiving','Bulk storage','Assembly','Outbound','Charging'];
const anchors = [[199,109],[494,109],[795,109],[795,306],[200,306]];
const rackPositions = [[23,21],[23,33],[43,17],[43,29],[43,41],[58,17],[58,29],[58,41],[79,23],[79,40],[74,70],[82,70],[72,82],[80,82]];
function position(vehicle: Vehicle) {
  return vehicle.telemetry?.position ?? null;
}

export function Facility({vehicles,onSelect,selected}: {vehicles:Vehicle[];onSelect:(id:string)=>void;selected?:string}) {
  const [mode,setMode] = useState<'map'|'3d'>('map');
  const [zone,setZone] = useState('');
  const [generation,reset] = useState(0);
  const [unavailable,setUnavailable] = useState(false);
  const visible = vehicles.filter(vehicle => !zone || vehicle.zone === zone);
  return <section className="panel facility">
    <div className="panel-head"><div><h2>Facility view</h2><p>Position and operating status</p></div>
      <div className="controls compact">
        <select aria-label="Facility zone" value={zone} onChange={e=>setZone(e.target.value)}><option value="">All zones</option>
          {zones.map(name=><option key={name}>{name}</option>)}</select>
        <div className="segments">
          <button aria-pressed={mode==='map'} onClick={()=>setMode('map')}><MapIcon size={14}/> Map</button>
          <button aria-pressed={mode==='3d'} disabled={unavailable} onClick={()=>setMode('3d')}><Box size={14}/> 3D</button>
        </div>
        {mode==='3d' && <button aria-label="Reset camera" onClick={()=>reset(value=>value+1)}><Maximize size={15}/></button>}
      </div>
    </div>
    {unavailable && <p className="notice">WebGL is unavailable. The facility map remains available.</p>}
    <div className="map-surface">
      {mode==='3d' ? <Suspense fallback={<div className='busy' role='status'>Loading 3D view…</div>}><Scene key={generation} vehicles={visible} onSelect={onSelect} selected={selected}
        onError={()=>{setUnavailable(true);setMode('map');}}/></Suspense> : <svg className="floor-map" viewBox="0 0 1000 485"
        role="group" aria-label="Facility floor plan with selectable vehicle positions">
        <defs>
          <pattern id="grid" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M 22 0 L 0 0 0 22" fill="none" stroke="#dce4e9" strokeWidth="1"/></pattern>
          <pattern id="hazard" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="9" fill="#c6a36c"/>
          </pattern>
        </defs>
        <rect width="1000" height="485" fill="#e9eff2"/><rect width="1000" height="485" fill="url(#grid)"/>
        <rect x="70" y="55" width="860" height="375" rx="4" fill="#f6f8fa" stroke="#738696" strokeWidth="3"/>
        <rect x="86" y="74" width="828" height="337" fill="#e7edf1" stroke="#bdccd6" strokeWidth="1"/>
        <path d="M 95 255 H 910 M 320 77 V 412 M 673 255 V 412" stroke="#fbfcfd" strokeWidth="31"/>
        <path d="M 95 255 H 910 M 320 77 V 412 M 673 255 V 412" fill="none" stroke="#a3b2bd" strokeDasharray="9 8" strokeWidth="1.25"/>
        <path d="M115 92 H283 V220 H115Z M353 92 H635 V220 H353Z M705 92 H884 V220 H705Z M705 287 H884 V391 H705Z M114 287H286V391H114Z"
          fill="#dde6ec" stroke="#a6b7c4" strokeDasharray="5 4"/>
        {rackPositions.map(([x,z],i)=><g key={i} transform={'translate('+ (x*8.3+72) +' '+ (z*3.35+68) +')'}>
          <rect x="-24" y="-7" width="48" height="14" rx="2" fill="#8298a9" stroke="#617787"/>
          <path d="M-15 -6 V6 M-5 -6 V6 M5 -6 V6 M15 -6 V6" stroke="#bfcdd7"/>
        </g>)}
        {[136,171,206,241].map(x=><g key={x}><rect x={x} y="330" width="28" height="44" rx="2" fill="#edf0e4" stroke="#96a47b"/>
          <path d={'M'+(x+16)+' 339l-7 10h6l-3 10 8-13h-6z'} fill="#6e8451"/></g>)}
        <rect x="87" y="239" width="14" height="32" fill="url(#hazard)"/><rect x="899" y="239" width="14" height="32" fill="url(#hazard)"/>
        {anchors.map(([x,y],i)=><text key={i} x={x} y={y} textAnchor="middle"
          className="zone-label">{labels[i].toUpperCase()}</text>)}
        {visible.map(v=>{
          const point=position(v);
          if(!point)return null;
          return <g key={v.id} role="button" tabIndex={0} aria-label={v.id+' '+v.status} className="map-marker"
            transform={'translate('+ (point.x*8.0+100) +' '+ (point.z*3.22+81) +')'} onClick={()=>onSelect(v.id)}
            onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(v.id);}}}>
            <title>{v.id} · {v.status}</title>
            <circle r={selected===v.id?14:11} fill={palette[v.status]} opacity=".20"/>
            <circle r={7} fill={palette[v.status]} stroke="white" strokeWidth="2"/>
          </g>;
        })}
        <text x="28" y="38" className="map-caption">SITE PLAN / TOP VIEW</text>
        <path d="M942 399V370l-7 10m7-10 7 10" fill="none" stroke="#557085" strokeWidth="2"/>
        <text x="942" y="362" textAnchor="middle" className="map-caption">N</text>
        <text x="73" y="458" className="map-caption">SYNTHETIC POSITION DATA</text>
      </svg>}
    </div>
    <div className="legend">{Object.entries(palette).map(([key,color])=><span key={key}><i style={{background:color}}/>{key}</span>)}
      <span className="legend-count">{visible.filter(position).length} positioned</span></div>
  </section>;
}

