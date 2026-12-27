import Dexie, { type Table } from 'dexie';

export interface OfflinePatrolScan {
  id?: number;
  clientEventId: string;
  shiftId?: string;
  scanMethod: 'QR' | 'BARCODE' | 'NFC';
  scannedPayload: string;
  deviceScannedAt: string;
  deviceUptimeMs: number;
  latitude?: number;
  longitude?: number;
  gpsAccuracyMeters?: number;
  isMockLocationDetected: boolean;
  photoBase64?: string;
  notes?: string;
  syncStatus: 'PENDING' | 'SYNCED' | 'REJECTED';
  retryCount: number;
  lastError?: string;
}

export interface OfflineIncidentReport {
  id?: number;
  clientEventId: string;
  siteId: string;
  shiftId?: string;
  checkpointId?: string;
  incidentType: 'SECURITY' | 'SAFETY' | 'MAINTENANCE' | 'SOS_PANIC' | 'OTHER';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  title: string;
  description?: string;
  latitude?: number;
  longitude?: number;
  reportedAt: string;
  syncStatus: 'PENDING' | 'SYNCED';
}

export class PartoGuardOfflineDb extends Dexie {
  patrolQueue!: Table<OfflinePatrolScan, number>;
  incidentQueue!: Table<OfflineIncidentReport, number>;

  constructor() {
    super('PartoGuardOfflineDB');
    this.version(1).stores({
      patrolQueue: '++id, &clientEventId, syncStatus, deviceScannedAt',
      incidentQueue: '++id, &clientEventId, syncStatus, reportedAt',
    });
  }
}

export const offlineDb = new PartoGuardOfflineDb();
