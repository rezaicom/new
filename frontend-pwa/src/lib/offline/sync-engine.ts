import { offlineDb } from './patrol-db';
import { apiClient } from '../api/client';
import { getPartoBridge } from '../bridge/parto-native-bridge';

export interface SyncRunSummary {
  syncedPatrols: number;
  rejectedPatrols: number;
  syncedIncidents: number;
  remainingPending: number;
}

/**
 * Flushes all PENDING offline patrol scans and incidents from Dexie IndexedDB
 * to the Phase 3 backend idempotent endpoints.
 */
export async function flushOfflineQueues(): Promise<SyncRunSummary> {
  let syncedPatrols = 0;
  let rejectedPatrols = 0;
  let syncedIncidents = 0;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const remainingPending = await countPendingOfflineItems();
    return { syncedPatrols, rejectedPatrols, syncedIncidents, remainingPending };
  }

  const pendingScans = await offlineDb.patrolQueue
    .where('syncStatus')
    .equals('PENDING')
    .toArray();

  if (pendingScans.length > 0) {
    const telemetry = await getPartoBridge().getTelemetry();
    const res = await apiClient.syncPatrolLogs({
      deviceCurrentUptimeMs: telemetry.deviceUptimeMs,
      scans: pendingScans.map((s) => ({
        clientEventId: s.clientEventId,
        shiftId: s.shiftId,
        scanMethod: s.scanMethod,
        scannedPayload: s.scannedPayload,
        deviceScannedAt: s.deviceScannedAt,
        deviceUptimeMs: s.deviceUptimeMs,
        latitude: s.latitude,
        longitude: s.longitude,
        gpsAccuracyMeters: s.gpsAccuracyMeters,
        isMockLocationDetected: s.isMockLocationDetected,
        photoBase64: s.photoBase64,
        syncedFromOffline: true,
        notes: s.notes,
      })),
    });

    for (const item of res.results) {
      const local = pendingScans.find((s) => s.clientEventId === item.clientEventId);
      if (!local?.id) continue;
      if (item.status === 'rejected') {
        rejectedPatrols++;
        await offlineDb.patrolQueue.update(local.id, {
          syncStatus: 'REJECTED',
          lastError: item.fraudFlags.join(', ') || item.error,
        });
      } else {
        syncedPatrols++;
        await offlineDb.patrolQueue.update(local.id, { syncStatus: 'SYNCED' });
      }
    }
  }

  const pendingIncidents = await offlineDb.incidentQueue
    .where('syncStatus')
    .equals('PENDING')
    .toArray();

  for (const inc of pendingIncidents) {
    try {
      await apiClient.createIncident({
        clientEventId: inc.clientEventId,
        siteId: inc.siteId,
        shiftId: inc.shiftId,
        checkpointId: inc.checkpointId,
        incidentType: inc.incidentType,
        severity: inc.severity,
        title: inc.title,
        description: inc.description,
        latitude: inc.latitude,
        longitude: inc.longitude,
        reportedAt: inc.reportedAt,
      });
      if (inc.id) {
        await offlineDb.incidentQueue.update(inc.id, { syncStatus: 'SYNCED' });
      }
      syncedIncidents++;
    } catch {
      // keep pending for next retry
    }
  }

  const remainingPending = await countPendingOfflineItems();
  return { syncedPatrols, rejectedPatrols, syncedIncidents, remainingPending };
}

export async function countPendingOfflineItems(): Promise<number> {
  const [p, i] = await Promise.all([
    offlineDb.patrolQueue.where('syncStatus').equals('PENDING').count(),
    offlineDb.incidentQueue.where('syncStatus').equals('PENDING').count(),
  ]);
  return p + i;
}
