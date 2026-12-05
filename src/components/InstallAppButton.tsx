import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, Smartphone, X } from 'lucide-react'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

interface InstallAppButtonProps {
  autoPrompt?: boolean
  variant?: 'default' | 'signin'
}

const INSTALL_PROMPT_INTERVAL = 6 * 60 * 1000
const installSubscribers = new Set<() => void>()
let deferredInstallPrompt: InstallPromptEvent | null = null
let installEventsInitialized = false
let appInstalled = false

function notifyInstallSubscribers() {
  installSubscribers.forEach((subscriber) => subscriber())
}

function initializeInstallEvents() {
  if (typeof window === 'undefined' || installEventsInitialized) return
  installEventsInitialized = true

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredInstallPrompt = event as InstallPromptEvent
    notifyInstallSubscribers()
  })

  window.addEventListener('appinstalled', () => {
    appInstalled = true
    deferredInstallPrompt = null
    notifyInstallSubscribers()
  })
}

initializeInstallEvents()

function isAppInstalled(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    ('standalone' in navigator && navigator.standalone === true)
  )
}

function getAndroidApkUrl(): string | null {
  const configuredUrl = import.meta.env.VITE_ANDROID_APP_URL?.trim()
  if (!configuredUrl) return null

  try {
    const url = new URL(configuredUrl, window.location.origin)
    if (url.protocol !== 'https:' && url.origin !== window.location.origin) {
      console.error('VITE_ANDROID_APP_URL must use HTTPS or a same-origin path.')
      return null
    }
    return url.href
  } catch (error) {
    console.error('VITE_ANDROID_APP_URL is not a valid URL.', error)
    return null
  }
}

export function InstallAppButton({
  autoPrompt = false,
  variant = 'default',
}: InstallAppButtonProps) {
  const [installPrompt, setInstallPrompt] = useState(deferredInstallPrompt)
  const [installed, setInstalled] = useState(() => appInstalled || isAppInstalled())
  const [showInstallModal, setShowInstallModal] = useState(false)
  const [installError, setInstallError] = useState('')
  const [androidApkUrl] = useState(getAndroidApkUrl)
  const isIos =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const isAndroid = /Android/i.test(navigator.userAgent)

  useEffect(() => {
    const syncInstallState = () => {
      setInstallPrompt(deferredInstallPrompt)
      setInstalled(appInstalled || isAppInstalled())
    }

    installSubscribers.add(syncInstallState)
    syncInstallState()
    return () => {
      installSubscribers.delete(syncInstallState)
    }
  }, [])

  useEffect(() => {
    if (!autoPrompt || installed) return

    setShowInstallModal(true)
    const timer = window.setInterval(() => {
      setShowInstallModal(true)
    }, INSTALL_PROMPT_INTERVAL)

    return () => window.clearInterval(timer)
  }, [autoPrompt, installed])

  const install = async () => {
    if (!installPrompt) return

    try {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      deferredInstallPrompt = null
      notifyInstallSubscribers()
      if (choice.outcome === 'accepted') setShowInstallModal(false)
    } catch (error: unknown) {
      console.error('Could not start the app installation prompt.', error)
      setInstallError('The app could not be installed. Try your browser menu instead.')
    }
  }

  if (installed) return null

  return (
    <>
      <div
        className={`install-app${variant === 'signin' ? ' install-app-signin' : ''}`}
      >
        {variant === 'signin' && (
          <div className="install-app-signin-copy">
            <strong>Kalitusi Staff app</strong>
            <span>Quick, easy access from your home screen.</span>
          </div>
        )}
        <button
          type="button"
          className={`button button-outline button-small install-app-button${
            variant === 'signin' ? ' install-app-signin-button' : ''
          }`}
          onClick={() => {
            setInstallError('')
            setShowInstallModal(true)
          }}
          aria-haspopup="dialog"
        >
          <Download size={15} />
          {variant === 'signin' ? 'Install App Now' : 'Get the app'}
        </button>
      </div>
      {showInstallModal && createPortal(
        <div className="modal-backdrop install-modal-backdrop">
          <section
            className="modal-card install-modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-modal-title"
          >
            <button
              type="button"
              className="icon-button install-modal-close"
              aria-label="Close install prompt"
              onClick={() => setShowInstallModal(false)}
            >
              <X size={18} />
            </button>
            <span className="install-modal-icon" aria-hidden="true">
              <Smartphone size={23} />
            </span>
            <span className="eyebrow">KALITUSI RESORT OPERATIONS</span>
            <h2 id="install-modal-title">Install the Kalitusi Staff app</h2>
            <p>
              Get the staff portal on your device for quicker access to orders,
              reservations, and daily operations.
            </p>
            {!installPrompt && (
              <p className="install-modal-instructions">
                {isIos ? (
                  <>
                    In <strong>Safari</strong>, tap <strong>Share</strong>, then{' '}
                    <strong>Add to Home Screen</strong>.
                  </>
                ) : isAndroid ? (
                  <>
                    In <strong>Chrome</strong>, open the menu and choose{' '}
                    <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                  </>
                ) : (
                  <>
                    In your browser menu, choose <strong>Install app</strong> or{' '}
                    <strong>Install this site as an app</strong>.
                  </>
                )}
              </p>
            )}
            {!androidApkUrl && (
              <p className="install-modal-apk-note">
                The Android app download is not configured right now. You can still add
                the live staff portal to your home screen using the instructions above.
              </p>
            )}
            {androidApkUrl && isAndroid && (
              <p className="install-modal-apk-note">
                After the download completes, open the APK and follow Android’s install
                prompts.
              </p>
            )}
            {installError && <p className="form-error" role="alert">{installError}</p>}
            <div className="install-modal-actions">
              {(installPrompt || androidApkUrl) && (
                <div
                  className={`install-modal-app-options${
                    installPrompt && androidApkUrl ? ' has-two-options' : ''
                  }`}
                >
                  {installPrompt && (
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={() => void install()}
                    >
                      <Download size={16} />
                      Install Web App
                    </button>
                  )}
                  {androidApkUrl && (
                    <a
                      className="button button-primary"
                      href={androidApkUrl}
                      aria-label="Download Android App"
                      title="Download Android App"
                    >
                      <Download size={16} />
                      Android App
                    </a>
                  )}
                </div>
              )}
              <button
                type="button"
                className="button button-outline install-modal-later"
                onClick={() => setShowInstallModal(false)}
              >
                Maybe later
              </button>
            </div>
          </section>
        </div>,
        document.body,
      )}
    </>
  )
}
