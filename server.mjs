import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import { parse } from 'csv-parse/sync';
import GtfsRealtimeBindings from 'gtfs-realtime-bindings';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3001;
const STATIC_URL = 'https://gtfs.tpbi.ro/regional/BUCHAREST-REGION.zip';
const LIVE_URLS = {
  vehicles: 'https://gtfs.tpbi.ro/api/gtfs-rt/vehiclePositions',
  trips: 'https://gtfs.tpbi.ro/api/gtfs-rt/tripUpdates',
  alerts: 'https://gtfs.tpbi.ro/api/gtfs-rt/serviceAlerts'
};
let staticCache = null;
let staticFetchedAt = 0;
let liveCache = { vehicles: [], trips: [], alerts: [], fetchedAt: 0 };
let liveFetchedAt = 0;
let stopTimesCache = null;
const STATIC_TTL = 6 * 60 * 60 * 1000;
const LIVE_TTL = 20 * 1000;

function readCsv(zip, filename) {
  const entry = zip.getEntry(filename);
  if (!entry) return [];
  return parse(entry.getData().toString('utf8').replace(/^\uFEFF/, ''), {
    columns: true, skip_empty_lines: true, relax_quotes: true, bom: true
  });
}
async function loadStatic() {
  if (staticCache && Date.now() - staticFetchedAt < STATIC_TTL) return staticCache;
  const response = await fetch(STATIC_URL, { headers: { 'User-Agent': 'BucharestTransitExplorer/2.0' } });
  if (!response.ok) throw new Error(`TPBI GTFS: HTTP ${response.status}`);
  const zip = new AdmZip(Buffer.from(await response.arrayBuffer()));
  const agencies = readCsv(zip, 'agency.txt');
  const routes = readCsv(zip, 'routes.txt');
  const stops = readCsv(zip, 'stops.txt');
  const trips = readCsv(zip, 'trips.txt');
  const calendar = readCsv(zip, 'calendar.txt');
  const calendarDates = readCsv(zip, 'calendar_dates.txt');
  const routeMap = new Map(routes.map(r => [r.route_id, r]));
  const agencyMap = new Map(agencies.map(a => [a.agency_id, a]));
  const tripMap = new Map(trips.map(t => [t.trip_id, t]));
  staticCache = { zip, agencies, routes, stops, trips, calendar, calendarDates, routeMap, agencyMap, tripMap };
  staticFetchedAt = Date.now();
  return staticCache;
}
async function loadLive() {
  if (liveFetchedAt && Date.now() - liveFetchedAt < LIVE_TTL) return liveCache;
  const decode = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`GTFS-RT HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const feed = GtfsRealtimeBindings.transit_realtime.FeedMessage.decode(buf);
    return feed.entity || [];
  };
  const [vehicles, trips, alerts] = await Promise.all(Object.values(LIVE_URLS).map(decode));
  liveCache = {
    vehicles: vehicles.map(e => {
      const v = e.vehicle || {};
      const p = v.position || {};
      return {
        id: v.vehicle?.id || e.id,
        label: v.vehicle?.label || v.vehicle?.licensePlate || '',
        routeId: v.trip?.routeId || '',
        tripId: v.trip?.tripId || '',
        latitude: Number(p.latitude), longitude: Number(p.longitude),
        bearing: Number(p.bearing || 0), speed: Number(p.speed || 0),
        timestamp: Number(v.timestamp || 0)
      };
    }).filter(v => Number.isFinite(v.latitude) && Number.isFinite(v.longitude) && v.latitude !== 0 && v.longitude !== 0),
    trips: trips.map(e => {
      const t = e.tripUpdate;
      return t ? { tripId: t.trip?.tripId, routeId: t.trip?.routeId, stopTimeUpdates: (t.stopTimeUpdate || []).map(s => ({
        stopId: s.stopId, arrival: Number(s.arrival?.time || 0), departure: Number(s.departure?.time || 0), delay: Number(s.arrival?.delay ?? s.departure?.delay ?? 0)
      })) } : null;
    }).filter(Boolean),
    alerts: alerts.map(e => {
      const a = e.alert;
      return a ? { header: a.headerText?.translation?.[0]?.text || 'Informare de serviciu', description: a.descriptionText?.translation?.[0]?.text || '', cause: String(a.cause || ''), effect: String(a.effect || '') } : null;
    }).filter(Boolean),
    fetchedAt: Date.now()
  };
  liveFetchedAt = Date.now();
  return liveCache;
}
function agencyName(data, route) {
  return data.agencyMap.get(route.agency_id)?.agency_name || (data.agencies.length === 1 ? data.agencies[0].agency_name : 'Operator necunoscut');
}
function serviceRuns(data, serviceId, date) {
  const ymd = date.toISOString().slice(0,10).replaceAll('-','');
  const weekday = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'][date.getDay()];
  let active = data.calendar.some(c => c.service_id === serviceId && c.start_date <= ymd && c.end_date >= ymd && c[weekday] === '1');
  for (const ex of data.calendarDates.filter(c => c.service_id === serviceId && c.date === ymd)) {
    if (ex.exception_type === '1') active = true;
    if (ex.exception_type === '2') active = false;
  }
  return active;
}
app.get('/api/health', (_req,res) => res.json({ ok:true, staticSource:STATIC_URL, realtimeSource:LIVE_URLS.vehicles }));
app.get('/api/network', async (_req,res) => {
  try {
    const d = await loadStatic();
    const routes = d.routes.map(r => ({
      id:r.route_id, shortName:r.route_short_name || r.route_id, longName:r.route_long_name || '',
      mode: ({'0':'Tramvai','1':'Metrou','2':'Tren','3':'Autobuz','4':'Feribot','5':'Telecabină','6':'Gondolă','7':'Funicular','11':'Troleibuz','400':'Metrou','700':'Autobuz','800':'Troleibuz','900':'Tramvai'})[r.route_type] || 'Transport',
      routeType:Number(r.route_type), color:r.route_color ? `#${r.route_color}` : '#2563eb',
      textColor:r.route_text_color ? `#${r.route_text_color}` : '#ffffff',
      agency:agencyName(d,r), agencyId:r.agency_id || ''
    }));
    res.json({ agencies:d.agencies.map(a=>({id:a.agency_id,name:a.agency_name})), routes,
      stops:d.stops.map(s=>({id:s.stop_id,name:s.stop_name,lat:Number(s.stop_lat),lon:Number(s.stop_lon),code:s.stop_code||''})).filter(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lon)),
      updatedAt:staticFetchedAt, counts:{routes:routes.length,stops:d.stops.length} });
  } catch(e) { res.status(502).json({error:e.message, message:'Nu am putut prelua momentan datele GTFS TPBI.'}); }
});
app.get('/api/route-directions', async (req,res) => {
  try {
    const routeId = String(req.query.routeId || '');
    if (!routeId) return res.status(400).json({error:'Lipsește routeId.'});
    const d = await loadStatic();
    const route = d.routeMap.get(routeId);
    if (!route) return res.status(404).json({error:'Linia nu a fost găsită.'});
    if (!stopTimesCache) stopTimesCache = readCsv(d.zip,'stop_times.txt');

    const trips = d.trips.filter(t => t.route_id === routeId);
    const stopTimesByTrip = new Map();
    for (const row of stopTimesCache) {
      if (!stopTimesByTrip.has(row.trip_id)) stopTimesByTrip.set(row.trip_id, []);
      stopTimesByTrip.get(row.trip_id).push(row);
    }
    const grouped = new Map();
    for (const trip of trips) {
      const rows = (stopTimesByTrip.get(trip.trip_id) || [])
        .sort((a,b) => Number(a.stop_sequence) - Number(b.stop_sequence));
      if (!rows.length) continue;
      const firstStop = d.stops.find(s => s.stop_id === rows[0].stop_id);
      const lastStop = d.stops.find(s => s.stop_id === rows[rows.length-1].stop_id);
      const headsign = String(trip.trip_headsign || lastStop?.stop_name || 'Sens fără destinație').trim();
      const directionId = trip.direction_id === '' || trip.direction_id == null ? null : String(trip.direction_id);
      const key = `${directionId ?? 'x'}|${headsign}`;
      const current = grouped.get(key) || { id:key, directionId, headsign, tripCount:0, tripIds:[], stops:[], _stopIds:new Set() };
      current.tripCount += 1;
      if (current.tripIds.length < 500) current.tripIds.push(trip.trip_id);
      // Keep the stop order from the trip with the largest stop list as the representative pattern.
      if (rows.length > current.stops.length) {
        current.stops = rows.map(row => {
          const stop = d.stops.find(s => s.stop_id === row.stop_id);
          return stop ? { id:stop.stop_id, name:stop.stop_name, lat:Number(stop.stop_lat), lon:Number(stop.stop_lon), code:stop.stop_code || '' } : null;
        }).filter(Boolean);
      }
      grouped.set(key,current);
    }
    const directions = [...grouped.values()].map(({_stopIds,...item})=>item)
      .sort((a,b) => (a.directionId ?? '9').localeCompare(b.directionId ?? '9') || a.headsign.localeCompare(b.headsign,'ro'));
    res.json({ routeId, directions });
  } catch(e) {
    res.status(502).json({error:e.message,message:'Nu am putut încărca sensurile liniei din GTFS.'});
  }
});

app.get('/api/live', async (_req,res) => {
  try {
    const d = await loadLive();
    res.json({ ...d, source:'TPBI GTFS-Realtime' });
  } catch(e) { res.status(502).json({error:e.message,message:'Fluxul GTFS-Realtime nu este disponibil momentan.'}); }
});
app.get('/api/departures', async (req,res) => {
  try {
    const stopId = String(req.query.stopId || '');
    if (!stopId) return res.status(400).json({error:'Lipsește stopId.'});
    const d = await loadStatic();
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Bucharest' }));
    const ymd = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}`;
    const active = new Set(d.calendar.filter(c => c.start_date <= ymd && c.end_date >= ymd && c[['sunday','monday','tuesday','wednesday','thursday','friday','saturday'][now.getDay()]] === '1').map(c=>c.service_id));
    for (const c of d.calendarDates.filter(c=>c.date===ymd)) { if(c.exception_type==='1')active.add(c.service_id); if(c.exception_type==='2')active.delete(c.service_id); }
    const zip = d.zip;
    if (!stopTimesCache) stopTimesCache = readCsv(zip,'stop_times.txt');
    const rows = stopTimesCache.filter(r=>r.stop_id===stopId);
    const live = await loadLive().catch(()=>({trips:[]}));
    const liveMap = new Map(live.trips.map(t=>[t.tripId,t]));
    const out = rows.filter(r=>active.has(d.tripMap.get(r.trip_id)?.service_id)).map(r=>{
      const trip=d.tripMap.get(r.trip_id), route=trip && d.routeMap.get(trip.route_id);
      const rt=liveMap.get(r.trip_id)?.stopTimeUpdates?.find(s=>s.stopId===stopId);
      return {time:r.departure_time || r.arrival_time, route:route?.route_short_name || trip?.route_id || '', routeName:route?.route_long_name || '', agency:route?agencyName(d,route):'', realtime:!!rt, delay:rt?.delay || 0, predicted:rt?.departure || rt?.arrival || 0};
    }).filter(x=>x.time && x.time.split(':').reduce((n,v)=>n*60+Number(v),0) >= now.getHours()*3600+now.getMinutes()*60).sort((a,b)=>a.time.localeCompare(b.time)).slice(0,40);
    res.json({departures:out,generatedAt:Date.now(),date:now.toISOString().slice(0,10)});
  } catch(e) { res.status(502).json({error:e.message,message:'Nu am putut încărca programul stației.'}); }
});
app.listen(PORT,()=>console.log(`STB data API running at http://localhost:${PORT}`));
app.use(express.static(path.join(__dirname, 'dist')));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});
