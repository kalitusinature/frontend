import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fetchAndroidRelease,
  hasAndroidUpdate,
  isAndroidUpdateMandatory,
  type AndroidReleaseInfo,
  type AndroidVersionInfo,
} from './androidUpdates'

afterEach(() => {
  vi.unstubAllGlobals()
})

const installed: AndroidVersionInfo = {
  versionName: '1.0.4',
  versionCode: 5,
}

const release: AndroidReleaseInfo = {
  enabled: true,
  versionName: '1.0.5',
  versionCode: 6,
  releaseNotes: 'Stability improvements.',
  releaseDate: '2026-12-08',
  mandatory: false,
  minimumSupportedVersionCode: 4,
  apkSizeBytes: 1200,
}

describe('Android update version checks', () => {
  it('only offers a higher enabled versionCode', () => {
    expect(hasAndroidUpdate(installed, release)).toBe(true)
    expect(hasAndroidUpdate(installed, { ...release, versionCode: 5 })).toBe(false)
    expect(hasAndroidUpdate(installed, { ...release, versionCode: 4 })).toBe(false)
    expect(hasAndroidUpdate(installed, { ...release, enabled: false })).toBe(false)
  })

  it('requires an update when the installed build is below the minimum', () => {
    expect(isAndroidUpdateMandatory(installed, {
      ...release,
      minimumSupportedVersionCode: 5,
    })).toBe(false)
    expect(isAndroidUpdateMandatory(
      { versionName: '1.0.2', versionCode: 3 },
      { ...release, minimumSupportedVersionCode: 4 },
    )).toBe(true)
    expect(isAndroidUpdateMandatory(installed, { ...release, mandatory: true })).toBe(true)
  })

  it('rejects malformed or incomplete release metadata', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      schemaVersion: 1,
      enabled: true,
      versionName: '1.0.5',
      versionCode: 6,
      releaseNotes: '',
      releaseDate: '2026-12-08',
      mandatory: false,
      minimumSupportedVersionCode: 7,
      apkSizeBytes: 1200,
    }), { status: 200 })))

    await expect(fetchAndroidRelease()).rejects.toThrow('incomplete or invalid')
  })
})
