import { useEffect, useState } from 'react'
import { Bell, BellOff, BellRing, ShieldCheck } from 'lucide-react'
import { api, type PushSubscriptionPayload } from '../api'
import { Modal } from './ui'
import './BrowserNotificationsButton.css'

type BrowserNotificationPermission = NotificationPermission | 'unsupported'

function decodeVapidPublicKey(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  const decoded = window.atob(padded)
  const bytes = new Uint8Array(new ArrayBuffer(decoded.length))
  for (let index = 0; index < decoded.length; index += 1) {
    bytes[index] = decoded.charCodeAt(index)
  }
  return bytes
}

function subscriptionPayload(subscription: PushSubscription): PushSubscriptionPayload {
  const value = subscription.toJSON()
  if (!value.endpoint || !value.keys?.p256dh || !value.keys.auth) {
    throw new Error('The browser returned an incomplete push subscription.')
  }
  return {
    endpoint: value.endpoint,
    keys: {
      p256dh: value.keys.p256dh,
      auth: value.keys.auth,
    },
  }
}

async function getPushRegistration(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration) {
    throw new Error('The app service worker is not ready. Reload the portal and try again.')
  }
  return navigator.serviceWorker.ready
}

export function BrowserNotificationsButton({
  token,
  permission,
  onPermissionChange,
  notify,
}: {
  token: string
  permission: BrowserNotificationPermission
  onPermissionChange: (permission: NotificationPermission) => void
  notify: (message: string) => void
}) {
  const [pushEnabled, setPushEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [showPermissionPrompt, setShowPermissionPrompt] = useState(false)

  useEffect(() => {
    let active = true
    const syncExistingSubscription = async () => {
      if (
        !('Notification' in window) ||
        Notification.permission !== 'granted' ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window)
      ) {
        return
      }

      try {
        const registration = await getPushRegistration()
        const subscription = await registration.pushManager.getSubscription()
        if (!subscription) return
        await api.savePushSubscription(token, subscriptionPayload(subscription))
        if (active) setPushEnabled(true)
      } catch (error: unknown) {
        console.error('Could not restore the browser push subscription.', error)
        if (active) {
          notify(
            error instanceof Error
              ? `Could not connect push notifications: ${error.message}`
              : 'Could not connect push notifications to this device.',
          )
        }
      }
    }

    void syncExistingSubscription()
    return () => {
      active = false
    }
  }, [notify, token])

  const enablePush = async () => {
    if (
      permission === 'unsupported' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      notify('This browser does not support background push notifications.')
      return
    }
    if (permission === 'denied') {
      notify('Notifications are blocked. Allow them in your browser site settings.')
      return
    }

    setBusy(true)
    try {
      const nextPermission =
        permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission()
      onPermissionChange(nextPermission)
      if (nextPermission !== 'granted') {
        notify('Notifications were not enabled.')
        return
      }

      const { public_key: publicKey } = await api.pushVapidPublicKey(token)
      const registration = await getPushRegistration()
      let subscription = await registration.pushManager.getSubscription()
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeVapidPublicKey(publicKey),
        })
      }

      await api.savePushSubscription(token, subscriptionPayload(subscription))
      setPushEnabled(true)
      notify('Background order and reservation alerts are enabled on this device.')
    } catch (error: unknown) {
      console.error('Could not enable background push notifications.', error)
      notify(
        error instanceof Error
          ? `Could not enable push notifications: ${error.message}`
          : 'Could not enable push notifications. Check your browser settings.',
      )
    } finally {
      setBusy(false)
    }
  }

  const disablePush = async () => {
    setBusy(true)
    try {
      const registration = await getPushRegistration()
      const subscription = await registration.pushManager.getSubscription()
      if (subscription) {
        await api.deletePushSubscription(token, subscription.endpoint)
        await subscription.unsubscribe()
      }
      setPushEnabled(false)
      notify('Background push alerts are disabled on this device.')
    } catch (error: unknown) {
      console.error('Could not disable background push notifications.', error)
      notify(
        error instanceof Error
          ? `Could not disable push notifications: ${error.message}`
          : 'Could not disable push notifications. Try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  const Icon =
    permission === 'denied'
      ? BellOff
      : pushEnabled
        ? BellRing
        : Bell
  const label =
    permission === 'denied'
      ? 'Alerts blocked'
      : pushEnabled
        ? 'Push alerts on'
        : permission === 'unsupported'
          ? 'Push unavailable'
          : 'Enable push'

  return (
    <>
      <button
        className="button button-outline button-small browser-notifications-button"
        type="button"
        onClick={() => {
          if (pushEnabled) {
            void disablePush()
          } else {
            setShowPermissionPrompt(true)
          }
        }}
        disabled={busy}
        aria-label={label}
        aria-haspopup="dialog"
        title={
          permission === 'denied'
            ? 'Allow notifications in your browser site settings'
            : label
        }
      >
        <Icon size={15} />
        <span>{busy ? 'Please wait…' : label}</span>
      </button>

      {showPermissionPrompt && (
        <Modal
          className="push-permission-modal"
          title={permission === 'denied' ? 'Notifications are blocked' : 'Stay in the loop'}
          subtitle="Choose whether Kalitusi Staff can send push notifications to this device."
          onClose={() => setShowPermissionPrompt(false)}
        >
          <div className="push-permission-content">
            <span className="push-permission-icon" aria-hidden="true">
              {permission === 'denied' ? <BellOff size={24} /> : <BellRing size={24} />}
            </span>
            <p>
              {permission === 'unsupported'
                ? 'Push notifications are not supported by this browser. You can still see updates in the staff portal.'
                : permission === 'denied'
                  ? 'You previously blocked notifications. Change this site’s notification permission in your browser settings, then try again.'
                  : 'Get important staff alerts for orders, reservations, inventory, and tasks, even when the portal is not open.'}
            </p>
            <div className="push-permission-privacy">
              <ShieldCheck size={17} />
              <span>You can turn notifications off for this device at any time.</span>
            </div>
            <div className="push-permission-actions">
              {(permission === 'default' || permission === 'granted') && (
                <button
                  type="button"
                  className="button button-primary"
                  disabled={busy}
                  onClick={() => {
                    setShowPermissionPrompt(false)
                    void enablePush()
                  }}
                >
                  <Bell size={16} />
                  {busy ? 'Enabling…' : permission === 'granted' ? 'Enable on this device' : 'Allow notifications'}
                </button>
              )}
              <button
                type="button"
                className="button button-outline"
                onClick={() => setShowPermissionPrompt(false)}
              >
                {permission === 'denied' || permission === 'unsupported' ? 'Close' : 'Not now'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
