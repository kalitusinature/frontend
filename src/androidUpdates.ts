export interface AndroidVersionInfo {
  versionName: string
  versionCode: number
}

export interface AndroidReleaseInfo {
  enabled: boolean
  versionName: string
  versionCode: number
  releaseNotes: string
  releaseDate: string
  mandatory: boolean
  minimumSupportedVersionCode: number
  apkSizeBytes: number
}

export function hasAndroidUpdate(
  installed: AndroidVersionInfo,
  release: AndroidReleaseInfo,
): boolean {
  return release.enabled && release.versionCode > installed.versionCode
}

export function isAndroidUpdateMandatory(
  installed: AndroidVersionInfo,
  release: AndroidReleaseInfo,
): boolean {
  return hasAndroidUpdate(installed, release)
    && (release.mandatory || installed.versionCode < release.minimumSupportedVersionCode)
}

const LAST_CHECK_STORAGE_KEY = 'kalitusi-android-update-last-check'

export function getAndroidAppVersion(): AndroidVersionInfo | null {
  const params = new URLSearchParams(window.location.search)
  if (params.get('kalitusiAndroid') !== '1') {
    return null
  }
  const versionName = params.get('kalitusiVersionName') ?? ''
  const versionCode = Number(params.get('kalitusiVersionCode'))
  if (!versionName || !Number.isSafeInteger(versionCode) || versionCode < 1) {
    return null
  }
  return { versionName, versionCode }
}

export async function fetchAndroidRelease(): Promise<AndroidReleaseInfo> {
  const response = await fetch(
    `${import.meta.env.BASE_URL}version.json?_=${Date.now()}`,
    { cache: 'no-store' },
  )
  if (!response.ok) {
    throw new Error(`Update information request failed (${response.status}).`)
  }
  const value: unknown = await response.json()
  if (!value || typeof value !== 'object') {
    throw new Error('Update information is invalid.')
  }
  const release = value as Record<string, unknown>
  const versionCode = Number(release.versionCode)
  const minimumSupportedVersionCode = Number(release.minimumSupportedVersionCode)
  const apkSizeBytes = Number(release.apkSizeBytes)
  if (
    release.schemaVersion !== 1
    || typeof release.enabled !== 'boolean'
    || typeof release.versionName !== 'string'
    || !release.versionName
    || !Number.isSafeInteger(versionCode)
    || versionCode < 1
    || !Number.isSafeInteger(minimumSupportedVersionCode)
    || minimumSupportedVersionCode < 1
    || minimumSupportedVersionCode > versionCode
    || !Number.isFinite(apkSizeBytes)
    || apkSizeBytes < 1
    || typeof release.releaseNotes !== 'string'
    || typeof release.releaseDate !== 'string'
    || typeof release.mandatory !== 'boolean'
  ) {
    throw new Error('Update information is incomplete or invalid.')
  }
  return {
    enabled: release.enabled,
    versionName: release.versionName,
    versionCode,
    releaseNotes: release.releaseNotes,
    releaseDate: release.releaseDate,
    mandatory: release.mandatory,
    minimumSupportedVersionCode,
    apkSizeBytes,
  }
}

export function getLastAndroidUpdateCheck(): string {
  try {
    return window.localStorage.getItem(LAST_CHECK_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function saveLastAndroidUpdateCheck(timestamp: string): void {
  try {
    window.localStorage.setItem(LAST_CHECK_STORAGE_KEY, timestamp)
  } catch {
    // The Settings page can still show the time for the current session.
  }
}

export function openAndroidUpdater(): void {
  window.location.href = 'kalitusi://update'
}
