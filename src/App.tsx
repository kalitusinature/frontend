import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarDays,
  BarChart3,
  ChevronDown,
  ClipboardCheck,
  CreditCard,
  Database,
  FileText,
  Gauge,
  LogOut,
  Landmark,
  ListTodo,
  Mail,
  Menu,
  MessageCircle,
  MessageSquare,
  PackageSearch,
  Receipt,
  ReceiptText,
  ScanLine,
  ShoppingCart,
  Send,
  Settings,
  Star,
  UsersRound,
  TreePalm,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react'
import { ApiError, api } from './api'
import {
  clearStoredStaffSession,
  readStoredStaffSession,
  saveStaffSession,
  updateStoredStaffToken,
} from './authSession'
import { clearOfflineCache } from './offlineCache'
import { DashboardPage } from './pages/DashboardPage'
import { LodgesPage } from './pages/LodgesPage'
import { OrdersPage } from './pages/OrdersPage'
import { ChatPage } from './pages/ChatPage'
import { SupportTicketsPage } from './pages/SupportTicketsPage'
import { ServiceInquiriesPage } from './pages/ServiceInquiriesPage'
import { ProductsInventoryPage } from './pages/ProductsInventoryPage'
import { ReservationsPage } from './pages/ReservationsPage'
import { POSPage } from './pages/POSPage'
import { PaymentReceiptsPage } from './pages/PaymentReceiptsPage'
import { InvoicesPage } from './pages/InvoicesPage'
import { PurchasesPage } from './pages/PurchasesPage'
import { FinanceAccountingPage } from './pages/FinanceAccountingPage'
import { ExpensePage } from './pages/ExpensePage'
import { StaffManagementPage } from './pages/StaffManagementPage'
import { AttendancePage } from './pages/AttendancePage'
import { EmployeeSelfServicePage } from './pages/EmployeeSelfServicePage'
import { StaffTasksPage } from './pages/StaffTasksPage'
import { MyAccountPage } from './pages/MyAccountPage'
import { SettingsPage } from './pages/SettingsPage'
import { DataManagementPage } from './pages/DataManagementPage'
import { WebsiteTrafficPage } from './pages/WebsiteTrafficPage'
import { CustomersPage } from './pages/CustomersPage'
import { ReviewsPage } from './pages/ReviewsPage'
import { LoginPage } from './pages/LoginPage'
import { DeveloperDiagnosticsApp } from './pages/DeveloperDiagnosticsApp'
import type { LoginResponse, StaffPageAccess, SystemConfiguration } from './types'
import { configureSystemPreferences, formatTodayLabel } from './utils'
import { InstallAppButton } from './components/InstallAppButton'
import { BrowserNotificationsButton } from './components/BrowserNotificationsButton'
import { NotificationCenter } from './components/NotificationCenter'
import { AndroidUpdatePrompt } from './components/AndroidUpdatePrompt'
import { OfflineStatusIndicator } from './components/OfflineStatusIndicator'
import { useStaffCommunicationRealtime } from './staffCommunicationRealtime'
import { PageLoadingScreen } from './components/ui'
import './App.css'
import './modal-responsive.css'

const MessagesCallsPage = lazy(async () => {
  const module = await import('./pages/MessagesCallsPage')
  return { default: module.MessagesCallsPage }
})

const SendEmailPage = lazy(async () => {
  const module = await import('./pages/SendEmailPage')
  return { default: module.SendEmailPage }
})

export type PageId =
  | 'dashboard'
  | 'traffic'
  | 'customers'
  | 'reviews'
  | 'orders'
  | 'pos'
  | 'chats'
  | 'messages-calls'
  | 'support-tickets'
  | 'service-inquiries'
  | 'products'
  | 'reservations'
  | 'payment-receipts'
  | 'invoices'
  | 'send-email'
  | 'lodges'
  | 'purchases'
  | 'expenses'
  | 'staff'
  | 'attendance'
  | 'employee-self-service'
  | 'tasks'
  | 'finance'
  | 'settings'
  | 'data'
  | 'account'

type NavigationItem = {
  id: Exclude<PageId, 'account'>
  label: string
  icon: LucideIcon
}

const primaryNavigation: NavigationItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Gauge },
  { id: 'pos', label: 'Point of Sale', icon: ScanLine },
  { id: 'orders', label: 'Orders', icon: ReceiptText },
  { id: 'reservations', label: 'Reservations', icon: CalendarDays },
  { id: 'finance', label: 'Finance & Accounting', icon: Landmark },
  { id: 'products', label: 'Stock and Inventory', icon: PackageSearch },
  { id: 'invoices', label: 'Receipt and invoice', icon: FileText },
]

const navigationGroups: { label: string; items: NavigationItem[] }[] = [
  {
    label: 'Guest management',
    items: [
      { id: 'traffic', label: 'Customer Traffic', icon: BarChart3 },
      { id: 'customers', label: 'Customers', icon: UsersRound },
      { id: 'reviews', label: 'Reviews & Ratings', icon: Star },
      { id: 'chats', label: 'Customer chat', icon: MessageCircle },
      { id: 'support-tickets', label: 'Support tickets', icon: Mail },
      { id: 'service-inquiries', label: 'Service inquiries', icon: MessageSquare },
    ],
  },
  {
    label: 'Resort operations',
    items: [
      { id: 'lodges', label: 'Lodges & cottages', icon: TreePalm },
      { id: 'purchases', label: 'Purchases & Suppliers', icon: ShoppingCart },
    ],
  },
  {
    label: 'Finance tools',
    items: [
      { id: 'expenses', label: 'Expenses', icon: Receipt },
      { id: 'payment-receipts', label: 'Payment receipts', icon: CreditCard },
    ],
  },
  {
    label: 'Communications',
    items: [
      { id: 'messages-calls', label: 'Messages', icon: MessageSquare },
      { id: 'send-email', label: 'Send email', icon: Send },
    ],
  },
  {
    label: 'Team',
    items: [
      { id: 'staff', label: 'Staff Management', icon: UsersRound },
      { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
      { id: 'employee-self-service', label: 'Employee Self-Service', icon: UserRound },
      { id: 'tasks', label: 'Staff Tasks', icon: ListTodo },
    ],
  },
  {
    label: 'Administration',
    items: [
      { id: 'settings', label: 'Settings', icon: Settings },
      { id: 'data', label: 'Data', icon: Database },
    ],
  },
]
const navigation = [
  ...primaryNavigation,
  ...navigationGroups.flatMap(({ items }) => items),
]

function titleForPage(page: PageId): string {
  if (page === 'account') return 'My account'
  return navigation.find((item) => item.id === page)?.label ?? 'Dashboard'
}

function pageAllowed(access: StaffPageAccess | null, page: PageId): boolean {
  if (page === 'account') return true
  if (!access) return false
  if (page === 'data') return access.is_superuser
  if (page === 'employee-self-service' && access.is_superuser) return false
  const pages = new Set(access.pages)
  if (page === 'finance') return pages.has('finance') || pages.has('payroll')
  if (page === 'staff') return pages.has('staff') || pages.has('staff-requests')
  return pages.has(page)
}

function firstAllowedPage(access: StaffPageAccess | null): PageId {
  if (pageAllowed(access, 'dashboard')) return 'dashboard'
  if (pageAllowed(access, 'employee-self-service')) return 'employee-self-service'
  return navigation.find(({ id }) => pageAllowed(access, id))?.id ?? 'account'
}

type IncomingCounts = {
  orders: number
  reservations: number
  chats: number
}

type StaffRequestNavigationTarget = {
  tab: 'requests' | 'leave-requests'
  requestId: number
}

function staffRequestTargetFromUrl(search: string): StaffRequestNavigationTarget | null {
  const params = new URLSearchParams(search)
  if (params.get('page') !== 'staff') return null
  const leaveRequestId = Number(params.get('leave_request'))
  if (Number.isInteger(leaveRequestId) && leaveRequestId > 0) {
    return { tab: 'leave-requests', requestId: leaveRequestId }
  }
  const requestId = Number(params.get('request'))
  return Number.isInteger(requestId) && requestId > 0
    ? { tab: 'requests', requestId }
    : null
}

function StaffApp() {
  const passwordResetRequested =
    new URLSearchParams(window.location.search).get('reset') === '1'
  const staffHandoffCode =
    new URLSearchParams(window.location.hash.slice(1)).get('staff-login') ?? ''
  const [storedSession] = useState(readStoredStaffSession)
  const [token, setToken] = useState(
    () =>
      passwordResetRequested || staffHandoffCode
        ? ''
        : storedSession.token,
  )
  const [username, setUsername] = useState(() => storedSession.username)
  const [activePage, setActivePage] = useState<PageId>(() => {
    const requestedPage = new URLSearchParams(window.location.search).get('page')
    if (requestedPage === 'account') return 'account'
    const notificationPage = navigation.find(({ id }) => id === requestedPage)?.id
    if (notificationPage) return notificationPage
    const savedPage = window.sessionStorage.getItem('kalitusi-admin-page')
    if (savedPage === 'account') return 'account'
    return navigation.find(({ id }) => id === savedPage)?.id ?? 'dashboard'
  })
  const [reservationNavigationReference, setReservationNavigationReference] =
    useState(() => new URLSearchParams(window.location.search).get('reservation') ?? '')
  const [staffRequestNavigationTarget, setStaffRequestNavigationTarget] =
    useState<StaffRequestNavigationTarget | null>(
      () => staffRequestTargetFromUrl(window.location.search),
    )
  const [taskNavigationId, setTaskNavigationId] = useState<number | null>(() => {
    const rawTaskId = new URLSearchParams(window.location.search).get('task')
    const taskId = Number(rawTaskId)
    return Number.isInteger(taskId) && taskId > 0 ? taskId : null
  })
  const [transactionNavigationTarget, setTransactionNavigationTarget] = useState<{
    page: 'orders' | 'purchases'
    reference: string
    sourceType: string
  } | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [expandedNavigationGroup, setExpandedNavigationGroup] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [checkingToken, setCheckingToken] = useState(
    Boolean(token) || Boolean(staffHandoffCode),
  )
  const [authError, setAuthError] = useState('')
  const [pageAccess, setPageAccess] = useState<StaffPageAccess | null>(null)
  const [pageAccessError, setPageAccessError] = useState('')
  const [pageAccessRetry, setPageAccessRetry] = useState(0)
  const [systemConfiguration, setSystemConfiguration] =
    useState<SystemConfiguration | null>(null)
  const [unreadOrders, setUnreadOrders] = useState(0)
  const [unreadReservations, setUnreadReservations] = useState(0)
  const [unreadChats, setUnreadChats] = useState(0)
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => ('Notification' in window ? Notification.permission : 'unsupported'))
  const previousIncomingCounts = useRef<IncomingCounts | null>(null)
  const staffHandoffAttempted = useRef(false)
  const realtime = useStaffCommunicationRealtime(
    token,
    Boolean(pageAccess?.pages.includes('messages-calls')),
  )
  const activePageRef = useRef<PageId>(activePage)
  const reservationReadToken = useRef('')
  const preferencesToken = useRef('')
  const canViewReservations = pageAllowed(pageAccess, 'reservations')
  const todayLabel = useMemo(
    () => formatTodayLabel(systemConfiguration ?? undefined),
    [systemConfiguration],
  )

  useEffect(() => {
    if (!token) return
    let lastReportedAt = 0
    const report = (message: string, stack: string) => {
      const now = Date.now()
      if (now - lastReportedAt < 60_000) return
      lastReportedAt = now
      void api.reportFrontendDiagnostic(token, {
        message: message.slice(0, 2000),
        stack_trace: stack.slice(0, 20_000),
        source: 'admin-portal',
      }).catch(() => {
        console.warn('Kalitusi frontend diagnostics could not be reported.')
      })
    }
    const onError = (event: ErrorEvent) => {
      report(event.message || 'Unhandled browser error', event.error?.stack ?? '')
    }
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason
      report(
        reason instanceof Error ? reason.message : 'Unhandled promise rejection',
        reason instanceof Error ? reason.stack ?? '' : '',
      )
    }
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onUnhandledRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onUnhandledRejection)
    }
  }, [token])
  const markReservationsRead = useCallback(async (authToken: string) => {
    try {
      await api.markReservationsRead(authToken)
      return true
    } catch (error: unknown) {
      setNotice(
        error instanceof Error
          ? `Reservation notifications could not be marked as read. ${error.message}`
          : 'Reservation notifications could not be marked as read.',
      )
      return false
    }
  }, [])

  useEffect(() => {
    if (!passwordResetRequested) return
    clearStoredStaffSession()
  }, [passwordResetRequested])

  const navigateToPage = (
    page: PageId,
    transactionTarget: { reference: string; sourceType: string } | null = null,
  ) => {
    if (!pageAllowed(pageAccess, page)) return
    setTransactionNavigationTarget(
      transactionTarget && (page === 'orders' || page === 'purchases')
        ? { page, ...transactionTarget }
        : null,
    )
    const alreadyOnPage = activePageRef.current === page
    activePageRef.current = page
    if (page !== 'reservations') setReservationNavigationReference('')
    if (page === 'orders') setUnreadOrders(0)
    if (page === 'reservations') {
      setUnreadReservations(0)
      if (alreadyOnPage && token) void markReservationsRead(token)
    }
    if (page === 'chats') setUnreadChats(0)
    if (page === 'messages-calls') window.dispatchEvent(new Event('staff-communication-refresh-unread'))
    setActivePage(page)
  }
  const clearStaffRequestNavigationTarget = useCallback(() => {
    setStaffRequestNavigationTarget(null)
  }, [])

  useEffect(() => {
    window.sessionStorage.setItem('kalitusi-admin-page', activePage)
  }, [activePage])

  useEffect(() => {
    if (activePage !== 'reservations') {
      reservationReadToken.current = ''
      return
    }
    if (!token || !canViewReservations) return
    if (reservationReadToken.current === token) return

    let active = true
    reservationReadToken.current = token
    void markReservationsRead(token).then((markedRead) => {
      if (!active) return
      if (!markedRead) reservationReadToken.current = ''
    })
    return () => {
      active = false
    }
  }, [activePage, canViewReservations, markReservationsRead, token])

  useEffect(() => {
    if (!token || checkingToken || activePage === 'account') return
    if (preferencesToken.current === token) return

    let active = true
    preferencesToken.current = token
    void api.systemSettings(token)
      .then(({ configuration }) => {
        if (!active) return
        configureSystemPreferences(configuration)
        setSystemConfiguration(configuration)
      })
      .catch((error: unknown) => {
        if (!active || (error instanceof ApiError && [401, 403].includes(error.status))) {
          return
        }
        setNotice(
          error instanceof Error
            ? `System preferences could not be loaded. ${error.message}`
            : 'System preferences could not be loaded.',
        )
      })

    return () => {
      active = false
    }
  }, [activePage, checkingToken, token])

  useEffect(() => {
    if (!pageAccess || pageAllowed(pageAccess, activePage)) return
    const savedPage = window.sessionStorage.getItem('kalitusi-admin-page') as PageId | null
    const nextPage = savedPage && pageAllowed(pageAccess, savedPage)
      ? savedPage
      : firstAllowedPage(pageAccess)
    activePageRef.current = nextPage
    setActivePage(nextPage)
  }, [activePage, pageAccess])

  useEffect(() => {
    if (!token || !('serviceWorker' in navigator)) return

    const handleNotificationClick = (event: MessageEvent<unknown>) => {
      const message = event.data as {
        type?: string
        page?: string
        reservationReference?: string
        taskId?: number | null
        actionUrl?: string
      } | null
      if (message?.type !== 'push-notification-click') return
      let actionTarget: URL | null = null
      if (message.actionUrl) {
        try {
          actionTarget = new URL(message.actionUrl, window.location.origin)
        } catch {
          return
        }
        if (actionTarget.origin !== window.location.origin) return
      }
      const requestedPage = actionTarget?.searchParams.get('page') ?? message.page
      if (!requestedPage || !pageAllowed(pageAccess, requestedPage as PageId)) return
      if (!navigation.some(({ id }) => id === requestedPage)) return
      const page = requestedPage as PageId
      const alreadyOnPage = activePageRef.current === page
      activePageRef.current = page
      setActivePage(page)
      if (page === 'staff') {
        setStaffRequestNavigationTarget(
          staffRequestTargetFromUrl(actionTarget?.search ?? ''),
        )
      }
      if (page !== 'reservations') setReservationNavigationReference('')
      if (page === 'orders') setUnreadOrders(0)
      if (page === 'reservations') {
        setUnreadReservations(0)
        setReservationNavigationReference(
          actionTarget?.searchParams.get('reservation')
            || (typeof message.reservationReference === 'string'
              ? message.reservationReference
              : '')
        )
        if (alreadyOnPage) void markReservationsRead(token)
      }
      if (page === 'chats') setUnreadChats(0)
      if (page === 'tasks') {
        const linkedTaskId = Number(actionTarget?.searchParams.get('task'))
        const taskId = Number.isInteger(linkedTaskId) && linkedTaskId > 0
          ? linkedTaskId
          : Number.isInteger(message.taskId) && Number(message.taskId) > 0
            ? Number(message.taskId)
            : null
        setTaskNavigationId(
          taskId,
        )
      }
    }

    navigator.serviceWorker.addEventListener('message', handleNotificationClick)
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleNotificationClick)
    }
  }, [markReservationsRead, pageAccess, token])

  useEffect(() => {
    previousIncomingCounts.current = null
    if (!token) return

    let active = true
    let refreshing = false
    let accountChecked = false
    let passwordChangeRequired = false
    const refreshIncomingCounts = async () => {
      if (refreshing || passwordChangeRequired) return
      refreshing = true
      try {
        if (!accountChecked) {
          const account = await api.staffAccount(token)
          if (!active) return
          accountChecked = true
          if (account.must_change_password) {
            passwordChangeRequired = true
            setPageAccess({
              pages: ['account'],
              roles: [],
              is_superuser: false,
            })
            activePageRef.current = 'account'
            setActivePage('account')
            setUnreadOrders(0)
            setUnreadReservations(0)
            setUnreadChats(0)
            return
          }
        }
        const access = await api.staffPageAccess(token)
        if (!active) return
        setPageAccess(access)
        setPageAccessError('')
        const accessPages = new Set(access.pages)
        const [data, reservations, chats] = await Promise.all([
          accessPages.has('dashboard')
            ? api.dashboard(token)
            : Promise.resolve({ new_orders: 0, pending_reservations: 0 }),
          accessPages.has('reservations')
            ? api.unreadReservations(token)
            : Promise.resolve({ count: 0 }),
          accessPages.has('chats')
            ? api.unreadChats(token)
            : Promise.resolve({ count: 0 }),
        ])
        if (!active) return
        const counts = {
          orders: data.new_orders,
          reservations: reservations.count,
          chats: chats.count,
        }
        const previous = previousIncomingCounts.current
        if (previous === null) {
          setUnreadOrders(activePageRef.current === 'orders' ? 0 : counts.orders)
          setUnreadReservations(
            activePageRef.current === 'reservations' ? 0 : counts.reservations,
          )
          setUnreadChats(activePageRef.current === 'chats' ? 0 : counts.chats)
        } else {
          const newOrders = Math.max(0, counts.orders - previous.orders)
          const newReservations = Math.max(
            0,
            counts.reservations - previous.reservations,
          )
          const newChats = Math.max(0, counts.chats - previous.chats)
          setUnreadOrders((unread) => Math.min(unread, counts.orders) + newOrders)
          setUnreadReservations(
            (unread) => Math.min(unread, counts.reservations) + newReservations,
          )
          setUnreadChats((unread) => Math.min(unread, counts.chats) + newChats)
          if (newChats > 0 && activePageRef.current !== 'chats') {
            setNotice(
              newChats === 1
                ? 'New customer chat message.'
                : `${newChats} new customer chat messages.`,
            )
          }
        }
        previousIncomingCounts.current = counts
        setAuthError('')
      } catch (error: unknown) {
        if (!active) return
        if (error instanceof ApiError && [401, 403].includes(error.status)) {
          setAuthError('Your staff session has expired or no longer has access. Please sign in again.')
          clearStoredStaffSession()
          setToken('')
          setUsername('')
          setPageAccess(null)
          setUnreadOrders(0)
          setUnreadReservations(0)
          setUnreadChats(0)
          activePageRef.current = 'dashboard'
          setActivePage('dashboard')
        } else {
          const message = error instanceof Error
            ? error.message
            : 'Could not load your role access. Check your connection and retry.'
          setPageAccessError(message)
          setNotice(`Staff data could not be refreshed. ${message}`)
        }
      } finally {
        refreshing = false
        if (active) setCheckingToken(false)
      }
    }

    void refreshIncomingCounts()
    const refreshTimer = window.setInterval(() => {
      void refreshIncomingCounts()
    }, 30_000)

    return () => {
      active = false
      window.clearInterval(refreshTimer)
    }
  }, [pageAccessRetry, token])

  const handleLogin = useCallback((result: LoginResponse) => {
    saveStaffSession(result.token, result.username)
    setToken(result.token)
    setUsername(result.username)
    setPageAccess(null)
    setPageAccessError('')
    setCheckingToken(true)
    preferencesToken.current = ''
    setAuthError('')
    setUnreadOrders(0)
    setUnreadReservations(0)
    setUnreadChats(0)
    const page = result.must_change_password ? 'account' : 'dashboard'
    activePageRef.current = page
    setActivePage(page)
  }, [])

  useEffect(() => {
    if (!staffHandoffCode || staffHandoffAttempted.current) return
    staffHandoffAttempted.current = true

    window.history.replaceState(
      {},
      document.title,
      window.location.pathname + window.location.search,
    )
    clearStoredStaffSession()
    void api.redeemStaffLoginHandoff(staffHandoffCode)
      .then(handleLogin)
      .catch((error: unknown) => {
        setAuthError(
          error instanceof ApiError
            ? error.message
            : 'Could not complete staff sign-in. Please sign in again.',
        )
        setCheckingToken(false)
      })
  }, [handleLogin, staffHandoffCode])

  const handleTokenChanged = (nextToken: string) => {
    updateStoredStaffToken(nextToken)
    setPageAccess(null)
    setPageAccessError('')
    setCheckingToken(true)
    setToken(nextToken)
  }

  const handleConfigurationChange = useCallback(
    (configuration: SystemConfiguration) => {
      configureSystemPreferences(configuration)
      setSystemConfiguration(configuration)
    },
    [],
  )

  const handleLogout = async () => {
    try {
      await api.logout(token)
    } catch (error) {
      setNotice(
        error instanceof Error
          ? `Signed out locally. ${error.message}`
          : 'Signed out locally; the server could not be notified.',
      )
    } finally {
      try {
        await clearOfflineCache(token)
      } catch (error) {
        console.error('Could not clear offline data during sign-out.', error)
      }
      clearStoredStaffSession()
      window.sessionStorage.removeItem(`kalitusi-send-email-draft:${username || 'staff'}`)
      setToken('')
      setUsername('')
      setPageAccess(null)
      setPageAccessError('')
      setSystemConfiguration(null)
      preferencesToken.current = ''
      configureSystemPreferences(null)
      setUnreadOrders(0)
      setUnreadReservations(0)
      setUnreadChats(0)
      previousIncomingCounts.current = null
      activePageRef.current = 'dashboard'
      setActivePage('dashboard')
    }
  }

  if (checkingToken) {
    return (
      <>
        <AndroidUpdatePrompt />
        <PageLoadingScreen label="Checking your secure session…" delay={0} />
      </>
    )
  }

  if (!token) {
    return (
      <>
        <AndroidUpdatePrompt />
        <LoginPage onLogin={handleLogin} initialError={authError} />
      </>
    )
  }
  if (!pageAccess) {
    return (
      <>
        <AndroidUpdatePrompt />
        <main className="page-access-error" role="alert">
          <h1>Page access could not be loaded</h1>
          <p>{pageAccessError || 'Your role permissions must be checked before opening the staff portal.'}</p>
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              setCheckingToken(true)
              setPageAccessRetry((value) => value + 1)
            }}
          >
            Retry
          </button>
          <button type="button" className="button button-outline" onClick={() => void handleLogout()}>
            Sign out
          </button>
        </main>
      </>
    )
  }

  const pageProps = { token, notify: setNotice }
  const businessDisplayName =
    systemConfiguration?.trading_name
    || systemConfiguration?.business_name
    || 'Kalitusi'
  const businessLogo =
    systemConfiguration?.business_logo_url
    || `${import.meta.env.BASE_URL}Kalitusi_Nature_Resort_Sunset_Logo.png`
  const openStaffNotification = (notification: import('./types').StaffNotificationItem) => {
    let target: URL
    try {
      target = new URL(notification.action_url || '/', window.location.origin)
    } catch {
      setNotice('This notification does not have a valid destination.')
      return
    }
    if (target.origin !== window.location.origin) {
      setNotice('External notification links are not allowed.')
      return
    }
    const requestedPage = target.searchParams.get('page')
    if (requestedPage === 'account') {
      navigateToPage('account')
      return
    }
    const page = navigation.find(({ id }) => id === requestedPage)?.id
    if (!page || !pageAllowed(pageAccess, page)) {
      setNotice('You do not have permission to open this notification destination.')
      return
    }
    if (page === 'reservations') {
      setReservationNavigationReference(target.searchParams.get('reservation') ?? '')
    }
    if (page === 'tasks') {
      const taskId = Number(target.searchParams.get('task'))
      setTaskNavigationId(Number.isInteger(taskId) && taskId > 0 ? taskId : null)
    }
    if (page === 'staff') {
      setStaffRequestNavigationTarget(staffRequestTargetFromUrl(target.search))
    }
    if (page === 'orders' || page === 'purchases') {
      navigateToPage(page, {
        reference: target.searchParams.get('reference') ?? '',
        sourceType: target.searchParams.get('sourceType') ?? '',
      })
      return
    }
    navigateToPage(page)
  }

  const renderNavigationItem = (
    { id, label, icon: Icon }: NavigationItem,
    groupLabel?: string,
  ) => (
    <button
      key={id}
      className={`nav-item ${activePage === id ? 'nav-item-active' : ''}`}
      onClick={() => {
        navigateToPage(id)
        setExpandedNavigationGroup(groupLabel ?? null)
        setSidebarOpen(false)
      }}
    >
      <Icon size={18} strokeWidth={1.8} />
      <span>{label}</span>
      {id === 'orders' && unreadOrders > 0 && (
        <span className="nav-count-badge" aria-label={`${unreadOrders} unread orders`}>
          {unreadOrders > 99 ? '99+' : unreadOrders}
        </span>
      )}
      {id === 'reservations' && unreadReservations > 0 && (
        <span
          className="nav-count-badge"
          aria-label={`${unreadReservations} unread reservations`}
        >
          {unreadReservations > 99 ? '99+' : unreadReservations}
        </span>
      )}
      {id === 'chats' && unreadChats > 0 && (
        <span className="nav-count-badge" aria-label={`${unreadChats} unread chats`}>
          {unreadChats > 99 ? '99+' : unreadChats}
        </span>
      )}
      {id === 'messages-calls' && realtime.unreadCount > 0 && (
        <span
          className="nav-count-badge"
          aria-label={`${realtime.unreadCount} unread staff messages`}
        >
          {realtime.unreadCount > 99 ? '99+' : realtime.unreadCount}
        </span>
      )}
    </button>
  )

  return (
    <div className="admin-shell">
      {sidebarOpen && (
        <button
          className="sidebar-scrim"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside id="app-navigation" className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup">
          <div className="brand-mark">
            <img
              src={businessLogo}
              alt={`${businessDisplayName} logo`}
            />
          </div>
          <div>
            <strong>{businessDisplayName}</strong>
            <span>RESORT OPERATIONS</span>
          </div>
          <button
            className="icon-button sidebar-close"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={19} />
          </button>
        </div>

        <div className="nav-caption">WORKSPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          <div className="nav-primary">
            {primaryNavigation
              .filter(({ id }) => pageAllowed(pageAccess, id))
              .map((item) => renderNavigationItem(item))}
          </div>
          {navigationGroups.map(({ label: groupLabel, items }) => {
            const visibleItems = items.filter(({ id }) => pageAllowed(pageAccess, id))
            if (visibleItems.length === 0) return null
            return (
              <details
                className="nav-group"
                key={groupLabel}
                open={expandedNavigationGroup === groupLabel}
                onToggle={(event) =>
                  setExpandedNavigationGroup(
                    event.currentTarget.open ? groupLabel : null,
                  )
                }
              >
                <summary className="nav-group-label">
                  <span>{groupLabel}</span>
                  <ChevronDown size={15} aria-hidden="true" />
                </summary>
                {visibleItems.map((item) => renderNavigationItem(item, groupLabel))}
              </details>
            )
          })}
        </nav>

        <div className="sidebar-bottom">
          <button
            className="profile-button"
            aria-label="Open My account"
            onClick={() => {
              navigateToPage('account')
              setSidebarOpen(false)
            }}
          >
            <span className="avatar">{username.slice(0, 1).toUpperCase() || 'A'}</span>
            <span className="profile-copy">
              <strong>{username || 'Resort admin'}</strong>
              <small>{pageAccess?.is_superuser ? 'Superuser' : pageAccess?.roles.join(', ') || 'Staff'}</small>
            </span>
            <UserRound size={17} />
          </button>
          <button
            className="sidebar-logout-button"
            onClick={() => void handleLogout()}
          >
            <LogOut size={16} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={sidebarOpen}
            aria-controls="app-navigation"
            onClick={() => setSidebarOpen((open) => !open)}
          >
            {sidebarOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
          <div className="mobile-workspace-brand">
            <img
              src={`${import.meta.env.BASE_URL}Kalitusi_Nature_Resort_Sunset_Logo.png`}
              alt="Kalitusi Nature Resort"
            />
            <div className="mobile-workspace-copy">
              <strong>Kalitusi Staff</strong>
              <small>{titleForPage(activePage)}</small>
            </div>
          </div>
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-divider">/</span>
            <strong>{titleForPage(activePage)}</strong>
          </div>
          <div className="topbar-right">
            <OfflineStatusIndicator />
            <NotificationCenter
              token={token}
              onOpenNotification={openStaffNotification}
            />
            <InstallAppButton autoPrompt />
            <BrowserNotificationsButton
              token={token}
              permission={notificationPermission}
              onPermissionChange={setNotificationPermission}
              notify={setNotice}
            />
            <span className="today-label">{todayLabel}</span>
            <button
              className="user-chip"
              aria-label="Open My account"
              onClick={() => navigateToPage('account')}
            >
              <span className="avatar avatar-small">
                {username.slice(0, 1).toUpperCase() || 'A'}
              </span>
              <span>{username || 'Admin'}</span>
              <UserRound size={15} />
            </button>
          </div>
        </header>

        <div className="page-content">
          {activePage === 'dashboard' && (
            <DashboardPage
              {...pageProps}
              onNavigate={navigateToPage}
              greetingName={username}
              canViewOrders={pageAllowed(pageAccess, 'orders')}
              canViewReservations={pageAllowed(pageAccess, 'reservations')}
              canViewProducts={pageAllowed(pageAccess, 'products')}
              canViewInventory={pageAllowed(pageAccess, 'products')}
            />
          )}
          {activePage === 'traffic' && <WebsiteTrafficPage token={token} />}
          {activePage === 'customers' && (
            <CustomersPage
              token={token}
              isSuperuser={Boolean(pageAccess?.is_superuser)}
            />
          )}
          {activePage === 'reviews' && <ReviewsPage token={token} />}
          {activePage === 'orders' && (
            <OrdersPage
              {...pageProps}
              initialSearch={
                transactionNavigationTarget?.page === 'orders'
                  ? transactionNavigationTarget.reference
                  : ''
              }
            />
          )}
          {activePage === 'pos' && <POSPage {...pageProps} />}
          {activePage === 'chats' && <ChatPage {...pageProps} />}
          {activePage === 'messages-calls' && (
            <Suspense fallback={<PageLoadingScreen label="Loading messages…" delay={0} />}>
              <MessagesCallsPage
                token={token}
                connectionState={realtime.connectionState}
                connectionError={realtime.connectionError}
              />
            </Suspense>
          )}
          {activePage === 'support-tickets' && (
            <SupportTicketsPage token={token} />
          )}
          {activePage === 'service-inquiries' && (
            <ServiceInquiriesPage token={token} />
          )}
          {activePage === 'products' && (
            <ProductsInventoryPage
              {...pageProps}
              isSuperuser={Boolean(pageAccess?.is_superuser)}
              onNavigateToTransaction={(page, reference, sourceType) =>
                navigateToPage(page, { reference, sourceType })
              }
            />
          )}
          {activePage === 'reservations' && (
            <ReservationsPage
              key={reservationNavigationReference}
              {...pageProps}
              isSuperuser={Boolean(pageAccess?.is_superuser)}
              initialSearch={reservationNavigationReference}
            />
          )}
          {activePage === 'payment-receipts' && (
            <PaymentReceiptsPage {...pageProps} />
          )}
          {activePage === 'invoices' && <InvoicesPage {...pageProps} />}
          {activePage === 'send-email' && (
            <Suspense fallback={<PageLoadingScreen label="Loading email composer…" delay={0} />}>
              <SendEmailPage
                {...pageProps}
                draftKey={username}
                configuration={systemConfiguration}
              />
            </Suspense>
          )}
          {activePage === 'lodges' && <LodgesPage {...pageProps} />}
          {activePage === 'purchases' && (
            <PurchasesPage
              {...pageProps}
              initialTab={
                transactionNavigationTarget?.page === 'purchases'
                  ? transactionNavigationTarget.sourceType === 'goods_receipt'
                    ? 'goods-received'
                    : 'purchase-orders'
                  : 'overview'
              }
              initialSearch={
                transactionNavigationTarget?.page === 'purchases'
                  ? transactionNavigationTarget.reference
                  : ''
              }
            />
          )}
          {activePage === 'finance' && (
            <FinanceAccountingPage
              {...pageProps}
              accessiblePages={pageAccess?.pages ?? []}
              isSuperuser={Boolean(pageAccess?.is_superuser)}
            />
          )}
          {activePage === 'expenses' && (
            <ExpensePage token={token} notify={setNotice} />
          )}
          {activePage === 'staff' && (
            <StaffManagementPage
              {...pageProps}
              canManageStaff={Boolean(pageAccess?.pages.includes('staff'))}
              canManageRequests={Boolean(pageAccess?.pages.includes('staff-requests'))}
              isSuperuser={Boolean(pageAccess?.is_superuser)}
              requestNavigationTarget={staffRequestNavigationTarget}
              onRequestNavigationConsumed={clearStaffRequestNavigationTarget}
            />
          )}
          {activePage === 'attendance' && <AttendancePage {...pageProps} />}
          {activePage === 'employee-self-service' && <EmployeeSelfServicePage {...pageProps} />}
          {activePage === 'tasks' && (
            <StaffTasksPage
              token={token}
              notify={setNotice}
              initialTaskId={taskNavigationId}
            />
          )}
          {activePage === 'settings' && (
            <SettingsPage
              token={token}
              notify={setNotice}
              onConfigurationChange={handleConfigurationChange}
            />
          )}
          {activePage === 'data' && <DataManagementPage {...pageProps} />}
          {activePage === 'account' && (
            <MyAccountPage
              token={token}
              notify={setNotice}
              onTokenChanged={handleTokenChanged}
            />
          )}
        </div>
      </main>
      {notice && (
        <div className="toast" role="status">
          <span>{notice}</span>
          <button aria-label="Dismiss notification" onClick={() => setNotice('')}>
            <X size={16} />
          </button>
        </div>
      )}
      <AndroidUpdatePrompt />
    </div>
  )
}

function App() {
  const path = window.location.pathname
  const hashPath = window.location.hash.slice(1).split('?')[0]
  if (
    path === '/developer'
    || path.startsWith('/developer/')
    || hashPath === '/developer'
    || hashPath.startsWith('/developer/')
  ) {
    return <DeveloperDiagnosticsApp />
  }
  return <StaffApp />
}

export default App
