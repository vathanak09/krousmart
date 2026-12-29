import { supabase } from '../lib/supabase';
import {
  GlobalPrintConfig,
  PrintTemplate,
  PrintTemplateSyncMeta,
  stripProxyUrlsFromSnapshot,
} from './printConfig';

export interface CloudPrintTemplate {
  id: string;
  name: string;
  docType: string;
  snapshot: Partial<GlobalPrintConfig>;
  isDefault: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface FetchCloudTemplatesResult {
  ok: boolean;
  status: number;
  missingTable: boolean;
  forbidden: boolean;
  unauthorized: boolean;
  offline: boolean;
  templates: CloudPrintTemplate[];
  serverTime: string | null;
  error?: string;
}

export interface MutateCloudTemplateResult {
  ok: boolean;
  status: number;
  missingTable: boolean;
  forbidden: boolean;
  unauthorized: boolean;
  offline: boolean;
  deleted?: boolean;
  template?: CloudPrintTemplate | null;
  serverTime?: string | null;
  error?: string;
}

export interface BulkUploadCloudTemplatesResult {
  ok: boolean;
  status: number;
  missingTable: boolean;
  forbidden: boolean;
  unauthorized: boolean;
  offline: boolean;
  templates: CloudPrintTemplate[];
  skippedIds: string[];
  serverTime?: string | null;
  error?: string;
}

export interface SetCloudDefaultResult {
  ok: boolean;
  status: number;
  missingTable: boolean;
  forbidden: boolean;
  unauthorized: boolean;
  offline: boolean;
  docType: string;
  defaultTemplateId: string | null;
  template?: CloudPrintTemplate | null;
  serverTime?: string | null;
  error?: string;
}

export interface DeleteCloudTemplateResult {
  ok: boolean;
  status: number;
  missingTable: boolean;
  forbidden: boolean;
  unauthorized: boolean;
  offline: boolean;
  deletedId: string;
  deletedAt: string | null;
  serverTime?: string | null;
  error?: string;
}

export interface MergeCloudTemplatesInput {
  localTemplates: PrintTemplate[];
  localDefaults: Record<string, string>;
  syncMeta: PrintTemplateSyncMeta;
  cloudRows: CloudPrintTemplate[];
  isFullFetch: boolean;
  serverTime: string;
}

export interface MergeCloudTemplatesOutput {
  templates: PrintTemplate[];
  defaults: Record<string, string>;
  syncMeta: PrintTemplateSyncMeta;
  removedIds: string[];
  localOnlyTemplates: PrintTemplate[];
}

const API_URL = '/api/staff/templates';
const BULK_CHUNK_SIZE = 50;

async function getAuthHeaders(includeJson = true): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  if (supabase) {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }
    } catch {
      // Fall back to staff cookie session
    }
  }
  return headers;
}

function isOfflineNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (err instanceof TypeError) return true;
  return false;
}

function toLocalPrintTemplate(row: CloudPrintTemplate): PrintTemplate {
  return {
    id: row.id,
    name: row.name,
    docType: row.docType,
    updatedAt: row.updatedAt,
    snapshot: row.snapshot && typeof row.snapshot === 'object' ? row.snapshot : {},
  };
}

function parseTimestampMs(raw?: string | null): number {
  if (!raw) return Number.NaN;
  return Date.parse(raw);
}

/**
 * Pure merge helper for Cloud Print Templates sync:
 * - Honors server tombstones (`deletedAt != null`) with zero resurrection
 * - On full fetch, removes local items previously in `syncedIds` that are absent on server
 * - Keeps local-only items not yet in `syncedIds` (unless tombstoned by server) so users can 1-click upload
 * - Last-Write-Wins by `updatedAt` (never overwrites a newer local/server record with an older one)
 * - Keeps per-docType `defaults` synced from server `isDefault` while preserving non-conflicting local-only defaults
 */
export function mergeCloudTemplatesState(
  input: MergeCloudTemplatesInput
): MergeCloudTemplatesOutput {
  const {
    localTemplates,
    localDefaults,
    syncMeta,
    cloudRows,
    isFullFetch,
    serverTime,
  } = input;

  const prevSyncedSet = new Set(syncMeta.syncedIds || []);
  const nextSyncedSet = new Set<string>(isFullFetch ? [] : syncMeta.syncedIds || []);
  const mergedMap = new Map<string, PrintTemplate>();
  const nextDefaults: Record<string, string> = {};
  const removedSet = new Set<string>();
  const tombstonedIds = new Set<string>();

  localTemplates.forEach((tpl) => {
    if (tpl && tpl.id && tpl.snapshot) {
      mergedMap.set(tpl.id, tpl);
    }
  });

  Object.entries(localDefaults || {}).forEach(([docType, id]) => {
    if (docType && docType !== 'global' && typeof id === 'string' && id.trim()) {
      nextDefaults[docType] = id;
    }
  });

  const cloudById = new Map<string, CloudPrintTemplate>();
  cloudRows.forEach((row) => {
    if (!row || !row.id) return;
    cloudById.set(row.id, row);
  });

  // Apply server rows (tombstones + LWW active updates + defaults)
  for (const row of cloudById.values()) {
    if (row.deletedAt !== null && row.deletedAt !== undefined) {
      tombstonedIds.add(row.id);
      mergedMap.delete(row.id);
      nextSyncedSet.delete(row.id);
      removedSet.add(row.id);
      Object.keys(nextDefaults).forEach((dt) => {
        if (nextDefaults[dt] === row.id) delete nextDefaults[dt];
      });
      continue;
    }

    nextSyncedSet.add(row.id);
    const localItem = mergedMap.get(row.id);
    const cloudMs = parseTimestampMs(row.updatedAt);
    const localMs = localItem ? parseTimestampMs(localItem.updatedAt) : Number.NEGATIVE_INFINITY;

    if (
      !localItem ||
      !Number.isFinite(localMs) ||
      !Number.isFinite(cloudMs) ||
      cloudMs >= localMs
    ) {
      mergedMap.set(row.id, toLocalPrintTemplate(row));
    }

    if (row.docType && row.docType !== 'global') {
      if (row.isDefault) {
        nextDefaults[row.docType] = row.id;
      } else if (nextDefaults[row.docType] === row.id) {
        delete nextDefaults[row.docType];
      }
    }
  }

  // On full fetch, prune previously synced rows that are no longer on the server
  if (isFullFetch) {
    for (const prevId of prevSyncedSet) {
      if (!cloudById.has(prevId)) {
        mergedMap.delete(prevId);
        nextSyncedSet.delete(prevId);
        removedSet.add(prevId);
        Object.keys(nextDefaults).forEach((dt) => {
          if (nextDefaults[dt] === prevId) delete nextDefaults[dt];
        });
      }
    }
  }

  // Drop defaults pointing to any template that no longer exists
  Object.keys(nextDefaults).forEach((dt) => {
    const targetId = nextDefaults[dt];
    if (!mergedMap.has(targetId)) {
      delete nextDefaults[dt];
    }
  });

  const templates = Array.from(mergedMap.values()).sort((a, b) => {
    const bMs = parseTimestampMs(b.updatedAt);
    const aMs = parseTimestampMs(a.updatedAt);
    return (Number.isFinite(bMs) ? bMs : 0) - (Number.isFinite(aMs) ? aMs : 0);
  });

  const localOnlyTemplates = templates.filter(
    (tpl) => !nextSyncedSet.has(tpl.id) && !tombstonedIds.has(tpl.id)
  );

  // Clear pendingOps that have already been satisfied or removed
  const nextPendingOps = (syncMeta.pendingOps || []).filter((op) => {
    if (op.type === 'delete') return !removedSet.has(op.id);
    if (op.type === 'upsert' || op.type === 'update') {
      return !cloudById.has(op.id);
    }
    return false;
  });

  return {
    templates,
    defaults: nextDefaults,
    syncMeta: {
      lastSyncAt: serverTime || syncMeta.lastSyncAt,
      syncedIds: Array.from(nextSyncedSet),
      pendingOps: nextPendingOps,
    },
    removedIds: Array.from(removedSet),
    localOnlyTemplates,
  };
}

export async function fetchCloudPrintTemplates(
  since?: string | null,
  signal?: AbortSignal
): Promise<FetchCloudTemplatesResult> {
  try {
    const headers = await getAuthHeaders(false);
    const qs = since ? `?since=${encodeURIComponent(since)}` : '';
    const res = await fetch(`${API_URL}${qs}`, {
      method: 'GET',
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    });
    const data = (await res.json().catch(() => null)) as
      | {
          ok?: boolean;
          missingTable?: boolean;
          templates?: CloudPrintTemplate[];
          serverTime?: string;
          error?: string;
        }
      | null;

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        missingTable: false,
        forbidden: res.status === 403,
        unauthorized: res.status === 401,
        offline: false,
        templates: [],
        serverTime: null,
        error: data?.error || `HTTP ${res.status}`,
      };
    }

    return {
      ok: Boolean(data?.ok),
      status: res.status,
      missingTable: Boolean(data?.missingTable),
      forbidden: false,
      unauthorized: false,
      offline: false,
      templates: Array.isArray(data?.templates) ? data!.templates : [],
      serverTime: typeof data?.serverTime === 'string' ? data.serverTime : new Date().toISOString(),
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      ok: false,
      status: 0,
      missingTable: false,
      forbidden: false,
      unauthorized: false,
      offline: isOfflineNetworkError(err),
      templates: [],
      serverTime: null,
      error: err instanceof Error ? err.message : 'មិនអាចភ្ជាប់ទៅ Cloud បានទេ។',
    };
  }
}

export async function upsertCloudPrintTemplate(
  tpl: PrintTemplate
): Promise<MutateCloudTemplateResult> {
  try {
    const headers = await getAuthHeaders(true);
    const res = await fetch(API_URL, {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        id: tpl.id,
        name: tpl.name,
        docType: tpl.docType,
        snapshot: stripProxyUrlsFromSnapshot(tpl.snapshot),
        clientUpdatedAt: tpl.updatedAt,
      }),
    });
    const data = (await res.json().catch(() => null)) as
      | {
          ok?: boolean;
          missingTable?: boolean;
          deleted?: boolean;
          template?: CloudPrintTemplate;
          serverTime?: string;
          error?: string;
        }
      | null;

    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        status: res.status,
        missingTable: Boolean(data?.missingTable),
        forbidden: res.status === 403,
        unauthorized: res.status === 401,
        offline: false,
        deleted: Boolean(data?.deleted),
        serverTime: data?.serverTime || null,
        error: data?.error || `HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      status: res.status,
      missingTable: false,
      forbidden: false,
      unauthorized: false,
      offline: false,
      template: data.template || null,
      serverTime: data.serverTime || null,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      missingTable: false,
      forbidden: false,
      unauthorized: false,
      offline: isOfflineNetworkError(err),
      error: err instanceof Error ? err.message : 'មិនអាចរក្សាទុកគំរូទៅ Cloud បានទេ។',
    };
  }
}

export async function bulkUploadCloudPrintTemplates(
  list: PrintTemplate[]
): Promise<BulkUploadCloudTemplatesResult> {
  if (list.length === 0) {
    return {
      ok: true,
      status: 200,
      missingTable: false,
      forbidden: false,
      unauthorized: false,
      offline: false,
      templates: [],
      skippedIds: [],
      serverTime: new Date().toISOString(),
    };
  }

  try {
    const headers = await getAuthHeaders(true);
    const saved: CloudPrintTemplate[] = [];
    const skippedIds: string[] = [];
    let lastServerTime: string | null = null;

    for (let i = 0; i < list.length; i += BULK_CHUNK_SIZE) {
      const chunk = list.slice(i, i + BULK_CHUNK_SIZE).map((tpl) => ({
        id: tpl.id,
        name: tpl.name,
        docType: tpl.docType,
        snapshot: stripProxyUrlsFromSnapshot(tpl.snapshot),
        clientUpdatedAt: tpl.updatedAt,
      }));

      const res = await fetch(API_URL, {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({
          action: 'bulk_upsert',
          templates: chunk,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            missingTable?: boolean;
            templates?: CloudPrintTemplate[];
            skippedIds?: string[];
            serverTime?: string;
            error?: string;
          }
        | null;

      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          status: res.status,
          missingTable: Boolean(data?.missingTable),
          forbidden: res.status === 403,
          unauthorized: res.status === 401,
          offline: false,
          templates: saved,
          skippedIds,
          serverTime: data?.serverTime || lastServerTime,
          error: data?.error || `HTTP ${res.status}`,
        };
      }

      if (Array.isArray(data.templates)) saved.push(...data.templates);
      if (Array.isArray(data.skippedIds)) skippedIds.push(...data.skippedIds);
      if (typeof data.serverTime === 'string') lastServerTime = data.serverTime;
    }

    return {
      ok: true,
      status: 200,
      missingTable: false,
      forbidden: false,
      unauthorized: false,
      offline: false,
      templates: saved,
      skippedIds,
      serverTime: lastServerTime || new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      missingTable: false,
      forbidden: false,
      unauthorized: false,
      offline: isOfflineNetworkError(err),
      templates: [],
      skippedIds: [],
      error: err instanceof Error ? err.message : 'មិនអាច Upload គំរូទៅ Cloud បានទេ។',
    };
  }
}

export async function updateCloudPrintTemplate(
  id: string,
  patch: { name?: string; snapshot?: Partial<GlobalPrintConfig> }
): Promise<MutateCloudTemplateResult> {
  try {
    const headers = await getAuthHeaders(true);
    const payload: Record<string, unknown> = { id };
    if (patch.name !== undefined) payload.name = patch.name;
    if (patch.snapshot !== undefined) {
      payload.snapshot = stripProxyUrlsFromSnapshot(patch.snapshot);
    }
    const res = await fetch(API_URL, {
      method: 'PATCH',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as
      | {
          ok?: boolean;
          missingTable?: boolean;
          template?: CloudPrintTemplate;
          serverTime?: string;
          error?: string;
        }
      | null;

    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        status: res.status,
        missingTable: Boolean(data?.missingTable),
        forbidden: res.status === 403,
        unauthorized: res.status === 401,
        offline: false,
        serverTime: data?.serverTime || null,
        error: data?.error || `HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      status: res.status,
      missingTable: false,
      forbidden: false,
      unauthorized: false,
      offline: false,
      template: data.template || null,
      serverTime: data.serverTime || null,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      missingTable: false,
      forbidden: false,
      unauthorized: false,
      offline: isOfflineNetworkError(err),
      error: err instanceof Error ? err.message : 'មិនអាច Update គំរូទៅ Cloud បានទេ។',
    };
  }
}

export async function setCloudDefaultTemplate(
  docType: string,
  templateId: string | null
): Promise<SetCloudDefaultResult> {
  try {
    const headers = await getAuthHeaders(true);
    const res = await fetch(API_URL, {
      method: 'PATCH',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        action: 'set_default',
        docType,
        id: templateId,
        isDefault: Boolean(templateId),
      }),
    });
    const data = (await res.json().catch(() => null)) as
      | {
          ok?: boolean;
          missingTable?: boolean;
          docType?: string;
          defaultTemplateId?: string | null;
          template?: CloudPrintTemplate | null;
          serverTime?: string;
          error?: string;
        }
      | null;

    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        status: res.status,
        missingTable: Boolean(data?.missingTable),
        forbidden: res.status === 403,
        unauthorized: res.status === 401,
        offline: false,
        docType,
        defaultTemplateId: null,
        serverTime: data?.serverTime || null,
        error: data?.error || `HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      status: res.status,
      missingTable: false,
      forbidden: false,
      unauthorized: false,
      offline: false,
      docType: data.docType || docType,
      defaultTemplateId: data.defaultTemplateId ?? null,
      template: data.template || null,
      serverTime: data.serverTime || null,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      missingTable: false,
      forbidden: false,
      unauthorized: false,
      offline: isOfflineNetworkError(err),
      docType,
      defaultTemplateId: null,
      error: err instanceof Error ? err.message : 'មិនអាចកំណត់ Default លើ Cloud បានទេ។',
    };
  }
}

export async function deleteCloudPrintTemplate(id: string): Promise<DeleteCloudTemplateResult> {
  try {
    const headers = await getAuthHeaders(false);
    const res = await fetch(`${API_URL}?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
      credentials: 'same-origin',
    });
    const data = (await res.json().catch(() => null)) as
      | {
          ok?: boolean;
          missingTable?: boolean;
          deletedId?: string;
          deletedAt?: string | null;
          serverTime?: string;
          error?: string;
        }
      | null;

    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        status: res.status,
        missingTable: Boolean(data?.missingTable),
        forbidden: res.status === 403,
        unauthorized: res.status === 401,
        offline: false,
        deletedId: id,
        deletedAt: null,
        serverTime: data?.serverTime || null,
        error: data?.error || `HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      status: res.status,
      missingTable: false,
      forbidden: false,
      unauthorized: false,
      offline: false,
      deletedId: data.deletedId || id,
      deletedAt: data.deletedAt ?? null,
      serverTime: data.serverTime || null,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      missingTable: false,
      forbidden: false,
      unauthorized: false,
      offline: isOfflineNetworkError(err),
      deletedId: id,
      deletedAt: null,
      error: err instanceof Error ? err.message : 'មិនអាចលុបគំរូពី Cloud បានទេ។',
    };
  }
}
