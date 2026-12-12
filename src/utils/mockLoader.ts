import type { mockDb as MockDbType } from '../mock/db';

const GLOBAL_MOCK_DB_KEY = '__INBOX_MOCK_DB__';
let inflightLoad: Promise<typeof MockDbType> | null = null;

export function getLoadedMockDb(): typeof MockDbType | null {
  return ((globalThis as Record<string, unknown>)[GLOBAL_MOCK_DB_KEY] as typeof MockDbType | undefined) || null;
}

export async function loadMockDb(): Promise<typeof MockDbType> {
  const existing = getLoadedMockDb();
  if (existing) return existing;
  if (!inflightLoad) {
    inflightLoad = import('../mock/db')
      .then((mod) => {
        (globalThis as Record<string, unknown>)[GLOBAL_MOCK_DB_KEY] = mod.mockDb;
        return mod.mockDb;
      })
      .finally(() => {
        inflightLoad = null;
      });
  }
  return inflightLoad;
}
