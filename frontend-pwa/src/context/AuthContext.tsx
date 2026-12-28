import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  apiClient,
  clearStoredTokens,
  getStoredTokens,
  setStoredTokens,
  type AuthUser,
} from '../lib/api/client';
import { countPendingOfflineItems, flushOfflineQueues } from '../lib/offline/sync-engine';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  isOnline: boolean;
  pendingCount: number;
  syncing: boolean;
  canInstallPwa: boolean;
  login: (params: { tenantSlug?: string; identifier: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  syncNow: () => Promise<void>;
  refreshPendingCount: () => Promise<void>;
  promptInstallPwa: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const USER_CACHE_KEY = 'parto_cached_user';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const raw = localStorage.getItem(USER_CACHE_KEY);
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  const refreshPendingCount = useCallback(async () => {
    try {
      const count = await countPendingOfflineItems();
      setPendingCount(count);
    } catch {
      setPendingCount(0);
    }
  }, []);

  const syncNow = useCallback(async () => {
    if (!navigator.onLine || syncing) return;
    setSyncing(true);
    try {
      const summary = await flushOfflineQueues();
      setPendingCount(summary.remainingPending);
    } catch {
      // keep pending in IndexedDB
    } finally {
      setSyncing(false);
    }
  }, [syncing]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const onOffline = () => setIsOnline(false);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, [syncNow]);

  useEffect(() => {
    void refreshPendingCount();
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      setLoading(false);
      return;
    }

    if (!navigator.onLine && user) {
      setLoading(false);
      return;
    }

    apiClient
      .getMe()
      .then((me) => {
        setUser(me);
        localStorage.setItem(USER_CACHE_KEY, JSON.stringify(me));
      })
      .catch(() => {
        if (navigator.onLine) {
          clearStoredTokens();
          localStorage.removeItem(USER_CACHE_KEY);
          setUser(null);
        }
      })
      .finally(() => setLoading(false));
  }, [refreshPendingCount]);

  const login = async (params: { tenantSlug?: string; identifier: string; password: string }) => {
    const res = await apiClient.login({
      tenantSlug: params.tenantSlug?.trim() || undefined,
      identifier: params.identifier.trim(),
      password: params.password,
      deviceId: `pwa-${navigator.userAgent.slice(0, 32)}`,
    });
    setStoredTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
    localStorage.setItem(USER_CACHE_KEY, JSON.stringify(res.user));
  };

  const logout = async () => {
    const { refreshToken } = getStoredTokens();
    if (refreshToken && navigator.onLine) {
      await apiClient.logout(refreshToken).catch(() => undefined);
    }
    clearStoredTokens();
    localStorage.removeItem(USER_CACHE_KEY);
    setUser(null);
  };

  const promptInstallPwa = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isOnline,
        pendingCount,
        syncing,
        canInstallPwa: Boolean(installEvent),
        login,
        logout,
        syncNow,
        refreshPendingCount,
        promptInstallPwa,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
