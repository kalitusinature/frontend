import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, Smartphone } from 'lucide-react'
import {
  fetchAndroidRelease,
  getAndroidAppVersion,
  hasAndroidUpdate,
  isAndroidUpdateMandatory,
  saveLastAndroidUpdateCheck,
  type AndroidReleaseInfo,
} from '../androidUpdates'
import { Modal } from './ui'
import './AndroidUpdatePrompt.css'

const CHECK_INTERVAL_MILLIS = 6 * 60 * 60 * 1000
const DISMISSED_VERSION_KEY = 'kalitusi-android-dismissed-update'

function getDismissedVersionCode(): number {
  try {
    return Number(window.localStorage.getItem(DISMISSED_VERSION_KEY) ?? '0')
  } catch {
    return 0
  }
}

function rememberDismissedVersion(versionCode: number): void {
  try {
    window.localStorage.setItem(DISMISSED_VERSION_KEY, String(versionCode))
  } catch {
    // The prompt is still dismissed for the current render.
  }
}

export function AndroidUpdatePrompt() {
  const appVersion = useMemo(() => getAndroidAppVersion(), [])
  const [release, setRelease] = useState<AndroidReleaseInfo | null>(null)
  const [error, setError] = useState('')
  const requestInProgress = useRef(false)

  const checkForUpdate = useCallback(async () => {
    if (!appVersion || requestInProgress.current) {
      return
    }
    requestInProgress.current = true
    try {
      const latest = await fetchAndroidRelease()
      const checkedAt = new Date().toISOString()
      saveLastAndroidUpdateCheck(checkedAt)
      setError('')
      if (!hasAndroidUpdate(appVersion, latest)) {
        setRelease(null)
        return
      }
      const dismissedVersion = getDismissedVersionCode()
      if (!latest.mandatory && latest.versionCode <= dismissedVersion) {
        setRelease(null)
        return
      }
      setRelease(latest)
    } catch (checkError) {
      setError(checkError instanceof Error ? checkError.message : 'Could not check for updates.')
      console.error('Android app update check failed.', checkError)
    } finally {
      requestInProgress.current = false
    }
  }, [appVersion])

  useEffect(() => {
    if (!appVersion) {
      return
    }
    const initialCheck = window.setTimeout(() => {
      void checkForUpdate()
    }, 0)
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate()
      }
    }, CHECK_INTERVAL_MILLIS)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate()
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.clearTimeout(initialCheck)
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [appVersion, checkForUpdate])

  if (!appVersion || !release) {
    return null
  }

  const mandatory = isAndroidUpdateMandatory(appVersion, release)
  const dismiss = () => {
    if (mandatory) {
      return
    }
    rememberDismissedVersion(release.versionCode)
    setRelease(null)
  }

  return (
    <Modal
      title="Kalitusi Admin update"
      subtitle={mandatory
        ? 'A required update is available.'
        : 'A new version is ready to install.'}
      onClose={dismiss}
      className={`android-update-modal${mandatory ? ' android-update-required' : ''}`}
    >
      <div className="android-update-details">
        <div className="android-update-versions">
          <span><Smartphone size={16} /> Installed {appVersion.versionName}</span>
          <strong>Available {release.versionName}</strong>
        </div>
        <p className="android-update-release-notes">
          {release.releaseNotes || 'Release notes are not available.'}
        </p>
        <div className="android-update-actions">
          {!mandatory && (
            <button type="button" className="settings-button secondary" onClick={dismiss}>
              Later
            </button>
          )}
          <button
            type="button"
            className="settings-button primary"
            onClick={() => window.location.assign('kalitusi://update')}
          >
            <Download size={16} />
            Update now
          </button>
        </div>
        {error && <span className="android-update-error" role="status">{error}</span>}
      </div>
    </Modal>
  )
}
