import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Layers, Map as MapIcon, MapPin, Upload } from 'lucide-react';
import {
  apiClient,
  type CheckpointDto,
  type FloorPlanDto,
  type PatrolLogDto,
  type SiteDto,
} from '../lib/api/client';
import { toPersianDigits } from '../lib/date/jalali';

export function MapsPage() {
  const [mode, setMode] = useState<'outdoor' | 'indoor'>('outdoor');
  const [sites, setSites] = useState<SiteDto[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState('');
  const [checkpoints, setCheckpoints] = useState<CheckpointDto[]>([]);
  const [floorPlans, setFloorPlans] = useState<FloorPlanDto[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [pinningCpId, setPinningCpId] = useState('');
  const [patrolLogs, setPatrolLogs] = useState<PatrolLogDto[]>([]);
  const [planName, setPlanName] = useState('');
  const [planFile, setPlanFile] = useState<File | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);

  const loadSiteData = async (siteId: string) => {
    const [cpRes, fpRes, logRes] = await Promise.allSettled([
      apiClient.listCheckpoints({ siteId }),
      apiClient.listFloorPlans(siteId),
      apiClient.listPatrolLogs({ siteId, limit: 30 }),
    ]);
    if (cpRes.status === 'fulfilled') setCheckpoints(cpRes.value.data);
    if (fpRes.status === 'fulfilled') {
      setFloorPlans(fpRes.value.data);
      if (fpRes.value.data[0] && !selectedPlanId) {
        setSelectedPlanId(fpRes.value.data[0].id);
      }
    }
    if (logRes.status === 'fulfilled') setPatrolLogs(logRes.value.data);
  };

  useEffect(() => {
    apiClient
      .listSites()
      .then((res) => {
        setSites(res.data);
        if (res.data[0]) {
          setSelectedSiteId(res.data[0].id);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (selectedSiteId) {
      void loadSiteData(selectedSiteId);
    }
  }, [selectedSiteId]);

  // Outdoor Leaflet Map Rendering
  useEffect(() => {
    if (mode !== 'outdoor' || !mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const tileUrl =
        import.meta.env.VITE_OSM_TILE_URL ?? 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
      const map = L.map(mapContainerRef.current).setView([35.7014, 51.2314], 16);
      L.tileLayer(tileUrl, {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);
      mapInstanceRef.current = map;
    }

    const map = mapInstanceRef.current;
    // Clear existing overlays except tile layer
    map.eachLayer((layer) => {
      if (!(layer instanceof L.TileLayer)) {
        map.removeLayer(layer);
      }
    });

    const bounds: L.LatLngExpression[] = [];

    // Checkpoint pins & geofence radius circles
    checkpoints.forEach((cp) => {
      if (cp.latitude != null && cp.longitude != null) {
        const pos: L.LatLngExpression = [cp.latitude, cp.longitude];
        bounds.push(pos);

        L.circle(pos, {
          radius: cp.geofenceRadiusMeters,
          color: '#10b981',
          fillColor: '#10b981',
          fillOpacity: 0.16,
          weight: 2,
        }).addTo(map);

        L.circleMarker(pos, {
          radius: 7,
          color: '#0f172a',
          fillColor: '#10b981',
          fillOpacity: 1,
          weight: 2,
        })
          .bindPopup(
            `<div dir="rtl" style="font-family:Vazirmatn"><strong>${cp.title}</strong><br/>کد: ${cp.code}<br/>شعاع ژئوفنس: ${cp.geofenceRadiusMeters} متر</div>`,
          )
          .addTo(map);
      }
    });

    // Patrol route polyline from recent verified GPS scans
    const gpsTrail = patrolLogs
      .filter((l) => l.latitude != null && l.longitude != null)
      .reverse()
      .map((l) => [l.latitude!, l.longitude!] as L.LatLngExpression);

    if (gpsTrail.length >= 2) {
      L.polyline(gpsTrail, {
        color: '#38bdf8',
        weight: 3,
        dashArray: '6 6',
      }).addTo(map);
    }

    if (bounds.length > 0) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [40, 40], maxZoom: 17 });
    }
  }, [mode, checkpoints, patrolLogs]);

  useEffect(() => {
    return () => {
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
    };
  }, [mode]);

  const handleUploadFloorPlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSiteId || !planFile || !planName.trim()) return;
    const fd = new FormData();
    fd.append('file', planFile);
    fd.append('name', planName.trim());
    try {
      const created = await apiClient.uploadFloorPlan(selectedSiteId, fd);
      setPlanName('');
      setPlanFile(null);
      setSelectedPlanId(created.id);
      setMessage('پلان داخلی با موفقیت بارگذاری شد.');
      void loadSiteData(selectedSiteId);
    } catch {
      setMessage('خطا در بارگذاری پلان داخلی (فرمت‌های مجاز: PNG, JPG, SVG, PDF).');
    }
  };

  const handleFloorPlanClick = async (e: MouseEvent<HTMLDivElement>) => {
    if (!pinningCpId || !selectedPlanId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const floorX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const floorY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    try {
      await apiClient.pinCheckpointFloor(pinningCpId, {
        floorPlanId: selectedPlanId,
        floorX: Number(floorX.toFixed(4)),
        floorY: Number(floorY.toFixed(4)),
      });
      setMessage('موقعیت نقطه گشت روی پلان داخلی ذخیره شد.');
      setPinningCpId('');
      void loadSiteData(selectedSiteId);
    } catch {
      setMessage('خطا در ذخیره موقعیت نقطه روی پلان.');
    }
  };

  const activePlan = floorPlans.find((f) => f.id === selectedPlanId);
  const pinnedOnActivePlan = checkpoints.filter(
    (c) => c.floorPlanId === selectedPlanId && c.floorX != null && c.floorY != null,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold">سیستم نقشه دوگانه (بیرونی و پلان داخلی)</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            پین‌گذاری نقاط GPS روی نقشه OpenStreetMap و جانمایی نقاط روی پلان طبقات و انبارها
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedSiteId}
            onChange={(e) => setSelectedSiteId(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => setMode('outdoor')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                mode === 'outdoor' ? 'bg-emerald-600 text-white' : 'text-slate-500'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" /> نقشه بیرونی
            </button>
            <button
              type="button"
              onClick={() => setMode('indoor')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                mode === 'indoor' ? 'bg-emerald-600 text-white' : 'text-slate-500'
              }`}
            >
              <Layers className="w-3.5 h-3.5" /> پلان داخلی
            </button>
          </div>
        </div>
      </div>

      {message && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-600 dark:text-emerald-300">
          {message}
        </div>
      )}

      {mode === 'outdoor' ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900 shadow-sm">
          <div ref={mapContainerRef} className="w-full h-[520px]" />
        </div>
      ) : (
        <div className="grid lg:grid-cols-3 gap-5">
          {/* Indoor Controls */}
          <div className="space-y-4">
            <form
              onSubmit={handleUploadFloorPlan}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-4 space-y-3"
            >
              <h2 className="text-xs font-bold flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-emerald-500" /> بارگذاری پلان جدید (PNG/JPG/SVG)
              </h2>
              <input
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="نام طبقه یا سالن (مثلاً انبار ۱ - همکف)"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <input
                type="file"
                accept="image/png,image/jpeg,image/svg+xml,application/pdf"
                onChange={(e) => setPlanFile(e.target.files?.[0] ?? null)}
                className="w-full text-xs"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white py-2 text-xs font-bold"
              >
                آپلود پلان
              </button>
            </form>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-4 space-y-3">
              <h2 className="text-xs font-bold">پین‌گذاری نقطه گشت روی پلان</h2>
              <select
                value={selectedPlanId}
                onChange={(e) => setSelectedPlanId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">انتخاب پلان...</option>
                {floorPlans.map((fp) => (
                  <option key={fp.id} value={fp.id}>
                    {fp.name}
                  </option>
                ))}
              </select>

              <select
                value={pinningCpId}
                onChange={(e) => setPinningCpId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">انتخاب نقطه برای پین‌گذاری...</option>
                {checkpoints.map((cp) => (
                  <option key={cp.id} value={cp.id}>
                    {cp.code} — {cp.title}
                  </option>
                ))}
              </select>

              {pinningCpId && (
                <p className="text-[11px] text-amber-600 dark:text-amber-300 font-medium">
                  حالا روی محل دقیق نقطه در تصویر پلان کلیک کنید تا مختصات (X, Y) ثبت شود.
                </p>
              )}
            </div>
          </div>

          {/* Interactive Floor Plan Canvas */}
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-4">
            {activePlan ? (
              <div
                onClick={handleFloorPlanClick}
                className={`relative w-full aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-800 ${
                  pinningCpId ? 'cursor-crosshair' : 'cursor-default'
                }`}
              >
                <img
                  src={activePlan.imageUrl}
                  alt={activePlan.name}
                  className="w-full h-full object-contain select-none"
                />

                {/* Route connection lines between indoor pins */}
                {pinnedOnActivePlan.length >= 2 && (
                  <svg className="absolute inset-0 w-full h-full pointer-events-none">
                    <polyline
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="2.5"
                      strokeDasharray="6 4"
                      points={pinnedOnActivePlan
                        .map((c) => `${(c.floorX ?? 0) * 100}%,${(c.floorY ?? 0) * 100}%`)
                        .join(' ')}
                    />
                  </svg>
                )}

                {pinnedOnActivePlan.map((cp, idx) => (
                  <div
                    key={cp.id}
                    style={{
                      left: `${(cp.floorX ?? 0) * 100}%`,
                      top: `${(cp.floorY ?? 0) * 100}%`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 group"
                  >
                    <div className="w-7 h-7 rounded-full bg-emerald-600 text-white border-2 border-white shadow-lg flex items-center justify-center text-[11px] font-bold">
                      {toPersianDigits(idx + 1)}
                    </div>
                    <div className="hidden group-hover:block absolute bottom-full mb-1.5 right-1/2 translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 text-white text-[10px] px-2 py-1 shadow-xl">
                      {cp.title} ({cp.code})
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="h-80 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
                <MapPin className="w-8 h-8 opacity-40" />
                <span>پلانی برای این سایت بارگذاری نشده است.</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
