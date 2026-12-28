import { useEffect, useState } from 'react';
import {
  AtSign,
  BadgeCheck,
  Building2,
  Download,
  Globe,
  MapPin,
  Phone,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiClient, type LicenseStatusDto } from '../lib/api/client';
import { formatJalaliDate } from '../lib/date/jalali';

export function AboutPage() {
  const { user, canInstallPwa, promptInstallPwa } = useAuth();
  const [license, setLicense] = useState<LicenseStatusDto | null>(null);

  useEffect(() => {
    if (user && (user.role === 'ORG_ADMIN' || user.role === 'SUPERVISOR')) {
      apiClient
        .getCurrentLicense()
        .then(setLicense)
        .catch(() => undefined);
    }
  }, [user]);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Brand Hero */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-7 sm:p-9 border border-slate-800 shadow-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center shadow-lg shadow-emerald-600/30">
              <ShieldCheck className="w-8 h-8 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold">پرتو سیستم خزر</h1>
              <p className="text-xs text-emerald-300 font-medium mt-0.5">
                Parto System Khazar — سازنده سامانه هوشمند پرتو گشت
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-3.5 py-1 text-xs font-bold text-emerald-300">
            <BadgeCheck className="w-4 h-4" /> نسخه ۱.۰.۰
          </span>
        </div>

        <p className="text-sm text-slate-300 leading-7">
          شرکت فناوری اطلاعات و مهندسی زیرساخت شبکه، توسعه نرم‌افزارهای سازمانی، سیستم‌های حضور و
          غیاب و حراست هوشمند، تلفن اینترنتی VoIP و نظارت تصویری.
        </p>

        {/* PWA Install Prompt Button */}
        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void promptInstallPwa()}
            disabled={!canInstallPwa}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-400 text-slate-950 font-extrabold px-5 py-2.5 text-xs transition"
          >
            <Download className="w-4 h-4" />
            <span>
              {canInstallPwa ? 'نصب اپلیکیشن روی گوشی' : 'اپلیکیشن آماده نصب از منوی مرورگر است'}
            </span>
          </button>

          {license && (
            <div className="inline-flex items-center gap-2 rounded-xl bg-white/10 border border-white/15 px-3.5 py-2 text-xs">
              <Building2 className="w-4 h-4 text-emerald-400" />
              <span>
                لایسنس: <strong>{license.planName}</strong> (اعتبار تا{' '}
                {formatJalaliDate(license.expiresAt, true)})
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Official Contact & Support Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <a
          href="https://partosystemkhazar.com"
          target="_blank"
          rel="noreferrer"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-emerald-500/60 transition space-y-2"
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Globe className="w-5 h-5" />
          </div>
          <div className="text-xs text-slate-500">وب‌سایت رسمی</div>
          <div dir="ltr" className="font-bold text-sm text-right">
            partosystemkhazar.com
          </div>
        </a>

        <a
          href="https://instagram.com/partosystemk"
          target="_blank"
          rel="noreferrer"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-emerald-500/60 transition space-y-2"
        >
          <div className="w-10 h-10 rounded-xl bg-pink-500/15 text-pink-600 dark:text-pink-400 flex items-center justify-center">
            <AtSign className="w-5 h-5" />
          </div>
          <div className="text-xs text-slate-500">اینستاگرام</div>
          <div dir="ltr" className="font-bold text-sm text-right">
            @partosystemk
          </div>
        </a>

        <a
          href="tel:01131097"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-emerald-500/60 transition space-y-2"
        >
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <Phone className="w-5 h-5" />
          </div>
          <div className="text-xs text-slate-500">تلفن مرکزی</div>
          <div dir="ltr" className="font-bold text-sm text-right">
            011-31097
          </div>
        </a>

        <a
          href="tel:01144400370"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-emerald-500/60 transition space-y-2"
        >
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <MapPin className="w-5 h-5" />
          </div>
          <div className="text-xs text-slate-500">دفتر نکا (مازندران)</div>
          <div dir="ltr" className="font-bold text-sm text-right">
            011-44400370
          </div>
        </a>

        <a
          href="tel:09111535280"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-emerald-500/60 transition space-y-2 sm:col-span-2"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Smartphone className="w-5 h-5" />
          </div>
          <div className="text-xs text-slate-500">دفتر بهشهر</div>
          <div className="font-bold text-sm">خیابان امام، پاساژ قاسمیان</div>
          <div dir="ltr" className="text-xs font-mono text-emerald-600 dark:text-emerald-400 text-right">
            09111535280
          </div>
        </a>
      </div>
    </div>
  );
}
