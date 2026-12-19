import type { MatchSession } from '../types'

const DB_NAME = 'badminton-shot-analysis'
const STORE = 'sessions'
const LAST_KEY = 'badminton-last-session-id'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'))
  })
}

export async function saveSession(session: MatchSession): Promise<void> {
  const db = await openDb()
  await txDone(db, 'readwrite', (store) => store.put(session))
  localStorage.setItem(LAST_KEY, session.id)
  localStorage.setItem(`badminton-session-meta-${session.id}`, JSON.stringify({
    id: session.id,
    name: session.name,
    format: session.format,
    createdAt: session.createdAt,
    shots: session.shots.length,
  }))
}

export async function loadSession(id: string): Promise<MatchSession | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).get(id)
    req.onsuccess = () => resolve((req.result as MatchSession | undefined) ?? null)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'))
  })
}

export async function listSessions(): Promise<Array<Pick<MatchSession, 'id' | 'name' | 'format' | 'createdAt'>>> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).getAll()
    req.onsuccess = () => {
      const rows = (req.result as MatchSession[]).map((s) => ({
        id: s.id,
        name: s.name,
        format: s.format,
        createdAt: s.createdAt,
      }))
      rows.sort((a, b) => b.createdAt - a.createdAt)
      resolve(rows)
    }
    req.onerror = () => reject(req.error ?? new Error('IndexedDB list failed'))
  })
}

export async function deleteSession(id: string): Promise<void> {
  const db = await openDb()
  await txDone(db, 'readwrite', (store) => store.delete(id))
  localStorage.removeItem(`badminton-session-meta-${id}`)
  if (localStorage.getItem(LAST_KEY) === id) localStorage.removeItem(LAST_KEY)
}

export function lastSessionId(): string | null {
  return localStorage.getItem(LAST_KEY)
}

function txDone(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    run(tx.objectStore(STORE))
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
  })
}
