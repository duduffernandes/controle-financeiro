import { PREFS_KEY } from './prefs'
import { navMemory } from './navMemory'

/** Apaga tudo que o app guardou no aparelho, exceto preferências visuais. */
export async function clearLocalData(): Promise<void> {
  navMemory.clear()
  const keep = localStorage.getItem(PREFS_KEY)
  localStorage.clear()
  sessionStorage.clear()
  if (keep !== null) localStorage.setItem(PREFS_KEY, keep)
  if ('indexedDB' in window && typeof indexedDB.databases === 'function') {
    const dbs = await indexedDB.databases()
    await Promise.all(dbs.map((db) => (db.name ? indexedDB.deleteDatabase(db.name) : null)))
  }
}
