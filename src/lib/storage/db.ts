import type { AgentSkill, Workspace } from '$lib/types/domain';

const DB_NAME = 'ts-playground-db';
const DB_VERSION = 1;
const STORE_WORKSPACES = 'workspaces';
const STORE_SKILLS = 'skills';

const memoryWorkspaces = new Map<string, Workspace>();
const memorySkills = new Map<string, AgentSkill>();

let dbPromise: Promise<IDBDatabase | null> | null = null;
let fallbackWarned = false;

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_WORKSPACES)) {
            db.createObjectStore(STORE_WORKSPACES, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(STORE_SKILLS)) {
            db.createObjectStore(STORE_SKILLS, { keyPath: 'id' });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

export function isUsingMemoryFallback(): boolean {
  return fallbackWarned;
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
  fallback: () => T,
): Promise<T> {
  const db = await openDatabase();
  if (!db) {
    fallbackWarned = true;
    return fallback();
  }
  return new Promise<T>((resolve) => {
    try {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = fn(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        fallbackWarned = true;
        resolve(fallback());
      };
    } catch {
      fallbackWarned = true;
      resolve(fallback());
    }
  });
}

export async function listStoredWorkspaces(): Promise<Workspace[]> {
  const all = await withStore<Workspace[]>(
    STORE_WORKSPACES,
    'readonly',
    (store) => store.getAll() as IDBRequest<Workspace[]>,
    () => Array.from(memoryWorkspaces.values()),
  );
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getStoredWorkspace(id: string): Promise<Workspace | undefined> {
  return withStore<Workspace | undefined>(
    STORE_WORKSPACES,
    'readonly',
    (store) => store.get(id) as IDBRequest<Workspace | undefined>,
    () => memoryWorkspaces.get(id),
  );
}

function plainClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function putStoredWorkspace(workspace: Workspace): Promise<void> {
  const clone = plainClone(workspace);
  memoryWorkspaces.set(clone.id, clone);
  await withStore<IDBValidKey>(
    STORE_WORKSPACES,
    'readwrite',
    (store) => store.put(clone),
    () => clone.id,
  );
}

export async function deleteStoredWorkspace(id: string): Promise<void> {
  memoryWorkspaces.delete(id);
  await withStore<undefined>(
    STORE_WORKSPACES,
    'readwrite',
    (store) => store.delete(id),
    () => undefined,
  );
}

export async function listStoredSkills(): Promise<AgentSkill[]> {
  return withStore<AgentSkill[]>(
    STORE_SKILLS,
    'readonly',
    (store) => store.getAll() as IDBRequest<AgentSkill[]>,
    () => Array.from(memorySkills.values()),
  );
}

export async function putStoredSkill(skill: AgentSkill): Promise<void> {
  const clone = plainClone(skill);
  memorySkills.set(clone.id, clone);
  await withStore<IDBValidKey>(
    STORE_SKILLS,
    'readwrite',
    (store) => store.put(clone),
    () => clone.id,
  );
}

export async function deleteStoredSkill(id: string): Promise<void> {
  memorySkills.delete(id);
  await withStore<undefined>(
    STORE_SKILLS,
    'readwrite',
    (store) => store.delete(id),
    () => undefined,
  );
}
