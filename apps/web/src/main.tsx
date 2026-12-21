import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Activity, Bell, Building2, ChevronDown, CircleAlert, Command, FlaskConical, GitFork, LayoutGrid,
  Layers3, LogOut, Menu, Radio, Search, Truck, Users } from 'lucide-react';
import { api, connectLive, refresh, resource, setSession, watchSession } from './api';
import { Empty, Failure, IncidentFeed } from './components';
import { Fleet, Overview } from './fleet';
import { IncidentDetail, Incidents, ReplayWorkspace } from './incidents';
import { Dependencies, Events, Simulation, SystemHealth } from './tools';
import { Accounts } from './accounts';
import { label, type Incident, type Session } from './types';
import './style.css';

const navItems=[
  ['Overview','/',LayoutGrid],['Fleet explorer','/fleet',Truck],['Incidents','/incidents',CircleAlert],
  ['Dependencies','/dependencies',GitFork],['Event explorer','/events',Search],
  ['System health','/system',Activity],['Simulation','/simulation',FlaskConical],['User administration','/admin',Users]
] as const;

function Brand() {
  return <div className="brand"><span className="mark"><Layers3 size={23} strokeWidth={2.25}/></span><div><strong>Strata</strong><small>FLEET OPERATIONS</small></div></div>;
}
function Login() {
  const [error,setError]=useState<unknown>(null);
  const [busy,setBusy]=useState(false);
  async function login(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    setBusy(true);setError(null);
    const form=new FormData(event.currentTarget);
    try{setSession(await api<Session>('/auth/login',{method:'POST',body:JSON.stringify(Object.fromEntries(form))}));}
    catch(e){setError(e);}finally{setBusy(false);}
  }
  return <main className="login"><div className="login-brand"><Brand/></div><form className="panel login-card" onSubmit={login}>
    <div><span className="badge warning">Simulation workspace</span><h1>Sign in to Strata</h1><p>Fleet telemetry and incident management</p></div>
    <label>Email address<input name="email" type="email" autoComplete="username" required defaultValue="engineer@atlas.test"/></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" required/></label>
    {error!=null&&<Failure error={error}/>}<button className="primary" disabled={busy}>{busy?'Signing in…':'Sign in'}</button>
    <p className="quiet">Local demo account · engineer@atlas.test</p>
  </form></main>;
}
function Shell({session}: {session:Session}) {
  const {user}=session;
  const cache=useQueryClient();
  const navigate=useNavigate();
  const loc=useLocation();
  const dialog=useRef<HTMLDialogElement>(null);
  const searchTrigger=useRef<HTMLButtonElement>(null);
  const [live,setLive]=useState(false);
  const [sidebar,setSidebar]=useState(false);
  const [popover,setPopover]=useState<'user'|'notifications'|null>(null);
  const [query,setQuery]=useState('');
  const facility=resource<{id:string;name:string}[]>('/facilities');
  const recent=resource<Incident[]>('/incidents',undefined,popover==='notifications');
  const facilityName=facility.data?.[0]?.name??'Facility';
  useEffect(()=>{
    const controller=new AbortController();
    void connectLive(controller.signal,()=>{
      void cache.invalidateQueries({predicate:item=>{
        const key=String(item.queryKey[0]);
        return key==='/fleet'||key==='/summary'||key.startsWith('/incidents')&&!key.endsWith('/replay');
      }});
    },setLive);
    return()=>controller.abort();
  },[user.sub,cache]);
  function openSearch() {
    setQuery('');
    if(!dialog.current?.open)dialog.current?.showModal();
  }
  function closeSearch() {
    dialog.current?.close();
    searchTrigger.current?.focus();
  }
  useEffect(()=>{
    function key(event:KeyboardEvent) {
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();openSearch();}
      if(event.key==='Escape'){setPopover(null);setSidebar(false);}
    }
    window.addEventListener('keydown',key);
    return()=>window.removeEventListener('keydown',key);
  },[]);
  function go(to:string){closeSearch();navigate(to);}
  async function logout(){
    try{await api('/auth/logout',{method:'POST'});}
    finally{setSession(null);cache.clear();navigate('/');}
  }
  const navigation=navItems.filter(([,path])=>path!=='/admin'||user.role==='admin');
  const current=navigation.find(([,path])=>path==='/'?loc.pathname==='/':loc.pathname.startsWith(path))?.[0]??'Workspace';
  const matching=navigation.filter(([name])=>name.toLowerCase().includes(query.toLowerCase()));
  return <div className="shell">
    <a className="skip" href="#workspace">Skip to workspace</a>
    <aside className={'sidebar '+(sidebar?'open':'')} aria-label="Primary navigation">
      <Link to="/" onClick={()=>setSidebar(false)}><Brand/></Link>
      <div className="facility-name"><Building2 size={16}/><span><strong>{facilityName}</strong><small>{user.org==='atlas'?'Atlas Material Systems':'Boreal Logistics'}</small></span></div>
      <nav>{navigation.map(([name,path,Icon],index)=><NavLink key={path} to={path} end={path==='/'} className={index===5?'nav-break':undefined} onClick={()=>setSidebar(false)}><Icon size={17}/>{name}</NavLink>)}</nav>
      <div className="sidebar-foot"><span className="sidebar-status"><i/> Synthetic environment</span><small>Local operations console</small></div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <button className="mobile-nav icon-button" aria-expanded={sidebar} aria-label="Toggle navigation" onClick={()=>setSidebar(value=>!value)}><Menu size={20}/></button>
        <div className="crumb"><span>Workspace</span><span>/</span><strong>{current}</strong></div>
        <div className="top-actions">
          <button className="global-search" ref={searchTrigger} onClick={openSearch} aria-keyshortcuts="Control+k Meta+k"><Search size={16}/><span>Search workspace</span><kbd aria-hidden="true"><Command size={11}/> K</kbd></button>
          <span className={'connection '+(live?'connected':'')}><Radio size={14}/>{live?'Live':'Polling'}</span>
          <div className="header-pop"><button className="icon-button" aria-label="Notifications" aria-expanded={popover==='notifications'} onClick={()=>setPopover(popover==='notifications'?null:'notifications')}><Bell size={18}/></button>
            {popover==='notifications'&&<div className="panel pop"><div className="panel-head"><h2>Recent incidents</h2></div><div onClick={()=>setPopover(null)}><IncidentFeed incidents={recent.data?.slice(0,5)??[]}/></div></div>}
          </div>
          <div className="header-pop"><button className="user-button" aria-expanded={popover==='user'} onClick={()=>setPopover(popover==='user'?null:'user')}>
            <span className="avatar">{user.name.split(' ').map(part=>part[0]).join('')}</span><span className="user-text"><strong>{user.name}</strong><small>{label(user.role)}</small></span><ChevronDown size={14}/></button>
            {popover==='user'&&<div className="panel pop user-pop"><button onClick={()=>void logout()}><LogOut size={17}/> Sign out</button></div>}
          </div>
        </div>
      </header>
      <main className="main" id="workspace">
        <Routes>
          <Route path="/" element={<Overview live={live} facility={facilityName}/>}/>
          <Route path="/fleet" element={<Fleet/>}/><Route path="/fleet/:vehicle" element={<Fleet/>}/>
          <Route path="/incidents" element={<Incidents/>}/><Route path="/incidents/:id" element={<IncidentDetail key={loc.pathname} user={user}/>}/>
          <Route path="/incidents/:id/replay" element={<ReplayWorkspace key={loc.pathname}/>}/>
          <Route path="/dependencies" element={<Dependencies/>}/><Route path="/events" element={<Events key={loc.key}/>}/>
          <Route path="/system" element={<SystemHealth/>}/><Route path="/simulation" element={<Simulation user={user}/>}/>
          {user.role==='admin'&&<Route path="/admin" element={<Accounts/>}/>}
          <Route path="*" element={<Empty>Workspace page unavailable. <Link to="/">Return to overview</Link></Empty>}/>
        </Routes>
      </main>
    </div>
    <dialog ref={dialog} onCancel={closeSearch} aria-labelledby="search-title">
      <form onSubmit={event=>{event.preventDefault();go(query?'/events?q='+encodeURIComponent(query):matching[0]?.[1]??'/');}}>
        <div className="panel-head"><h2 id="search-title">Search workspace</h2><button type="button" onClick={closeSearch}>Close</button></div>
        <div className="content"><label className="searchbox"><Search size={18}/><input autoFocus aria-label="Find a screen or event" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Screen name or event text"/></label>
          <div className="command-list">{matching.map(([name,path,Icon])=><button type="button" key={path} onClick={()=>go(path)}><Icon size={16}/>{name}</button>)}</div>
          {query&&<button className="primary">Search indexed events</button>}</div>
      </form>
    </dialog>
  </div>;
}

function App() {
  const [session,update]=useState<Session|null>(null);
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    const unwatch=watchSession(value=>{
      if(!value)cache.clear();
      update(value);
    });
    void refresh().catch(()=>null).finally(()=>setLoading(false));
    return unwatch;
  },[]);
  return loading?<div className="startup" role="status">Connecting to Strata…</div>:session?<Shell session={session}/>:<Login/>;
}
const cache=new QueryClient({defaultOptions:{queries:{staleTime:3000,refetchOnWindowFocus:true}}});
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={cache}><BrowserRouter><App/></BrowserRouter></QueryClientProvider>);
