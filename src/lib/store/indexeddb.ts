// IndexedDB-backed Store for the web (docs/DECISIONS.md D6).
import { zeroCost } from '../../../shared/cost';
import { emptyProgress, type Progress } from '../../../shared/progress';
import { DEFAULT_SETTINGS, type SessionRecord, type Settings, type Store, type TurnRecord, type UsageRecord } from './types';

const DB_NAME = 'hearclear';
const VERSION = 1;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('turns')) {
        db.createObjectStore('turns', { keyPath: 'id' }).createIndex('sessionId', 'sessionId');
      }
      if (!db.objectStoreNames.contains('usage')) db.createObjectStore('usage', { keyPath: 'day' });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export function createIndexedDbStore(): Store {
  const dbp = open();
  const tx = async (store: string, mode: IDBTransactionMode = 'readonly') =>
    (await dbp).transaction(store, mode).objectStore(store);

  return {
    async getSettings() {
      const s = (await req((await tx('kv')).get('settings'))) as Partial<Settings> | undefined;
      return { ...DEFAULT_SETTINGS, ...s, accents: { ...DEFAULT_SETTINGS.accents, ...s?.accents } };
    },
    async saveSettings(s) {
      await req((await tx('kv', 'readwrite')).put(s, 'settings'));
    },
    async getProgress() {
      return ((await req((await tx('kv')).get('progress'))) as Progress | undefined) ?? emptyProgress();
    },
    async saveProgress(p) {
      await req((await tx('kv', 'readwrite')).put(p, 'progress'));
    },
    async saveSession(s) {
      await req((await tx('sessions', 'readwrite')).put(s));
    },
    async getSession(id) {
      return (await req((await tx('sessions')).get(id))) as SessionRecord | undefined;
    },
    async listSessions() {
      const all = (await req((await tx('sessions')).getAll())) as SessionRecord[];
      return all.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    },
    async deleteSession(id) {
      await req((await tx('sessions', 'readwrite')).delete(id));
      const turns = await tx('turns', 'readwrite');
      const keys = await req(turns.index('sessionId').getAllKeys(id));
      for (const k of keys) await req(turns.delete(k));
    },
    async saveTurn(t) {
      await req((await tx('turns', 'readwrite')).put(t));
    },
    async listTurns(sessionId) {
      const all = (await req((await tx('turns')).index('sessionId').getAll(sessionId))) as TurnRecord[];
      return all.sort((a, b) => a.idx - b.idx);
    },
    async listAllTurns() {
      return (await req((await tx('turns')).getAll())) as TurnRecord[];
    },
    async getUsage(day) {
      return ((await req((await tx('usage')).get(day))) as UsageRecord | undefined) ?? { day, cost: zeroCost() };
    },
    async saveUsage(u) {
      await req((await tx('usage', 'readwrite')).put(u));
    },
    async listUsage() {
      const all = (await req((await tx('usage')).getAll())) as UsageRecord[];
      return all.sort((a, b) => b.day.localeCompare(a.day));
    },
  };
}
