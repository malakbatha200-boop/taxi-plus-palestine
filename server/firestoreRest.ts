import fs from 'node:fs';
import path from 'node:path';

export interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket: string;
  messagingSenderId: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
export const firebaseConfig: FirebaseAppletConfig = JSON.parse(
  fs.readFileSync(configPath, 'utf-8')
);

const PROJECT_ID = firebaseConfig.projectId;
const DATABASE_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const BASE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents`;
const DOC_PREFIX = `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents`;

export type FirestorePrimitive = string | number | boolean | null | Date | FirestorePrimitive[] | { [key: string]: FirestorePrimitive };

export interface FirestoreRawValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreRawValue[] };
  mapValue?: { fields?: Record<string, FirestoreRawValue> };
}

export interface FirestoreRawDoc {
  name: string;
  fields?: Record<string, FirestoreRawValue>;
  createTime?: string;
  updateTime?: string;
}

export class FirestoreRestError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function docPath(collectionPath: string): string {
  return `${DOC_PREFIX}/${collectionPath}`;
}

export function toFirestoreValue(val: unknown): FirestoreRawValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (val instanceof Date) {
    return { timestampValue: val.toISOString() };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => toFirestoreValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreRawValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function toFirestoreFields(obj: Record<string, unknown>): Record<string, FirestoreRawValue> {
  const fields: Record<string, FirestoreRawValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}

export function fromFirestoreValue(val: FirestoreRawValue | undefined): unknown {
  if (!val) return null;
  if ('nullValue' in val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((v) => fromFirestoreValue(v));
  }
  if ('mapValue' in val) {
    return fromFirestoreFields(val.mapValue?.fields || {});
  }
  return null;
}

export function fromFirestoreFields(fields: Record<string, FirestoreRawValue> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

export function unwrapDoc<T = Record<string, unknown>>(doc: FirestoreRawDoc): T & { _updateTime?: string; _docId: string } {
  const segments = doc.name.split('/');
  const _docId = segments[segments.length - 1];
  return {
    ...(fromFirestoreFields(doc.fields || {}) as T),
    _updateTime: doc.updateTime,
    _docId,
  };
}

async function parseError(res: Response): Promise<FirestoreRestError> {
  let payload: any = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  const msg = payload?.error?.message || res.statusText || 'Firestore REST error';
  const code = payload?.error?.status;
  return new FirestoreRestError(msg, res.status, code);
}

export async function getFirestoreDoc<T = Record<string, unknown>>(
  collectionPath: string,
  idToken?: string
): Promise<(T & { _updateTime?: string; _docId: string }) | null> {
  const headers: Record<string, string> = {};
  if (idToken) headers.Authorization = `Bearer ${idToken}`;
  const res = await fetch(`${BASE_URL}/${collectionPath}`, { headers });
  if (res.status === 404) return null;
  if (!res.ok) throw await parseError(res);
  const raw = (await res.json()) as FirestoreRawDoc;
  return unwrapDoc<T>(raw);
}

export interface StructuredQueryOptions {
  collectionId: string;
  where?: {
    field: string;
    op: 'EQUAL' | 'NOT_EQUAL' | 'LESS_THAN' | 'LESS_THAN_OR_EQUAL' | 'GREATER_THAN' | 'GREATER_THAN_OR_EQUAL' | 'IN';
    value: unknown;
  }[];
  orderBy?: { field: string; direction: 'ASCENDING' | 'DESCENDING' }[];
  limit?: number;
  offset?: number;
}

export async function runFirestoreQuery<T = Record<string, unknown>>(
  opts: StructuredQueryOptions,
  idToken?: string
): Promise<(T & { _updateTime?: string; _docId: string })[]> {
  const structuredQuery: any = {
    from: [{ collectionId: opts.collectionId }],
  };

  if (opts.where && opts.where.length > 0) {
    const filters = opts.where.map((w) => ({
      fieldFilter: {
        field: { fieldPath: w.field },
        op: w.op,
        value: toFirestoreValue(w.value),
      },
    }));
    structuredQuery.where =
      filters.length === 1
        ? filters[0]
        : {
            compositeFilter: {
              op: 'AND',
              filters,
            },
          };
  }

  if (opts.orderBy && opts.orderBy.length > 0) {
    structuredQuery.orderBy = opts.orderBy.map((o) => ({
      field: { fieldPath: o.field },
      direction: o.direction,
    }));
  }

  if (typeof opts.limit === 'number') {
    structuredQuery.limit = opts.limit;
  }
  if (typeof opts.offset === 'number' && opts.offset > 0) {
    structuredQuery.offset = opts.offset;
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idToken) headers.Authorization = `Bearer ${idToken}`;

  const res = await fetch(`${BASE_URL}:runQuery`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ structuredQuery }),
  });

  if (!res.ok) throw await parseError(res);
  const rows = (await res.json()) as Array<{ document?: FirestoreRawDoc }>;
  const results: (T & { _updateTime?: string; _docId: string })[] = [];
  for (const row of rows) {
    if (row.document) {
      results.push(unwrapDoc<T>(row.document));
    }
  }
  return results;
}

export interface CommitWrite {
  collectionPath: string;
  fields?: Record<string, unknown>;
  updateMask?: string[];
  serverTimestamps?: ('createdAt' | 'updatedAt' | 'locationUpdatedAt' | 'driverLocationUpdatedAt')[];
  precondition?: { exists?: boolean; updateTime?: string };
  deleteDoc?: boolean;
}

export async function commitFirestoreWrites(writes: CommitWrite[], idToken: string): Promise<void> {
  const formattedWrites = writes.map((w) => {
    const name = docPath(w.collectionPath);
    if (w.deleteDoc) {
      return {
        delete: name,
        ...(w.precondition ? { currentDocument: w.precondition } : {}),
      };
    }

    const writeObj: any = {
      update: {
        name,
        fields: toFirestoreFields(w.fields || {}),
      },
    };

    if (w.updateMask && w.updateMask.length > 0) {
      writeObj.updateMask = { fieldPaths: w.updateMask };
    }

    if (w.serverTimestamps && w.serverTimestamps.length > 0) {
      writeObj.updateTransforms = w.serverTimestamps.map((fieldPath) => ({
        fieldPath,
        setToServerValue: 'REQUEST_TIME',
      }));
    }

    if (w.precondition) {
      writeObj.currentDocument = w.precondition;
    }

    return writeObj;
  });

  const res = await fetch(`${BASE_URL}:commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes: formattedWrites }),
  });

  if (!res.ok) throw await parseError(res);
}
