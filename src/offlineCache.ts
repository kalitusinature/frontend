const DATABASE_NAME = 'kalitusi-staff-offline'
const DATABASE_VERSION = 1
const MAX_CACHE_AGE_MS = 24 * 60 * 60 * 1000
const MAX_ENTRY_BYTES = 1_000_000
const MAX_ENTRIES_PER_USER = 120
const MAX_BYTES_PER_USER = 12_000_000

interface CachedResponse {
  id: string
  owner: string
  path: string
  iv: ArrayBuffer
  ciphertext: ArrayBuffer
  byteLength: number
  lastSyncedAt: number
  expiresAt: number
}

interface StoredEncryptionKey {
  owner: string
  key: CryptoKey
}

export interface OfflineCacheInfo {
  hasData: boolean
  lastSyncedAt: number | null
}

export interface OfflineStatus {
  activeSyncs: number
  online: boolean
}

type OfflineStatusListener = (status: OfflineStatus) => void

let databasePromise: Promise<IDBDatabase> | null = null
let activeSyncs = 0
let networkAvailable = typeof navigator === 'undefined' || navigator.onLine
const listeners = new Set<OfflineStatusListener>()

function notifyStatus() {
  const status = { activeSyncs, online: networkAvailable }
  listeners.forEach((listener) => listener(status))
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this browser.'))
  }
  if (databasePromise) return databasePromise

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      const responses = database.createObjectStore('responses', { keyPath: 'id' })
      responses.createIndex('owner', 'owner', { unique: false })
      const keys = database.createObjectStore('keys', { keyPath: 'owner' })
      keys.createIndex('owner', 'owner', { unique: true })
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close()
        databasePromise = null
      }
      resolve(request.result)
    }
    request.onerror = () => {
      databasePromise = null
      reject(request.error ?? new Error('Could not open the offline cache.'))
    }
    request.onblocked = () => {
      reject(new Error('Offline cache upgrade is blocked by another open tab.'))
    }
  })
  return databasePromise
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Offline cache request failed.'))
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('Offline cache transaction failed.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('Offline cache transaction was aborted.'))
  })
}

async function ownerId(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function encryptionKey(
  database: IDBDatabase,
  owner: string,
): Promise<CryptoKey> {
  const readTransaction = database.transaction('keys', 'readonly')
  const stored = await requestResult(
    readTransaction.objectStore('keys').get(owner) as IDBRequest<StoredEncryptionKey | undefined>,
  )
  await transactionDone(readTransaction)
  if (stored) return stored.key

  const generated = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  const writeTransaction = database.transaction('keys', 'readwrite')
  const store = writeTransaction.objectStore('keys')
  const existing = await requestResult(
    store.get(owner) as IDBRequest<StoredEncryptionKey | undefined>,
  )
  if (existing) {
    await transactionDone(writeTransaction)
    return existing.key
  }
  store.put({ owner, key: generated } satisfies StoredEncryptionKey)
  await transactionDone(writeTransaction)
  return generated
}

async function pruneOwnerCache(database: IDBDatabase, owner: string) {
  const readTransaction = database.transaction('responses', 'readonly')
  const records = await requestResult(
    readTransaction.objectStore('responses').index('owner').getAll(owner) as IDBRequest<CachedResponse[]>,
  )
  await transactionDone(readTransaction)

  records.sort((left, right) => left.lastSyncedAt - right.lastSyncedAt)
  let totalBytes = records.reduce((total, record) => total + record.byteLength, 0)
  let removeCount = 0
  while (
    records.length - removeCount > MAX_ENTRIES_PER_USER
    || totalBytes > MAX_BYTES_PER_USER
  ) {
    totalBytes -= records[removeCount].byteLength
    removeCount += 1
  }
  if (!removeCount) return

  const writeTransaction = database.transaction('responses', 'readwrite')
  const store = writeTransaction.objectStore('responses')
  records.slice(0, removeCount).forEach(({ id }) => store.delete(id))
  await transactionDone(writeTransaction)
}

export function beginOfflineSync() {
  activeSyncs += 1
  notifyStatus()
}

export function endOfflineSync() {
  activeSyncs = Math.max(0, activeSyncs - 1)
  notifyStatus()
}

export function setNetworkAvailable(online: boolean) {
  networkAvailable = online
  notifyStatus()
}

export function subscribeToOfflineStatus(listener: OfflineStatusListener) {
  listeners.add(listener)
  listener({ activeSyncs, online: networkAvailable })
  return () => listeners.delete(listener)
}

export async function storeOfflineResponse(
  token: string,
  path: string,
  value: unknown,
): Promise<void> {
  const serialized = JSON.stringify(value)
  const plaintext = new TextEncoder().encode(serialized)
  if (plaintext.byteLength > MAX_ENTRY_BYTES) {
    throw new Error('Response exceeds the offline cache entry size limit.')
  }

  const owner = await ownerId(token)
  const database = await openDatabase()
  const key = await encryptionKey(database, owner)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  const now = Date.now()
  const record: CachedResponse = {
    id: `${owner}:${path}`,
    owner,
    path,
    iv: iv.buffer,
    ciphertext,
    byteLength: plaintext.byteLength,
    lastSyncedAt: now,
    expiresAt: now + MAX_CACHE_AGE_MS,
  }

  const transaction = database.transaction('responses', 'readwrite')
  transaction.objectStore('responses').put(record)
  await transactionDone(transaction)
  await pruneOwnerCache(database, owner)
  notifyStatus()
}

export async function readOfflineResponse<T>(
  token: string,
  path: string,
): Promise<{ value: T; lastSyncedAt: number } | null> {
  const owner = await ownerId(token)
  const database = await openDatabase()
  const transaction = database.transaction('responses', 'readonly')
  const record = await requestResult(
    transaction.objectStore('responses').get(`${owner}:${path}`) as IDBRequest<CachedResponse | undefined>,
  )
  await transactionDone(transaction)
  if (!record) return null

  if (record.expiresAt <= Date.now()) {
    const deleteTransaction = database.transaction('responses', 'readwrite')
    deleteTransaction.objectStore('responses').delete(record.id)
    await transactionDone(deleteTransaction)
    notifyStatus()
    return null
  }

  const key = await encryptionKey(database, owner)
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: record.iv },
    key,
    record.ciphertext,
  )
  return {
    value: JSON.parse(new TextDecoder().decode(plaintext)) as T,
    lastSyncedAt: record.lastSyncedAt,
  }
}

export async function clearOfflineResponses(
  token: string,
  pathPrefix: string,
): Promise<void> {
  const owner = await ownerId(token)
  const database = await openDatabase()
  const readTransaction = database.transaction('responses', 'readonly')
  const records = await requestResult(
    readTransaction.objectStore('responses').index('owner').getAll(owner) as IDBRequest<CachedResponse[]>,
  )
  await transactionDone(readTransaction)

  const matchingIds = records
    .filter((record) => record.path.startsWith(pathPrefix))
    .map((record) => record.id)
  if (!matchingIds.length) return

  const writeTransaction = database.transaction('responses', 'readwrite')
  const store = writeTransaction.objectStore('responses')
  matchingIds.forEach((id) => store.delete(id))
  await transactionDone(writeTransaction)
  notifyStatus()
}

export async function getOfflineCacheInfo(token: string): Promise<OfflineCacheInfo> {
  const owner = await ownerId(token)
  const database = await openDatabase()
  const transaction = database.transaction('responses', 'readonly')
  const records = await requestResult(
    transaction.objectStore('responses').index('owner').getAll(owner) as IDBRequest<CachedResponse[]>,
  )
  await transactionDone(transaction)
  const freshRecords = records.filter((record) => record.expiresAt > Date.now())
  return {
    hasData: freshRecords.length > 0,
    lastSyncedAt: freshRecords.reduce<number | null>(
      (latest, record) => Math.max(latest ?? 0, record.lastSyncedAt),
      null,
    ),
  }
}

export async function clearOfflineCache(token: string): Promise<void> {
  const owner = await ownerId(token)
  const database = await openDatabase()
  const transaction = database.transaction(['responses', 'keys'], 'readwrite')
  const responseStore = transaction.objectStore('responses')
  const records = await requestResult(
    responseStore.index('owner').getAllKeys(owner) as IDBRequest<IDBValidKey[]>,
  )
  records.forEach((key) => responseStore.delete(key))
  transaction.objectStore('keys').delete(owner)
  await transactionDone(transaction)
  notifyStatus()
}
