import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Lock, Mail, ShieldCheck, Building, WifiOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api/client';

export function LoginPage() {
  const { login, isOnline } = useAuth();
  const navigate = useNavigate();
  const [tenantSlug, setTenantSlug] = useState('pars-industrial-demo');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isOnline) {
      setError('اتصال اینترنت برقرار نیست. برای ورود اولیه به اتصال شبکه نیاز است.');
      return;
    }
    setSubmitting(true);
    try {
      await login({ tenantSlug, identifier, password });
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.status === 401 ? 'نام کاربری یا رمز عبور اشتباه است.' : err.message);
      } else {
        setError('امکان برقراری ارتباط با سرور وجود ندارد.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-slate-800/90 bg-slate-900/80 backdrop-blur-xl p-7 sm:p-8 shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center shadow-lg shadow-emerald-600/30">
            <ShieldCheck className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">پرتو گشت</h1>
          <p className="text-xs text-slate-400">
            سامانه هوشمند مدیریت گشت، نگهبانی و کنترل نقاط حراستی
          </p>
        </div>

        {!isOnline && (
          <div className="flex items-center gap-2 rounded-xl bg-amber-500/15 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-300">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>دستگاه در حالت آفلاین است. پس از اتصال به اینترنت وارد شوید.</span>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-xl bg-rose-500/15 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">
              شناسه سازمان (اختیاری برای مدیر کل)
            </label>
            <div className="relative">
              <Building className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                dir="ltr"
                value={tenantSlug}
                onChange={(e) => setTenantSlug(e.target.value)}
                placeholder="pars-industrial-demo"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-800 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none pr-10 pl-3.5 py-2.5 text-sm text-left"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">
              ایمیل یا شماره موبایل
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                dir="ltr"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="admin@pars-demo.ir"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-800 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none pr-10 pl-3.5 py-2.5 text-sm text-left"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">رمز عبور</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                dir="ltr"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl bg-slate-950/70 border border-slate-800 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none pr-10 pl-3.5 py-2.5 text-sm text-left"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold py-3 text-sm shadow-lg shadow-emerald-600/25 transition"
          >
            {submitting ? 'در حال ورود...' : 'ورود به سامانه'}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
          <Link to="/about" className="hover:text-emerald-400 transition font-medium">
            طراحی و توسعه: پرتو سیستم خزر
          </Link>
          <span>نسخه ۱.۰.۰</span>
        </div>
      </div>
    </div>
  );
}
