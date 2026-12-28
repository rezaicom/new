import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, MapPin, QrCode } from 'lucide-react';
import { apiClient, type CheckpointDto, type ShiftDto } from '../lib/api/client';
import { toPersianDigits } from '../lib/date/jalali';

export function GuardShiftPage() {
  const [shift, setShift] = useState<ShiftDto | null>(null);
  const [checkpoints, setCheckpoints] = useState<CheckpointDto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient
      .getActiveShiftForGuard()
      .then((bundle) => {
        setShift(bundle.shift);
        setCheckpoints(bundle.checkpoints);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="py-12 text-center text-xs text-slate-400">در حال بارگذاری شیفت فعال...</div>;
  }

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-5 border border-slate-800 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs text-emerald-400 font-semibold">شیفت فعال شما</div>
            <h1 className="text-lg font-extrabold mt-0.5">
              {shift?.title ?? 'شیفت فعالی تعریف نشده است'}
            </h1>
          </div>
          <Clock className="w-7 h-7 text-emerald-400/80" />
        </div>

        {shift && (
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl bg-white/5 p-2.5">
              <div className="text-slate-400 text-[10px]">تاریخ شمسی</div>
              <div className="font-bold mt-0.5">{toPersianDigits(shift.jalaliDate)}</div>
            </div>
            <div className="rounded-xl bg-white/5 p-2.5">
              <div className="text-slate-400 text-[10px]">تعداد نقاط</div>
              <div className="font-bold mt-0.5">{toPersianDigits(checkpoints.length)}</div>
            </div>
            <div className="rounded-xl bg-white/5 p-2.5">
              <div className="text-slate-400 text-[10px]">تعداد دور</div>
              <div className="font-bold mt-0.5">{toPersianDigits(shift.expectedRounds)}</div>
            </div>
          </div>
        )}

        <Link
          to="/guard/scan"
          className="w-full rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold py-3.5 text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 transition"
        >
          <QrCode className="w-5 h-5" />
          <span>شروع اسکن و ثبت نقطه گشت</span>
        </Link>
      </div>

      <div className="space-y-2.5">
        <h2 className="text-sm font-bold">نقاط گشت مسیر</h2>
        {checkpoints.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
            نقطه‌ای برای نمایش وجود ندارد.
          </div>
        ) : (
          checkpoints.map((cp, idx) => (
            <div
              key={cp.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-xs flex items-center justify-center">
                  {toPersianDigits(idx + 1)}
                </div>
                <div>
                  <div className="font-bold text-sm">{cp.title}</div>
                  <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3 h-3" /> {cp.zone ?? cp.code}
                  </div>
                </div>
              </div>
              <CheckCircle2 className="w-5 h-5 text-slate-300 dark:text-slate-700" />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
