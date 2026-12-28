import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { toPersianDigits } from '../lib/date/jalali';

export function SyncStatusPill() {
  const { isOnline, pendingCount, syncing, syncNow } = useAuth();

  return (
    <div className="flex items-center gap-2">
      <div
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border transition-colors ${
          isOnline
            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
        }`}
      >
        {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
        <span>{isOnline ? 'آنلاین' : 'آفلاین'}</span>
        {pendingCount > 0 && (
          <span className="mr-1 rounded-full bg-amber-500 text-slate-950 px-1.5 py-0.5 text-[10px] font-bold">
            {toPersianDigits(pendingCount)} در صف
          </span>
        )}
      </div>

      {pendingCount > 0 && isOnline && (
        <button
          type="button"
          onClick={() => void syncNow()}
          disabled={syncing}
          className="inline-flex items-center gap-1 rounded-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white px-3 py-1 text-xs font-semibold transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'در حال ارسال...' : 'همگام‌سازی الان'}</span>
        </button>
      )}
    </div>
  );
}
