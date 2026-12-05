import { useEffect, useState } from 'react'
import {
  getOfflineCacheInfo,
  setNetworkAvailable,
  subscribeToOfflineStatus,
  type OfflineCacheInfo,
  type OfflineStatus,
} from '../offlineCache'

const initialStatus: OfflineStatus = {
  activeSyncs: 0,
  online: typeof navigator === 'undefined' || navigator.onLine,
}

const emptyCacheInfo: OfflineCacheInfo = {
  hasData: false,
  lastSyncedAt: null,
}

function formatLastSynced(timestamp: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Kampala',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(timestamp)
}

export function OfflineStatusIndicator({ token }: { token: string }) {
  const [status, setStatus] = useState(initialStatus)
  const [cacheInfo, setCacheInfo] = useState(emptyCacheInfo)

  useEffect(() => {
    let active = true
    const refreshCacheInfo = () => {
      void getOfflineCacheInfo(token)
        .then((info) => {
          if (active) setCacheInfo(info)
        })
        .catch((error: unknown) => {
          console.error('Could not read offline sync information.', error)
        })
    }
    const unsubscribe = subscribeToOfflineStatus((nextStatus) => {
      setStatus(nextStatus)
      refreshCacheInfo()
    })
    const handleOnline = () => setNetworkAvailable(true)
    const handleOffline = () => setNetworkAvailable(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    refreshCacheInfo()
    return () => {
      active = false
      unsubscribe()
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [token])

  const state = !status.online
    ? 'offline'
    : status.activeSyncs > 0
      ? 'syncing'
      : 'online'
  const label = state === 'offline'
    ? cacheInfo.hasData
      ? 'OFFLINE – Showing saved data'
      : 'OFFLINE – No saved data'
    : state === 'syncing'
      ? 'SYNCING – Updating information...'
      : cacheInfo.lastSyncedAt
        ? 'ONLINE – Synced'
        : 'ONLINE – Connected'

  return (
    <div
      className={`offline-status offline-status-${state}`}
      role="status"
      aria-live="polite"
      title={cacheInfo.lastSyncedAt
        ? `Last synced: ${formatLastSynced(cacheInfo.lastSyncedAt)}`
        : undefined}
    >
      <span className="offline-status-dot" aria-hidden="true" />
      <span className="offline-status-label">{label}</span>
      {cacheInfo.lastSyncedAt && (
        <span className="offline-status-last-sync">
          Last synced: {formatLastSynced(cacheInfo.lastSyncedAt)}
        </span>
      )}
      {state === 'offline' && (
        <span className="offline-status-warning">
          Financial information may be outdated.
        </span>
      )}
    </div>
  )
}
