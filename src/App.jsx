import React, { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Marker, Popup, useMap } from 'react-leaflet';
import { divIcon } from 'leaflet';
import { Activity, AlertTriangle, ArrowDownUp, ArrowRight, BusFront, CalendarDays, CheckCircle2, Clock3, LocateFixed, MapPin, Menu, Navigation, RefreshCw, Search, TrainFront, TramFront, X, Zap } from 'lucide-react';

const fmt = (value) => value ? new Date(value).toLocaleTimeString('ro-RO',{hour:'2-digit',minute:'2-digit'}) : '—';

const busIcon = divIcon({
  html: '<div class="bus-emoji">🚌</div>',
  className: 'bus-map-icon',
  iconSize: [36, 36],
  iconAnchor: [18, 18],
  popupAnchor: [0, -18]
});

const modeIcon = (mode) => mode === 'Tramvai' ? <TramFront size={16}/> : mode === 'Troleibuz' || mode === 'Metrou' ? <TrainFront size={16}/> : <BusFront size={16}/>;

function FitMap({point}) {
  const map = useMap();
  useEffect(() => {
    if(point) map.flyTo([point.lat,point.lon],16,{duration:.7});
  },[point,map]);
  return null;
}

export default function App() {
  const [page,setPage] = useState('overview');
  const [network,setNetwork] = useState({routes:[],stops:[],agencies:[]});
  const [live,setLive] = useState({vehicles:[],trips:[],alerts:[]});
  const [networkState,setNetworkState] = useState('loading');
  const [liveState,setLiveState] = useState('loading');
  const [lastLive,setLastLive] = useState(null);
  const [search,setSearch] = useState('');
  const [mode,setMode] = useState('Toate');
  const [operator,setOperator] = useState('Toți operatorii');
  const [selectedStop,setSelectedStop] = useState(null);
  const [selectedRoute,setSelectedRoute] = useState(null);
  const [routeDirections,setRouteDirections] = useState([]);
  const [selectedDirection,setSelectedDirection] = useState(null);
  const [routeDetailState,setRouteDetailState] = useState('idle');
  const [departures,setDepartures] = useState([]);
  const [depState,setDepState] = useState('idle');
  const [mobile,setMobile] = useState(false);
  const [showStops,setShowStops] = useState(true);
  const [showVehicles,setShowVehicles] = useState(true);

  async function loadNetwork() {
    setNetworkState('loading');
    try {
      const r = await fetch('/api/network');
      if(!r.ok) throw new Error();
      const d = await r.json();
      setNetwork(d);
      setNetworkState('ok');
    } catch {
      setNetworkState('error');
    }
  }

  async function loadLive() {
    try {
      const r = await fetch('/api/live');
      if(!r.ok) throw new Error();
      const d = await r.json();
      setLive(d);
      setLastLive(Date.now());
      setLiveState('ok');
    } catch {
      setLiveState('error');
    }
  }

  useEffect(() => {
    loadNetwork();
    loadLive();
    const t = setInterval(loadLive,25000);
    return () => clearInterval(t);
  },[]);

  const filteredRoutes = useMemo(
    () => network.routes.filter(r =>
      (mode==='Toate'||r.mode===mode) &&
      (operator==='Toți operatorii'||r.agency===operator) &&
      `${r.shortName} ${r.longName} ${r.agency}`.toLowerCase().includes(search.toLowerCase())
    ),
    [network,mode,operator,search]
  );

  const filteredStops = useMemo(
    () => network.stops.filter(s=>s.name.toLowerCase().includes(search.toLowerCase())).slice(0,350),
    [network.stops,search]
  );

  const agencies = useMemo(
    () => [...new Set(network.routes.map(r=>r.agency).filter(Boolean))].sort(),
    [network.routes]
  );

  const activePageName = {
    overview:'Prezentare',
    lines:'Linii și trasee',
    map:'Hartă live',
    stops:'Stații',
    schedules:'Orare'
  }[page]||'Prezentare';

  async function openRoute(route) {
    setSelectedRoute(route);
    setSelectedDirection(null);
    setRouteDirections([]);
    setRouteDetailState('loading');

    try {
      const response = await fetch(`/api/route-directions?routeId=${encodeURIComponent(route.id)}`);
      if (!response.ok) throw new Error('Nu am putut încărca sensurile liniei.');
      const data = await response.json();
      setRouteDirections(data.directions || []);
      setRouteDetailState((data.directions || []).length ? 'ok' : 'empty');
    } catch (error) {
      setRouteDetailState('error');
    }
  }

  async function selectStop(stop) {
    setSelectedStop(stop);
    setPage('stops');
    setDepState('loading');
    setDepartures([]);

    try {
      const r = await fetch(`/api/departures?stopId=${encodeURIComponent(stop.id)}`);
      if(!r.ok) throw new Error();
      const d = await r.json();
      setDepartures(d.departures||[]);
      setDepState('ok');
    } catch {
      setDepState('error');
    }
  }

  const routeById = useMemo(
    () => new Map(network.routes.map(r=>[r.id,r])),
    [network.routes]
  );

  const vehicleCount = live.vehicles?.length||0;
  const liveLabel = liveState==='ok'?'Flux conectat':liveState==='error'?'Flux indisponibil':'Se conectează…';

  return <div className="app">
    <aside className={`sidebar ${mobile?'open':''}`}>
      <div className="brand">
        <div className="brand-icon"><BusFront size={23}/></div>
        <div><b>urban<span>flow</span></b><small>BUCHAREST TRANSIT</small></div>
        <button className="mobile-close" onClick={()=>setMobile(false)}><X/></button>
      </div>

      <div className="side-caption">SPAȚIU DE LUCRU</div>

      {[['overview','Prezentare',Activity],['map','Hartă live',MapPin],['lines','Linii și trasee',BusFront],['stops','Stații',LocateFixed],['schedules','Orare',CalendarDays]].map(([id,label,Icon])=>
        <button key={id} className={`nav ${page===id?'active':''}`} onClick={()=>{setPage(id);setMobile(false)}}>
          <Icon size={18}/>{label}{id==='map'&&<i className="nav-live"/>}
        </button>
      )}

      <div className="sidebar-bottom">
        <div className="live-card">
          <div className="live-card-top"><span className={`pulse ${liveState}`}/><b>{liveLabel}</b></div>
          <p>{liveState==='ok'?`${vehicleCount.toLocaleString('ro-RO')} vehicule raportate de flux`:liveState==='error'?'Nu s-au putut prelua pozițiile GPS.':'Se încarcă pozițiile vehiculelor.'}</p>
          <small>Actualizare automată la 25 secunde</small>
        </div>
        <div className="side-source">Date de transport: TPBI<br/>Interfață independentă, neafiliată STB.</div>
      </div>
    </aside>

    <main className="main">
      <header className="topbar">
        <button className="hamb" onClick={()=>setMobile(true)}><Menu/></button>
        <div className="breadcrumb">București-Ilfov <span>/</span> <b>{activePageName}</b></div>
        <div className="top-right">
          <span className={`connection ${liveState}`}><i/>{liveLabel}</span>
          <button className="refresh" onClick={()=>{loadNetwork();loadLive()}} title="Reîmprospătează"><RefreshCw size={16}/></button>
          <div className="avatar">UF</div>
        </div>
      </header>

      <div className="page">
        {page==='overview'&&<>
          <section className="welcome">
            <div>
              <div className="kicker"><span/> MOBILITATE URBANĂ, ÎN TIMP REAL</div>
              <h1>Bucureștiul,<br/><em>în mișcare.</em></h1>
              <p>Explorează rețeaua de transport, urmărește vehiculele și verifică plecările din stații.</p>
              <div className="welcome-actions">
                <button className="btn-primary" onClick={()=>setPage('map')}>Deschide harta <ArrowRight size={17}/></button>
                <button className="btn-quiet" onClick={()=>setPage('lines')}>Explorează liniile</button>
              </div>
            </div>
            <div className="hero-graphic">
              <div className="orbit orbit-one"/>
              <div className="orbit orbit-two"/>
              <div className="hero-pin"><BusFront size={42}/></div>
              <div className="float-tag tag-one"><span className="pulse ok"/> Rețea TPBI</div>
              <div className="float-tag tag-two"><Activity size={15}/> Live tracking</div>
              <div className="graphic-coord">44° 26′ N&nbsp; · &nbsp;26° 06′ E</div>
            </div>
          </section>

          <div className="metrics">
            <div className="metric"><span className="metric-icon blue"><RouteIcon/></span><div><b>{networkState==='ok'?network.routes.length:'—'}</b><small>Trasee în rețea</small></div><span className="metric-note">GTFS</span></div>
            <div className="metric"><span className="metric-icon violet"><MapPin/></span><div><b>{networkState==='ok'?network.stops.length.toLocaleString('ro-RO'):'—'}</b><small>Stații publicate</small></div><span className="metric-note">GTFS</span></div>
            <div className="metric"><span className="metric-icon green"><BusFront/></span><div><b>{liveState==='ok'?vehicleCount.toLocaleString('ro-RO'):'—'}</b><small>Vehicule raportate</small></div><span className="metric-note live-note">LIVE</span></div>
            <div className="metric"><span className="metric-icon amber"><Zap/></span><div><b>{live.alerts?.length??'—'}</b><small>Alerte de serviciu</small></div><span className="metric-note">GTFS-RT</span></div>
          </div>

          <div className="section-title"><div><div className="kicker muted">ACCES RAPID</div><h2>Ce cauți astăzi?</h2></div></div>

          <div className="quick-grid">
            <button onClick={()=>setPage('map')}><span className="quick-icon blue"><MapPin/></span><b>Urmărește vehiculele</b><small>Vezi pozițiile raportate live pe hartă.</small><ArrowRight/></button>
            <button onClick={()=>setPage('lines')}><span className="quick-icon violet"><BusFront/></span><b>Găsește o linie</b><small>Caută după număr, traseu sau operator.</small><ArrowRight/></button>
            <button onClick={()=>setPage('stops')}><span className="quick-icon green"><Clock3/></span><b>Verifică o stație</b><small>Consultă plecările programate și actualizările live disponibile.</small><ArrowRight/></button>
          </div>

          <div className="section-title alert-heading"><div><div className="kicker muted">INFORMAȚII DE CĂLĂTORIE</div><h2>Alerte de serviciu</h2></div></div>

          <div className="alerts">
            {live.alerts?.length?live.alerts.slice(0,4).map((a,i)=>
              <div className="alert" key={i}><AlertTriangle size={18}/><div><b>{a.header}</b><p>{a.description||'Detalii suplimentare indisponibile.'}</p></div></div>
            ):<div className="empty-state"><CheckCircle2 size={18}/>{liveState==='error'?'Alertele nu sunt disponibile momentan.':'Nu sunt alerte raportate de fluxul TPBI.'}</div>}
          </div>
        </>}

        {page==='lines'&&<>
          <PageHeading eyebrow="REȚEA GTFS TPBI" title="Linii și trasee" desc="Catalogul liniilor publicate în feed-ul regional București–Ilfov." state={networkState}/>
          <div className="filters">
            <div className="search-input"><Search size={18}/><input placeholder="Caută număr, destinație sau operator…" value={search} onChange={e=>setSearch(e.target.value)}/></div>
            <select value={mode} onChange={e=>setMode(e.target.value)}><option>Toate</option>{['Autobuz','Tramvai','Troleibuz','Metrou','Tren'].map(x=><option key={x}>{x}</option>)}</select>
            <select value={operator} onChange={e=>setOperator(e.target.value)}><option>Toți operatorii</option>{agencies.map(a=><option key={a}>{a}</option>)}</select>
          </div>

          <div className="results-caption">{filteredRoutes.length} linii afișate <span>· date oficiale publicate de TPBI</span></div>

          <div className="route-grid">
            {filteredRoutes.map(r=>
              <article className={`route-card route-card-clickable ${selectedRoute?.id===r.id?'route-card-selected':''}`} key={r.id} role="button" tabIndex={0} onClick={()=>openRoute(r)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openRoute(r)}}}>
                <div className="route-top"><span className="route-badge" style={{background:r.color,color:r.textColor}}>{r.shortName}</span><span className="route-mode">{modeIcon(r.mode)}{r.mode}</span></div>
                <h3>{r.longName||r.shortName}</h3>
                <div className="route-bottom"><span>{r.agency}</span><span className="arrow-circle"><ArrowRight size={15}/></span></div>
              </article>
            )}
          </div>

          {selectedRoute&&<section className="route-detail-panel">
            <div className="route-detail-heading">
              <div><div className="kicker muted">DETALII TRASEU</div><h2>Linia {selectedRoute.shortName}</h2><p>{selectedRoute.longName||selectedRoute.mode} · {selectedRoute.agency}</p></div>
              <button className="route-detail-close" onClick={()=>{setSelectedRoute(null);setSelectedDirection(null)}}><X size={18}/></button>
            </div>

            {routeDetailState==='loading'?<div className="empty-state">Se încarcă sensurile și stațiile liniei…</div>:routeDetailState==='error'?<div className="empty-state">Nu am putut încărca sensurile. Verifică dacă serverul local rulează.</div>:routeDetailState==='empty'?<div className="empty-state">Feed-ul GTFS nu conține sensuri pentru această linie.</div>:<>
              <div className="direction-title">Alege sensul de circulație</div>
              <div className="direction-grid">
                {routeDirections.map((direction,index)=>
                  <button key={direction.id} className={`direction-card ${selectedDirection?.id===direction.id?'direction-active':''}`} onClick={()=>setSelectedDirection(direction)}>
                    <span className="direction-number">{direction.directionId===null?'↔':`Sens ${Number(direction.directionId)+1}`}</span>
                    <b>{direction.headsign||`Sens ${index+1}`}</b>
                    <small>{direction.stops.length} stații · {direction.tripCount} curse în program</small>
                    <ArrowRight size={16}/>
                  </button>
                )}
              </div>

              {selectedDirection&&<div className="direction-stops">
                <div className="direction-stops-head"><div><h3>{selectedDirection.headsign||'Stațiile traseului'}</h3><p>Stațiile în ordinea parcurgerii sensului selectat</p></div><span>{selectedDirection.stops.length} stații</span></div>
                <div className="route-stop-list">
                  {selectedDirection.stops.map((stop,index)=>
                    <button key={`${stop.id}-${index}`} onClick={()=>selectStop({id:stop.id,name:stop.name,lat:stop.lat,lon:stop.lon,code:stop.code||''})}>
                      <span className="route-stop-index">{index+1}</span><span>{stop.name}</span><MapPin size={14}/>
                    </button>
                  )}
                </div>
                <div className="direction-live">{live.vehicles.filter(v=>v.routeId===selectedRoute.id&&selectedDirection.tripIds?.includes(v.tripId)).length} vehicule live asociate curselor acestui sens, dacă sunt transmise în fluxul TPBI.</div>
              </div>}
            </>}
          </section>}

          {networkState==='error'&&<ErrorBox retry={loadNetwork}/>}
        </>}

        {page==='map'&&<>
          <PageHeading eyebrow="MONITORIZARE VEHICULE" title="Hartă live" desc="Pozițiile vehiculelor raportate de fluxul GTFS-Realtime TPBI."/>

          <div className="map-toolbar">
            <div className="map-legend"><span><i className="legend-bus"/> Vehicule live ({vehicleCount})</span><span><i className="legend-stop"/> Stații</span></div>
            <div className="map-toggles">
              <label><input type="checkbox" checked={showVehicles} onChange={e=>setShowVehicles(e.target.checked)}/> Vehicule</label>
              <label><input type="checkbox" checked={showStops} onChange={e=>setShowStops(e.target.checked)}/> Stații</label>
              <button onClick={loadLive}><RefreshCw size={14}/> Actualizează</button>
            </div>
          </div>

          <div className="map-wrap">
            <MapContainer center={[44.439,26.096]} zoom={12} scrollWheelZoom style={{height:'100%',width:'100%'}}>
              <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>

              {showStops&&network.stops.filter(s=>s.lat&&s.lon).map(s=>
                <CircleMarker key={s.id} center={[s.lat,s.lon]} radius={3} pathOptions={{color:'#fff',weight:1,fillColor:'#64748b',fillOpacity:.8}} eventHandlers={{click:()=>selectStop(s)}}>
                  <Popup><b>{s.name}</b><br/><button className="popup-link" onClick={()=>selectStop(s)}>Vezi plecările</button></Popup>
                </CircleMarker>
              )}

              {/* PICTOGRAME AUTOBUZE */}
              {showVehicles&&live.vehicles.map((v,i)=>{
                const latitude = Number(v.latitude);
                const longitude = Number(v.longitude);

                if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

                const route = routeById.get(v.routeId);

                return (
                  <Marker
                    key={v.id||i}
                    position={[latitude,longitude]}
                    icon={busIcon}
                  >
                    <Popup>
                      <b>{route?`${route.mode} ${route.shortName}`:'Vehicul TPBI'}</b>
                      <br/>
                      {v.label||v.id}
                      <br/>
                      <small>Raportat: {fmt(v.timestamp*1000)}</small>
                    </Popup>
                  </Marker>
                );
              })}
            </MapContainer>
          </div>

          <div className="map-foot">
            <span className={liveState==='ok'?'ok-text':'warn-text'}><i/> {liveState==='ok'?`Flux actualizat ${fmt(lastLive)}`:'Pozițiile live nu sunt disponibile acum.'}</span>
            <span>Apasă pe o pictogramă de autobuz sau pe un punct de stație.</span>
          </div>
        </>}

        {page==='stops'&&<>
          <PageHeading eyebrow="PUNCTE DE ÎMBARCARE" title="Stații" desc="Caută o stație și consultă plecările din programul publicat."/>

          <div className="stops-layout">
            <div className="stop-browser">
              <div className="search-input"><Search size={18}/><input placeholder="Caută stația…" value={search} onChange={e=>setSearch(e.target.value)}/></div>
              <div className="stop-list">
                {filteredStops.slice(0,250).map(s=>
                  <button key={s.id} className={`stop-option ${selectedStop?.id===s.id?'selected':''}`} onClick={()=>selectStop(s)}>
                    <span className="stop-pin"><MapPin size={16}/></span>
                    <span><b>{s.name}</b><small>{s.code?`Cod stație ${s.code}`:'Stație TPBI'}</small></span>
                    <ArrowRight size={15}/>
                  </button>
                )}
              </div>
            </div>

            <div className="departures-panel">
              {selectedStop?<>
                <div className="departure-head"><div className="kicker muted">PLECĂRI DIN STAȚIE</div><h2>{selectedStop.name}</h2><p>{selectedStop.code?`Cod ${selectedStop.code}`:'Date de program TPBI'}</p></div>
                {depState==='loading'?<div className="empty-state">Se încarcă programul…</div>:depState==='error'?<ErrorBox retry={()=>selectStop(selectedStop)}/>:departures.length?<>
                  <div className="departure-label">Următoarele plecări din program</div>
                  {departures.slice(0,18).map((d,i)=>
                    <div className="departure-row" key={`${d.route}-${d.time}-${i}`}>
                      <span className="dep-route">{d.route}</span>
                      <span className="dep-dest">{d.routeName||d.agency}</span>
                      <b>{d.time.slice(0,5)}</b>
                      <span className={d.realtime?'realtime-tag':'schedule-tag'}>{d.realtime?d.delay?`${Math.round(d.delay/60)} min întârziere`:'Live':'Program'}</span>
                    </div>
                  )}
                  <p className="schedule-disclaimer">Orele din program sunt preluate din GTFS. Actualizarea în timp real apare numai când fluxul TPBI transmite o estimare pentru cursa respectivă.</p>
                </>:<div className="empty-state">Nu există plecări înregistrate pentru această stație în programul zilei.</div>}
              </>:<div className="choose-stop">
                <span><MapPin size={25}/></span><h2>Alege o stație</h2>
                <p>Selectează o stație din listă sau direct de pe hartă pentru a vedea plecările.</p>
                <button className="btn-primary" onClick={()=>setPage('map')}>Alege de pe hartă <ArrowRight size={16}/></button>
              </div>}
            </div>
          </div>
        </>}

        {page==='schedules'&&<>
          <PageHeading eyebrow="ORARE DE CIRCULAȚIE" title="Programe" desc="Programele sunt publicate în feed-ul GTFS TPBI. Pentru plecările unei stații, selecteaz-o mai întâi."/>
          <button className="btn-primary" onClick={()=>setPage('stops')}>Caută stație și orar <ArrowRight size={16}/></button>
          <div className="schedule-info"><CalendarDays size={22}/><div><b>Programul de circulație</b><p>Aplicația citește programul calendaristic GTFS pentru ziua curentă și îl completează cu actualizări GTFS-Realtime atunci când acestea sunt disponibile.</p></div></div>
        </>}
      </div>

      <footer className="footer">
        <span>urbanflow · interfață independentă pentru transportul București–Ilfov</span>
        <span>Data source: TPBI (Transport Public București-Ilfov)</span>
      </footer>
    </main>
  </div>;
}

function RouteIcon() {
  return <ArrowDownUp size={19}/>;
}

function PageHeading({eyebrow,title,desc,state}) {
  return <div className="page-heading">
    <div className="kicker muted">{eyebrow}</div>
    <h1>{title}</h1>
    <p>{desc}</p>
    {state==='loading'&&<span className="inline-status">Se încarcă datele rețelei…</span>}
    {state==='error'&&<span className="inline-status error">Datele rețelei nu sunt disponibile. Verifică serverul local.</span>}
  </div>;
}

function ErrorBox({retry}) {
  return <div className="error-box"><AlertTriangle size={18}/> Nu am putut prelua datele. Verifică conexiunea și încearcă din nou. <button onClick={retry}>Reîncearcă</button></div>;
}