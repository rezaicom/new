import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CheckSquare, Download, Printer, Square } from 'lucide-react';
import { apiClient, type CheckpointDto } from '../lib/api/client';
import { toPersianDigits } from '../lib/date/jalali';

export function LabelsPage() {
  const [checkpoints, setCheckpoints] = useState<CheckpointDto[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [qrImages, setQrImages] = useState<Record<string, string>>({});
  const [exporting, setExporting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .listCheckpoints()
      .then(async (res) => {
        setCheckpoints(res.data);
        setSelectedIds(res.data.map((c) => c.id));
        const map: Record<string, string> = {};
        await Promise.all(
          res.data.map(async (cp) => {
            map[cp.id] = await QRCode.toDataURL(cp.qrPayloadToken, { width: 160, margin: 1 });
          }),
        );
        setQrImages(map);
      })
      .catch(() => setError('خطا در دریافت لیست نقاط گشت.'));
  }, []);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleDownloadPdf = async (
    format: 'a4' | 'thermal',
    thermalSize?: '50x30mm' | '80mm',
  ) => {
    if (selectedIds.length === 0) return;
    const key = `${format}-${thermalSize ?? ''}`;
    setExporting(key);
    setError(null);
    try {
      const blob = await apiClient.exportLabelsPdf(selectedIds, format, thermalSize);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `parto-guard-labels-${format}${thermalSize ? `-${thermalSize}` : ''}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('خطا در دریافت فایل PDF از سرور.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold">چاپ برچسب‌های QR و بارکد Code128</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            پیش‌نمایش برچسب‌های امضاشده با فونت فارسی Vazirmatn و خروجی آماده چاپ A4 یا حرارتی
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={selectedIds.length === 0 || exporting !== null}
            onClick={() => void handleDownloadPdf('a4')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-4 py-2.5 text-xs font-bold transition"
          >
            <Printer className="w-4 h-4" />
            <span>{exporting === 'a4-' ? 'در حال تولید...' : 'دانلود PDF شیت A4'}</span>
          </button>

          <button
            type="button"
            disabled={selectedIds.length === 0 || exporting !== null}
            onClick={() => void handleDownloadPdf('thermal', '50x30mm')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white px-3.5 py-2.5 text-xs font-bold transition"
          >
            <Download className="w-4 h-4" />
            <span>حرارتی ۵۰×۳۰ میلی‌متر</span>
          </button>

          <button
            type="button"
            disabled={selectedIds.length === 0 || exporting !== null}
            onClick={() => void handleDownloadPdf('thermal', '80mm')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 px-3.5 py-2.5 text-xs font-bold transition"
          >
            <Download className="w-4 h-4" />
            <span>رول ۸۰ میلی‌متر</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-500">
          {error}
        </div>
      )}

      <div className="text-xs text-slate-500">
        {toPersianDigits(selectedIds.length)} از {toPersianDigits(checkpoints.length)} نقطه انتخاب
        شده است.
      </div>

      {/* Visual Label Preview Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {checkpoints.map((cp) => {
          const checked = selectedIds.includes(cp.id);
          return (
            <div
              key={cp.id}
              onClick={() => toggleSelect(cp.id)}
              className={`cursor-pointer rounded-2xl border-2 border-dashed p-4 bg-white dark:bg-slate-900 transition ${
                checked
                  ? 'border-emerald-500 shadow-lg shadow-emerald-600/10'
                  : 'border-slate-300 dark:border-slate-800 opacity-65'
              }`}
            >
              <div className="flex items-center justify-between bg-slate-900 text-white rounded-lg px-3 py-1.5 text-xs font-bold mb-3">
                <span className="truncate">{cp.site?.name ?? 'پرتو گشت'}</span>
                {checked ? (
                  <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="w-24 h-24 shrink-0 rounded-xl bg-white p-1.5 border border-slate-200 flex items-center justify-center">
                  {qrImages[cp.id] ? (
                    <img src={qrImages[cp.id]} alt={cp.code} className="w-full h-full" />
                  ) : (
                    <span className="text-[10px] text-slate-400">QR</span>
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="font-extrabold text-sm truncate">{cp.title}</div>
                  <div className="text-xs text-slate-500 truncate">
                    {cp.zone ?? cp.floorPlan?.floorLabel ?? 'محوطه اصلی'}
                  </div>
                  <div className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    {cp.code}
                  </div>
                  <div className="pt-1">
                    <div className="h-5 w-full rounded bg-[repeating-linear-gradient(90deg,#0f172a_0px,#0f172a_2px,transparent_2px,transparent_4px)] dark:bg-[repeating-linear-gradient(90deg,#e2e8f0_0px,#e2e8f0_2px,transparent_2px,transparent_4px)] opacity-80" />
                    <div className="text-[10px] font-mono text-center text-slate-500 mt-0.5">
                      {cp.barcodeValue}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
