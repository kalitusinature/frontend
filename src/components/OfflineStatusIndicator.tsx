import { useEffect, useState } from 'react'
import {
  setNetworkAvailable,
  subscribeToOfflineStatus,
  type OfflineStatus,
} from '../offlineCache'

const initialStatus: OfflineStatus = {
  activeSyncs: 0,
  online: typeof navigator === 'undefined' || navigator.onLine,
}

export function OfflineStatusIndicator() {
  const [status, setStatus] = useState(initialStatus)

  useEffect(() => {
    const unsubscribe = subscribeToOfflineStatus((nextStatus) => {
      setStatus(nextStatus)
    })
    const handleOnline = () => setNetworkAvailable(true)
    const handleOffline = () => setNetworkAvailable(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      unsubscribe()
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const state = status.online ? 'online' : 'offline'
  const label = status.online ? 'Online' : 'Offline'

  return (
    <div
      className={`offline-status offline-status-${state}`}
      role="status"
      aria-live="polite"
    >
      <span className="offline-status-dot" aria-hidden="true" />
      <span className="offline-status-label">{label}</span>
    </div>
  )
}
