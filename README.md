# urbanflow — Transport București–Ilfov

Interfață React modernă care preia rețeaua GTFS și fluxurile GTFS-Realtime publicate de TPBI.

## Cerințe
- Node.js 18+ (recomandat Node.js 20 LTS)
- npm
- Conexiune la internet pentru descărcarea datelor TPBI și a hărții OpenStreetMap

## Instalare și pornire
Deschide terminalul în folderul proiectului și rulează:

```bash
npm install
npm run dev
```

Vite pornește interfața, iar serverul local Node rulează API-ul de date la `http://localhost:3001`. Deschide adresa Vite afișată în terminal (de regulă `http://localhost:5173`).

## Build
```bash
npm run build
```

## Funcționalități
- Catalog de linii și operatori din GTFS regional TPBI.
- Stații și coordonate reale din GTFS.
- Hartă OpenStreetMap cu stațiile și pozițiile vehiculelor din GTFS-Realtime.
- Actualizare automată a pozițiilor la 25 secunde (cache local server-side de 20 secunde).
- Plecări programate pentru stația selectată, pentru ziua curentă; estimările GTFS-Realtime sunt afișate când există.
- Alerte de serviciu din GTFS-Realtime.
- Filtrare după mod de transport și operator.

## Surse și transparență
Data source: TPBI (Transport Public București-Ilfov).

GTFS static: https://gtfs.tpbi.ro/regional/BUCHAREST-REGION.zip  
GTFS-RT vehicle positions: https://gtfs.tpbi.ro/api/gtfs-rt/vehiclePositions  
GTFS-RT trip updates: https://gtfs.tpbi.ro/api/gtfs-rt/tripUpdates  
GTFS-RT service alerts: https://gtfs.tpbi.ro/api/gtfs-rt/serviceAlerts

Feed-ul regional TPBI include mai mulți operatori (STB, STV, Metrorex și alții), de aceea interfața permite filtrarea după operator. Datele sunt furnizate „ca atare”, fără garanție de completitudine sau precizie. Dacă fluxul live nu este disponibil, aplicația afișează indisponibilitatea și nu generează poziții fictive.

Aplicația este un proiect independent, neafiliat oficial cu STB sau TPBI. Respectă condițiile de utilizare TPBI și păstrează atribuirea sursei în interfață.

## Limitări
- Plecările din stații sunt construite din fișierele GTFS statice pentru data locală curentă; actualizările live se atașează dacă există o potrivire de cursă/stație în GTFS-Realtime.
- Prima încărcare a fișierului GTFS (aprox. 8 MB comprimat) poate dura puțin. Datele statice sunt păstrate în memoria serverului timp de 6 ore, fluxurile live 20 secunde.
- Serverul Node trebuie să rămână pornit pentru endpoint-urile `/api`.
