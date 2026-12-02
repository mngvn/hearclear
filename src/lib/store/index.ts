import { createIndexedDbStore } from './indexeddb';
import { createMemoryStore } from './memory';
import type { Store } from './types';

let store: Store | null = null;

/** The app's persistent store (IndexedDB on web, in-memory elsewhere for now). */
export function getStore(): Store {
  if (!store) store = typeof indexedDB !== 'undefined' ? createIndexedDbStore() : createMemoryStore();
  return store;
}

export * from './types';
