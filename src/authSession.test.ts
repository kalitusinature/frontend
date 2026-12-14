import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  readStoredStaffSession,
  saveStaffSession,
} from './authSession'

const SESSION_DURATION_MS = 90 * 24 * 60 * 60 * 1000

function createStorage() {
  const entries = new Map<string, string>()
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  }
}

describe('persistent staff session', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    vi.stubGlobal('window', {
      localStorage: createStorage(),
      sessionStorage: createStorage(),
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('keeps the session through browser restarts until its 90-day expiry', () => {
    saveStaffSession('staff-token', 'staff-user')

    vi.advanceTimersByTime(SESSION_DURATION_MS - 1)
    expect(readStoredStaffSession()).toEqual({
      token: 'staff-token',
      username: 'staff-user',
    })

    vi.advanceTimersByTime(1)
    expect(readStoredStaffSession()).toEqual({ token: '', username: '' })
  })

  it('migrates an existing tab session into persistent storage', () => {
    window.sessionStorage.setItem('kalitusi-admin-token', 'legacy-token')
    window.sessionStorage.setItem('kalitusi-admin-user', 'staff-user')

    expect(readStoredStaffSession()).toEqual({
      token: 'legacy-token',
      username: 'staff-user',
    })
    expect(window.localStorage.getItem('kalitusi-admin-token')).toBe('legacy-token')
    expect(window.sessionStorage.getItem('kalitusi-admin-token')).toBeNull()
  })
})
