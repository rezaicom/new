import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Camera, Mic, Siren } from 'lucide-react';
import { apiClient, type SiteDto } from '../lib/api/client';
import { getPartoBridge } from '../lib/bridge/parto-native-bridge';
import { offlineDb } from '../lib/offline/patrol-db';
import { useAuth } from '../context/AuthContext';

export function GuardIncidentsPage() {
  const { refreshPendingCount } = useAuth();
  const [sites, setSites] = useState<SiteDto[]>([]);
  const [siteId, setSiteId] = useState('');
  const [incidentType, setIncidentType] = useState<'SECURITY' | 'SAFETY' | 'MAINTENANCE' | 'OTHER'>(
    'SECURITY',
  );
  const [severity, setSeverity] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('MEDIUM');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [sosConfirm, setSosConfirm] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiClient
      .listSites()
      .then((res) => {
        setSites(res.data);
        if (res.data[0]) setSiteId(res.data[0].id);
      })
      .catch(() => undefined);
  }, []);

  const handleReportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!siteId || !title.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const telemetry = await getPartoBridge().getTelemetry();
      const clientEventId = crypto.randomUUID();
      const reportedAt = new Date().toISOString();

      if (!navigator.onLine) {
        await offlineDb.incidentQueue.add({
          clientEventId,
          siteId,
          incidentType,
          severity,
          title: title.trim(),
          description: description.trim() || undefined,
          latitude: telemetry.latitude ?? undefined,
          longitude: telemetry.longitude ?? undefined,
          reportedAt,
          syncStatus: 'PENDING',
        });
        await refreshPendingCount();
        setFeedback('گزارش حادثه در صف آفلاین ذخیره شد و به محض اتصال ارسال می‌شود.');
      } else {
        const fd = new FormData();
        fd.append('clientEventId', clientEventId);
        fd.append('siteId', siteId);
        fd.append('incidentType', incidentType);
        fd.append('severity', severity);
        fd.append('title', title.trim());
        if (description.trim()) fd.append('description', description.trim());
        if (telemetry.latitude != null) fd.append('latitude', String(telemetry.latitude));
        if (telemetry.longitude != null) fd.append('longitude', String(telemetry.longitude));
        fd.append('reportedAt', reportedAt);
        if (photoFile) fd.append('photo', photoFile);
        if (voiceFile) fd.append('voice', voiceFile);

        await apiClient.createIncident(fd);
        setFeedback('گزارش حادثه با موفقیت برای مرکز کنترل ارسال شد.');
      }

      setTitle('');
      setDescription('');
      setPhotoFile(null);
      setVoiceFile(null);
    } catch {
      setFeedback('خطا در ارسال گزارش حادثه.');
    } finally {
      setBusy(false);
    }
  };

  const handleSos = async () => {
    if (!sosConfirm) {
      setSosConfirm(true);
      return;
    }
    setBusy(true);
    setSosConfirm(false);
    try {
      const telemetry = await getPartoBridge().getTelemetry();
      await apiClient.triggerSos({
        clientEventId: crypto.randomUUID(),
        siteId: siteId || sites[0]?.id || '',
        latitude: telemetry.latitude ?? undefined,
        longitude: telemetry.longitude ?? undefined,
        message: 'هشدار اضطراری SOS — درخواست کمک فوری نگهبان',
      });
      setFeedback('هشدار اضطراری SOS با موقعیت مکانی شما به مرکز کنترل ارسال شد!');
    } catch {
      setFeedback('خطا در ارسال SOS. لطفاً با شماره اضطراری سازمان تماس بگیرید.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Prominent SOS Panic Button */}
      <div className="rounded-3xl border-2 border-rose-500/50 bg-rose-500/10 p-5 text-center space-y-3">
        <div className="flex items-center justify-center gap-2 text-rose-600 dark:text-rose-400 font-extrabold text-base">
          <Siren className="w-6 h-6 animate-pulse" />
          <span>دکمه اضطراری SOS</span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          در مواقع خطر فوری، با زدن این دکمه هشدار بحرانی همراه با موقعیت GPS به سرشیفت و مرکز ارسال می‌شود.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSos()}
          className={`w-full rounded-2xl py-4 font-extrabold text-sm text-white shadow-xl transition ${
            sosConfirm
              ? 'bg-rose-700 hover:bg-rose-600 ring-4 ring-rose-500/40'
              : 'bg-rose-600 hover:bg-rose-500 shadow-rose-600/30'
          }`}
        >
          {sosConfirm ? 'تایید نهایی — ارسال فوری هشدار SOS!' : 'ارسال هشدار اضطراری SOS'}
        </button>
        {sosConfirm && (
          <button
            type="button"
            onClick={() => setSosConfirm(false)}
            className="text-xs text-slate-500 hover:underline"
          >
            انصراف
          </button>
        )}
      </div>

      {feedback && (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/30 p-3.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {/* Incident Report Form */}
      <form
        onSubmit={handleReportSubmit}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5"
      >
        <h2 className="font-extrabold text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-500" /> ثبت گزارش حادثه یا نقص فنی
        </h2>

        <div className="grid grid-cols-2 gap-2.5">
          <select
            value={incidentType}
            onChange={(e) => setIncidentType(e.target.value as typeof incidentType)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="SECURITY">امنیتی / حراستی</option>
            <option value="SAFETY">ایمنی / HSE</option>
            <option value="MAINTENANCE">فنی و تاسیسات</option>
            <option value="OTHER">سایر موارد</option>
          </select>

          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value as typeof severity)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="LOW">اهمیت پایین</option>
            <option value="MEDIUM">اهمیت متوسط</option>
            <option value="HIGH">اهمیت بالا</option>
            <option value="CRITICAL">بحرانی</option>
          </select>
        </div>

        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="عنوان حادثه (مثلاً باز بودن درب اضطراری انبار)"
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs"
        />

        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="شرح دقیق مشاهدات..."
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs"
        />

        <div className="grid grid-cols-2 gap-2.5">
          <label className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-2.5 text-xs font-semibold cursor-pointer">
            <Camera className="w-4 h-4 text-emerald-500" />
            <span>{photoFile ? 'عکس انتخاب شد ✓' : 'عکس زنده'}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
            />
          </label>

          <label className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-2.5 text-xs font-semibold cursor-pointer">
            <Mic className="w-4 h-4 text-sky-500" />
            <span>{voiceFile ? 'صدا انتخاب شد ✓' : 'یادداشت صوتی'}</span>
            <input
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => setVoiceFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white py-3 text-xs font-extrabold"
        >
          {busy ? 'در حال ارسال...' : 'ارسال گزارش حادثه'}
        </button>
      </form>
    </div>
  );
}
