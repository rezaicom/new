import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CheckCircle2, Nfc, QrCode, ShieldAlert, WifiOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getPartoBridge } from '../lib/bridge/parto-native-bridge';
import { offlineDb } from '../lib/offline/patrol-db';
import { flushOfflineQueues } from '../lib/offline/sync-engine';

export function GuardScanPage() {
  const { isOnline, refreshPendingCount } = useAuth();
  const [cameraActive, setCameraActive] = useState(false);
  const [manualPayload, setManualPayload] = useState('');
  const [photoBase64, setPhotoBase64] = useState<string | undefined>();
  const [notes, setNotes] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const recordCheckpointScan = async (
    scanMethod: 'QR' | 'BARCODE' | 'NFC',
    scannedPayload: string,
  ) => {
    if (!scannedPayload.trim()) return;
    setBusy(true);
    setStatusMsg(null);

    try {
      const telemetry = await getPartoBridge().getTelemetry();
      if (telemetry.isMockLocationDetected) {
        setStatusMsg({
          type: 'err',
          text: 'هشدار ضدتقلب: موقعیت مکانی جعلی (Mock GPS) روی دستگاه شناسایی شد.',
        });
      }

      const clientEventId = crypto.randomUUID();
      await offlineDb.patrolQueue.add({
        clientEventId,
        scanMethod,
        scannedPayload: scannedPayload.trim(),
        deviceScannedAt: new Date().toISOString(),
        deviceUptimeMs: telemetry.deviceUptimeMs,
        latitude: telemetry.latitude ?? undefined,
        longitude: telemetry.longitude ?? undefined,
        gpsAccuracyMeters: telemetry.accuracyMeters ?? undefined,
        isMockLocationDetected: telemetry.isMockLocationDetected,
        photoBase64,
        notes: notes.trim() || undefined,
        syncStatus: 'PENDING',
        retryCount: 0,
      });

      await refreshPendingCount();

      if (navigator.onLine) {
        try {
          const summary = await flushOfflineQueues();
          await refreshPendingCount();
          if (summary.rejectedPatrols > 0) {
            setStatusMsg({
              type: 'err',
              text: 'اسکن ثبت شد اما توسط موتور ضدتقلب رد شد (خارج از ژئوفنس یا تگ نامعتبر).',
            });
          } else {
            setStatusMsg({
              type: 'ok',
              text: 'نقطه گشت با موفقیت اسکن، تایید و همگام‌سازی شد.',
            });
          }
        } catch {
          setStatusMsg({
            type: 'warn',
            text: 'در صف آفلاین ذخیره شد و به محض اتصال به سرور ارسال می‌شود.',
          });
        }
      } else {
        setStatusMsg({
          type: 'warn',
          text: 'حالت آفلاین: اسکن در حافظه دستگاه (IndexedDB) ذخیره شد.',
        });
      }

      setManualPayload('');
      setPhotoBase64(undefined);
      setNotes('');
    } finally {
      setBusy(false);
    }
  };

  const startQrCamera = async () => {
    setStatusMsg(null);
    setCameraActive(true);
    setTimeout(async () => {
      try {
        const html5Qr = new Html5Qrcode('parto-qr-reader');
        scannerRef.current = html5Qr;
        await html5Qr.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 230, height: 230 } },
          async (decodedText) => {
            await stopCamera();
            await recordCheckpointScan('QR', decodedText);
          },
          () => undefined,
        );
      } catch {
        setCameraActive(false);
        setStatusMsg({
          type: 'warn',
          text: 'دسترسی به دوربین ممکن نشد. می‌توانید کد برچسب را دستی وارد کنید یا از NFC استفاده نمایید.',
        });
      }
    }, 100);
  };

  const handleNfcScan = async () => {
    setStatusMsg(null);
    const native = window.PartoNativeBridge;
    if (native) {
      try {
        setBusy(true);
        const tag = await native.readNfcTag(10000);
        await recordCheckpointScan('NFC', tag.uid);
      } catch {
        setStatusMsg({ type: 'err', text: 'خواندن تگ NFC ناموفق بود. گوشی را نزدیک تگ نگه دارید.' });
      } finally {
        setBusy(false);
      }
      return;
    }

    // Web NFC fallback on Chrome Android
    const win = window as unknown as { NDEFReader?: new () => { scan: () => Promise<void>; onreading: ((e: { serialNumber: string }) => void) | null } };
    if (win.NDEFReader) {
      try {
        const reader = new win.NDEFReader();
        await reader.scan();
        setStatusMsg({ type: 'warn', text: 'گوشی را به تگ NFC نزدیک کنید...' });
        reader.onreading = (event) => {
          void recordCheckpointScan('NFC', event.serialNumber);
        };
      } catch {
        setStatusMsg({ type: 'err', text: 'مجوز Web NFC تایید نشد.' });
      }
    } else {
      setStatusMsg({
        type: 'warn',
        text: 'خواندن سخت‌افزاری NFC در این مرورگر پشتیبانی نمی‌شود. از اپلیکیشن اندروید پرتو گشت یا اسکنر QR استفاده کنید.',
      });
    }
  };

  const handleLivePhotoCapture = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-5">
      <div className="text-center space-y-1">
        <h1 className="text-xl font-extrabold">ثبت نقطه گشت</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          اسکن کد QR / بارکد یا نزدیک کردن گوشی به تگ NFC نقطه حراستی
        </p>
      </div>

      {!isOnline && (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-500/30 p-3 text-xs text-amber-600 dark:text-amber-300 flex items-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>حالت آفلاین فعال است — اسکن‌ها با زمان‌سنجی ضدتقلب ذخیره و بعداً ارسال می‌شوند.</span>
        </div>
      )}

      {statusMsg && (
        <div
          className={`rounded-2xl p-3.5 text-xs font-semibold flex items-center gap-2 border ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
              : statusMsg.type === 'warn'
                ? 'bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300'
                : 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-300'
          }`}
        >
          {statusMsg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Primary Big Action Buttons */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => (cameraActive ? void stopCamera() : void startQrCamera())}
          className="rounded-3xl bg-emerald-600 hover:bg-emerald-500 text-white p-6 flex flex-col items-center justify-center gap-2.5 shadow-xl shadow-emerald-600/25 transition"
        >
          <QrCode className="w-10 h-10" />
          <span className="font-extrabold text-sm">
            {cameraActive ? 'توقف دوربین' : 'اسکن QR / بارکد'}
          </span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleNfcScan()}
          className="rounded-3xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white p-6 flex flex-col items-center justify-center gap-2.5 border border-slate-700 shadow-lg transition"
        >
          <Nfc className="w-10 h-10 text-sky-400" />
          <span className="font-extrabold text-sm">اسکن تگ NFC</span>
        </button>
      </div>

      {/* Camera Viewport */}
      {cameraActive && (
        <div className="rounded-2xl overflow-hidden border-2 border-emerald-500 bg-black">
          <div id="parto-qr-reader" className="w-full" />
        </div>
      )}

      {/* Live Camera Evidence (capture="environment" to enforce live camera) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <label className="flex items-center justify-between cursor-pointer">
          <div className="flex items-center gap-2.5 text-xs font-bold">
            <Camera className="w-5 h-5 text-emerald-500" />
            <span>ثبت عکس زنده از محل (اختیاری / الزامی بر اساس نقطه)</span>
          </div>
          <span className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold">
            {photoBase64 ? 'عکس ثبت شد ✓' : 'باز کردن دوربین'}
          </span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleLivePhotoCapture(e.target.files?.[0])}
          />
        </label>

        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="یادداشت نگهبان (اختیاری)..."
          className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        />
      </div>

      {/* Fallback Manual / Barcode Input */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
        <div className="text-xs font-bold text-slate-500">ثبت دستی توکن QR یا بارکد (حالت اضطراری)</div>
        <div className="flex gap-2">
          <input
            dir="ltr"
            value={manualPayload}
            onChange={(e) => setManualPayload(e.target.value)}
            placeholder="PG1.... یا PG-THR01-001"
            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-left"
          />
          <button
            type="button"
            disabled={busy || !manualPayload.trim()}
            onClick={() => void recordCheckpointScan('QR', manualPayload)}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-4 text-xs font-bold"
          >
            ثبت نقطه گشت
          </button>
        </div>
      </div>
    </div>
  );
}
