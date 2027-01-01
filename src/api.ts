import type {
  Category,
  CategoryInput,
  ChatConversation,
  ChatMessage,
  CustomerDetails,
  CustomerDirectoryRow,
  CustomerErasureResult,
  CustomerReviewStatus,
  DashboardData,
  ExternalBusinessOrder,
  ExternalInventoryLocation,
  ExternalMenuProduct,
  ExternalOrderReport,
  InventoryOverviewSummary,
  LodgeBlockout,
  Lodge,
  LodgeInput,
  LoginResponse,
  LabelBatch,
  LabelResolveResponse,
  Order,
  OrderStatus,
  OutgoingEmail,
  OutgoingEmailDraft,
  POSCheckoutInput,
  POSCheckoutResponse,
  POSProduct,
  POSResolveResponse,
  PaymentRecordInput,
  PaymentRecordResponse,
  PaymentReceipt,
  Paginated,
  Product,
  ProductInput,
  Reservation,
  ReservationInput,
  ReservationSource,
  SalesDocument,
  SalesDocumentCategory,
  SalesDocumentInput,
  InvoiceResponsiblePerson,
  ServiceInquiry,
  ServiceInquiryType,
  StaffAccount,
  StaffCreateInput,
  StaffUser,
  StaffRole,
  StaffRoleCreateInput,
  StaffRolePageAccess,
  StaffPageAccess,
  StaffCommunicationConversation,
  StaffCommunicationAdminConversation,
  StaffCommunicationMessage,
  StaffCommunicationPreferences,
  StaffCommunicationPresence,
  StaffCommunicationSettings,
  StaffNotificationActivityPage,
  StaffNotificationCategory,
  StaffNotificationPage,
  StaffNotificationPreferences,
  StaffAnnouncement,
  StaffAnnouncementWorkspace,
  StaffCommunicationSocketTicket,
  StaffCommunicationUser,
  SystemConfiguration,
  SystemConfigurationResponse,
  SettingsAuditEntry,
  SupportTicket,
  TemporaryPasswordResponse,
  TransactionalDataPurgeResult,
  TransactionalDataSummary,
  WebsiteTrafficDashboardData,
  StaffReviewWorkspace,
  ReviewRequestOptions,
  StaffReviewRequest,
} from './types'
import type {
  FinanceAccount,
  GoodsReceipt,
  FinanceAccountRow,
  FinanceAsset,
  FinanceCashAccount,
  FinanceDeleteRecordType,
  FinanceEmployee,
  FinanceJournalEntry,
  FinanceLiability,
  FinanceOverviewData,
  FinancePayroll,
  FinancePayrollAttendanceRecord,
  FinancePayrollPreview,
  EmployeeSelfServiceOverviewData,
  EmployeeSalaryData,
  EmployeeSelfServiceRequest,
  EmployeeSelfServicePage,
  EmployeeAttendanceRecord,
  FinanceReport,
  StaffExpenseRequest,
  StaffExpenseWorkspace,
  StaffAccountLinkOptions,
  StaffDepartment,
  StaffDepartmentDetails,
  StaffEmployee,
  StaffTask,
  StaffTasksWorkspace,
  StaffLeaveRequest,
  StaffOverviewData,
  StaffPosition,
  StaffPositionDetails,
  InventoryRecipe,
  InventoryRecipeDashboard,
  InventoryRecipeIngredientOption,
  InventoryRecipeIngredientRow,
  InventoryRecipeReport,
  InventoryReport,
  InventoryReportFilters,
  InventoryReportRow,
  PurchaseOrder,
  PurchaseReturn,
  PurchasingDashboard,
  PurchasingItem,
  PurchasingSettings,
  Supplier,
  SupplierCategory,
  SupplierInvoice,
  SupplierPayment,
  SupplierStatement,
} from './purchasingTypes'
import {
  beginOfflineSync,
  clearOfflineResponses,
  endOfflineSync,
  readOfflineResponse,
  setNetworkAvailable,
  storeOfflineResponse,
} from './offlineCache'
import type {
  DeveloperApiEndpoint,
  DeveloperConfiguration,
  DeveloperDatabaseDiagnostics,
  DeveloperDiagnosticEvent,
  DeveloperDiagnosticEventDetail,
  DeveloperHealth,
  DeveloperLoginResponse,
  DeveloperSecurityOverview,
  DeveloperSessionInfo,
} from './developerTypes'

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ??
  'https://api.kalitusi.com/api/v1'
).replace(/\/+$/, '')
const DOWNLOAD_ACCEPT = '*/*'
const CATALOG_CACHE_MAX_AGE_MS = 2 * 60 * 1000
const inFlightRequests = new Map<string, Promise<unknown>>()

function salesDocumentPath(category: SalesDocumentCategory): string {
  const routeCategory =
    category === 'cottage'
      ? 'cottages'
      : category === 'others'
        ? 'others'
        : category
  return `/staff/invoices/${routeCategory}/`
}

export interface PushSubscriptionPayload {
  endpoint: string
  keys: {
    p256dh: string
    auth: string
  }
}

export class ApiError extends Error {
  readonly status: number

  constructor(
    message: string,
    status: number,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function isHtmlResponse(data: unknown, response: Response): boolean {
  const contentType = response.headers.get('content-type')?.toLowerCase() ?? ''
  return contentType.includes('text/html')
    || (typeof data === 'string' && /^\s*(?:<!doctype\s+html|<html\b)/i.test(data))
}

function formatError(data: unknown, response: Response, path: string): string {
  if (isHtmlResponse(data, response)) {
    const endpoint = new URL(`${API_BASE_URL}${path}`).pathname
    return `The API endpoint ${endpoint} returned an HTML page (HTTP ${response.status}). Check the API URL and backend logs.`
  }

  if (typeof data === 'string' && data) {
    return data
  }
  if (typeof data !== 'object' || data === null) {
    return 'The request could not be completed.'
  }

  if ('detail' in data && typeof data.detail === 'string') {
    return data.detail
  }

  const messages = Object.entries(data).flatMap(([field, value]) => {
    const items = Array.isArray(value) ? value : [value]
    return items
      .filter((item): item is string => typeof item === 'string')
      .map((item) => `${field}: ${item}`)
  })
  return messages.length
    ? messages.join(' ')
    : 'The request could not be completed.'
}

async function requestData<T>(
  path: string,
  token?: string,
  init: RequestInit = {},
  cacheMaxAgeMs = 0,
): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }
  if (token) headers.set('Authorization', `Token ${token}`)

  const cacheable = (init.method ?? 'GET').toUpperCase() === 'GET' && Boolean(token)
  if (cacheable && cacheMaxAgeMs > 0) {
    try {
      const cached = await readOfflineResponse<T>(token!, path)
      const cacheAge = cached ? Date.now() - cached.lastSyncedAt : -1
      if (cached && cacheAge >= 0 && cacheAge <= cacheMaxAgeMs) {
        return cached.value
      }
    } catch (cacheError) {
      console.error('Could not read the encrypted catalog cache.', cacheError)
    }
  }
  if (cacheable) beginOfflineSync()
  try {
    let response: Response
    try {
      response = await fetch(`${API_BASE_URL}${path}`, {
        ...init,
        headers,
      })
      setNetworkAvailable(true)
    } catch (requestError) {
      if (requestError instanceof TypeError) setNetworkAvailable(false)
      if (cacheable && requestError instanceof TypeError) {
        try {
          const cached = await readOfflineResponse<T>(token!, path)
          if (cached) return cached.value
        } catch (cacheError) {
          console.error('Could not read the encrypted offline response cache.', cacheError)
        }
      }
      throw requestError
    }

    if (response.status === 204) return undefined as T

    const text = await response.text()
    let data: unknown = text
    if (text) {
      try {
        data = JSON.parse(text) as unknown
      } catch {
        data = text
      }
    }

    if (isHtmlResponse(data, response)) {
      throw new ApiError(formatError(data, response, path), response.status)
    }

    if (!response.ok) {
      throw new ApiError(formatError(data, response, path), response.status)
    }

    if (cacheable && typeof data !== 'string') {
      try {
        await storeOfflineResponse(token!, path, data)
      } catch (cacheError) {
        console.error('Could not update the encrypted offline response cache.', cacheError)
      }
    }

    return data as T
  } finally {
    if (cacheable) endOfflineSync()
  }
}

async function request<T>(
  path: string,
  token?: string,
  init: RequestInit = {},
  cacheMaxAgeMs = 0,
): Promise<T> {
  const cacheable = (init.method ?? 'GET').toUpperCase() === 'GET' && Boolean(token)
  if (!cacheable) return requestData<T>(path, token, init, cacheMaxAgeMs)

  const requestKey = `${token}:${path}`
  const existing = inFlightRequests.get(requestKey)
  if (existing) return existing as Promise<T>

  const pending = requestData<T>(path, token, init, cacheMaxAgeMs)
  inFlightRequests.set(requestKey, pending)
  try {
    return await pending
  } finally {
    if (inFlightRequests.get(requestKey) === pending) {
      inFlightRequests.delete(requestKey)
    }
  }
}

async function developerRequest<T>(
  path: string,
  token?: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Developer ${token}`)

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    cache: 'no-store',
  })
  if (response.status === 204) return undefined as T
  const text = await response.text()
  let data: unknown = text
  if (text) {
    try {
      data = JSON.parse(text) as unknown
    } catch {
      data = text
    }
  }
  if (!response.ok || isHtmlResponse(data, response)) {
    throw new ApiError(formatError(data, response, path), response.status)
  }
  return data as T
}

async function invalidateCatalogCache(token: string, pathPrefix: string) {
  try {
    await clearOfflineResponses(token, pathPrefix)
  } catch (cacheError: unknown) {
    console.error(`Could not invalidate cached data for ${pathPrefix}.`, cacheError)
  }
}

async function requestAllPages<T>(
  path: string,
  token: string,
): Promise<Paginated<T>> {
  const apiUrl = new URL(API_BASE_URL, window.location.origin)
  const apiPath = apiUrl.pathname.replace(/\/+$/, '')
  const initialUrl = new URL(`${API_BASE_URL}${path}`, window.location.origin)
  initialUrl.searchParams.set('page_size', '100')
  let nextUrl: URL | null = initialUrl
  let count = 0
  const results: T[] = []
  const visited = new Set<string>()

  while (nextUrl) {
    if (
      nextUrl.origin !== apiUrl.origin ||
      (nextUrl.pathname !== apiPath && !nextUrl.pathname.startsWith(`${apiPath}/`))
    ) {
      throw new ApiError('The API returned an invalid pagination URL.', 0)
    }
    if (visited.has(nextUrl.href)) {
      throw new ApiError('The API returned a repeated pagination URL.', 0)
    }
    visited.add(nextUrl.href)

    const pathWithQuery: string = `${nextUrl.pathname.slice(apiPath.length)}${nextUrl.search}`
    const page: Paginated<T> = await request<Paginated<T>>(pathWithQuery, token)
    count = page.count
    results.push(...page.results)
    nextUrl = page.next
      ? new URL(page.next, `${apiUrl.href.replace(/\/+$/, '')}/`)
      : null
  }

  return { count, next: null, previous: null, results }
}

function jsonBody(value: unknown): string {
  return JSON.stringify(value)
}

function staffEmployeeBody(input: Record<string, unknown>, imageFile?: File) {
  if (!imageFile) return jsonBody(input)

  const body = new FormData()
  Object.entries(input).forEach(([key, value]) => {
    if (value === undefined || value === null) return
    body.append(key, Array.isArray(value) ? JSON.stringify(value) : String(value))
  })
  body.append('image_file', imageFile)
  return body
}

export function staffCommunicationSocketUrl(ticket: string): string {
  const apiUrl = new URL(API_BASE_URL, window.location.origin)
  const protocol = apiUrl.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${apiUrl.host}/ws/staff/communications/?ticket=${encodeURIComponent(ticket)}`
}

export const api = {
  developerLogin(username: string, password: string) {
    return developerRequest<DeveloperLoginResponse>(
      '/developer/auth/login/',
      undefined,
      { method: 'POST', body: jsonBody({ username, password }) },
    )
  },
  developerSession(token: string) {
    return developerRequest<DeveloperSessionInfo>(
      '/developer/auth/session/',
      token,
    )
  },
  developerLogout(token: string) {
    return developerRequest<void>(
      '/developer/auth/logout/',
      token,
      { method: 'POST' },
    )
  },
  developerHealth(token: string) {
    return developerRequest<DeveloperHealth>(
      '/developer/diagnostics/health/',
      token,
    )
  },
  developerErrors(
    token: string,
    filters: Record<string, string | undefined>,
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value)
    })
    return developerRequest<{
      events: DeveloperDiagnosticEvent[]
      count: number
    }>(`/developer/diagnostics/errors/?${params.toString()}`, token)
  },
  developerErrorDetail(token: string, eventId: number) {
    return developerRequest<DeveloperDiagnosticEventDetail>(
      `/developer/diagnostics/errors/${eventId}/`,
      token,
    )
  },
  resolveDeveloperError(token: string, eventId: number) {
    return developerRequest<DeveloperDiagnosticEvent>(
      `/developer/diagnostics/errors/${eventId}/`,
      token,
      { method: 'PATCH', body: jsonBody({ status: 'resolved' }) },
    )
  },
  developerApiMonitor(token: string) {
    return developerRequest<{
      requests: DeveloperDiagnosticEvent[]
      total: number
    }>('/developer/diagnostics/api/', token)
  },
  developerEndpoints(token: string) {
    return developerRequest<{ endpoints: DeveloperApiEndpoint[] }>(
      '/developer/diagnostics/endpoints/',
      token,
    )
  },
  developerDatabaseDiagnostics(token: string) {
    return developerRequest<DeveloperDatabaseDiagnostics>(
      '/developer/diagnostics/database/',
      token,
    )
  },
  developerConfiguration(token: string) {
    return developerRequest<DeveloperConfiguration>(
      '/developer/diagnostics/configuration/',
      token,
    )
  },
  developerSecurityOverview(token: string) {
    return request<DeveloperSecurityOverview>(
      '/staff/security/developer/',
      token,
    )
  },
  setDeveloperAccess(token: string, enabled: boolean) {
    return request<{
      access_enabled: boolean
      environment_enabled: boolean
    }>(
      '/staff/security/developer/access/',
      token,
      { method: 'POST', body: jsonBody({ enabled }) },
    )
  },
  revokeDeveloperSession(token: string, sessionReference: string) {
    return request<{ revoked: boolean }>(
      `/staff/security/developer/sessions/${encodeURIComponent(sessionReference)}/revoke/`,
      token,
      { method: 'POST' },
    )
  },
  reportFrontendDiagnostic(
    token: string,
    input: { message: string; stack_trace: string; source: string },
  ) {
    return request<{ recorded: boolean }>(
      '/staff/diagnostics/frontend-errors/',
      token,
      { method: 'POST', body: jsonBody(input) },
    )
  },
  staffReviews(
    token: string,
    filters: Record<string, string | number | undefined>,
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value))
    })
    return request<StaffReviewWorkspace>(
      `/staff/reviews/?${params.toString()}`,
      token,
    )
  },
  moderateReview(
    token: string,
    reviewId: number,
    status: CustomerReviewStatus,
  ) {
    return request<StaffReviewWorkspace['results'][number]>(
      `/staff/reviews/${reviewId}/`,
      token,
      { method: 'PATCH', body: jsonBody({ status }) },
    )
  },
  deleteReview(token: string, reviewId: number) {
    return request<void>(
      `/staff/reviews/${reviewId}/`,
      token,
      { method: 'DELETE' },
    )
  },
  reviewRequestOptions(token: string, search = '') {
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    return request<ReviewRequestOptions>(
      `/staff/review-requests/options/?${params.toString()}`,
      token,
    )
  },
  staffReviewRequests(token: string, filters: Record<string, string | undefined> = {}) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value)
    })
    return request<{ results: StaffReviewRequest[] }>(
      `/staff/review-requests/?${params.toString()}`,
      token,
    )
  },
  createReviewRequest(
    token: string,
    input: {
      customer_id?: number
      customer_name?: string
      email?: string
      phone?: string
      target_type: string
      target_id: number
      note?: string
    },
  ) {
    return request<StaffReviewRequest>(
      '/staff/review-requests/',
      token,
      { method: 'POST', body: jsonBody(input) },
    )
  },
  markReviewRequestSent(token: string, requestId: number) {
    return request<{ sent_at: string }>(
      `/staff/review-requests/${requestId}/sent/`,
      token,
      { method: 'POST', body: jsonBody({}) },
    )
  },
  customerDirectory(
    token: string,
    section: 'accounts' | 'guests',
    query = '',
    page = 1,
  ) {
    const params = new URLSearchParams({ section, page: String(page) })
    if (query) params.set('q', query)
    return request<Paginated<CustomerDirectoryRow>>(
      `/staff/customers/?${params.toString()}`,
      token,
    )
  },
  customerAccountDetails(token: string, profileId: number) {
    return request<CustomerDetails>(
      `/staff/customers/accounts/${profileId}/`,
      token,
    )
  },
  guestCustomerDetails(token: string, email: string) {
    return request<CustomerDetails>('/staff/customers/guest-detail/', token, {
      method: 'POST',
      body: jsonBody({ email }),
    })
  },
  eraseCustomer(
    token: string,
    details: { profile_id?: number; email: string; confirmation: string },
  ) {
    return request<CustomerErasureResult>('/staff/customers/erase/', token, {
      method: 'POST',
      body: jsonBody(details),
    })
  },
  websiteTraffic(token: string, days: 7 | 30 | 90) {
    return request<WebsiteTrafficDashboardData>(
      `/staff/analytics/traffic/?days=${days}`,
      token,
    )
  },
  login(username: string, password: string) {
    return request<LoginResponse>('/auth/token/', undefined, {
      method: 'POST',
      body: jsonBody({ username, password }),
    })
  },
  redeemStaffLoginHandoff(code: string) {
    return request<LoginResponse>('/auth/staff-handoff/exchange/', undefined, {
      method: 'POST',
      body: jsonBody({ code }),
    })
  },
  requestStaffPasswordReset(email: string) {
    return request<{ detail: string }>('/auth/password-reset/', undefined, {
      method: 'POST',
      body: jsonBody({ email }),
    })
  },
  confirmStaffPasswordReset(uid: string, token: string, newPassword: string) {
    return request<{ detail: string }>(
      '/auth/password-reset/confirm/',
      undefined,
      {
        method: 'POST',
        body: jsonBody({ uid, token, new_password: newPassword }),
      },
    )
  },
  logout(token: string) {
    return request<void>('/auth/logout/', token, { method: 'POST' })
  },
  staffAccount(token: string) {
    return request<StaffAccount>('/staff/account/', token)
  },
  pushVapidPublicKey(token: string) {
    return request<{ public_key: string }>('/staff/push/vapid-public-key/', token)
  },
  savePushSubscription(token: string, subscription: PushSubscriptionPayload) {
    return request<{ enabled: boolean }>('/staff/push/subscriptions/', token, {
      method: 'POST',
      body: jsonBody(subscription),
    })
  },
  deletePushSubscription(token: string, endpoint: string) {
    return request<void>('/staff/push/subscriptions/', token, {
      method: 'DELETE',
      body: jsonBody({ endpoint }),
    })
  },
  staffNotifications(
    token: string,
    filters: {
      status?: 'all' | 'unread' | 'read'
      category?: StaffNotificationCategory | ''
      q?: string
      page?: number
      page_size?: number
    } = {},
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value))
    })
    return request<StaffNotificationPage>(
      `/staff/notifications/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  markStaffNotificationRead(token: string, notificationId: number) {
    return request<{ id: number; read: boolean }>(
      `/staff/notifications/${notificationId}/read/`,
      token,
      { method: 'POST', body: jsonBody({}) },
    )
  },
  markAllStaffNotificationsRead(token: string) {
    return request<{ updated: number }>(
      '/staff/notifications/mark-all-read/',
      token,
      { method: 'POST', body: jsonBody({}) },
    )
  },
  staffNotificationPreferences(token: string) {
    return request<StaffNotificationPreferences>(
      '/staff/notifications/preferences/',
      token,
    )
  },
  updateStaffNotificationPreferences(
    token: string,
    preferences: Partial<Pick<
      StaffNotificationPreferences,
      | 'enabled_categories'
      | 'in_app_enabled'
      | 'push_enabled'
      | 'sound_enabled'
      | 'reminder_interval_hours'
    >>,
  ) {
    return request<StaffNotificationPreferences>(
      '/staff/notifications/preferences/',
      token,
      { method: 'PATCH', body: jsonBody(preferences) },
    )
  },
  staffNotificationActivity(token: string) {
    return request<StaffNotificationActivityPage>(
      '/staff/notifications/activity/?page=1&page_size=30',
      token,
    )
  },
  staffAnnouncements(token: string) {
    return request<StaffAnnouncementWorkspace>(
      '/staff/purchasing/announcements/',
      token,
    )
  },
  createStaffAnnouncement(
    token: string,
    announcement: {
      title: string
      message: string
      priority: 'normal' | 'important' | 'urgent'
      audience: 'all' | 'departments' | 'employees'
      department_ids: number[]
      employee_ids: number[]
      publish_at?: string
    },
  ) {
    return request<StaffAnnouncement>(
      '/staff/purchasing/announcements/',
      token,
      { method: 'POST', body: jsonBody(announcement) },
    )
  },
  updateStaffAccount(
    token: string,
    updates: Pick<StaffAccount, 'email' | 'first_name' | 'last_name'>,
  ) {
    return request<StaffAccount>('/staff/account/', token, {
      method: 'PATCH',
      body: jsonBody(updates),
    })
  },
  changeStaffPassword(token: string, currentPassword: string, newPassword: string) {
    return request<{ token: string }>('/staff/account/password/', token, {
      method: 'POST',
      body: jsonBody({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    })
  },
  verifyStaffPassword(token: string, currentPassword: string) {
    return request<void>('/staff/account/password/verify/', token, {
      method: 'POST',
      body: jsonBody({ current_password: currentPassword }),
    })
  },
  staffUsers(token: string) {
    return request<StaffUser[]>('/staff/accounts/', token)
  },
  staffAccountRoles(token: string) {
    return request<StaffRole[]>('/staff/account-roles/', token)
  },
  staffRolePageAccess(token: string) {
    return request<StaffRolePageAccess>('/staff/account-roles/page-access/', token)
  },
  createStaffRole(token: string, input: StaffRoleCreateInput) {
    return request<StaffRole>('/staff/account-roles/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  updateStaffRolePageAccess(token: string, roleId: number, pages: string[]) {
    return request<StaffRole>(`/staff/account-roles/${roleId}/page-access/`, token, {
      method: 'PUT',
      body: jsonBody({ pages }),
    })
  },
  staffPageAccess(token: string) {
    return request<StaffPageAccess>('/staff/page-access/', token)
  },
  transactionalDataSummary(token: string) {
    return request<TransactionalDataSummary>('/staff/data-management/', token)
  },
  purgeTransactionalData(token: string, confirmation: string) {
    return request<TransactionalDataPurgeResult>('/staff/data-management/', token, {
      method: 'POST',
      body: jsonBody({ confirmation }),
    })
  },
  createStaffUser(token: string, input: StaffCreateInput) {
    return request<TemporaryPasswordResponse>('/staff/accounts/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  setStaffUserActive(token: string, id: number, isActive: boolean) {
    return request<StaffUser>(`/staff/accounts/${id}/`, token, {
      method: 'PATCH',
      body: jsonBody({ is_active: isActive }),
    })
  },
  updateStaffUser(
    token: string,
    id: number,
    updates: Partial<Pick<StaffUser, 'is_active' | 'roles'>>,
  ) {
    return request<StaffUser>(`/staff/accounts/${id}/`, token, {
      method: 'PATCH',
      body: jsonBody(updates),
    })
  },
  deleteStaffUser(token: string, id: number) {
    return request<void>(`/staff/accounts/${id}/`, token, {
      method: 'DELETE',
    })
  },
  resetStaffUserPassword(token: string, id: number) {
    return request<TemporaryPasswordResponse>(
      `/staff/accounts/${id}/reset-password/`,
      token,
      { method: 'POST' },
    )
  },
  systemSettings(token: string) {
    return request<SystemConfigurationResponse>('/staff/settings/', token)
  },
  saveSystemSettings(
    token: string,
    updates: Partial<SystemConfiguration> | FormData,
  ) {
    return request<SystemConfigurationResponse>('/staff/settings/', token, {
      method: 'PATCH',
      body: updates instanceof FormData ? updates : jsonBody(updates),
    })
  },
  systemSettingsAudit(token: string, category?: string) {
    const query = category ? `?category=${encodeURIComponent(category)}` : ''
    return request<SettingsAuditEntry[]>(`/staff/settings/audit/${query}`, token)
  },
  dashboard(token: string) {
    return request<DashboardData>('/staff/dashboard/', token)
  },
  posCatalog(token: string) {
    return request<{ products: POSProduct[] }>('/staff/pos/catalog/', token)
  },
  posResolve(token: string, code: string) {
    return request<POSResolveResponse>('/staff/pos/resolve/', token, {
      method: 'POST',
      body: jsonBody({ code }),
    })
  },
  posCheckout(token: string, input: POSCheckoutInput) {
    return request<POSCheckoutResponse>('/staff/pos/checkout/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  labelBatches(token: string, query = '') {
    return request<{ batches: LabelBatch[] }>(
      `/staff/labels/batches/${query}`,
      token,
    )
  },
  createLabelBatch(
    token: string,
    input: {
      product: number
      code_type: LabelBatch['code_type']
      template: string
      quantity: number
      label_width_mm: number
      label_height_mm: number
      displayed_price_ugx: number
      batch_number?: string
      expiry_date?: string
    },
  ) {
    return request<LabelBatch>('/staff/labels/batches/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  reprintLabelBatch(
    token: string,
    batchId: number,
    input: { quantity: number; reason: string },
  ) {
    return request<LabelBatch>(
      `/staff/labels/batches/${batchId}/reprint/`,
      token,
      { method: 'POST', body: jsonBody(input) },
    )
  },
  reconcileLabelBatch(
    token: string,
    batchId: number,
    input: { action: string; quantity: number; reason?: string },
  ) {
    return request<LabelBatch & { accounted_quantity: number }>(
      `/staff/labels/batches/${batchId}/reconcile/`,
      token,
      { method: 'POST', body: jsonBody(input) },
    )
  },
  labelItemAction(
    token: string,
    input: { identifier: string; action: string; reason?: string },
  ) {
    return request<{
      identifier: string
      status: string
      product: { id: number; name: string }
    }>('/staff/labels/items/action/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  resolveLabelCode(token: string, code: string) {
    return request<LabelResolveResponse>('/staff/labels/resolve/', token, {
      method: 'POST',
      body: jsonBody({ code }),
    })
  },
  async downloadLabelPdf(token: string, batchId: number) {
    const path = `/staff/labels/batches/${batchId}/pdf/`
    const headers = new Headers({ Accept: DOWNLOAD_ACCEPT })
    headers.set('Authorization', `Token ${token}`)
    const response = await fetch(`${API_BASE_URL}${path}`, { headers })
    if (!response.ok) {
      const text = await response.text()
      let data: unknown = text
      if (text) {
        try {
          data = JSON.parse(text) as unknown
        } catch {
          data = text
        }
      }
      throw new ApiError(formatError(data, response, path), response.status)
    }
    return response.blob()
  },
  unreadChats(token: string) {
    return request<{ count: number }>('/staff/chats/unread/', token)
  },
  unreadReservations(token: string) {
    return request<{ count: number }>('/staff/reservations/unread/', token)
  },
  markReservationsRead(token: string) {
    return request<{ marked_read: number }>('/staff/reservations/mark-read/', token, {
      method: 'POST',
      body: jsonBody({}),
    })
  },
  staffCommunicationSettings(token: string) {
    return request<StaffCommunicationSettings>('/staff/communications/settings/', token)
  },
  saveStaffCommunicationSettings(
    token: string,
    input: { messaging_enabled?: boolean },
  ) {
    return request<StaffCommunicationSettings>(
      '/staff/communications/settings/',
      token,
      { method: 'PATCH', body: jsonBody(input) },
    )
  },
  staffCommunicationSocketTicket(token: string) {
    return request<StaffCommunicationSocketTicket>(
      '/staff/communications/socket-ticket/',
      token,
      { method: 'POST', body: jsonBody({}) },
    )
  },
  staffCommunicationDirectory(token: string, query = '') {
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    const search = params.toString()
    return request<StaffCommunicationUser[]>(
      `/staff/communications/directory/${search ? `?${search}` : ''}`,
      token,
    )
  },
  staffCommunicationConversations(token: string) {
    return request<StaffCommunicationConversation[]>(
      '/staff/communications/conversations/',
      token,
    )
  },
  staffCommunicationAdminConversations(token: string) {
    return request<StaffCommunicationAdminConversation[]>(
      '/staff/communications/admin/conversations/',
      token,
    )
  },
  deleteStaffCommunicationConversation(token: string, conversationId: string) {
    return request<void>(
      `/staff/communications/admin/conversations/${conversationId}/`,
      token,
      { method: 'DELETE' },
    )
  },
  startStaffConversation(token: string, userId: number) {
    return request<StaffCommunicationConversation>(
      '/staff/communications/conversations/',
      token,
      { method: 'POST', body: jsonBody({ user_id: userId }) },
    )
  },
  staffCommunicationMessages(
    token: string,
    conversationId: string,
    options: { before?: number; limit?: number } = {},
  ) {
    const params = new URLSearchParams()
    if (options.before) params.set('before', String(options.before))
    if (options.limit) params.set('limit', String(options.limit))
    const search = params.toString()
    return request<{
      messages: StaffCommunicationMessage[]
      has_more: boolean
      next_before: number | null
    }>(
      `/staff/communications/conversations/${conversationId}/messages/${search ? `?${search}` : ''}`,
      token,
    )
  },
  sendStaffMessage(token: string, conversationId: string, content: string) {
    return request<StaffCommunicationMessage>(
      `/staff/communications/conversations/${conversationId}/messages/`,
      token,
      { method: 'POST', body: jsonBody({ content }) },
    )
  },
  markStaffConversationRead(token: string, conversationId: string) {
    return request<{ read_at: string }>(
      `/staff/communications/conversations/${conversationId}/read/`,
      token,
      { method: 'POST', body: jsonBody({}) },
    )
  },
  staffCommunicationUnread(token: string) {
    return request<{ unread_count: number }>('/staff/communications/unread/', token)
  },
  staffCommunicationPresence(token: string) {
    return request<StaffCommunicationPresence>('/staff/communications/presence/', token)
  },
  updateStaffCommunicationPresence(token: string, status: StaffCommunicationPresence['status']) {
    return request<StaffCommunicationPresence>(
      '/staff/communications/presence/',
      token,
      { method: 'PATCH', body: jsonBody({ status }) },
    )
  },
  staffCommunicationPreferences(token: string) {
    return request<StaffCommunicationPreferences>(
      '/staff/communications/preferences/',
      token,
    )
  },
  updateStaffCommunicationPreferences(token: string, input: Partial<StaffCommunicationPreferences>) {
    return request<StaffCommunicationPreferences>(
      '/staff/communications/preferences/',
      token,
      { method: 'PATCH', body: jsonBody(input) },
    )
  },
  chatConversations(token: string) {
    return request<ChatConversation[]>('/staff/chats/', token)
  },
  chatMessages(token: string, conversationId: number) {
    return request<{ conversation: Pick<ChatConversation, 'id' | 'guest_name' | 'email'>; messages: ChatMessage[] }>(
      `/staff/chats/${conversationId}/messages/`,
      token,
    )
  },
  sendChatMessage(token: string, conversationId: number, body: string) {
    return request<ChatMessage>(`/staff/chats/${conversationId}/messages/send/`, token, {
      method: 'POST',
      body: jsonBody({ body }),
    })
  },
  supportTickets(token: string, page = 1) {
    const params = new URLSearchParams({ page: String(page) })
    return request<Paginated<SupportTicket>>(
      `/staff/support-tickets/?${params.toString()}`,
      token,
    )
  },
  serviceInquiries(
    token: string,
    page = 1,
    serviceType?: ServiceInquiryType,
  ) {
    const params = new URLSearchParams({ page: String(page) })
    if (serviceType) params.set('service_type', serviceType)
    return request<Paginated<ServiceInquiry>>(
      `/staff/service-inquiries/?${params.toString()}`,
      token,
    )
  },
  orders(
    token: string,
    filters: {
      status?: string
      query?: string
      date?: string
      month?: string
    } = {},
  ) {
    const params = new URLSearchParams()
    if (filters.status && filters.status !== 'all') {
      params.set('status', filters.status)
    }
    if (filters.query) params.set('q', filters.query)
    if (filters.date) params.set('date', filters.date)
    if (filters.month) params.set('month', filters.month)
    const suffix = params.size ? `?${params.toString()}` : ''
    return request<Order[]>(`/staff/orders/${suffix}`, token)
  },
  externalOrderMenu(token: string) {
    return request<{
      products: ExternalMenuProduct[]
      locations: ExternalInventoryLocation[]
    }>('/staff/purchasing/external-orders/menu/', token)
  },
  externalOrders(
    token: string,
    filters: { status?: string; query?: string; start?: string; end?: string } = {},
  ) {
    const params = new URLSearchParams()
    if (filters.status && filters.status !== 'all') params.set('status', filters.status)
    if (filters.query) params.set('q', filters.query)
    if (filters.start) params.set('start', filters.start)
    if (filters.end) params.set('end', filters.end)
    const suffix = params.size ? `?${params.toString()}` : ''
    return request<ExternalBusinessOrder[]>(
      `/staff/purchasing/external-orders/${suffix}`,
      token,
    )
  },
  createExternalOrder(token: string, input: Record<string, unknown>) {
    return request<ExternalBusinessOrder>('/staff/purchasing/external-orders/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  externalOrderDetail(token: string, id: number) {
    return request<ExternalBusinessOrder>(
      `/staff/purchasing/external-orders/${id}/`,
      token,
    )
  },
  externalOrderAction(
    token: string,
    id: number,
    action: 'confirm' | 'prepare' | 'ready' | 'cancel',
    input: Record<string, unknown> = {},
  ) {
    return request<ExternalBusinessOrder>(
      `/staff/purchasing/external-orders/${id}/${action}/`,
      token,
      { method: 'POST', body: jsonBody(input) },
    )
  },
  createExternalOrderDelivery(
    token: string,
    id: number,
    input: Record<string, unknown>,
  ) {
    return request<ExternalBusinessOrder>(
      `/staff/purchasing/external-orders/${id}/deliveries/`,
      token,
      { method: 'POST', body: jsonBody(input) },
    )
  },
  confirmExternalOrderDelivery(
    token: string,
    id: number,
    deliveryId: number,
    receivedBy: string,
  ) {
    return request<ExternalBusinessOrder>(
      `/staff/purchasing/external-orders/${id}/deliveries/${deliveryId}/confirm/`,
      token,
      { method: 'POST', body: jsonBody({ received_by: receivedBy }) },
    )
  },
  externalOrderReport(
    token: string,
    filters: { start?: string; end?: string } = {},
  ) {
    const params = new URLSearchParams()
    if (filters.start) params.set('start', filters.start)
    if (filters.end) params.set('end', filters.end)
    const suffix = params.size ? `?${params.toString()}` : ''
    return request<ExternalOrderReport>(
      `/staff/purchasing/external-orders/reports/${suffix}`,
      token,
    )
  },
  async downloadExternalOrderInvoice(token: string, id: number) {
    const response = await fetch(
      `${API_BASE_URL}/staff/purchasing/external-orders/${id}/invoice.pdf`,
      { headers: new Headers({ Accept: DOWNLOAD_ACCEPT, Authorization: `Token ${token}` }) },
    )
    if (!response.ok) throw new ApiError('Could not download the external order invoice.', response.status)
    return response.blob()
  },
  async downloadExternalOrderReport(
    token: string,
    filters: { start?: string; end?: string },
    format: 'csv' | 'xlsx' | 'pdf',
  ) {
    const params = new URLSearchParams()
    if (filters.start) params.set('start', filters.start)
    if (filters.end) params.set('end', filters.end)
    params.set('export', format)
    const response = await fetch(
      `${API_BASE_URL}/staff/purchasing/external-orders/reports/?${params}`,
      { headers: new Headers({ Accept: '*/*', Authorization: `Token ${token}` }) },
    )
    if (!response.ok) throw new ApiError('Could not export external order reports.', response.status)
    return response.blob()
  },
  archiveOrders(token: string, ids: number[]) {
    return request<{ archived_count: number }>('/staff/orders/', token, {
      method: 'DELETE',
      body: jsonBody({ ids }),
    })
  },
  updateOrder(
    token: string,
    id: number,
    updates: {
      status?: OrderStatus
      cancellation_reason?: string
    },
  ) {
    return request<Pick<Order, 'status'>>(`/staff/orders/${id}/`, token, {
      method: 'PATCH',
      body: jsonBody(updates),
    })
  },
  recordPayment(token: string, input: PaymentRecordInput) {
    return request<PaymentRecordResponse>('/staff/payments/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  paymentReceipts(
    token: string,
    filters: {
      query?: string
      status?: PaymentReceipt['payment_status'] | 'all'
      startDate?: string
      endDate?: string
      page?: number
    } = {},
  ) {
    const params = new URLSearchParams()
    if (filters.query) params.set('q', filters.query)
    if (filters.status && filters.status !== 'all') params.set('status', filters.status)
    if (filters.startDate) params.set('start_date', filters.startDate)
    if (filters.endDate) params.set('end_date', filters.endDate)
    if (filters.page) params.set('page', String(filters.page))
    const suffix = params.size ? `?${params.toString()}` : ''
    return request<Paginated<PaymentReceipt>>(
      `/staff/payment-receipts/${suffix}`,
      token,
    )
  },
  salesDocuments(
    token: string,
    category: SalesDocumentCategory,
    filters: { query?: string; documentType?: 'invoice' | 'receipt'; page?: number } = {},
  ) {
    const params = new URLSearchParams()
    if (filters.query) params.set('q', filters.query)
    if (filters.documentType) params.set('document_type', filters.documentType)
    if (filters.page) params.set('page', String(filters.page))
    const suffix = params.size ? `?${params.toString()}` : ''
    return request<Paginated<SalesDocument>>(
      `${salesDocumentPath(category)}${suffix}`,
      token,
    )
  },
  invoiceResponsiblePeople(token: string) {
    return request<InvoiceResponsiblePerson[]>(
      '/staff/invoices/others/responsible-people/',
      token,
    )
  },
  createSalesDocument(
    token: string,
    category: SalesDocumentCategory,
    input: SalesDocumentInput,
  ) {
    return request<SalesDocument>(salesDocumentPath(category), token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  deleteSalesDocument(
    token: string,
    category: SalesDocumentCategory,
    documentId: number,
  ) {
    return request<void>(
      `${salesDocumentPath(category)}${documentId}/`,
      token,
      { method: 'DELETE' },
    )
  },
  resendCottageInvoiceEmail(token: string, documentId: number) {
    return request<SalesDocument>(
      `/staff/invoices/cottages/${documentId}/resend-email/`,
      token,
      { method: 'POST' },
    )
  },
  resendSalesDocumentInvoiceEmail(
    token: string,
    category: SalesDocumentCategory,
    documentId: number,
  ) {
    const routeCategory = category === 'cottage'
      ? 'cottages'
      : category === 'others'
        ? 'others'
        : 'cottages'
    return request<SalesDocument>(
      `/staff/invoices/${routeCategory}/${documentId}/resend-email/`,
      token,
      { method: 'POST' },
    )
  },
  outgoingEmails(
    token: string,
    filters: {
      status?: 'sending' | 'sent' | 'failed'
      q?: string
      page?: number
      page_size?: number
    } = {},
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value))
    })
    return request<Paginated<OutgoingEmail>>(
      `/staff/outgoing-emails/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  outgoingEmailDrafts(
    token: string,
    filters: { q?: string; page?: number; page_size?: number } = {},
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value))
    })
    return request<Paginated<OutgoingEmailDraft>>(
      `/staff/outgoing-emails/drafts/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  outgoingEmail(token: string, emailId: number) {
    return request<OutgoingEmail>(
      `/staff/outgoing-emails/${emailId}/`,
      token,
    )
  },
  outgoingEmailDraft(token: string, draftId: number) {
    return request<OutgoingEmailDraft>(
      `/staff/outgoing-emails/drafts/${draftId}/`,
      token,
    )
  },
  saveOutgoingEmailDraft(
    token: string,
    draftId: number | null,
    body: FormData,
  ) {
    const path = draftId
      ? `/staff/outgoing-emails/drafts/${draftId}/`
      : '/staff/outgoing-emails/drafts/'
    return request<OutgoingEmailDraft>(path, token, {
      method: draftId ? 'PATCH' : 'POST',
      body,
    })
  },
  deleteOutgoingEmailDraft(token: string, draftId: number) {
    return request<void>(
      `/staff/outgoing-emails/drafts/${draftId}/`,
      token,
      { method: 'DELETE' },
    )
  },
  sendOutgoingEmail(
    token: string,
    body: FormData,
    requestId: string,
    draftId?: number | null,
  ) {
    const path = draftId
      ? `/staff/outgoing-emails/drafts/${draftId}/send/`
      : '/staff/outgoing-emails/send/'
    return request<OutgoingEmail>(path, token, {
      method: 'POST',
      headers: { 'Idempotency-Key': requestId },
      body,
    })
  },
  retryOutgoingEmail(token: string, emailId: number) {
    return request<OutgoingEmail>(
      `/staff/outgoing-emails/${emailId}/retry/`,
      token,
      { method: 'POST' },
    )
  },
  async downloadOutgoingEmailAttachment(
    token: string,
    emailId: number,
    attachmentId: number,
  ) {
    const path = `/staff/outgoing-emails/${emailId}/attachments/${attachmentId}/download/`
    const headers = new Headers({ Accept: DOWNLOAD_ACCEPT })
    headers.set('Authorization', `Token ${token}`)
    const response = await fetch(`${API_BASE_URL}${path}`, { headers })
    if (!response.ok) {
      const text = await response.text()
      let data: unknown = text
      if (text) {
        try {
          data = JSON.parse(text) as unknown
        } catch {
          data = text
        }
      }
      throw new ApiError(formatError(data, response, path), response.status)
    }
    return response.blob()
  },
  async downloadPaymentReceipt(token: string, paymentId: number) {
    const headers = new Headers({ Accept: DOWNLOAD_ACCEPT })
    headers.set('Authorization', `Token ${token}`)
    const response = await fetch(
      `${API_BASE_URL}/staff/payment-receipts/${paymentId}/download/`,
      { headers },
    )
    if (!response.ok) {
      const text = await response.text()
      let data: unknown = text
      if (text) {
        try {
          data = JSON.parse(text) as unknown
        } catch {
          data = text
        }
      }
      throw new ApiError(
        formatError(data, response, `/staff/payment-receipts/${paymentId}/download/`),
        response.status,
      )
    }
    return response.blob()
  },
  resendPaymentReceipt(token: string, paymentId: number) {
    return request<{ detail: string }>(
      `/staff/payment-receipts/${paymentId}/resend/`,
      token,
      { method: 'POST' },
    )
  },
  products(token: string, categoryId?: number) {
    const path = categoryId === undefined
      ? '/staff/products/'
      : `/staff/products/?category=${categoryId}`
    return request<Product[]>(path, token, {}, CATALOG_CACHE_MAX_AGE_MS)
  },
  async saveProduct(token: string, input: ProductInput, id?: number, imageFile?: File) {
    const path = id ? `/staff/products/${id}/` : '/staff/products/'
    let body: BodyInit = jsonBody(input)
    if (imageFile) {
      const form = new FormData()
      Object.entries(input).forEach(([key, value]) => {
        if (Array.isArray(value)) {
          form.set(key, JSON.stringify(value))
        } else {
          form.append(key, String(value))
        }
      })
      form.append('image_file', imageFile)
      body = form
    }
    const product = await request<Product>(path, token, {
      method: id ? 'PATCH' : 'POST',
      body,
    })
    await invalidateCatalogCache(token, '/staff/products/')
    return product
  },
  async deleteProduct(token: string, id: number) {
    await request<void>(`/staff/products/${id}/`, token, { method: 'DELETE' })
    await invalidateCatalogCache(token, '/staff/products/')
  },
  inventoryOverview(token: string) {
    return request<InventoryOverviewSummary>('/staff/purchasing/inventory/overview/', token)
  },
  inventoryStock(token: string) {
    return request<any[]>('/staff/purchasing/inventory/stock/', token)
  },
  createInventoryStockItem(
    token: string,
    input: Record<string, unknown>,
    imageFile?: File,
  ) {
    let body: BodyInit = jsonBody(input)
    if (imageFile) {
      const form = new FormData()
      Object.entries(input).forEach(([key, value]) => {
        if (value !== undefined && value !== null) form.append(key, String(value))
      })
      form.append('image_file', imageFile)
      body = form
    }
    return request<any>('/staff/purchasing/inventory/stock/', token, {
      method: 'POST',
      body,
    })
  },
  inventoryStockDetail(token: string, id: number) {
    return request<any>(`/staff/purchasing/inventory/stock/${id}/`, token)
  },
  updateInventoryStockItem(token: string, id: number, input: Record<string, unknown>) {
    return request<any>(`/staff/purchasing/inventory/stock/${id}/`, token, {
      method: 'PATCH',
      body: jsonBody(input),
    })
  },
  async downloadInventoryStock(
    token: string,
    filters: Record<string, string | undefined>,
    format: 'csv' | 'xlsx' | 'pdf',
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value)
    })
    params.set('export', format)
    const response = await fetch(
      `${API_BASE_URL}/staff/purchasing/inventory/stock/?${params}`,
      { headers: new Headers({ Accept: '*/*', Authorization: `Token ${token}` }) },
    )
    if (!response.ok) throw new ApiError('Could not export stock management data.', response.status)
    return response.blob()
  },
  inventoryLocations(token: string) {
    return request<any[]>('/staff/purchasing/inventory/locations/', token)
  },
  createInventoryLocation(
    token: string,
    input: { name: string; code: string; location_type: string },
  ) {
    return request<{
      id: number
      name: string
      code: string
      location_type: string
      is_active: boolean
    }>('/staff/purchasing/inventory/locations/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  inventoryUnitConversions(token: string) {
    return request<any>('/staff/purchasing/inventory/unit-conversions/', token)
  },
  inventoryStockTaking(token: string) {
    return request<any[]>('/staff/purchasing/inventory/stock-taking/', token)
  },
  createInventoryStockTaking(token: string, input: Record<string, unknown>) {
    return request<any>('/staff/purchasing/inventory/stock-taking/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  inventoryStockTakingAction(token: string, id: number, action: 'submit' | 'approve' | 'cancel') {
    return request<any>(`/staff/purchasing/inventory/stock-taking/${id}/${action}/`, token, {
      method: 'POST',
      body: jsonBody({}),
    })
  },
  inventoryMovements(
    token: string,
    filters: Record<string, string | number | undefined> = {},
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value))
    })
    return request<any>(
      `/staff/purchasing/inventory/movements/?${params}`,
      token,
    )
  },
  inventoryMovementDetail(token: string, reference: string) {
    return request<any>(
      `/staff/purchasing/inventory/movements/${encodeURIComponent(reference)}/`,
      token,
    )
  },
  inventoryStockTransfer(token: string, input: Record<string, unknown>) {
    return request<any>('/staff/purchasing/inventory/transfers/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  inventoryCustomerReturn(token: string, input: Record<string, unknown>) {
    return request<any>('/staff/purchasing/inventory/customer-returns/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  async downloadInventoryMovements(
    token: string,
    filters: Record<string, string | number | undefined>,
    format: 'csv' | 'xlsx' | 'pdf',
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value))
    })
    params.set('export', format)
    const response = await fetch(
      `${API_BASE_URL}/staff/purchasing/inventory/movements/?${params}`,
      {
        headers: new Headers({
          Accept: DOWNLOAD_ACCEPT,
          Authorization: `Token ${token}`,
        }),
      },
    )
    if (!response.ok) {
      const text = await response.text()
      let data: unknown = text
      if (text) {
        try {
          data = JSON.parse(text) as unknown
        } catch {
          data = text
        }
      }
      throw new ApiError(
        formatError(data, response, '/staff/purchasing/inventory/movements/'),
        response.status,
      )
    }
    return response.blob()
  },
  inventoryMovement(token: string, input: any) {
    return request<any>('/staff/purchasing/inventory/movement/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  inventoryRecipes(token: string, productId?: number, includeInactive = false) {
    const params = new URLSearchParams()
    if (productId !== undefined) params.set('product', String(productId))
    if (includeInactive) params.set('include_inactive', 'true')
    return request<InventoryRecipe[]>(
      `/staff/purchasing/inventory/recipes/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  inventoryRecipe(token: string, id: number) {
    return request<InventoryRecipe>(
      `/staff/purchasing/inventory/recipes/${id}/`,
      token,
    )
  },
  saveInventoryRecipe(
    token: string,
    input: Record<string, unknown>,
    id?: number,
  ) {
    return request<InventoryRecipe>(
      `/staff/purchasing/inventory/recipes/${id ? `${id}/` : ''}`,
      token,
      {
        method: id ? 'PATCH' : 'POST',
        body: jsonBody(input),
      },
    )
  },
  deleteInventoryRecipe(token: string, id: number) {
    return request<void>(`/staff/purchasing/inventory/recipes/${id}/`, token, {
      method: 'DELETE',
    })
  },
  inventoryRecipeDashboard(token: string) {
    return request<InventoryRecipeDashboard>(
      '/staff/purchasing/inventory/recipes/dashboard/',
      token,
    )
  },
  inventoryRecipeIngredients(token: string, query = '') {
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    return request<InventoryRecipeIngredientRow[]>(
      `/staff/purchasing/inventory/recipes/ingredients/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  inventoryRecipeIngredientOptions(token: string, query = '', ids: number[] = []) {
    const params = new URLSearchParams({ picker: 'true' })
    if (query.trim()) params.set('q', query.trim())
    if (ids.length) params.set('ids', ids.join(','))
    return request<InventoryRecipeIngredientOption[]>(
      `/staff/purchasing/inventory/recipes/ingredients/?${params}`,
      token,
    )
  },
  createInventoryRecipeIngredient(
    token: string,
    input: (Partial<PurchasingItem> & {
      opening_quantity?: string
      opening_unit_cost_ugx?: string
    }) | FormData,
  ) {
    return request<PurchasingItem>(
      '/staff/purchasing/inventory/recipes/ingredients/',
      token,
      {
        method: 'POST',
        body: input instanceof FormData ? input : jsonBody(input),
      },
    )
  },
  inventoryRecipeIngredientUsage(token: string, itemId: number) {
    return request<any>(
      `/staff/purchasing/inventory/recipes/ingredients/${itemId}/usage/`,
      token,
    )
  },
  inventoryRecipeReport(
    token: string,
    filters: Record<string, string | number | undefined>,
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value))
    })
    return request<InventoryRecipeReport>(
      `/staff/purchasing/inventory/recipes/reports/?${params}`,
      token,
    )
  },
  async downloadInventoryRecipeReport(
    token: string,
    filters: Record<string, string | number | undefined>,
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value))
    })
    const response = await fetch(
      `${API_BASE_URL}/staff/purchasing/inventory/recipes/reports/?${params}`,
      {
        headers: new Headers({
          Accept: DOWNLOAD_ACCEPT,
          Authorization: `Token ${token}`,
        }),
      },
    )
    if (!response.ok) {
      const text = await response.text()
      let data: unknown = text
      if (text) {
        try {
          data = JSON.parse(text) as unknown
        } catch {
          data = text
        }
      }
      throw new ApiError(
        formatError(data, response, '/staff/purchasing/inventory/recipes/reports/'),
        response.status,
      )
    }
    return response.blob()
  },
  inventoryLoss(token: string, input: any) {
    return request<any>('/staff/purchasing/inventory/loss/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  inventoryReport(token: string, filters: InventoryReportFilters) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value)
    })
    return request<InventoryReport>(
      `/staff/purchasing/inventory/reports/?${params}`,
      token,
    )
  },
  inventoryReportTransactions(
    token: string,
    filters: InventoryReportFilters,
    row: InventoryReportRow,
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value)
    })
    const itemId = row.item_id
    const productId = row.product_id
    const transactionId = row.transaction_id
    if (itemId) params.set('item_id', String(itemId))
    if (productId) params.set('product_id', String(productId))
    if (transactionId) params.set('transaction_id', String(transactionId))
    return request<Paginated<InventoryReportRow> | InventoryReportRow[]>(
      `/staff/purchasing/inventory/report-transactions/?${params}`,
      token,
    )
  },
  async downloadInventoryReport(
    token: string,
    filters: InventoryReportFilters,
    format: 'xlsx' | 'pdf',
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value)
    })
    params.set('export', format)
    const response = await fetch(
      `${API_BASE_URL}/staff/purchasing/inventory/reports/?${params}`,
      { headers: new Headers({ Accept: DOWNLOAD_ACCEPT, Authorization: `Token ${token}` }) },
    )
    if (!response.ok) {
      const text = await response.text()
      let data: unknown = text
      if (text) {
        try {
          data = JSON.parse(text) as unknown
        } catch {
          data = text
        }
      }
      throw new ApiError(
        formatError(data, response, '/staff/purchasing/inventory/reports/'),
        response.status,
      )
    }
    return response.blob()
  },
  categories(token: string) {
    return request<Category[]>('/staff/categories/', token, {}, CATALOG_CACHE_MAX_AGE_MS)
  },
  async saveCategory(token: string, input: CategoryInput, id?: number) {
    const path = id ? `/staff/categories/${id}/` : '/staff/categories/'
    const category = await request<Category>(path, token, {
      method: id ? 'PATCH' : 'POST',
      body: jsonBody(input),
    })
    await invalidateCatalogCache(token, '/staff/categories/')
    await invalidateCatalogCache(token, '/staff/products/')
    return category
  },
  async deleteCategory(token: string, id: number) {
    await request<void>(`/staff/categories/${id}/`, token, { method: 'DELETE' })
    await invalidateCatalogCache(token, '/staff/categories/')
    await invalidateCatalogCache(token, '/staff/products/')
  },
  lodges(token: string) {
    return request<Lodge[]>('/staff/lodges/', token)
  },
  saveLodge(token: string, input: LodgeInput, id?: number, imageFiles: File[] = []) {
    const path = id ? `/staff/lodges/${id}/` : '/staff/lodges/'
    let body: BodyInit = jsonBody(input)
    if (imageFiles.length) {
      const form = new FormData()
      Object.entries(input).forEach(([key, value]) => {
        if (value === undefined || value === null) return
        if (Array.isArray(value)) {
          value.forEach((item) => form.append(key, String(item)))
        } else {
          form.append(key, String(value))
        }
      })
      imageFiles.forEach((file) => form.append('image_files', file))
      body = form
    }
    return request<Lodge>(path, token, {
      method: id ? 'PATCH' : 'POST',
      body,
    })
  },
  deleteLodge(token: string, id: number) {
    return request<void>(`/staff/lodges/${id}/`, token, { method: 'DELETE' })
  },
  reservations(
    token: string,
    filters: {
      status?: string
      query?: string
      source?: ReservationSource | 'all'
      lodge?: number | 'all'
      startDate?: string
      endDate?: string
      page?: number
      pageSize?: number
      ordering?: 'check_in' | '-check_in' | 'created_at' | '-created_at'
    } = {},
  ) {
    const params = new URLSearchParams()
    if (filters.status && filters.status !== 'all') params.set('status', filters.status)
    if (filters.query) params.set('q', filters.query)
    if (filters.source && filters.source !== 'all') params.set('source', filters.source)
    if (filters.lodge && filters.lodge !== 'all') params.set('lodge', String(filters.lodge))
    if (filters.startDate) params.set('start_date', filters.startDate)
    if (filters.endDate) params.set('end_date', filters.endDate)
    if (filters.page) params.set('page', String(filters.page))
    if (filters.pageSize) params.set('page_size', String(filters.pageSize))
    if (filters.ordering) params.set('ordering', filters.ordering)
    const suffix = params.size ? `?${params.toString()}` : ''
    return request<Paginated<Reservation>>(`/staff/reservations/${suffix}`, token)
  },
  calendarReservations(token: string, start: string, end: string) {
    const params = new URLSearchParams({ start, end })
    return request<Reservation[]>(`/staff/reservations/calendar/?${params}`, token)
  },
  createReservation(token: string, input: ReservationInput) {
    return request<Reservation>('/staff/reservations/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  updateReservation(
    token: string,
    id: number,
    updates: Partial<ReservationInput> & {
      cancellation_reason?: string
      nightly_rate_ugx?: number | null
    },
  ) {
    return request<Reservation>(`/staff/reservations/${id}/`, token, {
      method: 'PATCH',
      body: jsonBody(updates),
    })
  },
  deleteReservation(token: string, id: number) {
    return request<void>(`/staff/reservations/${id}/`, token, { method: 'DELETE' })
  },
  lodgeBlockouts(token: string) {
    return request<LodgeBlockout[]>('/staff/lodge-blockouts/', token)
  },
  saveLodgeBlockout(
    token: string,
    input: Pick<LodgeBlockout, 'lodge' | 'start_date' | 'end_date' | 'reason'>,
    id?: number,
  ) {
    const path = id ? `/staff/lodge-blockouts/${id}/` : '/staff/lodge-blockouts/'
    return request<LodgeBlockout>(path, token, {
      method: id ? 'PATCH' : 'POST',
      body: jsonBody(input),
    })
  },
  deleteLodgeBlockout(token: string, id: number) {
    return request<void>(`/staff/lodge-blockouts/${id}/`, token, { method: 'DELETE' })
  },
  purchasingOverview(
    token: string,
    range: string,
    custom?: { start: string; end: string },
  ) {
    const params = new URLSearchParams({ range })
    if (custom) {
      params.set('start', custom.start)
      params.set('end', custom.end)
    }
    return request<PurchasingDashboard>(
      `/staff/purchasing/overview/?${params}`,
      token,
    )
  },
  purchasingSuppliers(token: string, query = '') {
    const params = new URLSearchParams()
    if (query) params.set('q', query)
    return requestAllPages<Supplier>(
      `/staff/purchasing/suppliers/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  savePurchasingSupplier(token: string, input: Partial<Supplier>, id?: number) {
    return request<Supplier>(
      `/staff/purchasing/suppliers/${id ? `${id}/` : ''}`,
      token,
      {
        method: id ? 'PATCH' : 'POST',
        body: jsonBody(input),
      },
    )
  },
  supplierCategories(token: string) {
    return request<SupplierCategory[]>('/staff/purchasing/categories/', token)
  },
  createSupplierCategory(token: string, name: string) {
    return request<SupplierCategory>('/staff/purchasing/categories/', token, {
      method: 'POST',
      body: jsonBody({ name }),
    })
  },
  purchasingItems(token: string, query = '') {
    const params = new URLSearchParams()
    if (query) params.set('q', query)
    return requestAllPages<PurchasingItem>(
      `/staff/purchasing/items/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  savePurchasingItem(
    token: string,
    input: Partial<PurchasingItem> | FormData,
    id?: number,
  ) {
    return request<PurchasingItem>(
      `/staff/purchasing/items/${id ? `${id}/` : ''}`,
      token,
      {
        method: id ? 'PATCH' : 'POST',
        body: input instanceof FormData ? input : jsonBody(input),
      },
    )
  },
  deletePurchasingItem(token: string, id: number) {
    return request<void>(`/staff/purchasing/items/${id}/`, token, {
      method: 'DELETE',
    })
  },
  purchaseOrders(
    token: string,
    filters: { q?: string; status?: string; supplier?: number } = {},
  ) {
    const params = new URLSearchParams()
    if (filters.q) params.set('q', filters.q)
    if (filters.status) params.set('status', filters.status)
    if (filters.supplier) params.set('supplier', String(filters.supplier))
    return requestAllPages<PurchaseOrder>(
      `/staff/purchasing/purchase-orders/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  savePurchaseOrder(token: string, input: Record<string, unknown>, id?: number) {
    return request<PurchaseOrder>(
      `/staff/purchasing/purchase-orders/${id ? `${id}/` : ''}`,
      token,
      { method: id ? 'PATCH' : 'POST', body: jsonBody(input) },
    )
  },
  purchaseOrderAction(
    token: string,
    id: number,
    action: 'submit' | 'approve' | 'mark-ordered' | 'cancel',
    payload: Record<string, unknown> = {},
  ) {
    return request<PurchaseOrder>(
      `/staff/purchasing/purchase-orders/${id}/${action}/`,
      token,
      { method: 'POST', body: jsonBody(payload) },
    )
  },
  goodsReceipts(token: string) {
    return requestAllPages<GoodsReceipt>('/staff/purchasing/goods-received/', token)
  },
  createGoodsReceipt(token: string, input: Record<string, unknown>) {
    return request<GoodsReceipt>('/staff/purchasing/goods-received/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  confirmGoodsReceipt(token: string, id: number) {
    return request<GoodsReceipt>(
      `/staff/purchasing/goods-received/${id}/confirm/`,
      token,
      { method: 'POST', body: jsonBody({}) },
    )
  },
  supplierInvoices(
    token: string,
    filters: { q?: string; status?: string; supplier?: number } = {},
  ) {
    const params = new URLSearchParams()
    if (filters.q) params.set('q', filters.q)
    if (filters.status) params.set('status', filters.status)
    if (filters.supplier) params.set('supplier', String(filters.supplier))
    return requestAllPages<SupplierInvoice>(
      `/staff/purchasing/invoices/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  saveSupplierInvoice(
    token: string,
    input: Record<string, unknown>,
    id?: number,
  ) {
    return request<SupplierInvoice>(
      `/staff/purchasing/invoices/${id ? `${id}/` : ''}`,
      token,
      { method: id ? 'PATCH' : 'POST', body: jsonBody(input) },
    )
  },
  supplierInvoiceAction(
    token: string,
    id: number,
    action: 'post' | 'cancel',
  ) {
    return request<SupplierInvoice>(
      `/staff/purchasing/invoices/${id}/${action}/`,
      token,
      { method: 'POST', body: jsonBody({}) },
    )
  },
  uploadSupplierInvoiceAttachment(token: string, id: number, file: File) {
    const form = new FormData()
    form.append('attachment', file)
    return request<SupplierInvoice>(
      `/staff/purchasing/invoices/${id}/attachment/`,
      token,
      { method: 'POST', body: form },
    )
  },
  async downloadSupplierInvoiceAttachment(token: string, id: number) {
    const headers = new Headers({ Accept: DOWNLOAD_ACCEPT })
    headers.set('Authorization', `Token ${token}`)
    const response = await fetch(
      `${API_BASE_URL}/staff/purchasing/invoices/${id}/attachment/`,
      { headers },
    )
    if (!response.ok) {
      const text = await response.text()
      let data: unknown = text
      if (text) {
        try {
          data = JSON.parse(text) as unknown
        } catch {
          data = text
        }
      }
      throw new ApiError(
        formatError(data, response, `/staff/purchasing/invoices/${id}/attachment/`),
        response.status,
      )
    }
    return response.blob()
  },
  supplierPayments(token: string) {
    return requestAllPages<SupplierPayment>('/staff/purchasing/payments/', token)
  },
  createSupplierPayment(token: string, input: Record<string, unknown>) {
    return request<SupplierPayment>('/staff/purchasing/payments/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  reverseSupplierPayment(token: string, id: number, reason: string) {
    return request<SupplierPayment>(
      `/staff/purchasing/payments/${id}/reverse/`,
      token,
      { method: 'POST', body: jsonBody({ reason }) },
    )
  },
  purchaseReturns(token: string) {
    return requestAllPages<PurchaseReturn>(
      '/staff/purchasing/returns/',
      token,
    )
  },
  createPurchaseReturn(token: string, input: Record<string, unknown>) {
    return request<PurchaseReturn>('/staff/purchasing/returns/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  postPurchaseReturn(token: string, id: number) {
    return request<PurchaseReturn>(
      `/staff/purchasing/returns/${id}/post/`,
      token,
      { method: 'POST', body: jsonBody({}) },
    )
  },
  financeAccounts(token: string) {
    return request<FinanceAccount[]>('/staff/purchasing/accounts/', token)
  },
  purchasingSettings(token: string) {
    return request<PurchasingSettings>('/staff/purchasing/settings/', token)
  },
  savePurchasingSettings(token: string, input: Partial<PurchasingSettings>) {
    return request<PurchasingSettings>('/staff/purchasing/settings/', token, {
      method: 'PATCH',
      body: jsonBody(input),
    })
  },
  financeOverview(token: string, start?: string, end?: string) {
    const params = new URLSearchParams()
    if (start) params.set('start', start)
    if (end) params.set('end', end)
    return request<FinanceOverviewData>(
      `/staff/purchasing/finance/overview/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  staffExpenses(token: string) {
    return request<StaffExpenseWorkspace>('/staff/purchasing/expenses/', token)
  },
  submitStaffExpense(
    token: string,
    input: {
      category_id: number
      expense_date: string
      description: string
      amount_ugx: string
      receipt?: File
    },
  ) {
    const body = new FormData()
    body.set('category_id', String(input.category_id))
    body.set('expense_date', input.expense_date)
    body.set('description', input.description)
    body.set('amount_ugx', input.amount_ugx)
    if (input.receipt) body.set('receipt', input.receipt)
    return request<StaffExpenseRequest>('/staff/purchasing/expenses/', token, {
      method: 'POST',
      body,
    })
  },
  decideStaffExpense(
    token: string,
    requestId: number,
    input: { decision: 'approved' | 'rejected'; notes?: string },
  ) {
    return request<StaffExpenseRequest>(
      `/staff/purchasing/expenses/${requestId}/decision/`,
      token,
      {
        method: 'POST',
        body: jsonBody(input),
      },
    )
  },
  financeChartAccounts(token: string) {
    return request<FinanceAccountRow[]>('/staff/purchasing/finance/accounts/', token)
  },
  createFinanceAccount(token: string, input: Record<string, unknown>) {
    return request<FinanceAccountRow>('/staff/purchasing/finance/accounts/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  updateFinanceAccount(token: string, id: number, input: Record<string, unknown>) {
    return request<FinanceAccountRow>(`/staff/purchasing/finance/accounts/${id}/`, token, {
      method: 'PATCH',
      body: jsonBody(input),
    })
  },
  deleteFinanceRecord(
    token: string,
    recordType: FinanceDeleteRecordType,
    id: number,
    confirmation: string,
  ) {
    return request<{ deleted: number; linked_records_deleted: number }>(
      `/staff/purchasing/finance/records/${recordType}/${id}/`,
      token,
      {
        method: 'DELETE',
        body: jsonBody({ confirmation }),
      },
    )
  },
  financeDepartmentsCategories(token: string) {
    return request<{
      departments: Array<{ id: number; name: string; code: string; is_active: boolean }>
      categories: Array<Record<string, string | number | boolean>>
    }>('/staff/purchasing/finance/departments-categories/', token)
  },
  saveFinanceDepartmentCategory(token: string, input: Record<string, unknown>) {
    return request<Record<string, unknown>>('/staff/purchasing/finance/departments-categories/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  financeJournal(token: string, filters: { start?: string; end?: string; q?: string } = {}) {
    const params = new URLSearchParams()
    if (filters.start) params.set('start', filters.start)
    if (filters.end) params.set('end', filters.end)
    if (filters.q) params.set('q', filters.q)
    return request<FinanceJournalEntry[]>(
      `/staff/purchasing/finance/journal/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  financeTransactions(token: string, status?: string) {
    const params = new URLSearchParams()
    if (status) params.set('status', status)
    return request<Array<Record<string, string | number>>>(
      `/staff/purchasing/finance/transactions/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  createFinanceTransaction(token: string, input: Record<string, unknown>) {
    return request<Record<string, unknown>>('/staff/purchasing/finance/transactions/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  financeCashAccounts(token: string) {
    return request<FinanceCashAccount[]>('/staff/purchasing/finance/cash/accounts/', token)
  },
  createFinanceCashAccount(token: string, input: Record<string, unknown>) {
    return request<FinanceCashAccount>('/staff/purchasing/finance/cash/accounts/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  financeCashTransactions(token: string, accountId?: number) {
    const params = new URLSearchParams()
    if (accountId) params.set('account', String(accountId))
    return request<Array<Record<string, string | number>>>(
      `/staff/purchasing/finance/cash/transactions/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  createFinanceCashTransaction(token: string, input: Record<string, unknown>) {
    return request<Record<string, unknown>>('/staff/purchasing/finance/cash/transactions/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  financeAssets(token: string) {
    return request<FinanceAsset[]>('/staff/purchasing/finance/assets/', token)
  },
  createFinanceAsset(token: string, input: Record<string, unknown>) {
    return request<FinanceAsset>('/staff/purchasing/finance/assets/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  postFinanceDepreciation(token: string, assetId: number, depreciationDate: string) {
    return request<Record<string, unknown>>(
      `/staff/purchasing/finance/assets/${assetId}/depreciation/`,
      token,
      { method: 'POST', body: jsonBody({ depreciation_date: depreciationDate }) },
    )
  },
  financeLiabilities(token: string) {
    return request<FinanceLiability[]>('/staff/purchasing/finance/liabilities/', token)
  },
  createFinanceLiability(token: string, input: Record<string, unknown>) {
    return request<FinanceLiability>('/staff/purchasing/finance/liabilities/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  recordLiabilityPayment(token: string, liabilityId: number, input: Record<string, unknown>) {
    return request<Record<string, unknown>>(
      `/staff/purchasing/finance/liabilities/${liabilityId}/payments/`,
      token,
      { method: 'POST', body: jsonBody(input) },
    )
  },
  financeEmployees(token: string) {
    return request<FinanceEmployee[]>('/staff/purchasing/finance/employees/', token)
  },
  staffOverview(token: string) {
    return request<StaffOverviewData>('/staff/purchasing/staff-management/overview/', token)
  },
  staffTasks(token: string) {
    return request<StaffTasksWorkspace>('/staff/purchasing/staff-tasks/', token)
  },
  createStaffTask(
    token: string,
    input: {
      title: string
      description: string
      employee_id: number
      due_date: string
      allotted_hours: string
      visible_to_employees: boolean
    },
  ) {
    return request<StaffTask>('/staff/purchasing/staff-tasks/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  staffTaskAction(
    token: string,
    taskId: number,
    action: 'complete' | 'confirm' | 'reject' | 'approve-deduction',
    comment = '',
  ) {
    return request<StaffTask>(
      `/staff/purchasing/staff-tasks/${taskId}/${action}/`,
      token,
      { method: 'POST', body: jsonBody({ comment }) },
    )
  },
  employeeSelfServiceOverview(token: string) {
    return request<EmployeeSelfServiceOverviewData>(
      '/staff/purchasing/employee-self-service/',
      token,
    )
  },
  employeeSelfServiceAttendance(
    token: string,
    month: string,
    page = 1,
  ) {
    const params = new URLSearchParams({ month, page: String(page) })
    return request<EmployeeSelfServicePage<EmployeeAttendanceRecord>>(
      `/staff/purchasing/employee-self-service/attendance/?${params}`,
      token,
    )
  },
  employeeSelfServiceSalary(token: string) {
    return request<EmployeeSalaryData>(
      '/staff/purchasing/employee-self-service/salary/',
      token,
    )
  },
  employeeSelfServiceRequests(token: string, page = 1) {
    const params = new URLSearchParams({ page: String(page) })
    return request<EmployeeSelfServicePage<EmployeeSelfServiceRequest>>(
      `/staff/purchasing/employee-self-service/requests/?${params}`,
      token,
    )
  },
  employeeSelfServiceLeaveRequests(token: string, page = 1) {
    const params = new URLSearchParams({ page: String(page) })
    return request<EmployeeSelfServicePage<StaffLeaveRequest>>(
      `/staff/purchasing/employee-self-service/leave-requests/?${params}`,
      token,
    )
  },
  submitEmployeeLeaveRequest(
    token: string,
    input: Pick<StaffLeaveRequest, 'leave_type' | 'start_date' | 'end_date' | 'reason'>,
  ) {
    return request<StaffLeaveRequest>(
      '/staff/purchasing/employee-self-service/leave-requests/',
      token,
      { method: 'POST', body: jsonBody(input) },
    )
  },
  staffLeaveRequests(
    token: string,
    filters: { q?: string; status?: string; department_id?: number; page?: number; id?: number } = {},
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value))
    })
    return request<EmployeeSelfServicePage<StaffLeaveRequest>>(
      `/staff/purchasing/staff-management/leave-requests/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  decideStaffLeaveRequest(
    token: string,
    requestId: number,
    input: { status: 'approved' | 'rejected' | 'more_info'; comments: string },
  ) {
    return request<StaffLeaveRequest>(
      `/staff/purchasing/staff-management/leave-requests/${requestId}/decision/`,
      token,
      { method: 'POST', body: jsonBody(input) },
    )
  },
  submitEmployeeSelfServiceRequest(token: string, input: Record<string, unknown>) {
    return request<EmployeeSelfServiceRequest>(
      '/staff/purchasing/employee-self-service/requests/',
      token,
      { method: 'POST', body: jsonBody(input) },
    )
  },
  employeeSelfServiceRequest(token: string, requestId: number) {
    return request<EmployeeSelfServiceRequest>(
      `/staff/purchasing/employee-self-service/requests/${requestId}/`,
      token,
    )
  },
  cancelEmployeeSelfServiceRequest(token: string, requestId: number) {
    return request<{ id: number; status: string }>(
      `/staff/purchasing/employee-self-service/requests/${requestId}/cancel/`,
      token,
      { method: 'POST', body: jsonBody({}) },
    )
  },
  staffEmployeeRequests(
    token: string,
    filters: {
      q?: string
      type?: string
      status?: string
      department_id?: string
      from?: string
      to?: string
      page?: number
      id?: number
    } = {},
  ) {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== '') params.set(key, String(value))
    })
    return request<EmployeeSelfServicePage<EmployeeSelfServiceRequest> & {
      cash_accounts: Array<{ id: number; name: string; kind: string; balance_ugx: string }>
      advance_accounts: Array<{ id: number; code: string; name: string }>
      department_options: Array<{ id: number; name: string }>
    }>(
      `/staff/purchasing/staff-management/requests/${params.size ? `?${params}` : ''}`,
      token,
    )
  },
  staffEmployeeRequest(token: string, requestId: number) {
    return request<EmployeeSelfServiceRequest>(
      `/staff/purchasing/staff-management/requests/${requestId}/`,
      token,
    )
  },
  reviewStaffEmployeeRequest(
    token: string,
    requestId: number,
    comments: string,
  ) {
    return request<{ id: number; status: string }>(
      `/staff/purchasing/staff-management/requests/${requestId}/review/`,
      token,
      { method: 'POST', body: jsonBody({ comments }) },
    )
  },
  decideStaffEmployeeRequest(
    token: string,
    requestId: number,
    input: Record<string, unknown>,
  ) {
    return request<{ id: number; status: string }>(
      `/staff/purchasing/staff-management/requests/${requestId}/decision/`,
      token,
      { method: 'POST', body: jsonBody(input) },
    )
  },
  disburseStaffEmployeeRequest(
    token: string,
    requestId: number,
    input: Record<string, unknown>,
  ) {
    return request<{ id: number; reference: string; journal_reference: string; status: string }>(
      `/staff/purchasing/staff-management/requests/${requestId}/disburse/`,
      token,
      { method: 'POST', body: jsonBody(input) },
    )
  },
  staffEmployees(
    token: string,
    filters: { q?: string; department_id?: number; active?: boolean } = {},
  ) {
    const params = new URLSearchParams()
    if (filters.q) params.set('q', filters.q)
    if (filters.department_id) params.set('department_id', String(filters.department_id))
    if (filters.active !== undefined) params.set('active', String(filters.active))
    const query = params.toString()
    return request<StaffEmployee[]>(
      `/staff/purchasing/staff-management/employees/${query ? `?${query}` : ''}`,
      token,
    )
  },
  createStaffEmployee(token: string, input: Record<string, unknown>, imageFile?: File) {
    return request<StaffEmployee>('/staff/purchasing/staff-management/employees/', token, {
      method: 'POST',
      body: staffEmployeeBody(input, imageFile),
    })
  },
  staffEmployee(token: string, employeeId: number) {
    return request<StaffEmployee>(
      `/staff/purchasing/staff-management/employees/${employeeId}/`,
      token,
    )
  },
  staffAccountLinkOptions(token: string) {
    return request<StaffAccountLinkOptions>(
      '/staff/purchasing/staff-management/account-link-options/',
      token,
    )
  },
  updateStaffEmployee(
    token: string,
    employeeId: number,
    input: Record<string, unknown>,
    imageFile?: File,
  ) {
    return request<StaffEmployee>(
      `/staff/purchasing/staff-management/employees/${employeeId}/`,
      token,
      { method: 'PATCH', body: staffEmployeeBody(input, imageFile) },
    )
  },
  deleteStaffEmployee(token: string, employeeId: number) {
    return request<void>(
      `/staff/purchasing/staff-management/employees/${employeeId}/`,
      token,
      { method: 'DELETE' },
    )
  },
  staffDepartments(
    token: string,
    filters: { q?: string; status?: string; manager_id?: string; sort?: string } = {},
  ) {
    const params = new URLSearchParams()
    if (filters.q) params.set('q', filters.q)
    if (filters.status) params.set('status', filters.status)
    if (filters.manager_id) params.set('manager_id', filters.manager_id)
    if (filters.sort) params.set('sort', filters.sort)
    const query = params.toString()
    return request<StaffDepartment[]>(
      `/staff/purchasing/staff-management/departments/${query ? `?${query}` : ''}`,
      token,
    )
  },
  initializeStaffDepartments(token: string) {
    return request<{ created: Array<{ id: number; name: string; code: string }>; created_count: number }>(
      '/staff/purchasing/staff-management/departments/',
      token,
      { method: 'PUT', body: jsonBody({}) },
    )
  },
  staffDepartment(token: string, departmentId: number) {
    return request<StaffDepartmentDetails>(
      `/staff/purchasing/staff-management/departments/${departmentId}/`,
      token,
    )
  },
  createStaffDepartment(token: string, input: Record<string, unknown>) {
    return request<StaffDepartment>('/staff/purchasing/staff-management/departments/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  updateStaffDepartment(token: string, departmentId: number, input: Record<string, unknown>) {
    return request<StaffDepartment>(
      `/staff/purchasing/staff-management/departments/${departmentId}/`,
      token,
      { method: 'PATCH', body: jsonBody(input) },
    )
  },
  staffPositions(
    token: string,
    filters: { department_id?: number; q?: string; status?: string; sort?: string } = {},
  ) {
    const params = new URLSearchParams()
    if (filters.department_id) params.set('department_id', String(filters.department_id))
    if (filters.q) params.set('q', filters.q)
    if (filters.status) params.set('status', filters.status)
    if (filters.sort) params.set('sort', filters.sort)
    const query = params.toString()
    return request<StaffPosition[]>(
      `/staff/purchasing/staff-management/positions/${query ? `?${query}` : ''}`,
      token,
    )
  },
  staffPosition(token: string, positionId: number) {
    return request<StaffPositionDetails>(
      `/staff/purchasing/staff-management/positions/${positionId}/`,
      token,
    )
  },
  createStaffPosition(token: string, input: Record<string, unknown>) {
    return request<StaffPosition>('/staff/purchasing/staff-management/positions/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  updateStaffPosition(token: string, positionId: number, input: Record<string, unknown>) {
    return request<StaffPosition>(
      `/staff/purchasing/staff-management/positions/${positionId}/`,
      token,
      { method: 'PATCH', body: jsonBody(input) },
    )
  },
  financePayroll(token: string) {
    return request<FinancePayroll[]>('/staff/purchasing/finance/payroll/', token)
  },
  previewFinancePayroll(token: string, input: Record<string, unknown>) {
    return request<FinancePayrollPreview>('/staff/purchasing/finance/payroll/preview/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  createFinancePayroll(token: string, input: Record<string, unknown>) {
    return request<FinancePayroll>('/staff/purchasing/finance/payroll/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  financePayrollAttendance(token: string, date: string) {
    const params = new URLSearchParams({ date })
    return request<{ date: string; records: FinancePayrollAttendanceRecord[] }>(
      `/staff/purchasing/finance/payroll/attendance/?${params}`,
      token,
    )
  },
  saveFinancePayrollAttendance(
    token: string,
    date: string,
    entries: Array<Record<string, unknown>>,
  ) {
    return request<{ date: string; records: FinancePayrollAttendanceRecord[] }>(
      '/staff/purchasing/finance/payroll/attendance/',
      token,
      { method: 'POST', body: jsonBody({ date, entries }) },
    )
  },
  async downloadFinancePayrollPayslip(token: string, payrollId: number, employeeId: number) {
    const response = await fetch(
      `${API_BASE_URL}/staff/purchasing/finance/payroll/${payrollId}/payslips/${employeeId}.pdf`,
      { headers: new Headers({ Accept: DOWNLOAD_ACCEPT, Authorization: `Token ${token}` }) },
    )
    if (!response.ok) throw new ApiError('Could not download this employee payslip.', response.status)
    return response.blob()
  },
  financeFarm(token: string) {
    return request<{ livestock: Array<Record<string, string | number>>; production: Array<Record<string, string | number>> }>(
      '/staff/purchasing/finance/farm/',
      token,
    )
  },
  saveFinanceFarmRecord(token: string, input: Record<string, unknown>) {
    return request<Record<string, unknown>>('/staff/purchasing/finance/farm/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  financePeriods(token: string) {
    return request<Array<Record<string, string | number>>>('/staff/purchasing/finance/periods/', token)
  },
  saveFinancePeriod(token: string, input: Record<string, unknown>) {
    return request<Record<string, unknown>>('/staff/purchasing/finance/periods/', token, {
      method: 'POST',
      body: jsonBody(input),
    })
  },
  financeReport(token: string, report: string, start?: string, end?: string) {
    const params = new URLSearchParams({ report })
    if (start) params.set('start', start)
    if (end) params.set('end', end)
    return request<FinanceReport>(
      `/staff/purchasing/finance/reports/?${params}`,
      token,
    )
  },
  supplierStatement(token: string, supplierId: number) {
    return request<SupplierStatement>(
      `/staff/purchasing/suppliers/${supplierId}/statement/`,
      token,
    )
  },
  async downloadPurchasingReport(
    token: string,
    type: string,
    filters: { range?: string; start?: string; end?: string; supplier?: number } = {},
    format: 'csv' | 'xlsx' | 'pdf' = 'csv',
  ) {
    const params = new URLSearchParams({ type, range: filters.range ?? 'custom' })
    params.set('export', format)
    if (filters.start) params.set('start', filters.start)
    if (filters.end) params.set('end', filters.end)
    if (filters.supplier) params.set('supplier', String(filters.supplier))
    const headers = new Headers({ Accept: DOWNLOAD_ACCEPT })
    headers.set('Authorization', `Token ${token}`)
    const response = await fetch(
      `${API_BASE_URL}/staff/purchasing/reports/?${params}`,
      { headers },
    )
    if (!response.ok) {
      const text = await response.text()
      let data: unknown = text
      if (text) {
        try {
          data = JSON.parse(text) as unknown
        } catch {
          data = text
        }
      }
      throw new ApiError(formatError(data, response, '/staff/purchasing/reports/'), response.status)
    }
    return response.blob()
  },
}
