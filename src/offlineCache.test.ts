import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearOfflineCache,
  clearOfflineResponses,
  getOfflineCacheInfo,
  readOfflineResponse,
  storeOfflineResponse,
} from './offlineCache'

let tokenId = 0

function nextToken() {
  tokenId += 1
  return `offline-cache-test-token-${tokenId}`
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('encrypted offline response cache', () => {
  it('replaces older data for the same user and endpoint', async () => {
    vi.stubGlobal('crypto', globalThis.crypto)
    const token = nextToken()
    const path = '/dashboard/'
    const originalSync = Date.now()

    await storeOfflineResponse(token, path, { total: 4 })
    vi.setSystemTime(originalSync + 1000)
    await storeOfflineResponse(token, path, { total: 7 })

    await expect(readOfflineResponse(token, path)).resolves.toEqual({
      value: { total: 7 },
      lastSyncedAt: originalSync + 1000,
    })
  })

  it('keeps responses isolated by token and clears only that token on logout', async () => {
    vi.stubGlobal('crypto', globalThis.crypto)
    const firstToken = nextToken()
    const secondToken = nextToken()
    const path = '/staff/account/'

    await storeOfflineResponse(firstToken, path, { username: 'first' })
    await storeOfflineResponse(secondToken, path, { username: 'second' })
    await clearOfflineCache(firstToken)

    await expect(readOfflineResponse(firstToken, path)).resolves.toBeNull()
    await expect(readOfflineResponse(secondToken, path)).resolves.toMatchObject({
      value: { username: 'second' },
    })
  })

  it('invalidates only cached endpoints matching the requested prefix', async () => {
    vi.stubGlobal('crypto', globalThis.crypto)
    const token = nextToken()
    await storeOfflineResponse(token, '/staff/products/', [{ id: 1 }])
    await storeOfflineResponse(token, '/staff/products/?category=4', [{ id: 2 }])
    await storeOfflineResponse(token, '/staff/categories/', [{ id: 3 }])

    await clearOfflineResponses(token, '/staff/products/')

    await expect(readOfflineResponse(token, '/staff/products/')).resolves.toBeNull()
    await expect(readOfflineResponse(token, '/staff/products/?category=4')).resolves.toBeNull()
    await expect(readOfflineResponse(token, '/staff/categories/')).resolves.toMatchObject({
      value: [{ id: 3 }],
    })
  })

  it('expires cached data after 24 hours', async () => {
    vi.stubGlobal('crypto', globalThis.crypto)
    vi.useFakeTimers({ toFake: ['Date'] })
    const token = nextToken()
    const path = '/finance/overview/'
    const syncedAt = Date.now()

    await storeOfflineResponse(token, path, { balance: 100 })
    vi.setSystemTime(syncedAt + 24 * 60 * 60 * 1000 + 1)

    await expect(readOfflineResponse(token, path)).resolves.toBeNull()
    await expect(getOfflineCacheInfo(token)).resolves.toEqual({
      hasData: false,
      lastSyncedAt: null,
    })
  })
})
