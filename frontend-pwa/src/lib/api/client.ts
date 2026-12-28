export type UserRole = 'SUPER_ADMIN' | 'ORG_ADMIN' | 'SUPERVISOR' | 'GUARD';

export interface AuthUser {
  id: string;
  tenantId: string | null;
  tenantSlug?: string | null;
  role: UserRole;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  employeeCode?: string | null;
}

export interface SiteDto {
  id: string;
  name: string;
  code: string;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  defaultGeofenceMeter: number;
  isActive: boolean;
}

export interface FloorPlanDto {
  id: string;
  siteId: string;
  name: string;
  buildingName?: string | null;
  floorLabel?: string | null;
  imageUrl: string;
  imageWidthPx: number;
  imageHeightPx: number;
  checkpoints?: Array<{
    id: string;
    code: string;
    title: string;
    floorX?: number | null;
    floorY?: number | null;
    zone?: string | null;
  }>;
}

export interface CheckpointDto {
  id: string;
  siteId: string;
  floorPlanId?: string | null;
  code: string;
  title: string;
  zone?: string | null;
  checkpointType: 'OUTDOOR' | 'INDOOR' | 'HYBRID';
  latitude?: number | null;
  longitude?: number | null;
  geofenceRadiusMeters: number;
  floorX?: number | null;
  floorY?: number | null;
  nfcUid?: string | null;
  qrPayloadToken: string;
  barcodeValue: string;
  requireNfc: boolean;
  requireGeofence: boolean;
  requireLivePhoto: boolean;
  blockMockLocation: boolean;
  site?: { id: string; name: string; code: string };
  floorPlan?: { id: string; name: string; floorLabel?: string | null } | null;
}

export interface RouteDto {
  id: string;
  siteId: string;
  name: string;
  description?: string | null;
  isOrdered: boolean;
  estimatedDurationMinutes: number;
  site?: { id: string; name: string; code: string };
  routeCheckpoints?: Array<{
    id: string;
    sequenceOrder: number;
    checkpoint: CheckpointDto;
  }>;
}

export interface ShiftDto {
  id: string;
  siteId: string;
  routeId: string;
  assignedGuardId?: string | null;
  title: string;
  jalaliDate: string;
  startsAt: string;
  endsAt: string;
  gracePeriodMinutes: number;
  missedAlertThresholdMinutes: number;
  expectedRounds: number;
  status: 'SCHEDULED' | 'ACTIVE' | 'COMPLETED' | 'MISSED' | 'CANCELLED';
  site?: { id: string; name: string; code: string };
  route?: { id: string; name: string; isOrdered: boolean };
  assignedGuard?: { id: string; fullName: string; employeeCode?: string | null } | null;
}

export interface PatrolLogDto {
  id: string;
  siteId: string;
  shiftId?: string | null;
  checkpointId: string;
  guardId: string;
  clientEventId: string;
  scanMethod: 'QR' | 'BARCODE' | 'NFC' | 'MANUAL_OVERRIDE';
  deviceScannedAt: string;
  serverReceivedAt: string;
  clockSkewSeconds: number;
  syncedFromOffline: boolean;
  latitude?: number | null;
  longitude?: number | null;
  distanceFromCheckpoint?: number | null;
  isMockLocationDetected: boolean;
  isGeofenceValid: boolean;
  isTimeValid: boolean;
  fraudFlags: string[];
  verificationStatus: 'VERIFIED' | 'FLAGGED' | 'REJECTED';
  photoUrl?: string | null;
  notes?: string | null;
  checkpoint?: { id: string; code: string; title: string; zone?: string | null };
  guard?: { id: string; fullName: string; employeeCode?: string | null };
  shift?: { id: string; title: string; jalaliDate: string } | null;
}

export interface IncidentDto {
  id: string;
  siteId: string;
  incidentType: 'SECURITY' | 'SAFETY' | 'MAINTENANCE' | 'SOS_PANIC' | 'OTHER';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'OPEN' | 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  title: string;
  description?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  reportedAt: string;
  site?: { id: string; name: string };
  guard?: { id: string; fullName: string };
}

export interface ComplianceReportDto {
  shiftCount: number;
  totalExpectedScans: number;
  verifiedScans: number;
  flaggedScans: number;
  rejectedScans: number;
  missedCheckpoints: number;
  compliancePercentage: number;
}

export interface LicenseStatusDto {
  planCode: string;
  planName: string;
  provider: string;
  status: string;
  expiresAt: string;
  limits: { maxGuards: number; maxCheckpoints: number; maxSites: number };
  usage: { guards: number; checkpoints: number; sites: number };
}

export interface ApiKeyDto {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  rateLimitPm: number;
  isActive: boolean;
  lastUsedAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  plainKey?: string;
}

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

const ACCESS_KEY = 'parto_access_token';
const REFRESH_KEY = 'parto_refresh_token';

export function getStoredTokens() {
  return {
    accessToken: localStorage.getItem(ACCESS_KEY),
    refreshToken: localStorage.getItem(REFRESH_KEY),
  };
}

export function setStoredTokens(accessToken: string, refreshToken: string) {
  localStorage.setItem(ACCESS_KEY, accessToken);
  localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearStoredTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
  }
}

async function rawFetch(path: string, init: RequestInit = {}, retryRefresh = true): Promise<Response> {
  const { accessToken, refreshToken } = getStoredTokens();
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });

  if (res.status === 401 && retryRefresh && refreshToken && !path.startsWith('/auth/')) {
    const refRes = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (refRes.ok) {
      const data = (await refRes.json()) as { accessToken: string; refreshToken: string };
      setStoredTokens(data.accessToken, data.refreshToken);
      return rawFetch(path, init, false);
    }
    clearStoredTokens();
  }

  return res;
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await rawFetch(path, init);
  if (!res.ok) {
    let msg = `خطای سرور (${res.status})`;
    let code: string | undefined;
    try {
      const body = (await res.json()) as { message?: string | string[]; code?: string };
      if (Array.isArray(body.message)) msg = body.message.join('، ');
      else if (typeof body.message === 'string') msg = body.message;
      code = body.code;
    } catch {
      // ignore
    }
    throw new ApiError(res.status, msg, code);
  }
  return (await res.json()) as T;
}

export const apiClient = {
  // Auth
  login: (body: { tenantSlug?: string; identifier: string; password: string; deviceId?: string }) =>
    requestJson<{ accessToken: string; refreshToken: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  logout: (refreshToken: string) =>
    requestJson<{ loggedOut: boolean }>('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    }),
  getMe: () => requestJson<AuthUser>('/auth/me'),

  // API Keys
  listApiKeys: () => requestJson<{ data: ApiKeyDto[] }>('/api-keys'),
  createApiKey: (body: { name: string; scopes?: string[] }) =>
    requestJson<ApiKeyDto>('/api-keys', { method: 'POST', body: JSON.stringify(body) }),
  revokeApiKey: (id: string) => requestJson<{ revoked: boolean }>(`/api-keys/${id}`, { method: 'DELETE' }),

  // Users
  listUsers: (role?: UserRole) =>
    requestJson<{ data: AuthUser[] }>(`/users${role ? `?role=${role}` : ''}`),
  updateUser: (id: string, body: { fullName?: string; password?: string }) =>
    requestJson<AuthUser>(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),

  // Sites & Floor Plans
  listSites: () => requestJson<{ data: SiteDto[] }>('/sites'),
  listFloorPlans: (siteId: string) =>
    requestJson<{ data: FloorPlanDto[] }>(`/sites/${siteId}/floor-plans`),
  uploadFloorPlan: (siteId: string, formData: FormData) =>
    requestJson<FloorPlanDto>(`/sites/${siteId}/floor-plans`, { method: 'POST', body: formData }),

  // Checkpoints
  listCheckpoints: (params?: { siteId?: string; floorPlanId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.siteId) qs.set('siteId', params.siteId);
    if (params?.floorPlanId) qs.set('floorPlanId', params.floorPlanId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{ data: CheckpointDto[] }>(`/checkpoints${suffix}`);
  },
  createCheckpoint: (body: Partial<CheckpointDto> & { siteId: string; code: string; title: string }) =>
    requestJson<CheckpointDto>('/checkpoints', { method: 'POST', body: JSON.stringify(body) }),
  pinCheckpointFloor: (id: string, body: { floorPlanId: string; floorX: number; floorY: number }) =>
    requestJson<CheckpointDto>(`/checkpoints/${id}/floor-pin`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  // Routes & Shifts
  listRoutes: (siteId?: string) =>
    requestJson<{ data: RouteDto[] }>(`/routes${siteId ? `?siteId=${siteId}` : ''}`),
  createRoute: (body: {
    siteId: string;
    name: string;
    isOrdered: boolean;
    estimatedDurationMinutes: number;
    checkpoints?: Array<{ checkpointId: string; sequenceOrder: number }>;
  }) => requestJson<RouteDto>('/routes', { method: 'POST', body: JSON.stringify(body) }),

  listShifts: (params?: { jalaliDate?: string; siteId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.jalaliDate) qs.set('jalaliDate', params.jalaliDate);
    if (params?.siteId) qs.set('siteId', params.siteId);
    return requestJson<{ data: ShiftDto[] }>(`/shifts${qs.toString() ? `?${qs.toString()}` : ''}`);
  },
  createShift: (body: {
    siteId: string;
    routeId: string;
    assignedGuardId?: string;
    title: string;
    jalaliDate: string;
    startsAt: string;
    endsAt: string;
    gracePeriodMinutes: number;
    expectedRounds: number;
  }) => requestJson<ShiftDto>('/shifts', { method: 'POST', body: JSON.stringify(body) }),
  getActiveShiftForGuard: () =>
    requestJson<{
      serverTimeUtc: string;
      shift: (ShiftDto & { recentLogs?: PatrolLogDto[] }) | null;
      checkpoints: CheckpointDto[];
    }>('/shifts/active-for-guard'),

  // Patrols & Compliance Reports
  syncPatrolLogs: (body: {
    deviceCurrentUptimeMs: number;
    scans: Array<{
      clientEventId: string;
      shiftId?: string;
      scanMethod: 'QR' | 'BARCODE' | 'NFC';
      scannedPayload: string;
      deviceScannedAt: string;
      deviceUptimeMs?: number;
      latitude?: number;
      longitude?: number;
      gpsAccuracyMeters?: number;
      isMockLocationDetected?: boolean;
      photoBase64?: string;
      syncedFromOffline?: boolean;
      notes?: string;
    }>;
  }) =>
    requestJson<{
      serverTimeUtc: string;
      results: Array<{
        clientEventId: string;
        patrolLogId: string | null;
        duplicate: boolean;
        status: 'accepted' | 'flagged' | 'rejected';
        fraudFlags: string[];
        error?: string;
      }>;
    }>('/patrol-logs/sync', { method: 'POST', body: JSON.stringify(body) }),

  listPatrolLogs: (params?: { siteId?: string; status?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.siteId) qs.set('siteId', params.siteId);
    if (params?.status) qs.set('status', params.status);
    if (params?.limit) qs.set('limit', String(params.limit));
    return requestJson<{ data: PatrolLogDto[]; meta: { total: number } }>(
      `/patrol-logs${qs.toString() ? `?${qs.toString()}` : ''}`,
    );
  },

  getComplianceReport: (params?: { fromJalali?: string; toJalali?: string; siteId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.fromJalali) qs.set('fromJalali', params.fromJalali);
    if (params?.toJalali) qs.set('toJalali', params.toJalali);
    if (params?.siteId) qs.set('siteId', params.siteId);
    return requestJson<ComplianceReportDto>(
      `/reports/compliance${qs.toString() ? `?${qs.toString()}` : ''}`,
    );
  },

  // Incidents & SOS
  listIncidents: () => requestJson<{ data: IncidentDto[] }>('/incidents'),
  createIncident: (body: FormData | Record<string, unknown>) =>
    requestJson<IncidentDto>('/incidents', {
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),
  triggerSos: (body: {
    clientEventId: string;
    siteId: string;
    shiftId?: string;
    latitude?: number;
    longitude?: number;
    message?: string;
  }) => requestJson<IncidentDto>('/incidents/sos', { method: 'POST', body: JSON.stringify(body) }),

  // Labels PDF
  exportLabelsPdf: async (
    checkpointIds: string[],
    format: 'a4' | 'thermal',
    thermalSize?: '50x30mm' | '80mm',
  ): Promise<Blob> => {
    const qs = new URLSearchParams({ format });
    if (thermalSize) qs.set('thermalSize', thermalSize);
    const res = await rawFetch(`/labels/export-pdf?${qs.toString()}`, {
      method: 'POST',
      body: JSON.stringify({ checkpointIds, includeQr: true, includeBarcode: true, showCuttingGuides: true }),
    });
    if (!res.ok) throw new ApiError(res.status, 'خطا در تولید فایل PDF برچسب‌ها');
    return res.blob();
  },

  // Subscriptions
  getCurrentLicense: () => requestJson<LicenseStatusDto>('/subscriptions/current'),
};
