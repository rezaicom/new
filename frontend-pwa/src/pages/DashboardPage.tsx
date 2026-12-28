import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  MapPin,
  Plus,
  Route as RouteIcon,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  apiClient,
  type AuthUser,
  type CheckpointDto,
  type ComplianceReportDto,
  type IncidentDto,
  type PatrolLogDto,
  type RouteDto,
  type ShiftDto,
  type SiteDto,
} from '../lib/api/client';
import { formatJalaliDate, formatJalaliDateTime, toPersianDigits } from '../lib/date/jalali';

export function DashboardPage() {
  const [tab, setTab] = useState<'logs' | 'shifts' | 'routes'>('logs');
  const [sites, setSites] = useState<SiteDto[]>([]);
  const [checkpoints, setCheckpoints] = useState<CheckpointDto[]>([]);
  const [routes, setRoutes] = useState<RouteDto[]>([]);
  const [shifts, setShifts] = useState<ShiftDto[]>([]);
  const [guards, setGuards] = useState<AuthUser[]>([]);
  const [logs, setLogs] = useState<PatrolLogDto[]>([]);
  const [incidents, setIncidents] = useState<IncidentDto[]>([]);
  const [report, setReport] = useState<ComplianceReportDto | null>(null);

  // Filters
  const [siteFilter, setSiteFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedLog, setSelectedLog] = useState<PatrolLogDto | null>(null);

  // Create Shift form
  const [shiftTitle, setShiftTitle] = useState('');
  const [shiftSiteId, setShiftSiteId] = useState('');
  const [shiftRouteId, setShiftRouteId] = useState('');
  const [shiftGuardId, setShiftGuardId] = useState('');
  const [shiftJalaliDate, setShiftJalaliDate] = useState(formatJalaliDate(new Date(), false));
  const [shiftGrace, setShiftGrace] = useState(10);
  const [shiftRounds, setShiftRounds] = useState(2);

  // Create Route form
  const [routeName, setRouteName] = useState('');
  const [routeSiteId, setRouteSiteId] = useState('');
  const [routeOrdered, setRouteOrdered] = useState(true);
  const [routeDuration, setRouteDuration] = useState(30);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [sRes, cpRes, rRes, shRes, lRes, iRes, repRes, uRes] = await Promise.allSettled([
        apiClient.listSites(),
        apiClient.listCheckpoints(),
        apiClient.listRoutes(),
        apiClient.listShifts(),
        apiClient.listPatrolLogs({
          siteId: siteFilter || undefined,
          status: statusFilter || undefined,
          limit: 50,
        }),
        apiClient.listIncidents(),
        apiClient.getComplianceReport({ siteId: siteFilter || undefined }),
        apiClient.listUsers('GUARD'),
      ]);
      if (sRes.status === 'fulfilled') {
        setSites(sRes.value.data);
        if (!shiftSiteId && sRes.value.data[0]) setShiftSiteId(sRes.value.data[0].id);
        if (!routeSiteId && sRes.value.data[0]) setRouteSiteId(sRes.value.data[0].id);
      }
      if (cpRes.status === 'fulfilled') setCheckpoints(cpRes.value.data);
      if (rRes.status === 'fulfilled') {
        setRoutes(rRes.value.data);
        if (!shiftRouteId && rRes.value.data[0]) setShiftRouteId(rRes.value.data[0].id);
      }
      if (shRes.status === 'fulfilled') setShifts(shRes.value.data);
      if (lRes.status === 'fulfilled') setLogs(lRes.value.data);
      if (iRes.status === 'fulfilled') setIncidents(iRes.value.data);
      if (repRes.status === 'fulfilled') setReport(repRes.value);
      if (uRes.status === 'fulfilled') setGuards(uRes.value.data);
    } catch {
      // handled gracefully
    }
  };

  useEffect(() => {
    void loadAll();
  }, [siteFilter, statusFilter]);

  const handleCreateShift = async (e: FormEvent) => {
    e.preventDefault();
    if (!shiftSiteId || !shiftRouteId || !shiftTitle.trim()) return;
    try {
      const now = new Date();
      const ends = new Date(now.getTime() + 8 * 3600 * 1000);
      await apiClient.createShift({
        siteId: shiftSiteId,
        routeId: shiftRouteId,
        assignedGuardId: shiftGuardId || undefined,
        title: shiftTitle.trim(),
        jalaliDate: shiftJalaliDate,
        startsAt: now.toISOString(),
        endsAt: ends.toISOString(),
        gracePeriodMinutes: shiftGrace,
        expectedRounds: shiftRounds,
      });
      setShiftTitle('');
      setFeedback('شیفت جدید با موفقیت ثبت شد.');
      void loadAll();
    } catch {
      setFeedback('خطا در ثبت شیفت. لطفاً اطلاعات را بررسی کنید.');
    }
  };

  const handleCreateRoute = async (e: FormEvent) => {
    e.preventDefault();
    if (!routeSiteId || !routeName.trim()) return;
    try {
      const siteCps = checkpoints.filter((c) => c.siteId === routeSiteId);
      await apiClient.createRoute({
        siteId: routeSiteId,
        name: routeName.trim(),
        isOrdered: routeOrdered,
        estimatedDurationMinutes: routeDuration,
        checkpoints: siteCps.slice(0, 5).map((cp, idx) => ({
          checkpointId: cp.id,
          sequenceOrder: idx + 1,
        })),
      });
      setRouteName('');
      setFeedback('مسیر گشت جدید با موفقیت ایجاد شد.');
      void loadAll();
    } catch {
      setFeedback('خطا در ایجاد مسیر گشت.');
    }
  };

  const activeShiftsCount = shifts.filter((s) => s.status === 'ACTIVE' || s.status === 'SCHEDULED').length;
  const openIncidentsCount = incidents.filter((i) => i.status === 'OPEN').length;
  const flaggedCount = (report?.flaggedScans ?? 0) + (report?.rejectedScans ?? 0);

  const statusBadge = (status: PatrolLogDto['verificationStatus']) => {
    if (status === 'VERIFIED') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 px-2.5 py-0.5 text-xs font-semibold">
          <CheckCircle2 className="w-3.5 h-3.5" /> تایید شده
        </span>
      );
    }
    if (status === 'FLAGGED') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 px-2.5 py-0.5 text-xs font-semibold">
          <AlertTriangle className="w-3.5 h-3.5" /> نیازمند بررسی
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30 px-2.5 py-0.5 text-xs font-semibold">
        <ShieldAlert className="w-3.5 h-3.5" /> رد شده (تقلب)
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold">داشبورد عملیات و گزارش گشت</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            امروز {formatJalaliDate(new Date(), true)} — پایش زنده انطباق گشت و هشدارهای ضدتقلب
          </p>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>شیفت‌های فعال</span>
            <Clock className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-extrabold mt-2">{toPersianDigits(activeShiftsCount)}</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>کل نقاط گشت</span>
            <MapPin className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-extrabold mt-2">{toPersianDigits(checkpoints.length)}</div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          <div className="text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
            <span>درصد انطباق امروز</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-2">
            {toPersianDigits(report?.compliancePercentage ?? 100)}٪
          </div>
        </div>

        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="text-xs text-amber-700 dark:text-amber-300 flex items-center justify-between">
            <span>هشدارهای ضدتقلب</span>
            <ShieldAlert className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-2">
            {toPersianDigits(flaggedCount)}
          </div>
        </div>

        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 col-span-2 lg:col-span-1">
          <div className="text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
            <span>حوادث باز / SOS</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-2">
            {toPersianDigits(openIncidentsCount)}
          </div>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-600 dark:text-emerald-300 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'logs' as const, label: 'گزارش زنده اسکن‌ها' },
          { id: 'shifts' as const, label: 'مدیریت شیفت‌ها (شمسی)' },
          { id: 'routes' as const, label: 'مسیرهای گشت' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              tab === item.id
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Patrol Logs Table */}
      {tab === 'logs' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
            <select
              value={siteFilter}
              onChange={(e) => setSiteFilter(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">همه سایت‌ها</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">همه وضعیت‌ها</option>
              <option value="VERIFIED">تایید شده (Verified)</option>
              <option value="FLAGGED">مشکوک (Flagged)</option>
              <option value="REJECTED">رد شده (Rejected)</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">نقطه گشت</th>
                  <th className="py-3 px-4">نگهبان</th>
                  <th className="py-3 px-4">روش</th>
                  <th className="py-3 px-4">زمان (شمسی)</th>
                  <th className="py-3 px-4">فاصله GPS</th>
                  <th className="py-3 px-4">وضعیت ضدتقلب</th>
                  <th className="py-3 px-4">جزئیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      هنوز گزارشی ثبت نشده است.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-semibold">
                        {log.checkpoint?.title ?? log.checkpointId.slice(0, 8)}
                        <span className="block text-[10px] text-slate-400">
                          {log.checkpoint?.code}
                        </span>
                      </td>
                      <td className="py-3 px-4">{log.guard?.fullName ?? '—'}</td>
                      <td className="py-3 px-4">
                        <span className="rounded-md bg-slate-200/70 dark:bg-slate-800 px-2 py-0.5 font-mono text-[10px]">
                          {log.scanMethod}
                        </span>
                      </td>
                      <td className="py-3 px-4">{formatJalaliDateTime(log.deviceScannedAt)}</td>
                      <td className="py-3 px-4">
                        {log.distanceFromCheckpoint !== null && log.distanceFromCheckpoint !== undefined
                          ? `${toPersianDigits(Math.round(log.distanceFromCheckpoint))} متر`
                          : '—'}
                      </td>
                      <td className="py-3 px-4">{statusBadge(log.verificationStatus)}</td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setSelectedLog(log)}
                          className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-semibold"
                        >
                          <Eye className="w-3.5 h-3.5" /> مشاهده
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Shifts Management */}
      {tab === 'shifts' && (
        <div className="grid lg:grid-cols-3 gap-5">
          <form
            onSubmit={handleCreateShift}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-5 space-y-3.5"
          >
            <h2 className="font-bold text-sm flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-500" /> تعریف شیفت جدید (شمسی)
            </h2>
            <input
              required
              value={shiftTitle}
              onChange={(e) => setShiftTitle(e.target.value)}
              placeholder="عنوان شیفت (مثلاً شیفت شبانه انبار A)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <select
              value={shiftSiteId}
              onChange={(e) => setShiftSiteId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={shiftRouteId}
              onChange={(e) => setShiftRouteId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <select
              value={shiftGuardId}
              onChange={(e) => setShiftGuardId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">انتخاب نگهبان (اختیاری)</option>
              {guards.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.fullName}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] text-slate-500 block mb-1">تاریخ شمسی</label>
                <input
                  dir="ltr"
                  value={shiftJalaliDate}
                  onChange={(e) => setShiftJalaliDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-left"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 block mb-1">فرجه (دقیقه)</label>
                <input
                  type="number"
                  value={shiftGrace}
                  onChange={(e) => setShiftGrace(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 block mb-1">تعداد دور</label>
                <input
                  type="number"
                  min={1}
                  value={shiftRounds}
                  onChange={(e) => setShiftRounds(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> ثبت شیفت
            </button>
          </form>

          <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-5 space-y-3">
            <h2 className="font-bold text-sm">لیست شیفت‌های برنامه‌ریزی شده</h2>
            <div className="space-y-2.5">
              {shifts.map((sh) => (
                <div
                  key={sh.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold">{sh.title}</div>
                    <div className="text-slate-500 mt-0.5">
                      {sh.site?.name} • {sh.route?.name} • نگهبان: {sh.assignedGuard?.fullName ?? 'تعیین نشده'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-mono">
                      {toPersianDigits(sh.jalaliDate)}
                    </span>
                    <span className="rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 px-2.5 py-1 font-semibold">
                      {sh.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Routes Management */}
      {tab === 'routes' && (
        <div className="grid lg:grid-cols-3 gap-5">
          <form
            onSubmit={handleCreateRoute}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-5 space-y-3.5"
          >
            <h2 className="font-bold text-sm flex items-center gap-2">
              <RouteIcon className="w-4 h-4 text-emerald-500" /> ایجاد مسیر گشت
            </h2>
            <input
              required
              value={routeName}
              onChange={(e) => setRouteName(e.target.value)}
              placeholder="نام مسیر (مثلاً گشت پیرامونی)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <select
              value={routeSiteId}
              onChange={(e) => setRouteSiteId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={routeOrdered}
                onChange={(e) => setRouteOrdered(e.target.checked)}
                className="rounded"
              />
              <span>ترتیب اسکن نقاط الزامی باشد (Ordered)</span>
            </label>
            <div>
              <label className="text-[10px] text-slate-500 block mb-1">مدت تخمینی (دقیقه)</label>
              <input
                type="number"
                min={5}
                value={routeDuration}
                onChange={(e) => setRouteDuration(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 text-xs font-bold"
            >
              ایجاد مسیر
            </button>
          </form>

          <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-5 space-y-3">
            <h2 className="font-bold text-sm">مسیرهای تعریف‌شده</h2>
            <div className="space-y-2.5">
              {routes.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-bold">{r.name}</div>
                    <div className="text-slate-500 mt-0.5">
                      {r.site?.name} • {toPersianDigits(r.routeCheckpoints?.length ?? 0)} نقطه گشت •{' '}
                      {r.isOrdered ? 'مرتب' : 'آزاد'}
                    </div>
                  </div>
                  <span className="text-slate-400">
                    {toPersianDigits(r.estimatedDurationMinutes)} دقیقه
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Patrol Log Anti-Fraud Detail Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-sm">جزئیات ضدتقلب اسکن</h3>
              <button type="button" onClick={() => setSelectedLog(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3">
                <div className="text-slate-500">نقطه گشت</div>
                <div className="font-bold mt-1">{selectedLog.checkpoint?.title ?? '—'}</div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3">
                <div className="text-slate-500">وضعیت</div>
                <div className="mt-1">{statusBadge(selectedLog.verificationStatus)}</div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3">
                <div className="text-slate-500">فاصله تا ژئوفنس</div>
                <div className="font-bold mt-1">
                  {selectedLog.distanceFromCheckpoint !== null &&
                  selectedLog.distanceFromCheckpoint !== undefined
                    ? `${toPersianDigits(Math.round(selectedLog.distanceFromCheckpoint))} متر`
                    : 'ثبت نشده'}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3">
                <div className="text-slate-500">اختلاف ساعت دستگاه</div>
                <div className="font-bold mt-1">
                  {toPersianDigits(selectedLog.clockSkewSeconds)} ثانیه
                </div>
              </div>
            </div>

            {selectedLog.isMockLocationDetected && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-600 dark:text-rose-300 font-semibold">
                هشدار بحرانی: موقعیت مکانی جعلی (Mock GPS) توسط سیستم اندروید شناسایی شد!
              </div>
            )}

            {selectedLog.fraudFlags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedLog.fraudFlags.map((flag) => (
                  <span
                    key={flag}
                    className="rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/20 px-2 py-0.5 text-[11px] font-mono"
                  >
                    {flag}
                  </span>
                ))}
              </div>
            )}

            {selectedLog.photoUrl && (
              <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                <img
                  src={selectedLog.photoUrl}
                  alt="تصویر زنده گشت"
                  className="w-full max-h-60 object-cover"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
