import { useEffect, useState } from 'react';
import { getPartoBridge } from './lib/bridge/parto-native-bridge';
import { offlineDb } from './lib/offline/patrol-db';

export function App() {
  const [pendingScans, setPendingScans] = useState<number>(0);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const bridge = getPartoBridge();

  useEffect(() => {
    const updateStatus = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', updateStatus);
    window.addEventListener('offline', updateStatus);

    offlineDb.patrolQueue
      .where('syncStatus')
      .equals('PENDING')
      .count()
      .then(setPendingScans)
      .catch(() => setPendingScans(0));

    return () => {
      window.removeEventListener('online', updateStatus);
      window.removeEventListener('offline', updateStatus);
    };
  }, []);

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="max-w-xl w-full rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-extrabold text-emerald-400">پرتو گشت</h1>
            <p className="text-sm text-slate-400 mt-1">
              سامانه هوشمند مدیریت گشت و نگهبانی چندسازمانی (Parto Guard SaaS)
            </p>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-xs font-semibold ${
              isOnline
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
            }`}
          >
            {isOnline ? 'آنلاین' : 'حالت آفلاین'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-4 text-sm">
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-4">
            <div className="text-slate-400">صف همگام‌سازی آفلاین</div>
            <div className="text-xl font-bold mt-1">{pendingScans} رکورد در انتظار</div>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-4">
            <div className="text-slate-400">بستر اجرا</div>
            <div className="text-xl font-bold mt-1">
              {bridge.isNativeAndroid ? 'اپلیکیشن اندروید (NFC)' : 'وب اپلیکیشن (PWA)'}
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400 leading-6">
          فاز ۱ و ۲ (زیرساخت، داکر، پایگاه‌داده PostGIS با ایزوله‌سازی RLS و قرارداد API) آماده است.
          داشبورد مدیریتی، نقشه دوگانه (Leaflet + پلان داخلی)، چاپ برچسب QR/بارکد و رابط موبایل نگهبان
          در فازهای بعدی بر همین هسته پیاده‌سازی می‌شوند.
        </p>
      </div>
    </main>
  );
}
