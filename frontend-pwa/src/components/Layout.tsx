import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  ClipboardCheck,
  LayoutDashboard,
  Map,
  Menu,
  Moon,
  Printer,
  QrCode,
  ShieldCheck,
  Sun,
  UserCircle,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { SyncStatusPill } from './SyncStatusPill';

export function AppLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  const isGuard = user?.role === 'GUARD';

  const adminNav = [
    { to: '/dashboard', label: 'داشبورد و گزارش‌ها', icon: LayoutDashboard },
    { to: '/maps', label: 'نقشه بیرونی و پلان داخلی', icon: Map },
    { to: '/labels', label: 'چاپ برچسب QR / بارکد', icon: Printer },
    { to: '/guard/scan', label: 'اسکنر میدانی گشت', icon: QrCode },
    { to: '/guard/incidents', label: 'حوادث و هشدار SOS', icon: AlertTriangle },
    { to: '/profile', label: 'پروفایل و تنظیمات', icon: UserCircle },
    { to: '/about', label: 'درباره پرتو سیستم خزر', icon: Building2 },
  ];

  const guardTabs = [
    { to: '/guard/shift', label: 'شیفت', icon: ClipboardCheck },
    { to: '/guard/scan', label: 'اسکن', icon: QrCode },
    { to: '/guard/incidents', label: 'حوادث', icon: AlertTriangle },
    { to: '/profile', label: 'پروفایل', icon: UserCircle },
  ];

  if (isGuard) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col pb-20">
        <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/90 backdrop-blur px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-600 flex items-center justify-center text-white shadow-md shadow-emerald-600/25">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-extrabold leading-tight">پرتو گشت</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">حالت نگهبان</div>
            </div>
          </div>
          <SyncStatusPill />
        </header>

        <main className="flex-1 p-4 max-w-2xl w-full mx-auto">{children}</main>

        <nav className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur">
          <div className="max-w-2xl mx-auto grid grid-cols-4 h-16">
            {guardTabs.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex flex-col items-center justify-center gap-1 text-xs font-semibold transition ${
                    active
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${active ? 'scale-110' : ''} transition-transform`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar (RTL Right) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-68 w-64 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center text-white shadow-lg shadow-emerald-600/20">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="font-extrabold text-base">پرتو گشت</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              مدیریت هوشمند حراست و گشت
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {adminNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
          <Link to="/about" className="hover:text-emerald-500 transition block font-medium">
            طراحی و توسعه: پرتو سیستم خزر
          </Link>
          <span className="text-[10px] opacity-75">نسخه ۱.۰.۰ — چندسازمانی</span>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[82vw] bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 font-extrabold">
                <ShieldCheck className="w-5 h-5 text-emerald-500" />
                <span>پرتو گشت</span>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {adminNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                        isActive
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>
          <div className="flex-1 bg-black/50 backdrop-blur-xs" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/85 backdrop-blur px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-800"
              aria-label="باز کردن منو"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-bold truncate">{user?.fullName ?? 'کاربر سامانه'}</div>
          </div>

          <div className="flex items-center gap-2.5">
            <SyncStatusPill />
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              title="تغییر تم تیره / روشن"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
