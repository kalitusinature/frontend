import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Megaphone,
  Search,
  Settings2,
  Volume2,
  X,
} from 'lucide-react'
import { ApiError, api } from '../api'
import type {
  StaffAnnouncementWorkspace,
  StaffNotificationCategory,
  StaffNotificationItem,
  StaffNotificationPage,
  StaffNotificationPreferences,
  StaffNotificationActivityPage,
} from '../types'
import { formatDateTime } from '../utils'
import './NotificationCenter.css'

interface NotificationCenterProps {
  token: string
  onOpenNotification: (notification: StaffNotificationItem) => void
}

type StatusFilter = 'all' | 'unread' | 'read'

const categoryLabels: Record<StaffNotificationCategory, string> = {
  staff: 'Staff',
  inventory: 'Inventory',
  approvals: 'Approvals',
  payments: 'Payments',
  reservations: 'Reservations',
  orders: 'Orders',
  system: 'Announcements',
}

function playNotificationTone(contextRef: { current: AudioContext | null }) {
  const AudioContextConstructor = window.AudioContext
  if (!AudioContextConstructor) return
  const context = contextRef.current ?? new AudioContextConstructor()
  contextRef.current = context
  const oscillator = context.createOscillator()
  const volume = context.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.value = 740
  volume.gain.setValueAtTime(0.0001, context.currentTime)
  volume.gain.exponentialRampToValueAtTime(0.08, context.currentTime + 0.02)
  volume.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.18)
  oscillator.connect(volume)
  volume.connect(context.destination)
  oscillator.start()
  oscillator.stop(context.currentTime + 0.2)
}

export function NotificationCenter({
  token,
  onOpenNotification,
}: NotificationCenterProps) {
  const [open, setOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [status, setStatus] = useState<StatusFilter>('all')
  const [category, setCategory] = useState<StaffNotificationCategory | ''>('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<StaffNotificationPage | null>(null)
  const [preferences, setPreferences] = useState<StaffNotificationPreferences | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const latestId = useRef<number | null>(null)
  const hasLoaded = useRef(false)
  const soundContext = useRef<AudioContext | null>(null)

  const loadNotifications = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true)
    try {
      const response = await api.staffNotifications(token, {
        status: open ? status : 'all',
        category: open ? category : '',
        q: open ? query : '',
        page: open ? page : 1,
        page_size: open ? 20 : 5,
      })
      const newest = response.results[0]
      if (
        newest
        && hasLoaded.current
        && newest.id !== latestId.current
        && !open
        && preferences?.sound_enabled
        && (newest.priority === 'important' || newest.priority === 'urgent')
      ) {
        playNotificationTone(soundContext)
      }
      if (newest) latestId.current = newest.id
      hasLoaded.current = true
      setData(response)
      setError('')
    } catch (cause: unknown) {
      if (cause instanceof ApiError && cause.status === 401) {
        setError('Your session expired. Sign in again to view notifications.')
      } else {
        setError(cause instanceof Error ? cause.message : 'Notifications could not be loaded.')
      }
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [category, open, page, preferences?.sound_enabled, query, status, token])

  useEffect(() => {
    void loadNotifications()
    const timer = window.setInterval(() => void loadNotifications(true), 30_000)
    const refresh = () => void loadNotifications(true)
    window.addEventListener('online', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [loadNotifications])

  useEffect(() => {
    let active = true
    void api.staffNotificationPreferences(token)
      .then((result) => {
        if (active) setPreferences(result)
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : 'Notification preferences could not be loaded.')
        }
      })
    return () => {
      active = false
    }
  }, [token])

  useEffect(() => {
    setPage(1)
  }, [category, query, status])

  const markAllRead = async () => {
    try {
      await api.markAllStaffNotificationsRead(token)
      await loadNotifications(true)
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Notifications could not be marked as read.')
    }
  }

  const openNotification = async (item: StaffNotificationItem) => {
    if (!item.read_at) {
      try {
        await api.markStaffNotificationRead(token, item.id)
        setData((current) => current && ({
          ...current,
          unread_count: Math.max(0, current.unread_count - 1),
          results: current.results.map((notification) =>
            notification.id === item.id
              ? { ...notification, read_at: new Date().toISOString() }
              : notification,
          ),
        }))
      } catch (cause: unknown) {
        setError(cause instanceof Error ? cause.message : 'Notification could not be marked as read.')
        return
      }
    }
    setOpen(false)
    onOpenNotification(item)
  }

  const unreadCount = data?.unread_count ?? 0

  return (
    <div className="notification-center">
      <button
        type="button"
        className="notification-center-trigger"
        aria-label={unreadCount ? `${unreadCount} unread notifications` : 'Notifications'}
        aria-expanded={open}
        onClick={() => {
          if (window.AudioContext) {
            const context = soundContext.current ?? new window.AudioContext()
            soundContext.current = context
            if (context.state === 'suspended') {
              void context.resume().catch((cause: unknown) => {
                console.info('Notification sound is unavailable until audio is enabled.', cause)
              })
            }
          }
          setOpen((value) => !value)
          setSettingsOpen(false)
        }}
      >
        <Bell size={19} />
        {unreadCount > 0 && (
          <span className="notification-count">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section className="notification-popover" aria-label="Notification center">
          {settingsOpen ? (
            <NotificationSettingsPanel
              token={token}
              onBack={() => setSettingsOpen(false)}
              onPreferencesChange={setPreferences}
            />
          ) : (
            <>
              <header className="notification-popover-header">
                <div>
                  <p>YOUR UPDATES</p>
                  <h2>Notifications</h2>
                </div>
                <button
                  type="button"
                  className="notification-icon-button"
                  aria-label="Close notifications"
                  onClick={() => setOpen(false)}
                >
                  <X size={18} />
                </button>
              </header>
              <div className="notification-toolbar">
                <label className="notification-search">
                  <Search size={16} />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search notifications"
                    aria-label="Search notifications"
                  />
                </label>
                <div className="notification-filters">
                  <label>
                    <span className="sr-only">Read status</span>
                    <select
                      value={status}
                      onChange={(event) => setStatus(event.target.value as StatusFilter)}
                    >
                      <option value="all">All</option>
                      <option value="unread">Unread</option>
                      <option value="read">Read</option>
                    </select>
                  </label>
                  <label>
                    <span className="sr-only">Notification category</span>
                    <select
                      value={category}
                      onChange={(event) =>
                        setCategory(event.target.value as StaffNotificationCategory | '')
                      }
                    >
                      <option value="">All categories</option>
                      {Object.entries(categoryLabels).map(([id, label]) => (
                        <option value={id} key={id}>{label}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
              <div className="notification-list-heading">
                <span>{open && page > 1 ? 'History' : 'Recent'}</span>
                <div>
                  <button
                    type="button"
                    onClick={() => void markAllRead()}
                    disabled={!unreadCount}
                  >
                    <Check size={14} /> Mark all read
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    aria-label="Notification preferences"
                    title="Notification preferences"
                  >
                    <Settings2 size={16} />
                  </button>
                </div>
              </div>
              {error && <p className="notification-error" role="alert">{error}</p>}
              <div className="notification-list" aria-live="polite">
                {loading && !data ? (
                  <p className="notification-empty">Loading notifications…</p>
                ) : data?.results.length ? (
                  data.results.map((item) => (
                    <button
                      type="button"
                      className={`notification-item ${item.read_at ? '' : 'unread'} priority-${item.priority}`}
                      key={item.id}
                      onClick={() => void openNotification(item)}
                    >
                      <span className={`notification-item-icon category-${item.category}`}>
                        <Bell size={16} />
                      </span>
                      <span className="notification-item-copy">
                        <span className="notification-item-title">
                          <strong>{item.title}</strong>
                          {!item.read_at && <i aria-label="Unread" />}
                        </span>
                        <span className="notification-item-message">{item.message}</span>
                        <span className="notification-item-meta">
                          <span>{categoryLabels[item.category]}</span>
                          <span><Clock3 size={12} /> {formatDateTime(item.created_at)}</span>
                          {item.priority !== 'normal' && (
                            <span className={`notification-priority ${item.priority}`}>
                              {item.priority}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="notification-empty">
                    <Bell size={22} />
                    <strong>You’re all caught up</strong>
                    <span>New updates will appear here.</span>
                  </div>
                )}
              </div>
              <footer className="notification-footer">
                <span>{data?.count ?? 0} notifications</span>
                <div>
                  <button
                    type="button"
                    aria-label="Previous notification page"
                    disabled={page <= 1}
                    onClick={() => setPage((value) => Math.max(1, value - 1))}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span>{page} / {Math.max(1, Math.ceil((data?.count ?? 0) / 20))}</span>
                  <button
                    type="button"
                    aria-label="Next notification page"
                    disabled={!data || page * data.page_size >= data.count}
                    onClick={() => setPage((value) => value + 1)}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </footer>
            </>
          )}
        </section>
      )}
    </div>
  )
}

interface NotificationSettingsPanelProps {
  token: string
  onBack?: () => void
  onPreferencesChange?: (preferences: StaffNotificationPreferences) => void
}

export function NotificationSettingsPanel({
  token,
  onBack,
  onPreferencesChange,
}: NotificationSettingsPanelProps) {
  const [preferences, setPreferences] = useState<StaffNotificationPreferences | null>(null)
  const [workspace, setWorkspace] = useState<StaffAnnouncementWorkspace | null>(null)
  const [activity, setActivity] = useState<StaffNotificationActivityPage | null>(null)
  const [selectedCategories, setSelectedCategories] = useState<StaffNotificationCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [announcement, setAnnouncement] = useState({
    title: '',
    message: '',
    priority: 'normal' as 'normal' | 'important' | 'urgent',
    audience: 'all' as 'all' | 'departments' | 'employees',
    department_ids: [] as number[],
    employee_ids: [] as number[],
    publish_at: '',
  })

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const prefs = await api.staffNotificationPreferences(token)
      setPreferences(prefs)
      setSelectedCategories(
        prefs.enabled_categories
        ?? prefs.categories.map((item) => item.id),
      )
      onPreferencesChange?.(prefs)
      if (prefs.can_manage_announcements) {
        const [announcementData, activityData] = await Promise.all([
          api.staffAnnouncements(token),
          api.staffNotificationActivity(token),
        ])
        setWorkspace(announcementData)
        setActivity(activityData)
      }
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Notification settings could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [onPreferencesChange, token])

  useEffect(() => {
    void load()
  }, [load])

  const savePreferences = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!preferences) return
    setBusy(true)
    setError('')
    try {
      const result = await api.updateStaffNotificationPreferences(token, {
        enabled_categories: selectedCategories,
        in_app_enabled: preferences.in_app_enabled,
        push_enabled: preferences.push_enabled,
        sound_enabled: preferences.sound_enabled,
        reminder_interval_hours: preferences.reminder_interval_hours,
      })
      setPreferences(result)
      onPreferencesChange?.(result)
      setNotice('Notification preferences saved.')
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Notification preferences could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  const saveAnnouncement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const created = await api.createStaffAnnouncement(token, {
        ...announcement,
        publish_at: announcement.publish_at
          ? new Date(announcement.publish_at).toISOString()
          : undefined,
      })
      setWorkspace((current) => current && ({
        ...current,
        announcements: [created, ...current.announcements],
      }))
      setAnnouncement({
        title: '',
        message: '',
        priority: 'normal',
        audience: 'all',
        department_ids: [],
        employee_ids: [],
        publish_at: '',
      })
      setNotice('Announcement saved. It will be delivered at its publication time.')
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Announcement could not be published.')
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return <div className="notification-settings-loading">Loading notification settings…</div>
  }
  if (!preferences) {
    return <p className="notification-error" role="alert">{error || 'Preferences unavailable.'}</p>
  }

  return (
    <div className="notification-settings">
      <header className="notification-settings-header">
        {onBack && (
          <button type="button" className="notification-icon-button" onClick={onBack} aria-label="Back to notifications">
            <ChevronLeft size={18} />
          </button>
        )}
        <div>
          <p>PERSONAL SETTINGS</p>
          <h2>Notifications</h2>
        </div>
      </header>
      {error && <p className="notification-error" role="alert">{error}</p>}
      {notice && <p className="notification-success" role="status">{notice}</p>}

      <form className="notification-preferences-form" onSubmit={(event) => void savePreferences(event)}>
        <section className="notification-settings-section">
          <h3>Notification categories</h3>
          <div className="notification-category-options">
            {preferences.categories.map(({ id, label }) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={selectedCategories.includes(id)}
                  onChange={(event) => setSelectedCategories((current) =>
                    event.target.checked
                      ? [...current, id]
                      : current.filter((value) => value !== id),
                  )}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="notification-settings-section">
          <h3>Delivery</h3>
          <label className="notification-toggle">
            <input
              type="checkbox"
              checked={preferences.in_app_enabled}
              onChange={(event) => setPreferences({ ...preferences, in_app_enabled: event.target.checked })}
            />
            <span><strong>In-app notification center</strong><small>Keep notifications in your account history.</small></span>
          </label>
          <label className="notification-toggle">
            <input
              type="checkbox"
              checked={preferences.push_enabled}
              onChange={(event) => setPreferences({ ...preferences, push_enabled: event.target.checked })}
            />
            <span><strong>Browser and installed app push</strong><small>Only delivered when a push subscription is active.</small></span>
          </label>
          <label className="notification-toggle">
            <input
              type="checkbox"
              checked={preferences.sound_enabled}
              onChange={(event) => setPreferences({ ...preferences, sound_enabled: event.target.checked })}
            />
            <span><strong>Sound for important updates</strong><small>Sound is optional and can be disabled at any time.</small></span>
            <Volume2 size={16} />
          </label>
        </section>

        <label className="notification-reminder-setting">
          <span><strong>Reminder frequency</strong><small>Do not repeat a pending reminder more often than this.</small></span>
          <select
            value={preferences.reminder_interval_hours}
            onChange={(event) => setPreferences({
              ...preferences,
              reminder_interval_hours: Number(event.target.value),
            })}
          >
            {[1, 4, 8, 12, 24, 48, 72].map((hours) => (
              <option value={hours} key={hours}>{hours} hour{hours === 1 ? '' : 's'}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="notification-save-button" disabled={busy}>
          <Check size={16} /> {busy ? 'Saving…' : 'Save preferences'}
        </button>
      </form>

      {preferences.can_manage_announcements && workspace && (
        <>
          <section className="notification-settings-section announcement-composer">
            <div className="notification-section-title">
              <Megaphone size={18} />
              <div><h3>Publish an announcement</h3><p>Target all active employees, departments or selected employees.</p></div>
            </div>
            <form onSubmit={(event) => void saveAnnouncement(event)}>
              <label>Title<input maxLength={180} required value={announcement.title} onChange={(event) => setAnnouncement({ ...announcement, title: event.target.value })} /></label>
              <label>Message<textarea maxLength={4000} required rows={3} value={announcement.message} onChange={(event) => setAnnouncement({ ...announcement, message: event.target.value })} /></label>
              <div className="notification-form-grid">
                <label>Priority
                  <select value={announcement.priority} onChange={(event) => setAnnouncement({ ...announcement, priority: event.target.value as typeof announcement.priority })}>
                    <option value="normal">Normal</option><option value="important">Important</option><option value="urgent">Urgent</option>
                  </select>
                </label>
                <label>Audience
                  <select value={announcement.audience} onChange={(event) => setAnnouncement({ ...announcement, audience: event.target.value as typeof announcement.audience, department_ids: [], employee_ids: [] })}>
                    <option value="all">All employees</option><option value="departments">Departments</option><option value="employees">Selected employees</option>
                  </select>
                </label>
              </div>
              {announcement.audience === 'departments' && (
                <fieldset className="notification-target-list">
                  <legend>Departments</legend>
                  {workspace.departments.map((department) => (
                    <label key={department.id}>
                      <input type="checkbox" checked={announcement.department_ids.includes(department.id)} onChange={(event) => setAnnouncement({
                        ...announcement,
                        department_ids: event.target.checked
                          ? [...announcement.department_ids, department.id]
                          : announcement.department_ids.filter((id) => id !== department.id),
                      })} />
                      {department.name}
                    </label>
                  ))}
                </fieldset>
              )}
              {announcement.audience === 'employees' && (
                <fieldset className="notification-target-list">
                  <legend>Employees</legend>
                  {workspace.employees.map((employee) => (
                    <label key={employee.id}>
                      <input type="checkbox" checked={announcement.employee_ids.includes(employee.id)} onChange={(event) => setAnnouncement({
                        ...announcement,
                        employee_ids: event.target.checked
                          ? [...announcement.employee_ids, employee.id]
                          : announcement.employee_ids.filter((id) => id !== employee.id),
                      })} />
                      {employee.name}
                    </label>
                  ))}
                </fieldset>
              )}
              <label>Publish date and time (optional)
                <input type="datetime-local" value={announcement.publish_at} onChange={(event) => setAnnouncement({ ...announcement, publish_at: event.target.value })} />
              </label>
              <button type="submit" className="notification-save-button" disabled={busy}>
                <Megaphone size={16} /> {busy ? 'Publishing…' : 'Save announcement'}
              </button>
            </form>
          </section>
          <section className="notification-settings-section">
            <h3>Recent notification activity</h3>
            {activity?.results.length ? (
              <div className="notification-activity-list">
                {activity.results.map((item) => (
                  <div key={item.id}>
                    <span><strong>{item.title}</strong><small>{item.recipient} · {formatDateTime(item.created_at)}</small></span>
                    <span className={`notification-delivery-status ${item.push_status}`}>{item.push_status.replace('_', ' ')}</span>
                  </div>
                ))}
              </div>
            ) : <p className="notification-muted">No notification activity yet.</p>}
          </section>
        </>
      )}
    </div>
  )
}
