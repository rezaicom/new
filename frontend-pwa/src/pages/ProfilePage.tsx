import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Database,
  KeyRound,
  Lock,
  LogOut,
  Moon,
  Plus,
  Shield,
  Sun,
  Trash2,
  UserCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiClient, type ApiKeyDto } from '../lib/api/client';
import { offlineDb } from '../lib/offline/patrol-db';
import { toPersianDigits } from '../lib/date/jalali';

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'مدیر کل سامانه',
  ORG_ADMIN: 'مدیر سازمان',
  SUPERVISOR: 'سرشیفت / ناظر',
  GUARD: 'نگهبان میدانی',
};

export function ProfilePage() {
  const { user, pendingCount, logout, refreshPendingCount } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [newPassword, setNewPassword] = useState('');
  const [pwMessage, setPwMessage] = useState<string | null>(null);
  const [apiKeys, setApiKeys] = useState<ApiKeyDto[]>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [createdPlainKey, setCreatedPlainKey] = useState<string | null>(null);

  const isOrgAdmin = user?.role === 'ORG_ADMIN' || user?.role === 'SUPER_ADMIN';

  useEffect(() => {
    if (isOrgAdmin) {
      apiClient
        .listApiKeys()
        .then((res) => setApiKeys(res.data))
        .catch(() => undefined);
    }
  }, [isOrgAdmin]);

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || newPassword.length < 8) return;
    try {
      await apiClient.updateUser(user.id, { password: newPassword });
      setNewPassword('');
      setPwMessage('رمز عبور با موفقیت تغییر یافت.');
    } catch {
      setPwMessage('خطا در تغییر رمز عبور.');
    }
  };

  const handleCreateApiKey = async (e: FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    try {
      const created = await apiClient.createApiKey({ name: newKeyName.trim(), scopes: ['*'] });
      setCreatedPlainKey(created.plainKey ?? null);
      setNewKeyName('');
      const res = await apiClient.listApiKeys();
      setApiKeys(res.data);
    } catch {
      // ignore
    }
  };

  const handleRevokeKey = async (id: string) => {
    await apiClient.revokeApiKey(id).catch(() => undefined);
    setApiKeys((prev) => prev.filter((k) => k.id !== id));
  };

  const handleClearSyncedCache = async () => {
    await offlineDb.patrolQueue.where('syncStatus').equals('SYNCED').delete();
    await offlineDb.incidentQueue.where('syncStatus').equals('SYNCED').delete();
    await refreshPendingCount();
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      {/* User Identity Header */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <UserCircle className="w-9 h-9" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold">{user?.fullName ?? 'کاربر'}</h1>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 px-2.5 py-0.5 text-xs font-semibold">
                <Shield className="w-3 h-3" /> {ROLE_LABELS[user?.role ?? 'GUARD']}
              </span>
              {user?.tenantSlug && (
                <span className="text-xs text-slate-500 font-mono">{user.tenantSlug}</span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 transition"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          <span>{theme === 'dark' ? 'حالت روشن' : 'حالت تیره'}</span>
        </button>
      </div>

      {/* Password & Offline Cache Grid */}
      <div className="grid md:grid-cols-2 gap-4">
        <form
          onSubmit={handleChangePassword}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
        >
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-500" /> تغییر رمز عبور
          </h2>
          <input
            type="password"
            dir="ltr"
            minLength={8}
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="رمز عبور جدید (حداقل ۸ کاراکتر)"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-left"
          />
          {pwMessage && <div className="text-xs text-emerald-500">{pwMessage}</div>}
          <button
            type="submit"
            className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white py-2 text-xs font-bold"
          >
            بروزرسانی رمز عبور
          </button>
        </form>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Database className="w-4 h-4 text-sky-500" /> مدیریت حافظه آفلاین (IndexedDB)
            </h2>
            <p className="text-xs text-slate-500">
              تعداد رکوردهای در انتظار همگام‌سازی: <strong>{toPersianDigits(pendingCount)}</strong>
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleClearSyncedCache()}
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-2 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              پاکسازی کش همگام‌شده
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white px-4 py-2 text-xs font-bold"
            >
              <LogOut className="w-3.5 h-3.5" /> خروج امن
            </button>
          </div>
        </div>
      </div>

      {/* API Key Management for ORG_ADMIN */}
      {isOrgAdmin && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-500" /> مدیریت کلیدهای API (اتصال به نرم‌افزارهای خارجی)
          </h2>

          <form onSubmit={handleCreateApiKey} className="flex gap-2">
            <input
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="نام سرویس متصل (مثلاً سیستم حضور و غیاب)"
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" /> ایجاد کلید
            </button>
          </form>

          {createdPlainKey && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/30 p-3 text-xs space-y-1">
              <div className="font-bold text-amber-600 dark:text-amber-300">
                این کلید فقط یک بار نمایش داده می‌شود. آن را ذخیره کنید:
              </div>
              <code dir="ltr" className="block font-mono text-[11px] break-all select-all">
                {createdPlainKey}
              </code>
            </div>
          )}

          <div className="space-y-2">
            {apiKeys.map((k) => (
              <div
                key={k.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-bold">{k.name}</div>
                  <div className="text-[11px] font-mono text-slate-500">{k.keyPrefix}••••••</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRevokeKey(k.id)}
                  className="text-rose-500 hover:text-rose-400 p-1.5"
                  title="لغو کلید"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Link to About Parto System Khazar */}
      <Link
        to="/about"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between hover:border-emerald-500/50 transition"
      >
        <div className="flex items-center gap-3">
          <Building2 className="w-5 h-5 text-emerald-500" />
          <div>
            <div className="text-sm font-bold">درباره شرکت پرتو سیستم خزر و پشتیبانی</div>
            <div className="text-xs text-slate-500">اطلاعات تماس، نصب اپلیکیشن و وضعیت لایسنس</div>
          </div>
        </div>
        <span className="text-xs text-emerald-500 font-bold">مشاهده ←</span>
      </Link>
    </div>
  );
}
